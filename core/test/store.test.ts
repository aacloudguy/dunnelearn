// Storage, plus reading a database the earlier Python app wrote.
import { copyFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, test } from "vitest";

import { annotationSchema, type Annotation, type Page } from "../models.ts";
import { openNodeDb } from "../node/platform.ts";
import {
  annotationKey, currentMonth, languageKey, pyStrip, Store,
} from "../store.ts";
import { catalog, LEGACY_SAMPLE, parity, SAMPLE, tmpDir } from "./helpers.ts";

async function openStore(path = join(tmpDir(), "t.sqlite3")): Promise<Store> {
  return Store.open(await openNodeDb(path), (await catalog()).noteKinds);
}
const sample = async () =>
  annotationSchema((await catalog()).noteKinds).parse(SAMPLE) as Annotation;

test("annotation roundtrip", async () => {
  const store = await openStore();
  const key = await annotationKey("Wir unterschreiben morgen den Vertrag.", "v1");
  expect(await store.getAnnotation(key)).toBeNull();
  await store.putAnnotation(key, await sample(), "claude", "m");
  expect(await store.getAnnotation(key)).toEqual({
    annotation: await sample(), engine: "claude", model: "m",
  });
});

test("annotation key depends on version and ignores whitespace", async () => {
  expect(await annotationKey(" Hallo ", "v1")).toBe(await annotationKey("Hallo", "v1"));
  expect(await annotationKey("Hallo", "v1")).not.toBe(await annotationKey("Hallo", "v2"));
});

test("page cache expiry", async () => {
  const store = await openStore();
  const page: Page = {
    url: "https://x.de", title: "T", site: "x.de", lang: "de", is_index: false, image: "",
    blocks: [{ id: 0, kind: "para", text: "Hallo Welt", lang: "de", href: "", meta: "", depth: 0 }],
  };
  await store.putPage(page);
  expect(await store.getPage("https://x.de", 60)).toEqual(page);
  expect(await store.getPage("https://x.de", -1)).toBeNull();
});

test("seen counts are per language", async () => {
  const store = await openStore();
  expect(await store.logSeen("de", "der Vertrag", "contract", "m", "noun", "…")).toBe(1);
  expect(await store.logSeen("de", "der Vertrag", "contract", "m", "noun", "…")).toBe(2);
  expect(await store.logSeen("fr", "le contrat", "contract", "m", "noun", "…")).toBe(1);
  expect(await store.seenCounts("de")).toEqual({ "der Vertrag": 2 });
  expect(await store.seenCounts("fr")).toEqual({ "le contrat": 1 });
  expect(await store.seenCounts("ja")).toEqual({});
  expect((await store.seenWords("de"))[0]!.lemma).toBe("der Vertrag");
});

test("v1 word list migrates to German", async () => {
  const path = join(tmpDir(), "old.sqlite3");
  const con = new DatabaseSync(path);
  con.exec(`CREATE TABLE seen (lemma TEXT PRIMARY KEY, gloss TEXT, gender TEXT, pos TEXT,
      count INTEGER NOT NULL DEFAULT 0, first_seen REAL, last_seen REAL, example TEXT);
    INSERT INTO seen VALUES ('der Termin', 'appointment', 'm', 'noun', 5, 1, 2, 'x');`);
  con.close();
  const store = await openStore(path);
  expect(await store.seenCounts("de")).toEqual({ "der Termin": 5 });
  expect(await store.logSeen("de", "der Termin", "appointment", "m", "noun", "y")).toBe(6);
  expect(await store.logSeen("es", "el término", "term", "m", "noun", "z")).toBe(1);
});

test("language key is versioned for every language and level", async () => {
  const text = "Wir unterschreiben morgen den Vertrag.";
  expect(await languageKey(text, "de", "returning")).toBe(await annotationKey(text, "v3:de:returning"));
  // English readers keep their keys; another reader's language gets its own.
  expect(await languageKey(text, "de", "returning", "en")).toBe(await annotationKey(text, "v3:de:returning"));
  expect(await languageKey(text, "fr", "returning", "de")).toBe(await annotationKey(text, "v3:fr:returning:de"));
  expect(await languageKey(text, "de", "returning")).not.toBe(await annotationKey(text, "v1"));
  const keys = new Set<string>();
  for (const lang of ["de", "fr", "es", "ja"]) {
    for (const level of ["beginner", "intermediate", "returning", "advanced"]) {
      keys.add(await languageKey(text, lang, level));
    }
  }
  expect(keys.size).toBe(16);
});

test("legacy annotation loads", async () => {
  const store = await openStore();
  const key = await annotationKey("x", "v1");
  await store.db.run("INSERT INTO annotations VALUES (?, 'claude', 'm', ?, 0)", [
    key, JSON.stringify(LEGACY_SAMPLE),
  ]);
  const ann = (await store.getAnnotation(key))!.annotation;
  expect(ann.source_lang).toBe("tl");
  expect(ann.sentences[0]!.tl).toBe("Wir unterschreiben morgen den Vertrag.");
  expect(ann.sentences[0]!.tokens.at(-1)!.reading).toBe("");
});

test("monthly spend", async () => {
  const store = await openStore();
  const rec = { model: "claude-opus-5-5", input_tokens: 100, output_tokens: 200, cache_read: 0, cache_write: 0, usd: 0.5 };
  const october = new Date(Date.UTC(2026, 9, 3));
  const november = new Date(Date.UTC(2026, 10, 3));
  await store.recordSpend(rec, october);
  await store.recordSpend(rec, november);
  await store.recordSpend(rec, november);
  expect(await store.monthSpend(currentMonth(october))).toBe(0.5);
  expect(await store.monthSpend(currentMonth(november))).toBe(1.0);
});

test("settings kv", async () => {
  const store = await openStore();
  expect(await store.getSetting("engine")).toBeNull();
  await store.setSetting("engine", "auto");
  expect(await store.getSetting("engine")).toBe("auto");
});

describe("parity with Python", () => {
  test("cache keys are identical for every language, level and text", async () => {
    for (const c of parity.cache_keys) {
      expect(await languageKey(c.text, c.lang, c.level), JSON.stringify(c)).toBe(c.key);
    }
  });

  test("strip matches Python's str.strip", () => {
    for (const c of parity.strip) expect(pyStrip(c.text), JSON.stringify(c.text)).toBe(c.stripped);
  });

  test("a database written by Python reads back the same", async () => {
    const path = join(tmpDir(), "py.sqlite3");
    copyFileSync(new URL("./fixtures/python-store.sqlite", import.meta.url), path);
    const store = await openStore(path);
    const py = parity.store;
    expect(await languageKey(py.text, "de", "intermediate")).toBe(py.key);
    expect(await store.getAnnotation(py.key)).toEqual({
      annotation: py.annotation, engine: "claude", model: "claude-haiku-5-5",
    });
    expect(await store.getPage(py.page.url, 1e12)).toEqual(py.page);
    expect(await store.getPage("paste:abc", -1)).toEqual(py.paste); // stored pages never expire
    expect(await store.seenCounts("de")).toEqual(py.seen_counts.de);
    expect(await store.seenCounts("ja")).toEqual(py.seen_counts.ja);
    for (const [k, v] of Object.entries(py.settings)) expect(await store.getSetting(k)).toBe(v);
    expect(await store.monthSpend(py.month)).toBeCloseTo(py.month_spend, 10);
    expect(await store.stats()).toEqual(py.stats);
    // And writing into it works next to Python's rows.
    expect(await store.logSeen("de", "der Vertrag", "contract", "m", "noun", "x")).toBe(3);
  });
});
