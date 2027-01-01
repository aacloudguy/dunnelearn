/**
 * Takes turns with other programs on the computer that runs Ollama, through DunneTurnstile
 * (github.com/aacloudguy/dunneturnstile), when the reader has switched that on and it is
 * there. Without it Ollama is used as if this file did not exist. The rules are the service's
 * own, in its guide for programs (`/guide`).
 *
 * One claim is kept for a turn of a few minutes and covers every call made in it. When the
 * turn is over it is extended if nobody waits, else given back and asked for again. It is also
 * given back soon after the last call, but not at once: people read between paragraphs, and
 * loading the model again takes a while. The model leaves the memory before the claim is
 * given back, because the next in line may start that moment.
 *
 * Two things stand still instead of failing: the owner stopped DunneLearn there (it goes on
 * when its reader says so), and the service asks for a token (it goes on by itself once let
 * in). Going ahead without a turn would push into someone else's work, so only the reader can
 * decide that, by switching turns off.
 *
 * It is made for a home network: other addresses are never asked, and never get the token. This
 * computer is asked over plain http; every other one over https alone, where the platform's
 * `pinned` checks the service's own certificate before anything is sent: against the code while
 * pairing, against the fingerprint kept with the token from then on.
 */

import { type CertificateCheck, type Platform, PinnedError } from "../platform.ts";
import { isNearby } from "../net.ts";
import type { ProgressSink } from "../progress.ts";
import { EngineError } from "./base.ts";

export const TURNSTILE_PORT = 7790;

/** Where ⚙ saves the choice (JSON `TurnstileChoice`). What pairing gave (`Pass`) is in the keychain. */
export const TURNSTILE_KV = "turnstile";

export interface TurnstileChoice {
  on: boolean;
  /** The service's own address, when it isn't port 7790 of Ollama's computer. */
  address: string;
  /** The address the saved token belongs to, so the keychain is read for no other. */
  tokenFor: string;
}
export const NO_TURNS: TurnstileChoice = { on: false, address: "", tokenFor: "" };

/** Times in ms (tests shorten them). */
export interface Times {
  probe: number;
  absent: number;
  request: number;
  poll: number;
  retry: number;
  lost: number;
  idleCheck: number;
  idle: number;
  askAgain: number;
  tick: number;
  turn: number;
}
export const TIMES: Times = {
  probe: 1500, // how long the service may take to say it is there
  absent: 5 * 60_000, // how long "not there" is believed
  request: 10_000,
  poll: 50_000, // long polls: it answers at once when something changes
  retry: 2000,
  lost: 60_000, // silent this long after it was there: go on without it
  idleCheck: 10_000, // without work: how often to see whether anyone waits
  idle: 120_000, // without work this long: give the claim back anyway
  askAgain: 30_000, // without the right token: how often to try again
  tick: 500,
  turn: 5 * 60_000,
};

/** What pairing gave, kept together in the keychain: the token goes only to that address, after it showed that certificate. */
interface Pass {
  address: string;
  token: string;
  fingerprint: string;
}

/**
 * "token": it asks for a code. "changed": it shows another certificate than the one kept, or
 * something is in its place. "old": a DunneTurnstile from before 0.2, without https.
 */
export type Found = "present" | "absent" | "token" | "changed" | "old";
type Locked = Exclude<Found, "present" | "absent">;

/** Why calls stand still. */
export interface Hold {
  state: "waiting" | "paused" | Locked;
  position: number | null;
  /** The owner's or the service's own words. */
  reason: string;
}

export interface TurnstileState {
  on: boolean;
  /** The address typed in ⚙, or "". */
  address: string;
  /** The service's address, or null when Ollama's isn't on the home network. */
  service: string | null;
  found: Found | null;
  hold: Hold | null;
}

interface Lease {
  id: string;
  base: string;
  until: number;
  seen: number;
  stopped: boolean;
  abort: AbortController;
}

interface Answer {
  status: number;
  body: Record<string, unknown>;
}
/** In place of a status: another certificate was shown, so nothing was sent. */
const CHANGED = -1;

