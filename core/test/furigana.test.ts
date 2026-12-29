// Ported from tests/js/furigana.test.cjs. static/furigana.js is a browser script, so it is
// run here with a stand-in `module` object rather than imported.
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

type Part = { text: string; rt: string };
type Furigana = {
  splitRuby(surface: string, reading: string): Part[];
  toHiragana(s: string): string;
};

const src = readFileSync(new URL("../../static/furigana.js", import.meta.url), "utf8");
const mod = { exports: {} as Furigana };
new Function("module", src)(mod);
const { splitRuby, toHiragana } = mod.exports;

const ruby = (surface: string, reading: string) =>
  splitRuby(surface, reading).map((p) => (p.rt ? `[${p.text}|${p.rt}]` : p.text)).join("");

test("reading goes over the kanji only, not the kana ending", () => {
  expect(ruby("食べる", "たべる")).toBe("[食|た]べる");
  expect(ruby("食べた", "タベタ")).toBe("[食|た]べた"); // katakana reading is accepted
});

test("kana prefix stays outside the ruby", () => {
  expect(ruby("お茶", "おちゃ")).toBe("お[茶|ちゃ]");
});

test("all-kanji words get one ruby over the whole word", () => {
  expect(ruby("東京", "とうきょう")).toBe("[東京|とうきょう]");
});

test("kana-only words get no furigana", () => {
  expect(ruby("ひらがな", "ひらがな")).toBe("ひらがな");
  expect(ruby("ドキドキ", "どきどき")).toBe("ドキドキ");
});

test("missing reading or mismatched kana falls back safely", () => {
  expect(ruby("漢字", "")).toBe("漢字");
  expect(ruby("見る", "みる")).toBe("[見|み]る");
  expect(ruby("取り扱い", "とりあつかい")).toBe("[取り扱|とりあつか]い");
});

test("toHiragana converts katakana", () => {
  expect(toHiragana("カタカナ")).toBe("かたかな");
});
