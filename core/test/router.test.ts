// The router: engine choice, fallback, retry, caching.
import { expect, test } from "vitest";

import {
  ClaudeEngine, type ClaudeClient, costUsd, EngineError, parseAnnotation, SpendCapError,
  UsageLimitError, userPrompt,
} from "../engines/index.ts";
import { annotationJsonSchema } from "../models.ts";
import { Router } from "../router.ts";
import { catalog, enginesOf, parity, SAMPLE, sampleAnnotation, StubEngine, testContext } from "./helpers.ts";

test("user prompts match Python's for every language and level", async () => {
  const c = await catalog();
  for (const p of parity.user_prompts) expect(userPrompt(c, p.text, p.lang, p.level)).toBe(p.prompt);
});

test("parse_annotation accepts fenced JSON and rejects bad shapes", async () => {
  const c = await catalog();
  const ann = parseAnnotation(c, "```json\n" + JSON.stringify(SAMPLE) + "\n```");
  expect(ann.sentences[0]!.tokens.at(-1)!.lemma).toBe("der Vertrag");
  expect(() => parseAnnotation(c, { source_lang: "xx", sentences: [], notes: [] })).toThrow(EngineError);
  expect(() => parseAnnotation(c, "not json")).toThrow(EngineError);
});

test("cost_usd", () => {
  const price = { input: 4.0, output: 20.0, cache_read: 0.2, cache_write: 5.0 };
  expect(costUsd(price, 1_000_000, 0, 0, 0)).toBeCloseTo(4.0);
  expect(costUsd(price, 1000, 2000, 10_000, 0)).toBeCloseTo(0.004 + 0.04 + 0.002);
});

test("chosen engine is used and cached", async () => {
  const ctx = await testContext();
  const sub = new StubEngine("claude", await sampleAnnotation());
  const api = new StubEngine("gemini", await sampleAnnotation());
  const router = new Router(ctx, enginesOf(sub, api));
  const first = await router.annotate("Wir unterschreiben morgen den Vertrag.", "de");
  const second = await router.annotate("Wir unterschreiben morgen den Vertrag.", "de");
  expect([first.engine, first.cached]).toEqual(["claude", false]);
  expect(second.cached).toBe(true);
  expect([sub.calls, api.calls]).toEqual([1, 0]);
});

test("two requests for the same paragraph share one call", async () => {
  const ctx = await testContext();
  const sub = new StubEngine("claude", await sampleAnnotation());
  const router = new Router(ctx, enginesOf(sub));
  await Promise.all([router.annotate("Hallo Welt.", "de"), router.annotate("Hallo Welt.", "de")]);
  expect(sub.calls).toBe(1);
});

test("fallback engine takes over on a usage limit", async () => {
  const ctx = await testContext();
  const sub = new StubEngine("claude", new UsageLimitError("limit"));
  const api = new StubEngine("gemini", await sampleAnnotation());
  const router = new Router(ctx, enginesOf(sub, api));
  await router.setFallback("gemini");
  const result = await router.annotate("Text", "de");
  expect(result.engine).toBe("gemini");
  expect(result.note).toContain("gemini engine");
  expect(sub.calls).toBe(1); // usage limits are not retried
});

test("no fallback unless chosen", async () => {
  const ctx = await testContext();
  const sub = new StubEngine("claude", new UsageLimitError("limit"));
  const api = new StubEngine("gemini", await sampleAnnotation());
  const router = new Router(ctx, enginesOf(sub, api));
  await expect(router.annotate("Text", "de")).rejects.toBeInstanceOf(UsageLimitError);
  expect(api.calls).toBe(0);
});

test("an engine error is retried once", async () => {
  const ctx = await testContext();
  const sub = new StubEngine("claude", new EngineError("bad json"));
  const router = new Router(ctx, enginesOf(sub, new StubEngine("gemini", new EngineError("x"))));
  await expect(router.annotate("Text", "de")).rejects.toBeInstanceOf(EngineError);
  expect(sub.calls).toBe(2);
});

test("only bad output is asked for again: a refusal, a long text or a timeout would cost twice", async () => {
  for (const [code, calls] of [["badShape", 2], ["noAnswer", 2], ["refused", 1], ["tooLong", 1], ["noKey", 1], ["ollamaTimeout", 1]] as const) {
    const ctx = await testContext();
    const sub = new StubEngine("claude", new EngineError("x", code));
    await expect(new Router(ctx, enginesOf(sub)).annotate("Text", "de")).rejects.toMatchObject({ code });
    expect(sub.calls, code).toBe(calls);
  }
});