export interface TurnstileDeps {
  platform: Platform;
  choice(): TurnstileChoice;
  /** Ollama's address now. */
  ollama(): string;
  /** The chosen model's size in bytes, or null if unknown. */
  modelBytes(): Promise<number | null>;
  /** Takes the models used in this turn out of that computer's memory. */
  unload(): Promise<void>;
  /** Those models, for when the app quits first. */
  loaded?(): { host: string; model: string }[];
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const words = (v: unknown, max = 300) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

const isHere = (host: string) => host === "localhost" || host === "[::1]" || host.startsWith("127.");

/**
 * The service's address: the one given in ⚙, else port 7790 beside Ollama. Null: not at home.
 * http for this computer, https for every other, whatever was typed.
 */
export function serviceAddress(ollama: string, address = ""): string | null {
  try {
    const url = new URL(address || ollama);
    const { hostname } = url;
    if (!isNearby(hostname)) return null;
    const port = !address ? TURNSTILE_PORT : url.port || (url.protocol === "https:" ? 443 : 80);
    // As the service itself writes it in DUNNETURNSTILE_CLAIMS.
    return isHere(hostname) ? `http://${hostname === "localhost" ? "127.0.0.1" : hostname}:${port}` : `https://${hostname}:${port}`;
  } catch {
    return null;
  }
}

/** What a claim asks for, from the service's `/status` and the model's size. */
export function needs(status: Record<string, unknown>, modelBytes: number | null): Record<string, number> {
  const gpus = Array.isArray(status.gpus) ? (status.gpus as { memory_gb?: number }[]) : [];
  const cores = Math.max(1, Number(status.cores) || 1);
  const budget = Number(status.ram_budget_gb) || 0;
  // The model, room for its context, and Ollama itself.
  const model = Math.ceil((modelBytes ?? 4e9) / 1e9 * 1.2) + 1;
  // A graphics card with its own memory holds the model; else it is in the computer's memory.
  const ownMemory = gpus.length > 0 && gpus.every((g) => Number(g.memory_gb) > 0);
  const ram = ownMemory ? Math.min(1, budget) : model;
  if (ram > budget) return { all: 1 };
  return gpus.length ? { gpu: 1, cpu: 1, ram } : { cpu: Math.ceil(cores / 2), ram };
}

export class Turnstile {
  private readonly deps: TurnstileDeps;
  private readonly t: Times;
  private readonly key: string;
  private lease: Lease | null = null;
  /** Its place in line, until the turn comes. */
  private inLine: { base: string; id: string } | null = null;
  private inUse = 0;
  /** Callers waiting. At 0 the place in line is given up. */
  private wanted = 0;
  /** One at a time asks for, extends or gives back a claim. */
  private gate: Promise<unknown> = Promise.resolve();
  private known: { base: string; state: Found; at: number; slow?: boolean } | null = null;
  private hold: Hold | null = null;
  private paused: { reason: string } | null = null;
  private readonly sinks = new Set<ProgressSink>();
  private drained: (() => void)[] = [];
  private idleSince = 0;
  private idleTimer: ReturnType<typeof setTimeout> | undefined;
  /** Goes up when waiting callers must give up. */
  private round = 0;
  /** From this run, where the platform can't keep it (the dev server). */
  private session: Pass | null = null;

  constructor(deps: TurnstileDeps, times: Partial<Times> = {}) {
    this.deps = deps;
    this.t = { ...TIMES, ...times };
    this.key = `dunnelearn-${Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, "0")).join("")}`;
  }

  /** The service to ask now, or null: switched off, or Ollama isn't on the home network. */
  private base(): string | null {
    const { on, address } = this.deps.choice();
    return on ? serviceAddress(this.deps.ollama(), address) : null;
  }

  /**
   * Runs `call(signal)` during a turn. The signal aborts when the owner stops DunneLearn;
   * a call that fails because of that is made again once the reader goes on.
   */
  async run<T>(call: (signal?: AbortSignal) => Promise<T>, progress?: ProgressSink): Promise<T> {
    for (;;) {
      if (!this.base() && !this.lease) return call();
      const lease = await this.enter(progress);
      if (!lease) return call();
      try {
        return await call(lease.abort.signal);
      } catch (exc) {
        if (!lease.abort.signal.aborted) throw exc;
      } finally {
        this.leave();
      }
    }
  }

