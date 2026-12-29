/** What every engine shares. */

import type { ProgressSink } from "../progress.ts";
import type { ModelPrice, Settings } from "../config.ts";
import { type Catalog, isLevel, LEVEL_BRIEF } from "../languages.ts";
import { type Annotation, annotationSchema, ImageText } from "../models.ts";
import type { Platform } from "../platform.ts";
import { CodedError, type MessageParams } from "../messages.ts";
import type { Store } from "../store.ts";
import { pyStrip } from "../text.ts";

export class EngineError extends CodedError {
  override name = "EngineError";
}

/** The engine refused because a usage limit or budget was reached. */
export class UsageLimitError extends EngineError {
  override name = "UsageLimitError";
}

/** The monthly spend cap for paid engines has been reached. */
export class SpendCapError extends UsageLimitError {
  override name = "SpendCapError";
}

export interface AnnotationResult {
  annotation: Annotation;
  engine: string;
  model: string;
  cached: boolean;
  /** Human-facing notice, e.g. "Claude hit a usage limit. Using Gemini for now." */
  note: string;
}

export interface ImageResult {
  found: ImageText;
  engine: string;
  model: string;
  note: string;
}

export interface EngineStatus {
  ready: boolean;
  /** Why it isn't ready, and what to do about it. */
  reason: string;
  /** The reason as a translatable message (core/messages.ts). */
  code?: string;
  params?: MessageParams;
  /** Ready, but worth knowing (Ollama: the model runs partly on the processor). */
  note?: { code: string; params: MessageParams; text: string };
}

export interface Engine {
  /** Stable id, stored in settings ("claude", "gemini", "ollama", ...). */
  readonly name: string;
  readonly label: string;
  readonly model: string;
  /** Counts against the monthly spend cap. */
  readonly paid: boolean;
  /** Runs on the reader's own hardware. */
  readonly local: boolean;
  /** Where it runs, when that changes how fast it is (Ollama's address). */
  readonly place?: string;
  /**
   * `progress`, if given, hears how the work is getting on (optional for plug-ins). `own` is
   * the reader's own language ("en" when left out): the translation, glosses and notes are
   * written in it (Catalog.systemPrompt).
   */
  annotate(text: string, lang: string, level: string, progress?: ProgressSink, own?: string): Promise<Annotation>;
  /** `own`: the language the image's title is written in ("en" when left out). */
  extract(image: Uint8Array, mediaType: string, own?: string): Promise<ImageText>;
  status(): Promise<EngineStatus>;
  /**
   * Study mode: one structured-JSON call with a given system prompt and schema; returns
   * the raw answer (the caller validates it). Optional for plug-in engines.
   */
  structured?(system: string, user: string, schema: Record<string, unknown>): Promise<string>;
  /** A key was saved or removed in the app: forget any client built with the old one. */
  reloadKeys?(): void;
  /** Its settings changed in the app (`ctx.settings` already holds the new ones). */
  reloadSettings?(): void;
}

/** Everything an engine is built from. */
export interface EngineContext {
  settings: Settings;
  store: Store;
  catalog: Catalog;
  platform: Platform;
}

export type EngineFactory = (ctx: EngineContext) => Engine;

export const IMAGE_REQUEST = "Transcribe the text in this image as instructed.";

export function userPrompt(catalog: Catalog, text: string, lang: string, level: string): string {
  const brief = isLevel(level) ? LEVEL_BRIEF[level] : LEVEL_BRIEF.intermediate;
  return (
    `Target language: ${catalog.language(lang).name}.\n` +
    `Reader's level: ${brief}\n\n` +
    `Annotate this paragraph.\n\n<paragraph>\n${pyStrip(text)}\n</paragraph>`
  );
}

const FENCE = /^```(?:json)?\s*|\s*```$/gm;

interface Parser<T> {
  safeParse(data: unknown): { success: true; data: T } | { success: false; error: Error };
}

/** Validate structured output or a JSON string (tolerating Markdown fences). */
export function parseModel<T>(schema: Parser<T>, raw: unknown, engine = "The engine"): T {
  let data = raw;
  try {
    if (typeof raw === "string") data = JSON.parse(pyStrip(raw).replace(FENCE, ""));
  } catch (exc) {
    throw new EngineError(`${engine}'s answer did not match the expected shape: ${(exc as Error).message}`, "badShape", {
      engine,
      message: (exc as Error).message,
    });
  }
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new EngineError(`${engine}'s answer did not match the expected shape: ${result.error.message}`, "badShape", {
      engine,
      message: result.error.message,
    });
  }
  return result.data;
}

export function parseAnnotation(catalog: Catalog, raw: unknown, engine = "The engine"): Annotation {
  return parseModel(annotationSchema(catalog.noteKinds) as Parser<Annotation>, raw, engine);
}

export function parseImageText(raw: unknown, engine = "The engine"): ImageText {
  return parseModel(ImageText as Parser<ImageText>, raw, engine);
}

export function costUsd(
  price: ModelPrice,
  inp: number,
  out: number,
  cacheRead: number,
  cacheWrite: number,
): number {
  return (
    (inp * price.input +
      out * price.output +
      cacheRead * price.cache_read +
      cacheWrite * price.cache_write) /
    1_000_000
  );
}

/** Used when a model has no row in [prices]: on the expensive side, so the cap errs safe. */
export const UNKNOWN_PRICE: ModelPrice = { input: 5.0, output: 25.0, cache_read: 0.5, cache_write: 6.25 };

/** The one monthly cap that every paid engine shares. */
export class Spend {
  readonly cap: number;
  private readonly prices: Record<string, ModelPrice>;
  private readonly store: Store;

  constructor(settings: Settings, store: Store) {
    this.cap = settings.monthlyCapUsd;
    this.prices = settings.prices;
    this.store = store;
  }

  async remainingUsd(): Promise<number> {
    return this.cap - (await this.store.monthSpend());
  }

  async check(): Promise<void> {
    if ((await this.remainingUsd()) <= 0) {
      throw new SpendCapError(
        `Monthly spend cap of $${this.cap.toFixed(2)} reached. ` +
          "Raise monthly_cap_usd in config.toml if you like.",
        "spendCap",
        { cap: this.cap.toFixed(2) },
      );
    }
  }

  price(...models: string[]): ModelPrice {
    for (const model of models) {
      const p = this.prices[model];
      if (p) return p;
    }
    return UNKNOWN_PRICE;
  }

  async record(
    model: string,
    inp: number,
    out: number,
    cacheRead = 0,
    cacheWrite = 0,
    configuredModel = "",
  ): Promise<void> {
    const price = this.price(model, configuredModel);
    await this.store.recordSpend({
      model,
      input_tokens: inp,
      output_tokens: out,
      cache_read: cacheRead,
      cache_write: cacheWrite,
      usd: costUsd(price, inp, out, cacheRead, cacheWrite),
    });
  }
}

/** Standard base64 of raw bytes, in Node and in the webview. */
export function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}
