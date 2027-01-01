#!/usr/bin/env node
/**
 * Generates the DunneLearn app icon source: an open book whose right-hand page has a
 * margin with a gold note in it (the way the reader puts notes beside the text), and a
 * hand-held magnifying lens over that margin. The handle leaves the frame at the bottom,
 * left of centre, as if held by someone just out of view. Flat shading on the
 * standard navy tile, no text (DunneCorp ui.md §1). Colours are emir's tokens, as in DunneLens.
 * Only the impression matters: lines of text are plain bars.
 *
 *   node tools/icon/build-icon-svg.mjs     -> assets/app-icon.svg, and for iOS
 *                                             assets/app-icon-ios{,-dark,-tinted}.svg
 *   tools/icon/render-icons.sh             -> PNG / ICNS / ICO set for Tauri, favicon, iOS
 *
 * iOS rounds the corners itself, so its icons fill the square. iOS 18 also shows a dark
 * icon (the scene on a clear ground, over the system's dark backdrop) and a tinted one
 * (the same in grey, which the system colours).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const OUT = path.join(ROOT, "assets", "app-icon.svg");
const outFor = (name) => path.join(ROOT, "assets", `app-icon${name}.svg`);

const C = {
  navyTop: "#12233D", navyBottom: "#060E1C",
  steel: "#2B6BB8", steelEdge: "#123E73",
  gold: "#F2C766", goldDeep: "#D39A2C", goldEdge: "#8F6312", handle: "#6E4A0C",
  paper: "#F7EEDB", paperShade: "#E6D6B4", ink: "#12233D",
};

// The book, centred. Each page's top and bottom edges dip toward the spine.
const SPINE = 512, HALF = 330, TOP = 300, BOTTOM = 700, SAG = 26;
const page = (s) => {
  const xo = SPINE + s * HALF;
  return [
    `M ${SPINE} ${TOP + SAG}`,
    `C ${SPINE + s * 100} ${TOP - 4}, ${SPINE + s * 220} ${TOP - 10}, ${xo} ${TOP}`,
    `L ${xo} ${BOTTOM - 6}`,
    `C ${SPINE + s * 220} ${BOTTOM - 14}, ${SPINE + s * 100} ${BOTTOM - 2}, ${SPINE} ${BOTTOM + SAG * 0.6}`,
    "Z",
  ].join(" ");
};

// Text as bars. The right page keeps an outer margin for the note.
const MARGIN = { x: SPINE + HALF - 112, w: 86 };
const bar = (x, y, w, opacity = 0.28) =>
  `<rect x="${x}" y="${y}" width="${w}" height="13" rx="6.5" fill="${C.ink}" opacity="${opacity}"/>`;
const lines = (x1, x2) => {
  const out = [];
  for (let i = 0; i < 9; i++) {
    const short = i === 8 ? 0.5 : i % 3 === 2 ? 0.78 : 1;
    out.push(bar(x1, 362 + i * 34, (x2 - x1) * short));
  }
  return out.join("\n  ");
};
const left = lines(SPINE - HALF + 36, SPINE - 34);
const right = lines(SPINE + 34, MARGIN.x - 22);

// One word in the right column is marked in steel blue; a gold line leads to its note.
const WORD = { x: SPINE + 100, y: 428, w: 64 };
const NOTE = { x: MARGIN.x, y: 404, w: MARGIN.w, h: 112 };

const scene = `
  <path d="M ${SPINE - HALF - 18} ${BOTTOM - 10} L ${SPINE - HALF - 18} ${BOTTOM + 22} Q ${SPINE} ${BOTTOM + 70} ${SPINE + HALF + 18} ${BOTTOM + 22} L ${SPINE + HALF + 18} ${BOTTOM - 10} Z" fill="${C.steel}" stroke="${C.steelEdge}" stroke-width="6"/>
  <path d="${page(-1)}" fill="${C.paperShade}"/>
  <path d="${page(1)}" fill="${C.paper}"/>
  <line x1="${SPINE}" y1="${TOP + SAG}" x2="${SPINE}" y2="${BOTTOM + SAG * 0.6}" stroke="${C.goldEdge}" stroke-width="5" opacity="0.5"/>
  <line x1="${MARGIN.x - 10}" y1="${TOP + 40}" x2="${MARGIN.x - 10}" y2="${BOTTOM - 40}" stroke="${C.ink}" stroke-width="3" opacity="0.15"/>
  ${left}
  ${right}
  <rect x="${WORD.x - 6}" y="${WORD.y - 8}" width="${WORD.w + 12}" height="29" rx="9" fill="${C.steel}"/>
  <path d="M ${WORD.x + WORD.w + 6} ${WORD.y + 6} C ${MARGIN.x - 30} ${WORD.y + 6}, ${MARGIN.x - 30} ${NOTE.y + 40}, ${NOTE.x} ${NOTE.y + 40}" fill="none" stroke="${C.goldDeep}" stroke-width="7" stroke-linecap="round"/>
  <rect x="${NOTE.x}" y="${NOTE.y}" width="${NOTE.w}" height="${NOTE.h}" rx="12" fill="${C.gold}" stroke="${C.goldEdge}" stroke-width="4"/>
  ${bar(NOTE.x + 14, NOTE.y + 26, NOTE.w - 28, 0.5)}
  ${bar(NOTE.x + 14, NOTE.y + 52, NOTE.w - 40, 0.32)}
  ${bar(NOTE.x + 14, NOTE.y + 78, NOTE.w - 50, 0.32)}
`;

// The lens: over the margin note, on top of everything, showing the margin enlarged.
const LENS = { cx: NOTE.x + NOTE.w / 2, cy: NOTE.y + NOTE.h / 2, r: 138 };
const ZOOM = 1.55;
const EXIT = { x: 430, y: 1024 };
const dx = EXIT.x - LENS.cx, dy = EXIT.y - LENS.cy, len = Math.hypot(dx, dy);
const ux = dx / len, uy = dy / len;
const at = (d) => ({ x: LENS.cx + ux * d, y: LENS.cy + uy * d });
const collarFrom = at(LENS.r + 6), collarTo = at(LENS.r + 52), handleEnd = at(len + 80);
const angle = (Math.atan2(uy, ux) * 180) / Math.PI;

// The DunneCorp tile (ui.md §1, icons.md): 824 px at a 100 px margin on the 1024 canvas,
// corner radius 185. The drawing keeps its 1024 px coordinates and is scaled onto the tile.
const TILE = { margin: 100, size: 824, radius: 185 };
const SCALE = TILE.size / 1024;
const TILE_RX = Number((TILE.radius / SCALE).toFixed(1));

/** `tile`: on the standard tile, not filling the square as on iOS; `rx`: the frame's corner; `ground`: false for a clear ground; `grey`: tinted. */
const icon = ({ tile = true, rx = tile ? TILE_RX : 0, ground = true, grey = false } = {}) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
  <defs>
    <clipPath id="glass"><circle cx="${LENS.cx}" cy="${LENS.cy}" r="${LENS.r}"/></clipPath>
    <clipPath id="frame"><rect width="1024" height="1024" rx="${rx}"/></clipPath>
    <filter id="grey"><feColorMatrix type="saturate" values="0"/></filter>
    <linearGradient id="ground" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${C.navyTop}"/>
      <stop offset="1" stop-color="${C.navyBottom}"/>
    </linearGradient>
  </defs>
  ${tile ? `<g transform="translate(${TILE.margin} ${TILE.margin}) scale(${SCALE})">
  ` : ""}${ground ? `<rect width="1024" height="1024" rx="${rx}" fill="url(#ground)"/>` : ""}
  <g${grey ? ' filter="url(#grey)"' : ""}>
  ${scene}
  <g clip-path="url(#frame)">
    <line x1="${collarTo.x}" y1="${collarTo.y}" x2="${handleEnd.x}" y2="${handleEnd.y}" stroke="${C.goldEdge}" stroke-width="64" stroke-linecap="round"/>
    <line x1="${collarTo.x}" y1="${collarTo.y}" x2="${handleEnd.x}" y2="${handleEnd.y}" stroke="${C.handle}" stroke-width="44" stroke-linecap="round"/>
    <rect x="-26" y="-34" width="52" height="68" rx="10" fill="${C.goldDeep}" stroke="${C.goldEdge}" stroke-width="6"
      transform="translate(${(collarFrom.x + collarTo.x) / 2} ${(collarFrom.y + collarTo.y) / 2}) rotate(${angle - 90})"/>
    <g clip-path="url(#glass)">
      <circle cx="${LENS.cx}" cy="${LENS.cy}" r="${LENS.r}" fill="${C.navyTop}"/>
      <g transform="translate(${LENS.cx} ${LENS.cy}) scale(${ZOOM}) translate(${-LENS.cx} ${-LENS.cy})">${scene}</g>
    </g>
    <circle cx="${LENS.cx}" cy="${LENS.cy}" r="${LENS.r}" fill="#FFFFFF" fill-opacity="0.12"/>
    <path d="M ${LENS.cx - LENS.r * 0.62} ${LENS.cy - LENS.r * 0.2} A ${LENS.r * 0.66} ${LENS.r * 0.66} 0 0 1 ${LENS.cx - LENS.r * 0.12} ${LENS.cy - LENS.r * 0.64}" fill="none" stroke="#FFFFFF" stroke-opacity="0.55" stroke-width="16" stroke-linecap="round"/>
    <circle cx="${LENS.cx}" cy="${LENS.cy}" r="${LENS.r}" fill="none" stroke="${C.goldEdge}" stroke-width="34"/>
    <circle cx="${LENS.cx}" cy="${LENS.cy}" r="${LENS.r}" fill="none" stroke="${C.gold}" stroke-width="22"/>
  </g>
  </g>${tile ? "\n  </g>" : ""}
</svg>
`;

fs.mkdirSync(path.dirname(OUT), { recursive: true });
const variants = {
  "": icon(),
  "-ios": icon({ tile: false }),
  "-ios-dark": icon({ tile: false, ground: false }),
  "-ios-tinted": icon({ tile: false, ground: false, grey: true }),
};
for (const [name, svg] of Object.entries(variants)) {
  fs.writeFileSync(outFor(name), svg);
  console.log(`wrote ${path.relative(ROOT, outFor(name))}`);
}
