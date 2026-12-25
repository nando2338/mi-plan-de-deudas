/* App de iPhone (Capacitor iOS). Se comprueba el proyecto (archivos) y el comportamiento con un puente de
   Capacitor SIMULADO que dice "ios". La compilación y la prueba en simulador corren en GitHub Actions (ios.yml). */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { load, closeAll, waitFor, sleep, debt, session } = require("./harness");
const { FakeServer } = require("./fake-supabase");
test.afterEach(closeAll);
const ROOT = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");

test("iPhone: proyecto, enlace de los correos, privacidad, anuncios y plugins", () => {
  const plist = read("ios/App/App/Info.plist");
  assert.match(plist, /CFBundleURLSchemes<\/key>\s*<array>\s*<string>com\.solvipath\.app</);
  assert.match(plist, /ITSAppUsesNonExemptEncryption<\/key>\s*<false\/>/);
  assert.match(plist, /GADApplicationIdentifier<\/key>\s*<string>ca-app-pub-\d+~\d+</, "sin este ID la app se cierra al abrir");
  assert.match(plist, /cstr6suwn9\.skadnetwork/);
  assert.doesNotMatch(plist, /NSUserTrackingUsageDescription/, "no se pide permiso de rastreo");
  const proj = read("ios/App/App.xcodeproj/project.pbxproj");
  assert.match(proj, /PRODUCT_BUNDLE_IDENTIFIER = com\.solvipath\.app;/);
  assert.match(proj, /BadgePlugin\.swift in Sources/);
  assert.match(proj, /PrivacyInfo\.xcprivacy in Resources/);
  const c = JSON.parse(read("capacitor.config.json"));
  const spm = read("ios/App/CapApp-SPM/Package.swift");
  assert.match(spm, /admob/);
  assert.match(spm, /native-purchases/);
  assert.ok(!c.android.includePlugins.some((p) => /filesystem|share/.test(p)), "Android no cambia");
  for (const p of ["@capacitor-community/admob", "@capgo/native-purchases", "@capacitor/local-notifications"]) assert.ok(c.android.includePlugins.includes(p), p);
});

