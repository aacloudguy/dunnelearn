/**
 * Study mode, step 2: reading with recall. Each step is one structured engine call,
 * counted toward the monthly spend cap like annotation (Ollama stays on this computer).
 *
 * - `questions()`: the page's 3–5 key points, as questions; 2–3 are marked for a pretest
 *   before reading. Cached per page text, language, level and prompt version.
 * - `recall()`: "Close the book". The reader writes what they remember; the engine
 *   compares it with the key points. The reply quotes the page's own sentences for what
 *   was missed. Only the score is kept, never the text.
 * - `keep()`: chosen key points become "point" cards in the FSRS deck (the daily digest).
 *
 * If you change prompts/study-*.md, bump STUDY_PROMPT_VERSION (not CURRENT_VERSION).
 */

import { type Engine, type EngineContext, EngineError, parseModel } from "./engines/index.ts";
import { isLevel, LEVEL_BRIEF } from "./languages.ts";
import { CodedError } from "./messages.ts";
import {
  type Block,
  type Page,
  RecallFeedback,
  recallJsonSchema,
  type StudyPoint,
  StudyPoints,
  studyPointsJsonSchema,
} from "./models.ts";
import type { Router } from "./router.ts";
import { type CardView, cardView, type Study } from "./study.ts";
import { pyStrip, sha256Hex } from "./text.ts";

export const STUDY_PROMPT_VERSION = "s2";
/** Long pages (a big Reddit thread) are cut here; the key points come from the start. */
export const MAX_PAGE_CHARS = 20000;
export const MAX_RECALL_CHARS = 6000;
export const MAX_POINTS = 5;
const STUDY_BLOCK_KINDS = new Set<Block["kind"]>(["heading", "para", "comment", "bubble"]);

/** Thrown when there's nothing to study on a page, or no key points yet (with a code for the UI). */
export class RecallError extends CodedError {
  override name = "RecallError";
}

const squash = (text: string) => pyStrip(text).replace(/\s+/gu, " ");

/** The blocks worth recalling, and whether the page was cut short. */
export function studyBlocks(page: Page): { blocks: Block[]; truncated: boolean } {
  const blocks: Block[] = [];
  let used = 0;
  for (const block of page.blocks) {
    if (!STUDY_BLOCK_KINDS.has(block.kind) || !pyStrip(block.text)) continue;
    if (used + block.text.length > MAX_PAGE_CHARS && blocks.length) return { blocks, truncated: true };
    blocks.push(block);
    used += block.text.length;
  }
  return { blocks, truncated: false };
}

function brief(level: string): string {
  return isLevel(level) ? LEVEL_BRIEF[level] : LEVEL_BRIEF.intermediate;
}

export function questionsPrompt(langName: string, level: string, page: Page, blocks: Block[], truncated: boolean): string {
  const body = blocks.map((b) => `[block ${b.id}] ${squash(b.text)}`).join("\n");
  return (
    `Target language: ${langName}.\nReader's level: ${brief(level)}\n` +
    `Page title: ${squash(page.title) || "(none)"}\n` +
    (truncated ? "The page is long; this is its first part.\n" : "") +
    `\n<page>\n${body}\n</page>`
  );
}

export function recallPrompt(
  langName: string,
  level: string,
  blocks: readonly Block[],
  points: readonly StudyPoint[],
  recall: string,
  pretest: ReadonlyMap<number, string>,
): string {
  // The page itself too: the reader may recall (or get wrong) details outside the key points.
  const page = blocks.map((b) => `[block ${b.id}] ${squash(b.text)}`).join("\n");
  const list = points.map((p, i) => `${i + 1}. ${p.answer_en} (${p.answer_tl}) [page: "${squash(p.quote)}"]`).join("\n");
  const asked = [...pretest.entries()]
    .map(([n, answer]) => `${n}. ${points[n - 1]!.question_en} → reader answered: ${answer.trim() ? `"${squash(answer)}"` : "(skipped)"}`)
    .join("\n");
  return (
    `Target language: ${langName}.\nReader's level: ${brief(level)}\n\n` +
    `<page>\n${page}\n</page>\n\n` +
    `<key_points>\n${list}\n</key_points>\n\n` +
    (asked ? `<pretest>\n${asked}\n</pretest>\n\n` : "") +
    `<recall>\n${recall}\n</recall>`
  );
}

