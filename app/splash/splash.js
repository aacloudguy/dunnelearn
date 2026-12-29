/* The splash lists the stages Rust replays (src-tauri/src/startup.rs), each with a
   plain-text status. Its window may only be dragged: no other commands. Its words come
   from the interface language files (static/i18n.js), in the language the reader last used. */
(() => {
  "use strict";
  const { t } = window.DunneLearnI18n;
  const ORDER = ["prepare", "import", "languages", "settings", "library", "engines"];
  const word = (name) => t(`splash.${name}`);
  const list = document.getElementById("stages");
  // Upper case in code, not CSS text-transform (ui.md §1).
  document.getElementById("by").textContent = window.DunneLearnI18n.caps(t("brand.by"));

  window.__dlSplash = {
    set(stage, state, detail) {
      const label = ORDER.includes(stage) ? word(stage) : stage;
      const status = detail || (["active", "done", "error"].includes(state) ? word(state) : state);
      let li = list.querySelector(`[data-stage="${CSS.escape(stage)}"]`);
      if (!li) {
        li = document.createElement("li");
        li.dataset.stage = stage;
        li.innerHTML = '<span class="mark" aria-hidden="true"></span><span class="label"></span><span class="detail"></span>';
        li.querySelector(".label").textContent = label;
        // Reports can arrive out of order; the list always reads in startup order.
        const rank = (s) => (ORDER.indexOf(s) + 1) || ORDER.length + 1;
        const after = [...list.children].find((el) => rank(el.dataset.stage) > rank(stage));
        list.insertBefore(li, after || null);
      }
      li.dataset.state = state;
      // Plain text for the status, not only the mark (colour is never the only carrier).
      li.querySelector(".detail").textContent = status;
      li.setAttribute("aria-label", `${label}: ${status}`);
    },
  };
})();
