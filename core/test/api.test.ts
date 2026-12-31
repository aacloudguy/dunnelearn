// The API functions, and the dev server's HTTP layer.
import { createServer, request } from "node:http";
import type { AddressInfo } from "node:net";
import { DatabaseSync } from "node:sqlite";
import { delimiter, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, describe, expect, test } from "vitest";

import { handler, loadEngineModules, refusal } from "../../dev/server.ts";
import { Api, HttpError } from "../api.ts";
import { EngineError, UsageLimitError } from "../engines/index.ts";
import type { ImageText } from "../models.ts";
import { nodePlatform } from "../node/platform.ts";
import { Router } from "../router.ts";
import { dispatch } from "../routes.ts";
import { enginesOf, ROOT, sampleAnnotation, StubEngine, testContext, testSettings, tmpDir } from "./helpers.ts";

const PNG = "data:image/png;base64," + Buffer.from("\x89PNG\r\n\x1a\n fake manga page", "latin1").toString("base64");

/** An API whose engines are `main` (named "claude", the default) and `other`. */
async function makeApi(main: StubEngine, other?: StubEngine): Promise<Api> {
  const ctx = await testContext();
  const second = other ?? new StubEngine("gemini", new UsageLimitError("x"));
  return Api.create({
    platform: ctx.platform, root: ROOT, settings: ctx.settings, store: ctx.store,
    router: (c) => new Router(c, enginesOf(main, second)),
  });
}

const status = async (p: Promise<unknown>) => {
  try {
    await p;
    return 200;
  } catch (exc) {
    if (exc instanceof HttpError) return exc.status;
    throw exc;
  }
};

test("paste, annotate and reload from the cache", async () => {
  const api = await makeApi(new StubEngine("claude", await sampleAnnotation()));
  const page = await api.paste({ title: "", text: "Wir unterschreiben morgen." });
  expect(page.annotations).toEqual({});
  const res = await api.annotate({ text: "Wir unterschreiben morgen.", lang: "de" });
  expect(res.engine).toBe("claude");
  const again = await api.page(page.page.url, "de");
  expect(Object.keys(again.annotations)).toContain("0");
  // The UI needs the model to flag annotations written by the cheap fallback model.
  expect((again.annotations["0"] as { model: string }).model).toBe("stub");
  // Cached per language: the same text in French hasn't been annotated yet.
  expect((await api.page(page.page.url, "fr")).annotations).toEqual({});
});

test("usage limit maps to 429, spend cap to 402, other engine errors to 502", async () => {
  expect(await status((await makeApi(new StubEngine("claude", new UsageLimitError("limit")))).annotate({ text: "Hallo" }))).toBe(429);
  const { SpendCapError } = await import("../engines/index.ts");
  expect(await status((await makeApi(new StubEngine("claude", new SpendCapError("cap")))).annotate({ text: "Hallo" }))).toBe(402);
  expect(await status((await makeApi(new StubEngine("claude", new EngineError("x")))).annotate({ text: "Hallo" }))).toBe(502);
  const api = await makeApi(new StubEngine("claude", await sampleAnnotation()));
  expect(await status(api.annotate({ text: "   " }))).toBe(400);
  expect(await status(api.annotate({}))).toBe(422);
  expect(await status(api.annotate({ text: "x", lang: "xx" }))).toBe(422);
});

test("settings and state", async () => {
  const api = await makeApi(new StubEngine("claude", await sampleAnnotation()));
  const s = await api.state();
  expect(s.engine).toBe(api.ctx.settings.engine);
  expect(s.lang).toBe(api.ctx.settings.defaultLang);
  expect(s.languages.map((l) => l.code)).toEqual(["de", "fr", "es", "ja", "en"]);
  expect(new Set(s.bookmarks.map((b) => b.lang))).toEqual(new Set(["de", "fr", "es", "ja", "en"]));
  expect(s.engines.map((e) => e.name)).toEqual(["claude", "gemini"]);
  expect(s.engines.every((e) => e.ready)).toBe(true);
  expect((await api.settings({ engine: "gemini" })).engine).toBe("gemini");
  const both = await api.settings({ engine: "claude", fallback: "gemini" });
  expect([both.engine, both.fallback]).toEqual(["claude", "gemini"]);
  expect(await status(api.settings({ fallback: "nope" }))).toBe(422);
  expect((await api.settings({ lang: "ja" })).lang).toBe("ja");
  expect((await api.settings({ level: "beginner" })).levels.ja).toBe("beginner");
  const es = await api.settings({ level: "advanced", level_lang: "es" });
  expect([es.levels.es, es.levels.ja]).toEqual(["advanced", "beginner"]);
  expect((await api.state()).lang).toBe("ja");
  expect(await status(api.settings({ engine: "bogus" }))).toBe(422);
  expect(await status(api.settings({ lang: "xx" }))).toBe(422);
  expect(await status(api.settings({ level: "genius" }))).toBe(422);
});

