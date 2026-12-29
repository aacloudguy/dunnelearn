// The DunneCorp UI standard's gates, run by npm test: contrast, literals, tokens up to date,
// every note kind coloured, every token the UI uses defined in every look, font hashes.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

import { Catalog } from "../../core/languages.ts";
import { nodeFiles } from "../../core/node/platform.ts";
import { checkContrast, LOOK_NAMES, loadAllowlist, resolve, TOKENS } from "../check-contrast.ts";
import { checkLiterals, ROOT } from "../check-ui-literals.ts";
import { buildCss } from "../tokens/build-tokens.ts";
import { HUES } from "../tokens/looks.ts";

const read = (path: string) => readFileSync(join(ROOT, path), "utf8");
const tokens = () => readFileSync(TOKENS, "utf8");

test("every colour pair passes its contrast bar in every look, with and without contrast on", () => {
  const { failures, stale } = checkContrast(tokens(), loadAllowlist());
  const fmt = (f: { look: string; more: boolean; fg: string; bg: string; ratio: number; need: number }) =>
    `${f.look}${f.more ? "+contrast" : ""}: --${f.fg} on --${f.bg} ${f.ratio.toFixed(2)}:1 < ${f.need}:1`;
  expect(failures.map(fmt)).toEqual([]);
  expect(stale).toEqual([]);
});

test("static/tokens.css is what tools/tokens/build-tokens.ts makes (run it after editing looks.ts)", () => {
  expect(tokens()).toBe(buildCss());
});

test("no colour literals, CSS upper-casing or remote assets in the UI's files", () => {
  expect(checkLiterals().map((f) => `${f.file}:${f.line} ${f.rule} (${f.text})`)).toEqual([]);
});

test("every note kind a language can use has a colour", async () => {
  const catalog = await Catalog.load(nodeFiles, ROOT);
  const missing = catalog.noteKinds.filter((k) => !(`k-${k}` in HUES));
  expect(missing).toEqual([]);
});

test("every token the UI reads is defined in every look", () => {
  const used = new Set<string>();
  for (const file of ["static/reader.css", "app/splash/splash.css", "static/reader.js", "static/index.html"]) {
    for (const m of read(file).matchAll(/var\(--([\w-]+)/g)) used.add(m[1]!);
  }
  // Custom properties the components set themselves (per row, per note).
  const local = new Set([...read("static/reader.css").matchAll(/(?:^|[;{\s])--([\w-]+)\s*:/g)].map((m) => m[1]!));
  local.add("kc").add("depth");
  // Column widths the reader dragged, set on <body> by reader.js (applyColumns).
  local.add("grid-beside").add("grid-under");
  // A popover's room below the band, set by reader.js (keepOnScreen).
  local.add("pop-max-h");
  // Dynamic names: `var(--k-${kind})` in reader.js.
  used.delete("k-");
  for (const look of LOOK_NAMES) {
    for (const more of [false, true]) {
      const defined = resolve(tokens(), look, more);
      const missing = [...used].filter((name) => !(name in defined) && !local.has(name));
      expect(missing, `${look}${more ? " (contrast on)" : ""}`).toEqual([]);
    }
  }
});

test("bundled fonts match the hashes in static/fonts/SOURCES.md", () => {
  const sources = read("static/fonts/SOURCES.md");
  const fonts = readdirSync(join(ROOT, "static/fonts")).filter((f) => f.endsWith(".woff2"));
  expect(fonts.length).toBeGreaterThan(0);
  for (const font of fonts) {
    const hash = createHash("sha256").update(readFileSync(join(ROOT, "static/fonts", font))).digest("hex");
    expect(sources, font).toContain(`| ${font} |`);
    expect(sources, font).toContain(hash);
  }
  for (const licence of ["OFL-Manrope.txt", "OFL-Inter.txt", "OFL-Montserrat.txt", "OFL-Literata.txt"]) {
    expect(read(`static/fonts/${licence}`)).toContain("SIL Open Font License");
  }
});

// ESLint skips static/ (plain browser scripts), so a duplicate `let` or a typo there would
// only show up as a blank page. Parse each script, as a browser would.
test("the UI's scripts parse", () => {
  for (const file of readdirSync(join(ROOT, "static")).filter((f) => f.endsWith(".js"))) {
    const result = spawnSync(process.execPath, ["--check", join(ROOT, "static", file)], { encoding: "utf8" });
    expect(result.stderr, file).toBe("");
  }
});
