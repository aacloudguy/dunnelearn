/**
 * The Router: picks the engine, falls back on usage limits, caches, limits concurrency.
 * Choices are per copy, saved in the database, with defaults from config.toml.
 */

import {
  type AnnotationResult,
  type Engine,
  type EngineContext,
  EngineError,
  type ImageResult,
  loadEngines,
  UsageLimitError,
} from "./engines/index.ts";
import { isLevel, isOwnLanguage, type Level, LEVELS } from "./languages.ts";
import { estimate, type ProgressSink, recordTiming } from "./progress.ts";
import { languageKey } from "./store.ts";

/** How a caller follows one annotation (the API's progress board, by ticket). */
export interface Follow {
  working(info: { engine: string; model: string; place: string; estimate: number | null }): void;
  report: ProgressSink;
}

// Saved engine names from before engines were plug-ins.
const OLD_NAMES: Record<string, string> = { api: "claude" };

/** A small counting semaphore for the concurrency limit. */
class Semaphore {
  private free: number;
  private readonly waiting: (() => void)[] = [];

  constructor(count: number) {
    this.free = Math.max(1, count);
  }

  async run<T>(job: () => Promise<T>): Promise<T> {
    if (this.free > 0) this.free--;
    else await new Promise<void>((resolve) => this.waiting.push(resolve));
    try {
      return await job();
    } finally {
      const next = this.waiting.shift();
      if (next) next();
      else this.free++;
    }
  }
}

export interface EngineInfo {
  name: string;
  label: string;
  model: string;
  paid: boolean;
  local: boolean;
  ready: boolean;
  reason: string;
  code: string;
  params: Record<string, string | number>;
  note: { code: string; params: Record<string, string | number>; text: string } | null;
}

export class Router {
  readonly engines: Map<string, Engine>;
  private readonly ctx: EngineContext;
  private readonly sem: Semaphore;
  private readonly inflight = new Map<string, Promise<AnnotationResult>>();

  constructor(ctx: EngineContext, engines?: Map<string, Engine>) {
    this.ctx = ctx;
    this.engines = engines ?? loadEngines(ctx);
    this.sem = new Semaphore(ctx.settings.concurrency);
  }

  /** After a key is saved or removed in the app. */
  reloadKeys(): void {
    for (const engine of this.engines.values()) engine.reloadKeys?.();
  }

  /** After ⚙ changes an engine's settings (`ctx.settings` already holds them). */
  reloadSettings(): void {
    for (const engine of this.engines.values()) engine.reloadSettings?.();
  }

  private resolve(name: string | null | undefined): string | null {
    const n = OLD_NAMES[name ?? ""] ?? name ?? "";
    return this.engines.has(n) ? n : null;
  }

  // ---- per-copy settings (stored in the database, defaults from config.toml)
  async engineName(): Promise<string> {
    return (
      this.resolve(await this.ctx.store.getSetting("engine")) ??
      this.resolve(this.ctx.settings.engine) ??
      this.engines.keys().next().value!
    );
  }

  async fallbackName(): Promise<string> {
    const saved = await this.ctx.store.getSetting("fallback");
    const name = this.resolve(saved !== null ? saved : this.ctx.settings.fallback);
    return name && name !== (await this.engineName()) ? name : "";
  }

  async setEngine(name: string): Promise<void> {
    if (!this.engines.has(name)) {
      throw new RangeError(`unknown engine '${name}'; available: ${[...this.engines.keys()].sort().join(", ")}`);
    }
    await this.ctx.store.setSetting("engine", name);
  }

  async setFallback(name: string): Promise<void> {
    if (name && !this.engines.has(name)) {
      throw new RangeError(`unknown engine '${name}'; available: ${[...this.engines.keys()].sort().join(", ")}`);
    }
    await this.ctx.store.setSetting("fallback", name);
  }

  /** Every engine with whether it's ready to use, for ⚙ Settings. */
  async describe(): Promise<EngineInfo[]> {
    return Promise.all(
      [...this.engines.values()].map(async (e) => {
        const status = await e.status();
        return {
          name: e.name,
          label: e.label,
          model: e.model,
          paid: e.paid,
          local: e.local,
          ready: status.ready,
          reason: status.reason,
          code: status.code ?? "",
          params: status.params ?? {},
          note: status.note ?? null,
        };
      }),
    );
  }

  /** The language being learned: never the reader's own (then the first other one). */
  async lang(): Promise<string> {
    const saved = await this.ctx.store.getSetting("lang");
    const lang = this.ctx.catalog.has(saved) ? saved : this.ctx.settings.defaultLang;
    const own = await this.own();
    if (lang !== own) return lang;
    return [...this.ctx.catalog.languages.keys()].find((code) => code !== own) ?? lang;
  }

  async setLang(lang: string): Promise<void> {
    this.ctx.catalog.language(lang); // validates
    await this.ctx.store.setSetting("lang", lang);
  }

  async level(lang: string): Promise<Level> {
    const saved = await this.ctx.store.getSetting(`level:${lang}`);
    if (isLevel(saved)) return saved;
    const configured = this.ctx.settings.levels[lang];
    return isLevel(configured) ? configured : "intermediate";
  }