test("Ollama's address and model are saved in Settings and survive a restart", async () => {
  const asked: string[] = [];
  const fetch = (async (input: string | URL | Request) => {
    const url = new URL(String(input));
    asked.push(url.href);
    if (url.hostname === "192.168.1.20" && url.pathname === "/api/tags") {
      return new Response(JSON.stringify({ models: [{ name: "qwen3:latest" }, { name: "gemma4:12b" }] }));
    }
    throw new TypeError("fetch failed");
  }) as typeof globalThis.fetch;
  const ctx = await testContext({ settings: { ollamaModel: "" }, platform: { fetch } });
  const open = () => Api.create({ platform: ctx.platform, root: ROOT, settings: ctx.settings, store: ctx.store });
  const api = await open();
  const before = (await api.state()).ollama;
  expect(before).toEqual({ host: "http://127.0.0.1:11434", model: "", here: true, default_host: "http://127.0.0.1:11434" });

  const found = await api.ollamaModels("192.168.1.20");
  expect(found).toEqual({ host: "http://192.168.1.20:11434", here: false, reachable: true, models: ["gemma4:12b", "qwen3:latest"] });
  expect((await api.ollamaModels("192.168.1.9")).reachable).toBe(false);
  expect(await status(api.ollamaModels("ftp://x"))).toBe(422);

  const saved = await api.settings({ ollama: { host: "192.168.1.20", model: "qwen3" } });
  expect(saved.ollama).toMatchObject({ host: "http://192.168.1.20:11434", model: "qwen3", here: false });
  const engine = saved.engines.find((e) => e.name === "ollama")!;
  expect([engine.model, engine.ready]).toEqual(["qwen3", true]);
  // Bad values change nothing.
  expect(await status(api.settings({ ollama: { host: "file:///etc" }, engine: "gemini" }))).toBe(422);
  expect(await status(api.settings({ ollama: { model: "two words" } }))).toBe(422);
  expect(await status(api.settings({ ollama: "x" }))).toBe(422);
  expect((await api.state()).engine).not.toBe("gemini");

  // A restart reads them back; an empty address goes back to config.toml's.
  const again = await open();
  expect((await again.state()).ollama).toMatchObject({ host: "http://192.168.1.20:11434", model: "qwen3" });
  const reset = await again.settings({ ollama: { host: "" } });
  expect(reset.ollama).toMatchObject({ host: "http://127.0.0.1:11434", model: "qwen3", here: true });
  expect(reset.engines.find((e) => e.name === "ollama")!.code).toBe("ollamaNotRunning");
  expect((await dispatch(again, "GET", "/api/ollama/models?host=192.168.1.20")).status).toBe(200);
});

