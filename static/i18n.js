/* The interface language (Round 5c). Messages come from static/i18n.generated.js, built
   from static/i18n/*.json. English is the source; the layers merge
   English → AI translation → repo override → this device's own edits ("Edit wording"),
   and a missing key falls back to English.

   t(key, params)     plain text, {placeholders} filled in
   html(key, params)  the message escaped, then params inserted as given (for <b>, <code>)
   Elements marked data-i18n="key" (text) or data-i18n-attr="title:key;aria-label:key"
   are filled by apply(). Content keeps its own lang; <html lang> follows the interface. */
(() => {
  "use strict";
  const M = window.DUNNELEARN_MESSAGES;
  const LANGS = M.langs;
  const PREF = "dl.ui.lang"; // "auto" (this computer's language), "follow" (the learning language) or a code
  const RESOLVED = "dl.ui.resolved"; // last language used, for the splash and the first paint
  const EDITS = (code) => `dl.ui.edits.${code}`;
  const listeners = new Set();

  const read = (key, fallback) => {
    try { const v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); } catch { return fallback; }
  };
  const write = (key, value) => {
    try {
      if (value === undefined) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(value));
    } catch { /* private mode: edits last until the page closes */ }
  };

  function fromComputer() {
    for (const tag of navigator.languages || [navigator.language || "en"]) {
      const code = String(tag).slice(0, 2).toLowerCase();
      if (LANGS.includes(code)) return code;
    }
    return "en";
  }

  let current = "en";
  let table = M.en;
  const edits = (code) => read(EDITS(code), {});
  const build = (code) => ({ ...M.en, ...(M.ai[code] || {}), ...(M.override[code] || {}), ...edits(code) });

  const fill = (text, params, wrap) => text.replace(/\{(\w+)\}/g, (m, k) => (k in params ? wrap(params[k]) : m));
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  function lookup(key, params) {
    if (typeof params.count === "number") {
      const cat = new Intl.PluralRules(current).select(params.count);
      const plural = table[`${key}.${cat}`] ?? table[`${key}.other`];
      if (plural !== undefined) return plural;
    }
    return table[key] ?? M.en[key] ?? key;
  }

  // Placeholders every message may use (the reader's own language: {own}, {Own}), given by
  // the page; a call's own params win.
  let shared = () => ({});
  const withShared = (params) => ({ ...shared(), ...params });
  const t = (key, params = {}) => { const p = withShared(params); return fill(lookup(key, p), p, String); };
  const html = (key, params = {}) => { const p = withShared(params); return fill(esc(lookup(key, p)), p, String); };
  const has = (key) => key in table;

  /** A language's name in the interface language ("Deutsch" → "German" in English). */
  function langName(code, inLang = current) {
    try { return new Intl.DisplayNames([inLang], { type: "language" }).of(code) || code; } catch { return code; }
  }
  /** Each choice named in its own language (DunneCorp UI standard: autonyms). */
  const autonym = (code) => {
    const name = langName(code, code);
    return name.charAt(0).toLocaleUpperCase(code) + name.slice(1);
  };

  function apply(root = document) {
    root.querySelectorAll("[data-i18n]").forEach((el) => {
      // data-caps: section heads are upper-cased here, in the interface language (UI standard §1).
      const text = t(el.dataset.i18n);
      el.textContent = el.hasAttribute("data-caps") ? text.toLocaleUpperCase(current) : text;
    });
    root.querySelectorAll("[data-i18n-attr]").forEach((el) => {
      for (const pair of el.dataset.i18nAttr.split(";")) {
        const [attr, key] = pair.split(":").map((s) => s.trim());
        if (attr && key) el.setAttribute(attr, t(key));
      }
    });
  }

  function use(code) {
    current = LANGS.includes(code) ? code : "en";
    table = build(current);
    document.documentElement.lang = current;
    write(RESOLVED, current);
    apply();
    listeners.forEach((fn) => fn(current));
  }

  const pref = () => read(PREF, "auto");
  function resolve(learning) {
    const p = pref();
    if (p === "follow") return LANGS.includes(learning) ? learning : fromComputer();
    return LANGS.includes(p) ? p : fromComputer();
  }

  // ---- Edit wording: every key with its English and what's shown now.
  function entries(code = current) {
    const mine = edits(code);
    const shown = build(code);
    return Object.keys(M.en).map((key) => ({ key, en: M.en[key], text: shown[key], edited: key in mine }));
  }
  function setEdit(key, text, code = current) {
    const mine = edits(code);
    if (text === undefined) delete mine[key]; else mine[key] = text;
    write(EDITS(code), Object.keys(mine).length ? mine : undefined);
    if (code === current) use(current);
  }
  /** The JSON for static/i18n/<code>.override.json: the repo's fixes plus this device's. */
  function exportEdits(code = current) {
    const merged = { ...(M.override[code] || {}), ...edits(code) };
    const sorted = Object.fromEntries(Object.keys(M.en).filter((k) => k in merged).map((k) => [k, merged[k]]));
    return `${JSON.stringify(sorted, null, 2)}\n`;
  }

  window.DunneLearnI18n = {
    LANGS, t, html, has, langName, autonym, apply, use, resolve, fromComputer,
    lang: () => current,
    pref,
    setPref(value) { write(PREF, value); },
    caps: (s) => String(s).toLocaleUpperCase(current),
    onChange(fn) { listeners.add(fn); },
    entries, setEdit, exportEdits,
    setShared(fn) { shared = fn; },
  };

  // First paint in the last language used; reader.js settles it once it knows the
  // learning language (for "Follow the language I'm learning").
  const last = read(RESOLVED, "");
  use(pref() === "follow" && LANGS.includes(last) ? last : resolve(last));
})();