/**
 * Keep only points the page backs up: the quote must be in a block (the block id is
 * corrected if the engine named the wrong one). A point whose quote can't be found keeps
 * its block if that exists, with no quote; the UI then shows the paragraph itself.
 */
export function checkPoints(points: readonly StudyPoint[], blocks: readonly Block[]): StudyPoint[] {
  const out: StudyPoint[] = [];
  for (const p of points) {
    const quote = squash(p.quote);
    const home = quote ? blocks.find((b) => squash(b.text).includes(quote)) : undefined;
    if (home) out.push({ ...p, quote, block: home.id });
    else if (blocks.some((b) => b.id === p.block)) out.push({ ...p, quote: "" });
    if (out.length === MAX_POINTS) break;
  }
  return out;
}

export interface PointView extends StudyPoint {
  /** 1-based, as the recall prompt and the UI number them. */
  n: number;
}

export class Recall {
  private readonly ctx: EngineContext;
  private readonly router: Router;
  private readonly study: Study;

  constructor(ctx: EngineContext, router: Router, study: Study) {
    this.ctx = ctx;
    this.router = router;
    this.study = study;
  }

  private async key(page: Page, blocks: Block[], lang: string, level: string): Promise<string> {
    const text = blocks.map((b) => `${b.id}\x00${squash(b.text)}`).join("\x01");
    // English readers keep the key they always had; another reader's language is part of it.
    const own = await this.router.own();
    const version = own === "en" ? STUDY_PROMPT_VERSION : `${STUDY_PROMPT_VERSION}:${own}`;
    return sha256Hex(`${version}\x00${lang}\x00${level}\x00${page.title}\x00${text}`);
  }

  private async system(task: "questions" | "recall", lang: string): Promise<string> {
    const prompt = this.ctx.catalog.studyPrompt(task, lang, await this.router.own());
    if (!prompt) throw new RecallError("This copy of DunneLearn has no study prompts (prompts/study-*.md).");
    return prompt;
  }

  /** The cached key points, if this page has them at the reader's current level. */
  async cachedPoints(page: Page, lang: string): Promise<{ points: PointView[]; engine: string; model: string } | null> {
    const level = await this.router.level(lang);
    const { blocks } = studyBlocks(page);
    const hit = await this.ctx.store.getStudyPage(await this.key(page, blocks, lang, level));
    if (!hit) return null;
    const parsed = StudyPoints.safeParse(JSON.parse(hit.json));
    if (!parsed.success) return null;
    return { points: parsed.data.points.map((p, i) => ({ ...p, n: i + 1 })), engine: hit.engine, model: hit.model };
  }

  /** The page's key points as questions (one engine call, then cached). */
  async questions(page: Page, lang: string) {
    const cached = await this.cachedPoints(page, lang);
    if (cached) return { ...cached, cached: true, note: "" };
    const level = await this.router.level(lang);
    const { blocks, truncated } = studyBlocks(page);
    if (!blocks.length) throw new RecallError("There's no text on this page to recall.", "recallNoText");
    const langName = this.ctx.catalog.language(lang).name;
    const result = await this.router.structured(
      await this.system("questions", lang),
      questionsPrompt(langName, level, page, blocks, truncated),
      studyPointsJsonSchema(),
      (raw: string, engine: Engine) => {
        const points = checkPoints(parseModel(StudyPoints, raw, engine.label).points, blocks);
        if (!points.length) throw new EngineError(`${engine.label} found no key points this page backs up.`);
        return points;
      },
    );
    await this.ctx.store.putStudyPage(
      await this.key(page, blocks, lang, level),
      page.url,
      lang,
      JSON.stringify({ points: result.value }),
      result.engine,
      result.model,
    );
    return {
      points: result.value.map((p, i) => ({ ...p, n: i + 1 })),
      engine: result.engine,
      model: result.model,
      cached: false,
      note: result.note,
    };
  }

