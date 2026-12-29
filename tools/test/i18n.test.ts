// The interface language files (static/i18n/): shipped translations match en.json's keys
// and placeholders, overrides name real keys, the bundle is up to date, every key the UI
// asks for exists, every error code the core sends has words, and the translation tool
// checks answers before saving them.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

import { buildBundle, OUT } from "../i18n/build-i18n.ts";
import { english, languages, overrideLanguages, overrides, aiFile, placeholders, problem, stale } from "../i18n/messages.ts";
import { translate } from "../i18n/translate.ts";
import { ROOT } from "../check-ui-literals.ts";

const en = english();
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");

test("Round 5 ships English, German, French, Spanish and Japanese", () => {
  expect(languages()).toEqual(["de", "es", "fr", "ja"]);
});

test.each(languages())("%s.json has every key of en.json, with the same placeholders", (code) => {
  const messages = aiFile(code).messages;
  expect(Object.keys(messages).sort()).toEqual(Object.keys(en).sort());
  const bad = Object.entries(messages)
    .map(([key, entry]) => [key, problem(en[key] ?? "", entry.text)])
    .filter(([, why]) => why);
  expect(bad).toEqual([]);
});

test.each(languages())("%s.json: report what's stale (English changed since translation)", (code) => {
  const { changed } = stale(code);
  if (changed.length) console.warn(`${code}: retranslate with tools/i18n/translate.ts: ${changed.join(", ")}`);
  expect(Array.isArray(changed)).toBe(true);
});

test("override files only fix keys that exist, and keep their placeholders", () => {
  for (const code of overrideLanguages()) {
    for (const [key, text] of Object.entries(overrides(code))) {
      expect(en, `${code}.override.json: ${key}`).toHaveProperty([key]);
      expect(problem(en[key]!, text), `${code}.override.json: ${key}`).toBe("");
    }
  }
});

test("static/i18n.generated.js is up to date (node tools/i18n/build-i18n.ts)", () => {
  expect(readFileSync(OUT, "utf8")).toBe(buildBundle());
});

test("every key the interface asks for is in en.json", () => {
  const used = new Set<string>();
  for (const file of ["static/index.html", "static/reader.js", "app/splash/splash.js", "app/splash/splash.html"]) {
    const text = read(file);
    for (const m of text.matchAll(/data-i18n="([\w.]+)"/g)) used.add(m[1]!);
    for (const m of text.matchAll(/data-i18n-attr="([^"]+)"/g)) {
      for (const pair of m[1]!.split(";")) used.add(pair.split(":")[1]!.trim());
    }
    for (const m of text.matchAll(/\b(?:t|tH|label)\(\s*"([\w.]+)"/g)) used.add(m[1]!);
  }
  // A plural message is key.one, key.other (static/i18n.js picks by Intl.PluralRules).
  expect([...used].filter((k) => !(k in en) && !(`${k}.other` in en))).toEqual([]);
  expect(used.size).toBeGreaterThan(150);
});

test("every error code the core sends has words in en.json", () => {
  const codes = new Set<string>();
  const scan = (dir: string) => {
    for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name !== "test" && entry.name !== "node") scan(path);
        continue;
      }
      if (!path.endsWith(".ts")) continue;
      const text = read(path);
      // new XError(message, "code", …) and status objects' code: "…"
      for (const m of text.matchAll(/new \w*Error\(([\s\S]*?)\);/g)) {
        for (const c of m[1]!.matchAll(/,\s*"([a-z][A-Za-z]+)"\s*(?:,|$)/g)) codes.add(c[1]!);
      }
      for (const m of text.matchAll(/\bcode: "([a-z][A-Za-z]+)"/g)) codes.add(m[1]!);
    }
  };
  scan("core");
  for (const code of ["noKey", "spendCap", "claudeKeyRejected", "siteStatus", "imageTooBig"]) expect(codes).toContain(code);
  expect([...codes].filter((c) => !(`err.${c}` in en))).toEqual([]);
  for (const hint of ["missing.script", "missing.app", "rejected.script", "rejected.app"]) {
    expect(en).toHaveProperty([`err.hint.${hint}`]);
  }
});

test("the desktop build's marker tag is still in index.html (app/build.mjs)", () => {
  expect(read("static/index.html")).toContain('<script src="/static/i18n.js"></script>');
});

test("placeholders and problems", () => {
  expect(placeholders("{b} and {a}")).toEqual(["a", "b"]);
  expect(problem("Use {engine} now", "Nimm {engine} jetzt")).toBe("");
  expect(problem("Use {engine} now", "Nimm jetzt")).toMatch(/placeholders/);
  expect(problem("Save", "<b>Speichern</b>")).toMatch(/HTML/);
  expect(problem("Save", "x".repeat(200))).toMatch(/too long/);
  expect(problem("Save", "  ")).toBe("empty");
});

test("the translation tool saves only answers that pass the checks", async () => {
  const keys = ["band.back", "home.setupNow", "band.read"];
  let sent = "";
  const call = async (system: string, user: string) => {
    sent = system + user;
    return JSON.stringify({
      translations: [
        { key: "band.back", text: "Zurück" },
        { key: "home.setupNow", text: "Jetzt: {engine}." }, // lost {reason}
        // band.read missing
      ],
    });
  };
  const out = await translate("de", keys, call, "test");
  expect(sent).toContain("German");
  expect(sent).toContain('"band.back": "Back"');
  expect(out.saved).toEqual(["band.back"]);
  expect(out.rejected.map((r) => r.key)).toEqual(["home.setupNow", "band.read"]);
  expect(out.file.messages["band.back"]).toMatchObject({ text: "Zurück" });
  expect(out.file._made_by).toBe("test");
});
