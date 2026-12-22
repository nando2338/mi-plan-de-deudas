/* SolviPath 3.2: Premium mensual (quita los anuncios) con Google Play Billing, solo en la app de Android.
   - En la web no se vende nada: la sección Membresía dice que Premium se compra en la app de Android.
   - Compra: plugin NativePurchases (@capgo/native-purchases). La compra va ligada a la cuenta: se envía a Google
     un identificador derivado del usuario (SHA-256 de su id, nunca el correo) y NO se reconoce (acknowledge)
     en el teléfono. El token de compra va a la Edge Function "verificar-compra", que lo valida con Google,
     lo reconoce y escribe la membresía. Si el servidor no la reconoce en 3 días, Google la reembolsa sola.
   - Al abrir la app con sesión (y en «Restaurar compra») se vuelven a enviar las suscripciones activas del
     teléfono, así las renovaciones mensuales extienden la fecha de Premium.
   - Con Premium: «Administrar suscripción» abre la página de suscripciones de Google Play (cancelar, cambiar pago).
   - Premium incluye: sin anuncios y usar el método bola de nieve en «Tu plan de pagos». La comparación de métodos
     y la vista previa siguen siendo gratis; un plan que ya estaba guardado con bola de nieve se respeta.
     plan-ui.js y metodos.js preguntan MPDDPremium.snowballLocked() y muestran MPDDPremium.offer().
   - iPhone: el mismo producto se vende con la App Store (StoreKit). La compra lleva el id del usuario como
     appAccountToken y la Edge Function "verificar-compra-apple" pregunta el estado a Apple (ver IOS.md).
     Apple no permite exigir una cuenta para comprar: sin sesión, Premium vale en los iPhone de esa cuenta de Apple.
   Producto en Play Console: suscripción «solvipath_premium» con el plan base «mensual» (ver ANDROID.md). */
