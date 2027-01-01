/**
 * A local model through Ollama: free, private, needs a
 * capable machine. DunneLearn connects *out* to Ollama's HTTP API; nothing about this opens
 * DunneLearn itself to the network.
 */

import type { Annotation, ImageText } from "../models.ts";
import { annotationJsonSchema, imageJsonSchema } from "../models.ts";
import type { ProgressSink } from "../progress.ts";
import {
  type Engine,
  type EngineContext,
  EngineError,
  type EngineStatus,
  IMAGE_REQUEST,
  parseAnnotation,
  parseImageText,
  toBase64,
  userPrompt,
} from "./base.ts";
import { NO_TURNS, Turnstile } from "./turnstile.ts";

// "auto" context window. Gemma-style models write indented JSON, and longer paragraphs can
// outgrow 16k tokens; 32k fixes that but needs more memory, so only big machines get it.
export const SMALL_NUM_CTX = 16384;
export const LARGE_NUM_CTX = 32768;
export const LARGE_MEMORY_BYTES = 32 * 1024 ** 3;
// Once the answer has started, how long Ollama may go quiet before we call it stuck. A slow
// model (partly on the processor) keeps sending, so it is never cut off just for being slow.
export const STALL_SECONDS = 120;
// Less than this share of a model in the graphics card's memory, and it runs much slower.
const FULL_FIT = 0.95;
const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);

/** Where ⚙ saves the reader's own Ollama address and model (JSON `{host?, model?}`). */
export const OLLAMA_KV = "ollama";

/** Whether `host` is this computer (so "on this computer", and its memory counts). */
export function isLocalHost(host: string): boolean {
  try {
    return LOCAL_HOSTS.has(new URL(host).hostname);
  } catch {
    return false;
  }
}

/**
 * An Ollama address as typed in ⚙, tidied ("192.168.1.20" → "http://192.168.1.20:11434"),
 * or null when it isn't an http(s) address. Only the scheme, host and port are kept.
 */
export function normalizeHost(typed: string, defaultPort = 11434): string | null {
  let text = typed.trim();
  if (!text) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) text = `http://${text}`;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if ((url.protocol !== "http:" && url.protocol !== "https:") || !url.hostname) return null;
  if (url.username || url.password) return null;
  // No port typed: Ollama's own for http. A typed default port (80, 443) is dropped by URL.
  const typedPort = /^[a-z]+:\/\/(\[[^\]]*\]|[^/:]*):\d+/i.test(text);
  const port = url.port || (typedPort || url.protocol === "https:" ? "" : String(defaultPort));
  return `${url.protocol}//${url.hostname}${port ? `:${port}` : ""}`;
}

/** The models pulled on the Ollama at `host`, or null if it can't be reached. */
export async function listModels(fetcher: typeof fetch, host: string): Promise<string[] | null> {
  try {
    const res = await fetcher(`${host.replace(/\/+$/, "")}/api/tags`, { signal: AbortSignal.timeout(3000) });
    if (res.status >= 400) return null;
    const tags = (await res.json()) as { models?: { name?: string }[] };
    return (tags.models ?? []).map((m) => m.name ?? "").filter(Boolean).sort();
  } catch {
    return null;
  }
}

/**
 * 32k when Ollama runs on this computer and it has at least 32 GB, else 16k. For Ollama on
 * another computer we can't see its memory, so we stay small; set [ollama] num_ctx there.
 */
export function autoNumCtx(host: string, memory: number | null): number {
  if (isLocalHost(host) && memory !== null && memory >= LARGE_MEMORY_BYTES) {
    return LARGE_NUM_CTX;
  }
  return SMALL_NUM_CTX;
}

export class OllamaEngine implements Engine {
  readonly name = "ollama";
  readonly label = "Ollama";
  readonly paid = false;
  readonly local = true;
  model = "";
  host = "";
  numCtx = SMALL_NUM_CTX;
  private timeoutMs = 0;
  private readonly ctx: EngineContext;
  /** Turns on the computer running Ollama, if the reader wants them. */
  readonly turns: Turnstile;

  /** The address, so "usually about 0:25" is timed per computer. */
  get place(): string {
    return this.host;
  }

