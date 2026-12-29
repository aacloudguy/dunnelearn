/**
 * Study mode: an opt-in review deck built from what the reader starred while reading
 * (desktop app only; the Python app has no study mode).
 *
 * - Scheduling is FSRS (ts-fsrs). "Important" cards ask for a higher retention, so they
 *   come back a little sooner. FSRS itself already brings hard cards back sooner.
 * - Answers are checked here, without an engine: typed production, not recognition.
 * - Sessions are short and interleaved; a card missed in a session comes back once
 *   near its end (the UI does that), and spare time goes to a few struggling cards.
 * - `progress()` gathers the dashboard's reports.
 */

import { type Card as FsrsCard, type FSRS, fsrs, generatorParameters, type Grade, Rating, State } from "ts-fsrs";
import { z } from "zod";

import type { Catalog } from "./languages.ts";
import type { Annotation, StudyPoint } from "./models.ts";
import type { CardRow, CardStatus, ReviewRow, Schedule, Store } from "./store.ts";

export const CARD_KINDS = ["cloze", "say", "why", "point"] as const;
export type CardKind = (typeof CARD_KINDS)[number];

/** Cards a reader can star in a page (point cards come from "Close the book", step 2). */
export const STARRABLE: readonly CardKind[] = ["cloze", "say", "why"];

/** Interval at which a card counts as "mature" (the usual spaced-repetition convention). */
export const MATURE_DAYS = 21;
/** Lapses after which a card is a "leech": suggest letting it go instead of drilling it. */
export const LEECH_LAPSES = 6;
/** Extra retention asked of important cards, and the ceiling. */
export const IMPORTANT_BOOST = 0.04;
export const MAX_RETENTION = 0.97;
/** At most this many not-yet-due struggling cards fill a session's spare time. */
export const EXTRA_CARDS = 3;
/** Rough time per card, to size a session (the UI stops at the time cap anyway). */
const SECONDS_PER_CARD = 10;

// ---------------------------------------------------------------- settings

export const StudySettings = z.strictObject({
  enabled: z.boolean(),
  minutes: z.union([z.literal(5), z.literal(10), z.literal(15)]),
  new_per_day: z.int().min(0).max(100),
  retention: z.number().min(0.8).max(0.95),
  interleave_langs: z.boolean(),
  pretest: z.boolean(),
});
export type StudySettings = z.infer<typeof StudySettings>;

export const DEFAULT_STUDY: StudySettings = {
  enabled: false,
  minutes: 10,
  new_per_day: 10,
  retention: 0.9,
  interleave_langs: false,
  pretest: false,
};

const SETTINGS_KEY = "study";

// ---------------------------------------------------------------- card snapshots

export interface TokenSnap {
  t: string;
  lemma: string;
  reading: string;
  gloss: string;
  gender: string;
  pos: string;
  form: string;
  case: string;
}

export interface NoteSnap {
  n: number;
  kind: string;
  anchor: string;
  title: string;
  body: string;
}

/** What a card keeps from the page, so it outlives cache bumps and pruned pages. */
export interface CardPayload {
  sentence: { tl: string; en: string };
  token?: TokenSnap;
  note?: NoteSnap;
  /** A key point of a page ("Close the book"): the question, and the answer it wants. */
  point?: { question_tl: string; question_en: string; answer_tl: string; answer_en: string; quote: string };
  /** The paragraph's block id on its page, for "open the page". */
  block?: number;
}

/** Thrown for a request that names a sentence, word or note the annotation doesn't have. */
export class CardError extends Error {
  override name = "CardError";
}