(function () {
  "use strict";
  const PRODUCT_ID = "solvipath_premium";
  const BASE_PLAN = "mensual";
  const doc = document;
  const lang = () => (doc.documentElement.lang === "en" ? "en" : "es");
  const TXT = {
    es: {
      web: "Premium se compra dentro de la app de Android (Google Play). Si ya lo tienes, inicia sesión con la misma cuenta.",
      loading: "Cargando…",
      unavailable: "La suscripción no está disponible en este momento. Intenta más tarde.",
      buy: "Quitar anuncios",
      perMonth: (p) => p + " al mes",
      terms: "Suscripción mensual con Google Play. Se renueva cada mes hasta que la canceles en Google Play.",
      signIn: "Inicia sesión o crea una cuenta (arriba, en Cuenta) para suscribirte. Así tu Premium queda guardado aunque cambies de celular.",
      restore: "Restaurar compra",
      manage: "Administrar suscripción",
      verifying: "Verificando la compra con Google Play…",
      done: "¡Listo! Ya tienes Premium: no verás anuncios.",
      pending: "Tu pago está pendiente. Premium se activará cuando Google Play lo confirme.",
      notFound: "No encontramos una suscripción activa en esta cuenta de Google Play.",
      restored: "Compra restaurada.",
      other: "Esta suscripción está ligada a otra cuenta de SolviPath. Inicia sesión con esa cuenta.",
      error: "No se pudo verificar la compra. Revisa tu conexión y toca «Restaurar compra». No se te cobrará dos veces.",
      failed: "No se pudo completar la compra. Intenta de nuevo.",
    },
    en: {
      web: "Premium is purchased inside the Android app (Google Play). If you already have it, sign in with the same account.",
      loading: "Loading…",
      unavailable: "The subscription is not available right now. Try again later.",
      buy: "Remove ads",
      perMonth: (p) => p + " per month",
      terms: "Monthly subscription through Google Play. It renews every month until you cancel it in Google Play.",
      signIn: "Sign in or create an account (above, in Account) to subscribe. That way your Premium is kept even if you change phones.",
      restore: "Restore purchase",
      manage: "Manage subscription",
      verifying: "Verifying the purchase with Google Play…",
      done: "Done! You have Premium: no more ads.",
      pending: "Your payment is pending. Premium will turn on when Google Play confirms it.",
      notFound: "We didn't find an active subscription on this Google Play account.",
      restored: "Purchase restored.",
      other: "This subscription is linked to another SolviPath account. Sign in with that account.",
      error: "Could not verify the purchase. Check your connection and tap “Restore purchase”. You won't be charged twice.",
      failed: "The purchase could not be completed. Please try again.",
    },
  };
  /* En iPhone los textos no pueden nombrar otras tiendas (norma 2.3.10 de Apple) y hay que enlazar términos y privacidad. */
  const TXT_IOS = {
    es: {
      terms: "Suscripción mensual con la App Store. El pago se carga a tu cuenta de Apple y se renueva cada mes, salvo que la canceles al menos 24 horas antes de que termine el periodo.",
      verifying: "Verificando la compra con la App Store…",
      pending: "Tu pago está pendiente. Premium se activará cuando la App Store lo confirme.",
      notFound: "No encontramos una suscripción activa en esta cuenta de Apple.",
      termsLink: "Términos de uso",
      privacyLink: "Política de privacidad",
    },
    en: {
      terms: "Monthly subscription through the App Store. Payment is charged to your Apple Account and renews every month unless you cancel at least 24 hours before the period ends.",
      verifying: "Verifying the purchase with the App Store…",
      pending: "Your payment is pending. Premium will turn on when the App Store confirms it.",
      notFound: "We didn't find an active subscription on this Apple Account.",
      termsLink: "Terms of use",
      privacyLink: "Privacy policy",
    },
  };
  const t = (k) => (isIOS && TXT_IOS[lang()][k]) || TXT[lang()][k];

  const cap = window.Capacitor;
  const isNative = !!(cap && typeof cap.isNativePlatform === "function" && cap.isNativePlatform());
  const isIOS = isNative && typeof cap.getPlatform === "function" && cap.getPlatform() === "ios";
  let NP = null;
  if (isNative) {
    try {
      NP = (cap.Plugins && cap.Plugins.NativePurchases) || (cap.registerPlugin ? cap.registerPlugin("NativePurchases") : null);
    } catch (_) {
      NP = null;
    }
  }

  const cloud = () => window.MPDDCloud;
  const userId = () => {
    const c = cloud();
    const s = c && typeof c.status === "function" ? c.status() : null;
    return s && s.userId ? s.userId : null;
  };
  const isPremium = () => !!(window.MPDDMembership && window.MPDDMembership.isPremium());

  /* Identificador de la cuenta para Google Play: SHA-256 (hex, 64 caracteres) del id del usuario.
     La Edge Function calcula lo mismo y exige que coincida, así un token no sirve en otra cuenta. */
  async function accountToken(uid) {
    const bytes = new TextEncoder().encode(uid);
    const hash = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
  }

  /* ---------- estado ---------- */
  const state = { product: null, loaded: false, unavailable: false, busy: false, message: "", messageKey: "" };

  /* ---------- interfaz (dentro de la sección Membresía de membresia.js) ---------- */
  let box = null;
  function ensureUi() {
    const section = doc.getElementById("membership-section");
    if (!section) return false;
    if (box && section.contains(box)) return true;
    // Quita el botón deshabilitado «Quitar anuncios · Próximamente» de la 2.1.
    const old = section.querySelector(".membership-row");
    if (old) old.remove();
    box = doc.createElement("div");
    box.id = "premium-box";
    box.dataset.localizedOutput = "true"; // los textos se traducen aquí (llevan el precio)
    section.append(box);
    return true;
  }
  function button(id, text, onClick, disabled) {
    const b = doc.createElement("button");
    b.type = "button";
    b.id = id;
    b.textContent = text;
    b.disabled = !!disabled;
    b.addEventListener("click", onClick);
    return b;
  }
  function render() {
    if (!ensureUi()) return;
    box.textContent = "";
    const row = doc.createElement("div");
    row.className = "membership-row";
    const info = doc.createElement("p");
    info.className = "label premium-info";
    if (!isNative || !NP) {
      info.textContent = t("web");
      box.append(info);
      return;
    }
    if (isPremium()) {
      row.append(button("premium-manage", t("manage"), manage, state.busy));
      box.append(row);
    } else if (!state.loaded) {
      row.append(button("premium-buy", t("loading"), () => {}, true));
      box.append(row);
    } else if (state.unavailable || !state.product) {
      info.textContent = t("unavailable");
      box.append(info);
    } else {
      const price = state.product.priceString ? " · " + t("perMonth")(state.product.priceString) : "";
      row.append(button("premium-buy", t("buy") + price, buy, state.busy));
      if (isIOS || userId()) row.append(button("premium-restore", t("restore"), () => syncPurchases(true), state.busy));
      info.textContent = t("terms");
      box.append(row, info);
      if (isIOS) {
        const links = doc.createElement("p");
        links.className = "label premium-legal";
        const link = (href, key) => {
          const a = doc.createElement("a");
          a.href = href;
          a.textContent = t(key);
          return a;
        };
        links.append(link("/terminos.html", "termsLink"), " · ", link("/privacidad.html", "privacyLink"));
        box.append(links);
      }
    }
    if (state.messageKey || state.message) {
      const msg = doc.createElement("p");
      msg.id = "premium-message";
      msg.className = "membership-soon";
      msg.setAttribute("role", "status");
      msg.textContent = state.messageKey ? t(state.messageKey) : state.message;
      box.append(msg);
    }
  }
  function say(key) {
    state.messageKey = key || "";
    state.message = "";
    render();
  }

  /* ---------- tienda (Google Play o App Store) ---------- */
  // Lo que se manda a verificar: el token de compra de Google o el número de transacción de Apple.
  const proof = (p) => (p ? (isIOS ? p.transactionId : p.purchaseToken) : null);
  async function loadProduct() {
    try {
      const sup = await NP.isBillingSupported();
      if (!sup || sup.isBillingSupported !== true) throw new Error("billing");
      const r = await NP.getProducts({ productIdentifiers: [PRODUCT_ID], productType: "subs" });
      const list = (r && r.products) || [];
      // Una entrada por oferta: se prefiere la del plan base mensual.
      state.product = list.find((p) => p.identifier === BASE_PLAN) || list[0] || null;
      state.unavailable = !state.product;
    } catch (_) {
      state.product = null;
      state.unavailable = true;
    }
    state.loaded = true;
    render();
  }

  async function verify(token) {
    const c = cloud();
    if (!c || typeof c.verifyPurchase !== "function") return { ok: false, error: "config" };
    const r = await c.verifyPurchase(token, PRODUCT_ID, isIOS ? "apple" : "google");
    if (r.ok && r.premium && window.MPDDMembership) await window.MPDDMembership.refresh();
    return r;
  }

  async function buy() {
    if (state.busy) return;
    const uid = userId();
    if (!uid && !isIOS) {
      say("signIn");
      const acc = doc.getElementById("account-root");
      if (acc && acc.scrollIntoView) acc.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    state.busy = true;
    say("");
    let tx = null;
    try {
      tx = await NP.purchaseProduct({
        productIdentifier: PRODUCT_ID,
        planIdentifier: BASE_PLAN,
        productType: "subs",
        appAccountToken: isIOS ? uid || undefined : await accountToken(uid), // StoreKit exige un UUID; el id del usuario ya lo es
        autoAcknowledgePurchases: isIOS, // Google: lo reconoce el servidor después de validar. Apple: la suscripción sigue disponible para verificarla
      });
    } catch (e) {
      state.busy = false;
      const m = String((e && (e.code || e.message)) || e || "");
      say(/cancel/i.test(m) ? "" : /pending/i.test(m) ? "pending" : "failed");
      return;
    }
    if (!proof(tx)) {
      state.busy = false;
      say("failed");
      return;
    }
    if (!isIOS && tx.purchaseState && tx.purchaseState !== "1") {
      state.busy = false;
      say("pending");
      return;
    }
    if (isIOS) {
      setStore([tx]);
      if (uid) verify(proof(tx)).catch(() => {}); // la liga a la cuenta; si falla, se reintenta al abrir la app
      state.busy = false;
      say("done");
      return;
    }
    say("verifying");
    const r = await verify(proof(tx));
    state.busy = false;
    say(resultKey(r, "done"));
  }

  function resultKey(r, okKey) {
    if (!r || !r.ok) return "error";
    if (r.premium) return okKey;
    if (r.reason === "pending") return "pending";
    if (r.reason === "other_account") return "other";
    return "notFound";
  }

  /* iPhone: guarda hasta cuándo hay Premium según las suscripciones vigentes de esta cuenta de Apple. */
  function setStore(purchases) {
    const M = window.MPDDMembership;
    if (!M || !M.setStore) return false;
    let best = null;
    for (const p of purchases) {
      if (!p || p.productIdentifier !== PRODUCT_ID || p.revocationDate) continue;
      // Apple solo entrega suscripciones vigentes; en el periodo de gracia la fecha ya pasó y se da un día más.
      const t = Math.max(Date.parse(p.expirationDate || "") || 0, Date.now() + 24 * 3600 * 1000);
      if (!best || t > best) best = t;
    }
    M.setStore(best ? new Date(best).toISOString() : null);
    return !!best;
  }
  async function syncStore(manual) {
    if (manual) {
      state.busy = true;
      say("verifying");
      await NP.restorePurchases().catch(() => {});
    }
    let list = [];
    try {
      const r = await NP.getPurchases({ productType: "subs", onlyCurrentEntitlements: true });
      list = ((r && r.purchases) || []).filter((p) => p && p.productIdentifier === PRODUCT_ID && proof(p));
      setStore(list);
    } catch (_) {}
    if (userId() && list.length) await verify(proof(list[0])).catch(() => {});
    if (manual) state.busy = false;
    if (manual) say(isPremium() ? "restored" : "notFound");
    else render();
  }

  /* Envía al servidor las suscripciones activas de este teléfono (renovaciones y «Restaurar compra»). */
  let syncedFor = null;
  async function syncPurchases(manual) {
    if (isIOS) return state.busy ? undefined : syncStore(manual);
    const uid = userId();
    if (!uid || state.busy) return;
    if (!manual && syncedFor === uid) return;
    syncedFor = uid;
    state.busy = !!manual;
    if (manual) say("verifying");
    let best = null;
    try {
      const r = await NP.getPurchases({ productType: "subs" });
      const mine = ((r && r.purchases) || []).filter((p) => p && p.productIdentifier === PRODUCT_ID && p.purchaseToken && (!p.purchaseState || p.purchaseState === "1"));
      for (const p of mine) {
        const v = await verify(p.purchaseToken);
        if (!best || (v.ok && v.premium) || (!best.ok && v.ok)) best = v;
        if (v.ok && v.premium) break;
      }
    } catch (_) {
      best = { ok: false, error: "plugin" };
    }
    state.busy = false;
    if (manual) say(best ? resultKey(best, "restored") : "notFound");
    else render();
  }

  async function manage() {
    try {
      await NP.manageSubscriptions();
    } catch (_) {}
  }

  /* ---------- arranque ---------- */
  function start() {
    render();
    window.addEventListener("mpdd-membership", render);
    doc.addEventListener("deudas:languagechange", render);
    if (!isNative || !NP) return;
    loadProduct();
    // iPhone: renovaciones y pagos que estaban pendientes de aprobación llegan mientras la app está abierta.
    if (isIOS) {
      try {
        if (NP.addListener) NP.addListener("transactionUpdated", () => syncPurchases(false));
      } catch (_) {}
      syncPurchases(false); // al abrir la app
    }
    const c = cloud();
    if (c && typeof c.onChange === "function")
      c.onChange((st) => {
        if (!st || !st.userId) syncedFor = null;
        render();
        // Con sesión sincronizada: renovaciones o compras hechas antes de iniciar sesión.
        if (!st || !st.userId || st.state !== "synced") return;
        if (isIOS) {
          if (syncedFor === st.userId) return;
          syncedFor = st.userId;
          syncPurchases(false);
        } else if (!isPremiumSoonEnough()) syncPurchases(false);
      });
  }
  // Premium con más de 2 días por delante no necesita consultar Google Play al abrir.
  function isPremiumSoonEnough() {
    const m = window.MPDDMembership;
    if (!m || !m.isPremium()) return false;
    try {
      const row = JSON.parse(localStorage.getItem(m.KEY) || "null");
      const v = row && row.row && row.row.vence_en ? Date.parse(row.row.vence_en) : NaN;
      return !Number.isFinite(v) || v - Date.now() > 2 * 24 * 3600 * 1000;
    } catch (_) {
      return false;
    }
  }

  /* ---------- bola de nieve solo con Premium ---------- */
  const SNOW = {
    es: { locked: "Usar el método bola de nieve en tu plan es parte de Premium, junto con quitar los anuncios.", see: "Ver Premium" },
    en: { locked: "Using the snowball method in your plan is part of Premium, along with removing ads.", see: "See Premium" },
  };
  function snowballLocked(savedMethod) {
    if (!isNative) return false; // en la web Premium no se vende: la bola de nieve sigue gratis
    if (isPremium()) return false;
    return savedMethod !== "snowball"; // un plan que ya estaba guardado con bola de nieve se respeta
  }
  function showMembership() {
    if (window.MPDDNavigate) window.MPDDNavigate("more");
    const sec = doc.getElementById("membership-section");
    if (sec && sec.scrollIntoView) sec.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  /* Mensaje con botón «Ver Premium»; before() se llama antes de ir a Membresía (por ejemplo, cerrar el asistente). */
  function offer(before) {
    const wrap = doc.createElement("span");
    wrap.className = "premium-offer";
    wrap.dataset.localizedOutput = "true";
    const txt = doc.createElement("span");
    txt.textContent = SNOW[lang()].locked + " ";
    const b = doc.createElement("button");
    b.type = "button";
    b.className = "save premium-see";
    b.textContent = SNOW[lang()].see;
    b.addEventListener("click", () => {
      if (typeof before === "function") before();
      showMembership();
    });
    wrap.append(txt, b);
    return wrap;
  }

  window.MPDDPremium = Object.freeze({ PRODUCT_ID, BASE_PLAN, accountToken, syncPurchases: () => syncPurchases(true), snowballLocked, offer, showMembership });
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", start);
  else start();
})();
