/* The one icon function (DunneCorp UI standard §7). Glyphs come from icons.generated.js
   (vendored Lucide, see static/icons/SOURCES.md). An icon is decorative (aria-hidden)
   unless it gets a label; icon-only buttons carry their own aria-label instead.

   icon("home")              → <svg class="icon" aria-hidden="true">…</svg>
   icon("warning", "Error")  → <svg class="icon" role="img" aria-label="Error">…</svg> */
(function () {
  "use strict";
  const NODES = window.DUNNELEARN_ICON_NODES || {};
  const attr = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  function icon(name, label) {
    const nodes = NODES[name];
    if (!nodes) throw new Error(`No icon "${name}" (add it to tools/icon/vendor-lucide.ts)`);
    const body = nodes
      .map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).map(([k, v]) => `${k}="${attr(v)}"`).join(" ")}/>`)
      .join("");
    const a11y = label ? `role="img" aria-label="${attr(label)}"` : 'aria-hidden="true" focusable="false"';
    return `<svg class="icon icon-${name}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${a11y}>${body}</svg>`;
  }

  window.DunneLearnIcon = icon;
})();
