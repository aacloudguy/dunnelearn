// Language folders and prompts, plus parity with the earlier Python loader (fixtures).
import { readFileSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";

import { discover, LanguageError, OWN_LANGUAGES } from "../languages.ts";
import { annotationJsonSchema, annotationSchema } from "../models.ts";
import { nodeFiles } from "../node/platform.ts";
import { catalog, copyLanguage, parity, ROOT, tmpDir } from "./helpers.ts";

const KINDS_BEFORE = [
  "grammar", "word_order", "case", "etymology", "false_friend", "register", "business",
  "idiom", "compound", "regional", "culture", "spelling", "pronunciation", "agreement",
  "subjunctive", "liaison", "ser_estar", "kanji", "particle", "conjugation", "keigo",
  "counter", "onomatopoeia", "character_voice", "slang", "phrasal_verb",
];

test("shipped languages in picker order", async () => {
  const { languages } = await catalog();
  expect([...languages.keys()]).toEqual(["de", "fr", "es", "ja", "en"]);
  expect(languages.get("ja")!.ruby && languages.get("ja")!.script === "cjk").toBe(true);
  expect(languages.get("de")!.colour).toBe("gender");
  expect(languages.get("ja")!.colour).toBe("politeness");
  expect([...languages.values()].every((l) => l.dir === "ltr")).toBe(true);
});

test("prompt comes from the language folder", async () => {
  const prompt = (await catalog()).systemPrompt("fr");
  expect(prompt).toContain("French (Français)");
  expect(prompt).toContain(readFileSync(join(ROOT, "languages", "fr", "prompt.md"), "utf8").trim());
});

test("schema offers the same kinds as before", async () => {
  const kinds = (await catalog()).noteKinds;
  expect(kinds).toEqual(KINDS_BEFORE);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const kind = (annotationJsonSchema(kinds) as any).$defs.Note.properties.kind;
  expect(kind).toEqual({ enum: KINDS_BEFORE, title: "Kind", type: "string" });
});

test("unknown note kind is rejected", async () => {
  const schema = annotationSchema((await catalog()).noteKinds);
  const note = { n: 1, depth: 1, anchor: "x", title: "t", body: "b" };
  const ann = (kind: string) => ({ source_lang: "tl", sentences: [], notes: [{ ...note, kind }] });
  expect(schema.parse(ann("keigo")).notes[0]!.kind).toBe("keigo");
  expect(schema.safeParse(ann("astrology")).success).toBe(false);
});

test("adding a language is adding a folder", async () => {
  const dir = tmpDir();
  copyLanguage(dir, "de", "de");
  copyLanguage(dir, "fr", "it", { name: "Italian", native: "Italiano", speech: "it-IT", order: "5" });
  const found = await discover(nodeFiles, dir);
  expect([...found.keys()]).toEqual(["de", "it"]);
  expect(found.get("it")!.name).toBe("Italian");
  expect(found.get("it")!.order).toBe(5);
});

describe("bad language files are rejected", () => {
  test.each([
    [{ dir: "rtl" }, "left-to-right"],
    [{ colour: "rainbow" }, "colour"],
    [{ script: "arabic" }, "script"],
    [{ name: "" }, "'name'"],
  ])("%o", async (changes, message) => {
    const dir = tmpDir();
    copyLanguage(dir, "de", "xx", changes);
    await expect(discover(nodeFiles, dir)).rejects.toThrow(LanguageError);
    await expect(discover(nodeFiles, dir)).rejects.toThrow(message);
  });
});

test("folder name must match code", async () => {
  const dir = tmpDir();
  renameSync(copyLanguage(dir, "de", "xx"), join(dir, "yy"));
  await expect(discover(nodeFiles, dir)).rejects.toThrow("does not match");
});

test("English can be learned, by a reader whose own language is another one", async () => {
  const c = await catalog();
  expect(c.language("en").colour).toBe("none");
  const p = c.systemPrompt("en", "de");
  expect(p).toContain("The reader is a German speaker learning English");
  expect(p).toContain("phrasal verb");
  expect(p).not.toContain("This section was written for English speakers");
});

test("missing prompt is rejected", async () => {
  const dir = tmpDir();
  rmSync(join(copyLanguage(dir, "de", "xx"), "prompt.md"));
  await expect(discover(nodeFiles, dir)).rejects.toThrow("prompt.md");
});

describe("parity with Python", () => {
  test("languages load the same", async () => {
    const { languages } = await catalog();
    expect([...languages.values()]).toEqual(parity.languages);
  });

  test("system prompts and the image prompt are identical", async () => {
    const c = await catalog();
    for (const [code, prompt] of Object.entries(parity.system_prompts)) {
      expect(c.systemPrompt(code), code).toBe(prompt);
    }
    expect(c.imagePromptFor()).toBe(parity.image_prompt);
  });
});

describe("the reader's own language", () => {
  test("English gives exactly the prompts Python writes", async () => {
    const c = await catalog();
    for (const code of c.languages.keys()) expect(c.systemPrompt(code, "en")).toBe(c.systemPrompt(code));
    expect(c.systemPrompt("fr")).not.toMatch(/\{(READER|LANG_NOTE)/);
  });

  test("another language is named throughout, and the fields are explained", async () => {
    const c = await catalog();
    const p = c.systemPrompt("fr", "de");
    expect(p).toContain("The reader is a German speaker learning French");
    expect(p).toContain("faithful, natural German rendering");
    expect(p).toContain('goes in the fields named "en"');
    expect(p).toContain("the `form` and `case` descriptions");
    expect(p).toContain("compare it with German instead");
    expect(p).not.toContain("English speaker learning");
    expect(c.systemPrompt("fr", "it")).toContain("an Italian speaker");
    expect(c.systemPrompt("fr", "uk")).toContain("a Ukrainian speaker");
  });

  test("study and image prompts follow it too, with no placeholder left", async () => {
    const c = await catalog();
    for (const own of Object.keys(OWN_LANGUAGES)) {
      for (const task of ["questions", "recall"] as const) {
        const p = c.studyPrompt(task, "es", own);
        if (p) expect(p).not.toMatch(/\{[A-Z_]+\}/);
      }
      expect(c.systemPrompt("ja", own)).not.toMatch(/\{[A-Z_]+\}/);
      expect(c.imagePromptFor(own)).not.toMatch(/\{[A-Z_]+\}/);
    }
    expect(c.studyPrompt("recall", "es", "de")).toContain("one short German sentence");
    expect(c.studyPrompt("recall", "es", "de")).toContain("(what the page says, in German)");
    expect(c.studyPrompt("recall", "es")).toContain("(what the page says)");
    expect(c.imagePromptFor("de")).toContain("title for the image in German");
  });
});
