/**
 * SQLite storage: annotation cache, page cache, word log, settings and API spend.
 * Same tables and cache keys as DunneLearn's earlier Python app, so its `data/` folder
 * can be imported as it is.
 */

import { type Annotation, annotationSchema, Page } from "./models.ts";
import type { Db, Row } from "./platform.ts";
import { pyStrip, sha256Hex } from "./text.ts";

export { pyStrip };

const SCHEMA = `
CREATE TABLE IF NOT EXISTS annotations (
    key TEXT PRIMARY KEY, engine TEXT, model TEXT, json TEXT NOT NULL, created REAL
);
CREATE TABLE IF NOT EXISTS pages (
    url TEXT PRIMARY KEY, json TEXT NOT NULL, fetched REAL
);
CREATE TABLE IF NOT EXISTS seen (
    lang TEXT NOT NULL DEFAULT 'de', lemma TEXT NOT NULL, gloss TEXT, gender TEXT, pos TEXT,
    count INTEGER NOT NULL DEFAULT 0, first_seen REAL, last_seen REAL, example TEXT,
    PRIMARY KEY (lang, lemma)
);
CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS api_spend (
    id INTEGER PRIMARY KEY AUTOINCREMENT, ts REAL, month TEXT, model TEXT,
    input_tokens INTEGER, output_tokens INTEGER, cache_read INTEGER, cache_write INTEGER,
    usd REAL
);
`;

/**
 * Study mode (desktop app only; the Python app never reads these). A card is a snapshot
 * of what the reader starred, plus its FSRS state; times are Unix seconds.
 */
const STUDY_SCHEMA = `
CREATE TABLE IF NOT EXISTS cards (
    id INTEGER PRIMARY KEY AUTOINCREMENT, lang TEXT NOT NULL, kind TEXT NOT NULL,
    lemma TEXT NOT NULL, payload TEXT NOT NULL, page_url TEXT NOT NULL DEFAULT '',
    page_title TEXT NOT NULL DEFAULT '', created REAL NOT NULL,
    status TEXT NOT NULL DEFAULT 'active', status_changed REAL,
    important INTEGER NOT NULL DEFAULT 0, leech INTEGER NOT NULL DEFAULT 0,
    due REAL NOT NULL, stability REAL NOT NULL DEFAULT 0, difficulty REAL NOT NULL DEFAULT 0,
    elapsed_days REAL NOT NULL DEFAULT 0, scheduled_days REAL NOT NULL DEFAULT 0,
    learning_steps INTEGER NOT NULL DEFAULT 0, reps INTEGER NOT NULL DEFAULT 0,
    lapses INTEGER NOT NULL DEFAULT 0, state INTEGER NOT NULL DEFAULT 0, last_review REAL,
    UNIQUE (lang, kind, lemma, page_url)
);
CREATE INDEX IF NOT EXISTS cards_due ON cards (lang, status, due);
CREATE TABLE IF NOT EXISTS review_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT, card_id INTEGER NOT NULL, lang TEXT NOT NULL,
    ts REAL NOT NULL, rating INTEGER NOT NULL, verdict TEXT NOT NULL DEFAULT '',
    duration_ms INTEGER NOT NULL DEFAULT 0, state_before INTEGER NOT NULL,
    elapsed_days REAL NOT NULL DEFAULT 0, scheduled_before REAL NOT NULL DEFAULT 0,
    scheduled_after REAL NOT NULL DEFAULT 0, retrievability REAL, early INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS review_log_ts ON review_log (lang, ts);
CREATE TABLE IF NOT EXISTS study_ignore (
    lang TEXT NOT NULL, lemma TEXT NOT NULL, created REAL, PRIMARY KEY (lang, lemma)
);
CREATE TABLE IF NOT EXISTS study_pages (
    key TEXT PRIMARY KEY, url TEXT NOT NULL, lang TEXT NOT NULL, json TEXT NOT NULL,
    engine TEXT, model TEXT, created REAL
);
CREATE TABLE IF NOT EXISTS recall_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT, ts REAL NOT NULL, lang TEXT NOT NULL,
    page_url TEXT NOT NULL, points INTEGER NOT NULL, covered INTEGER NOT NULL,
    partly INTEGER NOT NULL, pretest INTEGER NOT NULL DEFAULT 0,
    pretest_right INTEGER NOT NULL DEFAULT 0
);
`;

