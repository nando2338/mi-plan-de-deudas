/* Solo para GitHub Actions: ios.yml lo agrega a la app del SIMULADOR (nunca a la versión de la App Store).
   Carga datos de ejemplo, comprueba lo que depende del WebView de iPhone y recorre las pestañas para las capturas. */
(async () => {
  "use strict";
  const out = (k, v) => console.log("SMOKE " + k + " " + JSON.stringify(v));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    if (!localStorage.getItem("smoke-listo")) {
      const d = (id, name, initial, balance, rate, min, due) => ({ id, history: [], name, balance, initial, limit: null, rate, minPayment: min, currency: "USD", due: String(due), source: "Actualizado manualmente" });
      localStorage.setItem("nando-deudas-v1", JSON.stringify([d("s1", "Tarjeta azul", 4200, 2350, 24.9, 95, 28), d("s2", "Préstamo del carro", 14500, 9800, 7.5, 320, 5), d("s3", "Tarjeta de la tienda", 900, 310, 29.9, 35, 12)]));
      localStorage.setItem("deudas-lang-v1", "es");
      localStorage.setItem("smoke-listo", "1");
      location.reload();
      return;
    }
    await wait(5000);
    const P = window.Capacitor.Plugins;
    const css = getComputedStyle(document.documentElement);
    out("entorno", { origen: location.origin, plataforma: window.Capacitor.getPlatform(), seguro: window.isSecureContext, subtle: !!(window.crypto && crypto.subtle), uuid: typeof crypto.randomUUID, sat: css.getPropertyValue("--sat"), ios: window.MPDDNative.isIOS, bloqueado: window.MPDDApp.isLocked(), deudas: window.MPDDApp.debts().length, nube: window.MPDDCloud && window.MPDDCloud.status().state });
    await P.SolviBadge.set({ count: 0 }).then(() => out("badge", "ok"), (e) => out("badge", "ERROR " + e.message));
    await P.Filesystem.writeFile({ path: "smoke.txt", data: "ñ", directory: "CACHE", encoding: "utf8" }).then((r) => out("archivo", r.uri.slice(0, 7)), (e) => out("archivo", "ERROR " + e.message));
    out("editar", window.MPDDApp.updateDebts([{ id: "s1", minPayment: 96 }]));
    for (const tab of ["home", "plan", "methods", "calendar", "chart", "more"]) {
      window.MPDDNavigate(tab);
      window.scrollTo(0, 0);
      await wait(2000);
      out("desborde-" + tab, document.documentElement.scrollWidth - window.innerWidth);
      console.log("SHOT " + tab);
      await wait(7000);
    }
    const box = document.getElementById("premium-box");
    out("premium", box ? box.textContent.slice(0, 120) : null);
    out("anuncio", { barra: document.body.classList.contains("has-ad-bar"), prueba: window.MPDDAdMob && window.MPDDAdMob.IS_TEST });
    if (box) box.scrollIntoView();
    await wait(1500);
    console.log("SHOT premium");
    await wait(6000);
  } catch (e) {
    out("ERROR", String((e && e.stack) || e));
  }
  console.log("SMOKE fin 1");
})();