  private async enter(progress?: ProgressSink): Promise<Lease | null> {
    clearTimeout(this.idleTimer);
    const began = Date.now();
    const round = this.round;
    this.wanted++;
    if (progress) {
      this.sinks.add(progress);
      if (this.hold) progress(phaseOf(this.hold));
    }
    const mine = this.gate.then(async () => {
      try {
        if (round !== this.round) throw cancelled();
        const lease = await this.turn(round);
        if (lease) this.inUse++;
        return lease;
      } finally {
        this.wanted--;
        if (progress) this.sinks.delete(progress);
      }
    });
    this.gate = mine.catch(() => {});
    const lease = await mine;
    progress?.({ phase: "working", waited: Date.now() - began });
    return lease;
  }

  private leave(): void {
    this.inUse--;
    if (this.inUse > 0) return;
    for (const go of this.drained.splice(0)) go();
    if (this.lease?.stopped) void this.exclusive(() => this.release());
    else this.watchIdle();
  }

  private watchIdle(): void {
    this.idleSince = Date.now();
    clearTimeout(this.idleTimer);
    const check = () => {
      this.idleTimer = setTimeout(() => void this.exclusive(async () => {
        if (!this.lease || this.inUse > 0) return;
        if (Date.now() - this.idleSince >= this.t.idle || (await this.othersWait())) await this.release();
        else if (this.inUse === 0) check();
      }), this.t.idleCheck);
    };
    check();
  }

  private exclusive(job: () => Promise<void>): Promise<unknown> {
    this.gate = this.gate.then(job).catch(() => {});
    return this.gate;
  }

  private whenDrained(): Promise<void> {
    return this.inUse === 0 ? Promise.resolve() : new Promise((r) => this.drained.push(r));
  }

  private setHold(hold: Hold | null): void {
    this.hold = hold;
    if (hold) for (const sink of this.sinks) sink(phaseOf(hold));
  }

  /** The claim to work under, or null when there's no service to ask. */
  private async turn(round: number): Promise<Lease | null> {
    try {
      for (;;) {
        if (round !== this.round) throw cancelled();
        const base = this.base();
        if (this.lease && this.lease.base !== base) { // switched off, or another computer now
          await this.whenDrained();
          await this.release();
        }
        if (!base) {
          this.paused = null;
          return null;
        }
        if (this.paused) {
          await this.whenDrained();
          await this.release();
          if (this.paused) this.setHold({ state: "paused", position: null, reason: this.paused.reason });
          await sleep(this.t.tick);
          continue;
        }
        if (this.insideClaim(base)) return null;
        const lease = this.lease;
        if (lease && Date.now() < lease.until) return lease;
        if (lease) {
          if (!(await this.othersWait()) && (await this.extend(lease, this.t.turn))) {
            lease.until = Date.now() + this.t.turn;
            continue;
          }
          await this.whenDrained();
          if (this.lease === lease) await this.release();
          continue;
        }
        const { state, status } = await this.look(base);
        if (state === "absent") return null;
        if (state !== "present") {
          this.setHold({ state, position: null, reason: "" });
          await this.awaitToken(base, round);
          continue;
        }
        const got = await this.claim(base, needs(status, await this.deps.modelBytes()), round);
        if (got !== "again") return got;
      }
    } finally {
      this.setHold(null);
    }
  }

  /** `dunneturnstile run` started this program: a second claim would wait for the first. */
  private insideClaim(base: string): boolean {
    return (this.deps.platform.env("DUNNETURNSTILE_CLAIMS") ?? "").split(/\s+/).some((c) => c.startsWith(`${base}#`));
  }

  private async awaitToken(base: string, round: number): Promise<void> {
    const asked = Date.now();
    // `known` is cleared when the settings or the token change.
    while (round === this.round && this.base() === base && this.known && Date.now() - asked < this.t.askAgain * (this.known.slow ? 2 : 1)) {
      await sleep(this.t.tick);
    }
  }

