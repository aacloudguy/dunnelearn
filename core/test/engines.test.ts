// The engines.
import { expect, test, vi } from "vitest";

import {
  ClaudeEngine, costUsd, EngineError, GeminiEngine, type GeminiClient, type GeminiResponse, loadEngines,
  OllamaEngine, UsageLimitError,
} from "../engines/index.ts";
import { autoNumCtx, isLocalHost, normalizeHost, STALL_SECONDS } from "../engines/ollama.ts";
import { translate } from "../engines/gemini.ts";
import { ApiError } from "@google/genai";
import type { SecretName } from "../platform.ts";
import { Router } from "../router.ts";
import { catalog, SAMPLE, sampleAnnotation, StubEngine, testContext } from "./helpers.ts";

test("built-in engines", async () => {
  const found = loadEngines(await testContext(), []);
  expect([...found.keys()]).toEqual(["claude", "gemini", "ollama"]);
  expect(found.get("ollama")!.local && !found.get("ollama")!.paid).toBe(true);
  expect(found.get("gemini")!.paid && found.get("claude")!.paid).toBe(true);
});

test("a plug-in engine is added, and may replace a built-in", async () => {
  const ann = await sampleAnnotation();
  const ctx = await testContext();
  expect([...loadEngines(ctx, [() => new StubEngine("extra", ann)]).keys()].at(-1)).toBe("extra");
  const replaced = loadEngines(ctx, [() => new StubEngine("claude", ann, "mine")]);
  expect(replaced.get("claude")!.model).toBe("mine");
});

test("a broken plug-in does not stop the reader", async () => {
  const warnings: string[] = [];
  const found = loadEngines(await testContext(), [() => { throw new Error("missing dependency"); }], (m) => warnings.push(m));
  expect(found.size).toBe(3);
  expect(warnings[0]).toContain("missing dependency");
});

// ---------------------------------------------------------------- Gemini

function fakeGemini(response?: GeminiResponse, error?: unknown) {
  const calls: Record<string, unknown>[] = [];
  const client: GeminiClient = {
    models: {
      async generateContent(params) {
        calls.push(params);
        if (error) throw error;
        return response!;
      },
    },
  };
  return { calls, client };
}

const geminiResponse = (text: string, finishReason = "STOP"): GeminiResponse => ({
  text,
  modelVersion: "gemini-3.5-flash-lite",
  candidates: [{ finishReason }],
  usageMetadata: { promptTokenCount: 5000, cachedContentTokenCount: 4000, candidatesTokenCount: 800, thoughtsTokenCount: 200 },
});

test("Gemini annotates and records spend", async () => {
  const ctx = await testContext();
  const { calls, client } = fakeGemini(geminiResponse(JSON.stringify(SAMPLE)));
  const ann = await new GeminiEngine(ctx, client).annotate("Wir unterschreiben morgen den Vertrag.", "de", "returning");
  expect(ann.notes[0]!.n).toBe(1);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const params = calls[0] as any;
  expect(params.model).toBe(ctx.settings.geminiModel);
  expect(params.config.responseMimeType).toBe("application/json");
  expect(params.config.responseJsonSchema.$defs.Note.additionalProperties).toBe(false);
  expect(params.config.systemInstruction).toContain("German");
  expect(params.config.thinkingConfig.thinkingLevel).toBe("MINIMAL");
  // Cached tokens are part of the prompt count; thinking is billed as output.
  const price = ctx.settings.prices["gemini-3.5-flash-lite"]!;
  expect(await ctx.store.monthSpend()).toBeCloseTo(costUsd(price, 1000, 1000, 4000, 0), 10);
});

test("Gemini errors are translated", async () => {
  const ctx = await testContext();
  const failing = (status: number, message: string) =>
    new GeminiEngine(ctx, fakeGemini(undefined, new ApiError({
      status, message: JSON.stringify({ error: { code: status, message } }),
    })).client);
  await expect(failing(429, "Resource exhausted").annotate("Hallo", "de", "beginner")).rejects.toThrow(/quota/);
  await expect(failing(429, "x").annotate("Hallo", "de", "beginner")).rejects.toBeInstanceOf(UsageLimitError);
  await expect(failing(400, "API key not valid. Please pass a valid API key.").annotate("Hallo", "de", "beginner"))
    .rejects.toThrow("set-api-key");
  await expect(failing(403, "Requests to this API are blocked.").annotate("Hallo", "de", "beginner"))
    .rejects.toThrow("not allowed to do this: Requests to this API are blocked.");
  await expect(failing(404, "no such model").annotate("Hallo", "de", "beginner")).rejects.toThrow("[gemini] model");
  const long = new GeminiEngine(ctx, fakeGemini(geminiResponse("", "MAX_TOKENS")).client);
  await expect(long.annotate("Hallo", "de", "beginner")).rejects.toThrow("Too long");
  expect(translate(new TypeError("fetch failed"))).toBeInstanceOf(EngineError);
});

