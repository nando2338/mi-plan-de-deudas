/* Versión 3.1: anuncios de AdMob en la app de Android. Se comprueba la configuración y el comportamiento con un
   puente de Capacitor SIMULADO (jsdom no tiene tamaños reales, así que la barra recibe un tamaño fijo).
   El banner real y el formulario de consentimiento se prueban en un celular con la versión de prueba. */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { load, closeAll, waitFor, sleep } = require("./harness");
test.afterEach(closeAll);
const ROOT = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");

/* ---------- proyecto ---------- */
test("3.1: versión, caché, plugin de AdMob y configuración de Android", () => {
  assert.match(read("dist/app-version.js"), /VERSION='3\.\d+(\.\d+)?'/); // 3.2 subió la versión
  assert.match(read("dist/sw.js"), /CACHE='mpd-cache-v3\.\d+(\.\d+)?'/);
  assert.match(read("dist/sw.js"), /'\/admob\.js'/);
  assert.match(read("dist/index.html"), /src="\/native\.js" defer><\/script><script src="\/admob\.js" defer>/);
  const pkg = JSON.parse(read("package.json"));
  assert.match(pkg.version, /^3\.\d+\.\d+$/);
  assert.match(pkg.dependencies["@capacitor-community/admob"], /^\^8\./);
  assert.match(read("android/app/build.gradle"), /versionName "3\.\d+\.\d+"/);
  assert.match(read("android/app/src/main/AndroidManifest.xml"), /com\.google\.android\.gms\.ads\.APPLICATION_ID" android:value="@string\/admob_app_id"/);
  assert.match(read("android/app/src/main/AndroidManifest.xml"), /<uses-permission android:name="com\.google\.android\.gms\.permission\.AD_ID" \/>/);
  assert.match(read("android/app/src/main/res/values/strings.xml"), /<string name="admob_app_id">ca-app-pub-5613295828939818~8018903770<\/string>/);
  assert.equal(read("dist/app-ads.txt").trim(), "google.com, pub-5613295828939818, DIRECT, f08c47fec0942fa0");
  assert.match(read("android/capacitor.settings.gradle"), /capacitor-community-admob/);
  assert.match(read("dist/ads.js"), /ADS_ENABLED\s*=\s*false/, "en la web siguen apagados");
});

/* ---------- puente simulado ---------- */
function bridge(consent) {
  const b = { calls: [], consent: Object.assign({ status: "NOT_REQUIRED", canRequestAds: true, privacyOptionsRequirementStatus: "NOT_REQUIRED", isConsentFormAvailable: false }, consent) };
  const call = (name, ret) => (opts) => (b.calls.push([name, opts]), Promise.resolve(typeof ret === "function" ? ret(opts) : ret));
  b.install = (win) => {
    win.Capacitor = {
      isNativePlatform: () => true,
      getPlatform: () => "android",
      Plugins: {
        AdMob: {
          requestConsentInfo: call("requestConsentInfo", () => b.consent),
          showConsentForm: call("showConsentForm", () => (b.consent = Object.assign({}, b.consent, b.afterForm || {}))),
          showPrivacyOptionsForm: call("showPrivacyOptionsForm"),
          initialize: call("initialize"),
          showBanner: call("showBanner"),
          hideBanner: call("hideBanner"),
          resumeBanner: call("resumeBanner"),
          removeBanner: call("removeBanner"),
        },
      },
    };
    // jsdom no calcula tamaños: la barra de anuncios mide 56 px y queda 64 px sobre el borde inferior.
    const orig = win.HTMLElement.prototype.getBoundingClientRect;
    win.HTMLElement.prototype.getBoundingClientRect = function () {
      if (this.classList && this.classList.contains("ad-slot--bar")) {
        const bottom = win.innerHeight - 64;
        return { x: 0, y: bottom - 56, left: 0, right: 360, top: bottom - 56, bottom, width: 360, height: 56 };
      }
      return orig.call(this);
    };
  };
  b.names = () => b.calls.map((c) => c[0]);
  return b;
}
const nativeApp = (b, o = {}) => load(Object.assign({ beforeParse: b.install }, o));

test("web: admob.js no hace nada y no hay barra de anuncios", async () => {
  const h = load({});
  await sleep(1000);
  assert.equal(h.win.MPDDAdMob, undefined);
  assert.equal(h.doc.querySelector(".ad-slot"), null);
  assert.equal(h.doc.body.classList.contains("has-ad-bar"), false);
});

test("app: sin consentimiento requerido, inicia AdMob y muestra el banner de prueba sobre la navegación", async () => {
  const b = bridge();
  const h = nativeApp(b);
  await waitFor(() => b.names().includes("showBanner"), { label: "banner", timeout: 4000 });
  assert.deepEqual(b.names().slice(0, 2), ["requestConsentInfo", "initialize"]);
  assert.ok(!b.names().includes("showConsentForm"));
  const opts = b.calls.find((c) => c[0] === "showBanner")[1];
  assert.equal(opts.adId, "ca-app-pub-5613295828939818/9004682382");
  assert.equal(opts.isTesting, false);
  assert.equal(opts.adSize, "BANNER");
  assert.equal(opts.position, "BOTTOM_CENTER");
  assert.equal(opts.margin, 67, "64 px de la navegación + 3 px para centrar 50 px en 56 px");
  assert.ok(h.doc.body.classList.contains("has-ad-bar"));
  assert.equal(h.doc.querySelector(".ad-slot--bar").textContent, "", "la barra solo reserva el espacio");
  assert.equal(h.doc.querySelector(".ad-slot--card"), null, "sin tarjetas de anuncio en la app");
  assert.equal(h.doc.getElementById("ad-privacy"), null);

  // Con un diálogo abierto el banner se oculta; al cerrarlo vuelve.
  const dlg = h.doc.getElementById("dialog");
  dlg.setAttribute("open", "");
  await waitFor(() => b.names().includes("hideBanner"), { label: "ocultar" });
  dlg.removeAttribute("open");
  await waitFor(() => b.names().includes("resumeBanner"), { label: "mostrar" });
  assert.equal(b.names().filter((n) => n === "showBanner").length, 1, "no se vuelve a cargar el banner");
});

test("app: con consentimiento requerido muestra el formulario; si no se puede pedir anuncios, no hay banner", async () => {
  const b = bridge({ status: "REQUIRED", canRequestAds: false, isConsentFormAvailable: true });
  b.afterForm = { status: "OBTAINED", canRequestAds: false };
  const h = nativeApp(b);
  await waitFor(() => b.names().includes("showConsentForm"), { label: "formulario", timeout: 4000 });
  await sleep(300);
  assert.ok(!b.names().includes("initialize"));
  assert.ok(!b.names().includes("showBanner"));
  assert.equal(h.doc.querySelector(".ad-slot"), null);
});

test("app: con consentimiento obtenido se muestran anuncios y el botón de opciones de privacidad", async () => {
  const b = bridge({ status: "REQUIRED", canRequestAds: false, isConsentFormAvailable: true, privacyOptionsRequirementStatus: "REQUIRED" });
  b.afterForm = { status: "OBTAINED", canRequestAds: true };
  const h = nativeApp(b, { storage: { "deudas-lang-v1": "es" } });
  await waitFor(() => b.names().includes("showBanner"), { label: "banner", timeout: 4000 });
  const btn = h.doc.getElementById("ad-privacy");
  assert.ok(btn, "botón en Más");
  assert.equal(btn.closest("#nav-more") !== null, true);
  assert.equal(btn.textContent, "Opciones de privacidad de anuncios");
  btn.click();
  await waitFor(() => b.names().includes("showPrivacyOptionsForm"), { label: "opciones" });
});
