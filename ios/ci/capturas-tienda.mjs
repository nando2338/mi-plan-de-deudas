// Deja la ficha de App Store Connect como dice el repositorio (no envía nada a revisión):
//  - capturas de ios/tienda/<idioma>/ y descripción de ios/tienda-textos/<idioma>.txt en la versión en preparación;
//  - número de versión de dist/app-version.js, su compilación más reciente ya procesada y la nota de Premium al revisor;
//  - texto de los tres planes de Premium y su captura de revisión (ios/revision/premium.png).
// Reemplaza las capturas que hubiera del mismo tamaño. Usa los Secrets APPSTORE_* de IOS.md.
import { createHash, sign } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const APP_ID = "6851428265";
const TIPO = "APP_IPHONE_67"; // Apple agrupa aquí las de 6,9" (1320 x 2868)
const CARPETA = new URL("../tienda", import.meta.url).pathname;
const { APPSTORE_KEY_P8, APPSTORE_KEY_ID, APPSTORE_ISSUER_ID } = process.env;

const b64 = (v) => Buffer.from(typeof v === "string" ? v : JSON.stringify(v)).toString("base64url");
function token() {
  const ahora = Math.floor(Date.now() / 1000);
  const datos = `${b64({ alg: "ES256", kid: APPSTORE_KEY_ID, typ: "JWT" })}.${b64({
    iss: APPSTORE_ISSUER_ID, iat: ahora, exp: ahora + 600, aud: "appstoreconnect-v1",
  })}`;
  const firma = sign("sha256", Buffer.from(datos), { key: APPSTORE_KEY_P8, dsaEncoding: "ieee-p1363" });
  return `${datos}.${firma.toString("base64url")}`;
}

async function api(metodo, ruta, cuerpo) {
  const r = await fetch(`https://api.appstoreconnect.apple.com/v1/${ruta}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${token()}`, "Content-Type": "application/json" },
    body: cuerpo && JSON.stringify({ data: cuerpo }),
  });
  const texto = await r.text();
  if (!r.ok) throw new Error(`${metodo} ${ruta}: ${r.status} ${texto}`);
  return texto ? JSON.parse(texto).data : null;
}
const SUSCRIPCIONES = ["6851431871", "6851473112", "6851475104"]; // mensual, 6 meses y anual
const TEXTO_PREMIUM = { "es-MX": "Sin anuncios + avalancha y bola de nieve", "en-US": "No ads + avalanche and snowball methods" }; // máximo 45
async function subirPartes(operaciones, archivo, nombre) {
  for (const o of operaciones) {
    const r = await fetch(o.url, {
      method: o.method,
      headers: Object.fromEntries(o.requestHeaders.map((h) => [h.name, h.value])),
      body: archivo.subarray(o.offset, o.offset + o.length),
    });
    if (!r.ok) throw new Error(`Subida de ${nombre}: ${r.status}`);
  }
}
const relacion = (nombre, type, id) => ({ [nombre]: { data: { type, id } } });

if (process.env.SOLO_ESTADO === "true") { // solo lee: en qué va la revisión
  for (const v of await api("GET", `apps/${APP_ID}/appStoreVersions?limit=3`)) console.log("Estado", v.attributes.versionString, v.attributes.appStoreState);
  for (const e of await api("GET", `reviewSubmissions?filter[app]=${APP_ID}&limit=3`)) console.log("Envío", e.attributes.submittedDate, e.attributes.state);
  for (const id of SUSCRIPCIONES) console.log("Plan", id, (await api("GET", `subscriptions/${id}`)).attributes.state);
  process.exit(0);
}
const versiones = await api("GET", `apps/${APP_ID}/appStoreVersions?filter[platform]=IOS&filter[appStoreState]=PREPARE_FOR_SUBMISSION,REJECTED,DEVELOPER_REJECTED,METADATA_REJECTED`);
if (versiones.length !== 1) throw new Error(`Se esperaba 1 versión en preparación y hay ${versiones.length}`);
console.log("Versión", versiones[0].attributes.versionString);
const idVersion = versiones[0].id;
const numero = readFileSync(new URL("../../dist/app-version.js", import.meta.url), "utf8").match(/VERSION='([\d.]+)'/)[1];
if (versiones[0].attributes.versionString !== numero) {
  await api("PATCH", `appStoreVersions/${idVersion}`, { type: "appStoreVersions", id: idVersion, attributes: { versionString: numero } });
  console.log("Versión cambiada a", numero);
}
const [compilacion] = await api("GET", `builds?filter[app]=${APP_ID}&filter[preReleaseVersion.version]=${numero}&filter[processingState]=VALID&sort=-uploadedDate&limit=1`);
if (compilacion) {
  await api("PATCH", `appStoreVersions/${idVersion}/relationships/build`, { type: "builds", id: compilacion.id });
  console.log("Compilación", compilacion.attributes.version);
} else console.log("AVISO: no hay compilación procesada de", numero);
const revisor = await api("GET", `appStoreVersions/${idVersion}/appStoreReviewDetail`);
const NOTA = "Premium is in More > Membership, with monthly, 6-month and yearly plans. It removes ads and unlocks the avalanche and snowball payoff methods (their results and building a payment plan with them). Debts, reminders, calendar, charts, free monthly money and minimum payments are free.";
const notas = (revisor?.attributes.notes ?? "").replace(/Premium (\(solvipath_premium\) )?is in More > Membership[\s\S]*$/, NOTA);
if (notas.includes(NOTA)) {
  await api("PATCH", `appStoreReviewDetails/${revisor.id}`, { type: "appStoreReviewDetails", id: revisor.id, attributes: { notes: notas } });
  console.log("Notas del revisor al día");
} else console.log("AVISO: las notas del revisor no tienen el párrafo de Premium");
const textos = await api("GET", `appStoreVersions/${idVersion}/appStoreVersionLocalizations`);