function bridge() {
  const b = { notifs: [], delivered: [], badges: [], files: [], shared: [], used: [], calls: [], entitlements: [], np: {}, products: [{ identifier: "solvipath_premium", priceString: "US$ 2.99" }] };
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
      SystemBars: { setStyle: async (o) => void b.calls.push(["style", o]) },
      SolviBadge: { set: async ({ count }) => b.badges.push(count) },
      Filesystem: { writeFile: async (o) => (b.files.push(o), { uri: "file:///cache/" + o.path }), deleteFile: async () => {} },
      AdMob: Object.fromEntries(["initialize", "showBanner", "hideBanner", "resumeBanner", "removeBanner"].map((n) => [n, async (o) => void b.calls.push([n, o])]).concat([["requestConsentInfo", async () => ({ status: "NOT_REQUIRED", canRequestAds: true, privacyOptionsRequirementStatus: "NOT_REQUIRED", isConsentFormAvailable: false })], ["addListener", (n, cb) => (b.np[n] = cb)]])),
      NativePurchases: {
        addListener: (n, cb) => (b.np[n] = cb),
        isBillingSupported: async () => ({ isBillingSupported: true }),
        getProducts: async () => ({ products: b.products }),
        purchaseProduct: async (o) => (b.calls.push(["purchase", o]), b.purchase(o)),
        restorePurchases: async () => void b.calls.push(["restore"]),
        getPurchases: async (o) => (b.calls.push(["getPurchases", o]), { purchases: b.entitlements }),
        manageSubscriptions: async () => {},
      },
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

test("iPhone: Premium con textos de la App Store, enlaces legales y nada que mencione Android ni Google Play", async () => {
  const b = bridge();
  const h = iphone(b);
  await waitFor(() => h.doc.getElementById("premium-buy") && !h.doc.getElementById("premium-buy").disabled, { label: "precio", timeout: 4000 });
  assert.ok(h.doc.documentElement.classList.contains("native-ios"));
  assert.ok(h.doc.querySelector(".native-install #installApp"));
  assert.deepEqual(b.calls.filter((c) => c[0] === "style").map((c) => c[1].style), ["DARK"], "el reloj queda claro sobre el encabezado oscuro");
  assert.match(h.doc.getElementById("premium-buy").textContent, /US\$ 2\.99 al mes/);
  assert.match(h.doc.getElementById("premium-box").textContent, /App Store/);
  assert.deepEqual([...h.doc.querySelectorAll(".premium-legal a")].map((a) => a.getAttribute("href")), ["/terminos.html", "/privacidad.html"]);
  assert.equal(h.win.MPDDPremium.methodLocked("avalanche", null), true);
  const visible = [];
  const walk = (n) => {
    if (n.nodeType === 3) return void visible.push(n.data);
    if (n.nodeType !== 1 || n.hidden || /^(SCRIPT|STYLE)$/.test(n.tagName) || n.id === "installHelp") return;
    n.childNodes.forEach(walk);
  };
  h.doc.querySelectorAll(".app-view").forEach((v) => v.childNodes.forEach(walk)); // también las pestañas ocultas
  assert.doesNotMatch(visible.join(" "), /android|google play|play store/i);
});

test("iPhone: si la App Store no entrega el precio se puede reintentar, y la semana gratis solo se ofrece a quien puede usarla", async () => {
  const b = bridge();
  const [plan] = b.products;
  b.products = [];
  const h = iphone(b);
  await waitFor(() => h.doc.getElementById("premium-retry"), { label: "reintentar", timeout: 4000 });
  assert.equal(h.doc.getElementById("premium-buy"), null);
  const week = { price: 0, numberOfPeriods: 1, subscriptionPeriod: { unit: 1, numberOfUnits: 1 } };
  b.products = [{ ...plan, introductoryPrice: week, introEligibility: 2 }];
  h.doc.getElementById("premium-retry").click();
  await waitFor(() => h.doc.querySelector(".premium-plan-trial"), { label: "semana gratis", timeout: 4000 });
  assert.match(h.doc.getElementById("premium-buy").textContent, /Mensual US\$ 2\.99 al mes .*Suscribirme$/);
  assert.equal(h.doc.querySelector(".premium-plan-trial").textContent, "1 semana gratis; después, US$ 2.99 al mes.");

  const usada = bridge();
  usada.products = [{ ...plan, introductoryPrice: week, introEligibility: 1 }];
  const h2 = iphone(usada);
  await waitFor(() => h2.doc.getElementById("premium-buy") && !h2.doc.getElementById("premium-buy").disabled, { label: "precio", timeout: 4000 });
  assert.equal(h2.doc.querySelector(".premium-plan-trial"), null);
});

test("iPhone: tres planes con su ahorro; comprar el anual pide y verifica ese producto", async () => {
  const b = bridge();
  b.products = [
    { identifier: "solvipath_premium_anual", price: 24.99, priceString: "$24.99" },
    { identifier: "solvipath_premium", price: 2.99, priceString: "$2.99" },
    { identifier: "solvipath_premium_6meses", price: 14.99, priceString: "$14.99" },
  ];
  const h = iphone(b);
  await waitFor(() => h.doc.getElementById("premium-buy-12"), { label: "planes", timeout: 4000 });
  assert.deepEqual([...h.doc.querySelectorAll(".premium-plan")].map((e) => e.textContent), [
    "Mensual $2.99 al mes Suscribirme",
    "6 meses $14.99 cada 6 meses Ahorras 16 % Suscribirme",
    "Anual $24.99 al año Ahorras 30 % Suscribirme",
  ]);
  b.purchase = async (o) => ({ productIdentifier: o.productIdentifier, transactionId: "9", expirationDate: new Date(Date.now() + 365 * 864e5).toISOString() });
  h.doc.getElementById("premium-buy-12").click();
  await waitFor(() => h.win.MPDDMembership.isPremium(), { label: "premium" });
  assert.equal(b.calls.find((c) => c[0] === "purchase")[1].productIdentifier, "solvipath_premium_anual");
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

test("iPhone: el banner usa el ID de iOS y no aparece si llega cuando debe estar oculto", async () => {
  const b = bridge();
  const h = iphone(b);
  const orig = h.win.HTMLElement.prototype.getBoundingClientRect;
  h.win.HTMLElement.prototype.getBoundingClientRect = function () {
    if (/safe-area-inset-bottom/.test(this.style.cssText) || (this.style.visibility === "hidden" && this.style.position === "fixed")) return { height: 34 };
    if (this.classList.contains("ad-slot--bar")) return { x: 0, left: 0, right: 360, width: 360, height: 56, bottom: h.win.innerHeight - 98, top: h.win.innerHeight - 154 };
    return orig.call(this);
  };
  await waitFor(() => b.calls.some((c) => c[0] === "showBanner"), { label: "banner", timeout: 4000 });
  const o = b.calls.find((c) => c[0] === "showBanner")[1];
  assert.notEqual(o.adId, "ca-app-pub-5613295828939818/9004682382", "no es el de Android");
  assert.equal(o.margin, 67, "98 px hasta la barra + 3 para centrar − 34 del área segura");
  b.np.bannerAdLoaded();
  await sleep(50);
  assert.ok(!b.calls.some((c) => c[0] === "hideBanner"), "si debe verse, no se oculta al llegar");
  h.win.MPDDAds.setNative(false); // se oculta antes de que llegue el anuncio (diálogo abierto, Premium…)
  await waitFor(() => b.calls.filter((c) => c[0] === "hideBanner").length === 1, { label: "ocultar" });
  b.np.bannerAdLoaded();
  await waitFor(() => b.calls.filter((c) => c[0] === "hideBanner").length === 2, { label: "ocultar al llegar" });
});

test("iPhone: compra Premium con el id de la cuenta y lo verifica el servidor de Apple; restaurar también", async () => {
  const b = bridge();
  const server = new FakeServer();
  server.appleCalls = [];
  server.verifyApple = (body, uid) => {
    server.appleCalls.push(body);
    server.memberships.set(uid, { user_id: uid, plan: "premium_apple", activa: true, vence_en: new Date(Date.now() + 30 * 864e5).toISOString() });
    return { data: { premium: true, reason: null }, error: null };
  };
  const uid = server.addUser("a@ejemplo.test", "x12345678");
  const h = load({ config: "test", server, beforeParse: b.install, storage: { "deudas-lang-v1": "es", "nando-deudas-v1": JSON.stringify([debt("d1", "Uno")]), "mpdd-cloud-active-v1": "1", "sb-fake-auth-token": session("a@ejemplo.test", uid) } });
  const C = h.win.MPDDCloud;
  await waitFor(() => ["needsChoice", "synced"].includes(C.status().state), { label: "sesión" });
  if (C.status().state === "needsChoice") await C.resolveLink("merge");
  await waitFor(() => C.status().state === "synced" && h.doc.getElementById("premium-restore"), { label: "sincronizado", timeout: 4000 });
  b.purchase = async () => ({ productIdentifier: "solvipath_premium", transactionId: "2000000123" });
  h.doc.getElementById("premium-buy").click();
  await waitFor(() => h.win.MPDDMembership.isPremium() && server.appleCalls.length, { label: "premium", timeout: 4000 });
  const o = b.calls.find((c) => c[0] === "purchase")[1];
  assert.equal(o.appAccountToken, uid);
  assert.equal(JSON.stringify(server.appleCalls[0]), JSON.stringify({ transactionId: "2000000123", productId: "solvipath_premium" }));
  b.entitlements = [{ productIdentifier: "solvipath_premium", transactionId: "2000000456" }];
  await h.win.MPDDPremium.syncPurchases();
  assert.ok(b.calls.some((c) => c[0] === "restore"));
  assert.equal(server.appleCalls.at(-1).transactionId, "2000000456");
});

test("iPhone: se puede comprar y restaurar sin cuenta; si Apple ya no la da por vigente, Premium se apaga", async () => {
  const b = bridge();
  const h = iphone(b);
  await waitFor(() => h.doc.getElementById("premium-buy") && !h.doc.getElementById("premium-buy").disabled, { label: "precio", timeout: 4000 });
  assert.ok(h.doc.getElementById("premium-restore"), "Restaurar aparece sin sesión");
  const until = new Date(Date.now() + 7 * 864e5).toISOString();
  b.purchase = async () => ({ productIdentifier: "solvipath_premium", transactionId: "1", expirationDate: until });
  h.doc.getElementById("premium-buy").click();
  await waitFor(() => h.win.MPDDMembership.isPremium(), { label: "premium" });
  assert.equal(b.calls.find((c) => c[0] === "purchase")[1].appAccountToken, undefined);
  assert.match(h.doc.getElementById("membership-plan").textContent, /^Premium hasta \d\d\/\d\d\/\d{4}$/);
  assert.equal(h.win.MPDDPremium.methodLocked("avalanche", null), false);
  b.entitlements = [];
  await h.win.MPDDPremium.syncPurchases();
  assert.equal(h.win.MPDDMembership.isPremium(), false);
  assert.match(h.doc.getElementById("premium-message").textContent, /cuenta de Apple/);
  b.entitlements = [{ productIdentifier: "solvipath_premium", transactionId: "1", expirationDate: until }];
  await h.win.MPDDPremium.syncPurchases();
  assert.equal(h.win.MPDDMembership.isPremium(), true);
});

test("verificar-compra-apple: cuenta, producto, gracia, revocada y convivencia con Google Play", async () => {
  const E = await import(path.join(ROOT, "supabase/functions/verificar-compra-apple/estado.mjs"));
  const now = Date.now();
  const jws = (o) => "x." + Buffer.from(JSON.stringify(o)).toString("base64url") + ".y";
  const resp = (status, tx = {}, ren = {}, top = {}) => ({ bundleId: "com.solvipath.app", environment: "Production", data: [{ lastTransactions: [{ status, originalTransactionId: "1", signedTransactionInfo: jws({ bundleId: "com.solvipath.app", productId: "solvipath_premium", appAccountToken: "U1-ABC".toLowerCase(), expiresDate: now + 1000, ...tx }), signedRenewalInfo: jws(ren) }] }], ...top });
  const ev = (r, u = "u1-abc") => E.evaluar(r, ["solvipath_premium", "solvipath_premium_anual"], "com.solvipath.app", u, now);
  assert.equal(ev(resp(1)).activa, true);
  assert.equal(ev(resp(1), "otra").motivo, "other_account");
  assert.equal(ev(resp(1, { appAccountToken: undefined })).motivo, "other_account");
  assert.equal(ev(resp(1, { productId: "otro" })).motivo, "not_found");
  assert.equal(ev(resp(1, {}, {}, { bundleId: "com.otra" })).valida, false);
  assert.equal(ev(resp(2)).activa, false);
  assert.equal(ev(resp(5)).activa, false);
  assert.equal(ev(resp(4, { expiresDate: now - 1 }, { gracePeriodExpiresDate: now + 5000 })).activa, true);
  assert.equal(ev(resp(4, { expiresDate: now - 1 })).activa, false);
  const iso = (ms) => new Date(now + ms).toISOString();
  const compra = [{ activa: true, vence_en: iso(1000) }];
  assert.equal(E.membresia(compra, null, now).plan, "premium_apple");
  assert.equal(E.membresia(compra, { plan: "premium_google", activa: true, vence_en: iso(9000) }, now), null);
  assert.equal(E.membresia(compra, { plan: "premium_google", activa: true, vence_en: iso(10) }, now).plan, "premium_apple");
  assert.equal(E.membresia([], { plan: "premium_google", activa: true, vence_en: iso(9000) }, now), null);
  assert.equal(E.membresia([], { plan: "premium_apple", activa: true, vence_en: iso(9000) }, now).activa, false);
  const G = await import(path.join(ROOT, "supabase/functions/verificar-compra/estado.mjs"));
  assert.equal(G.membresia([], { plan: "premium_apple", activa: true, vence_en: iso(9000) }, now), null, "la de Google no apaga la de Apple");
  assert.match(read("supabase/migrations/20261222000000_compras_apple.sql"), /revoke all on public\.compras_apple from public, anon, authenticated/);
});
