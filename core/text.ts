/** Small text helpers that make the TS core behave exactly like the Python one. */

import { decodeHTML } from "entities";

/**
 * Exactly the characters Python's `str.isspace()` accepts. JS's `\s` differs: it includes
 * U+FEFF and leaves out U+001C–U+001F and U+0085. Use `[${PY_SPACE}]` where Python had `\s`.
 */
export const PY_SPACE =
  "\\t\\n\\v\\f\\r\\x1c-\\x20\\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000";
const PY_STRIP = new RegExp(`^[${PY_SPACE}]+|[${PY_SPACE}]+$`, "gu");

/** Python's `str.strip()`. */
export function pyStrip(text: string): string {
  return text.replace(PY_STRIP, "");
}

/** Python's `len()` on a str: code points, not UTF-16 units. */
export function cpLen(text: string): number {
  let n = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c < 0xd800 || c > 0xdbff) n++; // a high surrogate starts a pair: count the pair once
  }
  return n;
}

/** Python's `text[:n]`. */
export function cpSlice(text: string, n: number): string {
  if (text.length <= n) return text;
  return Array.from(text).slice(0, n).join("");
}

/** Python's `html.unescape` (HTML5 character references). */
export function unescape(text: string): string {
  return decodeHTML(text);
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