  async setLevel(lang: string, level: string): Promise<void> {
    this.ctx.catalog.language(lang);
    if (!isLevel(level)) throw new RangeError(`unknown level '${level}'; use one of ${LEVELS.join(", ")}`);
    await this.ctx.store.setSetting(`level:${lang}`, level);
  }

  /** The reader's own language: the translation, glosses and notes are written in it. */
  async own(): Promise<string> {
    const saved = await this.ctx.store.getSetting("own");
    return isOwnLanguage(saved) ? saved : "en";
  }

  async setOwn(own: string): Promise<void> {
    if (!isOwnLanguage(own)) throw new RangeError(`unknown reader's language '${own}'`);
    await this.ctx.store.setSetting("own", own);
  }

  // ---- annotation
  async cached(text: string, lang: string): Promise<AnnotationResult | null> {
    const hit = await this.ctx.store.getAnnotation(
      await languageKey(text, lang, await this.level(lang), await this.own()),
    );
    if (!hit) return null;
    return { annotation: hit.annotation, engine: hit.engine, model: hit.model, cached: true, note: "" };
  }

  async annotate(text: string, lang: string, follow?: Follow): Promise<AnnotationResult> {
    const level = await this.level(lang);
    const own = await this.own();
    const key = await languageKey(text, lang, level, own);
    const hit = await this.cached(text, lang);
    if (hit) return hit;
    // Two tabs asking for the same paragraph share one call.
    let task = this.inflight.get(key);
    if (!task) {
      task = this.annotateNow(text, lang, level, own, key, follow).finally(() => this.inflight.delete(key));
      this.inflight.set(key, task);
    }
    return task;
  }

  /**
   * Run `call` on the chosen engine: one retry on bad output, fallback on limits. Only a
   * garbled or missing answer is worth asking for again (or an error without a code, from a
   * plug-in). A refusal, a text that is too long or a timeout would only cost twice.
   */
  private async withEngines<T>(
    call: (engine: Engine) => Promise<T>,
  ): Promise<{ value: T; engine: Engine; note: string }> {
    const attempt = async (engine: Engine): Promise<T> => {
      try {
        return await call(engine);
      } catch (exc) {
        if (exc instanceof UsageLimitError || !(exc instanceof EngineError)) throw exc;
        if (!["", "badShape", "noAnswer"].includes(exc.code)) throw exc;
        return call(engine);
      }
    };
    const primary = this.engines.get(await this.engineName())!;
    try {
      return { value: await attempt(primary), engine: primary, note: "" };
    } catch (exc) {
      const fallback = await this.fallbackName();
      if (!(exc instanceof UsageLimitError) || !fallback) throw exc;
      const backup = this.engines.get(fallback)!;
      const note = `${primary.label} hit a usage limit. Using ${backup.label} for now.`;
      return { value: await attempt(backup), engine: backup, note };
    }
  }

  private annotateNow(
    text: string, lang: string, level: string, own: string, key: string, follow?: Follow,
  ): Promise<AnnotationResult> {
    return this.sem.run(async () => {
      const { store } = this.ctx;
      const chars = [...text].length;
      // Timed per engine, so a fallback's call is timed as its own.
      let loaded = false;
      const run = async (e: Engine) => {
        const place = e.place ?? "";
        follow?.working({ engine: e.name, model: e.model, place, estimate: await estimate(store, e.name, place, e.model, chars) });
        const began = Date.now();
        let waited = 0;
        const value = await e.annotate(text, lang, level, (r) => {
          if (r.phase === "loading") loaded = true;
          waited += r.waited ?? 0;
          follow?.report(r);
        }, own);
        if (!loaded) await recordTiming(store, e.name, place, e.model, chars, (Date.now() - began - waited) / 1000);
        return value;
      };
      const { value, engine, note } = await this.withEngines(run);
      await this.ctx.store.putAnnotation(key, value, engine.name, engine.model);
      return { annotation: value, engine: engine.name, model: engine.model, cached: false, note };
    });
  }

  /** Study mode: one structured call, validated by `parse` (bad output is retried once). */
  structured<T>(
    system: string,
    user: string,
    schema: Record<string, unknown>,
    parse: (raw: string, engine: Engine) => T,
  ): Promise<{ value: T; engine: string; model: string; note: string }> {
    return this.sem.run(async () => {
      const { value, engine, note } = await this.withEngines(async (e) => {
        if (!e.structured) throw new EngineError(`${e.label} can't do study tasks.`, "noStudy", { engine: e.label });
        return parse(await e.structured(system, user, schema), e);
      });
      return { value, engine: engine.name, model: engine.model, note };
    });
  }

  extract(image: Uint8Array, mediaType: string): Promise<ImageResult> {
    return this.sem.run(async () => {
      const own = await this.own();
      const { value, engine, note } = await this.withEngines((e) => e.extract(image, mediaType, own));
      return { found: value, engine: engine.name, model: engine.model, note };
    });
  }
}