  /**
   * Compare what the reader remembers with the key points. `pretest` maps point numbers to
   * the answers given before reading ("" = skipped). Missed points come back with the
   * page's own sentence and paragraph, so the reader can look them up at once.
   */
  async recall(page: Page, lang: string, text: string, pretest: ReadonlyMap<number, string> = new Map()) {
    const recall = pyStrip(text);
    if (!recall) throw new RecallError("Write down what you remember first, even a few words.", "recallEmpty");
    if (recall.length > MAX_RECALL_CHARS) throw new RecallError(`Please keep it under ${MAX_RECALL_CHARS} characters.`, "recallTooLong", { max: MAX_RECALL_CHARS });
    const known = await this.cachedPoints(page, lang);
    if (!known) throw new RecallError("This page has no key points yet; ask for them first.", "recallNoPoints");
    const { points } = known;
    for (const n of pretest.keys()) {
      if (!points[n - 1]) throw new RecallError(`There is no key point ${n}.`, "recallNoPoint", { n });
    }
    const level = await this.router.level(lang);
    const langName = this.ctx.catalog.language(lang).name;
    const result = await this.router.structured(
      await this.system("recall", lang),
      recallPrompt(langName, level, studyBlocks(page).blocks, points, recall, pretest),
      recallJsonSchema(),
      (raw: string, engine: Engine) => parseModel(RecallFeedback, raw, engine.label),
    );
    const fb = result.value;
    const byN = new Map(fb.points.filter((p) => points[p.n - 1]).map((p) => [p.n, p]));
    const merged = points.map((p) => ({ ...p, result: byN.get(p.n)?.result ?? "missed", comment: byN.get(p.n)?.comment ?? "" }));
    const pre = [...pretest.keys()].map((n) => {
      const r = fb.pretest.find((x) => x.n === n);
      const answered = (pretest.get(n) ?? "").trim() !== "";
      return { n, result: answered ? (r?.result ?? "wrong") : "skipped", comment: r?.comment ?? "" };
    });
    const covered = merged.filter((p) => p.result === "covered").length;
    const partly = merged.filter((p) => p.result === "partly").length;
    await this.ctx.store.logRecall({
      ts: this.study.now().getTime() / 1000,
      lang,
      page_url: page.url,
      points: merged.length,
      covered,
      partly,
      pretest: pre.length,
      pretest_right: pre.filter((p) => p.result === "right").length,
    });
    return {
      points: merged,
      pretest: pre,
      mistakes: fb.mistakes.filter((m) => m.n === 0 || points[m.n - 1]).slice(0, 5),
      language: fb.language.slice(0, 3),
      summary: fb.summary,
      score: merged.length ? (covered + partly / 2) / merged.length : 0,
      engine: result.engine,
      model: result.model,
      note: result.note,
    };
  }

  /** "Keep these": add the chosen key points to the deck as point cards. */
  async keep(page: Page, lang: string, ns: readonly number[], important = false): Promise<CardView[]> {
    const known = await this.cachedPoints(page, lang);
    if (!known) throw new RecallError("This page has no key points yet.", "recallNoPoints");
    const cards: CardView[] = [];
    for (const n of new Set(ns)) {
      const p = known.points[n - 1];
      if (!p) throw new RecallError(`There is no key point ${n}.`, "recallNoPoint", { n });
      cards.push(cardView(await this.study.addPoint(lang, p, { url: page.url, title: page.title }, important)));
    }
    return cards;
  }
}
