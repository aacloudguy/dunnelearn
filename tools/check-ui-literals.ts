/**
 * The literals gate (DunneCorp UI standard §2, §1, §7): component code reads semantic
 * tokens only. In the UI's files it forbids colour literals (hex, rgb(), hsl()) outside
 * static/tokens.css, CSS text-transform upper-casing (it gets Turkish i/İ wrong), and
 * fonts or icons loaded from the network.
 *
 * Run: node tools/check-ui-literals.ts. npm test runs it (tools/test/ui-gates.test.ts).
 */

import { readdirSync, readFileSync } from "node:fs";
import { extname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("..", import.meta.url));

/** The UI's own files. tokens.css is where colours live; vendored files have their own rules. */
export const SCANNED_DIRS = ["static", "app/splash"];
export const EXEMPT = new Set(["static/tokens.css", "static/icons.generated.js"]);

const COLOUR_IN_CSS = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?)\(/gi;
// In JS and HTML only colours inside style text count ("#settings" is a selector, "#/" a route).
const COLOUR_IN_STYLE =
  /(?:color|background(?:-color)?|border(?:-[a-z]+)?|fill|stroke|outline|box-shadow|text-shadow)\s*:\s*[^;"'`<>]*?(?:#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?)\()/gi;
const UPPERCASE = /text-transform\s*:\s*uppercase/gi;
const REMOTE = /url\(\s*["']?https?:|@import\s+(?:url\()?["']?https?:|<link[^>]+href=["']https?:/gi;

export interface Finding {
  file: string;
  line: number;
  rule: string;
  text: string;
}

function files(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...files(path));
    else if ([".css", ".js", ".html"].includes(extname(entry.name))) out.push(path);
  }
  return out;
}

export function checkLiterals(): Finding[] {
  const findings: Finding[] = [];
  for (const file of SCANNED_DIRS.flatMap(files)) {
    const rel = relative(ROOT, join(ROOT, file)).split(sep).join("/");
    if (EXEMPT.has(rel)) continue;
    const css = extname(file) === ".css";
    const text = readFileSync(join(ROOT, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " "));
    const rules: [string, RegExp][] = [
      ["colour literal: use a token from static/tokens.css", css ? COLOUR_IN_CSS : COLOUR_IN_STYLE],
      ["text-transform: uppercase: upper-case in code (toLocaleUpperCase)", UPPERCASE],
      ["remote font, style or icon: bundle it", REMOTE],
    ];
    text.split("\n").forEach((line, i) => {
      for (const [rule, re] of rules) {
        for (const m of line.matchAll(re)) findings.push({ file: rel, line: i + 1, rule, text: m[0] });
      }
    });
  }
  return findings;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const found = checkLiterals();
  for (const f of found) console.error(`${f.file}:${f.line}: ${f.rule} (${f.text})`);
  console.log(found.length ? `${found.length} problem(s).` : "No literals found.");
  process.exit(found.length ? 1 : 0);
}