test("progress: a ticket shows how a paragraph is getting on, and timings give an estimate", async () => {
  const sample = await sampleAnnotation();
  let release: () => void = () => {};
  let loads = true;
  const slow = new StubEngine("claude", sample);
  slow.annotate = async (_t: string, _l: string, _v: string, progress?: (r: object) => void) => {
    if (loads) progress?.({ phase: "loading" });
    progress?.({ phase: "writing", tokens: 7 });
    await new Promise<void>((r) => { release = r; });
    return sample;
  };
  const api = await makeApi(slow);
  const text = "Wir unterschreiben morgen den Vertrag.";
  const first = api.annotate({ text, lang: "de", ticket: "p1" });
  await new Promise((r) => setTimeout(r, 20));
  const now = api.progressNow() as Record<string, { phase: string; tokens: number; estimate: number | null; model: string }>;
  expect(now.p1).toMatchObject({ phase: "writing", tokens: 7, estimate: null, model: "stub" });
  release();
  await first;
  expect(api.progressNow()).toEqual({});
  // A run that loaded the model isn't timed; the next one is, and gives an estimate.
  const second = api.annotate({ text: "Ein anderer Satz.", lang: "de", ticket: "p2" });
  await new Promise((r) => setTimeout(r, 20));
  expect((api.progressNow() as Record<string, { estimate: number | null }>).p2!.estimate).toBeNull();
  loads = false;
  release();
  await second;
  const third = api.annotate({ text: "Noch ein Satz.", lang: "de", ticket: "p3" });
  await new Promise((r) => setTimeout(r, 20));
  release();
  await third;
  const fourth = api.annotate({ text: "Und noch einer.", lang: "de", ticket: "p4" });
  await new Promise((r) => setTimeout(r, 20));
  expect((api.progressNow() as Record<string, { estimate: number | null }>).p4!.estimate).not.toBeNull();
  release();
  await fourth;
  expect((await dispatch(api, "GET", "/api/progress")).status).toBe(200);
});

test("seen and wortschatz per language", async () => {
  const api = await makeApi(new StubEngine("claude", await sampleAnnotation()));
  await api.seen({ lemma: "der Vertrag", lang: "de", gloss: "contract" });
  await api.seen({ lemma: "食べる", lang: "ja", gloss: "to eat" });
  expect((await api.wortschatz("de")).words.map((w) => w.lemma)).toEqual(["der Vertrag"]);
  expect((await api.wortschatz("ja")).words.map((w) => w.lemma)).toEqual(["食べる"]);
});

test("image upload reads bubbles, stores the image and caches", async () => {
  const found: ImageText = {
    title: "Manga page",
    pieces: [
      { kind: "speech", text: "行くぞ！", speaker: "" },
      { kind: "sfx", text: "ゴゴゴ", speaker: "" },
      { kind: "thought", text: "  ", speaker: "" }, // blank pieces are dropped
    ],
  };
  const sub = new StubEngine("claude", await sampleAnnotation(), "stub", found);
  const api = await makeApi(sub);
  const res = await api.image({ data: PNG, lang: "ja" });
  const page = res.page;
  expect(page.url.startsWith("image:") && page.image).toBeTruthy();
  expect(page.blocks.map((b) => [b.kind, b.text, b.meta])).toEqual([
    ["bubble", "行くぞ！", "speech"],
    ["bubble", "ゴゴゴ", "sfx"],
  ]);
  expect(page.lang).toBe("ja");
  const file = await api.imageFile(page.image);
  expect(file.mediaType).toBe("image/png");
  expect(Buffer.from(file.bytes).subarray(0, 4).toString("latin1")).toBe("\x89PNG");
  await api.image({ data: PNG, lang: "ja" });
  expect(sub.calls).toBe(1); // uploading it again doesn't call the engine again
});

test("image errors", async () => {
  const api = await makeApi(new StubEngine("claude", await sampleAnnotation()));
  expect(await status(api.image({ data: "data:text/plain;base64,aGk=" }))).toBe(415);
  expect(await status(api.image({ data: "not a data url" }))).toBe(415);
  expect(await status(api.image({ data: PNG }))).toBe(422); // no readable text in the image
  const failing = await makeApi(new StubEngine("claude", await sampleAnnotation(), "stub", new EngineError("x")));
  const other = "data:image/png;base64," + Buffer.from("\x89PNG other", "latin1").toString("base64");
  expect(await status(failing.image({ data: other }))).toBe(502);
  expect(await status(api.imageFile("not-an-id"))).toBe(404);
  expect(await status(api.imageFile("0123456789abcdef0123"))).toBe(404);
});

test("pages: stored pages that are gone, fetch errors, the page cache", async () => {
  const api = await makeApi(new StubEngine("claude", await sampleAnnotation()));
  expect(await status(api.page("paste:nothing"))).toBe(404);
  expect(await status(api.page(undefined))).toBe(422);
  // The test platform has no network: the fetch error becomes a readable 422.
  expect(await status(api.page("https://example.de/"))).toBe(422);
});