/** Cut a card's snapshot out of a paragraph's annotation. */
export function snapshot(
  ann: Annotation,
  kind: CardKind,
  where: { s?: number; t?: number; n?: number; block?: number },
): { lemma: string; payload: CardPayload } {
  const block = where.block;
  if (kind === "why") {
    const note = ann.notes.find((x) => x.n === where.n);
    if (!note) throw new CardError(`This paragraph has no note ${String(where.n)}.`);
    // The sentence the note belongs to: the given one if it refers to the note, else the first that does.
    const refers = (i: number) => ann.sentences[i]?.tokens.some((tok) => tok.notes.includes(note.n)) ?? false;
    let s = where.s !== undefined && refers(where.s) ? where.s : ann.sentences.findIndex((_, i) => refers(i));
    if (s < 0) s = 0;
    const sentence = ann.sentences[s];
    if (!sentence) throw new CardError("This paragraph has no sentences.");
    const { n, kind: noteKind, anchor, title, body } = note;
    return {
      lemma: anchor || title,
      payload: { sentence: { tl: sentence.tl, en: sentence.en }, note: { n, kind: noteKind, anchor, title, body }, block },
    };
  }
  if (kind !== "cloze" && kind !== "say") throw new CardError(`Cards of kind '${kind}' can't be starred.`);
  const sentence = where.s === undefined ? undefined : ann.sentences[where.s];
  const tok = sentence && where.t !== undefined ? sentence.tokens[where.t] : undefined;
  if (!sentence || !tok) throw new CardError("That word isn't in this paragraph's annotation.");
  if (!tok.lemma.trim()) throw new CardError("That word has no dictionary form to learn.");
  const { t, lemma, reading, gloss, gender, pos, form } = tok;
  return {
    lemma,
    payload: {
      sentence: { tl: sentence.tl, en: sentence.en },
      token: { t, lemma, reading, gloss, gender, pos, form, case: tok.case },
      block,
    },
  };
}

export function parsePayload(card: CardRow): CardPayload {
  return JSON.parse(card.payload) as CardPayload;
}

// ---------------------------------------------------------------- checking answers

export type Verdict = "right" | "almost" | "wrong" | "self";
export type Reason = "" | "accent" | "typo" | "article" | "capital" | "reading" | "gender";

export interface Check {
  verdict: Verdict;
  /** Why it was only "almost" (or why "wrong" when the word was right but the article not). */
  reason: Reason;
  /** The answer to show. */
  expected: string;
  /** The rating the UI preselects (the reader may change it). */
  suggested: Grade;
}

/**
 * Articles that are part of a noun's lemma, per language (see each languages/<code>/prompt.md).
 * A new language with articles in its lemmas adds a line here.
 */
const ARTICLES: Record<string, readonly string[]> = {
  de: ["der", "die", "das"],
  fr: ["le", "la", "les", "l'"],
  es: ["el", "la", "los", "las"],
};

const EDGE_PUNCT = /^[\s.,!?;:¡¿«»"'„“”‚‘’…。、！？「」『』（）()-]+|[\s.,!?;:¡¿«»"„“”‚‘’…。、！？「」『』（）()-]+$/gu;