test("a bad thinking level is explained", async () => {
  const ctx = await testContext({ settings: { geminiThinking: "extreme" } });
  const engine = new GeminiEngine(ctx, fakeGemini(geminiResponse("{}")).client);
  await expect(engine.annotate("Hallo", "de", "beginner")).rejects.toThrow("isn't valid");
});

test("Gemini sends images inline", async () => {
  const ctx = await testContext();
  const body = { title: "p", pieces: [{ kind: "sfx", text: "ドン", speaker: "" }] };
  const { calls, client } = fakeGemini(geminiResponse(JSON.stringify(body)));
  const found = await new GeminiEngine(ctx, client).extract(new Uint8Array([1, 2, 3]), "image/jpeg");
  expect(found.pieces[0]!.text).toBe("ドン");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const part = (calls[0] as any).contents[0].parts[0];
  expect(part.inlineData).toEqual({ data: "AQID", mimeType: "image/jpeg" });
});

test("Gemini needs a key", async () => {
  expect((await new GeminiEngine(await testContext()).status()).reason).toContain("set-api-key");
  expect((await new GeminiEngine(await testContext({ secrets: { GEMINI_API_KEY: "test-value" } })).status()).ready).toBe(true);
  expect((await new GeminiEngine(await testContext({ secrets: { GOOGLE_API_KEY: "test-value" } })).status()).ready).toBe(true);
});

// ---------------------------------------------------------------- Ollama

function fakeFetch(handler: (url: URL, body: unknown) => Response) {
  const seen: { url: URL; body: unknown }[] = [];
  const fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    seen.push({ url, body });
    return handler(url, body);
  }) as typeof globalThis.fetch;
  return { seen, fetch };
}
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

async function ollamaWith(handler: (url: URL, body: unknown) => Response, model = "qwen3") {
  const f = fakeFetch(handler);
  const ctx = await testContext({ settings: { ollamaModel: model }, platform: { fetch: f.fetch } });
  return { engine: new OllamaEngine(ctx), seen: f.seen, ctx };
}

test("Ollama sends the schema and costs nothing", async () => {
  const { engine, seen, ctx } = await ollamaWith(() => json({ message: { content: JSON.stringify(SAMPLE) }, done_reason: "stop" }));
  const ann = await engine.annotate("Wir unterschreiben morgen den Vertrag.", "de", "returning");
  expect(ann.notes[0]!.n).toBe(1);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const body = seen[0]!.body as any;
  expect(seen[0]!.url.pathname).toBe("/api/chat");
  expect(body.model).toBe("qwen3");
  expect(body.stream).toBe(true);
  expect(body.think).toBe(false);
  expect(body.format.$defs.Note.additionalProperties).toBe(false);
  expect(body.options.num_ctx).toBe(engine.numCtx);
  expect(body.messages[0].role).toBe("system");
  expect(await ctx.store.monthSpend()).toBe(0);
});

test("Ollama explains a missing model and a full context", async () => {
  const missing = await ollamaWith(() => json({ error: "not found" }, 404));
  await expect(missing.engine.annotate("Hallo", "de", "beginner")).rejects.toThrow("ollama pull qwen3");
  const full = await ollamaWith(() => json({ message: { content: "{" }, done_reason: "length" }));
  await expect(full.engine.annotate("Hallo", "de", "beginner")).rejects.toThrow("raise [ollama] num_ctx");
});

test("Ollama refuses images without vision", async () => {
  const { engine, seen } = await ollamaWith((url) => {
    expect(url.pathname).toBe("/api/show"); // must not chat without vision
    return json({ capabilities: ["completion"] });
  });
  await expect(engine.extract(new Uint8Array([1]), "image/png")).rejects.toThrow("can't read images");
  expect(seen).toHaveLength(1);
});

