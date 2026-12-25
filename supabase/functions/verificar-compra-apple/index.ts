// Supabase Edge Function: verificar-compra-apple (Premium mensual de la app de iPhone)
//
// La app envía { transactionId, productId } con la sesión de la persona. La función:
//   1. Valida la sesión con el servidor de Auth.
//   2. Pregunta a Apple el estado real (App Store Server API, Get All Subscription Statuses). Primero en
//      producción y, si Apple no conoce la transacción, en sandbox (TestFlight y revisores de Apple).
//   3. Exige que sea un producto Premium (cualquiera de los planes: la persona pudo cambiar de uno a otro) y de ESTA cuenta (appAccountToken = id del usuario).
//   4. Guarda la suscripción en public.compras_apple y recalcula public.membresias (plan "premium_apple").
//
// Secretos (Supabase → Edge Functions → Secrets), de App Store Connect → Usuarios y acceso → Integraciones →
// Compra dentro de la app:
//   APPLE_IAP_KEY        contenido completo del archivo .p8
//   APPLE_IAP_KEY_ID     ID de la clave
//   APPLE_IAP_ISSUER_ID  ID del emisor
// Desplegada con verify_jwt=false porque la propia función valida la sesión. No registra datos personales.
import { createClient } from "npm:@supabase/supabase-js@2.118.0";
import { evaluar, membresia } from "./estado.mjs";

const BUNDLE = "com.solvipath.app";
const PRODUCTS = ["solvipath_premium", "solvipath_premium_6meses", "solvipath_premium_anual"]; // mensual, 6 meses y anual
const HOSTS = ["https://api.storekit.apple.com", "https://api.storekit-sandbox.apple.com"];
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });
}
const b64url = (data: ArrayBuffer | string) => {
  const bytes = typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
async function appleToken(): Promise<string> {
  const raw = Deno.env.get("APPLE_IAP_KEY");
  const kid = Deno.env.get("APPLE_IAP_KEY_ID");
  const iss = Deno.env.get("APPLE_IAP_ISSUER_ID");
  if (!raw || !kid || !iss) throw new Error("missing_key");
  const der = Uint8Array.from(atob(raw.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "")), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const now = Math.floor(Date.now() / 1000);
  const data = b64url(JSON.stringify({ alg: "ES256", kid, typ: "JWT" })) + "." + b64url(JSON.stringify({ iss, iat: now, exp: now + 600, aud: "appstoreconnect-v1", bid: BUNDLE }));
  return data + "." + b64url(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(data)));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const auth = req.headers.get("Authorization") || "";
  const jwt = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!jwt) return json({ error: "unauthorized" }, 401);
  const body = await req.json().catch(() => ({}));
  const transactionId = String(body?.transactionId ?? "");
  const productId = String(body?.productId ?? "");
  if (!/^\d{1,30}$/.test(transactionId) || !PRODUCTS.includes(productId)) return json({ error: "bad_request" }, 400);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: userData, error: userError } = await admin.auth.getUser(jwt);
  if (userError || !userData?.user) return json({ error: "unauthorized" }, 401);
  const uid = userData.user.id;

  // Mientras la app no esté publicada, el servidor de producción de Apple responde 401 aunque la clave sea correcta:
  // se prueba también sandbox (TestFlight) y el error solo cuenta si ninguno conoce la transacción.
  let resp: Record<string, unknown> | null = null;
  let fallo = 0;
  try {
    const headers = { Authorization: "Bearer " + (await appleToken()) };
    for (const host of HOSTS) {
      const r = await fetch(host + "/inApps/v1/subscriptions/" + transactionId, { headers });
      if (r.ok) {
        resp = await r.json();
        break;
      }
      const err = await r.json().catch(() => ({}));
      if (r.status !== 404 || err?.errorCode !== 4040010) {
        console.error("verificar-compra-apple: apple", host, r.status, err?.errorCode);
        if (r.status !== 401) return json({ error: "apple_" + r.status }, 502);
        fallo = r.status;
      }
    }
  } catch (e) {
    console.error("verificar-compra-apple:", String((e as Error)?.message || e));
    return json({ error: "apple" }, 502);
  }
  if (!resp && fallo) return json({ error: "apple_" + fallo }, 502);
  if (!resp) return json({ premium: false, reason: "not_found" });

  const ev = evaluar(resp, PRODUCTS, BUNDLE, uid);
  if (!ev.valida) return json({ premium: false, reason: ev.motivo });

  const { error: upError } = await admin.from("compras_apple").upsert(
    { original_transaction_id: ev.original, user_id: uid, product_id: ev.producto, estado: ev.estado, activa: ev.activa, vence_en: ev.venceEn, prueba: ev.prueba, actualizado: new Date().toISOString() },
    { onConflict: "original_transaction_id" },
  );
  if (upError) return json({ error: "server" }, 500);
  const [{ data: compras, error: cErr }, { data: actual, error: aErr }] = await Promise.all([
    admin.from("compras_apple").select("activa,vence_en").eq("user_id", uid),
    admin.from("membresias").select("plan,activa,vence_en").eq("user_id", uid).maybeSingle(),
  ]);
  if (cErr || aErr) return json({ error: "server" }, 500);
  const nueva = membresia(compras || [], actual);
  if (nueva) {
    const { error: mErr } = await admin.from("membresias").upsert({ user_id: uid, ...nueva }, { onConflict: "user_id" });
    if (mErr) return json({ error: "server" }, 500);
  }
  return json({ premium: ev.activa, vence_en: ev.venceEn, reason: ev.motivo });
});