  private async pass(base: string): Promise<Pass | undefined> {
    if (this.session?.address === base) return this.session;
    const { secrets, env } = this.deps.platform;
    if (secrets.save && this.deps.choice().tokenFor === base) return readPass(await secrets.get("DUNNETURNSTILE_TOKEN"), base);
    const url = env("DUNNETURNSTILE_URL");
    if (!url || serviceAddress(url, /:\/\//.test(url) ? url : `http://${url}`) !== base) return undefined;
    return readPass({ address: base, token: env("DUNNETURNSTILE_TOKEN"), fingerprint: env("DUNNETURNSTILE_FINGERPRINT")?.toLowerCase() }, base);
  }

  /**
   * One request to the service; the only place that opens a connection to it. Throws when it
   * can't be reached; another certificate than the one kept gives the status `CHANGED`.
   */
  private async ask(
    base: string, method: "GET" | "POST", path: string, fields: Record<string, string | number> = {},
    ms = this.t.request, code?: string,
  ): Promise<Answer> {
    const form = Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, String(v)]));
    if (!base.startsWith("https:")) return this.askHere(base, method, path, form, ms);
    const pass = code ? undefined : await this.pass(base);
    // Without a token there is one thing to ask: whether it is there. It carries nothing of ours.
    if (!code && !pass && path !== "/status") return { status: 401, body: {} };
    const check: CertificateCheck = code ? { code } : pass ? { fingerprint: pass.fingerprint } : "any";
    try {
      const a = await this.deps.platform.pinned({ base, method, path, fields: form, token: pass?.token, timeoutMs: ms, check });
      return { status: a.status, body: { ...parse(a.body), ...(code ? { fingerprint: a.fingerprint } : {}) } };
    } catch (exc) {
      if (exc instanceof PinnedError && exc.kind === "mismatch") return { status: CHANGED, body: {} };
      throw exc;
    }
  }

  /** This computer: plain http, no token. (The app's fetch knows only maxRedirections.) */
  private async askHere(base: string, method: "GET" | "POST", path: string, form: Record<string, string>, ms: number): Promise<Answer> {
    const query = new URLSearchParams(form).toString();
    const init: RequestInit & { maxRedirections?: number } = {
      method,
      ...(method === "POST" ? { headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: query } : {}),
      redirect: "error",
      maxRedirections: 0,
      signal: AbortSignal.timeout(ms),
    };
    const res = await this.deps.platform.fetch(`${base}${path}${method === "GET" && query ? `?${query}` : ""}`, init);
    return { status: res.status, body: parse(await res.text()) };
  }

  /** No TLS there: is it a DunneTurnstile from before 0.2? Asked over http, with nothing of ours in it. */
  private async isOld(base: string): Promise<boolean> {
    try {
      const { status, body } = await this.askHere(base.replace(/^https:/, "http:"), "GET", "/status", {}, this.t.probe);
      return (status === 200 && Array.isArray(body.claims) && "cores" in body) || (status === 401 && asksForToken(body));
    } catch {
      return false;
    }
  }

  /** Whether the service is there. "Not there" is believed for a while; once it was there, a minute's silence is needed. */
  private async look(base: string, afresh = false): Promise<{ state: Found; status: Record<string, unknown> }> {
    const before = this.known?.base === base ? this.known : null;
    if (!afresh && before?.state === "absent" && Date.now() - before.at < this.t.absent) return { state: "absent", status: {} };
    const began = Date.now();
    let state: Found = "absent";
    let status: Record<string, unknown> = {};
    let slow = false;
    for (;;) {
      try {
        const a = await this.ask(base, "GET", "/status", {}, this.t.probe);
        if (a.status === 200 && Array.isArray(a.body.claims) && "cores" in a.body) {
          // Without a token nothing has shown which computer answered. (One asked at its own
          // home-network address answers without.) Turns need the code all the same.
          state = base.startsWith("https:") && !(await this.pass(base)) ? "token" : "present";
          if (state === "present") status = a.body;
        } else if (a.status === 401 && asksForToken(a.body)) state = "token";
        else if (a.status === 429) { // too many wrong tries from here: it wants a minute
          state = "token";
          slow = true;
        } else if (a.status === CHANGED) state = "changed";
        break;
      } catch (exc) {
        if (exc instanceof PinnedError && exc.kind === "noTls" && (await this.isOld(base))) {
          state = "old";
          break;
        }
        if (afresh || !before || before.state === "absent" || Date.now() - began >= this.t.lost || this.base() !== base) break;
        await sleep(this.t.retry);
      }
    }
    this.known = { base, state, at: Date.now(), slow };
    return { state, status };
  }