test("the old database is carried over before one is opened", async () => {
  const dir = tmpDir();
  const old = new DatabaseSync(join(dir, "lesebrille.sqlite3"));
  old.exec("CREATE TABLE marker (x)");
  old.close();
  const settings = await testSettings({ dbPath: join(dir, "dunnelearn.sqlite3") });
  const logs: string[] = [];
  const api = await Api.create({ platform: nodePlatform(), root: ROOT, settings, log: (m) => logs.push(m) });
  const rows = await api.ctx.store.db.all("SELECT name FROM sqlite_master WHERE name = 'marker'");
  expect(rows).toHaveLength(1);
  expect(logs[0]).toContain("Moved your reading history");
  await api.close();
});

test("the app's own database folder, and startup steps in order", async () => {
  const dir = tmpDir();
  const steps: string[] = [];
  const api = await Api.create({
    platform: nodePlatform(), root: ROOT, dbPath: join(dir, "app", "dunnelearn.sqlite3"),
    progress: (s) => steps.push(s),
  });
  expect(api.ctx.settings.dbPath).toBe(join(dir, "app", "dunnelearn.sqlite3"));
  expect(steps).toEqual(["languages", "settings", "library"]);
  await api.close();
});

describe("dev server over HTTP", async () => {
  const api = await makeApi(new StubEngine("claude", await sampleAnnotation()));
  const server = createServer(handler(api));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  afterAll(() => new Promise<void>((r) => server.close(() => r())));
  const post = (path: string, body: unknown) =>
    fetch(base + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

  test("the index and static files are served", async () => {
    const res = await fetch(base + "/");
    expect(await res.text()).toContain("DunneLearn");
    expect(res.headers.get("cache-control")).toBe("no-store");
    const js = await fetch(base + "/static/furigana.js");
    expect(js.headers.get("content-type")).toContain("javascript");
    expect(js.headers.get("cache-control")).toBe("no-cache");
    expect((await fetch(base + "/static/../config.toml")).status).toBe(404);
    expect((await fetch(base + "/static/%2e%2e/config.toml")).status).toBe(404);
  });

  test("JSON routes, errors as {detail}", async () => {
    expect((await (await fetch(base + "/api/state")).json()).engine).toBe("claude");
    const page = await (await post("/api/paste?lang=de", { title: "T", text: "Hallo Welt, wie geht es?" })).json();
    expect(page.page.url).toMatch(/^paste:/);
    const again = await (await fetch(base + "/api/page?url=" + encodeURIComponent(page.page.url))).json();
    expect(again.page.title).toBe("T");
    const bad = await post("/api/settings", { engine: "bogus" });
    expect(bad.status).toBe(422);
    expect((await bad.json()).detail).toContain("unknown engine");
    expect((await fetch(base + "/api/nope")).status).toBe(404);
    const notJson = await fetch(base + "/api/annotate", { method: "POST", headers: { "content-type": "application/json" }, body: "{" });
    expect(notJson.status).toBe(422);
  });

  test("an address that isn't one gets an answer, not the end of the server", async () => {
    const status = await new Promise((done, no) => {
      request({ port: (server.address() as AddressInfo).port, host: "127.0.0.1", path: "//" }, (r) => done(r.resume().statusCode)).on("error", no).end();
    });
    expect(status).toBe(400);
    expect((await fetch(base + "/")).headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
  });

  test("other websites can't use it: foreign host, cross-site requests, POSTs that aren't JSON", async () => {
    const settings = (headers: Record<string, string>) =>
      fetch(base + "/api/settings", { method: "POST", headers, body: '{"ollama":{"host":"http://192.168.1.66"}}' });
    expect((await settings({ "content-type": "text/plain" })).status).toBe(403);
    expect((await settings({ "content-type": "application/json", origin: "https://evil.example" })).status).toBe(403);
    expect((await (await fetch(base + "/api/state")).json()).ollama.host).not.toContain("192.168.1.66");
    expect((await fetch(base + "/api/annotate", { method: "POST", body: "{}" })).status).toBe(403);

    const why = (path: string, headers: Record<string, string>, method = "GET") => refusal({ method, headers }, path);
    const host = "127.0.0.1:8765";
    expect(why("/api/state", { host: "evil.example:8765" })).not.toBe("");
    expect(why("/", { host: "evil.example" })).not.toBe("");
    expect(why("/", {})).not.toBe("");
    expect(why("/api/state", { host, "sec-fetch-site": "cross-site" })).not.toBe("");
    expect(why("/api/state", { host, "sec-fetch-site": "same-site", origin: "http://127.0.0.1:3000" })).not.toBe("");
    expect(why("/api/settings", { host, origin: "null", "content-type": "application/json" }, "POST")).not.toBe("");
    // DunneLearn's own page, a typed address, and tools such as curl.
    expect(why("/", { host, "sec-fetch-site": "cross-site" })).toBe("");
    expect(why("/api/state", { host: "[::1]:8765", "sec-fetch-site": "none" })).toBe("");
    expect(why("/api/state", { host: "localhost:8765" })).toBe("");
    expect(why("/api/settings", { host, origin: `http://${host}`, "sec-fetch-site": "same-origin", "content-type": "application/json; charset=utf-8" }, "POST")).toBe("");
  });
});

test("dispatch: the shared route table, statuses and {detail}", async () => {
  const api = await makeApi(new StubEngine("claude", await sampleAnnotation()), new StubEngine("gemini", new EngineError("down")));
  expect((await dispatch(api, "GET", "/api/state")).data).toMatchObject({ engine: "claude" });
  const page = await dispatch(api, "POST", "/api/paste?lang=de", { title: "T", text: "Hallo Welt, wie geht es?" });
  expect(page.status).toBe(200);
  const url = (page.data as { page: { url: string } }).page.url;
  const again = await dispatch(api, "get", `/api/page?url=${encodeURIComponent(url)}&refresh=1`);
  expect((again.data as { page: { title: string } }).page.title).toBe("T");
  expect(await dispatch(api, "POST", "/api/settings", { engine: "bogus" })).toMatchObject({ status: 422 });
  expect(await dispatch(api, "GET", "/api/nope")).toEqual({ status: 404, data: { detail: "Not Found" } });
  expect(await dispatch(api, "POST", "/api/settings", { engine: "gemini" })).toMatchObject({ status: 200 });
  expect(await dispatch(api, "POST", "/api/annotate", { text: "Hallo" })).toEqual({ status: 502, data: { detail: "down" } });

  const errors: string[] = [];
  const broken = { state: () => Promise.reject(new Error("boom")) } as unknown as Api;
  expect(await dispatch(broken, "GET", "/api/state", {}, (route) => errors.push(route))).toEqual({
    status: 500,
    data: { detail: "Internal Server Error" },
  });
  expect(errors).toEqual(["GET /api/state"]);
  await api.close();
});

test("the reader's own language: saved, used for annotating, never the language learned", async () => {
  const engine = new StubEngine("claude", await sampleAnnotation());
  const api = await makeApi(engine);
  expect((await api.state()).own).toBe("en");
  expect((await api.state()).own_languages).toContain("ko");
  expect(await status(api.settings({ own: "xx" }))).toBe(422);
  await api.annotate({ text: "Bonjour à tous.", lang: "fr" });
  expect(engine.lastOwn).toBe("en");
  // German readers learning German move to the next language.
  await api.settings({ lang: "de" });
  const s = await api.settings({ own: "de" });
  expect(s.own).toBe("de");
  expect(s.lang).not.toBe("de");
  // A German reader's annotation is their own; the English reader's stays cached.
  await api.annotate({ text: "Bonjour à tous.", lang: "fr" });
  expect(engine.lastOwn).toBe("de");
  expect(engine.calls).toBe(2);
  await api.settings({ own: "en" });
  await api.annotate({ text: "Bonjour à tous.", lang: "fr" });
  expect(engine.calls).toBe(2);
});

test("the dev server loads engine modules from DUNNELEARN_ENGINE_MODULES, skipping broken ones", async () => {
  const urls: string[] = [];
  const warnings: string[] = [];
  const loaded = await loadEngineModules(
    { DUNNELEARN_ENGINE_MODULES: ["/tmp/a.ts", " ", "/tmp/broken.ts"].join(delimiter) },
    async (url) => { urls.push(url); if (url.endsWith("broken.ts")) throw new Error("nope"); },
    (m) => warnings.push(m),
  );
  expect(urls).toEqual([pathToFileURL(resolve("/tmp/a.ts")).href, pathToFileURL(resolve("/tmp/broken.ts")).href]);
  expect(loaded).toEqual(["/tmp/a.ts"]);
  expect(warnings[0]).toContain("broken.ts");
  expect(await loadEngineModules({})).toEqual([]);
});
