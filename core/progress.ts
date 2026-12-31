/**
 * How each paragraph's annotation is getting on (R6-3b), so the reader can tell slow from
 * stuck: the UI gives each request a ticket and asks GET /api/progress about once a second.
 *
 * Also the timings behind "usually about 0:25": seconds per character for each engine,
 * place (Ollama's address) and model, kept in `kv`. Only timings are kept, never text.
 */

import type { Store } from "./store.ts";

/** What an engine tells while it works. */
export interface ProgressReport {
  /**
   * "loading": the model is being loaded; "writing": the answer is arriving. Before that, when
   * the computer is shared (turnstile.ts): "turn": in line; "token": it asks for a token;
   * "paused": its owner stopped DunneLearn; "working": its turn has come.
   */
  phase?: "loading" | "writing" | "turn" | "token" | "paused" | "working";
  /** Place in line, with "turn". */
  position?: number | null;
  /** With "working": ms spent waiting for the turn, which don't count as work. */
  waited?: number;
  /** Pieces of the answer so far (Ollama: one per streamed chunk, about a token each). */
  tokens?: number;
  /** The share of the model in the graphics card's memory, when less than all of it. */
  partial?: number;
}
export type ProgressSink = (report: ProgressReport) => void;

interface Entry {
  phase: "queued" | "working" | "loading" | "writing" | "turn" | "token" | "paused";
  position: number | null;
  started: number;
  /** When the first piece of the answer arrived, for the rate. */
  firstToken: number;
  tokens: number;
  partial: number | null;
  estimate: number | null;
  engine: string;
  model: string;
  place: string;
}

const MAX_TICKETS = 200;

export class ProgressBoard {
  private readonly entries = new Map<string, Entry>();
  private readonly now: () => number;

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  start(ticket: string): void {
    // A page left mid-way leaves tickets behind: keep the newest few hundred.
    if (this.entries.size >= MAX_TICKETS) this.entries.delete(this.entries.keys().next().value!);
    this.entries.set(ticket, {
      phase: "queued", position: null, started: this.now(), firstToken: 0, tokens: 0, partial: null,
      estimate: null, engine: "", model: "", place: "",
    });
  }

  /** The engine has the paragraph (it waited for a free slot until now). */
  working(ticket: string, info: { engine: string; model: string; place: string; estimate: number | null }): void {
    const e = this.entries.get(ticket);
    if (e) Object.assign(e, info, { phase: "working" });
  }

  report(ticket: string, r: ProgressReport): void {
    const e = this.entries.get(ticket);
    if (!e) return;
    if (r.phase) e.phase = r.phase;
    if (r.position !== undefined) e.position = r.position;
    if (r.waited) e.started = this.now(); // the clock shows the work, beside "usually about 0:25"
    if (r.tokens !== undefined) {
      if (!e.firstToken && r.tokens > 0) e.firstToken = this.now();
      e.tokens = r.tokens;
    }
    if (r.partial !== undefined) e.partial = r.partial;
  }

  end(ticket: string): void {
    this.entries.delete(ticket);
  }

  /** GET /api/progress: every open ticket, with seconds elapsed and the token rate. */
  snapshot(): Record<string, unknown> {
    const now = this.now();
    const out: Record<string, unknown> = {};
    for (const [ticket, e] of this.entries) {
      const writing = e.firstToken ? (now - e.firstToken) / 1000 : 0;
      out[ticket] = {
        phase: e.phase,
        position: e.position,
        elapsed: Math.round((now - e.started) / 1000),
        tokens: e.tokens,
        rate: writing >= 1 ? Math.round((e.tokens / writing) * 10) / 10 : null,
        partial: e.partial,
        estimate: e.estimate,
        engine: e.engine,
        model: e.model,
        place: e.place,
      };
    }
    return out;
  }
}

// ---------------------------------------------------------------- timings

const MIN_CHARS = 200; // short paragraphs cost about as much as this many characters
const WEIGHT = 0.3; // how much the newest run counts (a moving average)

const timingKey = (engine: string, place: string, model: string) => `timing:${engine}|${place}|${model}`;

/** Seconds a paragraph of `chars` characters usually takes here, or null if never timed. */
export async function estimate(store: Store, engine: string, place: string, model: string, chars: number) {
  const raw = await store.getSetting(timingKey(engine, place, model));
  if (!raw) return null;
  try {
    const t = JSON.parse(raw) as { spc?: number };
    return typeof t.spc === "number" && t.spc > 0 ? Math.round(t.spc * Math.max(chars, MIN_CHARS)) : null;
  } catch {
    return null;
  }
}

/** Remember how long a paragraph took (only successful, uncached calls without a model load). */
export async function recordTiming(
  store: Store, engine: string, place: string, model: string, chars: number, seconds: number,
): Promise<void> {
  const key = timingKey(engine, place, model);
  const spc = seconds / Math.max(chars, MIN_CHARS);
  let next = { n: 1, spc };
  try {
    const old = JSON.parse((await store.getSetting(key)) ?? "null") as { n?: number; spc?: number } | null;
    if (old && typeof old.spc === "number" && old.spc > 0) {
      next = { n: (old.n ?? 1) + 1, spc: old.spc * (1 - WEIGHT) + spc * WEIGHT };
    }
  } catch {
    /* a damaged entry starts again */
  }
  await store.setSetting(key, JSON.stringify(next));
}
