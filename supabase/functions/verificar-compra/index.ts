// Supabase Edge Function: verificar-compra (SolviPath 3.2, Premium mensual con Google Play Billing)
//
// La app de Android envía { purchaseToken, productId } con el token (JWT) de la sesión. La función:
//   1. Valida el token del usuario con el servidor de Auth (admin.auth.getUser) y obtiene su id.
//   2. Pide a Google Play el estado real de la suscripción (purchases.subscriptionsv2.get) con una
//      cuenta de servicio. Nunca confía en lo que diga el teléfono.
//   3. Exige que la compra sea del producto Premium y de ESTA cuenta (obfuscatedExternalAccountId =
//      SHA-256 del id del usuario, que la app envía a Google al comprar) y que el token no esté ligado
//      a otra cuenta en public.compras_google.
//   4. Guarda el token en public.compras_google y recalcula public.membresias (plan "premium_google",
//      vence_en = fin del periodo pagado). Las renovaciones llegan cuando la app vuelve a enviar el token.
//   5. Reconoce (acknowledge) la compra en Google. Sin esto Google la reembolsa a los 3 días.
//
// Secretos (Supabase → Edge Functions → Secrets):
//   GOOGLE_PLAY_SERVICE_ACCOUNT  JSON completo de la clave de la cuenta de servicio con acceso a Play Console.
//   PLAY_PACKAGE_NAME            opcional, por defecto com.solvipath.app
//   PREMIUM_PRODUCT_IDS          opcional, lista separada por comas; por defecto solvipath_premium
// SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY ya existen en el entorno de Supabase.
//
// Desplegada con verify_jwt=false porque la propia función valida el token (ver supabase/config.toml).
// No escribe datos personales ni tokens en los registros.
import { createClient } from "npm:@supabase/supabase-js@2.118.0";
import { evaluar, hashCuenta, membresia } from "./estado.mjs";

const PACKAGE = Deno.env.get("PLAY_PACKAGE_NAME") || "com.solvipath.app";
const PRODUCTS = (Deno.env.get("PREMIUM_PRODUCT_IDS") || "solvipath_premium")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const API = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications/" + encodeURIComponent(PACKAGE);

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });
}

/* ---------- token de acceso de Google (cuenta de servicio, JWT RS256 con WebCrypto) ---------- */
let cachedToken: { value: string; exp: number } | null = null;
const b64url = (data: ArrayBuffer | Uint8Array | string) => {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
async function googleAccessToken(): Promise<string> {
  if (cachedToken && cachedToken.exp - 60_000 > Date.now()) return cachedToken.value;
  const raw = Deno.env.get("GOOGLE_PLAY_SERVICE_ACCOUNT");
  if (!raw) throw new Error("missing_service_account");
  const sa = JSON.parse(raw);
  const pem = String(sa.private_key || "").replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(
    JSON.stringify({ iss: sa.client_email, scope: "https://www.googleapis.com/auth/androidpublisher", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }),
  );
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(head + "." + claims));
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: head + "." + claims + "." + b64url(sig) }),
  });
  if (!res.ok) throw new Error("google_auth_" + res.status);
  const data = await res.json();
  cachedToken = { value: data.access_token, exp: Date.now() + Number(data.expires_in || 3600) * 1000 };
  return cachedToken.value;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const auth = req.headers.get("Authorization") || "";
  const jwt = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!jwt) return json({ error: "unauthorized" }, 401);

  let body: { purchaseToken?: unknown; productId?: unknown } = {};
  try {
    body = await req.json();
  } catch (_) {
    body = {};
  }
  const token = typeof body.purchaseToken === "string" ? body.purchaseToken : "";
  const productId = typeof body.productId === "string" ? body.productId : "";
  if (!token || token.length > 4096 || !PRODUCTS.includes(productId)) return json({ error: "bad_request" }, 400);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userError } = await admin.auth.getUser(jwt);
  if (userError || !userData?.user) return json({ error: "unauthorized" }, 401);
  const uid = userData.user.id;

  // El token no puede pertenecer a otra cuenta de SolviPath.
  const { data: previa, error: previaError } = await admin.from("compras_google").select("user_id").eq("purchase_token", token).maybeSingle();
  if (previaError) return json({ error: "server" }, 500);
  if (previa && previa.user_id !== uid) return json({ premium: false, reason: "other_account" });

  // Estado real en Google Play.
  let sub: Record<string, unknown>;
  let access: string;
  try {
    access = await googleAccessToken();
    const r = await fetch(API + "/purchases/subscriptionsv2/tokens/" + encodeURIComponent(token), { headers: { Authorization: "Bearer " + access } });
    if (r.status === 404 || r.status === 410 || r.status === 400) return json({ premium: false, reason: "not_found" });
    if (!r.ok) return json({ error: "google_" + r.status }, 502);
    sub = await r.json();
  } catch (e) {
    console.error("verificar-compra: google", String((e as Error)?.message || e));
    return json({ error: "google" }, 502);
  }

  const ev = evaluar(sub, productId, await hashCuenta(uid));
  if (!ev.valida) return json({ premium: false, reason: ev.motivo });

  const { error: upError } = await admin.from("compras_google").upsert(
    { purchase_token: token, user_id: uid, product_id: productId, estado: ev.estado, activa: ev.activa, vence_en: ev.venceEn, prueba: ev.prueba, actualizado: new Date().toISOString() },
    { onConflict: "purchase_token" },
  );
  if (upError) return json({ error: "server" }, 500);

  const [{ data: compras, error: cErr }, { data: actual, error: aErr }] = await Promise.all([
    admin.from("compras_google").select("activa,vence_en").eq("user_id", uid),
    admin.from("membresias").select("plan,activa,vence_en").eq("user_id", uid).maybeSingle(),
  ]);
  if (cErr || aErr) return json({ error: "server" }, 500);
  const nueva = membresia(compras || [], actual);
  if (nueva) {
    const { error: mErr } = await admin.from("membresias").upsert({ user_id: uid, ...nueva }, { onConflict: "user_id" });
    if (mErr) return json({ error: "server" }, 500);
  }

  // Reconocer DESPUÉS de dar Premium: si algo falló antes, Google reembolsa sola la compra a los 3 días.
  if (ev.reconocer) {
    try {
      const r = await fetch(API + "/purchases/subscriptions/" + encodeURIComponent(productId) + "/tokens/" + encodeURIComponent(token) + ":acknowledge", {
        method: "POST",
        headers: { Authorization: "Bearer " + access, "Content-Type": "application/json" },
        body: "{}",
      });
      if (!r.ok) console.error("verificar-compra: acknowledge", r.status);
    } catch (e) {
      console.error("verificar-compra: acknowledge", String((e as Error)?.message || e));
    }
  }

  return json({ premium: ev.activa, vence_en: ev.venceEn, reason: ev.motivo });
});
