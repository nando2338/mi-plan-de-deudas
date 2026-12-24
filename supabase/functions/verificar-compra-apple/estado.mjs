// SolviPath — lógica pura de "verificar-compra-apple" (sin red), compartida con las pruebas de Node.

/** Lee el contenido de un JWS de Apple. Solo se usa con respuestas recibidas de api.storekit.apple.com por TLS. */
export function leerJws(jws) {
  const part = String(jws || "").split(".")[1];
  if (!part) return null;
  try {
    const bin = atob(part.replace(/-/g, "+").replace(/_/g, "/"));
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0))));
  } catch (_) {
    return null;
  }
}

/**
 * Interpreta la respuesta de Get All Subscription Statuses para los productos Premium y una cuenta de SolviPath.
 * status de Apple: 1 activa, 2 vencida, 3 reintento de cobro, 4 periodo de gracia, 5 revocada.
 * Devuelve { valida, activa, venceEn, estado, motivo, original, producto, prueba }.
 */
export function evaluar(resp, productIds, bundleId, userId, ahora = Date.now()) {
  const nada = (motivo) => ({ valida: false, activa: false, venceEn: null, estado: "0", motivo, original: null, producto: null, prueba: false });
  if (!resp || resp.bundleId !== bundleId) return nada("product");
  const prueba = resp.environment === "Sandbox";
  let mejor = null;
  let ajena = false;
  for (const g of Array.isArray(resp.data) ? resp.data : []) {
    for (const l of Array.isArray(g.lastTransactions) ? g.lastTransactions : []) {
      const tx = leerJws(l.signedTransactionInfo);
      if (!tx || !productIds.includes(tx.productId) || tx.bundleId !== bundleId) continue;
      if (String(tx.appAccountToken || "").toLowerCase() !== String(userId).toLowerCase()) {
        ajena = true;
        continue;
      }
      let vence = Number(tx.expiresDate);
      if (l.status === 4) {
        const ren = leerJws(l.signedRenewalInfo);
        const gracia = Number(ren && ren.gracePeriodExpiresDate);
        if (Number.isFinite(gracia) && gracia > vence) vence = gracia;
      }
      const activa = (l.status === 1 || l.status === 4) && !tx.revocationDate && Number.isFinite(vence) && vence > ahora;
      const fila = { valida: true, activa, venceEn: Number.isFinite(vence) ? new Date(vence).toISOString() : null, estado: String(l.status), motivo: activa ? null : "inactive", original: String(l.originalTransactionId || tx.originalTransactionId || ""), producto: tx.productId, prueba };
      if (fila.original && (!mejor || (activa && !mejor.activa))) mejor = fila;
    }
  }
  return mejor || nada(ajena ? "other_account" : "not_found");
}

/**
 * Nueva fila de membresias según las compras de Apple. Una membresía de otro origen (Google Play o puesta a mano)
 * se respeta si dura más; sin compras activas solo se apaga una que venía de Apple. null = no cambiar nada.
 */
export function membresia(compras, actual, ahora = Date.now()) {
  let mejor = null;
  for (const c of compras || []) {
    if (!c || !c.activa || !c.vence_en) continue;
    const t = Date.parse(c.vence_en);
    if (Number.isFinite(t) && t > ahora && (!mejor || t > mejor)) mejor = t;
  }
  const deApple = !!actual && actual.plan === "premium_apple";
  if (mejor) {
    const vence = actual && actual.vence_en ? Date.parse(actual.vence_en) : null;
    if (actual && !deApple && actual.activa === true && (vence === null || vence >= mejor)) return null;
    return { plan: "premium_apple", activa: true, vence_en: new Date(mejor).toISOString() };
  }
  return deApple && actual.activa === true ? { plan: "premium_apple", activa: false, vence_en: actual.vence_en || null } : null;
}