  constructor(ctx: EngineContext) {
    this.ctx = ctx;
    this.turns = new Turnstile({
      platform: ctx.platform,
      choice: () => this.ctx.settings.turnstile ?? NO_TURNS,
      ollama: () => this.host,
      modelBytes: () => this.modelBytes(),
      unload: () => this.unload(),
      loaded: () => [...this.used.values()],
    });
    this.reloadSettings();
  }

  /** After ⚙ saves another address or model (they arrive through `ctx.settings`). */
  reloadSettings(): void {
    const { settings, platform } = this.ctx;
    this.model = settings.ollamaModel;
    this.host = settings.ollamaHost.replace(/\/+$/, "");
    this.numCtx = settings.ollamaNumCtx || autoNumCtx(this.host, platform.memoryBytes());
    this.timeoutMs = settings.ollamaTimeoutSeconds * 1000;
    this.turns.forget();
    // Another model was chosen during a turn: the one before it makes room.
    if (this.used.size) void this.unload(this.usedKey()).then(() => this.turns.note());
  }

  /** The chosen model's size on disk, about what it takes in memory. */
  private async modelBytes(): Promise<number | null> {
    try {
      const res = await this.ctx.platform.fetch(`${this.host}/api/tags`, { signal: AbortSignal.timeout(3000) });
      const tags = (await res.json()) as { models?: { name?: string; size?: number }[] };
      return (tags.models ?? []).find((m) => m.name === this.model || m.name === `${this.model}:latest`)?.size ?? null;
    } catch {
      return null;
    }
  }

  /** The models used in this turn, where they are. ⚙ may choose another one meanwhile. */
  private readonly used = new Map<string, { host: string; model: string }>();
  private usedKey = (host = this.host, model = this.model) => `${host} ${model}`;

  /** Out of that computer's memory, for whoever has the next turn: all used ones, or all but `keep`. */
  private async unload(keep?: string): Promise<void> {
    const out = [...this.used].filter(([key]) => key !== keep);
    for (const [key] of out) this.used.delete(key);
    await Promise.all(out.map(([, m]) => this.post("/api/generate", { model: m.model, keep_alive: 0 }, 10_000, m.host).catch(() => {})));
  }

