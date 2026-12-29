/**
 * The interface's language files (static/i18n/), read and checked in one place.
 *
 *   en.json              the source: key → English, with {placeholders}
 *   <code>.json          AI translation: { messages: { key: { text, en } } }, where `en`
 *                        is the hash of the English it was made from
 *   <code>.override.json human fixes, key → text; these always win
 *
 * At runtime the layers merge English → AI → override → the device's own edits
 * (static/i18n.js). build-i18n.ts bundles them; translate.ts makes the AI files.
 */

import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const DIR = fileURLToPath(new URL("../../static/i18n/", import.meta.url));

export interface AiEntry {
  text: string;
  /** Hash of the English this was translated from (enHash). */
  en: string;
}

export interface AiFile {
  _about?: string;
  _made_by?: string;
  messages: Record<string, AiEntry>;
}

export type Flat = Record<string, string>;

export const enHash = (english: string): string => createHash("sha256").update(english).digest("hex").slice(0, 12);

const readJson = <T>(path: string): T => JSON.parse(readFileSync(path, "utf8")) as T;

export function english(): Flat {
  return readJson<Flat>(join(DIR, "en.json"));
}

/** The shipped translations, in a stable order (English first is implied). */
export function languages(): string[] {
  return readdirSync(DIR)
    .filter((f) => /^[a-z]{2,3}(-[A-Za-z0-9]+)?\.json$/.test(f) && f !== "en.json")
    .map((f) => f.replace(/\.json$/, ""))
    .sort();
}

export function aiFile(code: string): AiFile {
  const path = join(DIR, `${code}.json`);
  return existsSync(path) ? readJson<AiFile>(path) : { messages: {} };
}

export function overrides(code: string): Flat {
  const path = join(DIR, `${code}.override.json`);
  return existsSync(path) ? readJson<Flat>(path) : {};
}

export function overrideLanguages(): string[] {
  return readdirSync(DIR)
    .filter((f) => f.endsWith(".override.json"))
    .map((f) => f.replace(/\.override\.json$/, ""))
    .sort();
}

export const placeholders = (text: string): string[] => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort();

/** Keys whose English changed since they were translated, or that aren't translated yet. */
export function stale(code: string, en = english()): { changed: string[]; missing: string[] } {
  const ai = aiFile(code).messages;
  const changed: string[] = [];
  const missing: string[] = [];
  for (const [key, text] of Object.entries(en)) {
    const entry = ai[key];
    if (!entry) missing.push(key);
    else if (entry.en !== enHash(text)) changed.push(key);
  }
  return { changed, missing };
}

/**
 * What's wrong with a translated string, or "" if nothing: its placeholders must match
 * the English, it may not contain HTML, and its length must be sensible.
 */
export function problem(englishText: string, text: string): string {
  if (typeof text !== "string" || text.trim() === "") return "empty";
  const want = placeholders(englishText).join(",");
  const got = placeholders(text).join(",");
  if (want !== got) return `placeholders {${got}} instead of {${want}}`;
  if (/<\/?[a-z][^>]*>/i.test(text)) return "contains HTML";
  const limit = Math.max(24, englishText.length * 3);
  if (text.length > limit) return `too long (${text.length} characters for ${englishText.length} in English)`;
  return "";
}
