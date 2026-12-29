/**
 * The contrast gate (DunneCorp UI standard §11). Parses static/tokens.css, resolves every
 * look with and without contrast on (following var() chains through the primitives), and
 * checks each foreground/background pair: text 4.5:1 (7:1 with contrast on), UI parts and
 * focus rings 3:1. A pair may fail only with an entry in tools/contrast-allowlist.json,
 * which docs/ACCESSIBILITY.md explains; an entry that no longer fails is itself an error.
 *
 * Run: node tools/check-contrast.ts [--verbose]. npm test runs it (tools/test/ui-gates.test.ts).
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { contrast, parseHex } from "./tokens/colour.ts";
import { HUES } from "./tokens/looks.ts";

export const TOKENS = fileURLToPath(new URL("../static/tokens.css", import.meta.url));
export const ALLOWLIST = fileURLToPath(new URL("./contrast-allowlist.json", import.meta.url));
export const LOOK_NAMES = ["paper", "day", "night", "sepia"] as const;

type Kind = "text" | "ui";
type Pair = [fg: string, bg: string, kind: Kind];

const GROUNDS = ["bg", "surface", "panel", "subtle"];
const CONTENT = Object.keys(HUES);
const TEXT_ON_GROUNDS = ["ink", "ink-muted", "accent", "accent-ink", "ok", "warn", "err", ...CONTENT];

export const PAIRS: Pair[] = [
  ...TEXT_ON_GROUNDS.flatMap((fg) => GROUNDS.map((bg): Pair => [fg, bg, "text"])),
  // Reading text on its washes and highlights.
  ...["hl", "accent-wash", "select-wash", "orig-wash", "speak-wash", "well", "tile-top", "tile-bottom"].map((bg): Pair => ["ink", bg, "text"]),
  ["ink-muted", "hl", "text"],
  ["ink-muted", "select-wash", "text"],
  ["ink-muted", "well", "text"],
  ["select-ink", "select-wash", "text"],
  ["trust-ink", "trust-bg", "text"],
  ["on-accent", "accent", "text"],
  ["on-status", "ok", "text"],
  ["on-status", "warn", "text"],
  ["on-status", "err", "text"],
  ["btn-main-text", "btn-main-top", "text"],
  ["btn-main-text", "btn-main-bottom", "text"],
  // A note's number on its coloured dot.
  ...CONTENT.map((c): Pair => ["on-kind", c, "text"]),
  ["on-kind", "accent", "text"],
  // The navy band.
  ["chrome-text", "chrome", "text"],
  ["chrome-text", "chrome-hover", "text"],
  ["chrome-text", "chrome-field", "text"],
  ["chrome-muted", "chrome", "text"],
  ["chrome-muted", "chrome-field", "text"],
  ["chrome-accent", "chrome", "text"],
  ["chrome-accent", "chrome-field", "text"],
  ["chrome-err", "chrome", "text"],
  ["chrome-err", "chrome-field", "text"],
  ["chrome-main-text", "chrome-main-top", "text"],
  ["chrome-main-text", "chrome-main-bottom", "text"],
  ["chrome-main-bottom", "chrome", "ui"],
  ["chrome-focus", "chrome", "ui"],
  ["chrome-focus", "chrome-hover", "ui"],
  ["chrome-focus", "chrome-field", "ui"],
  // Outlines, focus, selection.
  ...[...GROUNDS, "well"].map((bg): Pair => ["line-strong", bg, "ui"]),
  ...[...GROUNDS, "well", "hl", "select-wash", "accent-wash"].map((bg): Pair => ["focus", bg, "ui"]),
  ...GROUNDS.map((bg): Pair => ["accent", bg, "ui"]),
  ["select-bar", "select-wash", "ui"],
  ["select-bar", "surface", "ui"],
];

export interface Failure {
  look: string;
  more: boolean;
  fg: string;
  bg: string;
  ratio: number;
  need: number;
}

interface AllowEntry {
  look: string;
  more: boolean;
  fg: string;
  bg: string;
  reason: string;
}

/** The rule blocks of a stylesheet, in order: [selector parts, declarations]. */
export function parseBlocks(css: string): [string[], Record<string, string>][] {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const out: [string[], Record<string, string>][] = [];
  for (const m of clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = m[1]!.split(",").map((s) => s.replace(/\s+/g, "").replace(/'/g, '"'));
    const decls: Record<string, string> = {};
    for (const d of m[2]!.split(";")) {
      const i = d.indexOf(":");
      const name = d.slice(0, i).trim();
      if (i > 0 && name.startsWith("--")) decls[name.slice(2)] = d.slice(i + 1).trim();
    }
    out.push([selectors, decls]);
  }
  return out;
}

/** Every custom property that applies to <html data-theme=look [data-contrast=more]>. */
export function resolve(css: string, look: string, more: boolean): Record<string, string> {
  const own = [`[data-theme="${look}"]`, ...(more ? [`[data-theme="${look}"][data-contrast="more"]`] : [])];
  const merged: Record<string, string> = {};
  for (const [selectors, decls] of parseBlocks(css)) {
    if (selectors.some((s) => s === ":root" || own.includes(s))) Object.assign(merged, decls);
  }
  const value = (name: string, depth = 0): string => {
    const v = merged[name];
    if (v === undefined) throw new Error(`--${name} is not defined for ${look}${more ? " (contrast on)" : ""}`);
    const ref = /^var\(--([\w-]+)\)$/.exec(v);
    if (ref && depth < 10) return value(ref[1]!, depth + 1);
    return v;
  };
  return Object.fromEntries(Object.keys(merged).map((k) => [k, value(k)]));
}

export function checkContrast(css: string, allow: AllowEntry[] = []) {
  const failures: Failure[] = [];
  const allowed: Failure[] = [];
  const results: (Failure & { pass: boolean })[] = [];
  for (const look of LOOK_NAMES) {
    for (const more of [false, true]) {
      const t = resolve(css, look, more);
      for (const [fg, bg, kind] of PAIRS) {
        const a = parseHex(t[fg] ?? "");
        const b = parseHex(t[bg] ?? "");
        if (!a || !b) throw new Error(`${look}${more ? "+contrast" : ""}: --${fg} or --${bg} is not a #rrggbb colour`);
        const need = kind === "ui" ? 3 : more ? 7 : 4.5;
        const ratio = contrast(a, b);
        const row = { look, more, fg, bg, ratio, need };
        results.push({ ...row, pass: ratio >= need });
        if (ratio >= need) continue;
        const ok = allow.some((e) => e.look === look && e.more === more && e.fg === fg && e.bg === bg);
        (ok ? allowed : failures).push(row);
      }
    }
  }
  const stale = allow.filter(
    (e) => !allowed.some((f) => f.look === e.look && f.more === e.more && f.fg === e.fg && f.bg === e.bg),
  );
  return { failures, stale, results };
}

export function loadAllowlist(): AllowEntry[] {
  return (JSON.parse(readFileSync(ALLOWLIST, "utf8")) as { entries: AllowEntry[] }).entries;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { failures, stale, results } = checkContrast(readFileSync(TOKENS, "utf8"), loadAllowlist());
  const fmt = (f: Failure) => `${f.look}${f.more ? "+contrast" : ""}: --${f.fg} on --${f.bg} ${f.ratio.toFixed(2)}:1 (needs ${f.need}:1)`;
  if (process.argv.includes("--verbose")) for (const r of results) console.log(`${r.pass ? "ok  " : "FAIL"} ${fmt(r)}`);
  for (const f of failures) console.error(`FAIL ${fmt(f)}`);
  for (const e of stale) console.error(`STALE allowlist entry (no longer fails): ${e.look} --${e.fg} on --${e.bg}`);
  console.log(`${results.length} pairs checked, ${failures.length} failing, ${stale.length} stale allowlist entries.`);
  process.exit(failures.length || stale.length ? 1 : 0);
}
