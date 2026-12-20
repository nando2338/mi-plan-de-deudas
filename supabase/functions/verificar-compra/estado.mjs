// SolviPath 3.2 — lógica pura de "verificar-compra" (sin red), compartida con las pruebas de Node.

// Estados de subscriptionsv2 que dan Premium mientras no pase expiryTime.
// CANCELED = la persona canceló la renovación, pero ya pagó el mes en curso.
const ACTIVOS = new Set(["SUBSCRIPTION_STATE_ACTIVE", "SUBSCRIPTION_STATE_IN_GRACE_PERIOD", "SUBSCRIPTION_STATE_CANCELED"]);

/** Hash de la cuenta que la app envía a Google Play como obfuscatedAccountId: SHA-256 hex del id del usuario. */
export async function hashCuenta(userId) {
  const bytes = new TextEncoder().encode(userId);
  const h = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(h), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Interpreta la respuesta de purchases.subscriptionsv2.get para un producto.
 * Devuelve { valida, activa, venceEn, estado, motivo, reconocer, prueba }.
 *  - valida=false: el token no es de este producto o de esta cuenta (motivo: "product" | "other_account").
 *  - reconocer=true: hay que llamar a acknowledge (la compra está activa y aún sin reconocer).
 */
export function evaluar(sub, productId, cuentaHash, ahora = Date.now()) {
  const estado = String((sub && sub.subscriptionState) || "SUBSCRIPTION_STATE_UNSPECIFIED");
  const items = (sub && Array.isArray(sub.lineItems) ? sub.lineItems : []).filter((li) => li && li.productId === productId);
  const prueba = !!(sub && sub.testPurchase);
  if (!items.length) return { valida: false, activa: false, venceEn: null, estado, motivo: "product", reconocer: false, prueba };
  const dueño = sub.externalAccountIdentifiers && sub.externalAccountIdentifiers.obfuscatedExternalAccountId;
  if (!dueño || dueño !== cuentaHash) return { valida: false, activa: false, venceEn: null, estado, motivo: "other_account", reconocer: false, prueba };
  let vence = NaN;
  for (const li of items) {
    const t = Date.parse(li.expiryTime || "");
    if (Number.isFinite(t) && !(t <= vence)) vence = t;
  }
  const venceEn = Number.isFinite(vence) ? new Date(vence).toISOString() : null;
  const activa = ACTIVOS.has(estado) && Number.isFinite(vence) && vence > ahora;
  const motivo = activa ? null : estado === "SUBSCRIPTION_STATE_PENDING" ? "pending" : "inactive";
  const reconocer = activa && sub.acknowledgementState === "ACKNOWLEDGEMENT_STATE_PENDING";
  return { valida: true, activa, venceEn, estado, motivo, reconocer, prueba };
}

/**
 * Calcula la nueva fila de membresias a partir de las compras de Google de la persona y su fila actual.
 * - Una fila puesta a mano (plan distinto de "premium_google", por ejemplo para pruebas) se respeta si dura más.
 * - Sin compras activas, solo se apaga una membresía que venía de Google Play.
 * Devuelve la fila a guardar, o null si no hay que cambiar nada.
 */
export function membresia(compras, actual, ahora = Date.now()) {
  let mejor = null;
  for (const c of compras || []) {
    if (!c || !c.activa || !c.vence_en) continue;
    const t = Date.parse(c.vence_en);
    if (Number.isFinite(t) && t > ahora && (!mejor || t > mejor)) mejor = t;
  }
  const manual = actual && actual.plan !== "premium_google";
  const actualVence = actual && actual.vence_en ? Date.parse(actual.vence_en) : null;
  const actualActiva = !!(actual && actual.activa === true && (actualVence === null || actualVence > ahora));
  if (mejor) {
    if (manual && actualActiva && (actualVence === null || actualVence >= mejor)) return null;
    return { plan: "premium_google", activa: true, vence_en: new Date(mejor).toISOString() };
  }
  if (actual && actual.plan === "premium_google" && actual.activa === true) return { plan: "premium_google", activa: false, vence_en: actual.vence_en || null };
  return null;
}