/** A "Close the book" result, without what the reader wrote (only the counts). */
export interface RecallRow {
  ts: number;
  lang: string;
  page_url: string;
  points: number;
  covered: number;
  partly: number;
  pretest: number;
  pretest_right: number;
}

export const CARD_STATUSES = ["active", "known", "ignored"] as const;
export type CardStatus = (typeof CARD_STATUSES)[number];

/** FSRS's part of a card, as stored. */
export interface Schedule {
  due: number;
  stability: number;
  difficulty: number;
  elapsed_days: number;
  scheduled_days: number;
  learning_steps: number;
  reps: number;
  lapses: number;
  /** ts-fsrs State: 0 new, 1 learning, 2 review, 3 relearning. */
  state: number;
  last_review: number | null;
}

export interface CardRow extends Schedule {
  id: number;
  lang: string;
  kind: string;
  lemma: string;
  /** JSON snapshot (see core/study.ts). */
  payload: string;
  page_url: string;
  page_title: string;
  created: number;
  status: CardStatus;
  status_changed: number | null;
  important: number;
  leech: number;
}

export interface NewCard {
  lang: string;
  kind: string;
  lemma: string;
  payload: string;
  page_url: string;
  page_title: string;
  important: boolean;
}

export interface ReviewRow {
  card_id: number;
  lang: string;
  ts: number;
  rating: number;
  verdict: string;
  duration_ms: number;
  state_before: number;
  elapsed_days: number;
  scheduled_before: number;
  scheduled_after: number;
  retrievability: number | null;
  early: number;
}

const CARD_COLUMNS =
  "id, lang, kind, lemma, payload, page_url, page_title, created, status, status_changed, " +
  "important, leech, due, stability, difficulty, elapsed_days, scheduled_days, learning_steps, " +
  "reps, lapses, state, last_review";

/** `lang = ?` or every language (study sessions may mix languages). */
function langFilter(lang: string | null): [string, string[]] {
  return lang === null ? ["1 = 1", []] : ["lang = ?", [lang]];
}

function toCard(row: Row): CardRow {
  const num = (k: string) => Number(row[k]);
  const optional = (k: string) => (row[k] === null || row[k] === undefined ? null : Number(row[k]));
  return {
    id: num("id"),
    lang: String(row.lang),
    kind: String(row.kind),
    lemma: String(row.lemma),
    payload: String(row.payload),
    page_url: String(row.page_url),
    page_title: String(row.page_title),
    created: num("created"),
    status: String(row.status) as CardStatus,
    status_changed: optional("status_changed"),
    important: num("important"),
    leech: num("leech"),
    due: num("due"),
    stability: num("stability"),
    difficulty: num("difficulty"),
    elapsed_days: num("elapsed_days"),
    scheduled_days: num("scheduled_days"),
    learning_steps: num("learning_steps"),
    reps: num("reps"),
    lapses: num("lapses"),
    state: num("state"),
    last_review: optional("last_review"),
  };
}

const MIGRATE_SEEN_V1 = `
ALTER TABLE seen RENAME TO seen_v1;
CREATE TABLE seen (
    lang TEXT NOT NULL DEFAULT 'de', lemma TEXT NOT NULL, gloss TEXT, gender TEXT,
    pos TEXT, count INTEGER NOT NULL DEFAULT 0, first_seen REAL, last_seen REAL,
    example TEXT, PRIMARY KEY (lang, lemma)
);
INSERT INTO seen
    (lang, lemma, gloss, gender, pos, count, first_seen, last_seen, example)
    SELECT 'de', lemma, gloss, gender, pos, count, first_seen, last_seen, example
    FROM seen_v1;
DROP TABLE seen_v1;
`;

