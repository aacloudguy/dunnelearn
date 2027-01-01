/* DunneLearn reader: English | annotated target language | margin notes. */
(() => {
  "use strict";

  const $ = (sel, el = document) => el.querySelector(sel);
  const main = $("#main");
  const card = $("#card");
  const banner = $("#banner");
  // Interface words: static/i18n.js (t), from static/i18n/*.json. Every new string goes into en.json.
  const I18n = window.DunneLearnI18n;
  const { t } = I18n;
  const tH = I18n.html;
  const { splitRuby } = window.Furigana;

  // Words of the language being learned (content, not interface): example sites for the
  // address field, and the words the colour key shows.
  const EXAMPLE_SITES = {
    de: "tagesschau.de, spiegel.de", fr: "lemonde.fr, franceinfo.fr",
    es: "elpais.com, bbc.com/mundo", ja: "matcha-jp.com/easy, mantan-web.jp",
    en: "bbc.com/news, theguardian.com",
  };
  const ARTICLES = {
    de: [["der", "m"], ["die", "f"], ["das", "n"], ["die (Pl.)", "pl"]],
    fr: [["le", "m"], ["la", "f"], ["les", "pl"]],
    es: [["el", "m"], ["la", "f"], ["los / las", "pl"]],
  };
  const POLITE_WORDS = { ja: [["です・ます", "polite"], ["いらっしゃる", "honorific"], ["参る", "humble"]] };
  const BUBBLE_ICON = { speech: "💬", thought: "💭", narration: "📜", sfx: "💥", sign: "🪧", caption: "🏷️" };
  const NO_LOG_POS = ["art", "pron", "conj", "prep", "part", "name", "num", "particle", "aux"];

  // Annotations from these models are cheaper but can contain mistakes; they get a visible tag.
  // Notes from the cheapest cloud models and from local models get a "double-check" tag.
  const engineInfo = (name) => (state.engines || []).find((e) => e.name === name);
  const isLowTrust = (model, engine) =>
    /haiku|flash-lite/i.test(model || "") || Boolean(engineInfo(engine) && engineInfo(engine).local);
  const trustLabel = (model) =>
    /haiku/i.test(model) ? "Haiku" : /flash-lite/i.test(model) ? "Flash-Lite" : t("trust.local");
  const trustTag = (model) => `<span class="trust-tag" data-tip title="${esc(t("trust.title", { model: model || t("trust.smallerModel") }))}">${esc(t("trust.tag", { model: trustLabel(model || "") }))}</span>`;
  const DEPTH_DOTS = { 1: "●○○", 2: "●●○", 3: "●●●" };
  // The last input was a finger (appearance.js keeps data-input up to date).
  const touch = () => document.documentElement.dataset.input === "touch";
  // A string's "…Touch" wording when the last input was a finger ("tap" instead of "hover").
  // The system, for wording: the app marks <html> (app/main.ts); a browser goes by its platform.
  // Asked when needed, because the app may mark <html> after this script starts.
  const system = () => {
    const cls = document.documentElement.classList;
    for (const os of ["ios", "macos", "windows", "linux"]) if (cls.contains(`platform-${os}`)) return os;
    const p = navigator.platform || navigator.userAgent;
    return /Win/i.test(p) ? "windows" : /Mac/i.test(p) ? "macos" : /Linux|X11/i.test(p) ? "linux" : "macos";
  };
  const pasteKey = () => (system() === "macos" ? "⌘V" : "Ctrl+V");
  const byInput = (key) => (touch() && I18n.has(`${key}Touch`) ? `${key}Touch` : key);
  const icon = window.DunneLearnIcon;
  const SPEAKER = icon("say");
  const CLIENT_CONCURRENCY = 3;

  const state = {
    engine: "",
    fallback: "",
    engines: [],
    lang: "de",
    languages: [],
    levels: {},
    own: "en", // the reader's own language (TS core only; the Python app has no choice)
    ownLanguages: null,
    seen: {},
    familiarAfter: 8,
    bookmarks: [],
    page: null,
    blocks: new Map(), // id -> {block, row, ann, status, lowTrust}
    queue: [],
    active: 0,
    observer: null,
    pinned: null,
    loggedThisPage: new Set(),
    recall: null, // Close the book on this page (study mode)
    loadToken: 0,
    // Study mode (core only): its settings and due counts, and what's in the deck
    // ("kind\tlemma" -> status) for the current language.
    study: null,
    deck: new Map(),
  };

  const langInfo = (code = state.lang) => state.languages.find((l) => l.code === code) || {
    code, name: code, native: code, speech: code, voices: [], colour: "gender",
    script: "latin", ruby: false, note_kinds: {},
  };
  // Note kinds a newer language adds are labelled from its language.toml.
  const kindLabel = (k) => (I18n.has(`kind.${k}`) ? t(`kind.${k}`)
    : state.languages.map((l) => l.note_kinds && l.note_kinds[k]).find(Boolean) || k);
  const posLabel = (p) => (p && I18n.has(`pos.${p}`) ? t(`pos.${p}`) : p);
  // A language's name in the interface language ("German"), from the browser's own data.
  const langName = (code) => I18n.langName(code) || langInfo(code).name;
  // Every message may say {own} / {Own}: the reader's own language, named in the interface's.
  const upFirst = (s) => s.charAt(0).toLocaleUpperCase(I18n.lang()) + s.slice(1);
  I18n.setShared(() => {
    const own = I18n.langName(state.own) || "English";
    return { own, Own: upFirst(own) };
  });

  // ---------------------------------------------------------------- storage (best effort)
  const store = {
    get(key, fallback) {
      try { const v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); }
      catch { return fallback; }
    },
    set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ } },
  };

  // ---------------------------------------------------------------- utils
  // Section heads are upper case. It is made here, in the interface language, never with
  // CSS text-transform, which gets Turkish i/İ wrong (DunneCorp UI standard §1).
  const caps = I18n.caps;
  // ⚙ → Motion, or the computer's own setting (UI standard §10).
  const reduceMotion = () => document.documentElement.dataset.reduceMotion === "true"
    || matchMedia("(prefers-reduced-motion: reduce)").matches;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // In the desktop app the core runs in this page (window.DunneLearnCore, app/main.ts);
  // under the Python app or the dev server it is reached over HTTP.
  const core = window.DunneLearnCore;

  // The core sends a code and params beside its English detail (core/messages.ts), so
  // the message can be shown in the interface language; the Python app sends only detail.
  function httpError(status, data) {
    const err = new Error((data && data.detail) || `HTTP ${status}`);
    err.status = status;
    err.code = (data && data.code) || "";
    err.params = (data && data.params) || {};
    return err;
  }
  function message(code, params, english) {
    if (!code || !I18n.has(`err.${code}`)) return english || "";
    const p = params || {};
    const hint = p.hint && I18n.has(`err.hint.${p.hint}`) ? ` ${t(`err.hint.${p.hint}`)}` : "";
    return t(`err.${code}`, p) + hint;
  }
  const errText = (err) => message(err.code, err.params, err.message || String(err));
  const reasonText = (e) => message(e.code, e.params, e.reason);
  // The router's fallback notice has one fixed English form, on every host.
  const noteText = (note) => {
    const m = /^(.+) hit a usage limit\. Using (.+) for now\.$/.exec(note || "");
    return m ? t("read.fallbackNote", { from: m[1], to: m[2] }) : note;
  };

  // Calls to an engine: while one is out, watchTurns() says why Ollama's computer makes it wait.
  const ENGINE_CALLS = ["/api/annotate", "/api/image", "/api/study/questions", "/api/study/recall", "/api/study/keep"];
  function api(path, opts = {}) {
    return ENGINE_CALLS.includes(path) ? watchTurns(() => call(path, opts)) : call(path, opts);
  }
  async function call(path, opts) {
    if (core) {
      const { status, data } = await core.request(opts.method || "GET", path, opts.body);
      if (status !== 200) {
        throw httpError(status, data);
      }
      return data;
    }
    const res = await fetch(path, {
      headers: { "Content-Type": "application/json" },
      ...opts,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    let data = null;
    try { data = await res.json(); } catch { /* not json */ }
    if (!res.ok) {
      throw httpError(res.status, data);
    }
    return data;
  }

  // The polite live region (index.html #live): read out without interrupting.
  const live = $("#live");
  function announce(text) {
    if (!text) return;
    // The same words twice in a row are only read again if the region is changed in between.
    live.textContent = live.textContent === text ? `${text}\u00a0` : text;
  }
  // Translation progress: at most every few seconds, and once more when the page is done.
  let progressTimer = null;
  function announceProgress() {
    if (progressTimer) return;
    progressTimer = setTimeout(() => {
      progressTimer = null;
      const rows = [...state.blocks.values()].filter((e) => e.block.kind !== "meta");
      const done = rows.filter((e) => e.status === "done").length;
      if (!rows.length || !done) return;
      announce(done === rows.length ? t("live.done", { count: rows.length }) : t("live.progress", { count: rows.length, done }));
    }, 2500);
  }

  // A banner about one page ({ page: true }) is cleared when another page opens.
  function showBanner(html, actions = [], { page = false } = {}) {
    banner.innerHTML = `<span>${html}</span>`;
    banner.dataset.page = page ? "1" : "";
    banner.dataset.hold = "";
    for (const a of actions) {
      const b = document.createElement("button");
      b.textContent = a.label;
      b.addEventListener("click", () => { banner.hidden = true; a.onClick(); });
      banner.appendChild(b);
    }
    const x = document.createElement("button");
    x.textContent = "×";
    x.title = t("common.dismiss");
    x.setAttribute("aria-label", t("common.dismiss"));
    x.addEventListener("click", () => { banner.hidden = true; });
    banner.appendChild(x);
    banner.hidden = false;
    announce(banner.firstChild.textContent);
  }

  // An article at the start of a lemma: a word and a space ("der Hund"), or "l'" ("l'hôpital").
  // "lesen" or "Laden" have none.
  const ARTICLE = /^(?:(der|die|das|le|la|les|el|los|las)\s+|(l'))(.*)$/i;
  function lemmaHtml(lemma, gender) {
    const m = ARTICLE.exec(lemma || "");
    if (!m) return esc(lemma);
    const art = m[1] || m[2];
    const g = { m: "art-m", f: "art-f", n: "art-n", pl: "art-pl" }[gender] || "";
    const space = art.endsWith("'") ? "" : " ";
    return `<span class="${g}">${esc(art)}</span>${space}${esc(m[3])}`;
  }

  function rubyHtml(surface, reading) {
    return splitRuby(surface, reading).map((p) => (p.rt
      ? `<ruby>${esc(p.text)}<rt>${esc(p.rt)}</rt></ruby>`
      : esc(p.text))).join("");
  }

  function prettyNote(text) {
    // *word* → italic serif, keep everything else escaped.
    return esc(text).replace(/\*([^*]+)\*/g, "<i>$1</i>");
  }

  function hostOf(url) {
    if (url.startsWith("image:")) return t("host.image");
    if (url.startsWith("paste:")) return t("host.pasted");
    try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; }
  }

  // ---------------------------------------------------------------- chrome (per language)
  function applyChrome() {
    const info = langInfo();
    document.body.className = document.body.className.replace(/\b(lang|colour)-\w+/g, "").trim();
    document.body.classList.add(`lang-${state.lang}`, `colour-${info.colour}`);
    const examples = EXAMPLE_SITES[state.lang];
    $("#url").placeholder = examples ? t("band.addressExamples", { examples }) : t("band.addressPlain");
    document.querySelectorAll("#langs button").forEach((b) => {
      b.setAttribute("aria-pressed", String(b.dataset.lang === state.lang));
      b.title = `${langInfo(b.dataset.lang).native} (${langName(b.dataset.lang)})`;
    });
    document.querySelectorAll("#langPop button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.lang === state.lang)));
    // The reader's own language isn't one to learn.
    document.querySelectorAll("#langs button, #langPop button").forEach((b) => { b.hidden = b.dataset.lang === state.own; });
    $("#langBtnCode").textContent = state.lang.toUpperCase();
    $("#langBtn").setAttribute("aria-label", `${t("band.learning")}: ${langInfo().native}`);
    $("#furiBtn").hidden = !langInfo().ruby;
    syncFurigana();
    $("#legend").innerHTML = legendHtml();
    $("#legend").closest("fieldset").hidden = !$("#legend").innerHTML;
    pickVoice();
  }

  function legendHtml() {
    const lang = state.lang;
    if (langInfo().colour === "none") return ""; // English: no gender or politeness to colour
    if (langInfo().colour === "politeness") {
      const words = POLITE_WORDS[lang];
      const plain = `<span class="tok p-casual">${esc(t("legend.plainWord"))}</span>`;
      return `${tH("legend.casual", { example: plain })} ${(words || [["", "polite"], ["", "honorific"], ["", "humble"]])
        .map(([w, p]) => `<span class="tok p-${p}"${words ? ` lang="${lang}"` : ""}>${esc(w || t(`legend.${p}`))}</span> ${esc(t(`legend.${p}`))}`)
        .join(" · ")}`;
    }
    const arts = ARTICLES[lang];
    const shown = arts || [["masc", "m"], ["fem", "f"], ["neut", "n"], ["plural", "pl"]].map(([k, g]) => [t(`legend.${k}`), g]);
    return `${shown.map(([w, g]) => `<span class="tok g-${g}"${arts ? ` lang="${lang}"` : ""}>${esc(w)}</span>`).join(" ")} ${esc(t("legend.gender"))}`;
  }

  function buildLangSwitch() {
    $("#langs").innerHTML = state.languages.map((l) => `
      <button type="button" data-lang="${l.code}" lang="${l.code}" title="${esc(l.native)} (${esc(langName(l.code))})">${l.code.toUpperCase()}</button>`).join("");
    // The phone's language menu: the same choices, with their names.
    $("#langPop").innerHTML = state.languages.map((l) => `
      <button type="button" data-lang="${l.code}"><b>${l.code.toUpperCase()}</b><span lang="${l.code}">${esc(l.native)}</span></button>`).join("");
    for (const sel of ["#langs", "#langPop"]) {
      $(sel).addEventListener("click", (e) => {
        const b = e.target.closest("button[data-lang]");
        if (!b) return;
        if (sel === "#langPop") { closePopovers(); $("#langBtn").focus(); }
        if (b.dataset.lang !== state.lang) switchLang(b.dataset.lang);
      });
    }
  }

  async function switchLang(code) {
    banner.hidden = true; // e.g. "this page is in French" no longer applies
    try {
      await afterLangChange(await api("/api/settings", { method: "POST", body: { lang: code } }));
    } catch (err) { showBanner(esc(errText(err))); }
  }
  // After the language being learned may have changed (also when the reader's own language
  // took its place).
  async function afterLangChange(res) {
    state.lang = res.lang;
    state.seen = res.seen || {};
    state.levels = res.levels;
    if (res.study) state.study = res.study;
    await loadDeck();
    updateReviewBadge();
    const ui = I18n.resolve(state.lang);
    if (ui !== I18n.lang()) I18n.use(ui); // refreshInterface() redraws everything
    else { applyChrome(); renderLevels(); render(); }
    if (!$("#ws").hidden) openWortschatz();
  }

  // ---------------------------------------------------------------- routing / history
  function currentRoute() {
    const h = location.hash || "#/";
    if (h.startsWith("#/read?")) {
      const params = new URLSearchParams(h.slice(7));
      return { view: "read", url: params.get("u") || "" };
    }
    if (h === "#/accessibility") return { view: "a11y" };
    if (h === "#/review") return { view: "review" };
    if (h === "#/progress") return { view: "progress" };
    return { view: "home" };
  }
  function go(url) {
    const target = `#/read?u=${encodeURIComponent(url)}`;
    if (location.hash === target) render(true);
    else location.hash = target;
  }
  function addRecent(url, title) {
    if (url.startsWith("paste:")) return;
    const recent = store.get("recent", []).filter((r) => r.url !== url);
    recent.unshift({ url, title, at: Date.now() });
    store.set("recent", recent.slice(0, 40));
  }

  // ---------------------------------------------------------------- home page
  // Reddit closed itself to apps in November 2026 (core/fetch.ts redditClosed), so its
  // bookmarks open in the browser. In the desktop app the navigation guard sends any
  // outside address there; in a browser tab, a new tab keeps the reader where it is.
  const isRedditUrl = (url) => {
    try { return /(^|\.)reddit\.com$/i.test(new URL(url).hostname); } catch { return false; }
  };
  function chipHtml(item) {
    if (!isRedditUrl(item.url)) {
      return `<a class="chip" href="#/read?u=${encodeURIComponent(item.url)}">${esc(item.label)}</a>`;
    }
    const tab = core ? "" : ' target="_blank" rel="noopener"';
    return `<a class="chip chip-out" href="${esc(item.url)}"${tab} title="${esc(t("home.inBrowser"))}">${esc(item.label)}${icon("external", t("home.inBrowser"))}</a>`;
  }

  function renderHome() {
    const info = langInfo();
    const language = langName(state.lang);
    document.title = `DunneLearn · ${info.native}`;
    $("#url").value = "";
    const recent = store.get("recent", []);
    const groups = state.bookmarks
      .filter((g) => g.lang === state.lang || g.lang === "en")
      .map((g) => `
        <h3>${esc(caps(g.lang === "en" && state.lang !== "en" ? t("home.englishTo", { language: info.native }) : g.group))}</h3>
        <div class="chips">${g.items.map(chipHtml).join("")}</div>`).join("");
    // The chosen engine can't annotate yet (no key, no model): say why the reader would be
    // blank, and how to fix it, before anything else (DunneCorp UI standard §9).
    const chosen = (state.engines || []).find((e) => e.name === state.engine);
    const setup = chosen && !chosen.ready ? `
        <div class="setup tile" role="note">
          <h2>${icon("info")} ${esc(t("home.setupTitle"))}</h2>
          <ol>
            <li>${tH("home.setupEngine", { bold: `<b>${esc(t("home.setupEngineBold"))}</b>` })}
              <span class="muted" id="setupNow">${esc(t("home.setupNow", { engine: chosen.label, reason: reasonText(chosen) }))}</span></li>
            <li>${tH("home.setupLevel", { bold: `<b>${esc(t("home.setupLevelBold"))}</b>`, language: esc(language) })}</li>
          </ol>
          <button type="button" class="btn-main" id="openSetup">${icon("settings")} ${esc(t("home.openSettings"))}</button>
        </div>` : "";
    main.innerHTML = `
      <section class="start">
        <header class="start-head">
          <h1 class="start-lockup">DunneLearn <span class="h1-lang" lang="${state.lang}">${esc(info.native)}</span></h1>
          <div class="start-by" aria-label="${esc(t("brand.by"))}">BY DUNNECORP</div>
          <p class="tagline">${esc(t("home.tagline", { language }))}</p>
        </header>
        ${setup}
        ${studyHomeHtml()}
        ${groups}
        <h3>${esc(caps(t("home.image")))} <span class="en-hint">(${esc(t("home.imageHint"))})</span></h3>
        <label class="drop" id="drop" tabindex="0">
          <input id="imageInput" type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden>
          <span class="drop-icon">${icon("image")}</span>
          <span class="for-pointer">${tH("home.drop", { bold: `<b>${esc(t("home.dropBold"))}</b>`, paste: esc(pasteKey()) })}</span>
          <span class="for-touch"><b>${esc(t("home.dropTouch"))}</b></span>
          <span class="muted">${esc(t("home.dropHelp"))}</span>
        </label>
        <h3>${esc(caps(t("home.paste")))}</h3>
        <form class="paste" id="pasteForm">
          <input id="pasteTitle" class="field" placeholder="${esc(t("home.pasteTitle"))}" aria-label="${esc(t("home.pasteTitle"))}">
          <textarea id="pasteText" class="field" placeholder="${esc(t("home.pastePlaceholder", { language }))}" aria-label="${esc(t("home.paste"))}"></textarea>
          <button type="submit" class="btn-quiet">${esc(t("band.read"))}</button>
        </form>
        ${recent.length ? `<h3>${esc(caps(t("home.recent")))}</h3><ul class="recent">${recent.slice(0, 15).map((r) => `
          <li><a href="#/read?u=${encodeURIComponent(r.url)}">${esc(r.title || r.url)}</a>
          <span>${esc(hostOf(r.url))}</span></li>`).join("")}</ul>` : ""}
      </section>`;
    if ($("#openSetup")) $("#openSetup").addEventListener("click", () => {
      openDrawer("settings", undefined, $("#sec-engines"));
      $("#sec-engines").scrollIntoView();
    });
    $("#pasteForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const text = $("#pasteText").value.trim();
      if (!text) return;
      try {
        const data = await api(`/api/paste?lang=${state.lang}`, { method: "POST", body: { title: $("#pasteTitle").value, text } });
        location.hash = `#/read?u=${encodeURIComponent(data.page.url)}`;
      } catch (err) { showBanner(esc(errText(err))); }
    });
    const drop = $("#drop");
    $("#imageInput").addEventListener("change", (e) => { if (e.target.files[0]) uploadImage(e.target.files[0]); });
    drop.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") $("#imageInput").click(); });
    drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
    drop.addEventListener("dragleave", () => drop.classList.remove("over"));
    drop.addEventListener("drop", (e) => {
      e.preventDefault();
      drop.classList.remove("over");
      const file = [...e.dataTransfer.files].find((f) => f.type.startsWith("image/"));
      if (file) uploadImage(file);
    });
  }

  // ---------------------------------------------------------------- the Accessibility page
  // What DunneLearn guarantees, its known limits (stated, not apologised for), and the key
  // map, drawn from KEYMAP (UI standard §11).
  const A11Y_GUARANTEES = ["contrast", "size", "motion", "keyboard", "colour", "reader"];
  const A11Y_LIMITS = ["fonts", "model", "voices", "touchSelect"];
  function renderAccessibility() {
    document.title = `${t("a11y.title")} · DunneLearn`;
    $("#url").value = "";
    main.innerHTML = `
      <section class="start a11y-page">
        <header class="start-head">
          <h1 id="a11yTitle" tabindex="-1">${esc(t("a11y.title"))}</h1>
          <p class="tagline">${esc(t("a11y.intro"))}</p>
        </header>
        <h2>${esc(t("a11y.guarantees"))}</h2>
        <dl>${A11Y_GUARANTEES.map((g) => `<dt>${esc(t(`a11y.g.${g}Head`))}</dt><dd>${esc(t(`a11y.g.${g}`))}</dd>`).join("")}</dl>
        <h2>${esc(t("a11y.limits"))}</h2>
        <ul>${A11Y_LIMITS.map((l) => `<li>${esc(t(`a11y.l.${l}`))}</li>`).join("")}</ul>
        <h2>${esc(t("a11y.keys"))}</h2>
        ${keymapHtml()}
        <p><a class="btn-quiet" href="#/">${esc(t("read.backHome"))}</a></p>
      </section>`;
    window.scrollTo(0, 0);
    $("#a11yTitle").focus({ preventScroll: true });
  }

  // ---------------------------------------------------------------- images
  async function uploadImage(file) {
    const drop = $("#drop");
    if (drop) {
      drop.classList.add("busy");
      drop.innerHTML = `<span class="drop-icon" aria-hidden="true">⏳</span>
        <span class="pending"><b>${esc(t("image.readingBold"))}</b><span class="dots"></span></span>
        <span class="muted">${esc(t("image.readingHelp"))}</span>`;
    }
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result);
        r.onerror = () => reject(new Error(t("image.fileUnreadable")));
        r.readAsDataURL(file);
      });
      const res = await api("/api/image", { method: "POST", body: { data: dataUrl, lang: state.lang } });
      if (res.note) showBanner(esc(noteText(res.note)));
      location.hash = `#/read?u=${encodeURIComponent(res.page.url)}`;
    } catch (err) {
      showBanner(esc(errText(err)));
      if (currentRoute().view === "home") renderHome();
    }
  }

  document.addEventListener("paste", (e) => {
    if (currentRoute().view !== "home") return;
    if (e.target.closest && e.target.closest("textarea, input")) return;
    const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith("image/"));
    if (item) { e.preventDefault(); uploadImage(item.getAsFile()); }
  });

  // ---------------------------------------------------------------- reading page
  async function renderRead(url, refresh) {
    const token = ++state.loadToken;
    resetPage();
    $("#url").value = url.startsWith("paste:") || url.startsWith("image:") ? "" : url;
    main.innerHTML = `<div class="doc"><p class="pending">${esc(t("read.loading"))}<span class="dots"></span></p></div>`;
    let data;
    try {
      data = await api(`/api/page?url=${encodeURIComponent(url)}&lang=${state.lang}${refresh ? "&refresh=1" : ""}`);
    } catch (err) {
      if (token !== state.loadToken) return;
      main.innerHTML = `<div class="error-page"><h2>${esc(t("read.failed"))}</h2>
        <p>${esc(errText(err))}</p>
        ${err.code === "redditClosed" ? "" : `<p class="muted">${esc(t("read.failedTip", { paste: t("home.paste") }))}</p>`}
        <a class="btn-quiet" href="#/">${esc(t("read.backHome"))}</a></div>`;
      return;
    }
    if (token !== state.loadToken) return;
    const page = data.page;
    const info = langInfo();
    state.page = page;
    document.title = `${page.title} · DunneLearn`;
    addRecent(page.url, page.title);

    const pageIsTarget = page.lang === state.lang;
    const pageIsOwn = page.lang === state.own;
    const language = langName(state.lang);
    const origin = pageIsTarget
      ? `<span class="origin origin-${state.lang}" data-tip title="${esc(t("origin.targetTitle", { language }))}">
           <b>${state.lang.toUpperCase()}</b> ${esc(t("origin.target", { language: info.native }))} <span>${esc(t("origin.targetSub"))}</span></span>`
      : pageIsOwn
        ? `<span class="origin origin-own" data-tip title="${esc(t("origin.enTitle", { language }))}">
             <b>${esc(state.own.toUpperCase())}</b> ${esc(t("origin.en"))} <span>${esc(t("origin.enSub", { language: info.native }))}</span></span>`
        : `<span class="origin origin-other"><b>${esc(page.lang.toUpperCase())}</b> ${esc(t("origin.other"))} <span>${esc(t("origin.otherSub"))}</span></span>`;
    const doc = document.createElement("div");
    doc.className = "doc";
    doc.innerHTML = `<div class="doc-head">
        <div class="site">${origin} <span class="sitename">${esc(page.url.startsWith("paste:") ? t("host.pasted") : page.url.startsWith("image:") ? t("host.image") : page.site)}</span>${bookable(page) ? closeBookButton() : ""}</div>
        ${page.image ? `<figure class="page-image" title="${esc(t(byInput("read.enlarge")))}" role="button" tabindex="0" aria-label="${esc(t(byInput("read.enlarge")))}"><img ${core ? `data-image="${esc(page.image)}"` : `src="/api/image-file/${esc(page.image)}"`} alt="${esc(page.title)}"></figure>` : ""}
        <div class="legend-bar">
          ${legendHtml() ? `<span>${legendHtml()}</span>` : ""}
          <span>${tH(byInput("legend.noteNumbers"), { example: '<span class="ref demo" style="--kc: var(--k-grammar)">1</span>' })}</span>
          <span>${tH(byInput("legend.say"), { example: `<span class="say demo" aria-hidden="true">${SPEAKER}</span>`, language: esc(language) })}</span>
          <span>${tH("legend.original", { example: '<span class="orig-swatch"></span>' })}</span>
        </div>
        <div class="colhead e">${esc(caps(pageIsOwn ? t("col.original", { column: t("col.english") }) : t("col.english")))}</div>
        <div class="colhead d">${esc(caps(pageIsTarget ? t("col.original", { column: info.native }) : info.native))}${colHandle()}</div>
        <div class="colhead n">${esc(caps(t("col.notes")))}${colHandle()}</div>
      </div>`;
    let linksLabelShown = false;
    for (const block of page.blocks) {
      if (block.kind === "link" && !page.is_index && !linksLabelShown) {
        const label = document.createElement("div");
        label.className = "section-label";
        label.textContent = caps(t("read.more"));
        doc.appendChild(label);
        linksLabelShown = true;
      }
      const row = buildRow(block);
      doc.appendChild(row);
      const entry = { block, row, ann: null, status: "idle", lowTrust: false };
      state.blocks.set(block.id, entry);
      const pre = data.annotations[block.id];
      if (pre) applyAnnotation(entry, pre.annotation, pre.model, pre.engine);
    }
    state.recall = bookable(page) ? newRecall(page) : null;
    if (state.recall) doc.appendChild(bookEndPanel());
    if (studyOn()) doc.appendChild(pageWordsPanel());
    const pretest = wantsPretest(page) ? veil(doc) : null;
    main.innerHTML = "";
    if (pretest) main.appendChild(pretest);
    main.appendChild(doc);
    if (pretest) startPretest();
    labelHandles();
    window.scrollTo(0, 0);
    const fig = $(".page-image", doc);
    const img = $("img[data-image]", doc);
    if (img) core.imageUrl(img.dataset.image).then((url) => { img.src = url; }, () => { img.alt = t("read.pictureMissing"); });
    if (fig) fig.addEventListener("click", () => fig.classList.toggle("zoom"));

    const supported = state.languages.map((l) => l.code);
    if (supported.includes(page.lang) && page.lang !== state.lang) {
      // Don't spend calls translating, say, a Japanese page into German until the reader decides.
      const other = langInfo(page.lang);
      showBanner(tH("read.otherLang", { other: `<b>${esc(langName(page.lang))}</b>`, language: esc(language) }), [
        { label: t("read.switchTo", { language: other.native }), onClick: () => switchLang(page.lang) },
        { label: t("read.anyway", { language: info.native }), onClick: () => { if (token === state.loadToken) startAnnotating(); } },
      ], { page: true });
      return;
    }
    startAnnotating();
  }

  function startAnnotating() {
    if (state.observer) return;
    state.observer = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const entry = state.blocks.get(Number(e.target.dataset.id));
        state.observer.unobserve(e.target);
        if (entry && entry.status === "idle") enqueue(entry);
      }
    }, { rootMargin: "900px 0px" });
    for (const entry of state.blocks.values()) {
      if (entry.status === "idle" && entry.block.kind !== "meta") state.observer.observe(entry.row);
    }
  }

  function resetPage() {
    clearTimeout(progressTimer);
    progressTimer = null;
    if (state.observer) state.observer.disconnect();
    state.observer = null;
    rowResize.disconnect();
    state.blocks = new Map();
    state.queue = [];
    state.loggedThisPage = new Set();
    resetPageWords();
    state.recall = null;
    hideCard(true);
  }

  const sideOf = (lang) => (lang === state.lang ? "tl" : "en");

  function buildRow(block) {
    const row = document.createElement("div");
    row.className = `row ${block.kind}`;
    row.dataset.id = block.id;
    if (block.kind === "comment") {
      row.dataset.depth = block.depth;
      row.style.setProperty("--depth", block.depth);
    }
    if (block.kind === "meta") {
      const open = block.href
        ? ` <a class="open" href="#/read?u=${encodeURIComponent(block.href)}">${esc(t("read.open"))}</a>` : "";
      row.innerHTML = `<div style="grid-column: 1 / -1">${esc(block.text)}${open}</div>`;
      return row;
    }
    const side = sideOf(block.lang);
    row.classList.add(`src-${side}`);
    const original = esc(block.text);
    const waiting = `<span class="pending">${esc(t("read.translating"))}<span class="dots"></span></span>`;
    row.innerHTML = `
      <div class="en" lang="${state.own}">${side === "en" ? original : waiting}</div>
      <div class="tl" lang="${state.lang}">${side === "tl" ? original : waiting}</div>
      <div class="notes"></div>`;
    markEn(row.querySelector(".en"));
    decorateRow(row, block);
    return row;
  }

  function decorateRow(row, block) {
    const cols = [row.querySelector(".en"), row.querySelector(".tl")];
    if ((block.kind === "comment" || block.kind === "bubble") && block.meta) {
      const kind = block.meta.split(" · ")[0];
      const icon = block.kind === "bubble" ? `${BUBBLE_ICON[kind] || "💬"} ` : "";
      for (const col of cols) col.insertAdjacentHTML("afterbegin", `<span class="cmeta">${icon}${esc(block.meta)}</span>`);
    }
    if (block.kind === "link") {
      const open = `<a class="open" href="#/read?u=${encodeURIComponent(block.href)}">${esc(t("read.open"))}</a>`;
      for (const col of cols) col.insertAdjacentHTML("beforeend", open);
      if (block.meta) cols[0].insertAdjacentHTML("beforeend", `<div class="lmeta">${esc(block.meta)}</div>`);
    }
  }

  // ---------------------------------------------------------------- annotation queue
  function enqueue(entry) {
    entry.status = "queued";
    state.queue.push(entry);
    pump();
  }

  function pump() {
    const token = state.loadToken;
    const lang = state.lang;
    while (state.active < CLIENT_CONCURRENCY && state.queue.length) {
      const entry = state.queue.shift();
      state.active++;
      entry.status = "running";
      entry.ticket = `t${++ticketSeq}`;
      entry.started = Date.now();
      watchProgress();
      api("/api/annotate", { method: "POST", body: { text: entry.block.text, lang, ticket: entry.ticket } })
        .then((res) => {
          if (token !== state.loadToken || lang !== state.lang) return;
          applyAnnotation(entry, res.annotation, res.model, res.engine);
          if (res.note) showBanner(esc(noteText(res.note)));
          if (res.spend) updateSpend(res.spend);
        })
        .catch((err) => {
          if (token !== state.loadToken) return;
          entry.status = "failed";
          showFailure(entry, err);
        })
        .finally(() => { state.active--; pump(); });
    }
  }

  // ---------------------------------------------------------------- how a paragraph is getting on
  // While paragraphs are out, ask the core about once a second how each is doing (R6-3b), so
  // a slow engine looks slow, not stuck. The Python app has no /api/progress: then only the
  // clock shows.
  let ticketSeq = 0;
  let watchTimer = 0;
  let progressMissing = false;
  const warnedPartial = new Set();
  const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  function placeName(place) {
    try {
      const host = new URL(place).hostname;
      return ["127.0.0.1", "localhost", "[::1]", "::1"].includes(host) ? "" : host;
    } catch {
      return "";
    }
  }
  function watchProgress() {
    if (watchTimer) return;
    watchTimer = setTimeout(async () => {
      watchTimer = 0;
      const running = [...state.blocks.values()].filter((e) => e.status === "running" && e.ticket);
      if (!running.length) return;
      let board = {};
      if (!progressMissing) {
        try {
          board = await api("/api/progress");
        } catch (err) {
          if (err.status === 404) progressMissing = true;
        }
      }
      for (const entry of running) showProgress(entry, board[entry.ticket]);
      watchProgress();
    }, 1000);
  }
  function showProgress(entry, p) {
    if (entry.status !== "running") return;
    const span = entry.row.querySelector(".pending");
    if (!span) return;
    const secs = p ? p.elapsed : Math.round((Date.now() - entry.started) / 1000);
    const stands = p && ["turn", "token", "paused"].includes(p.phase); // on a shared computer (watchTurns)
    if (secs < 3 && !stands && !(p && p.phase === "loading")) return; // quick ones need no story
    const bits = [];
    const where = p ? placeName(p.place) : "";
    if (p && p.phase === "queued") bits.push(t("prog.queued"));
    else if (stands) bits.push(t(p.phase === "turn" && p.position ? "prog.turnAt" : `prog.${p.phase}`, { place: where || t("turns.here"), position: p.position }));
    else if (p && p.phase === "loading") bits.push(where ? t("prog.loadingOn", { model: p.model, place: where }) : t("prog.loading", { model: p.model }));
    else if (p && p.phase === "writing") {
      bits.push(t("prog.writing", { count: p.tokens }) + (p.rate ? ` (${t("prog.rate", { rate: p.rate })})` : ""));
    }
    bits.push(clock(secs));
    if (p && !stands && p.estimate !== null && p.estimate !== undefined) bits.push(t("prog.usually", { time: clock(Math.max(1, p.estimate)) }));
    let note = "";
    if (p && p.partial !== null && p.partial !== undefined && p.partial < 0.95) {
      const pct = Math.round(p.partial * 100);
      note = t("prog.partial", { pct, model: p.model });
      const key = `${p.place}|${p.model}`;
      if (!warnedPartial.has(key)) {
        warnedPartial.add(key);
        showBanner(esc(t("err.ollamaPartial", { pct, model: p.model })),
          [{ label: t("home.openSettings"), onClick: () => { openDrawer("settings"); $("#sec-engines").scrollIntoView(); } }]);
      }
    } else if (p && !stands && p.estimate && secs > 2 * p.estimate + 15) {
      note = t("prog.slower");
    }
    let line = span.querySelector(".prog");
    if (!line) {
      span.insertAdjacentHTML("beforeend", `<small class="prog"></small><small class="prog-note"></small>`);
      line = span.querySelector(".prog");
    }
    line.textContent = bits.join(" · ");
    span.querySelector(".prog-note").textContent = note;
  }

  function showFailure(entry, err) {
    const target = sideOf(entry.block.lang) === "tl" ? entry.row.querySelector(".en") : entry.row.querySelector(".tl");
    target.innerHTML = `<span class="failed" lang="${I18n.lang()}">${esc(errText(err))} <button>${esc(t("read.retry"))}</button></span>`;
    decorateRow(entry.row, entry.block);
    target.querySelector("button").addEventListener("click", () => enqueue(entry));
    if (err.status === 429) {
      const current = engineInfo(state.engine);
      const other = state.engines.find((e) => e.ready && e.name !== state.engine);
      showBanner(esc(t("read.usageLimit", { engine: current ? current.label : t("read.theEngine"), message: errText(err) })),
        other ? [{ label: t("read.useInstead", { engine: other.label }), onClick: () => setEngine(other.name) }] : []);
    } else if (err.status === 402) {
      showBanner(esc(t("read.capCached", { message: errText(err) })));
    } else if (err.code === "turnRefused") {
      showBanner(esc(errText(err)), [{ label: t("turns.off"), onClick: () => saveTurns({ on: false }) }]);
    }
  }

  // ---------------------------------------------------------------- rendering an annotation
  function tokenizeTarget(sentence, bid, sid, kinds) {
    const text = sentence.tl;
    const ruby = langInfo().ruby;
    let out = "";
    let cursor = 0;
    sentence.tokens.forEach((tok, ti) => {
      if (!tok.t) return;
      let idx = text.indexOf(tok.t, cursor);
      if (idx < 0) idx = text.toLowerCase().indexOf(tok.t.toLowerCase(), cursor);
      if (idx < 0) return;
      out += esc(text.slice(cursor, idx));
      const surface = text.slice(idx, idx + tok.t.length);
      const classes = ["tok"];
      if (tok.gender) classes.push(`g-${tok.gender}`);
      if (tok.politeness && tok.politeness !== "casual") classes.push(`p-${tok.politeness}`);
      if (tok.pos === "verb") classes.push("verb");
      if (seenTimes(tok.lemma) >= state.familiarAfter) classes.push("familiar");
      const refs = (tok.notes || []).map((n) =>
        `<sup class="ref" data-b="${bid}" data-n="${n}" style="--kc: var(--k-${esc(kinds[n] || "grammar")})">${n}</sup>`).join("");
      const inner = ruby ? rubyHtml(surface, tok.reading) : esc(surface);
      out += `<span class="${classes.join(" ")}" tabindex="-1" data-b="${bid}" data-s="${sid}" data-t="${ti}">${inner}</span>${refs}`;
      cursor = idx + tok.t.length;
    });
    out += esc(text.slice(cursor));
    return out;
  }

  function applyAnnotation(entry, ann, model = "", engine = "") {
    entry.ann = ann;
    entry.lowTrust = isLowTrust(model, engine);
    entry.model = model;
    entry.row.classList.toggle("lowtrust", entry.lowTrust);
    entry.status = "done";
    announceProgress();
    const { row, block } = entry;
    const bid = block.id;
    const kinds = Object.fromEntries(ann.notes.map((n) => [n.n, n.kind]));
    row.classList.remove("src-tl", "src-en");
    row.classList.add(`src-${ann.source_lang}`);
    const say = esc(t("read.say"));
    const sayLabel = esc(t("read.sayLabel"));
    const en = ann.sentences.map((s, si) =>
      `<span class="s" data-b="${bid}" data-s="${si}">${esc(s.en)}</span>`).join(" ");
    const joiner = langInfo().script === "cjk" ? "" : " ";
    const tl = ann.sentences.map((s, si) =>
      `<span class="s" data-b="${bid}" data-s="${si}"><button class="say" data-b="${bid}" data-s="${si}" title="${say}" aria-label="${sayLabel}">${SPEAKER}</button>${tokenizeTarget(s, bid, si, kinds)}</span>`).join(joiner);
    row.querySelector(".en").innerHTML = en;
    row.querySelector(".tl").innerHTML = tl;
    const first = row.querySelector(".tl .tok");
    if (first) first.tabIndex = 0;
    decorateRow(row, block);
    row.querySelector(".notes").innerHTML = ann.notes
      .slice().sort((a, b) => a.n - b.n)
      .map((n) => `
        <div class="note" data-b="${bid}" data-n="${n.n}" data-depth="${n.depth}" style="--kc: var(--k-${esc(n.kind)})">
          <div class="nh"><span class="num ref">${n.n}</span>
            <span class="kind">${esc(kindLabel(n.kind))}</span>
            <span class="depth" data-tip title="${esc(t("read.depthTip"))}">${DEPTH_DOTS[n.depth] || ""}</span>
            ${entry.lowTrust ? trustTag(entry.model) : ""}
            <span class="anchor">${esc(n.anchor)}</span>${studyOn() && !imagePage() ? noteStarHtml(bid, n) : ""}</div>
          <button type="button" class="title" aria-expanded="false">${prettyNote(n.title)}</button>
          <div class="body">${prettyNote(n.body)}</div>
        </div>`).join("");
    syncNoteMode(row);
    applyDensity(row);
    rowResize.observe(row.querySelector(".tl"));
  }

  function applyDensity(scope = document) {
    const d = Number($("#density").value);
    scope.querySelectorAll(".note").forEach((el) => { el.hidden = Number(el.dataset.depth) > d; });
    scope.querySelectorAll("sup.ref").forEach((el) => {
      const entry = state.blocks.get(Number(el.dataset.b));
      const note = entry && entry.ann && entry.ann.notes.find((n) => n.n === Number(el.dataset.n));
      el.hidden = !note || note.depth > d;
    });
    fitAll(scope);
  }

  // ---------------------------------------------------------------- notes layout
  // Wide screens show notes in full beside the text, folding the overflow; narrower
  // screens show them as one-line chips that open on click (see reader.css).
  const WIDE = matchMedia("(min-width: 1280px)");
  const rem = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const rowResize = new ResizeObserver((entries) => {
    for (const e of entries) {
      const row = e.target.closest(".row");
      if (row) fitNotes(row);
    }
  });

  function syncNoteMode(scope = document) {
    const compact = !WIDE.matches;
    document.body.classList.toggle("notes-compact", compact);
    scope.querySelectorAll(".note .title").forEach((b) => {
      const chip = compact || b.closest(".row.link, .note.folded");
      if (chip) b.setAttribute("aria-expanded", String(b.closest(".note").classList.contains("open")));
      else b.removeAttribute("aria-expanded");
    });
  }

  function fitAll(scope = document) {
    const rows = scope.classList && scope.classList.contains("row") ? [scope] : scope.querySelectorAll(".row");
    rows.forEach(fitNotes);
  }

  // Fold the deepest, then the latest, notes into one-line chips until the row's
  // notes are no taller than about twice its text. Every note keeps its number and
  // title, so each numbered word still points at something visible.
  function fitNotes(row) {
    const notes = row.querySelector(".notes");
    if (!notes) return;
    const all = [...notes.querySelectorAll(".note")];
    all.forEach((n) => n.classList.remove("folded"));
    const shown = all.filter((n) => !n.hidden);
    if (WIDE.matches && !row.classList.contains("link") && shown.length > 1) {
      // Measure the text itself, not its grid cell: cells stretch to the row's height.
      const cells = [row.querySelector(".en"), row.querySelector(".tl")].map((c) => {
        const range = document.createRange();
        range.selectNodeContents(c);
        return range.getBoundingClientRect();
      });
      const textHeight = Math.max(...cells.map((r) => r.bottom)) - Math.min(...cells.map((r) => r.top));
      const limit = Math.max(textHeight * 2, 10 * rem());
      const order = shown.slice().sort((a, b) =>
        Number(b.dataset.depth) - Number(a.dataset.depth) || Number(b.dataset.n) - Number(a.dataset.n));
      for (const n of order) {
        if (notes.getBoundingClientRect().height <= limit) break;
        if (!n.classList.contains("open")) n.classList.add("folded");
      }
    }
    syncNoteMode(row);
  }

  WIDE.addEventListener("change", () => { syncNoteMode(); fitAll(); });

  // In "English under" mode the folded English line is a toggle button.
  function markEn(el) {
    if (document.body.classList.contains("en-under")) {
      el.tabIndex = 0;
      el.setAttribute("role", "button");
      el.setAttribute("aria-expanded", String(el.parentElement.classList.contains("en-open")));
    } else {
      ["tabindex", "role", "aria-expanded"].forEach((a) => el.removeAttribute(a));
    }
  }

  function setEnMode(mode) {
    document.body.classList.toggle("en-under", mode === "under");
    requestAnimationFrame(labelHandles);
    document.querySelectorAll(".row:not(.meta) > .en").forEach(markEn);
    fitAll();
  }

  function toggleEn(el) {
    el.parentElement.classList.toggle("en-open");
    markEn(el);
    fitNotes(el.parentElement);
  }

  function toggleNote(note) {
    note.classList.toggle("open");
    const row = note.closest(".row");
    if (row) fitNotes(row);
    const b = note.querySelector(".title");
    if (b) b.setAttribute("aria-expanded", String(note.classList.contains("open")));
  }

  // ---------------------------------------------------------------- column widths
  // The handles between column headings change the columns' proportions, saved on this
  // device as fractions of the row (not sizes), so a layout keeps its shape at any window
  // width. One set for English | text | notes, one for text | notes ("English under").
  // Only where the columns stand side by side (reader.css, wider than 1100 px).
  const COL_MIN_REM = 9;
  const columns = store.get("columns", {});
  const colMode = () => (document.body.classList.contains("en-under") ? "under" : "beside");
  const colHandle = () => `<span class="col-handle" role="separator" tabindex="0" aria-orientation="vertical" aria-valuemin="0" aria-valuemax="100"></span>`;
  const visibleHeads = () => [...main.querySelectorAll(".doc-head .colhead")].filter((h) => h.getClientRects().length);
  function applyColumns() {
    for (const mode of ["beside", "under"]) {
      const f = columns[mode];
      document.body.classList.toggle(`cols-${mode}`, Boolean(f));
      if (f) document.body.style.setProperty(`--grid-${mode}`, f.map((x) => `minmax(0, ${x.toFixed(4)}fr)`).join(" "));
      else document.body.style.removeProperty(`--grid-${mode}`);
    }
    $("#colsReset").hidden = !columns.beside && !columns.under;
    requestAnimationFrame(labelHandles);
  }
  // Each handle names the two columns it sits between and the left one's share of them.
  function labelHandles() {
    const heads = visibleHeads();
    heads.forEach((head, i) => {
      const h = head.querySelector(".col-handle");
      if (!h || i === 0) return;
      const [a, b] = [heads[i - 1], head].map((x) => x.getBoundingClientRect().width);
      h.setAttribute("aria-valuenow", String(Math.round((100 * a) / (a + b))));
      h.setAttribute("aria-label", t("cols.handle", { left: heads[i - 1].firstChild.textContent, right: head.firstChild.textContent }));
      h.title = t("cols.title");
    });
  }
  // Move the boundary before heads[i] by dx pixels and keep the result as proportions.
  function resizeColumns(widths, i, dx) {
    const min = COL_MIN_REM * rem();
    const pair = widths[i - 1] + widths[i];
    const left = Math.min(Math.max(widths[i - 1] + dx, min), pair - min);
    const w = widths.slice();
    w[i - 1] = left;
    w[i] = pair - left;
    const total = w.reduce((x, y) => x + y, 0);
    columns[colMode()] = w.map((x) => x / total);
    applyColumns();
  }
  function handleIndex(handle) { return visibleHeads().indexOf(handle.closest(".colhead")); }
  function resetColumns() {
    delete columns[colMode()];
    store.set("columns", columns);
    applyColumns();
  }
  main.addEventListener("pointerdown", (e) => {
    const handle = e.target.closest(".col-handle");
    if (!handle || e.button !== 0) return;
    e.preventDefault();
    const i = handleIndex(handle);
    const widths = visibleHeads().map((h) => h.getBoundingClientRect().width);
    const x0 = e.clientX;
    handle.setPointerCapture(e.pointerId);
    handle.classList.add("active");
    document.body.classList.add("col-resizing");
    const move = (ev) => resizeColumns(widths, i, ev.clientX - x0);
    const up = () => {
      handle.removeEventListener("pointermove", move);
      handle.classList.remove("active");
      document.body.classList.remove("col-resizing");
      store.set("columns", columns);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up, { once: true });
    handle.addEventListener("pointercancel", up, { once: true });
  });
  main.addEventListener("dblclick", (e) => { if (e.target.closest(".col-handle")) resetColumns(); });
  function nudgeColumns(handle, dir) {
    const widths = visibleHeads().map((h) => h.getBoundingClientRect().width);
    resizeColumns(widths, handleIndex(handle), dir * 2 * rem());
    store.set("columns", columns);
  }

  // ---------------------------------------------------------------- hover + cards
  function tokenAt(el) {
    const entry = state.blocks.get(Number(el.dataset.b));
    if (!entry || !entry.ann) return null;
    const sentence = entry.ann.sentences[Number(el.dataset.s)];
    return { entry, sentence, tok: sentence.tokens[Number(el.dataset.t)] };
  }

  function cardHtml(info, pinned, byKeys) {
    const { tok, entry, sentence } = info;
    const notes = (tok.notes || [])
      .map((n) => entry.ann.notes.find((x) => x.n === n)).filter(Boolean);
    const seenCount = seenTimes(tok.lemma);
    const de = state.lang === "de";
    const rows = [];
    const label = (key) => esc(t(key));
    if (tok.reading) rows.push([label("card.reading"), `<span class="jp" lang="ja">${esc(tok.reading)}</span>`]);
    if (tok.romaji) rows.push([label("card.romaji"), esc(tok.romaji)]);
    if (tok.politeness) {
      const key = `politeness.${tok.politeness}`;
      rows.push([label("card.politeness"), esc(I18n.has(key) ? t(key) : tok.politeness)]);
    }
    if (tok.case) rows.push([label(de ? "card.case" : "card.role"), esc(tok.case)]);
    if (tok.form) rows.push([label("card.form"), esc(tok.form)]);
    if (tok.plural && tok.plural !== "—") rows.push([label("card.plural"), `<span lang="${state.lang}">${esc(tok.plural)}</span>`]);
    if (tok.plural === "—") rows.push([label("card.plural"), label("card.pluralNone")]);
    const lemma = langInfo().ruby ? rubyHtml(tok.lemma, "") : lemmaHtml(tok.lemma, tok.gender);
    return `
      <span class="pin">${esc(t(pinned ? (touch() ? "card.pinnedTouch" : "card.pinned") : byKeys ? "card.enterToPin" : "card.clickToPin"))}</span>
      <div><span class="lemma" lang="${state.lang}">${lemma}</span>
        <span class="pos">${esc(posLabel(tok.pos))}</span></div>
      <div class="gloss">${esc(tok.gloss)}</div>
      ${rows.length ? `<dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>` : ""}
      ${notes.length ? `<div class="cnotes">${notes.map((n) =>
        `<div><b>${n.n}.</b> ${prettyNote(n.title)}</div>`).join("")}</div>` : ""}
      ${entry.lowTrust ? `<div class="trust-line">${trustTag(entry.model)} ${esc(t("trust.line"))}</div>` : ""}
      <div class="seen">${esc(seenCount ? t("card.seen", { count: seenCount }) : t("card.new"))} · <i lang="${state.own}">${esc(sentence.en)}</i></div>
      ${studyOn() && tok.lemma && !imagePage() && (pinned || byKeys) ? studyRowHtml(tok, pinned) : ""}`;
  }

  // The screen edges the system draws over (--sa-* in reader.css), in px.
  const safeProbe = document.createElement("div");
  safeProbe.style.cssText = "position:fixed;visibility:hidden;pointer-events:none;inset:0 auto auto 0;" +
    "padding:var(--sa-t) var(--sa-r) var(--sa-b) var(--sa-l)";
  safeProbe.setAttribute("aria-hidden", "true");
  document.body.append(safeProbe);
  function safeInsets() {
    const cs = getComputedStyle(safeProbe);
    return { top: parseFloat(cs.paddingTop) || 0, right: parseFloat(cs.paddingRight) || 0,
      bottom: parseFloat(cs.paddingBottom) || 0, left: parseFloat(cs.paddingLeft) || 0 };
  }
  // What can be seen: the visual viewport leaves out a pinch zoom and the on-screen keyboard,
  // and the safe area leaves out the status bar, rounded corners and home indicator.
  function visibleArea() {
    const vv = window.visualViewport;
    const v = vv
      ? { left: vv.offsetLeft, top: vv.offsetTop, width: vv.width, height: vv.height }
      : { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
    const sa = safeInsets();
    return { left: v.left + sa.left, top: v.top + sa.top,
      width: v.width - sa.left - sa.right, height: v.height - sa.top - sa.bottom };
  }
  function placeBeside(box, el) {
    const r = el.getBoundingClientRect();
    const view = visibleArea();
    box.hidden = false;
    const bw = box.offsetWidth;
    const bh = box.offsetHeight;
    const left = Math.min(Math.max(view.left + 8, r.left), view.left + view.width - bw - 8);
    let top = r.bottom + 8;
    if (top + bh > view.top + view.height - 8) top = Math.max(view.top + 8, r.top - bh - 8);
    box.style.left = `${left}px`;
    box.style.top = `${top}px`;
  }
  // On a phone the card is a sheet at the bottom (reader.css); a pinned word it would cover
  // scrolls up above it.
  const PHONE = matchMedia("(max-width: 600px)");
  function placeCard(el) {
    if (!PHONE.matches) { placeBeside(card, el); return; }
    card.style.left = card.style.top = "";
    card.hidden = false;
    if (!state.pinned) return; // a hover card would close on the scroll
    const sheetTop = card.getBoundingClientRect().top;
    const r = el.getBoundingClientRect();
    if (r.bottom > sheetTop - 12) window.scrollBy({ top: r.bottom - sheetTop + 24, behavior: "smooth" });
  }

  // The word a card is shown for points at it (aria-describedby), so a screen reader reads it.
  let cardFor = null;
  function showCard(el, pinned = false, byKeys = false) {
    const info = tokenAt(el);
    if (!info) return;
    if (cardFor && cardFor !== el) cardFor.removeAttribute("aria-describedby");
    cardFor = el;
    card.innerHTML = cardHtml(info, pinned, byKeys);
    placeCard(el);
    el.setAttribute("aria-describedby", "card");
  }

  // On touch there is no hover: a pinned word lights its sentence and notes until unpinned.
  let litTok = null;
  function lightPinned(tok) {
    if (litTok) { highlightSentence(litTok.closest(".s"), false); lightWordNotes(litTok, false); }
    litTok = tok;
    if (tok) { highlightSentence(tok.closest(".s"), true); lightWordNotes(tok, true); }
  }
  function hideCard(force = false) {
    if (state.pinned && !force) return;
    if (state.pinned) state.pinned.classList.remove("pinned");
    if (litTok) lightPinned(null);
    state.pinned = null;
    card.hidden = true;
    if (cardFor) cardFor.removeAttribute("aria-describedby");
    cardFor = null;
  }

  let dwellTimer = null;
  function scheduleSeen(el) {
    clearTimeout(dwellTimer);
    dwellTimer = setTimeout(() => logSeen(el), 700);
  }
  function logSeen(el) {
    const info = tokenAt(el);
    if (!info) return;
    const { tok, sentence } = info;
    if (!tok.lemma || NO_LOG_POS.includes(tok.pos)) return;
    const key = `${el.dataset.b}:${el.dataset.s}:${el.dataset.t}`;
    if (state.loggedThisPage.has(key)) return;
    state.loggedThisPage.add(key);
    api("/api/seen", { method: "POST", body: {
      lemma: tok.lemma, lang: state.lang, gloss: tok.gloss, gender: tok.gender, pos: tok.pos, example: sentence.tl,
    } }).then((r) => { state.seen[tok.lemma] = r.count; }).catch(() => {});
    schedulePageWords();
  }

  function highlightSentence(el, on) {
    const { b, s } = el.dataset;
    document.querySelectorAll(`.s[data-b="${b}"][data-s="${s}"]`).forEach((x) => x.classList.toggle("hl", on));
  }
  function highlightNote(b, n, on) {
    document.querySelectorAll(`.note[data-b="${b}"][data-n="${n}"]`).forEach((x) => x.classList.toggle("hl", on));
    const entry = state.blocks.get(Number(b));
    if (!entry || !entry.ann) return;
    const note = entry.ann.notes.find((x) => x.n === Number(n));
    const color = note ? `var(--k-${note.kind})` : "var(--hl)";
    entry.row.querySelectorAll(`sup.ref[data-n="${n}"]`).forEach((r) => r.classList.toggle("hl", on));
    entry.row.querySelectorAll(".tok").forEach((t) => {
      const info = tokenAt(t);
      if (info && (info.tok.notes || []).includes(Number(n))) {
        t.classList.toggle("linked", on);
        t.style.setProperty("--kc", color);
      }
    });
  }

  // ---------------------------------------------------------------- read aloud
  let voice = null;
  const warnedVoice = new Set();
  function pickVoice() {
    if (!("speechSynthesis" in window)) return;
    const info = langInfo();
    const code = info.speech.slice(0, 2).toLowerCase();
    const voices = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().replace("_", "-").startsWith(code));
    const preferred = (v) => info.voices.some((name) => v.name.startsWith(name));
    voice = voices.find((v) => preferred(v) && /premium|enhanced/i.test(v.name))
      || voices.find(preferred)
      || voices.find((v) => v.lang.replace("_", "-") === info.speech)
      || voices[0] || null;
  }
  if ("speechSynthesis" in window) speechSynthesis.addEventListener("voiceschanged", pickVoice);

  function speak(btn) {
    const entry = state.blocks.get(Number(btn.dataset.b));
    const sentence = entry && entry.ann && entry.ann.sentences[Number(btn.dataset.s)];
    if (sentence) speakText(sentence.tl, state.lang, btn.closest(".s"));
  }
  // Read `text` aloud in `lang`; `el` is marked while it speaks, and a second press stops it.
  function speakText(text, lang, el) {
    if (!("speechSynthesis" in window)) {
      showBanner(esc(t(core ? "say.noSpeechApp" : "say.noSpeech")));
      return;
    }
    const wasSpeaking = el.classList.contains("speaking");
    speechSynthesis.cancel();
    document.querySelectorAll(".speaking").forEach((x) => x.classList.remove("speaking"));
    if (wasSpeaking) return; // second click stops
    const info = langInfo(lang);
    const own = lang === state.lang; // the picked voice is for the current language
    if (own && !voice) pickVoice();
    if (own && !voice && !warnedVoice.has(info.code)) {
      warnedVoice.add(info.code);
      // iOS may hand over its voice list a moment late: look again before warning.
      const warn = () => {
        pickVoice();
        if (voice) return;
        const key = { ios: "say.noVoiceIos", windows: "say.noVoiceWindows", linux: "say.noVoiceLinux" }[system()] || "say.noVoice";
        showBanner(esc(t(key, { language: langName(info.code), voice: info.voices[0] || "" })));
      };
      if (speechSynthesis.getVoices().length) warn();
      else setTimeout(warn, 1500);
    }
    const u = new SpeechSynthesisUtterance(text);
    u.lang = info.speech;
    if (own && voice) u.voice = voice;
    u.rate = 0.9;
    u.onstart = () => el.classList.add("speaking");
    u.onend = u.onerror = () => el.classList.remove("speaking");
    speechSynthesis.speak(u);
  }

  // WebKit sends a finger's tap as mouseover first; showing the card then would swallow the
  // click ("the first tap only hovers"). On touch a tap pins directly instead.
  main.addEventListener("mouseover", (e) => {
    if (touch()) return;
    const tok = e.target.closest(".tok");
    const sentence = e.target.closest(".s");
    const note = e.target.closest(".note");
    const ref = e.target.closest("sup.ref");
    if (sentence) highlightSentence(sentence, true);
    if (tok && !state.pinned) { showCard(tok); scheduleSeen(tok); }
    if (note) highlightNote(note.dataset.b, note.dataset.n, true);
    if (ref) highlightNote(ref.dataset.b, ref.dataset.n, true);
  });
  main.addEventListener("mouseout", (e) => {
    if (touch()) return;
    const tok = e.target.closest(".tok");
    const sentence = e.target.closest(".s");
    const note = e.target.closest(".note");
    const ref = e.target.closest("sup.ref");
    if (sentence && !sentence.contains(e.relatedTarget)) highlightSentence(sentence, false);
    if (tok && !tok.contains(e.relatedTarget)) { clearTimeout(dwellTimer); hideCard(); }
    if (note && !note.contains(e.relatedTarget)) highlightNote(note.dataset.b, note.dataset.n, false);
    if (ref) highlightNote(ref.dataset.b, ref.dataset.n, false);
  });
  main.addEventListener("click", (e) => {
    const star = e.target.closest("button.note-star");
    if (star) { e.stopPropagation(); if (star.getAttribute("aria-disabled") !== "true") addNoteCard(star); return; }
    if (e.target.closest("#pwAdd")) { addTicked(); return; }
    if (bookClick(e)) return;
    const tok = e.target.closest(".tok");
    const ref = e.target.closest("sup.ref");
    const say = e.target.closest("button.say");
    if (say) { speak(say); e.stopPropagation(); return; }
    const chip = e.target.closest(".notes-compact .note, .row.link .note, .note.folded, .note.open");
    if (chip && !e.target.closest("a")) { toggleNote(chip); return; }
    const en = document.body.classList.contains("en-under") && e.target.closest(".row:not(.meta) > .en");
    if (en && !e.target.closest("button, a")) { toggleEn(en); return; }
    if (ref) {
      const note = document.querySelector(`.note[data-b="${ref.dataset.b}"][data-n="${ref.dataset.n}"]`);
      if (note && note.matches(".notes-compact .note, .row.link .note, .note.folded") && !note.classList.contains("open")) {
        toggleNote(note);
      }
      if (note) {
        note.scrollIntoView({ block: "nearest", behavior: reduceMotion() ? "auto" : "smooth" });
        note.classList.add("hl");
        setTimeout(() => note.classList.remove("hl"), 1400);
      }
      return;
    }
    // Beside the text a note's title isn't a toggle: it takes you to its word.
    const title = e.target.closest(".note .title");
    if (title) { focusNoteWord(title.closest(".note")); return; }
    if (tok) {
      if (state.pinned === tok) hideCard(true);
      else togglePin(tok);
      e.stopPropagation();
    }
  });
  document.addEventListener("click", (e) => {
    if (state.pinned && !card.contains(e.target) && !e.target.closest(".tok")) hideCard(true);
  });

  // ---------------------------------------------------------------- explanations on tap
  // What a pointer learns from a tooltip (title), a finger gets by tapping: a small bubble.
  const tip = document.createElement("div");
  tip.id = "tip";
  tip.className = "tip-pop";
  tip.setAttribute("role", "status");
  tip.hidden = true;
  document.body.append(tip);
  let tipFor = null;
  function hideTip() {
    tip.hidden = true;
    tipFor = null;
  }
  document.addEventListener("click", (e) => {
    const el = touch() && e.target.closest && e.target.closest("[data-tip]");
    if (!el) { if (!tip.hidden && !tip.contains(e.target)) hideTip(); return; }
    // The tap is for the explanation, not for the note or word it sits in.
    e.preventDefault();
    e.stopPropagation();
    if (tipFor === el) { hideTip(); return; }
    tip.textContent = el.getAttribute("title") || "";
    tipFor = el;
    placeBeside(tip, el);
  }, { capture: true });
  window.addEventListener("scroll", () => { if (!tip.hidden) hideTip(); }, { passive: true });
  window.addEventListener("scroll", () => { if (!state.pinned && !cardByFocus()) hideCard(); }, { passive: true });

  // ---------------------------------------------------------------- keyboard: words and notes
  // Whatever pointing shows, reaching it with the keyboard shows too (UI standard §11).
  // Each paragraph is one Tab stop; the arrow keys move between its words.
  const wordsOf = (tok) => [...tok.closest(".tl").querySelectorAll(".tok")];
  function focusWord(tok) {
    if (!tok) return;
    wordsOf(tok).forEach((w) => { w.tabIndex = w === tok ? 0 : -1; });
    tok.focus();
  }
  function moveWord(tok, step) {
    const words = wordsOf(tok);
    focusWord(words[words.indexOf(tok) + step]);
  }
  const cardByFocus = () => document.activeElement && document.activeElement.matches && document.activeElement.matches(".tok");
  function togglePin(tok) {
    if (!tokenAt(tok)) return; // the colour key's sample words look like words but aren't
    if (state.pinned === tok) { hideCard(true); showCard(tok, false, true); return; }
    hideCard(true);
    state.pinned = tok;
    tok.classList.add("pinned");
    showCard(tok, true);
    if (touch()) lightPinned(tok);
    logSeen(tok);
  }
  // The notes a word points at, lit up as its numbers are when hovered.
  function lightWordNotes(tok, on) {
    const info = tokenAt(tok);
    if (info) (info.tok.notes || []).forEach((n) => highlightNote(tok.dataset.b, n, on));
  }
  // Beside the text, a note's title takes you to the first word it is about.
  function focusNoteWord(note) {
    const entry = state.blocks.get(Number(note.dataset.b));
    if (!entry) return;
    const n = Number(note.dataset.n);
    focusWord([...entry.row.querySelectorAll(".tl .tok")].find((tk) => {
      const info = tokenAt(tk);
      return info && (info.tok.notes || []).includes(n);
    }));
  }
  main.addEventListener("focusin", (e) => {
    const tok = e.target.closest(".tok");
    const note = e.target.closest(".note");
    if (tok) {
      wordsOf(tok).forEach((w) => { w.tabIndex = w === tok ? 0 : -1; });
      if (touch()) return; // a tap focuses the word too; the click pins it
      highlightSentence(tok.closest(".s"), true);
      lightWordNotes(tok, true);
      if (!state.pinned) { showCard(tok, false, true); scheduleSeen(tok); }
    }
    if (note) highlightNote(note.dataset.b, note.dataset.n, true);
  });
  main.addEventListener("focusout", (e) => {
    const tok = e.target.closest(".tok");
    const note = e.target.closest(".note");
    if (tok && touch()) return;
    if (tok) {
      highlightSentence(tok.closest(".s"), false);
      lightWordNotes(tok, false);
      clearTimeout(dwellTimer);
      if (!state.pinned) hideCard();
    }
    if (note && !note.contains(e.relatedTarget)) highlightNote(note.dataset.b, note.dataset.n, false);
  });

  // ---------------------------------------------------------------- the key map
  // One table: the key handler below dispatches from it, and the Accessibility page draws
  // its key map from it, so the two can't drift apart. `keys` are KeyboardEvent.key values.
  // Scopes: "page" (anywhere but a text field), "any", "word" (a focused word),
  // "fake-button" (an element with role="button" that isn't a <button>); none = the browser's own.
  const KEYMAP = [
    { keys: ["/"], does: "keys.slash", scope: "page", run: () => { $("#url").focus(); $("#url").select(); } },
    { keys: ["?"], does: "keys.help", scope: "page", run: () => { closeDrawers(); location.hash = "#/accessibility"; } },
    { keys: ["Escape"], does: "keys.escape", scope: "any", run: escapeLast },
    { keys: ["Tab"], does: "keys.tab" },
    { keys: ["ArrowLeft", "ArrowRight"], does: "keys.words", scope: "word", run: (e, tok) => moveWord(tok, e.key === "ArrowRight" ? 1 : -1) },
    { keys: ["Home", "End"], does: "keys.ends", scope: "word", run: (e, tok) => { const w = wordsOf(tok); focusWord(e.key === "Home" ? w[0] : w[w.length - 1]); } },
    { keys: ["Enter", " "], does: "keys.pin", scope: "word", run: (e, tok) => togglePin(tok) },
    { keys: ["l"], does: "keys.learn", scope: "word", run: (e, tok) => (studyKey(e) ? addWordCard(tok, "cloze") : false) },
    { keys: ["L"], does: "keys.learnSay", scope: "word", run: (e, tok) => (studyKey(e) ? addWordCard(tok, "say") : false) },
    { keys: ["Enter"], does: "keys.reviewEnter" },
    { keys: ["1", "2", "3", "4"], does: "keys.rate", scope: "review", run: (e) => rate(Number(e.key)) },
    { keys: ["b"], does: "keys.closeBook", scope: "page", run: () => (studyOn() ? closeBook() : false) },
    { keys: ["Enter"], does: "keys.recallSubmit", scope: "recall", run: () => { compareRecall(); } },
    { keys: ["ArrowLeft", "ArrowRight"], does: "keys.columns", scope: "column-handle", run: (e, h) => nudgeColumns(h, e.key === "ArrowRight" ? 1 : -1) },
    { keys: ["Enter", " "], does: "keys.activate", scope: "fake-button", run: (e, el) => el.click() },
  ];
  const typing = (el) => el && (el.isContentEditable || /^(input|textarea|select)$/i.test(el.tagName));
  function scopeTarget(scope, e) {
    if (scope === "any") return document.body;
    if (scope === "page") return !typing(e.target) && !e.metaKey && !e.ctrlKey && !e.altKey ? document.body : null;
    if (scope === "word") return e.target.closest && e.target.closest("main .tl .tok");
    // Review ratings: once the answer is shown, and never while typing (digits stay digits).
    if (scope === "review") {
      return rv && rv.stage === "shown" && !typing(e.target) && !e.metaKey && !e.ctrlKey && !e.altKey ? document.body : null;
    }
    // Close the book: ⌘↩ (Ctrl+Enter) in the box compares; a plain Enter is a new line.
    if (scope === "recall") return e.target.id === "recallText" && (e.metaKey || e.ctrlKey) ? e.target : null;
    if (scope === "column-handle") return e.target.closest && e.target.closest(".col-handle");
    if (scope === "fake-button") return e.target.matches && e.target.matches('[role="button"]:not(button)') ? e.target : null;
    return null;
  }
  document.addEventListener("keydown", (e) => {
    if (e.isComposing) return;
    for (const k of KEYMAP) {
      if (!k.run || !k.keys.includes(e.key)) continue;
      const target = scopeTarget(k.scope, e);
      if (!target) continue;
      if (k.run(e, target) === false) continue; // nothing to do here: leave the key alone
      e.preventDefault();
      return;
    }
  });

  // Escape closes the last thing opened, and puts focus back where it was.
  function escapeLast() {
    const active = document.activeElement;
    if (!card.hidden) {
      const tok = state.pinned;
      hideCard(true);
      if (tok) focusWord(tok);
      return true;
    }
    const openNote = active && active.closest && active.closest(".note.open");
    if (openNote) { toggleNote(openNote); return true; }
    const pop = [...document.querySelectorAll(".popover")].find((p) => !p.hidden);
    if (pop) { closePopovers(); document.querySelector(`[aria-controls="${pop.id}"]`).focus(); return true; }
    if (DRAWERS.some((id) => !$(`#${id}`).hidden)) { closeDrawers(true); return true; }
    if (state.recall && state.recall.closed) { openBook(); return true; }
    if (currentRoute().view === "review") { leaveReview(); return true; }
    return false;
  }

  const KEY_NAMES = { Escape: "Esc", ArrowLeft: "←", ArrowRight: "→", Tab: "Tab", l: "L", L: "⇧ L", b: "B" };
  const keyName = (k) => (k === " " ? t("key.space") : k === "Enter" ? t("key.enter")
    : k === "Home" ? t("key.home") : k === "End" ? t("key.end") : KEY_NAMES[k] || k);
  function keymapHtml() {
    const or = `<span class="or">${esc(t("a11y.or"))}</span>`;
    return `<table class="keymap">
        <thead><tr><th scope="col">${esc(caps(t("a11y.keyCol")))}</th><th scope="col">${esc(caps(t("a11y.actionCol")))}</th></tr></thead>
        <tbody>${KEYMAP.map((k) => `<tr><td>${k.keys.map((x) => `<kbd class="key">${esc(keyName(x))}</kbd>`).join(or)}</td>
          <td>${esc(t(k.does))}</td></tr>`).join("")}</tbody></table>`;
  }

  // ---------------------------------------------------------------- Wortschatz drawer
  // One drawer at a time: Vocabulary, Settings, or Edit wording. A drawer remembers what
  // opened it; closing it with Escape or × puts focus back there, reopening Settings first
  // when that is where Edit wording was opened from.
  const DRAWERS = ["ws", "settings", "wording"];
  let drawerFrom = null; // { opener, parent }
  function closeDrawers(restore = false) {
    DRAWERS.forEach((id) => { $(`#${id}`).hidden = true; });
    const from = drawerFrom;
    drawerFrom = null;
    if (!restore || !from || !from.opener.isConnected) return;
    if (from.parent) openDrawer(from.parent, from.parentFrom && from.parentFrom.opener, from.opener);
    else from.opener.focus();
  }
  function openDrawer(id, opener = document.activeElement, focusEl = null) {
    const parentEl = opener && opener.closest && opener.closest(".drawer");
    const from = { opener: opener || $("#setBtn"), parent: parentEl && parentEl.id !== id ? parentEl.id : null, parentFrom: drawerFrom };
    DRAWERS.forEach((d) => { $(`#${d}`).hidden = true; });
    drawerFrom = from;
    $(`#${id}`).hidden = false;
    (focusEl || $(`#${id} h2`)).focus();
    if (id === "settings") {
      turnsError = "";
      lookForModels();
    }
  }

  async function openWortschatz() {
    if ($("#ws").hidden) openDrawer("ws");
    applyWsTabs();
    const data = await api(`/api/wortschatz?lang=${state.lang}`);
    state.wsWords = data.words;
    renderWortschatz();
    if (wsTab === "deck") loadDeckTab();
  }
  function renderWortschatz() {
    const q = $("#wsFilter").value.trim().toLowerCase();
    const sort = $("#wsSort").value;
    const bare = (w) => w.lemma.replace(ARTICLE, "$3");
    let words = (state.wsWords || []).filter((w) =>
      !q || w.lemma.toLowerCase().includes(q) || (w.gloss || "").toLowerCase().includes(q));
    if (sort === "count") words = words.slice().sort((a, b) => b.count - a.count);
    if (sort === "alpha") words = words.slice().sort((a, b) => bare(a).localeCompare(bare(b), state.lang));
    $("#wsCount").textContent = t("ws.count", { count: (state.wsWords || []).length });
    $("#wsList").innerHTML = words.map((w) => `
      <li><span class="c">${w.count}×</span>
        <span class="w" lang="${state.lang}">${lemmaHtml(w.lemma, w.gender)}</span> <span class="g" lang="${state.own}">${esc(w.gloss)}</span>
        ${w.example ? `<div class="ex" lang="${state.lang}">${esc(w.example)}</div>` : ""}</li>`).join("")
      || `<li class="muted">${esc(t(byInput("ws.empty"), { language: langName(state.lang) }))}</li>`;
  }

  // ---------------------------------------------------------------- study mode
  // Off by default, and invisible until it is turned on in ⚙ → Study mode. Only the
  // TypeScript core has it: the Python app's /api/state has no `study`, so none of this
  // shows there. Cards are added only by the reader's choice (★ on a word or a note, or
  // the end-of-page list); the core cuts each one from the saved annotation.
  const studyOn = () => Boolean(state.study && state.study.enabled);
  const imagePage = () => Boolean(state.page && state.page.url.startsWith("image:"));
  const studyKey = (e) => studyOn() && !imagePage() && !e.metaKey && !e.ctrlKey && !e.altKey;
  const RETENTIONS = [0.85, 0.88, 0.9, 0.92, 0.95];
  const deckKey = (kind, lemma) => `${kind}\t${lemma}`;
  // A word's cards (fill-in or "say it"): "" when it has none, else the first one's status.
  const wordStatus = (lemma) => state.deck.get(deckKey("cloze", lemma)) || state.deck.get(deckKey("say", lemma)) || "";

  async function loadDeck() {
    state.deck = new Map();
    if (!studyOn()) return;
    try {
      const res = await api(`/api/cards?lang=${state.lang}`);
      for (const c of res.cards) state.deck.set(deckKey(c.kind, c.lemma), c.status);
    } catch { /* the stars still work; they only can't tell what's in the deck already */ }
  }

  function renderStudySettings() {
    const s = state.study;
    $("#studySec").hidden = !s;
    $(".set-toc a[href='#sec-study']").hidden = !s;
    if (!s) return;
    $("#studyOn").checked = s.enabled;
    $("#studyOptions").disabled = !s.enabled;
    $("#studyMinutes").innerHTML = [5, 10, 15].map((n) =>
      `<option value="${n}"${n === s.minutes ? " selected" : ""}>${esc(t("study.minutesN", { n }))}</option>`).join("");
    $("#studyNew").value = String(s.new_per_day);
    const percent = new Intl.NumberFormat(I18n.lang(), { style: "percent" });
    const values = RETENTIONS.includes(s.retention) ? RETENTIONS : [...RETENTIONS, s.retention].sort();
    $("#studyRetention").innerHTML = values.map((v) => {
      const label = percent.format(v);
      return `<option value="${v}"${v === s.retention ? " selected" : ""}>${esc(v === 0.9 ? t("study.recommended", { value: label }) : label)}</option>`;
    }).join("");
    $("#studyMix").checked = s.interleave_langs;
    $("#studyPretest").checked = s.pretest;
  }

  // `changed`: the mode was just turned on or off, so the page is drawn again (stars, list).
  async function applyStudy(changed = false) {
    document.body.classList.toggle("study-on", studyOn());
    renderStudySettings();
    updateReviewBadge();
    applyWsTabs();
    if (!changed) return;
    await loadDeck();
    if (currentRoute().view !== "a11y") render();
  }

  async function saveStudy(patch) {
    const wasOn = studyOn();
    try {
      const res = await api("/api/settings", { method: "POST", body: { study: patch } });
      if (res.study) state.study = res.study;
    } catch (err) {
      showBanner(esc(errText(err)));
    }
    await applyStudy(wasOn !== studyOn());
  }
  $("#studyOn").addEventListener("change", (e) => saveStudy({ enabled: e.target.checked }));
  $("#studyMinutes").addEventListener("change", (e) => saveStudy({ minutes: Number(e.target.value) }));
  $("#studyRetention").addEventListener("change", (e) => saveStudy({ retention: Number(e.target.value) }));
  $("#studyMix").addEventListener("change", (e) => saveStudy({ interleave_langs: e.target.checked }));
  $("#studyPretest").addEventListener("change", (e) => saveStudy({ pretest: e.target.checked }));
  $("#studyNew").addEventListener("change", (e) => {
    const n = Number(e.target.value);
    if (Number.isInteger(n) && n >= 0 && n <= 100) saveStudy({ new_per_day: n });
    else renderStudySettings();
  });

  // A card was added: remember it, and take the new due count.
  function cardAdded(res) {
    state.deck.set(deckKey(res.card.kind, res.card.lemma), res.card.status);
    if (state.study && typeof res.due === "number") state.study.due = res.due;
    updateReviewBadge();
  }
  const where = (entry) => ({ lang: state.lang, text: entry.block.text, block: entry.block.id, url: state.page.url, title: state.page.title });

  // ★ on the word card. The card is a tooltip, so these buttons serve the pointer; the
  // keys L and ⇧L (KEYMAP) do the same for the focused word.
  function studyRowHtml(tok, pinned) {
    const status = wordStatus(tok.lemma);
    if (status) {
      return `<div class="study-row"><span class="in-deck">${icon(status === "ignored" ? "info" : "check")} ${
        esc(t(status === "ignored" ? "study.notLearning" : "study.inDeck"))}</span></div>`;
    }
    if (!pinned) return `<div class="study-row muted">${esc(t("study.keysHint"))}</div>`;
    return `<div class="study-row">
        <button type="button" class="btn-quiet" data-add="cloze" title="${esc(t("study.learnTitle"))}">${icon("star")} ${esc(t("study.learn"))}</button>
        <button type="button" class="btn-quiet" data-add="say" title="${esc(t("study.sayTitle"))}">${esc(t("study.say"))}</button>
      </div>`;
  }
  card.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-add]");
    if (b && state.pinned) addWordCard(state.pinned, b.dataset.add);
  });

  async function addWordCard(tokEl, kind) {
    const info = tokenAt(tokEl);
    if (!info || !info.tok.lemma || !state.page) return;
    try {
      const res = await api("/api/cards", { method: "POST", body: {
        ...where(info.entry), kind, s: Number(tokEl.dataset.s), t: Number(tokEl.dataset.t) } });
      cardAdded(res);
      announce(t("study.added", { word: res.card.lemma }));
      if (state.pinned === tokEl) showCard(tokEl, true);
      else if (cardFor === tokEl && !card.hidden) showCard(tokEl, false, true);
      schedulePageWords();
    } catch (err) {
      showBanner(esc(errText(err)));
    }
  }

  // ★ on a margin note: a "why?" card. Once added it stays focusable, marked as in the deck.
  function noteStarHtml(bid, note) {
    const inDeck = state.deck.has(deckKey("why", note.anchor || note.title));
    const label = esc(t(inDeck ? "study.noteInDeck" : "study.noteStar", { n: note.n }));
    return `<button type="button" class="note-star" data-b="${bid}" data-n="${note.n}" aria-disabled="${inDeck}" title="${label}" aria-label="${label}">${icon("star")}</button>`;
  }
  async function addNoteCard(star) {
    const entry = state.blocks.get(Number(star.dataset.b));
    if (!entry || !entry.ann || !state.page) return;
    const n = Number(star.dataset.n);
    try {
      const res = await api("/api/cards", { method: "POST", body: { ...where(entry), kind: "why", n } });
      cardAdded(res);
      const label = t("study.noteInDeck", { n });
      star.setAttribute("aria-disabled", "true");
      star.title = label;
      star.setAttribute("aria-label", label);
      announce(t("study.added", { word: res.card.lemma }));
    } catch (err) {
      showBanner(esc(errText(err)));
    }
  }

  // The end-of-page list: the words looked up on this page (state.loggedThisPage) that
  // aren't in the deck yet, each with a tick box. It is refreshed while it is in view.
  let pageWords = new Map(); // lemma -> { b, s, t, tok }
  let pageWordsSeen = null;
  let pageWordsVisible = false;
  let pageWordsTimer = null;
  function resetPageWords() {
    if (pageWordsSeen) pageWordsSeen.disconnect();
    pageWordsSeen = null;
    pageWordsVisible = false;
    clearTimeout(pageWordsTimer);
    pageWords = new Map();
  }
  function pageWordsPanel() {
    const sec = document.createElement("section");
    sec.className = "page-words tile";
    sec.id = "pageWords";
    sec.setAttribute("aria-labelledby", "pageWordsTitle");
    sec.innerHTML = `<h2 id="pageWordsTitle" tabindex="-1">${icon("star")} ${esc(t("study.pageWords"))}</h2>
      <div class="pw-body"><p class="muted">${esc(t(imagePage() ? "study.imageNone" : byInput("study.pageWordsEmpty")))}</p></div>`;
    if (!imagePage()) {
      pageWordsSeen = new IntersectionObserver((entries) => {
        pageWordsVisible = entries.some((e) => e.isIntersecting);
        if (pageWordsVisible) refreshPageWords();
      });
      pageWordsSeen.observe(sec);
    }
    return sec;
  }
  function schedulePageWords() {
    if (!pageWordsVisible) return;
    clearTimeout(pageWordsTimer);
    pageWordsTimer = setTimeout(refreshPageWords, 400);
  }
  async function refreshPageWords() {
    const sec = $("#pageWords");
    if (!sec || imagePage()) return;
    const words = new Map();
    for (const key of state.loggedThisPage) {
      const [b, s, ti] = key.split(":").map(Number);
      const entry = state.blocks.get(b);
      const tok = entry && entry.ann && entry.ann.sentences[s] && entry.ann.sentences[s].tokens[ti];
      if (tok && tok.lemma && !words.has(tok.lemma)) words.set(tok.lemma, { b, s, t: ti, tok });
    }
    let open = [];
    if (words.size) {
      try {
        open = (await api("/api/study/candidates", { method: "POST", body: { lang: state.lang, lemmas: [...words.keys()] } })).lemmas;
      } catch {
        open = [...words.keys()].filter((l) => !wordStatus(l));
      }
    }
    if (!sec.isConnected) return; // the page changed meanwhile
    const ticked = new Set([...sec.querySelectorAll(".pw-list input:checked")].map((i) => i.value));
    pageWords = words;
    const body = $(".pw-body", sec);
    if (!words.size || !open.length) {
      body.innerHTML = `<p class="muted">${esc(t(words.size ? "study.pageWordsDone" : byInput("study.pageWordsEmpty")))}</p>`;
      return;
    }
    const ruby = langInfo().ruby;
    body.innerHTML = `<p class="muted">${esc(t("study.pageWordsHelp"))}</p>
      <ul class="pw-list">${open.map((l) => {
        const w = words.get(l);
        return `<li><label><input type="checkbox" value="${esc(l)}"${ticked.has(l) ? " checked" : ""}>
          <span class="w" lang="${state.lang}">${ruby ? rubyHtml(l, "") : lemmaHtml(l, w.tok.gender)}</span>
          <span class="g" lang="${state.own}">${esc(w.tok.gloss)}</span></label></li>`;
      }).join("")}</ul>
      <button type="button" class="btn-quiet" id="pwAdd">${icon("star")} ${esc(t("study.addTicked"))}</button>`;
  }
  async function addTicked() {
    const sec = $("#pageWords");
    if (!sec || !state.page) return;
    const lemmas = [...sec.querySelectorAll(".pw-list input:checked")].map((i) => i.value);
    let added = 0;
    for (const lemma of lemmas) {
      const w = pageWords.get(lemma);
      const entry = w && state.blocks.get(w.b);
      if (!entry) continue;
      try {
        cardAdded(await api("/api/cards", { method: "POST", body: { ...where(entry), kind: "cloze", s: w.s, t: w.t } }));
        added++;
      } catch (err) {
        showBanner(esc(errText(err)));
        break;
      }
    }
    if (added) showBanner(esc(t("study.addedMany", { count: added })));
    await refreshPageWords();
    const next = $("#pageWords input, #pageWords h2");
    if (next) next.focus({ preventScroll: true });
  }

  // ---------------------------------------------------------------- study mode: Close the book (step 2)
  // After reading, the text is hidden and the reader writes down what they remember; the
  // engine compares it with the page's key points (core/recall.ts) and quotes what was
  // missed. "Keep these" turns key points into point cards. With the pretest on (⚙), a new
  // web page first asks 2–3 of those questions, while its text stays hidden. Each step is
  // one engine call through the router, so it counts toward the spend cap (Ollama: local).
  // Only the score is kept by the core; what the reader writes stays in this page's memory.
  const MAX_RECALL = 6000;
  const STUDY_KINDS = new Set(["heading", "para", "comment", "bubble"]);
  const bookable = (page) => studyOn() && Boolean(page) && !page.is_index && page.blocks.some((b) => STUDY_KINDS.has(b.kind));

  function newRecall(page) {
    return { url: page.url, lang: state.lang, points: null, loading: null, pretest: null, text: "", feedback: null, closed: false, scrollY: 0 };
  }

  // The page's key points, asked for once (the core caches them, so a reload is free).
  function keyPoints(r) {
    if (r.points) return Promise.resolve(r.points);
    if (!r.loading) {
      r.loading = api("/api/study/questions", { method: "POST", body: { url: r.url, lang: r.lang } }).then((res) => {
        r.points = res.points;
        if (res.spend) updateSpend(res.spend);
        if (res.note && state.recall === r) showBanner(esc(noteText(res.note)), [], { page: true });
        return res.points;
      }, (err) => { r.loading = null; throw err; });
    }
    return r.loading;
  }

  // What the reader writes goes to the chosen engine; Ollama keeps it on this computer.
  // Own entries only: a word such as "constructor" must not find the object's own methods.
  function seenTimes(lemma) {
    return Object.hasOwn(state.seen, lemma) ? state.seen[lemma] : 0;
  }
  function recallPrivacy() {
    const e = (state.engines || []).find((x) => x.name === state.engine);
    if (!e) return "";
    if (!e.local) return t("recall.privacy", { engine: e.label });
    // Ollama may run on another computer: then what they write does leave this one.
    if (e.name === "ollama" && state.ollama && !state.ollama.here) {
      return t("recall.privacyOther", { engine: e.label, host: ollamaHostName() });
    }
    return t("recall.privacyLocal", { engine: e.label });
  }

  const closeBookButton = () => `<button type="button" class="btn-quiet book-btn" data-book="close"
      title="${esc(t("recall.closeTitle"))}">${icon("close-book")} ${esc(t("recall.close"))}</button>`;

  function bookEndPanel() {
    const sec = document.createElement("section");
    sec.className = "book-end tile";
    sec.setAttribute("aria-labelledby", "bookEndTitle");
    sec.innerHTML = `<h2 id="bookEndTitle">${icon("close-book")} ${esc(t("recall.endTitle"))}</h2>
      <p class="muted">${esc(t("recall.endHelp"))}</p>${closeBookButton()}`;
    return sec;
  }

  function closeBook() {
    const r = state.recall;
    const doc = $("main .doc");
    if (!r || r.closed || !doc || doc.classList.contains("veiled")) return false;
    hideCard(true);
    r.closed = true;
    r.scrollY = window.scrollY;
    doc.classList.add("book-closed");
    const sec = document.createElement("section");
    sec.className = "recall";
    sec.id = "recall";
    sec.setAttribute("aria-labelledby", "recallTitle");
    sec.innerHTML = `<h1 id="recallTitle" tabindex="-1">${icon("close-book")} ${esc(t("recall.close"))}</h1>
      <p class="recall-page muted">${esc(state.page.title)}</p><div id="recallBody"></div>`;
    doc.prepend(sec);
    if (r.feedback) drawRecallFeedback(); else drawRecallForm();
    window.scrollTo(0, 0);
    keyPoints(r).catch(() => { /* said when comparing */ });
    return true;
  }

  // Back to the text; `block` scrolls to that paragraph and marks it for a moment.
  function openBook(block) {
    const r = state.recall;
    const doc = $("main .doc");
    if (!r || !r.closed || !doc) return false;
    const box = $("#recallText");
    if (box) r.text = box.value;
    r.closed = false;
    $("#recall")?.remove();
    doc.classList.remove("book-closed");
    const entry = block !== undefined && state.blocks.get(block);
    if (entry) {
      entry.row.scrollIntoView({ block: "center", behavior: reduceMotion() ? "auto" : "smooth" });
      entry.row.classList.add("found");
      setTimeout(() => entry.row.classList.remove("found"), 2400);
      const first = $(".tl .tok", entry.row);
      if (first) first.focus({ preventScroll: true });
    } else {
      window.scrollTo(0, r.scrollY);
      $(".book-btn", doc)?.focus({ preventScroll: true });
    }
    return true;
  }

  function drawRecallForm() {
    const r = state.recall;
    $("#recallBody").innerHTML = `<form id="recallForm" class="recall-form" novalidate>
        <label for="recallText">${esc(t("recall.prompt"))}</label>
        <textarea id="recallText" class="field" rows="9" maxlength="${MAX_RECALL}" aria-describedby="recallCount recallPrivacy"></textarea>
        <div class="recall-meta"><span id="recallCount" class="muted"></span><span class="muted kbd-hint">${esc(t("keys.recallHint"))}</span></div>
        <p id="recallPrivacy" class="recall-privacy muted">${esc(recallPrivacy())}</p>
        <div class="recall-actions">
          <button type="submit" class="btn-main">${esc(t("recall.compare"))}</button>
          <button type="button" class="btn-quiet" data-book="open">${esc(t("recall.open"))} <kbd>Esc</kbd></button>
        </div>
        <p id="recallStatus" class="recall-status" role="status"></p>
      </form>`;
    const box = $("#recallText");
    box.value = r.text;
    const count = () => { $("#recallCount").textContent = t("recall.count", { n: fmtNum(box.value.length), max: fmtNum(MAX_RECALL) }); };
    box.addEventListener("input", () => { r.text = box.value; count(); });
    count();
    $("#recallForm").addEventListener("submit", (e) => { e.preventDefault(); compareRecall(); });
    box.focus();
  }

  async function compareRecall() {
    const r = state.recall;
    const form = $("#recallForm");
    if (!r || !form || form.dataset.busy) return;
    const status = $("#recallStatus");
    r.text = $("#recallText").value;
    if (!r.text.trim()) { status.textContent = t("err.recallEmpty"); $("#recallText").focus(); return; }
    form.dataset.busy = "1";
    form.querySelector("button[type=submit]").disabled = true;
    status.textContent = t("recall.comparing");
    try {
      await keyPoints(r);
      const pretest = r.pretest ? Object.fromEntries(r.pretest) : undefined;
      const res = await api("/api/study/recall", { method: "POST", body: { url: r.url, lang: r.lang, text: r.text, pretest } });
      if (res.spend) updateSpend(res.spend);
      if (res.note) showBanner(esc(noteText(res.note)), [], { page: true });
      if (state.recall !== r || !r.closed) return; // the reader moved on meanwhile
      r.feedback = res;
      drawRecallFeedback();
    } catch (err) {
      if (state.recall !== r || !$("#recallForm")) return;
      delete form.dataset.busy;
      form.querySelector("button[type=submit]").disabled = false;
      status.textContent = errText(err);
    }
  }

  const RESULT_ICON = { covered: "check", right: "check", partly: "info", missed: "warning", wrong: "warning", skipped: "info" };
  const resultChip = (kind, result) => `<span class="result r-${esc(result)}">${icon(RESULT_ICON[result] || "info")} ${esc(t(`recall.${kind}.${result}`))}</span>`;

  function drawRecallFeedback() {
    const r = state.recall;
    const fb = r.feedback;
    const lang = r.lang;
    const counts = { covered: 0, partly: 0, missed: 0 };
    for (const p of fb.points) counts[p.result] = (counts[p.result] || 0) + 1;
    const points = fb.points.map((p) => {
      const inDeck = state.deck.has(deckKey("point", p.question_tl));
      const keep = inDeck
        ? `<span class="in-deck">${icon("check")} ${esc(t("study.inDeck"))}</span>`
        : `<label class="rp-keep"><input type="checkbox" value="${p.n}"${p.result === "covered" ? "" : " checked"}> ${esc(t("recall.keepOne"))}</label>`;
      const missed = p.result !== "covered";
      return `<li class="rp">
          <div class="rp-top">${resultChip("result", p.result)}${keep}</div>
          <p class="rp-q" lang="${lang}">${esc(p.question_tl)}</p>
          <p class="rp-en" lang="${state.own}">${esc(p.question_en)}</p>
          ${p.comment ? `<p class="rp-comment">${esc(p.comment)}</p>` : ""}
          ${missed ? `<p class="rp-answer"><span class="muted">${esc(t("recall.answer"))}</span> <span lang="${lang}">${esc(p.answer_tl)}</span></p>
            <blockquote class="rp-quote" lang="${lang}">${esc(p.quote)}</blockquote>
            <button type="button" class="btn-quiet" data-book="show" data-block="${p.block}">${esc(t("recall.show"))}</button>` : ""}
        </li>`;
    }).join("");
    const pre = fb.pretest.length ? `<section class="recall-part"><h2>${icon("pretest")} ${esc(t("recall.pretestTitle"))}</h2><ul class="recall-list">${fb.pretest.map((x) => {
      const p = fb.points.find((q) => q.n === x.n);
      return `<li>${resultChip("pretest", x.result)} <span lang="${lang}">${esc(p ? p.question_tl : "")}</span>${x.comment ? `<span class="rp-comment">${esc(x.comment)}</span>` : ""}</li>`;
    }).join("")}</ul></section>` : "";
    const mistakes = fb.mistakes.length ? `<section class="recall-part"><h2>${esc(t("recall.mistakes"))}</h2><ul class="recall-list">${fb.mistakes.map((m) =>
      `<li><s>${esc(m.claim)}</s> → ${esc(m.correction)}</li>`).join("")}</ul></section>` : "";
    const language = fb.language.length ? `<section class="recall-part"><h2>${esc(t("recall.yourLanguage", { language: langName(lang) }))}</h2><ul class="recall-list">${fb.language.map((x) =>
      `<li><span lang="${lang}"><s>${esc(x.original)}</s> → <b>${esc(x.corrected)}</b></span>${x.why ? `<span class="rp-comment">${esc(x.why)}</span>` : ""}</li>`).join("")}</ul></section>` : "";
    const canKeep = fb.points.some((p) => !state.deck.has(deckKey("point", p.question_tl)));
    $("#recallBody").innerHTML = `<div class="recall-fb">
        <p class="recall-score" id="recallScore" tabindex="-1">${esc(t("recall.score", { covered: counts.covered, partly: counts.partly, missed: counts.missed }))}</p>
        ${fb.summary ? `<p class="recall-summary">${esc(fb.summary)}</p>` : ""}
        <section class="recall-part"><h2>${esc(t("recall.points"))}</h2><ol class="recall-points">${points}</ol>
          ${canKeep ? `<div class="recall-keep"><p class="muted">${esc(t("recall.keepHelp"))}</p>
            <label class="check-row"><input type="checkbox" id="keepImportant"> ${icon("star")} ${esc(t("manage.important"))}</label>
            <button type="button" class="btn-main" data-book="keep">${icon("star")} ${esc(t("recall.keep"))}</button></div>` : ""}
        </section>
        ${pre}${mistakes}${language}
        <div class="recall-actions">
          <button type="button" class="btn-quiet" data-book="again">${esc(t("recall.again"))}</button>
          <button type="button" class="btn-quiet" data-book="open">${esc(t("recall.open"))} <kbd>Esc</kbd></button>
        </div>
      </div>`;
    announce(t("recall.score", { covered: counts.covered, partly: counts.partly, missed: counts.missed }));
    $("#recallScore").focus();
  }

  async function keepPoints(btn) {
    const r = state.recall;
    const ns = [...document.querySelectorAll(".rp-keep input:checked")].map((i) => Number(i.value));
    if (!r || !ns.length) { showBanner(esc(t("recall.keepNone"))); return; }
    btn.disabled = true;
    try {
      const res = await api("/api/study/keep", { method: "POST", body: { url: r.url, lang: r.lang, n: ns, important: $("#keepImportant").checked } });
      for (const card of res.cards) cardAdded({ card });
      showBanner(esc(t("recall.kept", { count: res.cards.length })));
      await refreshStudyCounts();
    } catch (err) {
      showBanner(esc(errText(err)));
    }
    if (state.recall === r && r.closed) drawRecallFeedback();
  }

  // ---------------------------------------------------------------- study mode: the pretest
  const PRETESTED_KEY = "dl.study.pretested";
  const pretested = () => { try { return JSON.parse(localStorage.getItem(PRETESTED_KEY) || "[]"); } catch { return []; } };
  function markPretested(url) {
    const list = pretested().filter((u) => u !== url);
    list.push(url);
    try { localStorage.setItem(PRETESTED_KEY, JSON.stringify(list.slice(-300))); } catch { /* private mode: ask again next time */ }
  }
  const wantsPretest = (page) => bookable(page) && state.study.pretest && /^https?:/.test(page.url) && !pretested().includes(page.url);

  // The text stays hidden (but laid out, so its first screen is translated meanwhile);
  // the questions go above it, in the panel this returns.
  function veil(doc) {
    doc.classList.add("veiled");
    const sec = document.createElement("section");
    sec.className = "pretest";
    sec.id = "pretest";
    sec.setAttribute("aria-labelledby", "pretestTitle");
    sec.innerHTML = `<h1 id="pretestTitle" tabindex="-1">${icon("pretest")} ${esc(t("pretest.title"))}</h1>
      <p class="recall-page muted">${esc(state.page.title)}</p>
      <p>${esc(t("pretest.help"))}</p>
      <form id="pretestForm" class="pretest-form" novalidate>
        <div id="pretestBody"><p class="muted" role="status">${esc(t("pretest.loading"))}</p></div>
        <div class="recall-actions">
          <button type="submit" class="btn-main" id="pretestStart">${esc(t("pretest.start"))}</button>
          <button type="button" class="btn-quiet" data-book="skip">${esc(t("pretest.skip"))}</button>
        </div>
      </form>`;
    return sec;
  }

  async function startPretest() {
    const r = state.recall;
    $("#pretestForm").addEventListener("submit", (e) => { e.preventDefault(); unveil(true); });
    $("#pretestTitle").focus({ preventScroll: true });
    try {
      const points = await keyPoints(r);
      if (state.recall !== r || !$("#pretest")) return;
      const asks = points.filter((p) => p.pretest);
      if (!asks.length) { unveil(false); return; }
      $("#pretestBody").innerHTML = `<ol class="pretest-qs">${asks.map((p) => `<li>
          <label for="pt${p.n}"><span class="rp-q" lang="${r.lang}">${esc(p.question_tl)}</span>
            <span class="rp-en" lang="${state.own}">${esc(p.question_en)}</span></label>
          <input id="pt${p.n}" class="field" data-n="${p.n}" autocomplete="off" spellcheck="false" placeholder="${esc(t("pretest.guess"))}"></li>`).join("")}</ol>`;
      $(`#pt${asks[0].n}`).focus();
    } catch (err) {
      if (state.recall !== r || !$("#pretest")) return;
      $("#pretestBody").innerHTML = `<p class="pretest-error" role="status">${esc(t("pretest.failed", { reason: errText(err) }))}</p>`;
      $("#pretestStart").focus();
    }
  }

  // `answered`: Start reading (the answers go along with Close the book); else Skip.
  function unveil(answered) {
    const r = state.recall;
    const doc = $("main .doc");
    if (!r || !doc) return;
    const inputs = [...document.querySelectorAll("#pretestBody input[data-n]")];
    if (inputs.length) {
      markPretested(r.url);
      if (answered) r.pretest = new Map(inputs.map((i) => [i.dataset.n, i.value.trim()]));
    }
    $("#pretest")?.remove();
    doc.classList.remove("veiled");
    window.scrollTo(0, 0);
    main.focus({ preventScroll: true });
  }

  function bookClick(e) {
    const b = e.target.closest("[data-book]");
    if (!b) return false;
    const what = b.dataset.book;
    if (what === "close") closeBook();
    else if (what === "open") openBook();
    else if (what === "show") openBook(Number(b.dataset.block));
    else if (what === "again") { state.recall.feedback = null; drawRecallForm(); }
    else if (what === "keep") keepPoints(b);
    else if (what === "skip") unveil(false);
    return true;
  }

  // ---------------------------------------------------------------- study mode: review (#/review)
  // One card at a time. Type the word (or think, then "Show answer"), see what was right,
  // then rate 1–4; the rating that fits the answer is already chosen. A card rated Again
  // comes back once near the end. The time cap is checked between cards, never during one;
  // spare time goes to a few struggling cards that aren't due yet.
  const SECONDS_PER_CARD = 10; // as core/study.ts estimates
  let rv = null;
  let compositionEnded = 0;

  function updateReviewBadge() {
    const btn = $("#reviewBtn");
    const was = btn.hidden;
    btn.hidden = !studyOn();
    const due = studyOn() ? state.study.due || 0 : 0;
    $("#reviewCount").hidden = !due;
    $("#reviewCount").textContent = due ? String(due) : "";
    btn.setAttribute("aria-label", due ? `${t("study.review")}, ${t("study.dueCount", { count: due })}` : t("study.review"));
    if (was !== btn.hidden) fitBand();
  }
  async function refreshStudyCounts() {
    try {
      const s = await api("/api/state");
      if (s.study) state.study = s.study;
    } catch { /* keep the old counts */ }
    updateReviewBadge();
  }

  function studyHomeHtml() {
    if (!studyOn()) return "";
    const due = state.study.due || 0;
    const minutes = Math.max(1, Math.ceil((due * SECONDS_PER_CARD) / 60));
    return `<div class="study-home tile">
        <span class="sh-text">${icon("review")} ${esc(due ? t("study.homeDue", { count: due, minutes }) : t("study.homeNone"))}</span>
        <span class="sh-links">${due ? `<a class="btn-quiet" href="#/review">${esc(t("study.review"))}</a>` : ""}
          <a class="btn-quiet" href="#/progress">${icon("progress")} ${esc(t("progress.title"))}</a></span>
      </div>`;
  }

  const unitFormat = (unit, n) => new Intl.NumberFormat(I18n.lang(), { style: "unit", unit, unitDisplay: "short", maximumFractionDigits: 0 }).format(n);
  function intervalText(seconds) {
    const s = Math.max(60, seconds);
    if (s < 3600) return unitFormat("minute", Math.round(s / 60));
    if (s < 86400) return unitFormat("hour", Math.round(s / 3600));
    if (s < 30 * 86400) return unitFormat("day", Math.round(s / 86400));
    if (s < 365 * 86400) return unitFormat("month", Math.round(s / (30 * 86400)));
    return unitFormat("year", Math.round((s / (365 * 86400)) * 10) / 10);
  }

  function leaveReview() {
    if ("speechSynthesis" in window) speechSynthesis.cancel();
    rv = null;
    location.hash = "#/";
  }

  async function renderReview() {
    const token = ++state.loadToken;
    rv = null;
    document.title = `${t("review.title")} · DunneLearn`;
    $("#url").value = "";
    if (!studyOn()) {
      main.innerHTML = `<section class="start review-page"><h1 id="rvTitle" tabindex="-1">${esc(t("review.title"))}</h1>
        <p>${esc(t(state.study ? "review.off" : "review.notHere"))}</p>
        ${state.study ? `<button type="button" class="btn-quiet" id="rvSettings">${icon("settings")} ${esc(t("study.openSettings"))}</button>` : ""}
        <p><a class="btn-quiet" href="#/">${esc(t("read.backHome"))}</a></p></section>`;
      const b = $("#rvSettings");
      if (b) b.addEventListener("click", () => { openDrawer("settings", b); $("#sec-study").scrollIntoView(); $("#sec-study").focus(); });
      $("#rvTitle").focus({ preventScroll: true });
      return;
    }
    main.innerHTML = `<section class="start review-page"><p class="pending">${esc(t("review.loading"))}<span class="dots"></span></p></section>`;
    let data;
    try {
      data = await api(`/api/study/session?lang=${state.lang}`);
    } catch (err) {
      if (token !== state.loadToken) return;
      main.innerHTML = `<div class="error-page"><h2>${esc(t("read.failed"))}</h2><p>${esc(errText(err))}</p>
        <a class="btn-quiet" href="#/">${esc(t("read.backHome"))}</a></div>`;
      return;
    }
    if (token !== state.loadToken) return;
    rv = {
      token, queue: data.cards.slice(), extra: data.extra.slice(), later: data.left_for_later,
      deadline: Date.now() + data.minutes * 60000, done: [], requeued: new Set(), seen: new Set(),
      timeUp: false, stage: "ask", current: null, check: null, typed: "", shownAt: 0, leechOffered: new Set(),
    };
    if (!rv.queue.length) { reviewEnd(); return; }
    nextCard();
  }

  function nextCard() {
    if (!rv) return;
    rv.timeUp = Date.now() >= rv.deadline;
    let c = rv.timeUp ? null : rv.queue.shift() || null;
    if (!c && !rv.timeUp) {
      // Spare time: a struggling card that isn't due yet (not one already seen today).
      while (rv.extra.length && !c) {
        const x = rv.extra.shift();
        if (!rv.seen.has(x.id)) c = { ...x, extraPractice: true };
      }
    }
    if (!c) { reviewEnd(); return; }
    rv.current = c;
    rv.seen.add(c.id);
    rv.stage = "ask";
    rv.check = null;
    rv.typed = "";
    rv.shownAt = Date.now();
    drawCard();
  }

  const isTyped = (c) => (c.kind === "cloze" || c.kind === "say") && c.payload.token;

  function promptHtml(c) {
    const p = c.payload;
    const lang = esc(c.lang);
    if (c.kind === "cloze" && c.cloze) {
      return `<p class="rv-prompt" id="rvPrompt" lang="${lang}">${esc(c.cloze.before)}<span class="rv-gap" aria-label="${esc(t("review.blank"))}">${" ".repeat(3)}</span>${esc(c.cloze.after)}</p>
        <p class="rv-en" lang="${state.own}">${esc(p.sentence.en)}</p>`;
    }
    if (isTyped(c)) {
      const tok = p.token;
      const article = tok.pos === "noun" && ["de", "fr", "es"].includes(lang);
      return `<p class="rv-prompt rv-gloss" id="rvPrompt" lang="${state.own}">${esc(tok.gloss)}</p>
        <p class="rv-en">${esc(posLabel(tok.pos))}${article ? ` · ${esc(t("review.articleHint"))}` : ""}</p>`;
    }
    if (c.kind === "why" && p.note) {
      const tl = p.sentence.tl;
      const i = p.note.anchor ? tl.indexOf(p.note.anchor) : -1;
      const marked = i < 0 ? esc(tl) : `${esc(tl.slice(0, i))}<mark>${esc(p.note.anchor)}</mark>${esc(tl.slice(i + p.note.anchor.length))}`;
      return `<p class="rv-prompt" id="rvPrompt"><span class="rv-q">${esc(t("review.whyQ", { word: p.note.anchor || p.note.title }))}</span></p>
        <p class="rv-sentence-q" lang="${lang}">${marked}</p><p class="rv-en" lang="${state.own}">${esc(p.sentence.en)}</p>`;
    }
    if (p.point) {
      return `<p class="rv-prompt" id="rvPrompt" lang="${lang}">${esc(p.point.question_tl)}</p>
        <p class="rv-en" lang="${state.own}">${esc(p.point.question_en)}</p>`;
    }
    return `<p class="rv-prompt" id="rvPrompt" lang="${lang}">${esc(c.lemma)}</p>`;
  }

  function drawCard() {
    const c = rv.current;
    const kindLine = c.kind === "say" ? t("review.kind.say", { language: langName(c.lang) }) : t(`review.kind.${c.kind}`);
    const left = Math.max(0, Math.ceil((rv.deadline - Date.now()) / 60000));
    const total = rv.done.length + rv.queue.length + 1;
    main.innerHTML = `
      <section class="review" aria-labelledby="rvKind">
        <div class="rv-top">
          <span class="rv-progress">${esc(t("review.progress", { n: rv.done.length + 1, total }))} · ${esc(t("review.left", { time: unitFormat("minute", left) }))}</span>
          <button type="button" class="btn-quiet" id="rvLeave">${esc(t("review.leave"))} <kbd>Esc</kbd></button>
        </div>
        <div class="rv-card">
          <div class="rv-kind" id="rvKind">${esc(caps(kindLine))}${c.extraPractice ? ` · <span class="rv-extra">${esc(t("review.extra"))}</span>` : ""}${c.important ? ` · ${icon("star")}<span class="sr-only">${esc(t("manage.important"))}</span>` : ""}</div>
          ${promptHtml(c)}
          ${isTyped(c) ? `<form id="rvForm" class="rv-form" autocomplete="off">
              <input id="rvAnswer" class="field" lang="${esc(c.lang)}" autocapitalize="off" autocorrect="off" spellcheck="false" aria-labelledby="rvKind rvPrompt">
              <button type="submit" class="btn-main">${esc(t("review.check"))}</button>
            </form>` : `<button type="button" class="btn-main" id="rvShow">${esc(t("review.show"))}</button>`}
          <div id="rvFeedback" class="rv-feedback" hidden></div>
        </div>
      </section>`;
    $("#rvLeave").addEventListener("click", leaveReview);
    const form = $("#rvForm");
    if (form) {
      const input = $("#rvAnswer");
      input.addEventListener("compositionend", () => { compositionEnded = Date.now(); });
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        if (Date.now() - compositionEnded < 80) return; // the Enter that ended an IME composition
        if (rv && rv.stage === "ask") reveal(input.value);
      });
      input.focus();
    } else {
      $("#rvShow").addEventListener("click", () => reveal(""));
      $("#rvShow").focus();
    }
    window.scrollTo(0, 0);
  }

  async function reveal(typed) {
    const c = rv.current;
    rv.stage = "checking";
    let res;
    try {
      res = await api("/api/study/check", { method: "POST", body: { id: c.id, typed } });
    } catch (err) {
      rv.stage = "ask";
      showBanner(esc(errText(err)));
      return;
    }
    if (!rv || rv.current !== c) return;
    rv.check = res;
    rv.typed = typed;
    rv.stage = "shown";
    rv.picked = res.suggested;
    const input = $("#rvAnswer");
    if (input) input.readOnly = true;
    const form = $("#rvForm button[type=submit]");
    if (form) form.hidden = true;
    if ($("#rvShow")) $("#rvShow").hidden = true;
    drawFeedback();
    const verdictText = res.verdict === "self" ? "" : t(`review.${res.verdict}`);
    announce([verdictText, res.reason ? t(`review.reason.${res.reason}`) : "", res.verdict === "self" ? "" : `${t("review.answer")}: ${res.expected}`].filter(Boolean).join(". "));
  }

  function feedbackDetail(c) {
    const p = c.payload;
    const rows = [];
    const tok = p.token;
    if (tok) {
      const lemma = langInfo(c.lang).ruby ? rubyHtml(tok.lemma, tok.reading && tok.t === tok.lemma ? tok.reading : "") : lemmaHtml(tok.lemma, tok.gender);
      rows.push(`<div class="rv-word"><span class="lemma" lang="${esc(c.lang)}">${lemma}</span> <span class="pos">${esc(posLabel(tok.pos))}</span> · <span lang="${state.own}">${esc(tok.gloss)}</span></div>`);
      const facts = [tok.reading && langInfo(c.lang).ruby ? tok.reading : "", tok.form, tok.case].filter(Boolean);
      if (facts.length) rows.push(`<div class="rv-facts">${facts.map(esc).join(" · ")}</div>`);
    }
    if (p.note) rows.push(`<div class="rv-note" style="--kc: var(--k-${esc(p.note.kind)})"><b>${prettyNote(p.note.title)}</b><div>${prettyNote(p.note.body)}</div></div>`);
    if (p.point) rows.push(`<div class="rv-note"><b lang="${esc(c.lang)}">${esc(p.point.answer_tl)}</b><div lang="${state.own}">${esc(p.point.answer_en)}</div>${p.point.quote ? `<blockquote lang="${esc(c.lang)}">${esc(p.point.quote)}</blockquote>` : ""}</div>`);
    rows.push(`<p class="rv-sentence"><button type="button" class="say" id="rvSay" title="${esc(t("read.say"))}" aria-label="${esc(t("read.sayLabel"))}">${SPEAKER}</button><span lang="${esc(c.lang)}">${esc(p.sentence.tl)}</span></p>
      <p class="rv-en" lang="${state.own}">${esc(p.sentence.en)}</p>`);
    if (c.page_url) {
      const href = `#/read?u=${encodeURIComponent(c.page_url)}`;
      rows.push(`<p class="rv-source"><a href="${href}">${icon("external")} ${esc(t("review.openPage"))}</a>${c.page_title ? ` <span class="muted">${esc(c.page_title)}</span>` : ""}</p>`);
    }
    return rows.join("");
  }

  function drawFeedback() {
    const c = rv.current;
    const res = rv.check;
    const verdict = res.verdict === "self" ? "" : `
      <div class="rv-verdict v-${res.verdict}">${icon(res.verdict === "right" ? "check" : res.verdict === "almost" ? "info" : "warning")}
        <b>${esc(t(`review.${res.verdict}`))}</b>${res.reason ? ` <span>${esc(t(`review.reason.${res.reason}`))}</span>` : ""}</div>
      ${res.verdict !== "right" || rv.typed.trim() !== res.expected ? `<dl class="rv-compare">
        <dt>${esc(t("review.typed"))}</dt><dd lang="${esc(c.lang)}">${rv.typed.trim() ? esc(rv.typed.trim()) : "—"}</dd>
        <dt>${esc(t("review.answer"))}</dt><dd lang="${esc(c.lang)}"><b>${esc(res.expected)}</b></dd></dl>` : ""}`;
    const rates = [1, 2, 3, 4].map((g) => `
      <button type="button" class="rv-rate${g === rv.picked ? " picked" : ""}" data-rate="${g}" aria-describedby="rvRateHelp">
        <kbd>${g}</kbd> <b>${esc(t(`review.rate.${g}`))}</b> <small>${esc(intervalText(res.intervals[g]))}</small></button>`).join("");
    const fb = $("#rvFeedback");
    fb.innerHTML = `${verdict}${feedbackDetail(c)}
      ${leechHtml(c)}
      <div class="rv-rates" role="group" aria-labelledby="rvRateHelp"><span id="rvRateHelp" class="sr-only">${esc(t("review.rateGroup"))}</span>${rates}</div>
      ${manageHtml(c)}`;
    fb.hidden = false;
    fb.querySelectorAll("[data-rate]").forEach((b) => b.addEventListener("click", () => rate(Number(b.dataset.rate))));
    $("#rvSay").addEventListener("click", (e) => speakText(c.payload.sentence.tl, c.lang, e.currentTarget.parentElement));
    bindManage(fb, c);
    const picked = fb.querySelector(".rv-rate.picked");
    if (picked) picked.focus();
  }

  // Leeches: after many lapses, quietly offer a way out once instead of drilling harder.
  function leechHtml(c) {
    if (!c.leech || rv.leechOffered.has(c.id) || c.status !== "active") return "";
    rv.leechOffered.add(c.id);
    return `<p class="rv-leech" role="note">${icon("info")} ${esc(t("review.leech"))}</p>`;
  }

  async function rate(grade) {
    if (!rv || rv.stage !== "shown" || ![1, 2, 3, 4].includes(grade)) return false;
    const c = rv.current;
    rv.stage = "rating";
    let res;
    try {
      res = await api("/api/study/answer", { method: "POST", body: {
        id: c.id, rating: grade, verdict: rv.check.verdict, duration_ms: Date.now() - rv.shownAt } });
    } catch (err) {
      rv.stage = "shown";
      showBanner(esc(errText(err)));
      return true;
    }
    if (!rv || rv.current !== c) return true;
    rv.done.push({ id: c.id, grade, verdict: rv.check.verdict, extra: Boolean(c.extraPractice) });
    // Again: once more near the end of this session, never straight away.
    if (grade === 1 && !rv.requeued.has(c.id) && rv.queue.length) {
      rv.requeued.add(c.id);
      rv.queue.splice(Math.max(1, rv.queue.length - 1), 0, { ...c, leech: c.leech || res.leech });
      announce(t("review.againLater"));
    } else if (res.leech) {
      c.leech = true;
    }
    nextCard();
    return true;
  }

  function reviewEnd() {
    const done = rv ? rv.done : [];
    const firsts = new Map();
    for (const d of done) if (d.grade > 0 && !firsts.has(d.id)) firsts.set(d.id, d);
    const graded = [...firsts.values()].filter((d) => d.verdict !== "self");
    const right = graded.filter((d) => d.grade > 1).length;
    const percent = new Intl.NumberFormat(I18n.lang(), { style: "percent" });
    const left = rv ? rv.queue.length : 0;
    const lines = [];
    if (firsts.size) {
      lines.push(t("review.summaryCount", { count: firsts.size }));
      if (graded.length) lines.push(t("review.summaryRight", { value: percent.format(right / graded.length) }));
      if (rv && rv.timeUp && left) lines.push(t("review.timeUp", { count: left }));
      else if (rv && rv.later) lines.push(t("review.later", { count: rv.later }));
    }
    main.innerHTML = `
      <section class="start review-page">
        <h1 id="rvTitle" tabindex="-1">${esc(t(firsts.size ? "review.done" : "review.title"))}</h1>
        ${firsts.size ? `<ul class="rv-summary">${lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>` : `<p>${esc(t("review.empty"))}</p>`}
        <p class="rv-end-actions"><a class="btn-main" href="#/">${esc(t("read.backHome"))}</a>
          <a class="btn-quiet" href="#/progress">${icon("progress")} ${esc(t("progress.title"))}</a></p>
      </section>`;
    $("#rvTitle").focus({ preventScroll: true });
    if (rv) rv.stage = "end";
    refreshStudyCounts();
  }

  // ★ Important / I know this / Don't learn (and, in the Deck tab, Learn again).
  function manageHtml(c) {
    const active = c.status === "active";
    return `<div class="rv-manage" data-card="${c.id}">
      <button type="button" class="btn-quiet manage-imp" aria-pressed="${c.important}" title="${esc(t("manage.importantTitle"))}">${icon("star")} ${esc(t("manage.important"))}</button>
      ${active ? `<button type="button" class="btn-quiet" data-status="known">${icon("check")} ${esc(t("manage.known"))}</button>
        <button type="button" class="btn-quiet" data-status="ignored">${esc(t("manage.ignore"))}</button>`
        : `<button type="button" class="btn-quiet" data-status="active">${esc(t("manage.restore"))}</button>`}
    </div>`;
  }
  async function updateCard(c, change) {
    const res = await api("/api/cards/update", { method: "POST", body: { id: c.id, ...change } });
    Object.assign(c, res.card);
    state.deck.set(deckKey(res.card.kind, res.card.lemma), res.card.status);
    return res.card;
  }
  // `after` redraws whatever shows the card; in a review, leaving the deck skips to the next.
  function bindManage(scope, c, after) {
    const box = scope.querySelector(`.rv-manage[data-card="${c.id}"]`);
    if (!box) return;
    box.addEventListener("click", async (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      try {
        if (b.classList.contains("manage-imp")) {
          await updateCard(c, { important: !c.important });
          b.setAttribute("aria-pressed", String(c.important));
          announce(t(c.important ? "manage.importantOn" : "manage.importantOff"));
          return;
        }
        await updateCard(c, { status: b.dataset.status });
      } catch (err) {
        showBanner(esc(errText(err)));
        return;
      }
      const said = { known: "manage.knownDone", ignored: "manage.ignoredDone", active: "manage.restored" }[b.dataset.status];
      showBanner(esc(t(said, { word: c.lemma })));
      if (after) { after(); return; }
      if (rv && rv.current === c && c.status !== "active") {
        // Out of the deck: no rating needed, on to the next card.
        rv.queue = rv.queue.filter((x) => x.id !== c.id);
        rv.done.push({ id: c.id, grade: 0, verdict: "self", extra: true });
        nextCard();
      }
    });
  }

  // ---------------------------------------------------------------- study mode: the Deck tab
  // The Vocabulary drawer's second tab, while study mode is on: every card in this
  // language, to browse, mark important, retire (known), drop (not learning) or bring back.
  // There is no delete: known and "not learning" are the reversible ways out.
  let wsTab = "words";
  let deckCards = [];
  function applyWsTabs() {
    const on = studyOn();
    if (!on) wsTab = "words";
    $("#wsTabs").hidden = !on;
    $("#wsTabWords").setAttribute("aria-pressed", String(wsTab === "words"));
    $("#wsTabDeck").setAttribute("aria-pressed", String(wsTab === "deck"));
    $("#wsWords").hidden = wsTab !== "words";
    $("#wsDeck").hidden = wsTab !== "deck";
    const hint = $("#wsHint");
    hint.dataset.i18n = byInput(on ? "ws.hintStudy" : "ws.hint");
    hint.textContent = t(hint.dataset.i18n);
  }
  async function loadDeckTab() {
    try {
      deckCards = (await api(`/api/cards?lang=${state.lang}`)).cards;
    } catch (err) {
      deckCards = [];
      showBanner(esc(errText(err)));
    }
    renderDeckTab();
  }
  // What a card asks about, as a line of the list.
  function deckWordHtml(c) {
    const p = c.payload;
    if (p.token) {
      const lemma = langInfo(c.lang).ruby ? rubyHtml(p.token.lemma, "") : lemmaHtml(p.token.lemma, p.token.gender);
      return `<span class="w" lang="${esc(c.lang)}">${lemma}</span> <span class="g" lang="${state.own}">${esc(p.token.gloss)}</span>`;
    }
    if (p.note) return `<span class="w" lang="${esc(c.lang)}">${esc(p.note.anchor || p.note.title)}</span> <span class="g">${prettyNote(p.note.title)}</span>`;
    if (p.point) return `<span class="w w-point" lang="${esc(c.lang)}">${esc(p.point.question_tl)}</span>`;
    return `<span class="w" lang="${esc(c.lang)}">${esc(c.lemma)}</span>`;
  }
  function deckStatusText(c) {
    if (c.status === "known") return t("deck.known");
    if (c.status === "ignored") return t("deck.ignored");
    if (c.state === 0) return t("deck.new");
    const wait = c.due - Date.now() / 1000;
    return wait <= 0 ? t("deck.dueNow") : t("deck.dueIn", { time: intervalText(wait) });
  }
  const RANK = { active: 0, known: 1, ignored: 2 };
  function renderDeckTab() {
    if ($("#wsDeck").hidden) return;
    const q = $("#deckSearch").value.trim().toLowerCase();
    const show = $("#deckFilter").value;
    const now = Date.now() / 1000;
    const keep = {
      all: () => true,
      due: (c) => c.status === "active" && c.due <= now,
      important: (c) => c.important,
      leech: (c) => c.leech && c.status === "active",
      known: (c) => c.status === "known",
      ignored: (c) => c.status === "ignored",
    }[show] || (() => true);
    const text = (c) => [c.lemma, c.payload.token && c.payload.token.gloss, c.payload.note && c.payload.note.title]
      .filter(Boolean).join(" ").toLowerCase();
    const cards = deckCards.filter((c) => keep(c) && (!q || text(c).includes(q)))
      .sort((a, b) => RANK[a.status] - RANK[b.status] || a.due - b.due);
    $("#deckCount").textContent = t("deck.count", { count: deckCards.length });
    $("#deckList").innerHTML = cards.map((c) => {
      const kind = c.kind === "say" ? t("review.kind.say", { language: langName(c.lang) }) : t(`review.kind.${c.kind}`);
      return `<li class="deck-card${c.status !== "active" ? " retired" : ""}" data-id="${c.id}">
        <div class="deck-head">${deckWordHtml(c)}</div>
        <div class="deck-meta"><span>${esc(kind)}</span> · <span>${esc(deckStatusText(c))}</span>${
          c.leech && c.status === "active" ? ` · <span class="deck-leech">${esc(t("deck.leech"))}</span>` : ""}${
          c.page_url ? ` · <a href="#/read?u=${encodeURIComponent(c.page_url)}" class="deck-page">${esc(c.page_title || t("review.openPage"))}</a>` : ""}</div>
        ${manageHtml(c)}</li>`;
    }).join("") || `<li class="muted">${esc(t(deckCards.length ? "deck.none" : "deck.empty"))}</li>`;
    for (const c of cards) {
      bindManage($("#deckList"), c, () => {
        // Keep focus in the list: on the same card's first button after it is redrawn.
        renderDeckTab();
        // When the card has left this filter, focus goes back to the filter.
        ($(`#deckList li[data-id="${c.id}"] .rv-manage button`) || $("#deckFilter")).focus();
        refreshStudyCounts();
      });
    }
  }
  $("#deckList").addEventListener("click", (e) => { if (e.target.closest("a.deck-page")) closeDrawers(); });

  // ---------------------------------------------------------------- study mode: the learning dashboard (#/progress)
  // One GET /api/study/progress, drawn as plain SVG (no chart library). Every chart has a
  // title, words beside it and a table for screen readers; colour is never the only cue.
  // Retention and calibration need history: until the core says they are reliable, they
  // show what is known so far, under an "early days" label.
  const fmtNum = (n) => new Intl.NumberFormat(I18n.lang()).format(n);
  const fmtPct = (x) => new Intl.NumberFormat(I18n.lang(), { style: "percent", maximumFractionDigits: 0 }).format(x);
  const dayDate = (key) => new Date(`${key}T12:00:00`);
  const fmtDay = (key, opts = { month: "short", day: "numeric" }) => new Intl.DateTimeFormat(I18n.lang(), opts).format(dayDate(key));
  const dayKeyOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  let chartId = 0;

  function srTable(caption, head, rows) {
    return `<table class="sr-only"><caption>${esc(caption)}</caption><thead><tr>${head.map((h) => `<th scope="col">${esc(h)}</th>`).join("")}</tr></thead>
      <tbody>${rows.map((r) => `<tr>${r.map((c, i) => (i ? `<td>${esc(c)}</td>` : `<th scope="row">${esc(c)}</th>`)).join("")}</tr>`).join("")}</tbody></table>`;
  }
  function figure(title, svg, table, note = "") {
    return `<figure class="pg-chart">${svg}${table}${note ? `<figcaption class="muted">${note}</figcaption>` : ""}</figure>`;
  }
  function svgOpen(w, h, title) {
    const id = `chart${++chartId}`;
    return `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-labelledby="${id}" preserveAspectRatio="xMidYMid meet"><title id="${id}">${esc(title)}</title>`;
  }

  // Gridlines at 0, the middle and the top; counts stay whole numbers (no "1, 1, 0").
  const ticks = (top, pct) => (pct ? [0, top / 2, top] : [...new Set([0, Math.round(top / 2), Math.round(top)])]);

  // Bars with a label under some of them; `target` draws a dashed reference line (0–max).
  function barChart({ title, values, labels, max, series = "c1", height = 140, target, pct = false, tickEvery = 1 }) {
    const W = 560, H = height, L = 34, B = 22, T = 8;
    const top = Math.max(max ?? Math.max(1, ...values), target ?? 0);
    const bw = (W - L) / Math.max(1, values.length);
    const y = (v) => T + (H - B - T) * (1 - v / top);
    let out = svgOpen(W, H, title);
    for (const v of ticks(top, pct)) {
      out += `<line class="grid" x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/>
        <text class="axis" x="${L - 4}" y="${y(v) + 4}" text-anchor="end">${esc(pct ? fmtPct(v) : fmtNum(v))}</text>`;
    }
    values.forEach((v, i) => {
      if (v > 0) out += `<rect class="${series}" x="${L + i * bw + 1}" y="${y(v)}" width="${Math.max(1, bw - 2)}" height="${H - B - y(v)}" rx="1.5"/>`;
      if (labels[i] && i % tickEvery === 0) out += `<text class="axis" x="${L + i * bw + bw / 2}" y="${H - 6}" text-anchor="middle">${esc(labels[i])}</text>`;
    });
    if (target !== undefined) out += `<line class="target" x1="${L}" x2="${W}" y1="${y(target)}" y2="${y(target)}"/>`;
    return out + "</svg>";
  }

  // Lines over time: `series` = [{ name, cls, points: [[x 0–1, value]] }].
  function lineChart({ title, series, max, xLabels, height = 160 }) {
    const W = 560, H = height, L = 40, B = 22, T = 8;
    const top = Math.max(1, max ?? Math.max(1, ...series.flatMap((s) => s.points.map((p) => p[1]))));
    const x = (f) => L + (W - L - 6) * f;
    const y = (v) => T + (H - B - T) * (1 - v / top);
    let out = svgOpen(W, H, title);
    for (const v of ticks(top, false)) {
      out += `<line class="grid" x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/>
        <text class="axis" x="${L - 4}" y="${y(v) + 4}" text-anchor="end">${esc(fmtNum(v))}</text>`;
    }
    for (const [f, label] of xLabels) out += `<text class="axis" x="${x(f)}" y="${H - 6}" text-anchor="${f < 0.05 ? "start" : f > 0.95 ? "end" : "middle"}">${esc(label)}</text>`;
    for (const s of series) {
      if (!s.points.length) continue;
      const d = s.points.map((p, i) => `${i ? "L" : "M"}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join(" ");
      out += `<path class="line ${s.cls}" d="${d}"/>`;
      const last = s.points[s.points.length - 1];
      out += `<circle class="dot ${s.cls}" cx="${x(last[0])}" cy="${y(last[1])}" r="3.5"/>`;
    }
    return out + "</svg>";
  }

  function legend(items) {
    return `<ul class="pg-legend">${items.map(([cls, label, value]) =>
      `<li><span class="swatch ${cls}" aria-hidden="true"></span>${esc(label)}${value !== undefined ? ` <b>${esc(value)}</b>` : ""}</li>`).join("")}</ul>`;
  }

  // The last 26 weeks, a column per week (Monday on top), shaded by the number of reviews.
  function heatmap(days) {
    const by = new Map(days.map((d) => [d.day, d]));
    const today = new Date();
    const start = new Date(today);
    start.setDate(start.getDate() - ((today.getDay() + 6) % 7) - 25 * 7); // a Monday, 25 weeks back
    const C = 14, G = 3, L = 0, T = 14;
    let out = svgOpen(26 * (C + G) + L, 7 * (C + G) + T, t("progress.activity"));
    let active = 0;
    let lastMonth = -1;
    for (let w = 0; w < 26; w++) {
      for (let d = 0; d < 7; d++) {
        const day = new Date(start);
        day.setDate(start.getDate() + w * 7 + d);
        if (day > today) continue;
        const key = dayKeyOf(day);
        const n = by.get(key)?.reviews ?? 0;
        if (n) active++;
        const level = n === 0 ? 0 : n < 10 ? 1 : n < 25 ? 2 : n < 50 ? 3 : 4;
        out += `<rect class="heat h${level}" x="${L + w * (C + G)}" y="${T + d * (C + G)}" width="${C}" height="${C}" rx="2.5"/>`;
        if (d === 0 && day.getMonth() !== lastMonth) {
          lastMonth = day.getMonth();
          if (w < 24) out += `<text class="axis" x="${L + w * (C + G)}" y="10">${esc(new Intl.DateTimeFormat(I18n.lang(), { month: "short" }).format(day))}</text>`;
        }
      }
    }
    out += "</svg>";
    const rows = days.filter((d) => dayDate(d.day) >= start).map((d) => [fmtDay(d.day), fmtNum(d.reviews), fmtNum(Math.round(d.seconds / 60))]);
    return { svg: out, active, table: srTable(t("progress.activity"), [t("progress.day"), t("progress.reviews"), t("progress.minutes")], rows) };
  }

  const early = (text) => `<p class="pg-early">${icon("info")} <span>${esc(text)}</span></p>`;
  const panel = (id, title, body, wide = false) =>
    `<section class="pg-panel${wide ? " wide" : ""}" aria-labelledby="${id}"><h2 id="${id}">${esc(title)}</h2>${body}</section>`;
  const stat = (label, value, sub = "") =>
    `<div class="pg-stat"><span class="pg-stat-label">${esc(label)}</span><b>${esc(value)}</b>${sub ? `<span class="muted">${esc(sub)}</span>` : ""}</div>`;

  async function renderProgress() {
    const token = ++state.loadToken;
    document.title = `${t("progress.title")} · DunneLearn`;
    $("#url").value = "";
    if (!state.study) {
      main.innerHTML = `<section class="start review-page"><h1 tabindex="-1" id="pgTitle">${esc(t("progress.title"))}</h1><p>${esc(t("review.notHere"))}</p></section>`;
      $("#pgTitle").focus({ preventScroll: true });
      return;
    }
    main.innerHTML = `<section class="start review-page"><p class="pending">${esc(t("progress.loading"))}<span class="dots"></span></p></section>`;
    let p;
    try {
      p = await api(`/api/study/progress?lang=${state.lang}`);
    } catch (err) {
      if (token !== state.loadToken) return;
      main.innerHTML = `<div class="error-page"><h2>${esc(t("read.failed"))}</h2><p>${esc(errText(err))}</p>
        <a class="btn-quiet" href="#/">${esc(t("read.backHome"))}</a></div>`;
      return;
    }
    if (token !== state.loadToken) return;
    chartId = 0;
    const c = p.counts;
    const total = c.new + c.learning + c.young + c.mature + c.known;
    const minutes = (s) => unitFormat("minute", Math.round(s / 60));
    const earlyText = t("progress.early");

    // Top line.
    const stats = `<div class="pg-stats">
      ${stat(t("progress.today"), t("progress.reviewsN", { count: p.today.reviews }), minutes(p.today.seconds))}
      ${stat(t("progress.streak"), t("progress.daysN", { count: p.streak.current }), t("progress.longest", { days: t("progress.daysN", { count: p.streak.longest }) }))}
      ${stat(t("progress.learned"), fmtNum(c.mature + c.known), t("progress.ofCards", { count: total }))}
      ${stat(t("progress.accuracy"), p.totals.accuracy === null ? "—" : fmtPct(p.totals.accuracy), t("progress.reviewsN", { count: p.totals.reviews }))}
    </div>`;

    // Activity.
    const heat = heatmap(p.days);
    const activity = panel("pgAct", t("progress.activity"), `${figure(t("progress.activity"), heat.svg, heat.table)}
      <div class="pg-heat-key" aria-hidden="true">${esc(t("progress.less"))} ${[0, 1, 2, 3, 4].map((l) => `<span class="heat-swatch h${l}"></span>`).join("")} ${esc(t("progress.more"))}</div>
      <p class="muted">${esc(t("progress.activeDays", { count: p.totals.days_active }))}</p>`, true);

    // Card states now.
    const states = [["c2", t("progress.state.new"), c.new], ["c4", t("progress.state.learning"), c.learning],
      ["c1", t("progress.state.young"), c.young], ["c3", t("progress.state.mature"), c.mature], ["c5", t("progress.state.known"), c.known]];
    let x = 0;
    const bar = total ? `${svgOpen(560, 28, t("progress.states"))}${states.map(([cls, , n]) => {
      const w = (560 * n) / total;
      const r = n ? `<rect class="${cls}" x="${x}" y="0" width="${Math.max(0, w - (x + w < 559 ? 2 : 0))}" height="28" rx="3"/>` : "";
      x += w;
      return r;
    }).join("")}</svg>` : "";
    const statesPanel = panel("pgStates", t("progress.states"), total
      ? `${figure(t("progress.states"), bar, "")}${legend(states.map(([cls, label, n]) => [cls, label, fmtNum(n)]))}
        <p class="muted">${esc(t("progress.statesHelp"))}</p>`
      : `<p class="muted">${esc(t("deck.empty"))}</p>`);

    // Growth over time.
    const g = p.growth;
    let growthBody = `<p class="muted">${esc(t("deck.empty"))}</p>`;
    if (g.length) {
      const t0 = dayDate(g[0].day).getTime();
      const span = Math.max(1, Date.now() - t0);
      const pts = (k) => g.map((r) => [(dayDate(r.day).getTime() - t0) / span, r[k]]);
      const series = [{ name: t("progress.cards"), cls: "c1", points: pts("cards") }, { name: t("progress.learnedLine"), cls: "c3", points: pts("learned") }];
      const last = g[g.length - 1];
      growthBody = `${figure(t("progress.growth"), lineChart({ title: t("progress.growth"), series,
        xLabels: [[0, fmtDay(g[0].day)], [1, fmtDay(dayKeyOf(new Date()))]] }),
        srTable(t("progress.growth"), [t("progress.day"), t("progress.cards"), t("progress.learnedLine"), t("progress.seen")], g.map((r) => [fmtDay(r.day), fmtNum(r.cards), fmtNum(r.learned), fmtNum(r.seen)])))}
        ${legend([["c1", t("progress.cards"), fmtNum(last.cards)], ["c3", t("progress.learnedLine"), fmtNum(last.learned)]])}
        <p class="muted">${esc(t("progress.seenLine", { count: last.seen }))}</p>`;
    }
    const growthPanel = panel("pgGrowth", t("progress.growth"), growthBody);

    // Forecast.
    const fc = p.forecast;
    const forecastPanel = panel("pgForecast", t("progress.forecast"), `${figure(t("progress.forecast"),
      barChart({ title: t("progress.forecast"), values: fc.map((f) => f.due), labels: fc.map((f, i) => (i === 0 ? t("progress.todayShort") : fmtDay(f.day))), tickEvery: 7 }),
      srTable(t("progress.forecast"), [t("progress.day"), t("progress.due")], fc.map((f) => [fmtDay(f.day), fmtNum(f.due)])))}
      <p class="muted">${esc(t("progress.forecastHelp", { count: fc.slice(0, 7).reduce((a, f) => a + f.due, 0) }))}</p>`);

    // True retention.
    const r = p.retention;
    const weeks = p.retention.weeks;
    let retentionBody;
    if (p.reliable.retention) {
      const vals = weeks.map((w) => (w.mature.n ? w.mature.passed / w.mature.n : 0));
      retentionBody = `${figure(t("progress.retention"), barChart({ title: t("progress.retention"), values: vals, labels: weeks.map((w) => fmtDay(w.week)),
        max: 1, target: p.target_retention, pct: true, series: "c3", tickEvery: 3 }),
        srTable(t("progress.retention"), [t("progress.week"), t("progress.mature"), t("progress.young")], weeks.map((w) =>
          [fmtDay(w.week), w.mature.n ? fmtPct(w.mature.passed / w.mature.n) : "—", w.young.n ? fmtPct(w.young.passed / w.young.n) : "—"])))}
        <p class="muted">${esc(t("progress.retentionHelp", { target: fmtPct(p.target_retention) }))}</p>`;
    } else {
      retentionBody = `${early(earlyText)}<div class="pg-stats small">
        ${stat(t("progress.young"), r.young.n ? fmtPct(r.young.passed / r.young.n) : "—", t("progress.reviewsN", { count: r.young.n }))}
        ${stat(t("progress.mature"), r.mature.n ? fmtPct(r.mature.passed / r.mature.n) : "—", t("progress.reviewsN", { count: r.mature.n }))}
        ${stat(t("progress.target"), fmtPct(p.target_retention))}</div>`;
    }
    const retentionPanel = panel("pgRet", t("progress.retention"), retentionBody);

    // Calibration.
    let calBody;
    if (p.reliable.calibration && p.calibration.length) {
      const W = 400, Hh = 300, L = 34, B = 22, T = 8;
      const sx = (v) => L + (W - L - 8) * v;
      const sy = (v) => T + (Hh - B - T) * (1 - v);
      let svg = svgOpen(W, Hh, t("progress.calibration")).replace('class="chart"', 'class="chart cal"');
      for (const v of [0, 0.5, 1]) {
        svg += `<line class="grid" x1="${L}" x2="${W - 8}" y1="${sy(v)}" y2="${sy(v)}"/><text class="axis" x="${L - 4}" y="${sy(v) + 4}" text-anchor="end">${fmtPct(v)}</text>
          <text class="axis" x="${sx(v)}" y="${Hh - 6}" text-anchor="middle">${fmtPct(v)}</text>`;
      }
      svg += `<line class="target" x1="${sx(0)}" y1="${sy(0)}" x2="${sx(1)}" y2="${sy(1)}"/>`;
      const maxN = Math.max(...p.calibration.map((b) => b.n));
      for (const b of p.calibration) svg += `<circle class="dot c1" cx="${sx(b.predicted)}" cy="${sy(b.actual)}" r="${3 + 6 * Math.sqrt(b.n / maxN)}"/>`;
      svg += "</svg>";
      calBody = `${figure(t("progress.calibration"), svg, srTable(t("progress.calibration"), [t("progress.predicted"), t("progress.actual"), t("progress.reviews")],
        p.calibration.map((b) => [fmtPct(b.predicted), fmtPct(b.actual), fmtNum(b.n)])))}<p class="muted">${esc(t("progress.calibrationHelp"))}</p>`;
    } else {
      calBody = `${early(earlyText)}<p class="muted">${esc(t("progress.calibrationWait", { reviews: fmtNum(p.totals.reviews), days: fmtNum(p.totals.span_days) }))}</p>`;
    }
    const calPanel = panel("pgCal", t("progress.calibration"), calBody);

    // Hardest words.
    const hardPanel = panel("pgHard", t("progress.hardest"), p.hardest.length
      ? `<ul class="ws-list deck-list">${p.hardest.map((h) => `<li class="deck-card" data-id="${h.id}"><div class="deck-head">${deckWordHtml(h)}</div>
          <div class="deck-meta">${esc(t("progress.lapses", { count: h.lapses }))}${h.leech ? ` · <span class="deck-leech">${esc(t("deck.leech"))}</span>` : ""}</div>${manageHtml(h)}</li>`).join("")}</ul>`
      : `<p class="muted">${esc(t("progress.hardestNone"))}</p>`);

    // Close the book (step 2), when it has been used.
    const recallPanel = p.recall.sessions ? panel("pgRecall", t("progress.recall"), `<div class="pg-stats small">
      ${stat(t("progress.recallSessions"), fmtNum(p.recall.sessions))}${stat(t("progress.recallAverage"), fmtPct(p.recall.average))}</div>`) : "";

    main.innerHTML = `<section class="progress-page">
      <header class="pg-head"><h1 id="pgTitle" tabindex="-1">${esc(t("progress.title"))} <span class="h1-lang" lang="${state.lang}">${esc(langInfo().native)}</span></h1>
        <span class="pg-actions">${studyOn() && state.study.due ? `<a class="btn-main" href="#/review">${esc(t("study.review"))} · ${fmtNum(state.study.due)}</a>` : ""}
        <a class="btn-quiet" href="#/">${esc(t("read.backHome"))}</a></span></header>
      ${stats}
      <div class="pg-grid">${activity}${statesPanel}${growthPanel}${forecastPanel}${retentionPanel}${calPanel}${recallPanel}${hardPanel}</div>
    </section>`;
    for (const h of p.hardest) bindManage(main, h, () => renderProgress());
    $("#pgTitle").focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }

  // ---------------------------------------------------------------- settings drawer
  function updateSpend(spend) {
    const pct = spend.cap_usd > 0 ? Math.min(100, (spend.month_usd / spend.cap_usd) * 100) : 100;
    $("#spendText").textContent = `$${spend.month_usd.toFixed(2)} / $${spend.cap_usd.toFixed(2)}`;
    const bar = $("#spendBar");
    bar.style.width = `${pct}%`;
    bar.classList.toggle("warn", pct >= 80);
  }
  function ollamaHostName() {
    try { return new URL(state.ollama.host).hostname; } catch { return state.ollama.host; }
  }
  // Where Ollama runs, for its row: "on this computer" or "on 192.168.1.20".
  function engineWhere(e) {
    if (!e.local) return t("set.paid");
    if (e.name !== "ollama" || !state.ollama || state.ollama.here) return t("set.local");
    return t("set.ollamaOn", { host: ollamaHostName() });
  }
  function applyEngines(res) {
    Object.assign(state, { engine: res.engine, fallback: res.fallback, engines: res.engines });
    // Only the TypeScript core lets ⚙ choose Ollama's address; the Python app has none.
    if (res.ollama) state.ollama = res.ollama;
    if (res.turnstile !== undefined) state.turns = res.turnstile;
    $("#engines").innerHTML = state.engines.map((e) => `
      <label class="engine-row"><input type="radio" name="engine" value="${esc(e.name)}"
          ${e.name === state.engine ? "checked" : ""} aria-describedby="why-${esc(e.name)}">
        <b>${esc(e.label)}</b> <span class="muted">${esc(e.model || t("set.noModel"))} · ${esc(engineWhere(e))}</span>
        <span class="engine-why" id="why-${esc(e.name)}">${e.ready
          ? (e.note ? `ⓘ ${esc(message(e.note.code, e.note.params, e.note.text))}` : "")
          : `⚠ ${esc(reasonText(e))}`}</span></label>`).join("");
    $("#fallback").innerHTML = `<option value="">${esc(t("set.fallbackNone"))}</option>` + state.engines
      .filter((e) => e.name !== state.engine)
      .map((e) => `<option value="${esc(e.name)}" ${e.name === state.fallback ? "selected" : ""}>${esc(e.label)}</option>`).join("");
    renderOllama();
    // The start page's "Two steps before you start" goes (or comes back) as soon as the
    // chosen engine becomes ready (or stops being ready), not only on the next visit.
    const chosen = state.engines.find((e) => e.name === state.engine);
    const start = main.querySelector(".start");
    if (start && !!start.querySelector(".setup") !== !!(chosen && !chosen.ready)) renderHome();
    else if (start && $("#setupNow")) $("#setupNow").textContent = t("home.setupNow", { engine: chosen.label, reason: reasonText(chosen) });
  }

  // ---------------------------------------------------------------- Ollama's address and model
  // The models found at the address last looked at: {host, reachable, models}.
  let ollamaFound = null;
  function renderOllama() {
    const box = $("#ollamaBox");
    box.hidden = !state.ollama;
    if (!state.ollama) return;
    const { host, model, default_host: fallbackHost } = state.ollama;
    const input = $("#ollamaHost");
    if (document.activeElement !== input) input.value = host === fallbackHost ? "" : host;
    input.placeholder = fallbackHost;
    const found = ollamaFound && ollamaFound.host === host && ollamaFound.reachable ? ollamaFound.models : [];
    // "qwen3" and "qwen3:latest" are the same model to Ollama.
    const same = (n) => n === model || n === `${model}:latest`;
    const names = model && !found.some(same) ? [model, ...found] : found;
    $("#ollamaModel").innerHTML = (model ? "" : `<option value="">${esc(t("set.ollamaChoose"))}</option>`) +
      names.map((n) => `<option value="${esc(n)}" ${model && same(n) ? "selected" : ""}>${esc(n)}</option>`).join("");
    $("#ollamaStatus").textContent = !ollamaFound || ollamaFound.host !== host ? ""
      : !ollamaFound.reachable ? t("set.ollamaUnreachable", { host })
      : found.length ? t(model ? "set.ollamaFound" : "set.ollamaFoundChoose", { count: found.length })
      : t("set.ollamaNone");
    renderTurns();
  }
  async function lookForModels() {
    if (!state.ollama) return;
    const host = state.ollama.host;
    try {
      ollamaFound = await api(`/api/ollama/models?host=${encodeURIComponent(host)}`);
    } catch {
      ollamaFound = { host, reachable: false, models: [] };
    }
    renderOllama();
    await lookForTurns();
  }
  async function saveOllama(choice) {
    try {
      const res = await api("/api/settings", { method: "POST", body: { ollama: choice } });
      applyEngines(res);
    } catch (err) {
      $("#ollamaStatus").textContent = `⚠ ${errText(err)}`;
      return false;
    }
    // Paragraphs that failed under Ollama may work now.
    if (state.engine === "ollama") for (const entry of state.blocks.values()) if (entry.status === "failed") enqueue(entry);
    return true;
  }
  async function saveOllamaHost() {
    const typed = $("#ollamaHost").value.trim();
    const shown = state.ollama.host === state.ollama.default_host ? "" : state.ollama.host;
    if (typed !== shown && !(await saveOllama({ host: typed }))) return;
    $("#ollamaHost").value = state.ollama.host === state.ollama.default_host ? "" : state.ollama.host;
    await lookForModels();
  }
  $("#ollamaLook").addEventListener("click", saveOllamaHost);
  // Leaving the field is enough: an address that was typed is never dropped.
  $("#ollamaHost").addEventListener("change", saveOllamaHost);
  $("#ollamaHost").addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); saveOllamaHost(); }
  });
  $("#ollamaModel").addEventListener("change", () => saveOllama({ model: $("#ollamaModel").value }));

  // ---------------------------------------------------------------- taking turns on Ollama's computer
  // state.turns is the core's answer (core/engines/turnstile.ts): {on, address, service, found, hold}.
  let turnsError = "";
  function renderTurns() {
    const s = state.turns;
    $("#turnsBox").hidden = !s;
    if (!s) return;
    $("#turnsOn").checked = s.on;
    $("#turnsStatus").textContent = turnsError ? `⚠ ${turnsError}`
      : !s.service ? (s.on ? t("set.turnsAway") : "")
      : s.found === null ? ""
      : !s.on ? (s.found === "absent" ? "" : t("set.turnsOffer"))
      : t({ present: "set.turnsReady", absent: "set.turnsNone", token: "set.turnsNeedCode", changed: "set.turnsChanged", old: "set.turnsOld" }[s.found]);
    // Turns on one computer while Ollama is looked for on another: most likely its address is missing.
    const ollama = state.ollama && ollamaHostName();
    let turnsAt = "";
    try { turnsAt = new URL(s.service).hostname; } catch { /* away from home */ }
    const here = (h) => h === "localhost" || h === "[::1]" || h.startsWith("127.");
    const apart = s.on && s.address && turnsAt && ollama && turnsAt !== ollama && !(here(turnsAt) && here(ollama));
    $("#turnsApart").hidden = !apart;
    $("#turnsApart").textContent = apart ? `⚠ ${t("set.turnsApart", { turns: turnsAt, ollama })}` : "";
    $("#turnsPair").hidden = !(s.on && s.service && (s.found === "token" || s.found === "changed"));
    $("#turnsMore").hidden = !s.on;
    const address = $("#turnsAddress");
    if (document.activeElement !== address) address.value = s.address;
    address.placeholder = s.address ? "" : s.service || "";
  }
  let turnsJob = 0; // a slow look must not undo what a newer action said
  async function changeTurns(job, look = false) {
    const mine = ++turnsJob;
    try {
      const res = await job();
      if (mine !== turnsJob) return true;
      state.turns = res && "turnstile" in res ? res.turnstile : res;
      if (!look) turnsError = ""; // a look in the background keeps what an action said
      return true;
    } catch (err) {
      if (mine === turnsJob) turnsError = errText(err);
      return false;
    } finally {
      renderTurns();
    }
  }
  const lookForTurns = () => (state.turns ? changeTurns(() => api("/api/turnstile?check=1"), true) : undefined);
  async function saveTurns(choice) {
    if (!(await changeTurns(() => api("/api/settings", { method: "POST", body: { turnstile: choice } })))) return;
    await lookForTurns();
    retryOllama();
  }
  async function joinTurns(input) {
    const pair = input.value;
    if (!pair.trim()) { input.focus(); return; }
    if (!(await changeTurns(() => api("/api/turnstile", { method: "POST", body: { pair } })))) { input.focus(); return; }
    input.value = "";
    $("#turnsOn").focus(); // the field is gone now
    retryOllama();
  }
  function retryOllama() {
    if (state.engine === "ollama") for (const entry of state.blocks.values()) if (entry.status === "failed") enqueue(entry);
  }
  $("#turnsOn").addEventListener("change", () => saveTurns({ on: $("#turnsOn").checked }));
  for (const [button, input, go] of [
    ["#turnsConnect", "#turnsCode", joinTurns],
    ["#turnsAddressSave", "#turnsAddress", (i) => saveTurns({ address: i.value.trim() })],
  ]) {
    $(button).addEventListener("click", () => go($(input)));
    $(input).addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); go($(input)); }
    });
  }
  // Shown in groups of four, as the other computer shows it. Not while editing in the middle.
  $("#turnsCode").addEventListener("input", (e) => {
    const box = e.target;
    if (box.selectionStart === box.value.length && !/^delete/.test(e.inputType || "")) {
      box.value = box.value.replace(/\D/g, "").slice(0, 12).replace(/(\d{4})(?=\d)/g, "$1 ");
    }
  });

  // While calls are out: a banner when they stand still, and what the reader can do about it.
  let callsOut = 0;
  let turnsTimer = 0;
  let toldHold = "";
  async function watchTurns(run) {
    callsOut++;
    if (state.turns && state.turns.on && !turnsTimer) turnsTimer = setTimeout(askTurns, 1000);
    try {
      return await run();
    } finally {
      callsOut--;
    }
  }
  async function askTurns() {
    const s = await call("/api/turnstile", {}).catch(() => null);
    turnsTimer = callsOut && s && s.on ? setTimeout(askTurns, 1000) : 0;
    if (!s) return;
    const changed = !state.turns || state.turns.found !== s.found || state.turns.on !== s.on;
    state.turns = s;
    if (changed) renderTurns();
    showHold(s.hold);
  }
  function showHold(hold) {
    // Paragraphs say themselves that they are in line; a picture or study mode can't.
    const waitsUnseen = hold && hold.state === "waiting" && ![...state.blocks.values()].some((e) => e.status === "running" && e.ticket);
    const now = hold && (hold.state !== "waiting" || waitsUnseen) ? hold.state : "";
    if (now === toldHold) return;
    if (toldHold && banner.dataset.hold) banner.hidden = true;
    toldHold = now;
    if (!now) return;
    const place = placeName(state.turns.service) || t("turns.here");
    const off = { label: t("turns.off"), onClick: () => saveTurns({ on: false }) };
    if (now === "waiting") showBanner(esc(t("turns.waiting", { place })));
    else if (now === "token") showBanner(esc(t("turns.needCode", { place })), [{ label: t("turns.enterCode"), onClick: openCode }, off]);
    else if (now === "changed") showBanner(esc(t("turns.changed", { place })), [{ label: t("turns.enterCode"), onClick: openCode }, off]);
    else if (now === "old") showBanner(esc(t("turns.old", { place })), [off]);
    else {
      showBanner(esc(t("turns.paused", { place })), [{
        label: t("turns.continue"),
        onClick: () => { toldHold = ""; changeTurns(() => api("/api/turnstile", { method: "POST", body: { resume: true } })); },
      }, off]);
    }
    banner.dataset.hold = "1";
  }
  function openCode() {
    renderTurns();
    openDrawer("settings", undefined, $("#turnsPair").hidden ? $("#turnsOn") : $("#turnsCode"));
    $("#turnsBox").scrollIntoView({ block: "center" });
  }

  // ---------------------------------------------------------------- desktop app only
  const KEYS = [
    { name: "ANTHROPIC_API_KEY", label: "Claude", where: "https://platform.claude.com" },
    { name: "GEMINI_API_KEY", label: "Gemini", where: "https://aistudio.google.com" },
  ];
  async function renderKeys() {
    if (!core) return;
    $("#keysBox").hidden = false;
    const rows = await Promise.all(KEYS.map(async (k) => {
      const stored = await core.keys.status(k.name);
      return `<div class="key-row" data-key="${k.name}">
        <span><b>${k.label}</b> <span class="muted">${esc(t(stored ? "key.stored" : "key.none"))} · <a href="${k.where}">${esc(t("key.getOne"))}</a></span></span>
        <span class="key-edit"><input type="password" autocomplete="off" spellcheck="false"
            placeholder="${esc(t(stored ? "key.pasteNew" : "key.paste"))}" aria-label="${esc(t("key.label", { engine: k.label }))}">
          <button data-act="save">${esc(t("key.save"))}</button>${stored ? `<button data-act="remove">${esc(t("key.remove"))}</button>` : ""}</span></div>`;
    }));
    $("#keys").innerHTML = rows.join("");
  }
  async function refreshEngines() {
    const s = await api("/api/state");
    applyEngines(s);
    updateSpend(s.spend);
  }
  if (core) {
    $("#keys").addEventListener("click", async (e) => {
      const btn = e.target.closest("button[data-act]");
      if (!btn) return;
      const row = btn.closest("[data-key]");
      const input = $("input", row);
      const value = input.value;
      input.value = "";
      try {
        if (btn.dataset.act === "save") await core.keys.save(row.dataset.key, value);
        else await core.keys.remove(row.dataset.key);
      } catch (err) {
        showBanner(`⚠ ${esc(errText(err))}`);
      }
      await renderKeys();
      await refreshEngines();
    });
    $("#keys").addEventListener("keydown", (e) => {
      if (e.key === "Enter" && e.target.matches("input")) $("button[data-act=save]", e.target.closest("[data-key]")).click();
    });
    $("#importBtn").addEventListener("click", () => {
      showBanner(esc(t("set.importStarted")));
      core.importData().catch((err) => showBanner(`⚠ ${esc(errText(err))}`));
    });
  }
  function renderSpendHelp() {
    $("#spendHelp").innerHTML = tH("set.spendHelp", {
      setting: "<code>monthly_cap_usd</code>",
      where: core ? esc(t("set.capWhereApp")) : "<code>config.toml</code>",
    });
  }
  async function renderVersion() {
    const version = core?.version ? await core.version().catch(() => "") : "";
    $("#appVersion").textContent = version ? t("set.version", { version }) : "";
    $("#appVersion").hidden = !version;
  }
  async function renderImport() {
    if (core) $("#importBox").hidden = !(await core.canImport());
    $(".set-toc a[href='#sec-history']").hidden = $("#importBox").hidden;
  }

  async function setEngine(engine, fallback) {
    const body = fallback === undefined ? { engine } : { fallback };
    const res = await api("/api/settings", { method: "POST", body });
    applyEngines(res);
    updateSpend(res.spend);
    const current = engineInfo(res.engine);
    if (fallback === undefined) {
      showBanner(`${tH("set.engineChosen", { engine: `<b>${esc(current ? current.label : res.engine)}</b>` })}${current && !current.ready ? ` · ⚠ ${esc(reasonText(current))}` : ""}`);
    }
    // Retry anything that failed under the old engine.
    for (const entry of state.blocks.values()) if (entry.status === "failed") enqueue(entry);
  }
  const levelLabel = (lv) => (I18n.has(`level.${lv}`) ? t(`level.${lv}`) : lv);
  // ⚙ → Reading → Your language (TS core only: the Python app sends no list, so it stays hidden).
  function renderOwn() {
    const box = $("#ownBox");
    box.hidden = !state.ownLanguages;
    if (!state.ownLanguages) return;
    const named = state.ownLanguages.map((code) => {
      const name = upFirst(langName(code));
      const self = I18n.autonym(code);
      return { code, label: self && self !== name ? `${name} · ${self}` : name, name };
    }).sort((a, b) => a.name.localeCompare(b.name, I18n.lang()));
    $("#ownLang").innerHTML = named.map((o) =>
      `<option value="${o.code}" ${o.code === state.own ? "selected" : ""}>${esc(o.label)}</option>`).join("");
  }
  $("#ownLang").addEventListener("change", async (e) => {
    try {
      const res = await api("/api/settings", { method: "POST", body: { own: e.target.value } });
      state.own = res.own;
      I18n.apply(); // labels that say the reader's language
      await afterLangChange(res);
      refreshInterface();
      showBanner(esc(t("set.ownSet", { language: langName(state.own) })));
    } catch (err) { showBanner(esc(errText(err))); }
  });

  function renderLevels() {
    $("#levels").innerHTML = state.languages.filter((l) => l.code !== state.own).map((l) => `
      <label class="level-row"><span><span lang="${l.code}">${esc(l.native)}</span> <span class="muted">${esc(langName(l.code))}</span></span>
        <select data-lang="${l.code}">${state.levelNames.map((lv) =>
          `<option value="${lv}" ${state.levels[l.code] === lv ? "selected" : ""}>${esc(levelLabel(lv))}</option>`).join("")}
        </select></label>`).join("");
  }
  $("#levels").addEventListener("change", async (e) => {
    const sel = e.target.closest("select[data-lang]");
    if (!sel) return;
    const res = await api("/api/settings", { method: "POST", body: { level: sel.value, level_lang: sel.dataset.lang } });
    state.levels = res.levels;
    showBanner(tH("level.set", { language: esc(langName(sel.dataset.lang)), level: `<b>${esc(levelLabel(sel.value))}</b>` }));
    if (sel.dataset.lang === state.lang && currentRoute().view === "read") render();
  });
  // ---------------------------------------------------------------- appearance (static/appearance.js)
  const look = window.DunneLearnAppearance;
  function syncAppearance() {
    const p = look.get();
    document.querySelectorAll("#quickLook button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.look === p.look)));
    document.querySelectorAll("#quickSize button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.size === p.textSize)));
    $("#quickContrast").checked = document.documentElement.dataset.contrast === "more";
    for (const [name, value] of [["look", p.look], ["contrast", p.contrast], ["textSize", p.textSize], ["motion", p.motion]]) {
      document.querySelectorAll(`input[name="${name}"]`).forEach((r) => { r.checked = r.value === value; });
    }
  }
  look.onChange(() => { syncAppearance(); fitAll(); fitBand(); });

  // ---------------------------------------------------------------- wiring
  function render(refresh = false) {
    if (banner.dataset.page) banner.hidden = true;
    const route = currentRoute();
    if (route.view !== "review") rv = null; // the ratings keys only work on the review screen
    if (route.view === "read" && route.url) renderRead(route.url, refresh);
    else if (route.view === "a11y") { resetPage(); renderAccessibility(); }
    else if (route.view === "review") { resetPage(); renderReview(); }
    else if (route.view === "progress") { resetPage(); renderProgress(); }
    else { resetPage(); renderHome(); }
    $("#back").disabled = history.length <= 1;
  }

  $("#addr").addEventListener("submit", (e) => {
    e.preventDefault();
    const url = $("#url").value.trim();
    if (url) go(url);
  });
  $("#back").addEventListener("click", () => history.back());
  $("#fwd").addEventListener("click", () => history.forward());
  $("#reload").addEventListener("click", () => render(true));
  $("#home").addEventListener("click", () => { location.hash = "#/"; });
  // Notes and English sit in the View popover and in ⚙ → Reading: one setting, two controls.
  function setDensity(v) { $("#density").value = $("#setDensity").value = v; store.set("density", v); applyDensity(); }
  function chooseEnMode(v) { $("#enMode").value = $("#setEnMode").value = v; store.set("enMode", v); setEnMode(v); }
  for (const id of ["density", "setDensity"]) $(`#${id}`).addEventListener("change", (e) => setDensity(e.target.value));
  for (const id of ["enMode", "setEnMode"]) $(`#${id}`).addEventListener("change", (e) => chooseEnMode(e.target.value));
  function syncFurigana() {
    const hidden = document.body.classList.contains("hide-furigana");
    $("#furiBtn").classList.toggle("off", hidden);
    $("#furiBtn").setAttribute("aria-pressed", String(!hidden));
  }
  $("#furiBtn").addEventListener("click", () => {
    store.set("hideFurigana", document.body.classList.toggle("hide-furigana"));
    syncFurigana();
  });

  // ---------------------------------------------------------------- fitting the band
  // When the window narrows: one line, the address field down to half its usual width
  // (reader.css); then one line without the lockup; then two lines with the address field
  // on its own row at full width and the lockup back; then plain wrapping.
  const band = $(".chrome");
  const FITS = ["line", "line-nolockup", "two", "two-nolockup", "wrap"];
  function bandFits(fit) {
    if (fit === "wrap") return true;
    if (fit.startsWith("line")) return band.scrollWidth <= band.clientWidth + 1;
    const items = [...band.children].filter((el) => !el.classList.contains("addr") && el.getClientRects().length);
    const rects = items.map((el) => el.getBoundingClientRect());
    const bottom = Math.min(...rects.map((r) => r.bottom));
    return rects.every((r) => r.top < bottom);
  }
  // On a phone, View's controls live in the "Aa" (Look) menu; elsewhere in their own popover.
  function setPhoneBand(on) {
    const home = on ? $("#lookView") : $("#viewPop");
    if (!home.children.length) for (const id of ["densityLabel", "enLabel"]) home.append($(`#${id}`).closest("label"));
    if (!home.querySelector("#furiBtn")) home.append($("#furiBtn"));
    const name = t(on ? "band.viewLook" : "band.look");
    for (const el of [$("#lookBtn"), $("#lookPop")]) el.setAttribute("aria-label", name);
    $("#lookBtn").title = name;
  }
  function fitBand() {
    const phone = PHONE.matches;
    setPhoneBand(phone); // also after a language change redid the labels
    if (phone) { band.dataset.fit = "phone"; return; }
    for (const fit of FITS) {
      band.dataset.fit = fit;
      if (bandFits(fit)) return;
    }
  }
  // Refitting changes the band's height, so it runs on the next frame, not inside the
  // observer (that would be a "ResizeObserver loop" error).
  let bandWidth = 0;
  let bandFrame = 0;
  PHONE.addEventListener("change", fitBand);
  new ResizeObserver(() => {
    if (band.clientWidth === bandWidth) return; // our own height changes don't count
    bandWidth = band.clientWidth;
    cancelAnimationFrame(bandFrame);
    bandFrame = requestAnimationFrame(fitBand);
  }).observe(band);
  if (document.fonts) document.fonts.ready.then(fitBand);

  // ---------------------------------------------------------------- band popovers (View, Look)
  function closePopovers(except) {
    document.querySelectorAll(".popover").forEach((pop) => {
      if (pop === except || pop.hidden) return;
      pop.hidden = true;
      document.querySelector(`[aria-controls="${pop.id}"]`).setAttribute("aria-expanded", "false");
    });
  }
  document.querySelectorAll(".band-btn[aria-controls]").forEach((btn) => {
    const pop = document.getElementById(btn.getAttribute("aria-controls"));
    btn.addEventListener("click", () => {
      closePopovers(pop);
      pop.hidden = !pop.hidden;
      if (!pop.hidden) keepOnScreen(pop);
      btn.setAttribute("aria-expanded", String(!pop.hidden));
      if (!pop.hidden) pop.querySelector("select, input, button")?.focus();
    });
  });
  document.addEventListener("click", (e) => { if (!e.target.closest(".pop-wrap")) closePopovers(); });
  // A popover hangs from its button's end edge; near the screen's edge it moves in, and it is
  // never taller than the room below the band (it scrolls instead).
  function keepOnScreen(pop) {
    pop.style.insetInlineEnd = "";
    const view = visibleArea();
    const r = pop.getBoundingClientRect();
    const right = view.left + view.width - 8;
    if (r.right > right) pop.style.insetInlineEnd = `${r.right - right}px`;
    else if (r.left < view.left + 8) pop.style.insetInlineEnd = `${r.left - view.left - 8}px`;
    pop.style.setProperty("--pop-max-h", `${Math.max(160, view.top + view.height - r.top - 8)}px`);
  }

  // Look and text size, quickly (the same settings as ⚙ → Look / Text size / Contrast).
  function renderQuickLook() {
    $("#quickLook").innerHTML = look.LOOKS.map((v) => `<button type="button" data-look="${v}">${esc(t(`look.${v}`))}</button>`).join("");
    $("#quickSize").innerHTML = look.SIZES.map((v) => `<button type="button" data-size="${v}">${esc(t(`size.${v}`))}</button>`).join("");
    syncAppearance();
  }
  renderQuickLook();
  $("#quickLook").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) look.set({ look: b.dataset.look }); });
  $("#quickSize").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) look.set({ textSize: b.dataset.size }); });
  $("#quickContrast").addEventListener("change", (e) => look.set({ contrast: e.target.checked ? "more" : "normal" }));

  // When the on-screen keyboard comes up, the field being typed in stays above it.
  window.visualViewport?.addEventListener("resize", () => {
    const el = document.activeElement;
    if (!el || !el.matches("input, textarea") || el.closest(".chrome, .drawer")) return;
    const r = el.getBoundingClientRect();
    const view = visibleArea();
    if (r.bottom > view.top + view.height - 12) el.scrollIntoView({ block: "center", behavior: "smooth" });
  });
  $("#lookBtn").addEventListener("click", () => { $("#reloadItem").disabled = $("#reload").disabled; });
  $("#reloadItem").addEventListener("click", () => { closePopovers(); $("#reload").click(); });
  $("#reviewBtn").addEventListener("click", () => { location.hash = "#/review"; });
  $("#wsBtn").addEventListener("click", () => ($("#ws").hidden ? openWortschatz() : closeDrawers(true)));
  $("#setBtn").addEventListener("click", () => ($("#settings").hidden ? openDrawer("settings") : closeDrawers(true)));
  $("#wsFilter").addEventListener("input", renderWortschatz);
  $("#wsTabs").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-tab]");
    if (!b || b.dataset.tab === wsTab) return;
    wsTab = b.dataset.tab;
    applyWsTabs();
    if (wsTab === "deck") loadDeckTab();
  });
  $("#deckSearch").addEventListener("input", renderDeckTab);
  $("#deckFilter").addEventListener("change", renderDeckTab);
  $("#wsSort").addEventListener("change", renderWortschatz);
  document.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => closeDrawers(true)));
  // A line under a drawer's sticky head once its contents scroll beneath it.
  document.querySelectorAll(".drawer").forEach((d) => d.addEventListener("scroll", () => {
    d.querySelector(".drawer-head")?.classList.toggle("stuck", d.scrollTop > 0);
  }, { passive: true }));
  // ⚙'s section links scroll within the drawer; a real "#sec-…" hash would leave the page.
  $(".set-toc").addEventListener("click", (e) => {
    const a = e.target.closest("a[href^='#sec-']");
    if (!a) return;
    e.preventDefault();
    const head = document.getElementById(a.getAttribute("href").slice(1));
    head.scrollIntoView({ block: "start", behavior: reduceMotion() ? "auto" : "smooth" });
    head.focus({ preventScroll: true });
  });
  $("#a11yLink").addEventListener("click", () => closeDrawers());
  $("#engines").addEventListener("change", (e) => {
    if (e.target.name === "engine") setEngine(e.target.value);
  });
  $("#fallback").addEventListener("change", () => setEngine(undefined, $("#fallback").value));
  for (const name of ["look", "contrast", "textSize", "motion"]) {
    document.querySelectorAll(`input[name="${name}"]`).forEach((r) =>
      r.addEventListener("change", () => look.set({ [name]: r.value })));
  }
  window.addEventListener("hashchange", () => render());

  // ---------------------------------------------------------------- interface language
  function renderUiLang() {
    const pref = I18n.pref();
    const options = [
      ["auto", t("set.uiAuto", { language: I18n.autonym(I18n.fromComputer()) })],
      ["follow", t("set.uiFollow")],
      ...I18n.LANGS.map((code) => [code, I18n.autonym(code)]),
    ];
    $("#uiLang").innerHTML = options.map(([v, label]) => `<option value="${v}"${v === pref ? " selected" : ""}${
      I18n.LANGS.includes(v) ? ` lang="${v}"` : ""}>${esc(label)}</option>`).join("");
  }
  $("#uiLang").addEventListener("change", (e) => {
    I18n.setPref(e.target.value);
    I18n.use(I18n.resolve(state.lang));
  });

  // Everything drawn with interface words, again (the language or a wording changed).
  function refreshInterface() {
    applyChrome();
    renderQuickLook();
    renderUiLang();
    renderSpendHelp();
    applyEngines(state);
    renderLevels();
    renderOwn();
    renderKeys();
    renderStudySettings();
    updateReviewBadge();
    if (!$("#ws").hidden) { applyWsTabs(); renderWortschatz(); renderDeckTab(); }
    if (!$("#wordingOut").hidden) showExport();
    render();
    fitBand();
  }

  // Edit wording: each line's English, and the wording shown now, editable. An edit applies
  // at once and stays on this device; Export gives the JSON for a repo override file.
  const placeholdersOf = (text) => [...String(text).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
  function wordingRow(e) {
    return `<li data-key="${esc(e.key)}"${e.edited ? ' class="edited"' : ""}>
        <div class="w-en" lang="en">${esc(e.en)}</div>
        <div class="w-row"><input class="field" value="${esc(e.text)}" lang="${I18n.lang()}" aria-label="${esc(e.en)}" spellcheck="false">
          <button type="button" class="btn-quiet" data-act="reset"${e.edited ? "" : " hidden"}>${esc(t("wording.reset"))}</button></div>
        <div class="w-key muted">${esc(e.key)}<span class="w-state">${e.edited ? ` · ${esc(t("wording.edited"))}` : ""}</span></div></li>`;
  }
  function renderWording() {
    const q = $("#wordingFilter").value.trim().toLocaleLowerCase();
    const rows = I18n.entries().filter((e) => !q || [e.key, e.en, e.text].some((x) => x.toLocaleLowerCase().includes(q)));
    $("#wordingList").innerHTML = rows.map(wordingRow).join("") || `<li class="muted">${esc(t("wording.none"))}</li>`;
  }
  function showExport() {
    const code = I18n.lang();
    $("#wordingOutHelp").textContent = t("wording.exportHelp", { language: I18n.autonym(code), code });
    $("#wordingJson").value = I18n.exportEdits(code);
    $("#wordingOut").hidden = false;
  }
  $("#wordingBtn").addEventListener("click", () => {
    openDrawer("wording");
    $("#wordingOut").hidden = true;
    renderWording();
    $("#wordingFilter").focus();
  });
  $("#wordingFilter").addEventListener("input", renderWording);
  $("#wordingExport").addEventListener("click", showExport);
  $("#wordingCopy").addEventListener("click", () => {
    navigator.clipboard.writeText($("#wordingJson").value).then(
      () => showBanner(esc(t("wording.copied"))),
      () => { $("#wordingJson").select(); });
  });
  // Saved on change (Enter or leaving the field), so the list isn't redrawn under the cursor.
  $("#wordingList").addEventListener("change", (e) => {
    const input = e.target.closest("input");
    const li = input && input.closest("li[data-key]");
    if (!li) return;
    const key = li.dataset.key;
    const en = I18n.entries().find((x) => x.key === key).en;
    const ok = placeholdersOf(input.value) === placeholdersOf(en);
    input.setAttribute("aria-invalid", String(!ok));
    input.title = ok ? "" : t("wording.placeholders", { names: placeholdersOf(en).split(",").map((n) => `{${n}}`).join(" ") });
    if (!ok) return;
    I18n.setEdit(key, input.value.trim() === "" ? undefined : input.value);
    li.outerHTML = wordingRow(I18n.entries().find((x) => x.key === key));
  });
  $("#wordingList").addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-act=reset]");
    const li = btn && btn.closest("li[data-key]");
    if (!li) return;
    I18n.setEdit(li.dataset.key, undefined);
    li.outerHTML = wordingRow(I18n.entries().find((x) => x.key === li.dataset.key));
  });

  async function boot() {
    document.querySelectorAll("[data-icon]").forEach((el) => { el.outerHTML = icon(el.dataset.icon); });
    syncAppearance();
    $("#density").value = $("#setDensity").value = store.get("density", "2");
    $("#enMode").value = $("#setEnMode").value = store.get("enMode", "beside");
    setEnMode($("#enMode").value);
    syncNoteMode();
    if (store.get("hideFurigana", false)) document.body.classList.add("hide-furigana");
    try {
      const s = await api("/api/state");
      Object.assign(state, {
        engine: s.engine, lang: s.lang, languages: s.languages, levels: s.levels,
        own: s.own || "en", ownLanguages: s.own_languages || null,
        levelNames: s.level_names, seen: s.seen, familiarAfter: s.familiar_after, bookmarks: s.bookmarks,
      });
      applyEngines(s);
      updateSpend(s.spend);
      renderKeys();
      renderImport();
      renderVersion();
      buildLangSwitch();
      I18n.apply(); // labels that say the reader's own language
      renderOwn();
      // "Follow the language I'm learning" can only be settled now.
      if (I18n.resolve(state.lang) !== I18n.lang()) I18n.use(I18n.resolve(state.lang));
      renderLevels();
      applyChrome();
      state.study = s.study || null;
      await loadDeck();
      applyStudy();
    } catch (err) {
      showBanner(esc(t("boot.unreachable", { message: errText(err) })));
    }
    renderQuickLook();
    renderUiLang();
    renderSpendHelp();
    I18n.onChange(refreshInterface);
    applyColumns();
    $("#colsReset").addEventListener("click", resetColumns);
    render();
    fitBand();
  }
  boot();
})();
