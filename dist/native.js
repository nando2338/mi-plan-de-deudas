/* SolviPath: comportamiento propio de las apps de Android (3.0) y iPhone (Capacitor).
   En la web este archivo no hace nada: sale de inmediato si no está dentro de la app.
   Plugins usados sin empaquetador mediante el puente de Capacitor: App, Browser, LocalNotifications. */
(function () {
  "use strict";
  const cap = window.Capacitor;
  const isNative = !!(cap && typeof cap.isNativePlatform === "function" && cap.isNativePlatform());
  const isIOS = isNative && typeof cap.getPlatform === "function" && cap.getPlatform() === "ios";
  window.MPDDNative = { isNative, isIOS };
  if (!isNative) return;

  const doc = document;
  doc.documentElement.classList.add("native-app");
  if (isIOS) {
    doc.documentElement.classList.add("native-ios");
    const install = doc.getElementById("installApp"); // la app ya está instalada: sin «Instala nuestra aplicación»
    if (install && install.closest("section")) install.closest("section").classList.add("native-install");
  }
  const SITE = "https://www.solvipath.com";
  const LEGAL = ["/privacidad.html", "/terminos.html", "/eliminar-cuenta.html"];

  function plugin(name) {
    try {
      return (cap.Plugins && cap.Plugins[name]) || (cap.registerPlugin ? cap.registerPlugin(name) : null);
    } catch (_) {
      return null;
    }
  }
  const App = plugin("App");
  const Browser = plugin("Browser");
  const LN = plugin("LocalNotifications");
  const SystemBars = plugin("SystemBars");
  const Badge = isIOS ? plugin("SolviBadge") : null; // ios/App/App/BadgePlugin.swift
  const lang = () => (doc.documentElement.lang === "en" ? "en" : "es");

  /* ---- Áreas seguras: el contenido se dibuja bajo las barras del sistema y native.css agrega el margen ---- */
  try {
    const m = doc.querySelector('meta[name="viewport"]');
    if (m && !/viewport-fit/.test(m.content)) m.content += ",viewport-fit=cover";
  } catch (_) {}
  try {
    if (SystemBars) {
      SystemBars.setStyle({ style: "DARK", bar: "StatusBar" }).catch(() => {}); // encabezado oscuro: íconos claros
      // En iPhone solo existe la barra de estado y el plugin ignora "bar": esta llamada dejaría el reloj oscuro.
      if (!isIOS) SystemBars.setStyle({ style: "LIGHT", bar: "NavigationBar" }).catch(() => {}); // barra inferior clara: íconos oscuros
    }
  } catch (_) {}

  /* ---- Sin service worker dentro de la app: Capacitor ya sirve los archivos locales ---- */
  try {
    if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations)
      navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => r.unregister())).catch(() => {});
    if (window.caches && caches.keys) caches.keys().then((ks) => ks.filter((k) => /^mpd-cache-/.test(k)).forEach((k) => caches.delete(k))).catch(() => {});
  } catch (_) {}

  /* ---- Enlaces externos: se abren en el navegador, no dentro de la app ---- */
  function externalUrl(href) {
    let u;
    try {
      u = new URL(href, location.href);
    } catch (_) {
      return null;
    }
    if (u.protocol === "mailto:" || u.protocol === "tel:") return u.href;
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (u.origin === location.origin) return LEGAL.includes(u.pathname) ? SITE + u.pathname + u.search + u.hash : null;
    return u.href;
  }
  function openExternal(url) {
    if (Browser && /^https?:/.test(url)) return Browser.open({ url }).catch(() => {});
    try {
      window.open(url, "_system");
    } catch (_) {}
  }
  doc.addEventListener(
    "click",
    (e) => {
      const a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
      if (!a || a.hasAttribute("download") || (a.href || "").startsWith("blob:")) return;
      const url = externalUrl(a.getAttribute("href"));
      if (!url) return;
      e.preventDefault();
      e.stopPropagation();
      openExternal(url);
    },
    true
  );
  const nativeOpen = window.open;
  window.open = function (url, target, features) {
    const ext = url ? externalUrl(String(url)) : null;
    if (ext) {
      openExternal(ext);
      return null;
    }
    return nativeOpen ? nativeOpen.call(window, url, target, features) : null;
  };

  /* ---- iPhone: los enlaces de descarga (respaldo, CSV, calendario) no hacen nada en el WebView.
     Se guarda el archivo en la caché de la app y se abre la hoja de compartir («Guardar en Archivos», correo…). ---- */
  if (isIOS) {
    const Filesystem = plugin("Filesystem");
    const Share = plugin("Share");
    const blobs = new Map();
    const create = URL.createObjectURL.bind(URL);
    const revoke = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = (b) => {
      const u = create(b);
      blobs.set(u, b);
      return u;
    };
    URL.revokeObjectURL = (u) => {
      blobs.delete(u);
      revoke(u);
    };
    const shareFile = async (blob, name) => {
      const path = String(name || "solvipath.txt").replace(/[^\w.-]+/g, "_");
      const saved = await Filesystem.writeFile({ path, data: await blob.text(), directory: "CACHE", encoding: "utf8" });
      try {
        await Share.share({ files: [saved.uri] });
      } catch (_) {
        /* la persona cerró la hoja de compartir */
      } finally {
        Filesystem.deleteFile({ path, directory: "CACHE" }).catch(() => {});
      }
    };
    doc.addEventListener(
      "click",
      (e) => {
        const a = e.target && e.target.closest ? e.target.closest("a[download]") : null;
        const blob = a && blobs.get(a.href);
        if (!blob) return;
        e.preventDefault();
        shareFile(blob, a.getAttribute("download")).catch(() => {});
      },
      true
    );
  }

  /* ---- Botón «atrás»: cierra diálogos y menús; en la pantalla principal sale de la app ---- */
  function backPressed() {
    const dlg = [...doc.querySelectorAll("dialog[open]")].pop();
    if (dlg) {
      const ev = new Event("cancel", { cancelable: true });
      dlg.dispatchEvent(ev);
      if (!ev.defaultPrevented && dlg.open) {
        if (typeof dlg.close === "function") dlg.close();
        else dlg.removeAttribute("open");
      }
      return;
    }
    const menu = doc.getElementById("account-menu");
    if (menu && !menu.hidden) {
      doc.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      if (!menu.hidden) menu.hidden = true;
      return;
    }
    if (window.MPDDSettings && window.MPDDSettings.back()) return; // de una pantalla de Configuración al menú
    const home = doc.querySelector('.bottom-nav [data-target]');
    const current = doc.querySelector('.bottom-nav [aria-current="page"], .bottom-nav .active, .bottom-nav [aria-selected="true"]');
    if (home && current && current !== home && typeof window.MPDDNavigate === "function") {
      window.MPDDNavigate(home.dataset.target);
      return;
    }
    if (App && App.exitApp) App.exitApp();
  }
  if (App) {
    App.addListener("backButton", backPressed);

    /* ---- Enlaces de los correos (confirmar cuenta y recuperar contraseña) ---- */
    const onUrl = (url) => {
      const u = String(url || "");
      if (!/^com\.solvipath\.app:\/\/auth\/callback/.test(u) && !/^https:\/\/www\.solvipath\.com\/auth\/callback/.test(u)) return;
      if (Browser && Browser.close) Browser.close().catch(() => {});
      const run = () => (window.MPDDCloud && window.MPDDCloud.handleAuthUrl ? window.MPDDCloud.handleAuthUrl(u) : null);
      run();
    };
    App.addListener("appUrlOpen", (e) => onUrl(e && e.url));
    // Si la app se abrió desde el enlace (estaba cerrada), lo procesa al iniciar.
    if (App.getLaunchUrl) App.getLaunchUrl().then((r) => r && r.url && onUrl(r.url)).catch(() => {});
    App.addListener("resume", () => setTimeout(() => {
      tidyDelivered();
      rescheduleSoon();
    }, 0));
  }

  /* ---- Notificaciones locales: recordatorios de pago (funcionan con la app cerrada) ---- */
  const CHANNEL = "recordatorios-pago";
  const OPT_KEY = "mpdd-foreground-notices-enabled-v1";
  const ASKED_KEY = "mpdd-native-permiso-pedido-v1"; // el permiso se pide solo una vez de forma automática
  const MAP_KEY = "mpdd-native-avisos-v1"; // id del aviso → pago al que corresponde (para el número del ícono)
  const HORIZON_DAYS = 45;
  const T = {
    es: { title: "Avisos de pago en este teléfono", intro: "Llegan aunque la app esté cerrada y sin conexión. El ícono de la app muestra cuántos pagos tienes pendientes.", enable: "Recibir avisos de pago", time: "Hora del aviso", days: "Avisar con anticipación", d1: "1 día", d3: "3 días", d7: "7 días", on: "Avisos activados.", off: "Avisos desactivados.", denied: "El permiso de notificaciones está desactivado. Actívalo en los ajustes del teléfono para recibir avisos.", err: "No se pudieron programar los avisos.", channel: "Recordatorios de pago", chDesc: "Avisos de pagos y gastos fijos próximos", nTitle: "SolviPath", count: (n) => "Avisos programados: " + n + "." },
    en: { title: "Payment alerts on this phone", intro: "They arrive even when the app is closed and offline. The app icon shows how many payments are pending.", enable: "Get payment alerts", time: "Alert time", days: "Notify in advance", d1: "1 day", d3: "3 days", d7: "7 days", on: "Alerts turned on.", off: "Alerts turned off.", denied: "Notification permission is off. Turn it on in the phone settings to receive alerts.", err: "Alerts could not be scheduled.", channel: "Payment reminders", chDesc: "Alerts for upcoming payments and fixed expenses", nTitle: "SolviPath", count: (n) => "Scheduled alerts: " + n + "." },
  };
  const tx = () => T[lang()];
  const S = () => window.MPDDSchedule;
  const enabled = () => {
    try {
      return localStorage.getItem(OPT_KEY) === "true";
    } catch (_) {
      return false;
    }
  };
  function hash(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
    return Math.abs(h) % 2000000000;
  }
  /* ¿Sigue pendiente la cuota de esta deuda con vencimiento `due`? (sin pago registrado y con saldo) */
  function debtPending(debt, due, today) {
    if (!debt || !(Number(debt.balance) > 0)) return false;
    try {
      const inst = S().installments([debt], { from: due, to: due, today }).find((i) => i.dueDate === due);
      if (inst && inst.payment) return false;
    } catch (_) {}
    return true;
  }
  function gastoPending(id, due, today) {
    try {
      const list = window.MPDDGastos.list();
      if (!list.some((g) => String(g.id) === id)) return false;
      const o = window.MPDDGastosCore.occurrences(list, { from: due, to: due, today }).find((x) => String(x.gastoId) === id && x.dueDate === due);
      return !(o && o.payment);
    } catch (_) {
      return true;
    }
  }
  /* El aviso sigue contando en el ícono solo si es de un pago que todavía no se registró. */
  function stillPending(pay, today) {
    const [kind, rawId, due] = String(pay || "").split("|");
    if (kind === "deuda") {
      if (!window.MPDDApp || window.MPDDApp.isLocked()) return true;
      const debt = window.MPDDApp.debts().find((d) => String(d.id) === rawId);
      return debtPending(debt, due, today);
    }
    if (kind === "gasto") return gastoPending(rawId, due, today);
    return false; // fecha de corte u otro aviso informativo: se da por visto al abrir la app
  }
  function collect() {
    const R = window.DebtReminders;
    if (!R || !window.MPDDApp || window.MPDDApp.isLocked()) return [];
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const today = R.dateInZone(new Date(), zone);
    let prefs = {};
    try {
      const raw = localStorage.getItem("nando-recordatorios-v1");
      prefs = raw === null ? {} : JSON.parse(raw);
      if (!prefs || typeof prefs !== "object" || Array.isArray(prefs)) prefs = {};
    } catch (_) {
      prefs = {};
    }
    const cfg = S() ? S().readAvisos(localStorage) : { time: "08:00", daysBefore: 3 };
    const out = [];
    for (const debt of window.MPDDApp.debts()) {
      const p = Object.prototype.hasOwnProperty.call(prefs, String(debt.id)) && prefs[String(debt.id)] && typeof prefs[String(debt.id)] === "object" ? prefs[String(debt.id)] : {};
      const before = Number.isInteger(p.beforeDays) ? p.beforeDays : cfg.daysBefore;
      let evs = [];
      try {
        evs = R.schedule([{ id: String(debt.id), name: String(debt.name), cutoffDay: p.cutoffDay, paymentDay: p.paymentDay ?? debt.due ?? null, cutoffEnabled: p.cutoffEnabled, paymentEnabled: p.paymentEnabled, paidThrough: p.paidThrough }], { today, offsets: p.sameDay === false ? [before] : [before, 0], daysAhead: HORIZON_DAYS, locale: lang() });
      } catch (_) {
        evs = [];
      }
      for (const e of evs) {
        const pay = (e.kind === "payment" ? "deuda|" : "corte|") + String(debt.id) + "|" + e.targetDate;
        if (e.kind === "payment" && !debtPending(debt, e.targetDate, today)) continue; // ya pagado: no se avisa
        out.push({ key: e.key, pay, date: e.notifyDate, body: R.message(e, lang()) });
      }
    }
    // Gastos fijos: se evalúa cada día del horizonte con las mismas reglas de la app.
    try {
      if (window.MPDDGastos && window.MPDDGastosCore) {
        const list = window.MPDDGastos.list();
        for (let i = 0; i <= HORIZON_DAYS; i++) {
          const day = R.shift(today, i);
          for (const g of window.MPDDGastosCore.reminders(list, { today: day, daysBefore: cfg.daysBefore })) out.push({ key: g.key, pay: "gasto|" + String(g.gastoId) + "|" + g.dueDate, date: day, body: window.MPDDGastosCore.reminderMessage(g, lang()) });
        }
      }
    } catch (_) {}
    return out;
  }
  function at(date, hhmm) {
    const [y, m, d] = date.split("-").map(Number);
    const [hh, mm] = String(hhmm || "08:00").split(":").map(Number);
    return new Date(y, m - 1, d, hh, mm, 0, 0);
  }
  async function ensureChannel() {
    if (LN && LN.createChannel) await LN.createChannel({ id: CHANNEL, name: tx().channel, description: tx().chDesc, importance: 4, visibility: 1, vibration: true });
  }
  async function permission(request) {
    if (!LN) return "denied";
    let p = await LN.checkPermissions();
    if (p.display === "prompt" || p.display === "prompt-with-rationale") {
      if (!request) return p.display;
      p = await LN.requestPermissions();
    }
    return p.display;
  }
  let busy = false,
    again = false,
    lastCount = 0;
  async function reschedule() {
    if (!LN) return 0;
    if (busy) {
      again = true;
      return lastCount;
    }
    busy = true;
    try {
      const pending = await LN.getPending();
      if (pending && pending.notifications && pending.notifications.length) await LN.cancel({ notifications: pending.notifications.map((n) => ({ id: n.id })) });
      if (!enabled() || (await permission(false)) !== "granted") {
        lastCount = 0;
        return 0;
      }
      await ensureChannel();
      const cfg = S() ? S().readAvisos(localStorage) : { time: "08:00" };
      const now = Date.now();
      const seen = new Set();
      const list = [];
      for (const e of collect()) {
        if (seen.has(e.key)) continue;
        seen.add(e.key);
        const when = at(e.date, cfg.time);
        if (when.getTime() <= now) continue;
        list.push({ id: hash(e.key), pay: e.pay, title: tx().nTitle, body: e.body, channelId: CHANNEL, schedule: { at: when, allowWhileIdle: true }, smallIcon: "ic_stat_solvipath", badge: 1 }); // badge: cada pago pendiente suma 1 al número del ícono
      }
      list.sort((a, b) => a.schedule.at - b.schedule.at);
      const batch = list.slice(0, 60); // Android limita las alarmas por app y iPhone admite 64; se reprograma al abrir la app.
      if (isIOS) {
        // En iPhone `badge` es el número total del ícono, no una suma: cada aviso lleva los pagos avisados hasta ese día.
        const pays = new Set(deliveredPays);
        for (const n of batch) n.badge = pays.add(n.pay).size;
      }
      const map = readMap();
      for (const n of batch) {
        map[n.id] = { p: n.pay, t: n.schedule.at.getTime() };
        delete n.pay;
      }
      writeMap(map);
      if (batch.length) await LN.schedule({ notifications: batch });
      lastCount = batch.length;
      return lastCount;
    } finally {
      busy = false;
      if (again) {
        again = false;
        rescheduleSoon();
      }
    }
  }
  function readMap() {
    try {
      const m = JSON.parse(localStorage.getItem(MAP_KEY) || "{}");
      return m && typeof m === "object" && !Array.isArray(m) ? m : {};
    } catch (_) {
      return {};
    }
  }
  function writeMap(m) {
    try {
      localStorage.setItem(MAP_KEY, JSON.stringify(m));
    } catch (_) {}
  }
  /* Número del ícono = pagos pendientes (como los mensajes sin leer de WhatsApp).
     Cada aviso entregado vale 1. Al abrir la app, al volver a ella y al registrar un pago:
     - se quitan los avisos de pagos ya registrados, de deudas o gastos borrados y las fechas de corte;
     - si un mismo pago tiene dos avisos (p. ej. 3 días antes y el mismo día), queda solo el más reciente.
     Así el número baja solo cuando el pago se registra. */
  let tidying = false;
  let deliveredPays = []; // pagos pendientes con aviso en la barra (para el número del ícono en iPhone)
  async function tidyDelivered() {
    if (!LN || !LN.getDeliveredNotifications || tidying) return;
    tidying = true;
    try {
      const R = window.DebtReminders;
      const today = R ? R.dateInZone(new Date(), Intl.DateTimeFormat().resolvedOptions().timeZone) : new Date().toISOString().slice(0, 10);
      const res = await LN.getDeliveredNotifications();
      const delivered = (res && res.notifications) || [];
      const map = readMap();
      const keep = new Map(); // pago → id del aviso que se queda
      const remove = [];
      for (const n of delivered) {
        const entry = map[n.id];
        const pay = entry && entry.p;
        if (!pay || !stillPending(pay, today)) {
          remove.push(n);
          continue;
        }
        const item = { n, t: Number(entry.t) || 0 };
        if (keep.has(pay)) {
          const prev = keep.get(pay); // ambos son del mismo pago: queda el más reciente
          const newer = item.t >= prev.t ? item : prev;
          remove.push(newer === item ? prev.n : item.n);
          keep.set(pay, newer);
        } else keep.set(pay, item);
      }
      if (remove.length) {
        if (LN.removeDeliveredNotifications) await LN.removeDeliveredNotifications({ notifications: remove });
        else if (LN.removeDeliveredNotificationsById) await LN.removeDeliveredNotificationsById({ ids: remove.map((n) => n.id) });
      }
      deliveredPays = [...keep.keys()];
      if (Badge) await Badge.set({ count: keep.size }).catch(() => {});
      // Olvida los avisos que ya no están ni programados ni en la barra.
      const pending = await LN.getPending().catch(() => null);
      const alive = new Set([...keep.values()].map((k) => String(k.n.id)).concat(((pending && pending.notifications) || []).map((n) => String(n.id))));
      for (const id of Object.keys(map)) if (!alive.has(id)) delete map[id];
      writeMap(map);
    } catch (_) {
    } finally {
      tidying = false;
    }
  }
  window.MPDDNative.tidyDelivered = tidyDelivered;
  setTimeout(tidyDelivered, 1500);

  /* Primera vez: si hay deudas o gastos fijos y la persona nunca activó ni desactivó los avisos,
     se pide el permiso una sola vez y, si lo concede, los avisos quedan activados. */
  function hasData() {
    try {
      if (window.MPDDApp && !window.MPDDApp.isLocked() && window.MPDDApp.debts().length) return true;
    } catch (_) {}
    try {
      if (window.MPDDGastos && window.MPDDGastos.list().length) return true;
    } catch (_) {}
    return false;
  }
  let asking = false;
  async function autoAsk() {
    if (!LN || asking) return;
    try {
      if (localStorage.getItem(OPT_KEY) !== null || localStorage.getItem(ASKED_KEY) !== null || !hasData()) return;
      asking = true;
      localStorage.setItem(ASKED_KEY, "1");
      const p = await permission(true);
      if (p !== "granted") return;
      localStorage.setItem(OPT_KEY, "true");
      const n = await reschedule();
      showEnabled();
      doc.dispatchEvent(new Event("mpdd:avisoschange"));
      if (statusEl) statusEl.textContent = tx().on + " " + tx().count(n);
    } catch (_) {
    } finally {
      asking = false;
    }
  }
  window.MPDDNative.autoAsk = autoAsk;

  let timer = null;
  function rescheduleSoon() {
    clearTimeout(timer);
    timer = setTimeout(() => reschedule().then(refreshStatus).catch(() => {}), 1500);
  }
  window.MPDDNative.reschedule = reschedule;

  /* ---- Bloque de ajustes (reemplaza al de avisos web, que no aplica dentro de la app) ---- */
  let statusEl = null;
  let showEnabled = () => {}; // pone el interruptor como está guardado
  function refreshStatus() {
    showEnabled();
    if (statusEl && enabled()) statusEl.textContent = tx().on + " " + tx().count(lastCount);
  }
  function buildBlock() {
    const title = doc.getElementById("notificaciones-title");
    if (!title || doc.getElementById("native-reminders")) return !!doc.getElementById("native-reminders");
    const web = title.nextElementSibling;
    if (web) web.hidden = true;
    const box = doc.createElement("div");
    box.id = "native-reminders";
    box.className = "settings-block native-reminders";
    const intro = doc.createElement("p");
    intro.className = "label";
    const row1 = doc.createElement("label");
    row1.className = "switch-row";
    const onText = doc.createElement("span");
    const on = doc.createElement("input");
    on.type = "checkbox";
    on.setAttribute("role", "switch");
    on.id = "native-enabled";
    row1.append(onText, on);
    const row2 = doc.createElement("div");
    row2.className = "native-options";
    const tl = doc.createElement("label");
    tl.htmlFor = "native-time";
    const time = doc.createElement("input");
    time.type = "time";
    time.id = "native-time";
    const dl = doc.createElement("div");
    dl.id = "native-days-label";
    const days = doc.createElement("div");
    days.id = "native-days";
    days.className = "switch";
    days.setAttribute("role", "group");
    days.setAttribute("aria-labelledby", dl.id);
    const dayButtons = [1, 3, 7].map((n) => {
      const b = doc.createElement("button");
      b.type = "button";
      b.dataset.days = String(n);
      b.addEventListener("click", () => {
        pickDays(n);
        change();
      });
      days.append(b);
      return b;
    });
    let daysBefore = 3;
    function pickDays(n) {
      daysBefore = n;
      for (const b of dayButtons) {
        const active = Number(b.dataset.days) === n;
        b.classList.toggle("active", active);
        b.setAttribute("aria-pressed", String(active));
      }
    }
    row2.append(tl, time, dl, days);
    statusEl = doc.createElement("p");
    statusEl.className = "status";
    statusEl.setAttribute("role", "status");
    box.append(row1, intro, row2, statusEl);
    showEnabled = () => {
      on.checked = enabled();
      row2.hidden = !on.checked;
    };
    title.after(box);
    function text() {
      const t = tx();
      title.textContent = t.title;
      intro.textContent = t.intro;
      onText.textContent = t.enable;
      tl.textContent = t.time;
      dl.textContent = t.days;
      [t.d1, t.d3, t.d7].forEach((s, i) => (dayButtons[i].textContent = s));
    }
    function load() {
      const cfg = S() ? S().readAvisos(localStorage) : { time: "08:00", daysBefore: 3 };
      time.value = cfg.time;
      pickDays(cfg.daysBefore);
    }
    function save() {
      const v = { daysBefore };
      if (time.value) v.time = time.value;
      try {
        localStorage.setItem(S().AVISOS_KEY, JSON.stringify(v));
        doc.dispatchEvent(new Event("mpdd:avisoschange"));
      } catch (_) {}
    }
    text();
    load();
    showEnabled();
    if (enabled()) rescheduleSoon();
    on.addEventListener("change", async () => {
      const want = on.checked;
      on.disabled = true;
      try {
        if (want) {
          localStorage.setItem(ASKED_KEY, "1");
          const p = await permission(true); // también se pide aquí, cuando la persona activa los avisos
          if (p !== "granted") {
            statusEl.textContent = tx().denied;
            return;
          }
        }
        localStorage.setItem(OPT_KEY, String(want));
        if (want) save();
        else doc.dispatchEvent(new Event("mpdd:avisoschange"));
        const n = await reschedule();
        statusEl.textContent = want ? tx().on + " " + tx().count(n) : tx().off;
      } catch (_) {
        statusEl.textContent = tx().err;
      } finally {
        on.disabled = false;
        showEnabled();
      }
    });
    const change = () => {
      save();
      if (enabled()) rescheduleSoon();
    };
    time.addEventListener("change", change);
    doc.addEventListener("deudas:languagechange", () => {
      text();
      refreshStatus();
      if (enabled()) rescheduleSoon();
    });
    return true;
  }
  let tries = 0;
  const iv = setInterval(() => {
    if (buildBlock() || ++tries > 20) clearInterval(iv);
  }, 400);

  // Reprograma cuando cambian las deudas, los pagos o los gastos.
  for (const ev of ["mpdd:localchange", "mpdd:gastoschange", "mpdd:avisoschange", "storage"]) doc.addEventListener(ev, () => enabled() && rescheduleSoon());
  // Al agregar la primera deuda o gasto fijo se ofrece activar los avisos.
  for (const ev of ["mpdd:localchange", "mpdd:gastoschange"]) doc.addEventListener(ev, () => setTimeout(autoAsk, 800));
  // Al registrar un pago, su aviso sale de la barra y el número del ícono baja.
  for (const ev of ["mpdd:localchange", "mpdd:gastoschange", "storage"]) doc.addEventListener(ev, () => setTimeout(tidyDelivered, 300));
  setTimeout(autoAsk, 2500);
  window.addEventListener("storage", () => enabled() && rescheduleSoon());
  if (enabled()) setTimeout(rescheduleSoon, 3000);
})();
