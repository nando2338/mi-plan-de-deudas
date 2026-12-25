/* 3.2.3: «Más» es un menú y cada tema abre su propia pantalla. */
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { load, closeAll, waitFor, sleep, debt } = require("./harness");
const { FakeServer } = require("./fake-supabase");
test.afterEach(closeAll);
const ES = { "deudas-lang-v1": "es" };
const $ = (h, id) => h.doc.getElementById(id);
const PAGES = ["cuenta", "premium", "avisos", "calendario", "exportar", "respaldo"];
const visible = (h) => PAGES.filter((p) => !$(h, "cfg-" + p).hidden);
const row = (h, label) => [...h.doc.querySelectorAll(".cfg-menu .cfg-row")].find((r) => r.textContent.includes(label));

test("menú: cada fila abre su pantalla, «volver» regresa y la pestaña Más siempre empieza en el menú", async () => {
  const h = load({ storage: ES });
  await sleep(30);
  h.win.MPDDNavigate("more");
  assert.deepEqual(visible(h), []);
  assert.ok(h.doc.body.classList.contains("cfg-view"));
  assert.equal(h.doc.querySelector(".cfg-bar h2").textContent, "Configuración");
  for (const [label, key, title, inside] of [
    ["Avisos de pago", "avisos", "Avisos de pago", "#push-enable"],
    ["Agregar pagos a mi calendario", "calendario", "Pagos en mi calendario", "#ics-download"],
    ["Exportar pagos", "exportar", "Exportar pagos", "#csv-export"],
    ["Respaldos", "respaldo", "Respaldos", "#export"],
  ]) {
    row(h, label).click();
    assert.deepEqual(visible(h), [key]);
    assert.ok(h.doc.querySelector("#cfg-" + key + " " + inside), inside);
    assert.equal(h.doc.querySelector(".cfg-bar h2").textContent, title);
    h.doc.querySelector(".cfg-back").click();
    assert.deepEqual(visible(h), []);
  }
  h.doc.querySelector(".cfg-premium").click();
  assert.ok($(h, "cfg-premium").contains($(h, "premium-box")));
  h.win.MPDDNavigate("home");
  assert.equal(h.doc.body.classList.contains("cfg-view"), false, "el encabezado normal vuelve en las demás pestañas");
  assert.equal(h.win.MPDDSettings.back(), false);
  h.win.MPDDNavigate("more");
  assert.deepEqual(visible(h), []);
});

test("menú: moneda, idioma y sugerencias funcionan desde la fila", async () => {
  const h = load({ storage: ES });
  await sleep(30);
  h.win.MPDDNavigate("more");
  h.doc.querySelector('.cfg-menu [data-cur="COP"]').click();
  assert.equal(h.win.localStorage.getItem("deudas-currency-pref-v1"), "COP");
  [...h.doc.querySelectorAll(".cfg-lang button")][1].click();
  assert.equal(h.doc.documentElement.lang, "en");
  assert.equal(h.doc.querySelector(".cfg-bar h2").textContent, "Settings");
  await sleep(20);
  const words = h.doc.querySelector(".cfg-menu").textContent;
  assert.match(words, /Payment alerts.*Currency.*Language.*Backups and restore.*Privacy policy.*Delete account and data/);
  assert.doesNotMatch(words, /Moneda|Idioma|Avisos|Eliminar/);
  $(h, "sug-open-more").click();
  assert.ok(h.doc.querySelector("dialog[open]"));
});

test("cuenta: invitación sin sesión; con sesión, correo y «Eliminar cuenta» abre la confirmación", async () => {
  const server = new FakeServer();
  server.addUser("persona@ejemplo.test", "x12345678");
  const h = load({ config: "test", server, storage: ES });
  await waitFor(() => !h.doc.querySelector(".cfg-invite").hidden, { label: "invitación" });
  const remove = () => [...h.doc.querySelectorAll(".cfg-danger")].filter((n) => !n.hidden);
  assert.equal(remove().length, 1);
  assert.equal(remove()[0].getAttribute("href"), "/eliminar-cuenta.html");
  h.doc.querySelector(".cfg-register").click();
  assert.ok($(h, "account-auth-dialog").open);
  await h.win.MPDDCloud.signIn("persona@ejemplo.test", "x12345678");
  await waitFor(() => h.doc.querySelector(".cfg-email").textContent === "persona@ejemplo.test", { label: "correo" });
  assert.equal(h.doc.querySelector(".cfg-invite").hidden, true);
  assert.equal(remove().length, 1);
  await waitFor(() => h.doc.querySelector("#account-root .danger"), { label: "panel" });
  remove()[0].click();
  assert.ok($(h, "account-dialog").open);
});

test("premium: showMembership abre directamente la pantalla de Membresía", async () => {
  const h = load({ storage: Object.assign({ "nando-deudas-v1": JSON.stringify([debt("d1", "Uno")]) }, ES) });
  await sleep(30);
  h.win.MPDDPremium.showMembership();
  assert.equal($(h, "view-more").hidden, false);
  assert.deepEqual(visible(h), ["premium"]);
});