test("a paid engine respects the spend cap", async () => {
  const ctx = await testContext();
  await ctx.store.recordSpend({
    model: "claude-opus-5-5", input_tokens: 0, output_tokens: 0, cache_read: 0, cache_write: 0,
    usd: ctx.settings.monthlyCapUsd,
  });
  const exploding = new Proxy({}, {
    get() {
      throw new Error("API must not be called past the cap");
    },
  }) as ClaudeClient;
  const router = new Router(ctx, enginesOf(new ClaudeEngine(ctx, exploding)));
  await expect(router.annotate("Text", "de")).rejects.toBeInstanceOf(SpendCapError);
});

function fakeClaude(response: unknown) {
  const captured: Record<string, unknown> = {};
  const stream = (params: Record<string, unknown>) => {
    Object.assign(captured, params);
    return { finalMessage: async () => response };
  };
  return { captured, client: { messages: { stream }, beta: { messages: { stream } } } as unknown as ClaudeClient };
}

test("the Claude engine records spend and asks for structured output", async () => {
  const ctx = await testContext();
  const { captured, client } = fakeClaude({
    model: "claude-opus-5-5",
    stop_reason: "end_turn",
    content: [{ type: "text", text: JSON.stringify(SAMPLE) }],
    usage: { input_tokens: 1000, output_tokens: 2000, cache_read_input_tokens: 3000, cache_creation_input_tokens: 0 },
  });
  const ann = await new ClaudeEngine(ctx, client).annotate("Wir unterschreiben morgen den Vertrag.", "de", "returning");
  expect(ann.notes[0]!.n).toBe(1);
  const expected = costUsd(ctx.settings.prices["claude-opus-5-5"]!, 1000, 2000, 3000, 0);
  expect(await ctx.store.monthSpend()).toBeCloseTo(expected, 10);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const c = captured as any;
  expect(c.output_config.format.type).toBe("json_schema");
  expect(c.output_config.format.schema).toEqual(annotationJsonSchema((await catalog()).noteKinds));
  expect(c.system[0].cache_control).toEqual({ type: "ephemeral" });
  expect(c.system[0].text).toBe((await catalog()).systemPrompt("de"));
  expect(c.betas).toBeUndefined();
});

test("the Claude engine sends images", async () => {
  const ctx = await testContext();
  const body = { title: "Manga page", pieces: [{ kind: "speech", text: "行くぞ！", speaker: "" }] };
  const { captured, client } = fakeClaude({
    model: "claude-haiku-5-5",
    stop_reason: "end_turn",
    content: [{ type: "text", text: JSON.stringify(body) }],
    usage: { input_tokens: 1500, output_tokens: 40, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
  });
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x20, 0x66, 0x61, 0x6b, 0x65]); // "\x89PNG fake"
  const found = await new ClaudeEngine(ctx, client).extract(png, "image/png");
  expect(found.pieces[0]!.text).toBe("行くぞ！");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const block = (captured as any).messages[0].content[0];
  expect(block.type).toBe("image");
  expect(block.source.media_type).toBe("image/png");
  expect(block.source.data).toBe(Buffer.from(png).toString("base64"));
  expect(await ctx.store.monthSpend()).toBeGreaterThan(0);
});

test("refusals and long answers are explained", async () => {
  const ctx = await testContext();
  const usage = { input_tokens: 1, output_tokens: 1 };
  for (const [stop, message] of [["refusal", "declined"], ["max_tokens", "Too long"]] as const) {
    const { client } = fakeClaude({ stop_reason: stop, content: [], usage });
    await expect(new ClaudeEngine(ctx, client).annotate("x", "de", "beginner")).rejects.toThrow(message);
  }
});

test("server-side fallback uses the beta API", async () => {
  const ctx = await testContext({ settings: { claudeServerSideFallback: true } });
  const { captured, client } = fakeClaude({
    stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(SAMPLE) }],
    usage: { input_tokens: 1, output_tokens: 1 },
  });
  await new ClaudeEngine(ctx, client).annotate("x", "de", "beginner");
  expect(captured.betas).toEqual(["server-side-fallback-2026-07-01"]);
  expect(captured.fallbacks).toBe("default");
});