/** Bump whenever a prompt changes; older annotations are then redone when next needed. */
export const CURRENT_VERSION = "v3";

export function annotationKey(text: string, promptVersion: string): Promise<string> {
  return sha256Hex(`${promptVersion}\x00${pyStrip(text)}`);
}

/** English readers keep the key they always had; any other reader's language is part of it. */
export function languageKey(text: string, lang: string, level: string, own = "en"): Promise<string> {
  return annotationKey(text, `${CURRENT_VERSION}:${lang}:${level}${own === "en" ? "" : `:${own}`}`);
}

export function currentMonth(now: Date = new Date()): string {
  return now.toISOString().slice(0, 7);
}

export interface SpendRecord {
  model: string;
  input_tokens: number;
  output_tokens: number;
  cache_read: number;
  cache_write: number;
  usd: number;
}

export interface SeenWord {
  lemma: string;
  gloss: string | null;
  gender: string | null;
  pos: string | null;
  count: number;
  first_seen: number | null;
  last_seen: number | null;
  example: string | null;
}

const nowSeconds = () => Date.now() / 1000;

export class Store {
  readonly db: Db;
  private readonly annotation: ReturnType<typeof annotationSchema>;

  private constructor(db: Db, noteKinds: readonly string[]) {
    this.db = db;
    this.annotation = annotationSchema(noteKinds);
  }

  /** Opens (and if needed creates or migrates) the database. */
  static async open(db: Db, noteKinds: readonly string[]): Promise<Store> {
    const store = new Store(db, noteKinds);
    await store.migrateSeen();
    await db.exec(SCHEMA);
    await db.exec(STUDY_SCHEMA);
    return store;
  }

  /** v1 kept one German word list; v2 keeps one per language. */
  private async migrateSeen(): Promise<void> {
    const cols = (await this.db.all<{ name: string }>("PRAGMA table_info(seen)")).map((r) => r.name);
    if (cols.length === 0 || cols.includes("lang")) return;
    await this.db.exec(MIGRATE_SEEN_V1);
  }

  close(): Promise<void> {
    return this.db.close();
  }

  // ---- annotations
  async getAnnotation(
    key: string,
  ): Promise<{ annotation: Annotation; engine: string; model: string } | null> {
    const rows = await this.db.all<{ json: string; engine: string; model: string }>(
      "SELECT json, engine, model FROM annotations WHERE key = ?",
      [key],
    );
    const row = rows[0];
    if (!row) return null;
    const annotation = this.annotation.parse(JSON.parse(row.json)) as Annotation;
    return { annotation, engine: row.engine, model: row.model };
  }

  async putAnnotation(key: string, ann: Annotation, engine: string, model: string): Promise<void> {
    await this.db.run("INSERT OR REPLACE INTO annotations VALUES (?, ?, ?, ?, ?)", [
      key,
      engine,
      model,
      JSON.stringify(ann),
      nowSeconds(),
    ]);
  }

  // ---- pages
  async getPage(url: string, maxAgeSeconds: number): Promise<Page | null> {
    const rows = await this.db.all<{ json: string; fetched: number }>(
      "SELECT json, fetched FROM pages WHERE url = ?",
      [url],
    );
    const row = rows[0];
    if (!row) return null;
    const stored = url.startsWith("paste:") || url.startsWith("image:");
    if (stored || nowSeconds() - row.fetched <= maxAgeSeconds) {
      return Page.parse(JSON.parse(row.json));
    }
    return null;
  }

  async putPage(page: Page): Promise<void> {
    await this.db.run("INSERT OR REPLACE INTO pages VALUES (?, ?, ?)", [
      page.url,
      JSON.stringify(page),
      nowSeconds(),
    ]);
  }

