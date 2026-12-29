import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, vi } from "vitest";

import { carryOverOldDatabase, loadSettings, merge, numCtx } from "../config.ts";
import { nodeFiles } from "../node/platform.ts";
import { catalog, CONFIG, parity, ROOT, tmpDir } from "./helpers.ts";

const load = async (path = CONFIG, overlay?: string, warn?: (m: string) => void) =>
  loadSettings(nodeFiles, path, await catalog(), { overlay, env: () => undefined, warn });

test("config.toml loads as in the earlier Python app (bookmarks, levels and user agent changed since)", async () => {
  const s = await load();
  // These three changed on purpose for the public release; checked below instead.
  const py = { ...parity.settings };
  delete py.bookmarks;
  delete py.levels;
  delete py.user_agent;
  const ts = {
    host: s.host, port: s.port, db_path: s.dbPath.slice(ROOT.length + 1),
    page_cache_minutes: s.pageCacheMinutes, engine: s.engine, fallback: s.fallback,
    concurrency: s.concurrency, max_paragraph_chars: s.maxParagraphChars,
    familiar_after: s.familiarAfter, monthly_cap_usd: s.monthlyCapUsd,
    claude_model: s.claudeModel, claude_effort: s.claudeEffort,
    claude_server_side_fallback: s.claudeServerSideFallback, gemini_model: s.geminiModel,
    gemini_thinking: s.geminiThinking, ollama_host: s.ollamaHost, ollama_model: s.ollamaModel,
    ollama_num_ctx: s.ollamaNumCtx, ollama_timeout_seconds: s.ollamaTimeoutSeconds,
    prices: s.prices, fetch_timeout_seconds: s.fetchTimeoutSeconds,
    reddit_comment_limit: s.redditCommentLimit, max_link_blocks: s.maxLinkBlocks,
    default_lang: s.defaultLang, image_max_mb: s.imageMaxMb,
  };
  expect(ts).toEqual(py);
  expect(Object.values(s.levels).every((l) => l === "beginner")).toBe(true);
  expect(s.userAgent).toMatch(/^DunneLearn\//);
  // Reddit is closed to apps (2026-11): no Reddit bookmarks to start with.
  expect(s.bookmarks.flatMap((g) => g.items).some((i) => i.url.includes("reddit.com"))).toBe(false);
  expect(new Set(s.bookmarks.map((g) => g.lang))).toEqual(new Set(["de", "fr", "es", "ja", "en"]));
});

test("old config layout still loads", async () => {
  const old = join(tmpDir(), "config.toml");
  writeFileSync(
    old,
    '[annotation]\nengine = "api"\n' +
      '[api]\nmodel = "claude-opus-5-5"\nmonthly_cap_usd = 9.0\n' +
      '[api.prices]\n"claude-opus-5-5" = [4.0, 20.0, 0.2, 5.0]\n',
  );
  const warn = vi.fn();
  const s = await load(old, undefined, warn);
  expect(warn).toHaveBeenCalledWith(expect.stringContaining("[claude]"));
  expect([s.engine, s.claudeModel, s.monthlyCapUsd]).toEqual(["claude", "claude-opus-5-5", 9.0]);
  expect(s.prices["claude-opus-5-5"]).toBeDefined();
});

test("overlay config is merged over the main one", async () => {
  const overlay = join(tmpDir(), "overlay.toml");
  writeFileSync(overlay, '[annotation]\nengine = "gemini"\n[ollama]\nmodel = "qwen3"\n[extra]\nx = 1\n');
  const s = await load(CONFIG, overlay);
  expect([s.engine, s.ollamaModel]).toEqual(["gemini", "qwen3"]);
  expect(s.concurrency).toBe((await load()).concurrency);
  expect(s.raw.extra).toEqual({ x: 1 });
});

test("overlay comes from the environment variable", async () => {
  const overlay = join(tmpDir(), "overlay.toml");
  writeFileSync(overlay, '[annotation]\nengine = "ollama"\n');
  const s = await loadSettings(nodeFiles, CONFIG, await catalog(), {
    env: (n) => (n === "DUNNELEARN_CONFIG_OVERLAY" ? overlay : undefined),
  });
  expect(s.engine).toBe("ollama");
});

test("merge keeps untouched keys and replaces non-tables", () => {
  expect(merge({ a: { x: 1, y: 2 }, b: [1] }, { a: { y: 3 }, b: [2] })).toEqual({
    a: { x: 1, y: 3 },
    b: [2],
  });
});

test("num_ctx accepts auto or a number", () => {
  expect(numCtx("auto")).toBe(0);
  expect(numCtx(" Auto ")).toBe(0);
  expect(numCtx(32768)).toBe(32768);
  expect(() => numCtx(-1)).toThrow();
});

test("bad default language or level is refused", async () => {
  const dir = tmpDir();
  writeFileSync(join(dir, "a.toml"), '[languages]\ndefault = "xx"\n');
  writeFileSync(join(dir, "b.toml"), '[levels]\nde = "genius"\n');
  await expect(load(join(dir, "a.toml"))).rejects.toThrow("languages.default");
  await expect(load(join(dir, "b.toml"))).rejects.toThrow("levels");
});

test("the old database is carried over, never overwriting", async () => {
  const dir = tmpDir();
  const old = join(dir, "lesebrille.sqlite3");
  const now = join(dir, "dunnelearn.sqlite3");
  writeFileSync(old, "old");
  writeFileSync(old + "-wal", "wal");
  expect(await carryOverOldDatabase(nodeFiles, now)).toBe(true);
  expect(await nodeFiles.readText(now)).toBe("old");
  expect(await nodeFiles.readText(now + "-wal")).toBe("wal");
  writeFileSync(old, "again");
  expect(await carryOverOldDatabase(nodeFiles, now)).toBe(false);
  expect(await nodeFiles.readText(now)).toBe("old");
});
