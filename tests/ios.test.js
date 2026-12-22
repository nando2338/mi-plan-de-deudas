/* App de iPhone (Capacitor iOS). Se comprueba el proyecto (archivos) y el comportamiento con un puente de
   Capacitor SIMULADO que dice "ios". La compilación y la prueba en simulador corren en GitHub Actions (ios.yml). */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { load, closeAll, waitFor, sleep, debt } = require("./harness");
test.afterEach(closeAll);
const ROOT = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");

test("iPhone: proyecto, enlace de los correos, privacidad y plugins sin anuncios ni compras", () => {
  const plist = read("ios/App/App/Info.plist");
  assert.match(plist, /CFBundleURLSchemes<\/key>\s*<array>\s*<string>com\.solvipath\.app</);
  assert.match(plist, /ITSAppUsesNonExemptEncryption<\/key>\s*<false\/>/);
  const proj = read("ios/App/App.xcodeproj/project.pbxproj");
  assert.match(proj, /PRODUCT_BUNDLE_IDENTIFIER = com\.solvipath\.app;/);
  assert.match(proj, /BadgePlugin\.swift in Sources/);
  assert.match(proj, /PrivacyInfo\.xcprivacy in Resources/);
  const c = JSON.parse(read("capacitor.config.json"));
  assert.ok(!c.ios.includePlugins.some((p) => /admob|purchases/.test(p)));
  assert.doesNotMatch(read("ios/App/CapApp-SPM/Package.swift"), /Admob|NativePurchases/i);
  for (const p of ["@capacitor-community/admob", "@capgo/native-purchases", "@capacitor/local-notifications"]) assert.ok(c.android.includePlugins.includes(p), p);
});

function bridge() {
  const b = { notifs: [], delivered: [], badges: [], files: [], shared: [], used: [] };
  b.install = (win) => {
    win.URL.createObjectURL = () => "blob:https://localhost/" + b.files.length + "-" + Math.random();
    win.URL.revokeObjectURL = () => {};
    const plugins = {
      App: { addListener: async () => ({}), getLaunchUrl: async () => undefined },
      LocalNotifications: {
        checkPermissions: async () => ({ display: "granted" }),
        requestPermissions: async () => ({ display: "granted" }),
        getPending: async () => ({ notifications: b.notifs.map((n) => ({ id: n.id })) }),
        cancel: async () => (b.notifs = []),
        schedule: async ({ notifications }) => b.notifs.push(...notifications),
        getDeliveredNotifications: async () => ({ notifications: b.delivered.slice() }),
        removeDeliveredNotifications: async ({ notifications }) => (b.delivered = b.delivered.filter((d) => !notifications.some((n) => n.id === d.id))),
      },
      SolviBadge: { set: async ({ count }) => b.badges.push(count) },
      Filesystem: { writeFile: async (o) => (b.files.push(o), { uri: "file:///cache/" + o.path }), deleteFile: async () => {} },
      Share: { share: async (o) => b.shared.push(o) },
    };
    win.Capacitor = {
      isNativePlatform: () => true,
      getPlatform: () => "ios",
      Plugins: plugins,
      registerPlugin: (n) => (b.used.push(n), new Proxy({}, { get: () => async () => ({}) })),
    };
  };
  return b;
}
const iphone = (b, storage = {}) => load({ beforeParse: b.install, storage: Object.assign({ "deudas-lang-v1": "es", "nando-deudas-v1": JSON.stringify([debt("d1", "Uno"), debt("d2", "Dos")]) }, storage) });

test("iPhone: sin Premium, sin anuncios y bola de nieve gratis; nada menciona Android ni Google Play", async () => {
  const b = bridge();
  const h = iphone(b);
  await sleep(1200);
  assert.ok(h.doc.documentElement.classList.contains("native-ios"));
  assert.ok(!b.used.includes("AdMob") && !b.used.includes("NativePurchases"));
  assert.equal(h.win.MPDDAdMob, undefined);
  assert.equal(h.win.MPDDPremium.snowballLocked(null), false);
  assert.equal(h.doc.getElementById("premium-box"), null);
  assert.match(read("dist/native.css"), /html\.native-ios #membership-section,html\.native-ios \.native-install\{display:none!important\}/);
  assert.equal(h.doc.querySelector(".premium-tag"), null);
  assert.ok(h.doc.querySelector(".native-install #installApp"));
  const visible = [];
  const walk = (n) => {
    if (n.nodeType === 3) return void visible.push(n.data);
    if (n.nodeType !== 1 || n.hidden || /^(SCRIPT|STYLE)$/.test(n.tagName) || ["membership-section", "installHelp"].includes(n.id)) return;
    n.childNodes.forEach(walk);
  };
  h.doc.querySelectorAll(".app-view").forEach((v) => v.childNodes.forEach(walk)); // también las pestañas ocultas
  assert.doesNotMatch(visible.join(" "), /android|google play|play store/i);
});

test("iPhone: el número del ícono es el total de pagos avisados y baja al limpiar", async () => {
  const b = bridge();
  const h = iphone(b, { "mpdd-foreground-notices-enabled-v1": "true" });
  await sleep(300);
  await h.win.MPDDNative.reschedule();
  assert.ok(b.notifs.length > 2);
  const sorted = b.notifs.slice().sort((x, y) => x.schedule.at - y.schedule.at);
  sorted.forEach((n, i) => i && assert.ok(n.badge >= sorted[i - 1].badge, "nunca baja"));
  assert.ok(sorted.at(-1).badge > 1 && sorted.at(-1).badge < sorted.length, "dos avisos del mismo pago cuentan una vez");
  b.delivered = [{ id: sorted[0].id }];
  await h.win.MPDDNative.tidyDelivered();
  assert.equal(b.badges.at(-1), 1);
});

test("iPhone: descargar un respaldo abre la hoja de compartir con el archivo", async () => {
  const b = bridge();
  const h = iphone(b);
  await sleep(100);
  const a = h.doc.createElement("a");
  a.href = h.win.URL.createObjectURL({ text: async () => '{"a":"ñ"}' });
  a.setAttribute("download", "mi respaldo.json");
  h.doc.body.append(a);
  const ev = new h.win.MouseEvent("click", { bubbles: true, cancelable: true });
  a.dispatchEvent(ev);
  assert.equal(ev.defaultPrevented, true);
  await waitFor(() => b.shared.length === 1, { label: "hoja de compartir" });
  assert.equal(b.files[0].path, "mi_respaldo.json");
  assert.equal(b.files[0].data, '{"a":"ñ"}');
  assert.equal(b.shared[0].files[0], "file:///cache/mi_respaldo.json");
});