  // ---- word log
  async logSeen(
    lang: string,
    lemma: string,
    gloss: string,
    gender: string,
    pos: string,
    example: string,
  ): Promise<number> {
    const now = nowSeconds();
    await this.db.run(
      `INSERT INTO seen
         (lang, lemma, gloss, gender, pos, count, first_seen, last_seen, example)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)
       ON CONFLICT(lang, lemma) DO UPDATE SET count = count + 1,
         last_seen = excluded.last_seen, gloss = excluded.gloss,
         example = excluded.example`,
      [lang, lemma, gloss, gender, pos, now, now, example],
    );
    const rows = await this.db.all<{ count: number }>(
      "SELECT count FROM seen WHERE lang = ? AND lemma = ?",
      [lang, lemma],
    );
    return Number(rows[0]!.count);
  }

  async seenWords(lang: string, limit = 2000): Promise<SeenWord[]> {
    const rows = await this.db.all(
      "SELECT lemma, gloss, gender, pos, count, first_seen, last_seen, example " +
        "FROM seen WHERE lang = ? ORDER BY last_seen DESC LIMIT ?",
      [lang, limit],
    );
    // An imported library may hold anything in a column.
    return rows.map((r) => ({ ...r, count: Number(r.count) || 0 }) as unknown as SeenWord);
  }

  async seenCounts(lang: string): Promise<Record<string, number>> {
    const rows = await this.db.all<{ lemma: string; count: number }>(
      "SELECT lemma, count FROM seen WHERE lang = ?",
      [lang],
    );
    return Object.fromEntries(rows.map((r) => [r.lemma, Number(r.count)]));
  }

  // ---- settings
  async getSetting(key: string): Promise<string | null> {
    const rows = await this.db.all<Row>("SELECT value FROM kv WHERE key = ?", [key]);
    return rows[0] ? String(rows[0].value) : null;
  }

  async setSetting(key: string, value: string): Promise<void> {
    await this.db.run("INSERT OR REPLACE INTO kv VALUES (?, ?)", [key, value]);
  }

