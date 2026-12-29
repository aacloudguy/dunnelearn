// Study mode, step 2: key points, "Close the book" recall, and keeping points as cards.
import { describe, expect, test } from "vitest";

import { Api, HttpError } from "../api.ts";
import { ClaudeEngine, type ClaudeClient, type ClaudeMessage } from "../engines/claude.ts";
import { GeminiEngine, type GeminiClient } from "../engines/gemini.ts";
import { OllamaEngine } from "../engines/ollama.ts";
import type { Block, Page, StudyPoint } from "../models.ts";
import { checkPoints, MAX_POINTS, studyBlocks } from "../recall.ts";
import { Router } from "../router.ts";
import { dispatch } from "../routes.ts";
import { enginesOf, ROOT, sampleAnnotation, StubEngine, testContext } from "./helpers.ts";

const TEXT = "Der Rat hat die Abstimmung verschoben.\n\nGrund ist eine Prüfung der Finanzen durch das Land.";

const point = (over: Partial<StudyPoint> = {}): StudyPoint => ({
  question_tl: "Was hat der Rat gemacht?",
  question_en: "What did the council do?",
  answer_tl: "Er hat die Abstimmung verschoben.",
  answer_en: "It postponed the vote.",
  quote: "Der Rat hat die Abstimmung verschoben.",
  block: 0,
  pretest: true,
  ...over,
});
const POINTS = {
  points: [
    point(),
    point({
      question_en: "Why?", question_tl: "Warum?", answer_en: "A state audit of the finances.", answer_tl: "Eine Prüfung.",
      quote: "Grund ist eine Prüfung der Finanzen durch das Land.", block: 0, pretest: false, // wrong block: corrected
    }),
  ],
};
const FEEDBACK = {
  points: [{ n: 1, result: "covered", comment: "" }],
  pretest: [{ n: 1, result: "right", comment: "Good guess." }],
  mistakes: [{ claim: "the mayor resigned", correction: "Nobody resigned.", n: 0 }],
  language: [{ original: "der Abstimmung", corrected: "die Abstimmung", why: "Abstimmung is feminine." }],
  summary: "You remembered the delay.",
};

/** An engine that answers study calls from a script. */
class StudyStub extends StubEngine {
  replies: string[];
  seen: { system: string; user: string; schema: Record<string, unknown> }[] = [];

  constructor(name: string, replies: unknown[]) {
    super(name, new Error("not used"));
    this.replies = replies.map((r) => (typeof r === "string" ? r : JSON.stringify(r)));
  }

  async structured(system: string, user: string, schema: Record<string, unknown>): Promise<string> {
    this.seen.push({ system, user, schema });
    const next = this.replies.shift();
    if (next === undefined) throw new Error("no more replies");
    return next;
  }
}