test("Ollama status says what to do", async () => {
  expect((await new OllamaEngine(await testContext({ settings: { ollamaModel: "" } })).status()).reason).toContain("ollama pull");
  const down = await ollamaWith(() => { throw new TypeError("fetch failed"); });
  expect((await down.engine.status()).reason).toContain("isn't running");
  const other = await ollamaWith(() => json({ models: [{ name: "gemma4:12b" }] }));
  expect((await other.engine.status()).reason).toContain("ollama pull qwen3");
  const ok = await ollamaWith(() => json({ models: [{ name: "qwen3:latest" }] }));
  expect((await ok.engine.status()).ready).toBe(true);
});

test("Ollama's auto context follows memory", async () => {
  const gb = 1024 ** 3;
  expect(autoNumCtx("http://127.0.0.1:11434", 64 * gb)).toBe(32768);
  expect(autoNumCtx("http://localhost:11434", 16 * gb)).toBe(16384);
  expect(autoNumCtx("http://127.0.0.1:11434", null)).toBe(16384);
  expect(autoNumCtx("http://192.168.1.30:11434", 64 * gb)).toBe(16384); // can't see its memory
  const ctx = await testContext({ settings: { ollamaNumCtx: 24576 } });
  expect(new OllamaEngine(ctx).numCtx).toBe(24576);
});

test("every language has a complete prompt", async () => {
  const c = await catalog();
  for (const [code, lang] of c.languages) {
    const prompt = c.systemPrompt(code);
    expect(prompt).not.toContain("{LANG}");
    expect(prompt).not.toContain("{NATIVE}");
    expect(prompt).toContain(lang.name);
  }
  expect(c.imagePromptFor()).toContain("reading order");
});

test("each host says how to save a key", async () => {
  const keyHint = { kind: "app" as const, missing: "Save it in ⚙ → API keys.", rejected: "Save a new one in ⚙ → API keys." };
  const ctx = await testContext({ platform: { keyHint } });
  expect((await new ClaudeEngine(ctx).status()).reason).toBe("No Claude API key saved. Save it in ⚙ → API keys.");
  expect((await new GeminiEngine(ctx).status()).reason).toBe("No Gemini API key saved. Save it in ⚙ → API keys.");
  expect(await new GeminiEngine(ctx).status()).toMatchObject({ code: "noKey", params: { engine: "Gemini", hint: "missing.app" } });
  const bad = new ApiError({ status: 400, message: JSON.stringify({ error: { code: 400, message: "API key not valid." } }) });
  expect(String(translate(bad, keyHint))).toContain("Google rejected the Gemini API key. Save a new one in ⚙ → API keys.");
  expect(translate(bad, keyHint)).toMatchObject({ code: "geminiKeyRejected", params: { hint: "rejected.app" } });
});

test("reloadKeys forgets a client built with the old key", async () => {
  const secrets: Partial<Record<SecretName, string>> = { ANTHROPIC_API_KEY: "old-value", GEMINI_API_KEY: "old-value" };
  const ctx = await testContext({ platform: { secrets: { get: async (name) => secrets[name] } } });
  const engines = [new ClaudeEngine(ctx), new GeminiEngine(ctx)];
  for (const engine of engines) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (engine as any).getClient();
  }
  delete secrets.ANTHROPIC_API_KEY;
  delete secrets.GEMINI_API_KEY;
  // A client already built keeps the engine ready, until the keys are reloaded.
  for (const engine of engines) expect((await engine.status()).ready).toBe(true);
  new Router(ctx, new Map(engines.map((e) => [e.name, e]))).reloadKeys();
  for (const engine of engines) expect((await engine.status()).ready).toBe(false);

  // An injected client (tests) is kept.
  const injected = new GeminiEngine(ctx, fakeGemini(geminiResponse("{}")).client);
  injected.reloadKeys();
  expect((await injected.status()).ready).toBe(true);
});

test("status uses secrets.has when the platform has it, and never reads the key", async () => {
  let reads = 0;
  const secrets = {
    get: async () => {
      reads++;
      return "test-value";
    },
    has: async (name: SecretName) => name === "GEMINI_API_KEY",
  };
  const ctx = await testContext({ platform: { secrets } });
  expect((await new ClaudeEngine(ctx).status()).ready).toBe(false);
  expect((await new GeminiEngine(ctx).status()).ready).toBe(true);
  expect(reads).toBe(0);
});