  /** Waits in line. Returns the claim, null to go on without the service, or "again". */
  private async claim(base: string, what: Record<string, number>, round: number): Promise<Lease | null | "again"> {
    try {
      return await this.waitInLine(base, what, round);
    } finally {
      if (this.inLine) {
        this.inLine = null;
        void this.note();
      }
    }
  }

  private async waitInLine(base: string, what: Record<string, number>, round: number): Promise<Lease | null | "again"> {
    let id = "";
    let seen = 0;
    let silentSince = 0;
    // A shorter poll than for beats: switching off, or another engine, must not take a minute.
    const poll = Math.min(this.t.poll, 5000);
    for (;;) {
      if (round !== this.round || this.paused || this.base() !== base) {
        if (id) await this.giveBack(base, id);
        return "again";
      }
      let a: Answer;
      try {
        a = id
          ? await this.ask(base, "GET", "/wait", { id, seen, timeout: Math.ceil(poll / 1000) }, poll + this.t.request)
          : await this.ask(base, "POST", "/claim", {
              key: this.key,
              work: "DunneLearn: translating a page",
              details: "Nothing is lost if this is stopped: DunneLearn pauses and goes on when its reader says so.",
              minutes: Math.max(1, Math.round(this.t.turn / 60_000)),
              heartbeat: 1,
              ...what,
            });
        silentSince = 0;
      } catch {
        silentSince ||= Date.now();
        if (Date.now() - silentSince >= this.t.lost) return this.lost(base);
        await sleep(this.t.retry);
        continue;
      }
      const { status, body } = a;
      if (status === 200 && body.state === "active") {
        const lease: Lease = {
          id: String(body.id), base, until: Date.now() + this.t.turn, seen: Number(body.notices) || 0, stopped: false, abort: new AbortController(),
        };
        this.holdLease(lease);
        void this.listen(lease);
        if (round !== this.round) { // given up while the answer was on its way
          await this.release();
          return "again";
        }
        return lease;
      }
      if (status === 200) {
        id = String(body.id);
        seen = Number(body.notices) || 0;
        if (this.inLine?.id !== id) {
          this.inLine = { base, id };
          void this.note();
        }
        this.setHold({ state: "waiting", position: Number(body.position) || null, reason: words(body.message).replace(/^WAITING: do not start yet\.\s*/, "") });
      } else if (status === 409 && body.existing_id && !id) {
        id = String(body.existing_id); // ours: the key belongs to this run alone, and that answer got lost
      } else if (status === 404 && id) {
        id = ""; // it expired in line (this device slept), or the owner took it out
        if (body.by_owner) this.paused = { reason: words(body.error) };
      } else if (status === 401 || status === CHANGED) {
        this.known = null; // `look` finds out which it is, and waits
        return "again";
      } else if (status === 503) {
        await sleep(this.t.retry); // it can't read its GPUs yet
      } else {
        const reason = words(body.error) || `HTTP ${status}`;
        throw new EngineError(`DunneTurnstile can't give DunneLearn a turn: ${reason}`, "turnRefused", { reason });
      }
    }
  }

