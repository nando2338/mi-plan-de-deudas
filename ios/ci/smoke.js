/* Solo para GitHub Actions: ios.yml lo agrega a la app del SIMULADOR (nunca a la versión de la App Store).
   Carga datos de ejemplo, comprueba lo que depende del WebView de iPhone y recorre las pestañas para las capturas. */
(async () => {
  "use strict";
  const out = (k, v) => console.log("SMOKE " + k + " " + JSON.stringify(v));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    /* Dos vueltas: español y luego inglés, para tener las capturas de las dos fichas. */
    const lang = localStorage.getItem("smoke-idioma");
    const prepare = (l) => {
      const d = (id, name, initial, balance, rate, min, due) => ({ id, history: [], name, balance, initial, limit: null, rate, minPayment: min, currency: "USD", due: String(due), source: "Actualizado manualmente" });
      const n = l === "es" ? ["Tarjeta azul", "Préstamo del carro", "Tarjeta de la tienda"] : ["Blue card", "Car loan", "Store card"];
      localStorage.setItem("nando-deudas-v1", JSON.stringify([d("s1", n[0], 4200, 2350, 24.9, 95, 28), d("s2", n[1], 14500, 9800, 7.5, 320, 5), d("s3", n[2], 900, 310, 29.9, 35, 12)]));
      localStorage.setItem("deudas-lang-v1", l);
      localStorage.setItem("mpdd-native-permiso-pedido-v1", "1"); // sin el diálogo de notificaciones encima
      localStorage.setItem("smoke-idioma", l);
      location.reload();
    };
    if (!lang) return prepare("es");
    await wait(5000);
    const P = window.Capacitor.Plugins;
    const css = getComputedStyle(document.documentElement);
    out("entorno", { origen: location.origin, plataforma: window.Capacitor.getPlatform(), seguro: window.isSecureContext, subtle: !!(window.crypto && crypto.subtle), uuid: typeof crypto.randomUUID, sat: css.getPropertyValue("--sat"), ios: window.MPDDNative.isIOS, bloqueado: window.MPDDApp.isLocked(), deudas: window.MPDDApp.debts().length, nube: window.MPDDCloud && window.MPDDCloud.status().state });
    /* simulador.sh escribe el nombre de la última captura tomada; así no se pasa de pantalla antes de tiempo. */
    const shot = async (name) => {
      console.log("SHOT " + name);
      for (let i = 0; i < 1200; i++) { // hasta 10 min: la primera captura en la Mac de GitHub puede tardar más de 2
        const r = await P.Filesystem.readFile({ path: "captura.txt", directory: "CACHE", encoding: "utf8" }).catch(() => null);
        if (r && String(r.data).trim() === name) return;
        await wait(500);
      }
      out("captura-" + name, "ERROR no se tomó");
    };
    await P.SolviBadge.set({ count: 0 }).then(() => out("badge", "ok"), (e) => out("badge", "ERROR " + e.message));
    await P.Filesystem.writeFile({ path: "smoke.txt", data: "ñ", directory: "CACHE", encoding: "utf8" }).then((r) => out("archivo", r.uri.slice(0, 7)), (e) => out("archivo", "ERROR " + e.message));
    out("editar", window.MPDDApp.updateDebts([{ id: "s1", minPayment: 96 }]));
    /* Las capturas de la ficha van sin anuncio; la última muestra la app con el anuncio de prueba. */
    for (let i = 0; i < 120 && !document.body.classList.contains("has-ad-bar"); i++) await wait(500); // que el anuncio llegue antes de ocultarlo
    await wait(3000);
    const sinAnuncio = async () => {
      window.MPDDAds.setNative(false);
      await wait(800);
      await P.AdMob.hideBanner().catch(() => {});
    };
    for (const tab of ["home", "plan", "methods", "calendar", "chart", "more"]) {
      window.MPDDNavigate(tab);
      window.scrollTo(0, 0);
      await sinAnuncio(); // en cada pantalla: el permiso de anuncios puede llegar tarde y volver a mostrarlo
      await wait(2000);
      out("desborde-" + tab, document.documentElement.scrollWidth - window.innerWidth);
      if (tab === "more") { // los campos de fecha de iOS se salían de la tarjeta
        window.MPDDSettings.open("exportar");
        const [desde, hasta, caja] = ["#csv-from", "#csv-to"].map((q) => document.querySelector(q)).concat(document.querySelector("#csv-to").closest(".settings-block")).map((e) => e.getBoundingClientRect());
        out("fechas", desde.right <= hasta.left && hasta.right <= caja.right + 1 ? "ok" : "ERROR " + [desde.right, hasta.left, hasta.right, caja.right]);
        window.MPDDSettings.back();
      }
      await shot(tab + "-" + lang);
    }
    const box = document.getElementById("premium-box");
    out("premium", box ? box.textContent.slice(0, 120) : null);
    await sinAnuncio();
    window.MPDDPremium.showMembership();
    await wait(1500);
    await shot("premium-" + lang);
    /* El inicio otra vez: en la Mac de GitHub la primera pantalla puede salir a medio pintar. */
    window.MPDDNavigate("home");
    window.scrollTo(0, 0);
    await sinAnuncio();
    await wait(5000);
    await shot("inicio-" + lang);
    if (lang === "es") return prepare("en");
    window.MPDDNavigate("home");
    window.MPDDAds.setNative(true);
    await P.AdMob.resumeBanner().catch(() => {});
    await wait(15000);
    out("anuncio", { barra: document.body.classList.contains("has-ad-bar"), prueba: window.MPDDAdMob && window.MPDDAdMob.IS_TEST });
    await shot("anuncio");
  } catch (e) {
    out("ERROR", String((e && e.stack) || e));
  }
  console.log("SMOKE fin 1");
})();