test("without a key, a call says so and the engine stays not ready", async () => {
  const ctx = await testContext();
  for (const engine of [new ClaudeEngine(ctx), new GeminiEngine(ctx)]) {
    await expect(engine.annotate("Hallo", "de", "intermediate")).rejects.toMatchObject({ code: "noKey" });
    expect((await engine.status()).ready).toBe(false);
  }
});

test("Ollama addresses typed in Settings are tidied or refused", () => {
  expect(normalizeHost("192.168.1.20")).toBe("http://192.168.1.20:11434");
  expect(normalizeHost(" ollama.local:8080 ")).toBe("http://ollama.local:8080");
  expect(normalizeHost("http://192.168.1.20:11434/api/tags?x=1")).toBe("http://192.168.1.20:11434");
  expect(normalizeHost("https://ollama.example")).toBe("https://ollama.example");
  expect(normalizeHost("http://[::1]")).toBe("http://[::1]:11434");
  expect(normalizeHost("http://host:80")).toBe("http://host");
  for (const bad of ["", "  ", "ftp://host", "file:///etc/passwd", "javascript:alert(1)", "http://user:pw@host", "http://"]) {
    expect(normalizeHost(bad)).toBeNull();
  }
  expect([isLocalHost("http://localhost:11434"), isLocalHost("http://[::1]:11434"), isLocalHost("http://192.168.1.20:11434")])
    .toEqual([true, true, false]);
});

test("Ollama picks up a new address and model without restarting", async () => {
  const ctx = await testContext({ settings: { ollamaModel: "qwen3" } });
  const engine = new OllamaEngine(ctx);
  ctx.settings = { ...ctx.settings, ollamaHost: "http://192.168.1.20:11434/", ollamaModel: "gemma4" };
  engine.reloadSettings();
  expect([engine.host, engine.model, engine.numCtx]).toEqual(["http://192.168.1.20:11434", "gemma4", 16384]);
});

// A streamed answer: one JSON line per piece, as Ollama sends with stream: true.
const streamed = (pieces: string[], doneReason = "stop") =>
  new Response(pieces.map((p) => JSON.stringify({ message: { content: p }, done: false })).join("\n") +
    "\n" + JSON.stringify({ message: { content: "" }, done: true, done_reason: doneReason }) + "\n");

test("Ollama streams: progress counts pieces, and says when the model loads or barely fits", async () => {
  const text = JSON.stringify(SAMPLE);
  const pieces = [text.slice(0, 50), text.slice(50, 400), text.slice(400)];
  let loaded = false;
  const { engine } = await ollamaWith((url) => {
    if (url.pathname === "/api/ps") {
      // Not loaded at first; afterwards half of it is in the graphics card.
      const models = loaded ? [{ name: "qwen3:latest", size: 18e9, size_vram: 9e9 }] : [];
      loaded = true;
      return json({ models });
    }
    if (url.pathname === "/api/tags") return json({ models: [{ name: "qwen3:latest" }] });
    return streamed(pieces);
  });
  const reports: unknown[] = [];
  const ann = await engine.annotate("Wir unterschreiben morgen den Vertrag.", "de", "returning", (r) => reports.push(r));
  expect(ann.notes[0]!.n).toBe(1);
  await new Promise((r) => setTimeout(r, 10)); // the after-load check runs on its own
  expect(reports).toContainEqual({ phase: "loading" });
  expect(reports).toContainEqual({ phase: "writing", tokens: 3 });
  expect(reports).toContainEqual({ partial: 0.5 });
  // ⚙ says so too, while it is loaded.
  const status = await engine.status();
  expect([status.ready, status.note?.code, status.note?.params.pct]).toEqual([true, "ollamaPartial", 50]);
});

test("Ollama that goes quiet mid-answer is called stuck, not slow", async () => {
  vi.useFakeTimers();
  try {
    const { engine } = await ollamaWith((url) => {
      if (url.pathname !== "/api/chat") return json({ models: [] });
      const body = new ReadableStream({
        start(c) { c.enqueue(new TextEncoder().encode(JSON.stringify({ message: { content: "{" } }) + "\n")); },
      });
      return new Response(body);
    });
    const done = engine.annotate("Hallo", "de", "beginner").catch((e: Error) => e);
    await vi.advanceTimersByTimeAsync(STALL_SECONDS * 1000 + 10);
    const err = (await done) as EngineError;
    expect(err.code).toBe("ollamaStalled");
  } finally {
    vi.useRealTimers();
  }
});