  /** Keeps the claim alive, and hears it when the owner wants it back. */
  private async listen(lease: Lease): Promise<void> {
    let silentSince = 0;
    while (this.lease === lease) {
      try {
        const { status, body } = await this.ask(
          lease.base, "POST", "/beat", { id: lease.id, seen: lease.seen, timeout: Math.ceil(this.t.poll / 1000) }, this.t.poll + this.t.request,
        );
        if (this.lease !== lease) return;
        silentSince = 0;
        if (body.stop === true || (status === 404 && body.by_owner)) {
          lease.stopped = true;
          this.paused = { reason: words(body.notice) || words(body.error) };
          lease.abort.abort();
          if (this.inUse === 0) void this.exclusive(() => this.release());
          return;
        }
        if (status === 404) { // it expired while this device slept
          this.holdLease(null);
          return;
        }
        if (status === 401 || status === CHANGED) { // this device was removed: the calls at work end, the next ones wait
          lease.until = 0;
          this.known = null;
          return;
        }
        if (status !== 200) throw new Error(`HTTP ${status}`);
        lease.seen = Number(body.notices) || lease.seen;
        // One long call runs past the turn: keep the forecast for the others true.
        if (this.inUse > 0 && Date.now() > lease.until) await this.extend(lease, 2 * 60_000);
      } catch {
        if (this.lease !== lease) return;
        silentSince ||= Date.now();
        if (Date.now() - silentSince >= this.t.lost) {
          this.holdLease(null);
          this.lost(lease.base);
          return;
        }
        await sleep(this.t.retry);
      }
    }
  }

  private lost(base: string): null {
    this.known = { base, state: "absent", at: Date.now() };
    return null;
  }

  private async othersWait(): Promise<boolean> {
    const { lease } = this;
    if (!lease) return false;
    try {
      const { body } = await this.ask(lease.base, "GET", "/status");
      return Array.isArray(body.claims) && (body.claims as { id?: string; state?: string }[]).some((c) => c.state === "waiting" && c.id !== lease.id);
    } catch {
      return false;
    }
  }

  private async extend(lease: Lease, ms: number): Promise<boolean> {
    try {
      return (await this.ask(lease.base, "POST", "/extend", { id: lease.id, minutes: Math.max(1, Math.round(ms / 60_000)) })).status === 200;
    } catch {
      return false;
    }
  }

  private holdLease(lease: Lease | null): void {
    this.lease = lease;
    void this.note();
  }

  /** Tells the host what to do if the app quits now (Platform.atQuit). Again after each change. */
  async note(): Promise<void> {
    const { platform, loaded } = this.deps;
    if (!platform.atQuit) return;
    const held = this.lease ?? this.inLine;
    try {
      const pass = held?.base.startsWith("https:") ? await this.pass(held.base) : undefined;
      if ((this.lease ?? this.inLine) !== held) return; // a later call says it
      await platform.atQuit(held && { base: held.base, id: held.id, token: pass?.token, fingerprint: pass?.fingerprint, models: loaded?.() ?? [] });
    } catch { /* then the claim ends by itself, without beats */ }
  }

  private async release(): Promise<void> {
    const { lease } = this;
    if (!lease) return;
    clearTimeout(this.idleTimer);
    await this.deps.unload().catch(() => {}); // first: the next in line may start at once
    this.holdLease(null);
    await this.giveBack(lease.base, lease.id);
  }

  private async giveBack(base: string, id: string): Promise<void> {
    await this.ask(base, "POST", "/release", { id }).catch(() => {}); // without beats it ends by itself
  }

  // ---------------------------------------------------------------- for ⚙ and the app

  /** The settings changed: another address, model or token may give another answer. */
  forget(): void {
    this.known = null;
  }

  /** The reader goes on after the owner stopped DunneLearn. */
  resume(): void {
    this.paused = null;
  }

  /** Callers still waiting give up (the reader chose another engine). */
  cancelWaiting(): void {
    if (this.wanted > 0) this.round++;
    this.paused = null;
  }

  /** The app goes to the background or closes: give back a claim nobody uses now. */
  async rest(): Promise<void> {
    if (this.lease && this.inUse === 0 && this.wanted === 0) await this.exclusive(async () => {
      if (this.inUse === 0) await this.release();
    });
  }

