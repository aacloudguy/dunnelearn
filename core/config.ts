/** Load config.toml into typed settings. */

import type { TurnstileChoice } from "./engines/turnstile.ts";
import { parse as parseToml } from "smol-toml";

import { type Catalog, isLevel, LEVELS } from "./languages.ts";
import { dirname, type Files, isAbsolute, joinPath } from "./platform.ts";

export interface ModelPrice {
  input: number;
  output: number;
  cache_read: number;
  cache_write: number;
}

export interface Bookmark {
  label: string;
  url: string;
}

export interface BookmarkGroup {
  group: string;
  items: Bookmark[];
  /** Target language it's for; "en" = English sources, shown for every language. */
  lang: string;
}

export interface Settings {
  host: string;
  port: number;
  dbPath: string;
  pageCacheMinutes: number;
  engine: string;
  fallback: string;
  concurrency: number;
  maxParagraphChars: number;
  familiarAfter: number;
  monthlyCapUsd: number;
  claudeModel: string;
  claudeEffort: string;
  claudeServerSideFallback: boolean;
  geminiModel: string;
  geminiThinking: string;
  ollamaHost: string;
  ollamaModel: string;
  /** 0 = "auto": chosen from this computer's memory. */
  ollamaNumCtx: number;
  ollamaTimeoutSeconds: number;
  /** Turns through DunneTurnstile, as chosen in ⚙ (core/engines/turnstile.ts); off when missing. */
  turnstile?: TurnstileChoice;
  prices: Record<string, ModelPrice>;
  /** All of config.toml (after the overlay), for plug-ins. */
  raw: Record<string, unknown>;
  userAgent: string;
  fetchTimeoutSeconds: number;
  redditCommentLimit: number;
  maxLinkBlocks: number;
  bookmarks: BookmarkGroup[];
  defaultLang: string;
  levels: Record<string, string>;
  imageMaxMb: number;
}

/** A second TOML file merged over config.toml (local changes, add-on defaults). */
export const OVERLAY_ENV = "DUNNELEARN_CONFIG_OVERLAY";

type Table = Record<string, unknown>;
const isTable = (v: unknown): v is Table =>
  typeof v === "object" && v !== null && !Array.isArray(v) && !(v instanceof Date);

/** Tables merge key by key; any other value in `over` replaces the one in `base`. */
export function merge(base: Table, over: Table): Table {
  const out: Table = { ...base };
  for (const [key, value] of Object.entries(over)) {
    const current = out[key];
    out[key] = isTable(value) && isTable(current) ? merge(current, value) : value;
  }
  return out;
}

function toInt(value: unknown, what: string): number {
  const n = Number(value);
  if (typeof value === "boolean" || !Number.isFinite(n)) {
    throw new TypeError(`${what} must be a number, got ${JSON.stringify(value)}`);
  }
  return Math.trunc(n);
}

function toFloat(value: unknown, what: string): number {
  const n = Number(value);
  if (typeof value === "boolean" || !Number.isFinite(n)) {
    throw new TypeError(`${what} must be a number, got ${JSON.stringify(value)}`);
  }
  return n;
}

/** `[ollama] num_ctx`: a number of tokens, or "auto" (stored as 0). */
export function numCtx(value: unknown): number {
  if (typeof value === "string" && value.trim().toLowerCase() === "auto") return 0;
  const n = toInt(value, "[ollama] num_ctx");
  if (n <= 0) throw new RangeError('[ollama] num_ctx must be a positive number or "auto"');
  return n;
}

/**
 * Rename a database saved under the old name (Lesebrille) to `dbPath`, only when `dbPath`
 * doesn't exist yet, so nothing is ever overwritten. -wal/-shm side files move with it.
 */
export async function carryOverOldDatabase(files: Files, dbPath: string): Promise<boolean> {
  const old = joinPath(dirname(dbPath), "lesebrille.sqlite3");
  if (old === dbPath || (await files.exists(dbPath)) || !(await files.exists(old))) return false;
  for (const suffix of ["", "-wal", "-shm"]) {
    if (await files.exists(old + suffix)) await files.rename(old + suffix, dbPath + suffix);
  }
  return true;
}

export interface LoadOptions {
  /** Path of the overlay file; defaults to $DUNNELEARN_CONFIG_OVERLAY. */
  overlay?: string | undefined;
  env?: (name: string) => string | undefined;
  warn?: (message: string) => void;
}

