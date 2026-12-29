/* Furigana alignment: put the reading over the kanji part of a word only.
 *   食べる / たべる  → [食|た] べる
 *   お茶 / おちゃ    → お [茶|ちゃ]
 *   東京 / とうきょう → [東京|とうきょう]
 * Works in the browser (window.Furigana) and in Node (require) for tests.
 */
(function (root) {
  "use strict";
  const KANJI = /[㐀-䶿一-鿿豈-﫿々〆ヶ]/;

  function toHiragana(s) {
    return String(s || "").replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
  }

  function hasKanji(s) {
    return KANJI.test(String(s || ""));
  }

  /** Split `surface` into parts; parts with a non-empty `rt` get furigana. */
  function splitRuby(surface, reading) {
    surface = String(surface || "");
    if (!surface || !reading || !hasKanji(surface)) return [{ text: surface, rt: "" }];
    let s = surface;
    let r = toHiragana(reading);
    let pre = "";
    let post = "";
    // Peel off kana that the surface and reading share at the start and the end.
    while (s && r && !KANJI.test(s[0]) && toHiragana(s[0]) === r[0]) {
      pre += s[0]; s = s.slice(1); r = r.slice(1);
    }
    while (s && r && !KANJI.test(s[s.length - 1]) && toHiragana(s[s.length - 1]) === r[r.length - 1]) {
      post = s[s.length - 1] + post; s = s.slice(0, -1); r = r.slice(0, -1);
    }
    if (!s || !r) return [{ text: surface, rt: toHiragana(reading) }]; // couldn't align: whole word
    const parts = [];
    if (pre) parts.push({ text: pre, rt: "" });
    parts.push({ text: s, rt: r });
    if (post) parts.push({ text: post, rt: "" });
    return parts;
  }

  const api = { splitRuby, hasKanji, toHiragana };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Furigana = api;
})(typeof self !== "undefined" ? self : this);