  /** What ⚙ shows. `check` asks the service afresh, also when turns are off (to offer them). */
  async state(check = false): Promise<TurnstileState> {
    const { on, address } = this.deps.choice();
    const service = serviceAddress(this.deps.ollama(), address);
    if (check && service) await this.look(service, true);
    return {
      on, address, service,
      found: service && this.known?.base === service ? this.known.state : null,
      hold: this.hold ?? (this.paused && on ? { state: "paused", position: null, reason: this.paused.reason } : null),
    };
  }

  /**
   * Swaps the 12-digit code from the status page for a token of our own, and keeps that with
   * the certificate's fingerprint. Returns its address. A code that wasn't made for the
   * certificate shown there is never sent.
   */
  async pair(typed: string): Promise<string> {
    const base = this.home();
    const code = typed.replace(/\D/g, "");
    if (code.length !== 12) throw new EngineError("A code has 12 digits.", "turnCodeShape");
    if (!base.startsWith("https:")) throw new EngineError("This computer needs no code.", "turnNoCodeHere");
    const device = this.deps.platform.deviceName;
    const fields = { code, name: device ? `DunneLearn (${device})` : "DunneLearn" };
    const { status, body } = await this.ask(base, "POST", "/pair", fields, this.t.request, code).catch(async (exc: unknown) => {
      if (exc instanceof PinnedError && exc.kind === "noTls" && (await this.isOld(base))) {
        throw new EngineError("That DunneTurnstile is from before version 0.2.", "turnOld", { host: base });
      }
      return gone(base);
    });
    if (status === 200) {
      const pass = readPass({ address: base, token: body.token, fingerprint: body.fingerprint }, base);
      if (pass) return this.keep(pass);
    }
    if (status === CHANGED) throw new EngineError("The code doesn't fit that computer; nothing was sent.", "turnCodeMisfit", { host: base });
    if (status === 403) throw new EngineError("That is not the code.", "turnWrongCode");
    if (status === 410) throw new EngineError("There is no code now, or it has ended.", "turnNoCode");
    if (status === 409) throw new EngineError("That DunneTurnstile knows too many devices.", "turnTooManyDevices");
    if (status === 429) throw new EngineError("Too many wrong tries: wait a minute.", "turnTooManyTries");
    throw new EngineError(`DunneTurnstile answered ${status}.`, "turnRefused", { reason: words(body.error) || `HTTP ${status}` });
  }

  private home(): string {
    const base = serviceAddress(this.deps.ollama(), this.deps.choice().address);
    if (!base) throw new EngineError("Taking turns works only on your own network.", "turnNotHome");
    return base;
  }

  private async keep(pass: Pass): Promise<string> {
    const { secrets } = this.deps.platform;
    if (secrets.save) await secrets.save("DUNNETURNSTILE_TOKEN", JSON.stringify(pass));
    else this.session = pass;
    this.known = null;
    return pass.address;
  }
}

/** A kept pass, or undefined if it isn't one for `base` (a bare token from before 0.2, say). */
function readPass(kept: unknown, base: string): Pass | undefined {
  const { address, token, fingerprint } = (typeof kept === "string" ? parse(kept) : (kept ?? {})) as Record<string, unknown>;
  if (address !== base || typeof token !== "string" || !/^[\x21-\x7e]{16,200}$/.test(token)) return undefined;
  if (typeof fingerprint !== "string" || !/^[0-9a-f]{64}$/.test(fingerprint)) return undefined;
  return { address, token, fingerprint };
}

function parse(text: string): Record<string, unknown> {
  try {
    const v: unknown = JSON.parse(text);
    return typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** Its own 401, not another program's on that port. */
const asksForToken = (body: Record<string, unknown>) => /DUNNETURNSTILE/i.test(words(body.error));
const phaseOf = (h: Hold) => ({ phase: h.state === "waiting" ? "turn" as const : h.state === "paused" ? h.state : "token" as const, position: h.position });
const cancelled = () => new EngineError("Not translated: another engine was chosen while this waited for its turn.", "turnCancelled");
function gone(host: string): never {
  throw new EngineError(`DunneTurnstile doesn't answer at ${host}.`, "turnNotFound", { host });
}