  private post(path: string, body: unknown, timeoutMs = this.timeoutMs, host = this.host): Promise<Response> {
    return this.ctx.platform.fetch(`${host}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  }

  async status(): Promise<EngineStatus> {
    if (!this.model) {
      return {
        ready: false,
        reason:
          "No Ollama model chosen. Install one (for example: ollama pull qwen3), " +
          "then choose it in Settings, under Engines.",
        code: "ollamaNoModelSetup",
        params: {},
      };
    }
    let tags: { models?: { name?: string }[] };
    try {
      const res = await this.ctx.platform.fetch(`${this.host}/api/tags`, {
        signal: AbortSignal.timeout(1000),
      });
      tags = (await res.json()) as typeof tags;
    } catch {
      return {
        ready: false,
        reason: `Ollama isn't running at ${this.host}. Open the Ollama app, or check the address in Settings, then retry.`,
        code: "ollamaNotRunning",
        params: { host: this.host },
      };
    }
    const names = new Set((tags.models ?? []).map((m) => m.name ?? ""));
    if (!names.has(this.model) && !names.has(`${this.model}:latest`)) {
      return {
        ready: false,
        reason: `The model ${this.model} isn't installed. Run: ollama pull ${this.model}`,
        code: "ollamaNotInstalled",
        params: { model: this.model },
      };
    }
    const fit = await this.loaded();
    if (fit && fit.share < FULL_FIT) {
      const pct = Math.round(fit.share * 100);
      return {
        ready: true,
        reason: "",
        note: {
          code: "ollamaPartial",
          params: { model: this.model, pct },
          text: `Only ${pct}% of ${this.model} fits in the graphics card of the computer running Ollama, ` +
            "so it runs very slowly. A smaller model will be much faster.",
        },
      };
    }
    return { ready: true, reason: "" };
  }

  /**
   * Whether the chosen model is loaded on that computer, and the share of it in the graphics
   * card's memory (the rest runs on the processor, much slower). Null if not loaded or unknown.
   */
  private async loaded(): Promise<{ share: number } | null> {
    try {
      const res = await this.ctx.platform.fetch(`${this.host}/api/ps`, { signal: AbortSignal.timeout(1500) });
      if (res.status >= 400) return null;
      const ps = (await res.json()) as { models?: { name?: string; size?: number; size_vram?: number }[] };
      const m = (ps.models ?? []).find((x) => x.name === this.model || x.name === `${this.model}:latest`);
      if (!m || !m.size) return null;
      return { share: Math.min(1, (m.size_vram ?? 0) / m.size) };
    } catch {
      return null;
    }
  }

  /**
   * Tell `progress` whether the model is loading (`before` the call), or loaded but only partly
   * on the graphics card. True when it wasn't loaded yet.
   */
  private async reportFit(progress: ProgressSink, before: boolean): Promise<boolean> {
    const fit = await this.loaded();
    if (!fit) {
      if (before) progress({ phase: "loading" });
      return true;
    }
    if (fit.share < FULL_FIT) progress({ partial: fit.share });
    return false;
  }

  private async chat(
    system: string,
    user: string,
    schema: Record<string, unknown>,
    extra: Record<string, unknown> = {},
    progress?: ProgressSink,
  ): Promise<string> {
    if (!this.model) throw new EngineError("No Ollama model chosen: choose one in Settings, under Engines.", "ollamaNoModel");
    // The limits below start when its turn has come.
    return this.turns.run((stop) => {
      if (stop && !this.used.has(this.usedKey())) { // within a turn
        this.used.set(this.usedKey(), { host: this.host, model: this.model });
        void this.turns.note();
      }
      return this.chatNow(system, user, schema, extra, progress, stop);
    }, progress);
  }

  private async chatNow(
    system: string,
    user: string,
    schema: Record<string, unknown>,
    extra: Record<string, unknown>,
    progress?: ProgressSink,
    stop?: AbortSignal,
  ): Promise<string> {
    const body = {
      model: this.model,
      // Streamed, so the reader can see the answer arriving (and tell slow from stuck).
      stream: true,
      // Thinking models (qwen3, gemma4, …) otherwise spend the whole context reasoning
      // and return an empty answer. Models that can't think ignore this.
      think: false,
      format: schema,
      options: { num_ctx: this.numCtx, temperature: 0 },
      messages: [
        { role: "system", content: system },
        { role: "user", content: user, ...extra },
      ],
    };
    let tokens = 0;
    let stalled = false;
    // Until the answer starts (a model load included): the configured limit. Then: STALL_SECONDS
    // of silence at a time.
    const ctl = new AbortController();
    const stopNow = () => ctl.abort();
    stop?.addEventListener("abort", stopNow, { once: true });
    if (stop?.aborted) ctl.abort();
    let timer = setTimeout(() => ctl.abort(), this.timeoutMs);
    const alive = () => {
      clearTimeout(timer);
      timer = setTimeout(() => { stalled = true; ctl.abort(); }, STALL_SECONDS * 1000);
    };
    // First, whether the model must be loaded (a few ms on a home network, at most 1.5 s).
    const wasLoading = progress ? await this.reportFit(progress, true) : false;
    let content = "";
    let doneReason = "";
    try {
      let res: Response;
      try {
        res = await this.ctx.platform.fetch(`${this.host}/api/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: ctl.signal,
        });
      } catch (exc) {
        if (ctl.signal.aborted) throw exc;
        throw new EngineError(`Could not reach Ollama at ${this.host}. Is it running?`, "ollamaUnreachable", { host: this.host });
      }
      if (res.status === 404) {
        throw new EngineError(`The model ${this.model} isn't installed. Run: ollama pull ${this.model}`, "ollamaNotInstalled", {
          model: this.model,
        });
      }
      if (res.status >= 400) {
        const message = await errorText(res);
        throw new EngineError(`Ollama error ${res.status}: ${message}`, "ollamaError", { status: res.status, message });
      }
      for await (const line of ndjson(res, ctl.signal)) {
        const d = JSON.parse(line) as { done_reason?: string; error?: string; message?: { content?: string } };
        if (d.error) throw new EngineError(`Ollama error: ${d.error}`, "ollamaError", { status: 200, message: d.error });
        const piece = d.message?.content ?? "";
        if (piece) {
          content += piece;
          tokens++;
          alive();
          // Once it has loaded, see how much of the model made it onto the graphics card.
          if (tokens === 1 && progress && wasLoading) void this.reportFit(progress, false);
          progress?.({ phase: "writing", tokens });
        }
        if (d.done_reason) doneReason = d.done_reason;
      }
    } catch (exc) {
      if (exc instanceof EngineError) throw exc;
      if (ctl.signal.aborted && stalled) {
        throw new EngineError(
          `Ollama stopped answering for ${STALL_SECONDS} s. The computer running it may be busy, ` +
            "asleep or out of memory.",
          "ollamaStalled",
          { seconds: STALL_SECONDS },
        );
      }
      if (ctl.signal.aborted) {
        throw new EngineError(
          `Ollama took longer than ${Math.round(this.timeoutMs / 1000)} s. A smaller model may ` +
            "suit this machine better.",
          "ollamaTimeout",
          { seconds: Math.round(this.timeoutMs / 1000) },
        );
      }
      if (exc instanceof SyntaxError) throw new EngineError("Ollama sent an answer DunneLearn couldn't read.", "noAnswer", { engine: "Ollama" });
      throw new EngineError(`Could not reach Ollama at ${this.host}. Is it running?`, "ollamaUnreachable", { host: this.host });
    } finally {
      clearTimeout(timer);
      stop?.removeEventListener("abort", stopNow);
    }
    if (doneReason === "length") {
      throw new EngineError(
        `Too long for this model's context (${this.numCtx} tokens); ` +
          "raise [ollama] num_ctx, for example to 32768.",
        "ollamaContext",
        { numCtx: this.numCtx },
      );
    }
    if (!content) throw new EngineError("Ollama returned no answer.", "noAnswer", { engine: "Ollama" });
    return content;
  }

  async annotate(text: string, lang: string, level: string, progress?: ProgressSink, own = "en"): Promise<Annotation> {
    const { catalog } = this.ctx;
    const out = await this.chat(
      catalog.systemPrompt(lang, own),
      userPrompt(catalog, text, lang, level),
      annotationJsonSchema(catalog.noteKinds),
      {},
      progress,
    );
    return parseAnnotation(catalog, out, "Ollama");
  }

  structured(system: string, user: string, schema: Record<string, unknown>): Promise<string> {
    return this.chat(system, user, schema);
  }

  async extract(image: Uint8Array, _mediaType: string, own = "en"): Promise<ImageText> {
    let capabilities: string[] = [];
    try {
      const show = await this.post("/api/show", { model: this.model });
      if (show.status < 400) capabilities = ((await show.json()) as { capabilities?: string[] }).capabilities ?? [];
    } catch {
      capabilities = [];
    }
    if (!capabilities.includes("vision")) {
      throw new EngineError(
        `The Ollama model ${this.model} can't read images. Use a vision model, ` +
          "or another engine, for pictures.",
        "ollamaNoVision",
        { model: this.model },
      );
    }
    const out = await this.chat(this.ctx.catalog.imagePromptFor(own), IMAGE_REQUEST, imageJsonSchema(), {
      images: [toBase64(image)],
    });
    return parseImageText(out, "Ollama");
  }
}

/**
 * The lines of a streamed (newline-delimited JSON) answer, as they arrive. Stops with an
 * error when `signal` aborts, even if the transport doesn't end the body itself.
 */
async function* ndjson(res: Response, signal: AbortSignal): AsyncGenerator<string> {
  const reader = res.body?.getReader();
  if (!reader) {
    for (const line of (await res.text()).split("\n")) if (line.trim()) yield line;
    return;
  }
  const stop = () => void reader.cancel().catch(() => {});
  signal.addEventListener("abort", stop, { once: true });
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (signal.aborted) throw new DOMException("The answer stopped arriving.", "AbortError");
    buffer += decoder.decode(value, { stream: !done });
    let nl: number;
    while ((nl = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (line) yield line;
    }
    if (done) break;
  }
  if (buffer.trim()) yield buffer.trim();
}

async function errorText(res: Response): Promise<string> {
  const text = await res.text();
  try {
    return String((JSON.parse(text) as { error?: string }).error ?? text);
  } catch {
    return text.slice(0, 200);
  }
}