async function makeApi(engine: StubEngine) {
  const ctx = await testContext();
  const other = new StubEngine("gemini", await sampleAnnotation());
  const api = await Api.create({
    platform: ctx.platform, root: ROOT, settings: ctx.settings, store: ctx.store,
    router: (x) => new Router(x, enginesOf(engine, other)),
  });
  const page = await api.paste({ title: "Rat", text: TEXT }, "de");
  const id = (start: string) => page.page.blocks.find((b) => b.text.startsWith(start))!.id;
  return { api, url: page.page.url, rat: id("Der Rat"), grund: id("Grund") };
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
const coded = async (p: Promise<unknown>) => {
  try {
    await p;
    return null;
  } catch (exc) {
    if (exc instanceof HttpError) return { code: exc.code, params: exc.params };
    throw exc;
  }
};

// ---------------------------------------------------------------- pure helpers

test("checkPoints keeps what the page backs up and fixes the block", () => {
  const blocks: Block[] = [
    { id: 0, kind: "para", text: "Eins  zwei\ndrei.", lang: "de", href: "", meta: "", depth: 0 },
    { id: 4, kind: "para", text: "Vier fünf.", lang: "de", href: "", meta: "", depth: 0 },
  ];
  const out = checkPoints(
    [point({ quote: "Eins zwei drei.", block: 4 }), point({ quote: "made up", block: 4 }), point({ quote: "invented", block: 9 })],
    blocks,
  );
  expect(out.map((p) => [p.block, p.quote])).toEqual([[0, "Eins zwei drei."], [4, ""]]);
  expect(checkPoints(Array.from({ length: 9 }, () => point({ quote: "Vier fünf.", block: 4 })), blocks)).toHaveLength(MAX_POINTS);
});

test("studyBlocks skips meta and links", () => {
  const page: Page = {
    url: "u", title: "t", site: "s", lang: "de", is_index: false, image: "",
    blocks: [
      { id: 0, kind: "meta", text: "by X", lang: "en", href: "", meta: "", depth: 0 },
      { id: 1, kind: "link", text: "Home", lang: "en", href: "/", meta: "", depth: 0 },
      { id: 2, kind: "para", text: "Text.", lang: "de", href: "", meta: "", depth: 0 },
    ],
  };
  expect(studyBlocks(page).blocks.map((b) => b.id)).toEqual([2]);
});

// ---------------------------------------------------------------- the flow

describe("reading with recall", () => {
  test("questions, recall, keep", async () => {
    const engine = new StudyStub("claude", [POINTS, FEEDBACK]);
    const { api, url, rat, grund } = await makeApi(engine);

    const q = await api.questions({ url, lang: "de" });
    expect(q.cached).toBe(false);
    expect(q.points.map((p) => [p.n, p.block, p.pretest])).toEqual([[1, rat, true], [2, grund, false]]);
    expect(engine.seen[0]!.system).toContain("German (Deutsch)");
    expect(engine.seen[0]!.user).toContain(`[block ${grund}] Grund ist`);
    expect((engine.seen[0]!.schema.$defs as Record<string, { additionalProperties: boolean }>).StudyPoint!.additionalProperties).toBe(false);
    // Cached: asking again costs nothing.
    expect((await api.questions({ url, lang: "de" })).cached).toBe(true);
    expect(engine.seen).toHaveLength(1);

    const r = await dispatch(api, "POST", "/api/study/recall", { url, lang: "de", text: "Die Abstimmung ist später.", pretest: { "1": "verschoben?" } });
    expect(r.status).toBe(200);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const fb = r.data as any;
    expect(fb.points.map((p: { result: string }) => p.result)).toEqual(["covered", "missed"]);
    // The missed point carries the page's own sentence and paragraph.
    expect(fb.points[1]).toMatchObject({ quote: "Grund ist eine Prüfung der Finanzen durch das Land.", block: grund });
    expect(fb.pretest).toEqual([{ n: 1, result: "right", comment: "Good guess." }]);
    expect(fb.score).toBe(0.5);
    expect(fb.language).toHaveLength(1);
    expect(engine.seen[1]!.user).toContain("<recall>\nDie Abstimmung ist später.\n</recall>");
    // The whole page goes along, so details outside the key points can be checked too.
    const sent = engine.seen[1]!.user;
    expect(sent.slice(sent.indexOf("<page>"), sent.indexOf("</page>"))).toContain(`[block ${grund}] Grund ist`);
    expect(engine.seen[1]!.user).toContain('reader answered: "verschoben?"');

    // Only the score is kept, not the text.
    const prog = await api.progress("de");
    expect(prog.recall).toMatchObject({ sessions: 1, average: 0.5 });
    const rows = await api.ctx.store.db.all("SELECT * FROM recall_log");
    expect(JSON.stringify(rows)).not.toContain("später");

    const kept = await api.keep({ url, lang: "de", n: [2], important: true });
    expect(kept.cards[0]).toMatchObject({ kind: "point", lemma: "Warum?", important: true });
    // Keeping it again is harmless: the same card comes back.
    const again = await api.keep({ url, lang: "de", n: [2] });
    expect(again.cards[0]!.id).toBe(kept.cards[0]!.id);
    expect((await api.ctx.store.db.all("SELECT id FROM cards WHERE kind = 'point'")).length).toBe(1);
    const check = await api.check({ id: kept.cards[0]!.id, typed: "" });
    expect(check).toMatchObject({ verdict: "self", expected: "Eine Prüfung." });
  });

  test("bad output is retried once, then it's a 502", async () => {
    const retried = new StudyStub("claude", ["{not json", POINTS]);
    const ok = await makeApi(retried);
    expect((await ok.api.questions({ url: ok.url, lang: "de" })).points).toHaveLength(2);
    expect(retried.seen).toHaveLength(2);

    const noPoints = new StudyStub("claude", [{ points: [point({ quote: "x", block: 77 })] }, { points: [] }]);
    const bad = await makeApi(noPoints);
    expect(await status(bad.api.questions({ url: bad.url, lang: "de" }))).toBe(502);
  });

  test("an engine without study support says so", async () => {
    const { api, url } = await makeApi(new StubEngine("claude", await sampleAnnotation()));
    await expect(api.questions({ url, lang: "de" })).rejects.toThrow("can't do study tasks");
  });

  test("request mistakes", async () => {
    const { api, url } = await makeApi(new StudyStub("claude", [POINTS]));
    expect(await status(api.questions({ url: "https://never.opened/x", lang: "de" }))).toBe(404);
    expect(await status(api.recallPage({ url, lang: "de", text: "x" }))).toBe(422); // no key points yet
    await api.questions({ url, lang: "de" });
    expect(await status(api.recallPage({ url, lang: "de", text: "   " }))).toBe(422);
    expect(await status(api.recallPage({ url, lang: "de", text: "x".repeat(7000) }))).toBe(422);
    // The UI says these in its own language: each carries a code and its params.
    expect(await coded(api.recallPage({ url, lang: "de", text: "   " }))).toEqual({ code: "recallEmpty", params: {} });
    expect(await coded(api.recallPage({ url, lang: "de", text: "x".repeat(7000) }))).toEqual({ code: "recallTooLong", params: { max: 6000 } });
    expect(await coded(api.keep({ url, lang: "de", n: [5] }))).toEqual({ code: "recallNoPoint", params: { n: 5 } });
    expect(await status(api.recallPage({ url, lang: "de", text: "x", pretest: { "9": "?" } }))).toBe(422);
    expect(await status(api.recallPage({ url, lang: "de", text: "x", pretest: ["a"] }))).toBe(422);
    expect(await status(api.keep({ url, lang: "de", n: [] }))).toBe(422);
    expect(await status(api.keep({ url, lang: "de", n: [5] }))).toBe(422);
  });
});

// ---------------------------------------------------------------- each engine's call

test("Claude, Gemini and Ollama send the study prompt and schema", async () => {
  const schema = { type: "object", additionalProperties: false, properties: {}, required: [] };

  const claudeCalls: Record<string, unknown>[] = [];
  const message: ClaudeMessage = {
    model: "claude-haiku-5-5", stop_reason: "end_turn", content: [{ type: "text", text: "{}" }],
    usage: { input_tokens: 10, output_tokens: 5 },
  };
  const stream = (params: Record<string, unknown>) => {
    claudeCalls.push(params);
    return { finalMessage: async () => message };
  };
  const claudeClient: ClaudeClient = { messages: { stream }, beta: { messages: { stream } } };
  const claudeCtx = await testContext();
  expect(await new ClaudeEngine(claudeCtx, claudeClient).structured("SYS", "USER", schema)).toBe("{}");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const c = claudeCalls[0] as any;
  expect([c.system[0].text, c.messages[0].content, c.output_config.format.schema]).toEqual(["SYS", "USER", schema]);
  expect(await claudeCtx.store.monthSpend()).toBeGreaterThan(0);

  const geminiCalls: Record<string, unknown>[] = [];
  const geminiClient: GeminiClient = {
    models: {
      async generateContent(params) {
        geminiCalls.push(params);
        return { text: "{}", candidates: [{ finishReason: "STOP" }] };
      },
    },
  };
  expect(await new GeminiEngine(await testContext(), geminiClient).structured("SYS", "USER", schema)).toBe("{}");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const g = geminiCalls[0] as any;
  expect([g.config.systemInstruction, g.contents, g.config.responseJsonSchema]).toEqual(["SYS", "USER", schema]);

  const bodies: unknown[] = [];
  const fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    bodies.push(JSON.parse(String(init?.body)));
    return new Response(JSON.stringify({ message: { content: "{}" }, done_reason: "stop" }));
  }) as typeof globalThis.fetch;
  const ollama = new OllamaEngine(await testContext({ settings: { ollamaModel: "qwen3" }, platform: { fetch } }));
  expect(await ollama.structured("SYS", "USER", schema)).toBe("{}");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const o = bodies[0] as any;
  expect([o.messages[0].content, o.messages[1].content, o.format]).toEqual(["SYS", "USER", schema]);
});