  // ---- API spend
  async recordSpend(rec: SpendRecord, now: Date = new Date()): Promise<void> {
    await this.db.run(
      "INSERT INTO api_spend (ts, month, model, input_tokens, output_tokens, cache_read, " +
        "cache_write, usd) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      [
        now.getTime() / 1000,
        currentMonth(now),
        rec.model,
        rec.input_tokens,
        rec.output_tokens,
        rec.cache_read,
        rec.cache_write,
        rec.usd,
      ],
    );
  }

  async monthSpend(month: string = currentMonth()): Promise<number> {
    const rows = await this.db.all<{ total: number }>(
      "SELECT COALESCE(SUM(usd), 0) AS total FROM api_spend WHERE month = ?",
      [month],
    );
    return Number(rows[0]!.total);
  }

  // ---- study cards
  /** Adds a card (new, due now), or returns the one already there. Un-ignores the word. */
  async addCard(card: NewCard, now: number = nowSeconds()): Promise<CardRow> {
    await this.db.run(
      "INSERT OR IGNORE INTO cards (lang, kind, lemma, payload, page_url, page_title, created, " +
        "important, due) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [card.lang, card.kind, card.lemma, card.payload, card.page_url, card.page_title, now, card.important ? 1 : 0, now],
    );
    await this.db.run("DELETE FROM study_ignore WHERE lang = ? AND lemma = ?", [card.lang, card.lemma]);
    // Already in the deck but known or ignored: adding it again brings it back.
    await this.db.run(
      "UPDATE cards SET status = 'active', status_changed = ? " +
        "WHERE lang = ? AND kind = ? AND lemma = ? AND page_url = ? AND status <> 'active'",
      [now, card.lang, card.kind, card.lemma, card.page_url],
    );
    const rows = await this.db.all(
      `SELECT ${CARD_COLUMNS} FROM cards WHERE lang = ? AND kind = ? AND lemma = ? AND page_url = ?`,
      [card.lang, card.kind, card.lemma, card.page_url],
    );
    return toCard(rows[0]!);
  }

  async card(id: number): Promise<CardRow | null> {
    const rows = await this.db.all(`SELECT ${CARD_COLUMNS} FROM cards WHERE id = ?`, [id]);
    return rows[0] ? toCard(rows[0]) : null;
  }

  /** Active cards due by `now` (new cards are due from the moment they are added). */
  async dueCards(lang: string | null, now: number): Promise<CardRow[]> {
    const [where, params] = langFilter(lang);
    const rows = await this.db.all(
      `SELECT ${CARD_COLUMNS} FROM cards WHERE ${where} AND status = 'active' AND due <= ? ORDER BY due`,
      [...params, now],
    );
    return rows.map(toCard);
  }

  /** Reviewed, active cards not yet due that the reader finds hardest. */
  async strugglingCards(lang: string | null, now: number, limit: number): Promise<CardRow[]> {
    const [where, params] = langFilter(lang);
    const rows = await this.db.all(
      `SELECT ${CARD_COLUMNS} FROM cards WHERE ${where} AND status = 'active' AND due > ? ` +
        "AND state = 2 AND (lapses > 0 OR difficulty >= 7) " +
        "ORDER BY lapses DESC, difficulty DESC, due LIMIT ?",
      [...params, now, limit],
    );
    return rows.map(toCard);
  }

  async listCards(lang: string): Promise<CardRow[]> {
    const rows = await this.db.all(
      `SELECT ${CARD_COLUMNS} FROM cards WHERE lang = ? ORDER BY created DESC`,
      [lang],
    );
    return rows.map(toCard);
  }

  async saveSchedule(id: number, s: Schedule, leech: boolean): Promise<void> {
    await this.db.run(
      "UPDATE cards SET due = ?, stability = ?, difficulty = ?, elapsed_days = ?, " +
        "scheduled_days = ?, learning_steps = ?, reps = ?, lapses = ?, state = ?, " +
        "last_review = ?, leech = ? WHERE id = ?",
      [
        s.due, s.stability, s.difficulty, s.elapsed_days, s.scheduled_days, s.learning_steps,
        s.reps, s.lapses, s.state, s.last_review, leech ? 1 : 0, id,
      ],
    );
  }

  /** "I know this now" / "Don't learn" / back to active. Ignoring also hides the word from suggestions. */
  async setCardStatus(id: number, status: CardStatus, now: number = nowSeconds()): Promise<void> {
    await this.db.run("UPDATE cards SET status = ?, status_changed = ? WHERE id = ?", [status, now, id]);
    const card = await this.card(id);
    if (!card) return;
    if (status === "ignored") {
      await this.db.run("INSERT OR IGNORE INTO study_ignore VALUES (?, ?, ?)", [card.lang, card.lemma, now]);
    } else {
      await this.db.run("DELETE FROM study_ignore WHERE lang = ? AND lemma = ?", [card.lang, card.lemma]);
    }
  }

  async setImportant(id: number, important: boolean): Promise<void> {
    await this.db.run("UPDATE cards SET important = ? WHERE id = ?", [important ? 1 : 0, id]);
  }

  /** Lemmas already in the deck (any status) or on the ignore list. */
  async studiedLemmas(lang: string): Promise<Set<string>> {
    const rows = await this.db.all<{ lemma: string }>(
      "SELECT lemma FROM cards WHERE lang = ? UNION SELECT lemma FROM study_ignore WHERE lang = ?",
      [lang, lang],
    );
    return new Set(rows.map((r) => String(r.lemma)));
  }

  async logReview(r: ReviewRow): Promise<void> {
    await this.db.run(
      "INSERT INTO review_log (card_id, lang, ts, rating, verdict, duration_ms, state_before, " +
        "elapsed_days, scheduled_before, scheduled_after, retrievability, early) " +
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [
        r.card_id, r.lang, r.ts, r.rating, r.verdict, r.duration_ms, r.state_before,
        r.elapsed_days, r.scheduled_before, r.scheduled_after, r.retrievability, r.early,
      ],
    );
  }

  async reviewsSince(lang: string | null, since: number): Promise<ReviewRow[]> {
    const [where, params] = langFilter(lang);
    const rows = await this.db.all(
      "SELECT card_id, lang, ts, rating, verdict, duration_ms, state_before, elapsed_days, " +
        `scheduled_before, scheduled_after, retrievability, early FROM review_log WHERE ${where} ` +
        "AND ts >= ? ORDER BY ts",
      [...params, since],
    );
    return rows.map((r) => ({
      card_id: Number(r.card_id),
      lang: String(r.lang),
      ts: Number(r.ts),
      rating: Number(r.rating),
      verdict: String(r.verdict),
      duration_ms: Number(r.duration_ms),
      state_before: Number(r.state_before),
      elapsed_days: Number(r.elapsed_days),
      scheduled_before: Number(r.scheduled_before),
      scheduled_after: Number(r.scheduled_after),
      retrievability: r.retrievability === null ? null : Number(r.retrievability),
      early: Number(r.early),
    }));
  }

  /** When each word was first met while reading (for the vocabulary-growth chart). */
  async seenFirstDates(lang: string): Promise<number[]> {
    const rows = await this.db.all<{ first_seen: number }>(
      "SELECT first_seen FROM seen WHERE lang = ? AND first_seen IS NOT NULL ORDER BY first_seen",
      [lang],
    );
    return rows.map((r) => Number(r.first_seen));
  }

  // ---- study: a page's key points (cached), and recall scores
  async getStudyPage(key: string): Promise<{ json: string; engine: string; model: string } | null> {
    const rows = await this.db.all<{ json: string; engine: string; model: string }>(
      "SELECT json, engine, model FROM study_pages WHERE key = ?",
      [key],
    );
    const row = rows[0];
    return row ? { json: String(row.json), engine: String(row.engine), model: String(row.model) } : null;
  }

  async putStudyPage(key: string, url: string, lang: string, json: string, engine: string, model: string): Promise<void> {
    await this.db.run("INSERT OR REPLACE INTO study_pages VALUES (?, ?, ?, ?, ?, ?, ?)", [
      key, url, lang, json, engine, model, nowSeconds(),
    ]);
  }

  async logRecall(r: RecallRow): Promise<void> {
    await this.db.run(
      "INSERT INTO recall_log (ts, lang, page_url, points, covered, partly, pretest, pretest_right) " +
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      [r.ts, r.lang, r.page_url, r.points, r.covered, r.partly, r.pretest, r.pretest_right],
    );
  }

  async recalls(lang: string): Promise<RecallRow[]> {
    const rows = await this.db.all(
      "SELECT ts, lang, page_url, points, covered, partly, pretest, pretest_right FROM recall_log " +
        "WHERE lang = ? ORDER BY ts",
      [lang],
    );
    return rows.map((r) => ({
      ts: Number(r.ts),
      lang: String(r.lang),
      page_url: String(r.page_url),
      points: Number(r.points),
      covered: Number(r.covered),
      partly: Number(r.partly),
      pretest: Number(r.pretest),
      pretest_right: Number(r.pretest_right),
    }));
  }

  async stats(): Promise<{ annotations: Record<string, number> }> {
    const rows = await this.db.all<{ engine: string; n: number }>(
      "SELECT engine, COUNT(*) AS n FROM annotations GROUP BY engine",
    );
    return { annotations: Object.fromEntries(rows.map((r) => [r.engine, Number(r.n)])) };
  }
}
