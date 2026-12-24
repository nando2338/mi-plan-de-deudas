/* Versión 3.2: Premium mensual con Google Play Billing (solo app de Android).
   Se prueba con un puente de Capacitor SIMULADO (plugin NativePurchases falso) y el servidor falso de Supabase.
   La compra real y la verificación con Google se prueban con la versión de prueba interna de Play Console. */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { load, closeAll, waitFor, sleep, debt, session } = require("./harness");
const { FakeServer } = require("./fake-supabase");
test.afterEach(closeAll);

const ROOT = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");
const ES = { "deudas-lang-v1": "es" };
const EN = { "deudas-lang-v1": "en" };
const DAY = 86400000;
const FUTURE = new Date(Date.now() + 30 * DAY).toISOString();
const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");

/* ---------- proyecto ---------- */
test("3.2: versión, plugin de compras, archivos nuevos y función verificar-compra", () => {
  assert.match(read("dist/app-version.js"), /VERSION='3\.2(\.\d+)?'/);
  assert.match(read("dist/sw.js"), /CACHE='mpd-cache-v3\.2(\.\d+)?'/);
  assert.match(read("dist/sw.js"), /'\/premium\.js'/);
  assert.match(read("dist/index.html"), /<script src="\/admob\.js" defer><\/script><script src="\/premium\.js" defer><\/script>/);
  const pkg = JSON.parse(read("package.json"));
  assert.match(pkg.version, /^3\.2\.\d+$/);
  assert.match(pkg.dependencies["@capgo/native-purchases"], /^\^8\./);
  assert.match(read("android/app/build.gradle"), /versionName "3\.2\.\d+"/);
  assert.match(read("android/capacitor.settings.gradle"), /capgo-native-purchases/);
  assert.match(read("supabase/config.toml"), /\[functions\.verificar-compra\]\s*\nverify_jwt = false/);
  const mig = read("supabase/migrations/20261220000000_v3_2_compras_google.sql");
  assert.match(mig, /create table if not exists public\.compras_google/);
  assert.match(mig, /references auth\.users \(id\) on delete cascade/);
  assert.match(mig, /enable row level security/);
  assert.match(mig, /revoke all on public\.compras_google from public, anon, authenticated/);
  assert.doesNotMatch(mig, /to authenticated/, "el navegador no tiene permisos");
  const fn = read("supabase/functions/verificar-compra/index.ts");
  assert.match(fn, /admin\.auth\.getUser\(jwt\)/);
  assert.match(fn, /subscriptionsv2\/tokens\//);
  assert.match(fn, /:acknowledge/);
  assert.match(fn, /GOOGLE_PLAY_SERVICE_ACCOUNT/);
  assert.doesNotMatch(read("dist/premium.js"), /service_role|private_key/);
});

/* ---------- lógica de la función (estado.mjs) ---------- */
const estado = () => import(path.join(ROOT, "supabase/functions/verificar-compra/estado.mjs"));
const sub = (o = {}) =>
  Object.assign(
    {
      subscriptionState: "SUBSCRIPTION_STATE_ACTIVE",
      acknowledgementState: "ACKNOWLEDGEMENT_STATE_PENDING",
      lineItems: [{ productId: "solvipath_premium", expiryTime: FUTURE }],
      externalAccountIdentifiers: { obfuscatedExternalAccountId: sha("u1") },
    },
    o,
  );

test("verificar-compra: hashCuenta es SHA-256 hex del id (igual que la app)", async () => {
  const { hashCuenta } = await estado();
  assert.equal(await hashCuenta("u1"), sha("u1"));
});

test("verificar-compra: evalúa estado, producto, dueño y reconocimiento", async () => {
  const { evaluar } = await estado();
  const h = sha("u1");
  let r = evaluar(sub(), "solvipath_premium", h);
  assert.deepEqual([r.valida, r.activa, r.venceEn, r.reconocer], [true, true, FUTURE, true]);
  r = evaluar(sub({ acknowledgementState: "ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED" }), "solvipath_premium", h);
  assert.equal(r.reconocer, false);
  r = evaluar(sub({ subscriptionState: "SUBSCRIPTION_STATE_CANCELED" }), "solvipath_premium", h);
  assert.equal(r.activa, true, "cancelada pero pagada hasta el fin del mes");
  r = evaluar(sub({ subscriptionState: "SUBSCRIPTION_STATE_IN_GRACE_PERIOD" }), "solvipath_premium", h);
  assert.equal(r.activa, true);
  for (const s of ["SUBSCRIPTION_STATE_EXPIRED", "SUBSCRIPTION_STATE_ON_HOLD", "SUBSCRIPTION_STATE_PAUSED"]) {
    r = evaluar(sub({ subscriptionState: s }), "solvipath_premium", h);
    assert.deepEqual([r.activa, r.motivo, r.reconocer], [false, "inactive", false], s);
  }
  r = evaluar(sub({ subscriptionState: "SUBSCRIPTION_STATE_PENDING" }), "solvipath_premium", h);
  assert.deepEqual([r.activa, r.motivo], [false, "pending"]);
  r = evaluar(sub({ lineItems: [{ productId: "solvipath_premium", expiryTime: new Date(Date.now() - DAY).toISOString() }] }), "solvipath_premium", h);
  assert.equal(r.activa, false, "vencida aunque diga ACTIVE");
  r = evaluar(sub(), "otro_producto", h);
  assert.deepEqual([r.valida, r.motivo], [false, "product"]);
  r = evaluar(sub(), "solvipath_premium", sha("u2"));
  assert.deepEqual([r.valida, r.motivo], [false, "other_account"]);
  r = evaluar(sub({ externalAccountIdentifiers: undefined }), "solvipath_premium", h);
  assert.deepEqual([r.valida, r.motivo], [false, "other_account"], "sin cuenta ligada no se acepta");
  r = evaluar(sub({ testPurchase: {} }), "solvipath_premium", h);
  assert.equal(r.prueba, true);
});

test("verificar-compra: calcula la membresía sin pisar un Premium puesto a mano que dure más", async () => {
  const { membresia } = await estado();
  const now = Date.parse("2027-01-10T00:00:00Z");
  const a = "2027-02-01T00:00:00.000Z";
  const b = "2027-03-01T00:00:00.000Z";
  assert.deepEqual(membresia([{ activa: true, vence_en: a }, { activa: true, vence_en: b }, { activa: false, vence_en: "2028-01-01T00:00:00Z" }], null, now), { plan: "premium_google", activa: true, vence_en: b });
  assert.equal(membresia([{ activa: true, vence_en: a }], { plan: "premium", activa: true, vence_en: null }, now), null, "manual sin vencimiento");
  assert.equal(membresia([{ activa: true, vence_en: a }], { plan: "premium", activa: true, vence_en: b }, now), null, "manual que dura más");
  assert.deepEqual(membresia([{ activa: true, vence_en: b }], { plan: "premium", activa: true, vence_en: a }, now), { plan: "premium_google", activa: true, vence_en: b });
  assert.deepEqual(membresia([{ activa: false, vence_en: a }], { plan: "premium_google", activa: true, vence_en: a }, now), { plan: "premium_google", activa: false, vence_en: a }, "se apaga la de Google");
  assert.equal(membresia([], { plan: "premium", activa: true, vence_en: b }, now), null, "nunca apaga una manual");
  assert.equal(membresia([], null, now), null);
});

/* ---------- app con puente simulado ---------- */
function bridge(o = {}) {
  const b = {
    calls: [],
    products: o.products !== undefined ? o.products : [{ identifier: "mensual", planIdentifier: "solvipath_premium", priceString: "US$ 2,99", title: "Premium" }],
    billing: o.billing !== undefined ? o.billing : true,
    purchases: o.purchases || [],
    purchase: o.purchase || (() => ({ productIdentifier: "solvipath_premium", purchaseToken: "tok-nuevo", purchaseState: "1" })),
  };
  const call = (name, fn) => (opts) => {
    b.calls.push([name, opts]);
    try {
      return Promise.resolve(fn(opts));
    } catch (e) {
      return Promise.reject(e);
    }
  };
  b.install = (win) => {
    // jsdom no trae crypto.subtle; el WebView de Android sí (https://localhost es un contexto seguro).
    if (!win.crypto.subtle) Object.defineProperty(win.crypto, "subtle", { configurable: true, value: crypto.webcrypto.subtle });
    win.Capacitor = {
      isNativePlatform: () => true,
      getPlatform: () => "android",
      Plugins: {
        NativePurchases: {
          isBillingSupported: call("isBillingSupported", () => ({ isBillingSupported: b.billing })),
          getProducts: call("getProducts", () => ({ products: b.products })),
          purchaseProduct: call("purchaseProduct", (x) => b.purchase(x)),
          getPurchases: call("getPurchases", () => ({ purchases: b.purchases })),
          manageSubscriptions: call("manageSubscriptions", () => undefined),
        },
      },
    };
  };
  b.names = () => b.calls.map((c) => c[0]);
  return b;
}

// El servidor falso imita a verificar-compra: valida el token y escribe la membresía.
function serverWith(valid) {
  const server = new FakeServer();
  server.verified = [];
  server.verifyPurchase = (body, uid) => {
    server.verified.push(body);
    if (!valid[body.purchaseToken]) return { data: { premium: false, reason: "not_found" }, error: null };
    server.memberships.set(uid, { user_id: uid, plan: "premium_google", activa: true, vence_en: FUTURE });
    return { data: { premium: true, vence_en: FUTURE, reason: null }, error: null };
  };
  return server;
}

async function signedIn(b, server, storage = ES) {
  const uid = server.addUser("a@ejemplo.test", "x12345678");
  const h = load({
    config: "test",
    server,
    beforeParse: b.install,
    storage: Object.assign({}, storage, { "nando-deudas-v1": JSON.stringify([debt("d1", "Uno")]), "mpdd-cloud-active-v1": "1", "sb-fake-auth-token": session("a@ejemplo.test", uid) }),
  });
  await waitFor(() => ["needsChoice", "synced"].includes(h.win.MPDDCloud.status().state), { label: "inicio de sesión" });
  if (h.win.MPDDCloud.status().state === "needsChoice") await h.win.MPDDCloud.resolveLink("merge");
  await waitFor(() => h.win.MPDDCloud.status().state === "synced", { label: "sincronizado" });
  return { h, uid };
}

test("app con sesión: compra Premium mensual, el servidor la valida y se quitan los anuncios", async () => {
  const b = bridge();
  const server = serverWith({ "tok-nuevo": true });
  const { h, uid } = await signedIn(b, server);
  await waitFor(() => h.doc.getElementById("premium-buy") && !h.doc.getElementById("premium-buy").disabled, { label: "botón de compra" });
  const btn = h.doc.getElementById("premium-buy");
  assert.equal(btn.textContent, "Mensual US$ 2,99 al mes Suscribirme");
  assert.ok(h.doc.getElementById("premium-restore"), "Restaurar compra");
  assert.match(h.doc.querySelector(".premium-info").textContent, /Se renueva al final de cada periodo hasta que la canceles en Google Play/);
  assert.equal(h.doc.getElementById("membership-remove-ads"), null, "ya no está el botón «Próximamente»");
  btn.click();
  await waitFor(() => h.win.MPDDMembership.isPremium(), { label: "Premium activo" });
  const opts = b.calls.find((c) => c[0] === "purchaseProduct")[1];
  assert.equal(opts.productIdentifier, "solvipath_premium");
  assert.equal(opts.planIdentifier, "mensual");
  assert.equal(opts.productType, "subs");
  assert.equal(opts.autoAcknowledgePurchases, false, "la reconoce el servidor");
  assert.equal(opts.appAccountToken, sha(uid), "hash del id, nunca el correo");
  assert.deepEqual(JSON.parse(JSON.stringify(server.verified.at(-1))), { purchaseToken: "tok-nuevo", productId: "solvipath_premium" });
  await waitFor(() => h.doc.getElementById("premium-manage"), { label: "Administrar" });
  assert.equal(h.doc.getElementById("premium-message").textContent, "¡Listo! Ya tienes Premium: no verás anuncios.");
  assert.equal(h.doc.getElementById("premium-buy"), null);
  h.doc.getElementById("premium-manage").click();
  await waitFor(() => b.names().includes("manageSubscriptions"), { label: "Google Play" });
  const writes = server.calls.filter((x) => x[0] === "table" && x[1] === "membresias" && x[2] !== "select");
  assert.equal(writes.length, 0, "el navegador nunca escribe en membresias");
});

test("app con sesión: los planes de 6 meses y anual son planes base de la misma suscripción", async () => {
  const b = bridge({
    products: ["anual", "mensual", "semestral"].map((identifier, i) => ({ identifier, planIdentifier: "solvipath_premium", price: [24.99, 2.99, 14.99][i], priceString: ["24,99", "2,99", "14,99"][i] })),
  });
  const { h } = await signedIn(b, serverWith({ "tok-nuevo": true }));
  await waitFor(() => h.doc.getElementById("premium-buy-6") && h.doc.getElementById("premium-restore"), { label: "planes" });
  assert.equal(h.doc.querySelectorAll(".premium-plan").length, 3);
  h.doc.getElementById("premium-buy-6").click();
  await waitFor(() => h.win.MPDDMembership.isPremium(), { label: "Premium activo" });
  const opts = b.calls.find((c) => c[0] === "purchaseProduct")[1];
  assert.deepEqual([opts.productIdentifier, opts.planIdentifier], ["solvipath_premium", "semestral"]);
});

test("app con sesión: al abrir, las suscripciones activas del teléfono se envían al servidor (renovación)", async () => {
  const b = bridge({ purchases: [{ productIdentifier: "solvipath_premium", purchaseToken: "tok-viejo", purchaseState: "1" }, { productIdentifier: "otra_cosa", purchaseToken: "x", purchaseState: "1" }] });
  const server = serverWith({ "tok-viejo": true });
  const { h } = await signedIn(b, server);
  await waitFor(() => h.win.MPDDMembership.isPremium(), { label: "Premium restaurado" });
  assert.deepEqual(JSON.parse(JSON.stringify(server.verified)), [{ purchaseToken: "tok-viejo", productId: "solvipath_premium" }], "solo el producto Premium");
  assert.equal(b.names().includes("purchaseProduct"), false);
});

test("app: «Restaurar compra» sin suscripciones avisa que no hay ninguna", async () => {
  const b = bridge();
  const server = serverWith({});
  const { h } = await signedIn(b, server);
  await waitFor(() => h.doc.getElementById("premium-restore"), { label: "restaurar" });
  h.doc.getElementById("premium-restore").click();
  await waitFor(() => (h.doc.getElementById("premium-message") || {}).textContent === "No encontramos una suscripción activa en esta cuenta de Google Play.", { label: "mensaje" });
  assert.equal(h.win.MPDDMembership.isPremium(), false);
});

test("app: compra cancelada por la persona no muestra error; compra pendiente avisa", async () => {
  const b = bridge({ purchase: () => Promise.reject(new Error("User cancelled the purchase")) });
  const server = serverWith({});
  const { h } = await signedIn(b, server);
  await waitFor(() => h.doc.getElementById("premium-buy") && !h.doc.getElementById("premium-buy").disabled, { label: "botón" });
  h.doc.getElementById("premium-buy").click();
  await sleep(150);
  assert.equal(h.doc.getElementById("premium-message"), null);
  assert.equal(server.verified.length, 0);
  b.purchase = () => ({ productIdentifier: "solvipath_premium", purchaseToken: "tok-p", purchaseState: "2" });
  h.doc.getElementById("premium-buy").click();
  await waitFor(() => (h.doc.getElementById("premium-message") || {}).textContent === "Tu pago está pendiente. Premium se activará cuando Google Play lo confirme.", { label: "pendiente" });
  assert.equal(server.verified.length, 0, "no se envía mientras está pendiente");
});

test("app sin sesión: no compra; pide iniciar sesión (ES y EN)", async () => {
  for (const [storage, msg, label] of [
    [ES, "Inicia sesión o crea una cuenta (arriba, en Cuenta) para suscribirte. Así tu Premium queda guardado aunque cambies de celular.", "Mensual US$ 2,99 al mes Suscribirme"],
    [EN, "Sign in or create an account (above, in Account) to subscribe. That way your Premium is kept even if you change phones.", "Monthly US$ 2,99 per month Subscribe"],
  ]) {
    const b = bridge();
    const h = load({ beforeParse: b.install, storage });
    await waitFor(() => h.doc.getElementById("premium-buy") && !h.doc.getElementById("premium-buy").disabled, { label: "botón" });
    assert.equal(h.doc.getElementById("premium-buy").textContent, label);
    assert.equal(h.doc.getElementById("premium-restore"), null);
    h.doc.getElementById("premium-buy").click();
    await waitFor(() => h.doc.getElementById("premium-message"), { label: "mensaje" });
    assert.equal(h.doc.getElementById("premium-message").textContent, msg);
    assert.equal(b.names().includes("purchaseProduct"), false);
    await closeAll();
  }
});

test("app: si Google Play no tiene el producto o no hay facturación, lo dice y no hay botón", async () => {
  for (const o of [{ products: [] }, { billing: false }]) {
    const b = bridge(o);
    const h = load({ beforeParse: b.install, storage: ES });
    await waitFor(() => /no está disponible/.test((h.doc.querySelector(".premium-info") || {}).textContent || ""), { label: "no disponible" });
    assert.equal(h.doc.getElementById("premium-buy"), null);
    await closeAll();
  }
});