export function normalise(text: string): string {
  return text.normalize("NFC").replace(/[’‘`´]/gu, "'").replace(EDGE_PUNCT, "").replace(/\s+/gu, " ").trim();
}

/** "l'hôpital (m)" → "l'hôpital": the lemma's gender tag isn't part of the answer. */
function stripGenderTag(lemma: string): string {
  return lemma.replace(/\s*\((?:m|f|n|pl)\)\s*$/u, "");
}

function stripMarks(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").normalize("NFC");
}

function toHiragana(text: string): string {
  return text.replace(/[ァ-ヶ]/gu, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
}

function editDistance(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]!;
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const up = prev[j]!;
      prev[j] = Math.min(up + 1, prev[j - 1]! + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = up;
    }
  }
  return prev[b.length]!;
}

function splitArticle(text: string, lang: string): [string, string] {
  for (const art of ARTICLES[lang] ?? []) {
    const lower = text.toLowerCase();
    if (art.endsWith("'") ? lower.startsWith(art) : lower.startsWith(art + " ")) {
      return [art, text.slice(art.length).trim()];
    }
  }
  return ["", text];
}

const SUGGEST: Record<"right" | "almost" | "wrong", Grade> = {
  right: Rating.Good,
  almost: Rating.Hard,
  wrong: Rating.Again,
};

/** Compare one typed word or phrase with the expected one. */
type Graded = Exclude<Verdict, "self">;

function compare(typed: string, expected: string, latin: boolean, noun: boolean): [Graded, Reason] {
  if (typed === expected) return ["right", ""];
  if (typed.toLowerCase() === expected.toLowerCase()) {
    // A German noun written in lower case is a spelling mistake; elsewhere case hardly matters here.
    return noun && expected[0] !== expected[0]?.toLowerCase() ? ["almost", "capital"] : ["right", ""];
  }
  if (!latin) return ["wrong", ""];
  const t = typed.toLowerCase();
  const e = expected.toLowerCase();
  if (stripMarks(t) === stripMarks(e)) return ["almost", "accent"];
  if (e.length >= 5 && editDistance(t, e) <= 1) return ["almost", "typo"];
  return ["wrong", ""];
}

/**
 * Check a typed answer. Cloze cards want the word as it stood in the sentence; "say"
 * cards want the dictionary form, with its article where the language's lemmas have one
 * (that tests the gender). Japanese also accepts the kana reading. "why" and "point"
 * cards are rated by the reader after seeing the answer.
 */
export function checkAnswer(card: Pick<CardRow, "kind" | "lang">, payload: CardPayload, typedRaw: string, catalog: Catalog): Check {
  const tok = payload.token;
  if ((card.kind !== "cloze" && card.kind !== "say") || !tok) {
    const expected = payload.note?.body ?? payload.point?.answer_tl ?? "";
    return { verdict: "self", reason: "", expected, suggested: Rating.Good };
  }
  const latin = catalog.language(card.lang).script === "latin";
  const noun = card.lang === "de" && (tok.pos === "noun" || tok.pos === "name");
  const typed = normalise(typedRaw);
  const expected = normalise(card.kind === "cloze" ? tok.t : stripGenderTag(tok.lemma));
  const result = (verdict: Graded, reason: Reason = ""): Check => ({
    verdict,
    reason,
    expected,
    suggested: SUGGEST[verdict],
  });
  if (!typed) return result("wrong");

  // Japanese: the kana reading (in hiragana or katakana) is as good as the kanji.
  if (!latin) {
    const kana = card.kind === "cloze" || tok.t === tok.lemma ? normalise(tok.reading) : "";
    if (kana && toHiragana(typed) === toHiragana(kana)) return result("right", "reading");
    if (toHiragana(typed) === toHiragana(expected)) return result("right");
    return result("wrong");
  }

  if (card.kind === "say") {
    const [wantArt, wantBare] = splitArticle(expected, card.lang);
    if (wantArt) {
      const [gotArt, gotBare] = splitArticle(typed, card.lang);
      const [verdict, reason] = compare(gotBare, wantBare, latin, noun);
      if (verdict === "wrong") return result("wrong");
      if (!gotArt) return result("almost", "article");
      // The word is right but the article says another gender: that's the point of the card.
      if (gotArt.toLowerCase() !== wantArt.toLowerCase()) return result("wrong", "gender");
      return result(verdict, reason);
    }
  }
  const [verdict, reason] = compare(typed, expected, latin, noun);
  return result(verdict, reason);
}

/** A cloze prompt: the sentence around the blank (the word's first occurrence). */
export function clozeParts(payload: CardPayload): { before: string; after: string } | null {
  const tok = payload.token;
  if (!tok) return null;
  const i = payload.sentence.tl.indexOf(tok.t);
  if (i < 0) return null;
  return { before: payload.sentence.tl.slice(0, i), after: payload.sentence.tl.slice(i + tok.t.length) };
}

// ---------------------------------------------------------------- interleaving

/**
 * Reorder a session so neighbours differ: never two cards from the same sentence in a
 * row, and where possible a different kind of card and a different page from the last.
 * Order of priority is otherwise kept.
 */
export function interleave<T extends { kind: string; page_url: string; sentence: string }>(cards: readonly T[]): T[] {
  const left = [...cards];
  const out: T[] = [];
  while (left.length) {
    const prev = out[out.length - 1];
    const score = (c: T) =>
      !prev ? 0 : (c.sentence === prev.sentence ? 4 : 0) + (c.kind === prev.kind ? 1 : 0) + (c.page_url === prev.page_url ? 1 : 0);
    let best = 0;
    for (let i = 1; i < left.length && score(left[best]!) > 0; i++) {
      if (score(left[i]!) < score(left[best]!)) best = i;
    }
    out.push(left.splice(best, 1)[0]!);
  }
  return out;
}

// ---------------------------------------------------------------- dates

const DAY = 86400;

/** The reader's local calendar day, as YYYY-MM-DD. */
export function dayKey(seconds: number): string {
  const d = new Date(seconds * 1000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Local midnight at the start of the day `seconds` falls in. */
export function startOfDay(seconds: number): number {
  const d = new Date(seconds * 1000);
  d.setHours(0, 0, 0, 0);
  return d.getTime() / 1000;
}

function addDays(seconds: number, days: number): number {
  const d = new Date(seconds * 1000);
  d.setDate(d.getDate() + days);
  return d.getTime() / 1000;
}

// ---------------------------------------------------------------- the API's views

export interface CardView {
  id: number;
  lang: string;
  kind: CardKind;
  lemma: string;
  page_url: string;
  page_title: string;
  important: boolean;
  leech: boolean;
  status: CardStatus;
  /** 0 new, 1 learning, 2 review, 3 relearning. */
  state: number;
  lapses: number;
  reps: number;
  difficulty: number;
  due: number;
  payload: CardPayload;
  cloze: { before: string; after: string } | null;
}

export function cardView(card: CardRow): CardView {
  const payload = parsePayload(card);
  return {
    id: card.id,
    lang: card.lang,
    kind: card.kind as CardKind,
    lemma: card.lemma,
    page_url: card.page_url,
    page_title: card.page_title,
    important: card.important === 1,
    leech: card.leech === 1,
    status: card.status,
    state: card.state,
    lapses: card.lapses,
    reps: card.reps,
    difficulty: Math.round(card.difficulty * 100) / 100,
    due: card.due,
    payload,
    cloze: card.kind === "cloze" ? clozeParts(payload) : null,
  };
}

function toFsrs(card: Schedule): FsrsCard {
  return {
    due: new Date(card.due * 1000),
    stability: card.stability,
    difficulty: card.difficulty,
    elapsed_days: card.elapsed_days,
    scheduled_days: card.scheduled_days,
    learning_steps: card.learning_steps,
    reps: card.reps,
    lapses: card.lapses,
    state: card.state as State,
    last_review: card.last_review === null ? undefined : new Date(card.last_review * 1000),
  };
}

function fromFsrs(card: FsrsCard): Schedule {
  return {
    due: card.due.getTime() / 1000,
    stability: card.stability,
    difficulty: card.difficulty,
    elapsed_days: card.elapsed_days,
    scheduled_days: card.scheduled_days,
    learning_steps: card.learning_steps,
    reps: card.reps,
    lapses: card.lapses,
    state: card.state,
    last_review: card.last_review ? card.last_review.getTime() / 1000 : null,
  };
}

const GRADES: readonly Grade[] = [Rating.Again, Rating.Hard, Rating.Good, Rating.Easy];

export function isGrade(value: unknown): value is Grade {
  return typeof value === "number" && (GRADES as readonly number[]).includes(value);
}

// ---------------------------------------------------------------- Study

export class Study {
  private readonly store: Store;
  private readonly catalog: Catalog;
  /** The clock (tests and the app's debug clock move it). */
  readonly now: () => Date;

  constructor(store: Store, catalog: Catalog, now: () => Date = () => new Date()) {
    this.store = store;
    this.catalog = catalog;
    this.now = now;
  }

  private nowSeconds(): number {
    return this.now().getTime() / 1000;
  }

  async settings(): Promise<StudySettings> {
    const raw = await this.store.getSetting(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_STUDY };
    try {
      const parsed = StudySettings.partial().safeParse(JSON.parse(raw));
      return { ...DEFAULT_STUDY, ...(parsed.success ? parsed.data : {}) };
    } catch {
      return { ...DEFAULT_STUDY };
    }
  }

  /** Change some settings; throws a ZodError (the API's 422) if any value is out of range. */
  async saveSettings(patch: unknown): Promise<StudySettings> {
    const changes = StudySettings.partial().parse(patch);
    const next = { ...(await this.settings()), ...changes };
    await this.store.setSetting(SETTINGS_KEY, JSON.stringify(next));
    return next;
  }

  private scheduler(retention: number, important: boolean): FSRS {
    const request_retention = important ? Math.min(MAX_RETENTION, retention + IMPORTANT_BOOST) : retention;
    return fsrs(generatorParameters({ request_retention, enable_fuzz: true }));
  }

  async add(
    lang: string,
    kind: CardKind,
    ann: Annotation,
    where: { s?: number; t?: number; n?: number; block?: number },
    page: { url: string; title: string },
    important = false,
  ): Promise<CardView> {
    const { lemma, payload } = snapshot(ann, kind, where);
    const row = await this.store.addCard(
      { lang, kind, lemma, payload: JSON.stringify(payload), page_url: page.url, page_title: page.title, important },
      this.nowSeconds(),
    );
    if (important && row.important !== 1) {
      await this.store.setImportant(row.id, true);
      row.important = 1;
    }
    return cardView(row);
  }

  /** A key point from "Close the book" as a point card (the question is its key). */
  async addPoint(lang: string, p: StudyPoint, page: { url: string; title: string }, important = false): Promise<CardRow> {
    const payload: CardPayload = {
      sentence: { tl: p.answer_tl, en: p.answer_en },
      point: { question_tl: p.question_tl, question_en: p.question_en, answer_tl: p.answer_tl, answer_en: p.answer_en, quote: p.quote },
      block: p.block,
    };
    const row = await this.store.addCard(
      { lang, kind: "point", lemma: p.question_tl, payload: JSON.stringify(payload), page_url: page.url, page_title: page.title, important },
      this.nowSeconds(),
    );
    if (important && row.important !== 1) {
      await this.store.setImportant(row.id, true);
      row.important = 1;
    }
    return row;
  }

  async update(id: number, change: { status?: CardStatus; important?: boolean }): Promise<CardView> {
    const card = await this.store.card(id);
    if (!card) throw new CardError(`No card ${id}.`);
    if (change.status) await this.store.setCardStatus(id, change.status, this.nowSeconds());
    if (change.important !== undefined) await this.store.setImportant(id, change.important);
    return cardView((await this.store.card(id))!);
  }

  async list(lang: string): Promise<CardView[]> {
    return (await this.store.listCards(lang)).map(cardView);
  }

  /** Which of these lemmas could still be offered for the deck (not in it, not ignored). */
  async candidates(lang: string, lemmas: readonly string[]): Promise<string[]> {
    const taken = await this.store.studiedLemmas(lang);
    return [...new Set(lemmas)].filter((l) => l && !taken.has(l));
  }

  private async newCardsToday(lang: string | null): Promise<number> {
    const since = startOfDay(this.nowSeconds());
    return (await this.store.reviewsSince(lang, since)).filter((r) => r.state_before === State.New).length;
  }

  /** Cards waiting now: due reviews plus the new cards today's allowance still admits. */
  async dueCount(lang: string): Promise<{ due: number; reviews: number; new: number }> {
    const s = await this.settings();
    const scope = s.interleave_langs ? null : lang;
    const due = await this.store.dueCards(scope, this.nowSeconds());
    const reviews = due.filter((c) => c.state !== State.New).length;
    const newLeft = Math.max(0, s.new_per_day - (await this.newCardsToday(scope)));
    const fresh = Math.min(newLeft, due.length - reviews);
    return { due: reviews + fresh, reviews, new: fresh };
  }

  /**
   * One session: due cards first (important, then learning steps, then the most
   * forgotten), then today's new cards, interleaved; `extra` holds a few struggling
   * cards for spare time at the end.
   */
  async session(lang: string, minutes?: number) {
    const s = await this.settings();
    const length = minutes ?? s.minutes;
    const scope = s.interleave_langs ? null : lang;
    const now = this.now();
    const nowS = now.getTime() / 1000;
    const budget = Math.max(12, Math.ceil((length * 60) / SECONDS_PER_CARD));
    const due = await this.store.dueCards(scope, nowS);
    const f = this.scheduler(s.retention, false);
    const recall = (c: CardRow) => f.get_retrievability(toFsrs(c), now, false);
    const learning = (c: CardRow) => c.state === State.Learning || c.state === State.Relearning;
    const reviews = due
      .filter((c) => c.state !== State.New)
      .map((c) => ({ c, r: recall(c) }))
      .sort((a, b) => b.c.important - a.c.important || Number(learning(b.c)) - Number(learning(a.c)) || a.r - b.r)
      .map((x) => x.c);
    const newLeft = Math.max(0, s.new_per_day - (await this.newCardsToday(scope)));
    const fresh = due
      .filter((c) => c.state === State.New)
      .sort((a, b) => b.important - a.important || a.created - b.created)
      .slice(0, newLeft);
    const picked = reviews.slice(0, budget);
    picked.push(...fresh.slice(0, Math.max(0, budget - picked.length)));
    const views = picked.map(cardView);
    const order = interleave(views.map((v) => ({ ...v, sentence: v.payload.sentence.tl })));
    const extra =
      picked.length < budget ? (await this.store.strugglingCards(scope, nowS, EXTRA_CARDS)).map(cardView) : [];
    return {
      minutes: length,
      cards: order.map(({ sentence: _sentence, ...v }) => v),
      extra,
      left_for_later: reviews.length + Math.min(fresh.length, newLeft) - picked.length,
    };
  }

  /** Check a typed answer and show what each rating would do (seconds until due). */
  async check(id: number, typed: string) {
    const card = await this.store.card(id);
    if (!card) throw new CardError(`No card ${id}.`);
    const s = await this.settings();
    const check = checkAnswer(card, parsePayload(card), typed, this.catalog);
    const now = this.now();
    const preview = this.scheduler(s.retention, card.important === 1).repeat(toFsrs(card), now);
    const intervals: Record<string, number> = {};
    for (const g of GRADES) intervals[g] = Math.round((preview[g].card.due.getTime() - now.getTime()) / 1000);
    return { ...check, intervals };
  }

  /** Record a rating. Returns the new due date and whether the card just became a leech. */
  async answer(id: number, rating: Grade, verdict: Verdict | "" = "", durationMs = 0) {
    const card = await this.store.card(id);
    if (!card) throw new CardError(`No card ${id}.`);
    const s = await this.settings();
    const now = this.now();
    const nowS = now.getTime() / 1000;
    const f = this.scheduler(s.retention, card.important === 1);
    const before = toFsrs(card);
    const retrievability = card.state === State.New ? null : f.get_retrievability(before, now, false);
    const next = fromFsrs(f.next(before, now, rating).card);
    const becameLeech = card.leech === 0 && next.lapses >= LEECH_LAPSES;
    await this.store.saveSchedule(id, next, card.leech === 1 || becameLeech);
    await this.store.logReview({
      card_id: id,
      lang: card.lang,
      ts: nowS,
      rating,
      verdict,
      duration_ms: Math.max(0, Math.min(Math.round(durationMs), 30 * 60 * 1000)),
      state_before: card.state,
      elapsed_days: card.last_review === null ? 0 : (nowS - card.last_review) / DAY,
      scheduled_before: card.scheduled_days,
      scheduled_after: next.scheduled_days,
      retrievability,
      early: card.state !== State.New && card.due > nowS ? 1 : 0,
    });
    return { due: next.due, leech: becameLeech, again: rating === Rating.Again };
  }

  // ---------------------------------------------------------------- dashboard

  /**
   * Everything the learning dashboard draws, for one language. The retention and
   * calibration figures are flagged as early estimates until there is enough history.
   */
  async progress(lang: string) {
    const s = await this.settings();
    const nowS = this.nowSeconds();
    const today = startOfDay(nowS);
    const cards = await this.store.listCards(lang);
    const reviews = await this.store.reviewsSince(lang, 0);

    // Card states now.
    const active = cards.filter((c) => c.status === "active");
    const counts = {
      new: active.filter((c) => c.state === State.New).length,
      learning: active.filter((c) => c.state === State.Learning || c.state === State.Relearning).length,
      young: active.filter((c) => c.state === State.Review && c.scheduled_days < MATURE_DAYS).length,
      mature: active.filter((c) => c.state === State.Review && c.scheduled_days >= MATURE_DAYS).length,
      known: cards.filter((c) => c.status === "known").length,
      ignored: cards.filter((c) => c.status === "ignored").length,
      important: active.filter((c) => c.important === 1).length,
      leeches: active.filter((c) => c.leech === 1).length,
    };

    // Activity per day.
    const byDay = new Map<string, { reviews: number; passed: number; seconds: number }>();
    for (const r of reviews) {
      const k = dayKey(r.ts);
      const d = byDay.get(k) ?? { reviews: 0, passed: 0, seconds: 0 };
      d.reviews++;
      if (r.rating > Rating.Again) d.passed++;
      d.seconds += r.duration_ms / 1000;
      byDay.set(k, d);
    }
    const days = [...byDay.entries()].map(([day, d]) => ({ day, ...d, seconds: Math.round(d.seconds) }));

    // Streak: consecutive days with reviews, ending today (or yesterday, if today isn't done yet).
    const active_days = new Set(byDay.keys());
    let current = 0;
    let cursor = active_days.has(dayKey(today)) ? today : addDays(today, -1);
    while (active_days.has(dayKey(cursor))) {
      current++;
      cursor = addDays(cursor, -1);
    }
    let longest = 0;
    let run = 0;
    let prevDay: number | null = null;
    for (const day of [...active_days].sort()) {
      const t = new Date(`${day}T00:00:00`).getTime() / 1000;
      run = prevDay !== null && dayKey(addDays(prevDay, 1)) === day ? run + 1 : 1;
      longest = Math.max(longest, run);
      prevDay = t;
    }

    const todayRows = reviews.filter((r) => r.ts >= today);

    // True retention: reviews of cards already in review (not new, not learning steps).
    const graded = reviews.filter((r) => r.state_before === State.Review);
    const pass = (rows: ReviewRow[]) => ({ passed: rows.filter((r) => r.rating > Rating.Again).length, n: rows.length });
    const isMature = (r: ReviewRow) => r.scheduled_before >= MATURE_DAYS;
    const weeks = [];
    const thisWeek = addDays(today, -((new Date(today * 1000).getDay() + 6) % 7)); // Monday
    for (let w = 11; w >= 0; w--) {
      const start = addDays(thisWeek, -7 * w);
      const end = addDays(start, 7);
      const rows = graded.filter((r) => r.ts >= start && r.ts < end);
      weeks.push({ week: dayKey(start), young: pass(rows.filter((r) => !isMature(r))), mature: pass(rows.filter(isMature)) });
    }

    // Calibration: FSRS's predicted recall against what actually happened.
    const BUCKETS = [0, 0.5, 0.7, 0.8, 0.85, 0.9, 0.95, 1.0001];
    const calibration = [];
    for (let i = 0; i < BUCKETS.length - 1; i++) {
      const lo = BUCKETS[i]!;
      const hi = BUCKETS[i + 1]!;
      const rows = graded.filter((r) => r.retrievability !== null && r.retrievability >= lo && r.retrievability < hi);
      if (!rows.length) continue;
      calibration.push({
        lo,
        hi: Math.min(1, hi),
        predicted: rows.reduce((a, r) => a + r.retrievability!, 0) / rows.length,
        actual: pass(rows).passed / rows.length,
        n: rows.length,
      });
    }

    // Growth over time: cards added, words learned (first reached mature, or marked known), words met.
    const events: [number, "cards" | "learned" | "seen"][] = [];
    for (const c of cards) events.push([c.created, "cards"]);
    const learnedAt = new Map<number, number>();
    for (const r of reviews) if (r.scheduled_after >= MATURE_DAYS && !learnedAt.has(r.card_id)) learnedAt.set(r.card_id, r.ts);
    for (const c of cards) {
      if (c.status === "known" && c.status_changed !== null && !learnedAt.has(c.id)) learnedAt.set(c.id, c.status_changed);
    }
    for (const ts of learnedAt.values()) events.push([ts, "learned"]);
    for (const ts of await this.store.seenFirstDates(lang)) events.push([ts, "seen"]);
    events.sort((a, b) => a[0] - b[0]);
    const growth: { day: string; cards: number; learned: number; seen: number }[] = [];
    const total = { cards: 0, learned: 0, seen: 0 };
    for (const [ts, kind] of events) {
      total[kind]++;
      const day = dayKey(ts);
      const last = growth[growth.length - 1];
      if (last && last.day === day) Object.assign(last, total);
      else growth.push({ day, ...total });
    }

    // Forecast: reviews due each of the next 30 days (today includes anything overdue).
    const forecast = [];
    for (let d = 0; d < 30; d++) {
      const end = addDays(today, d + 1);
      const start = d === 0 ? -Infinity : addDays(today, d);
      forecast.push({ day: dayKey(addDays(today, d)), due: active.filter((c) => c.state !== State.New && c.due >= start && c.due < end).length });
    }

    const hardest = active
      .filter((c) => c.reps > 0)
      .sort((a, b) => b.lapses - a.lapses || b.difficulty - a.difficulty)
      .slice(0, 10)
      .map(cardView);

    // "Close the book": how much of each page the reader recalled.
    const recalls = (await this.store.recalls(lang)).map((r) => ({
      day: dayKey(r.ts),
      score: r.points ? (r.covered + r.partly / 2) / r.points : 0,
      points: r.points,
      pretest: r.pretest,
      pretest_right: r.pretest_right,
    }));

    const firstReview = reviews[0]?.ts;
    const spanDays = firstReview === undefined ? 0 : Math.floor((nowS - firstReview) / DAY) + 1;
    const matureReviews = graded.filter(isMature).length;
    return {
      lang,
      target_retention: s.retention,
      counts,
      today: {
        reviews: todayRows.length,
        seconds: Math.round(todayRows.reduce((a, r) => a + r.duration_ms, 0) / 1000),
        new_cards: todayRows.filter((r) => r.state_before === State.New).length,
      },
      streak: { current, longest },
      totals: {
        reviews: reviews.length,
        days_active: active_days.size,
        span_days: spanDays,
        mature_reviews: matureReviews,
        accuracy: reviews.length ? pass(reviews).passed / reviews.length : null,
      },
      retention: { all: pass(graded), young: pass(graded.filter((r) => !isMature(r))), mature: pass(graded.filter(isMature)), weeks },
      calibration,
      growth,
      days,
      forecast,
      hardest,
      recall: {
        sessions: recalls.length,
        average: recalls.length ? recalls.reduce((a, r) => a + r.score, 0) / recalls.length : null,
        recent: recalls.slice(-30),
      },
      /** Until these hold, the UI labels retention and calibration as early, best-effort estimates. */
      reliable: {
        retention: matureReviews >= 30,
        calibration: graded.length >= 100 && spanDays >= 14,
      },
    };
  }
}