for (const idioma of readdirSync(CARPETA)) {
  const texto = textos.find((t) => t.attributes.locale === idioma);
  if (!texto) throw new Error(`Falta el idioma ${idioma} en la ficha`);
  await api("PATCH", `appStoreVersionLocalizations/${texto.id}`, {
    type: "appStoreVersionLocalizations",
    id: texto.id,
    attributes: { description: readFileSync(new URL(`../tienda-textos/${idioma}.txt`, import.meta.url), "utf8").trim() },
  });
  console.log("Descripción", idioma);
  const grupos = await api("GET", `appStoreVersionLocalizations/${texto.id}/appScreenshotSets`);
  const grupo = grupos.find((g) => g.attributes.screenshotDisplayType === TIPO) ?? await api("POST", "appScreenshotSets", {
    type: "appScreenshotSets",
    attributes: { screenshotDisplayType: TIPO },
    relationships: relacion("appStoreVersionLocalization", "appStoreVersionLocalizations", texto.id),
  });
  for (const vieja of await api("GET", `appScreenshotSets/${grupo.id}/appScreenshots`)) await api("DELETE", `appScreenshots/${vieja.id}`);

  const ids = [];
  for (const nombre of readdirSync(join(CARPETA, idioma)).sort()) {
    const archivo = readFileSync(join(CARPETA, idioma, nombre));
    const captura = await api("POST", "appScreenshots", {
      type: "appScreenshots",
      attributes: { fileName: nombre, fileSize: archivo.length },
      relationships: relacion("appScreenshotSet", "appScreenshotSets", grupo.id),
    });
    await subirPartes(captura.attributes.uploadOperations, archivo, nombre);
    await api("PATCH", `appScreenshots/${captura.id}`, {
      type: "appScreenshots",
      id: captura.id,
      attributes: { uploaded: true, sourceFileChecksum: createHash("md5").update(archivo).digest("hex") },
    });
    ids.push([captura.id, nombre]);
  }
  for (const [id, nombre] of ids) {
    let estado;
    for (let i = 0; i < 30; i++) {
      estado = (await api("GET", `appScreenshots/${id}`)).attributes.assetDeliveryState;
      if (estado.state === "COMPLETE" || estado.state === "FAILED") break;
      await new Promise((ok) => setTimeout(ok, 5000));
    }
    if (estado.state !== "COMPLETE") throw new Error(`${idioma}/${nombre}: ${JSON.stringify(estado)}`);
    console.log("Lista", idioma, nombre);
  }
}

const revision = readFileSync(new URL("../revision/premium.png", import.meta.url));
for (const id of SUSCRIPCIONES) {
  for (const t of await api("GET", `subscriptions/${id}/subscriptionLocalizations`)) {
    const description = TEXTO_PREMIUM[t.attributes.locale];
    if (!description || t.attributes.description === description) continue;
    await api("PATCH", `subscriptionLocalizations/${t.id}`, { type: "subscriptionLocalizations", id: t.id, attributes: { description } });
  }
  const vieja = await api("GET", `subscriptions/${id}/appStoreReviewScreenshot`).catch((e) => {
    if (/: 404 /.test(e.message)) return null;
    throw e;
  });
  if (vieja) await api("DELETE", `subscriptionAppStoreReviewScreenshots/${vieja.id}`);
  const captura = await api("POST", "subscriptionAppStoreReviewScreenshots", {
    type: "subscriptionAppStoreReviewScreenshots",
    attributes: { fileName: "premium.png", fileSize: revision.length },
    relationships: relacion("subscription", "subscriptions", id),
  });
  await subirPartes(captura.attributes.uploadOperations, revision, "premium.png");
  await api("PATCH", `subscriptionAppStoreReviewScreenshots/${captura.id}`, {
    type: "subscriptionAppStoreReviewScreenshots",
    id: captura.id,
    attributes: { uploaded: true, sourceFileChecksum: createHash("md5").update(revision).digest("hex") },
  });
  // El estado del plan cambia cuando Apple termina de procesar la captura.
  let plan, entrega;
  for (let i = 0; i < 12; i++) {
    entrega = (await api("GET", `subscriptionAppStoreReviewScreenshots/${captura.id}`)).attributes.assetDeliveryState;
    plan = (await api("GET", `subscriptions/${id}`)).attributes;
    if (plan.state !== "MISSING_METADATA") break;
    await new Promise((ok) => setTimeout(ok, 5000));
  }
  const idiomas = (await api("GET", `subscriptions/${id}/subscriptionLocalizations`)).map((t) => `${t.attributes.locale}:${t.attributes.state}`);
  console.log("Plan", id, plan.state, "captura", entrega?.state, JSON.stringify(entrega?.errors ?? []), idiomas.join(" "), "periodo", plan.subscriptionPeriod);
}
for (const t of await api("GET", "subscriptionGroups/22748926/subscriptionGroupLocalizations")) console.log("Grupo", t.attributes.locale, t.attributes.name, t.attributes.state);
