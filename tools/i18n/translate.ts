/**
 * Makes the AI translations of the interface (static/i18n/<code>.json), for developers.
 *
 *   node tools/i18n/translate.ts de          # only new or changed English keys
 *   node tools/i18n/translate.ts de --all    # everything again
 *   node tools/i18n/translate.ts de --dry    # list what would be sent, send nothing
 *   node tools/i18n/translate.ts de --engine gemini
 *
 * It goes through the TypeScript core like study mode does (Engine.structured, with the
 * prompt prompts/ui-translate.md), so the engine's key comes from the environment
 * (ANTHROPIC_API_KEY / GEMINI_API_KEY, as dev/run.sh sets them) and the spending counts
 * toward the monthly cap of the database in config.toml (or DUNNELEARN_CONFIG_OVERLAY).
 * Every answer is checked (placeholders kept, no HTML, a sensible length) before it's
 * saved. It never touches the override files: human fixes always win at runtime.
 * Then run node tools/i18n/build-i18n.ts.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { z } from "zod";

import { Catalog } from "../../core/languages.ts";
import { nodePlatform } from "../../core/node/platform.ts";
import { loadSettings } from "../../core/config.ts";
import { Store } from "../../core/store.ts";
import type { EngineContext } from "../../core/engines/index.ts";
import { Router } from "../../core/router.ts";
import { aiFile, type AiFile, DIR, english, enHash, type Flat, overrides, problem, stale } from "./messages.ts";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const PROMPT = join(ROOT, "prompts", "ui-translate.md");
const BATCH = 60;

/** One structured call: system prompt, user message, JSON schema → the raw answer. */
export type Call = (system: string, user: string, schema: Record<string, unknown>) => Promise<string>;

const answerSchema = z.object({ translations: z.array(z.object({ key: z.string(), text: z.string() })) });
export const ANSWER_JSON_SCHEMA = {
  type: "object",
  properties: {
    translations: {
      type: "array",
      items: {
        type: "object",
        properties: { key: { type: "string" }, text: { type: "string" } },
        required: ["key", "text"],
        additionalProperties: false,
      },
    },
  },
  required: ["translations"],
  additionalProperties: false,
};

export function systemPrompt(code: string): string {
  const name = (inLang: string) => new Intl.DisplayNames([inLang], { type: "language" }).of(code) ?? code;
  return readFileSync(PROMPT, "utf8").replaceAll("{LANG}", name("en")).replaceAll("{NATIVE}", name(code));
}

/** Short labels already in use, so a new string reuses their terms. */
function glossary(shown: Flat, en: Flat, skip: Set<string>): Flat {
  const out: Flat = {};
  for (const [key, text] of Object.entries(shown)) {
    if (!skip.has(key) && (en[key] ?? "").length <= 32 && Object.keys(out).length < 80) out[key] = `${en[key]} → ${text}`;
  }
  return out;
}

export interface Outcome {
  file: AiFile;
  saved: string[];
  rejected: { key: string; why: string }[];
}

/** Translate `keys` into `code` with `call`; returns the new AI file (nothing is written). */
export async function translate(code: string, keys: string[], call: Call, label: string): Promise<Outcome> {
  const en = english();
  const file = aiFile(code);
  const messages = { ...file.messages };
  const shown: Flat = {
    ...Object.fromEntries(Object.entries(messages).map(([k, v]) => [k, v.text])),
    ...overrides(code),
  };
  const saved: string[] = [];
  const rejected: { key: string; why: string }[] = [];
  const system = systemPrompt(code);
  for (let i = 0; i < keys.length; i += BATCH) {
    const batch = keys.slice(i, i + BATCH);
    const wanted = Object.fromEntries(batch.map((k) => [k, en[k]!]));
    const user =
      `Existing wording (English → ${code}):\n${JSON.stringify(glossary(shown, en, new Set(batch)), null, 1)}\n\n` +
      `Translate these:\n${JSON.stringify(wanted, null, 1)}`;
    const raw = await call(system, user, ANSWER_JSON_SCHEMA);
    const answer = answerSchema.parse(JSON.parse(raw.replace(/^\s*```(?:json)?|```\s*$/g, "")));
    const got = new Map(answer.translations.map((t) => [t.key, t.text]));
    for (const key of batch) {
      const text = got.get(key);
      const why = text === undefined ? "missing from the answer" : problem(en[key]!, text);
      if (why) {
        rejected.push({ key, why });
        continue;
      }
      messages[key] = { text: text!, en: enHash(en[key]!) };
      saved.push(key);
    }
  }
  // Keys in English order; keys English no longer has are dropped.
  const ordered = Object.fromEntries(Object.keys(en).filter((k) => k in messages).map((k) => [k, messages[k]!]));
  return {
    file: {
      _about: `AI translation of en.json. Don't edit it: put fixes in ${code}.override.json, which always wins. ` +
        `Remake with: node tools/i18n/translate.ts ${code}`,
      _made_by: label,
      messages: ordered,
    },
    saved,
    rejected,
  };
}

async function main(argv: string[]): Promise<number> {
  const code = argv.find((a) => !a.startsWith("--"));
  const flag = (name: string) => argv.includes(`--${name}`);
  const option = (name: string) => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  if (!code || code === "en" || !/^[a-z]{2,3}$/.test(code)) {
    console.error("usage: node tools/i18n/translate.ts <code> [--all] [--dry] [--engine claude|gemini|ollama]");
    return 2;
  }
  const en = english();
  const { changed, missing } = stale(code, en);
  const keys = flag("all") ? Object.keys(en) : [...missing, ...changed];
  console.log(`${code}: ${keys.length} to translate (${missing.length} new, ${changed.length} changed)`);
  if (flag("dry") || keys.length === 0) {
    if (keys.length) console.log(keys.join("\n"));
    return 0;
  }

  const platform = nodePlatform();
  const catalog = await Catalog.load(platform.files, ROOT);
  const settings = await loadSettings(platform.files, join(ROOT, "config.toml"), catalog, {
    overlay: process.env.DUNNELEARN_CONFIG_OVERLAY,
    env: (n) => process.env[n],
  });
  const store = await Store.open(await platform.openDb(settings.dbPath), catalog.noteKinds);
  const ctx: EngineContext = { settings, store, catalog, platform };
  const router = new Router(ctx);
  try {
    const name = option("engine") ?? (await router.engineName());
    const engine = router.engines.get(name);
    if (!engine?.structured) throw new Error(`no engine '${name}' that can do structured calls`);
    const status = await engine.status();
    if (!status.ready) throw new Error(`${engine.label} isn't ready: ${status.reason}`);
    const call: Call = (s, u, schema) => engine.structured!(s, u, schema);
    const out = await translate(code, keys, call, `${engine.label} (${engine.model})`);
    writeFileSync(join(DIR, `${code}.json`), `${JSON.stringify(out.file, null, 2)}\n`);
    console.log(`saved ${out.saved.length} to static/i18n/${code}.json`);
    for (const r of out.rejected) console.warn(`  not saved: ${r.key}: ${r.why}`);
    console.log("now run: node tools/i18n/build-i18n.ts");
    return out.rejected.length ? 1 : 0;
  } finally {
    await store.close();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main(process.argv.slice(2)).then(
    (status) => process.exit(status),
    (exc: unknown) => {
      console.error(String(exc instanceof Error ? exc.message : exc));
      process.exit(1);
    },
  );
}
