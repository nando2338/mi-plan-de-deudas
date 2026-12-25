/* 3.2.3: la pestaña «Más» es un menú corto y cada tema abre su propia pantalla.
   No crea funciones nuevas: reparte en pantallas los bloques que ya dibujaron navigation-views.js,
   account-ui.js, membresia.js, ajustes-v12.js y sugerencias.js. Se carga antes de native.js, que busca
   el bloque de avisos por su título (#notificaciones-title), por eso ese título y su bloque van juntos.
   MPDDSettings.open(pantalla) la usan los avisos que llevan a Cuenta o a Membresía. */
(function () {
  "use strict";
  const doc = document;
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", build); // después de membresia.js
  else build();
  function build() {
    const view = doc.getElementById("view-more");
    const more = view && view.querySelector(".more-settings");
    const nav = doc.querySelector(".bottom-nav");
    const header = doc.querySelector("header");
    if (!more || !nav || !header) return;

    const TXT = {
      es: {
        menu: "Configuración", cuenta: "Cuenta", premium: "Membresía", avisos: "Avisos de pago", calendario: "Pagos en mi calendario", exportar: "Exportar pagos", respaldo: "Respaldos",
        back: "Volver a Configuración",
        cardTitle: "Guarda tus datos con una cuenta", cardText: "Es gratis y opcional. Verás tus deudas en todos tus dispositivos.", register: "Registrarse", enter: "Entrar",
        synced: "Datos sincronizados", syncing: "Sincronizando…", starting: "Conectando…", offline: "Sin conexión", error: "Error de sincronización", paused: "Sincronización en pausa", needsChoice: "Elige qué datos usar", disabled: "No disponible", signedOut: "Sin sesión",
        offerText: "Sin anuncios y con los métodos avalancha y bola de nieve.", plans: "Ver planes", active: "Premium activo", manage: "Ver",
        prefs: "Preferencias", on: "Activados", off: "Desactivados", currency: "Moneda", language: "Idioma", currencyNote: "La moneda se usa para las deudas nuevas.",
        data: "Tus datos", rowCalendar: "Agregar pagos a mi calendario", rowExport: "Exportar pagos (CSV)", rowBackup: "Respaldos y restauración",
        help: "Ayuda y legal", suggest: "Enviar sugerencia", adPrivacy: "Privacidad de los anuncios", privacy: "Política de privacidad", terms: "Términos de uso", remove: "Eliminar cuenta y datos",
      },
      en: {
        menu: "Settings", cuenta: "Account", premium: "Membership", avisos: "Payment alerts", calendario: "Add to my calendar", exportar: "Export payments", respaldo: "Backups",
        back: "Back to Settings",
        cardTitle: "Save your data with an account", cardText: "It's free and optional. See your debts on all your devices.", register: "Sign up", enter: "Sign in",
        synced: "Data synced", syncing: "Syncing…", starting: "Connecting…", offline: "Offline", error: "Sync error", paused: "Sync paused", needsChoice: "Choose which data to use", disabled: "Not available", signedOut: "Signed out",
        offerText: "No ads, plus the avalanche and snowball methods.", plans: "See plans", active: "Premium is active", manage: "View",
        prefs: "Preferences", on: "On", off: "Off", currency: "Currency", language: "Language", currencyNote: "The currency is used for new debts.",
        data: "Your data", rowCalendar: "Add payments to my calendar", rowExport: "Export payments (CSV)", rowBackup: "Backups and restore",
        help: "Help and legal", suggest: "Send a suggestion", adPrivacy: "Ad privacy", privacy: "Privacy policy", terms: "Terms of use", remove: "Delete account and data",
      },
    };
    const t = (k) => TXT[doc.documentElement.lang === "en" ? "en" : "es"][k];
    const ICONS = {
      avisos: "M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4",
      currency: "M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18M15 9c-.6-1-1.7-1.5-3-1.5-1.7 0-3 .8-3 2.2 0 3.2 6 1.4 6 4.6 0 1.4-1.3 2.2-3 2.2-1.4 0-2.500-.5-3.100-1.500M12 5.500v13",
      language: "M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18M3 12h18M12 3c5 5.500 5 12.500 0 18M12 3c-5 5.500-5 12.500 0 18",
      calendario: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
      exportar: "M12 15V4M8 8l4-4 4 4M5 14v6h14v-6",
      respaldo: "M4 12a8 8 0 1 0 3-6.200M4 4v4h4M12 8v4l3 2",
      suggest: "M4 5h16v11H10l-5 4v-4H4z",
      privacy: "M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z",
      terms: "M6 3h12v18H6zM9 8h6M9 12h6M9 16h4",
      remove: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5",
      next: "M9 5l7 7-7 7",
      back: "M15 5l-7 7 7 7",
    };
    function el(tag, cls, ...kids) {
      const n = doc.createElement(tag);
      if (cls) n.className = cls;
      n.append(...kids.filter(Boolean));
      return n;
    }
    function icon(name, cls) {
      const NS = "http://www.w3.org/2000/svg";
      const s = doc.createElementNS(NS, "svg");
      s.setAttribute("viewBox", "0 0 24 24");
      s.setAttribute("aria-hidden", "true");
      s.setAttribute("class", "cfg-icon" + (cls ? " " + cls : ""));
      const p = doc.createElementNS(NS, "path");
      p.setAttribute("d", ICONS[name]);
      s.append(p);
      return s;
    }
    // Textos propios: se traducen aquí al cambiar el idioma (i18n.js los omite por data-localized-output).
    const labels = [];
    function text(tag, cls, key) {
      const n = el(tag, cls);
      labels.push([n, key]);
      return n;
    }
    function button(cls, onClick, ...kids) {
      const b = el("button", cls, ...kids);
      b.type = "button";
      b.addEventListener("click", onClick);
      return b;
    }

    /* ---------- pantallas: cada título de la sección y lo que le sigue ---------- */
    const pages = {};
    function page(key, start) {
      const p = el("section", "cfg-page");
      p.id = "cfg-" + key;
      p.hidden = true;
      if (start) {
        const nodes = [start];
        if (start.tagName === "H3") for (let n = start.nextElementSibling; n && n.tagName !== "H3" && n.id !== "membership-section"; n = n.nextElementSibling) nodes.push(n);
        p.append(...nodes);
      }
      pages[key] = p;
    }
    const currencySwitch = more.querySelector(":scope > .switch");
    page("cuenta", doc.getElementById("account-title"));
    page("premium", doc.getElementById("membership-section"));
    page("avisos", doc.getElementById("notificaciones-title"));
    page("calendario", doc.getElementById("calendario-title"));
    page("exportar", doc.getElementById("csv-title"));
    page("respaldo", more.querySelector('h3[data-local-label="backups"]'));
    const storageNotice = doc.getElementById("storage-notice");
    if (storageNotice) pages.respaldo.prepend(storageNotice);

    /* ---------- menú ---------- */
    const menu = el("div", "cfg-menu");
    menu.dataset.localizedOutput = "true";
    const row = (name, key, onClick, value) => button("cfg-row", onClick, icon(name), text("span", "cfg-label", key), value, icon("next", "cfg-next"));
    const link = (name, key, href) => {
      const a = el("a", "cfg-row", icon(name), text("span", "cfg-label", key), icon("next", "cfg-next"));
      a.href = href;
      return a;
    };
    const group = (key, ...rows) => el("div", "cfg-block", text("h3", "cfg-title", key), el("div", "cfg-group", ...rows));

    // Cuenta: invitación sin sesión, o el correo y el estado.
    const openAccount = (tab) => () => (window.MPDDAccount && window.MPDDAccount.open(tab)) || open("cuenta");
    const register = button("cfg-register", openAccount("signup"));
    labels.push([register, "register"]);
    const enter = button("cfg-enter", openAccount("login"));
    labels.push([enter, "enter"]);
    const invite = el("div", "cfg-group cfg-invite", text("strong", "", "cardTitle"), text("p", "", "cardText"), el("div", "cfg-actions", register, enter));
    const initial = el("span", "cfg-initial");
    initial.setAttribute("aria-hidden", "true");
    const email = el("span", "cfg-email");
    const syncState = el("span", "cfg-sub");
    const account = el("div", "cfg-group", button("cfg-row cfg-account", () => open("cuenta"), initial, el("span", "cfg-label", email, syncState), icon("next", "cfg-next")));

    const premiumTitle = el("strong");
    const premiumText = el("span");
    const premiumCta = el("span", "cfg-cta");
    const premium = button("cfg-premium", () => open("premium"), el("span", "cfg-label", premiumTitle, premiumText), premiumCta);

    const alertsValue = el("span", "cfg-value");
    const langSwitch = el("div", "switch cfg-lang");
    langSwitch.setAttribute("role", "group");
    const select = doc.getElementById("language-choice");
    const langButtons = [["es", "Español"], ["en", "English"]].map(([code, name]) => {
      const b = button("", () => {
        if (!select || select.value === code) return;
        select.value = code;
        select.dispatchEvent(new Event("change"));
      }, name);
      b.lang = code;
      langSwitch.append(b);
      return [code, b];
    });
    const currencyRow = el("div", "cfg-row", icon("currency"), text("span", "cfg-label", "currency"), currencySwitch);
    const languageRow = el("div", "cfg-row", icon("language"), text("span", "cfg-label", "language"), langSwitch);
    const prefs = group("prefs", row("avisos", "avisos", () => open("avisos"), alertsValue), currencyRow, languageRow);
    prefs.append(text("p", "cfg-note", "currencyNote"));

    // admob.js agrega #ad-privacy cuando Google pide ofrecer las opciones de privacidad de los anuncios.
    const suggest = row("suggest", "suggest", () => window.MPDDSugerencias && window.MPDDSugerencias.open());
    suggest.id = "sug-open-more";
    const adPrivacy = row("privacy", "adPrivacy", () => {
      const b = doc.getElementById("ad-privacy");
      if (b) b.click();
    });
    adPrivacy.id = "cfg-ad-privacy";
    const showAdPrivacy = () => (adPrivacy.hidden = !doc.getElementById("ad-privacy"));
    const tools = doc.getElementById("nav-more");
    if (tools) new MutationObserver(showAdPrivacy).observe(tools, { childList: true });
    showAdPrivacy();

    // Con sesión abre la confirmación de account-ui.js; sin sesión, la página pública de solicitud.
    const removeInApp = () => doc.querySelector("#account-root .account-body .danger");
    const removeButton = button("cfg-row cfg-danger", () => {
      const b = removeInApp();
      if (b) b.click();
      else open("cuenta");
    }, icon("remove"), text("span", "cfg-label", "remove"));
    const removeLink = el("a", "cfg-row cfg-danger", icon("remove"), text("span", "cfg-label", "remove"));
    removeLink.href = "/eliminar-cuenta.html";

    menu.append(
      invite,
      account,
      premium,
      prefs,
      group("data", row("calendario", "rowCalendar", () => open("calendario")), row("exportar", "rowExport", () => open("exportar")), row("respaldo", "rowBackup", () => open("respaldo"))),
      group("help", suggest, adPrivacy, link("privacy", "privacy", "/privacidad.html"), link("terms", "terms", "/terminos.html")),
      el("div", "cfg-group", removeButton, removeLink),
    );
    more.append(menu, ...Object.values(pages));
    more.classList.add("cfg");

    /* ---------- título en el encabezado, con «volver» dentro de cada pantalla ---------- */
    const title = el("h2");
    title.tabIndex = -1;
    const backBtn = button("cfg-back", () => back(), icon("back"));
    const bar = el("div", "cfg-bar", backBtn, title);
    bar.dataset.localizedOutput = "true";
    header.append(bar);

    let current = "menu";
    function render() {
      for (const [n, key] of labels) n.textContent = t(key);
      title.textContent = t(current);
      backBtn.setAttribute("aria-label", t("back"));
      const st = window.MPDDCloud ? window.MPDDCloud.status() : { state: "disabled" };
      const out = !st.userId && st.state === "signedOut";
      invite.hidden = !out;
      account.hidden = out;
      more.classList.toggle("cfg-signed", !!st.userId);
      email.textContent = st.email || t("cuenta");
      initial.textContent = st.email ? st.email.trim().charAt(0).toUpperCase() : "•";
      syncState.textContent = t(st.state) || "";
      removeButton.hidden = !st.userId;
      removeLink.hidden = !!st.userId;
      const has = !!(window.MPDDMembership && window.MPDDMembership.isPremium());
      premiumTitle.textContent = has ? t("active") : "SolviPath Premium";
      premiumText.textContent = t("offerText");
      premiumCta.textContent = t(has || !(window.MPDDNative && window.MPDDNative.isNative) ? "manage" : "plans");
      let on = false;
      try {
        on = window.MPDDSchedule.readAvisos(localStorage).enabled;
      } catch (_) {}
      alertsValue.textContent = t(on ? "on" : "off");
      langSwitch.setAttribute("aria-label", t("language"));
      for (const [code, b] of langButtons) {
        const active = doc.documentElement.lang === code;
        b.classList.toggle("active", active);
        b.setAttribute("aria-pressed", String(active));
      }
    }
    function show(key) {
      current = pages[key] ? key : "menu";
      menu.hidden = current !== "menu";
      for (const k in pages) pages[k].hidden = k !== current;
      backBtn.hidden = current === "menu";
      view.classList.toggle("cfg-inside", current !== "menu");
      doc.body.classList.toggle("cfg-view", !view.hidden);
      render();
    }
    const top = () => window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    function open(key) {
      if (view.hidden && window.MPDDNavigate) window.MPDDNavigate("more");
      show(key);
      top();
      title.focus({ preventScroll: true });
    }
    let origin = 0; // al volver, el menú queda donde estaba
    more.addEventListener("click", () => current === "menu" && (origin = window.scrollY), true);
    function back() {
      if (view.hidden || current === "menu") return false;
      show("menu");
      window.scrollTo({ top: origin, left: 0, behavior: "instant" });
      title.focus({ preventScroll: true });
      return true;
    }
    nav.addEventListener("click", () => {
      origin = 0;
      show("menu");
    });
    doc.addEventListener("deudas:languagechange", render);
    doc.addEventListener("mpdd:avisoschange", render);
    window.addEventListener("mpdd-membership", render);
    if (window.MPDDCloud && window.MPDDCloud.onChange) window.MPDDCloud.onChange(() => render());
    window.MPDDSettings = Object.freeze({ open, back });
    show("menu");
  }
})();