export async function loadSettings(
  files: Files,
  path: string,
  catalog: Catalog,
  opts: LoadOptions = {},
): Promise<Settings> {
  let raw = parseToml(await files.readText(path)) as Table;
  const overlay = opts.overlay ?? (opts.env?.(OVERLAY_ENV) || undefined);
  if (overlay) raw = merge(raw, parseToml(await files.readText(overlay)) as Table);
  const table = (key: string, from: Table = raw): Table => {
    const v = from[key];
    return isTable(v) ? v : {};
  };
  const get = (t: Table, key: string, fallback: unknown): unknown => (key in t ? t[key] : fallback);

  const server = table("server");
  const storage = table("storage");
  const ann = table("annotation");
  let claude: Table;
  if (isTable(raw.claude)) {
    claude = raw.claude;
  } else if ("api" in raw) {
    // Before the rename, [api] meant Claude's API.
    (opts.warn ?? console.warn)("config.toml: [api] is now [claude]");
    claude = table("api");
  } else {
    claude = {};
  }
  const gemini = table("gemini");
  const ollama = table("ollama");
  const fetch = table("fetch");

  let dbPath = String(get(storage, "db_path", "data/dunnelearn.sqlite3"));
  if (!isAbsolute(dbPath)) dbPath = joinPath(dirname(path), dbPath);

  const priceTable = isTable(raw.prices) && Object.keys(raw.prices).length
    ? raw.prices
    : table("prices", claude);
  const prices: Record<string, ModelPrice> = {};
  for (const [name, values] of Object.entries(priceTable)) {
    const v = (values as unknown[]).map((x) => toFloat(x, `[prices] ${name}`));
    if (v.length !== 4) throw new TypeError(`[prices] ${name} needs 4 numbers`);
    prices[name] = { input: v[0]!, output: v[1]!, cache_read: v[2]!, cache_write: v[3]! };
  }

  // "api" was the old name for Claude's API. Engines that aren't installed are resolved
  // by the Router, which falls back to "claude".
  let engine = String(get(ann, "engine", "claude"));
  if (engine === "api") engine = "claude";

  const bookmarks: BookmarkGroup[] = (Array.isArray(raw.bookmarks) ? raw.bookmarks : []).map(
    (g: Table) => ({
      group: String(g.group),
      items: ((g.items as Table[] | undefined) ?? []).map((i) => ({
        label: String(i.label),
        url: String(i.url),
      })),
      lang: String(get(g, "lang", "de")),
    }),
  );

  const defaultLang = get(table("languages"), "default", "de");
  if (!catalog.has(defaultLang)) {
    throw new RangeError(
      `languages.default must be one of ${[...catalog.languages.keys()].sort().join(", ")}, ` +
        `got ${JSON.stringify(defaultLang)}`,
    );
  }
  const levels: Record<string, string> = {};
  for (const [k, v] of Object.entries(table("levels"))) {
    if (!isLevel(v)) {
      throw new RangeError(`levels must be one of ${LEVELS.join(", ")}, got ${JSON.stringify(v)}`);
    }
    levels[k] = v;
  }

  return {
    host: String(get(server, "host", "127.0.0.1")),
    port: toInt(get(server, "port", 8765), "[server] port"),
    dbPath,
    pageCacheMinutes: toInt(get(storage, "page_cache_minutes", 30), "page_cache_minutes"),
    engine,
    fallback: String(get(ann, "fallback", "")),
    concurrency: toInt(get(ann, "concurrency", 3), "concurrency"),
    maxParagraphChars: toInt(get(ann, "max_paragraph_chars", 900), "max_paragraph_chars"),
    familiarAfter: toInt(get(ann, "familiar_after", 8), "familiar_after"),
    monthlyCapUsd: toFloat(
      get(ann, "monthly_cap_usd", get(claude, "monthly_cap_usd", 5.0)),
      "monthly_cap_usd",
    ),
    claudeModel: String(get(claude, "model", "claude-haiku-5-5")),
    claudeEffort: String(get(claude, "effort", "low")),
    claudeServerSideFallback: Boolean(get(claude, "server_side_fallback", false)),
    geminiModel: String(get(gemini, "model", "gemini-3.5-flash-lite")),
    geminiThinking: String(get(gemini, "thinking", "minimal")),
    ollamaHost: String(get(ollama, "host", "http://127.0.0.1:11434")),
    ollamaModel: String(get(ollama, "model", "")),
    ollamaNumCtx: numCtx(get(ollama, "num_ctx", "auto")),
    ollamaTimeoutSeconds: toFloat(get(ollama, "timeout_seconds", 300), "timeout_seconds"),
    prices,
    raw,
    userAgent: String(get(fetch, "user_agent", "DunneLearn/0.1")),
    fetchTimeoutSeconds: toFloat(get(fetch, "timeout_seconds", 20), "[fetch] timeout_seconds"),
    redditCommentLimit: toInt(get(fetch, "reddit_comment_limit", 25), "reddit_comment_limit"),
    maxLinkBlocks: toInt(get(fetch, "max_link_blocks", 40), "max_link_blocks"),
    bookmarks,
    defaultLang,
    levels,
    imageMaxMb: toFloat(get(table("images"), "max_mb", 12), "[images] max_mb"),
  };
}

/** Settings with the defaults, for tests and plug-ins (like Python's `Settings()`). */
export function defaultSettings(overrides: Partial<Settings> = {}): Settings {
  return {
    host: "127.0.0.1",
    port: 8765,
    dbPath: "data/dunnelearn.sqlite3",
    pageCacheMinutes: 30,
    engine: "claude",
    fallback: "",
    concurrency: 3,
    maxParagraphChars: 900,
    familiarAfter: 8,
    monthlyCapUsd: 5.0,
    claudeModel: "claude-haiku-5-5",
    claudeEffort: "low",
    claudeServerSideFallback: false,
    geminiModel: "gemini-3.5-flash-lite",
    geminiThinking: "minimal",
    ollamaHost: "http://127.0.0.1:11434",
    ollamaModel: "",
    ollamaNumCtx: 0,
    ollamaTimeoutSeconds: 300,
    prices: {},
    raw: {},
    userAgent: "DunneLearn/0.1",
    fetchTimeoutSeconds: 20,
    redditCommentLimit: 25,
    maxLinkBlocks: 40,
    bookmarks: [],
    defaultLang: "de",
    levels: {},
    imageMaxMb: 12,
    ...overrides,
  };
}
