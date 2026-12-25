/* SolviPath 3.1: anuncios de AdMob, solo dentro de las apps de Android y iPhone.
   En la web no hace nada (sale de inmediato). Orden:
   1. Pide el estado de consentimiento (Google UMP) y muestra el formulario si la ley lo exige (UE, Reino Unido,
      estados de EE. UU.). Los textos del formulario se configuran en AdMob → Privacidad y mensajes.
   2. Solo si se pueden pedir anuncios, inicia el SDK y activa la barra de ads.js, que reserva el espacio.
   3. Muestra un banner de 320×50 justo encima de la navegación inferior. Se oculta con un diálogo abierto,
      cerca de los botones de pago/agregar/eliminar y con Premium (las mismas reglas de ads.js).
   Si el formulario de privacidad es obligatorio, agrega el botón «Opciones de privacidad de anuncios» en Más. */
(function () {
  "use strict";
  /* IDs de AdMob de SolviPath (cuenta pub-5613295828939818). El ID de la app está en
     android/app/src/main/res/values/strings.xml (admob_app_id). Para probar sin generar clics inválidos,
     agrega tu celular en AdMob → Configuración → Dispositivos de prueba; nunca toques tus propios anuncios. */
  const isIOS = !!(window.MPDDNative && window.MPDDNative.isIOS);
  const TEST_BANNER_ID = isIOS ? "ca-app-pub-3940256099942544/2934735716" : "ca-app-pub-3940256099942544/6300978111";
  /* iPhone: el ID de la app está en ios/App/App/Info.plist (GADApplicationIdentifier). La prueba en simulador de ios.yml
     los cambia por los de prueba de Google. En iPhone no se pide permiso de rastreo (ATT): los anuncios se muestran
     sin el identificador de publicidad. */
  const IOS_BANNER_ID = "ca-app-pub-5613295828939818/1500015278"; // «Banner inferior iPhone»
  const BANNER_ID = isIOS ? IOS_BANNER_ID : "ca-app-pub-5613295828939818/9004682382"; // «Banner inferior»
  const IS_TEST = BANNER_ID === TEST_BANNER_ID;
  const BANNER_HEIGHT = 50;

  const nat = window.MPDDNative;
  const cap = window.Capacitor;
  if (!nat || !nat.isNative || !cap) return;
  let AdMob = null;
  try {
    AdMob = (cap.Plugins && cap.Plugins.AdMob) || (cap.registerPlugin ? cap.registerPlugin("AdMob") : null);
  } catch (_) {}
  if (!AdMob || !window.MPDDAds) return;

  const doc = document;
  const lang = () => (doc.documentElement.lang === "en" ? "en" : "es");
  const TXT = {
    es: { privacy: "Opciones de privacidad de anuncios" },
    en: { privacy: "Ad privacy options" },
  };

  /* ---- Botón de opciones de privacidad (obligatorio cuando UMP lo pide) ---- */
  let privacyBtn = null;
  function addPrivacyButton() {
    if (privacyBtn) return;
    const tools = doc.getElementById("nav-more");
    if (!tools) return;
    privacyBtn = doc.createElement("button");
    privacyBtn.type = "button";
    privacyBtn.id = "ad-privacy";
    const label = () => (privacyBtn.textContent = TXT[lang()].privacy);
    label();
    doc.addEventListener("deudas:languagechange", label);
    privacyBtn.addEventListener("click", () => {
      AdMob.showPrivacyOptionsForm()
        .then(() => AdMob.requestConsentInfo())
        .then((info) => apply(info))
        .catch(() => {});
    });
    tools.append(privacyBtn);
  }

  /* ---- Banner ---- */
  let started = false; // SDK iniciado
  let shown = false; // showBanner ya se llamó
  let hidden = true;
  let margin = -1;
  let busy = Promise.resolve();
  const queue = (fn) => (busy = busy.then(fn).catch(() => {}));

  /* En iPhone el margen se cuenta desde el área segura, no desde el borde de la pantalla. */
  function safeBottom() {
    if (!isIOS) return 0;
    const probe = doc.createElement("div");
    probe.style.cssText = "position:fixed;visibility:hidden;height:env(safe-area-inset-bottom,0px)";
    doc.body.append(probe);
    const h = probe.getBoundingClientRect().height;
    probe.remove();
    return h;
  }

  function onBar(state) {
    if (!started) return;
    const want = !!state.visible && state.height > 0;
    const m = Math.round(state.bottom + Math.max(0, (state.height - BANNER_HEIGHT) / 2) - safeBottom());
    if (want && (!shown || Math.abs(m - margin) > 2)) {
      margin = m;
      shown = true;
      hidden = false;
      queue(() =>
        AdMob.removeBanner()
          .catch(() => {})
          .then(() => AdMob.showBanner({ adId: BANNER_ID, adSize: "BANNER", position: "BOTTOM_CENTER", margin: m, isTesting: IS_TEST }))
      );
    } else if (want && hidden) {
      hidden = false;
      queue(() => AdMob.resumeBanner());
    } else if (!want && shown && !hidden) {
      hidden = true;
      queue(() => AdMob.hideBanner());
    }
  }

  function apply(info) {
    if (!info) return;
    if (info.privacyOptionsRequirementStatus === "REQUIRED") addPrivacyButton();
    if (!info.canRequestAds) {
      window.MPDDAds.setNative(false);
      if (shown) queue(() => AdMob.hideBanner());
      hidden = true;
      return;
    }
    if (started) {
      window.MPDDAds.setNative(true);
      return;
    }
    return AdMob.initialize({ initializeForTesting: IS_TEST }).then(() => {
      started = true;
      /* En iPhone, ocultar un anuncio que aún no llega no tiene efecto: se oculta en cuanto llegue. */
      if (isIOS) AdMob.addListener("bannerAdLoaded", () => hidden && queue(() => AdMob.hideBanner()));
      window.MPDDAds.onBar(onBar);
      window.MPDDAds.setNative(true);
    });
  }

  async function start() {
    try {
      let info = await AdMob.requestConsentInfo();
      if (info && info.isConsentFormAvailable && info.status === "REQUIRED") info = await AdMob.showConsentForm();
      await apply(info);
    } catch (_) {
      /* sin conexión o sin formulario configurado: la app sigue sin anuncios */
    }
  }

  window.MPDDAdMob = Object.freeze({ IS_TEST, BANNER_ID });
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", () => setTimeout(start, 800));
  else setTimeout(start, 800);
})();