test("level and language reach the engine", async () => {
  const ctx = await testContext();
  const sub = new StubEngine("claude", await sampleAnnotation());
  const router = new Router(ctx, enginesOf(sub, new StubEngine("gemini", new EngineError("x"))));
  await router.setLevel("fr", "beginner");
  await router.annotate("Bonjour tout le monde.", "fr");
  expect(sub.last).toEqual(["fr", "beginner"]);
  // A different level is a different cache entry, so it calls the engine again.
  await router.setLevel("fr", "advanced");
  await router.annotate("Bonjour tout le monde.", "fr");
  expect(sub.calls).toBe(2);
  expect(await router.cached("Bonjour tout le monde.", "fr")).not.toBeNull();
  expect(await router.cached("Bonjour tout le monde.", "es")).toBeNull();
});

test("default levels and language come from config", async () => {
  const ctx = await testContext();
  const router = new Router(ctx, enginesOf(new StubEngine("claude", await sampleAnnotation())));
  expect(await router.lang()).toBe(ctx.settings.defaultLang);
  expect(await router.level("de")).toBe(ctx.settings.levels.de);
  await router.setLang("ja");
  expect(await router.lang()).toBe("ja");
  await expect(router.setLang("xx")).rejects.toBeInstanceOf(RangeError);
  await expect(router.setLevel("de", "expert")).rejects.toBeInstanceOf(RangeError);
});

test("extract falls back like annotate", async () => {
  const ctx = await testContext();
  const found = { title: "t", pieces: [] };
  const sub = new StubEngine("claude", await sampleAnnotation(), "stub", new UsageLimitError("limit"));
  const api = new StubEngine("gemini", await sampleAnnotation(), "stub", found);
  const router = new Router(ctx, enginesOf(sub, api));
  await router.setFallback("gemini");
  const result = await router.extract(new Uint8Array([1]), "image/png");
  expect(result.engine).toBe("gemini");
  expect(result.found).toEqual(found);
});

test("old and unknown saved engines resolve", async () => {
  const ctx = await testContext();
  const router = new Router(ctx, enginesOf(
    new StubEngine("claude", await sampleAnnotation()), new StubEngine("gemini", await sampleAnnotation()),
  ));
  await ctx.store.setSetting("engine", "api"); // the old name for Claude's API
  expect(await router.engineName()).toBe("claude");
  await ctx.store.setSetting("engine", "something-not-installed");
  expect(await router.engineName()).toBe("claude");
  await router.setFallback("claude"); // the same as the engine: no fallback
  expect(await router.fallbackName()).toBe("");
  await expect(router.setEngine("nope")).rejects.toBeInstanceOf(RangeError);
});

test("concurrency is limited", async () => {
  const ctx = await testContext({ settings: { concurrency: 2 } });
  let running = 0;
  let most = 0;
  const slow = new StubEngine("claude", await sampleAnnotation());
  const ann = await sampleAnnotation();
  slow.annotate = async () => {
    running++;
    most = Math.max(most, running);
    await new Promise((r) => setTimeout(r, 20));
    running--;
    return ann;
  };
  const router = new Router(ctx, enginesOf(slow));
  await Promise.all(["a", "b", "c", "d", "e"].map((t) => router.annotate(`Satz ${t}.`, "de")));
  expect(most).toBe(2);
});

test("Claude API errors are translated with a next step", async () => {
  const Anthropic = (await import("@anthropic-ai/sdk")).default;
  const ctx = await testContext();
  const failing = (exc: unknown) => {
    const stream = () => ({ finalMessage: async () => { throw exc; } });
    return new ClaudeEngine(ctx, { messages: { stream }, beta: { messages: { stream } } } as unknown as ClaudeClient);
  };
  const apiError = (status: number, message: string) =>
    new Anthropic.APIError(status, { type: "error", error: { type: "x", message } }, undefined, new Headers());
  await expect(failing(apiError(401, "invalid x-api-key")).annotate("x", "de", "beginner"))
    .rejects.toThrow("Anthropic rejected the API key (invalid x-api-key). Set it again with set-api-key.command");
  await expect(failing(apiError(429, "slow down")).annotate("x", "de", "beginner")).rejects.toBeInstanceOf(UsageLimitError);
  await expect(failing(apiError(400, "Your credit balance is too low")).annotate("x", "de", "beginner"))
    .rejects.toThrow("credits exhausted");
  await expect(failing(apiError(500, "boom")).annotate("x", "de", "beginner")).rejects.toThrow("API error 500: boom");
  await expect(failing(new Anthropic.APIConnectionError({ message: "down" })).annotate("x", "de", "beginner"))
    .rejects.toThrow("Could not reach the Anthropic API.");
});
