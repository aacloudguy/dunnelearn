/* Appearance: look, contrast, text size, motion and input type, set on <html> before the
   first paint (this file loads in <head>, before the stylesheets apply). DunneCorp UI
   standard §2, §4, §10, §11, §12: device-only, kept in this browser's localStorage under
   "dl.appearance", never sent anywhere.

   <html data-theme="paper|day|night|sepia" data-contrast="more"? data-text-size="large|larger"?
         data-reduce-motion="true"? data-input="pointer|touch">

   "System" follows the operating system live: Paper by day, Night by night; contrast
   follows "prefers-contrast: more" unless switched on or off here. */
(function () {
  "use strict";
  const KEY = "dl.appearance";
  const LOOKS = ["system", "paper", "day", "night", "sepia"];
  const CONTRAST = ["auto", "more", "normal"];
  const SIZES = ["standard", "large", "larger"];
  const MOTION = ["system", "reduce"];
  const DEFAULTS = { look: "system", contrast: "auto", textSize: "standard", motion: "system" };
  const root = document.documentElement;
  const dark = window.matchMedia("(prefers-color-scheme: dark)");
  const moreContrast = window.matchMedia("(prefers-contrast: more)");
  const listeners = [];

  function read() {
    let saved = {};
    try {
      saved = JSON.parse(localStorage.getItem(KEY) || "{}") || {};
      // Before Round 5 the reader kept only "theme": system / light / dark.
      const old = JSON.parse(localStorage.getItem("theme") || "null");
      if (old && !saved.look) saved.look = { light: "paper", dark: "night" }[old] || "system";
    } catch { saved = {}; }
    const pick = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback);
    return {
      look: pick(saved.look, LOOKS, DEFAULTS.look),
      contrast: pick(saved.contrast, CONTRAST, DEFAULTS.contrast),
      textSize: pick(saved.textSize, SIZES, DEFAULTS.textSize),
      motion: pick(saved.motion, MOTION, DEFAULTS.motion),
    };
  }

  let prefs = read();

  /** The look actually shown (System resolved). */
  function look() {
    return prefs.look === "system" ? (dark.matches ? "night" : "paper") : prefs.look;
  }

  function apply() {
    root.setAttribute("data-theme", look());
    const more = prefs.contrast === "more" || (prefs.contrast === "auto" && moreContrast.matches);
    if (more) root.setAttribute("data-contrast", "more");
    else root.removeAttribute("data-contrast");
    if (prefs.textSize === "standard") root.removeAttribute("data-text-size");
    else root.setAttribute("data-text-size", prefs.textSize);
    if (prefs.motion === "reduce") root.setAttribute("data-reduce-motion", "true");
    else root.removeAttribute("data-reduce-motion");
    for (const fn of listeners) {
      try { fn({ ...prefs, shown: look(), contrastOn: more }); } catch { /* a listener's problem */ }
    }
  }

  function set(patch) {
    const allowed = { look: LOOKS, contrast: CONTRAST, textSize: SIZES, motion: MOTION };
    for (const [k, v] of Object.entries(patch || {})) {
      if (allowed[k] && allowed[k].includes(v)) prefs = { ...prefs, [k]: v };
    }
    try {
      localStorage.setItem(KEY, JSON.stringify(prefs));
      localStorage.removeItem("theme");
    } catch { /* private mode: still applies for this visit */ }
    apply();
  }

  // Touch or pointer, from the last input used (DunneLens inputModality.ts).
  root.setAttribute("data-input", window.matchMedia("(pointer: coarse)").matches ? "touch" : "pointer");
  window.addEventListener("pointerdown", (e) => {
    root.setAttribute("data-input", e.pointerType === "touch" || e.pointerType === "pen" ? "touch" : "pointer");
  }, { capture: true, passive: true });

  dark.addEventListener("change", apply);
  moreContrast.addEventListener("change", apply);
  apply();

  window.DunneLearnAppearance = {
    LOOKS, CONTRAST, SIZES, MOTION,
    get: () => ({ ...prefs, shown: look() }),
    set,
    onChange(fn) { listeners.push(fn); },
  };
})();
