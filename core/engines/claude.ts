/** Claude through the Anthropic API. */

import Anthropic from "@anthropic-ai/sdk";

import type { Annotation, ImageText } from "../models.ts";
import { annotationJsonSchema, imageJsonSchema } from "../models.ts";
import { hasSecret, type KeyHint, SCRIPT_KEY_HINT } from "../platform.ts";
import {
  type Engine,
  type EngineContext,
  EngineError,
  type EngineStatus,
  IMAGE_REQUEST,
  parseAnnotation,
  parseImageText,
  Spend,
  toBase64,
  UsageLimitError,
  userPrompt,
} from "./base.ts";

/** The part of the Anthropic client the engine uses (tests pass a stand-in). */
export interface ClaudeClient {
  messages: { stream(params: Record<string, unknown>): { finalMessage(): Promise<ClaudeMessage> } };
  beta: { messages: { stream(params: Record<string, unknown>): { finalMessage(): Promise<ClaudeMessage> } } };
}

export interface ClaudeMessage {
  model?: string;
  stop_reason: string | null;
  content: { type: string; text?: string }[];
  usage: {
    input_tokens: number;
    output_tokens: number;
    cache_read_input_tokens?: number | null;
    cache_creation_input_tokens?: number | null;
  };
}

export class ClaudeEngine implements Engine {
  readonly name = "claude";
  readonly label = "Claude (API)";
  readonly paid = true;
  readonly local = false;
  readonly model: string;
  private readonly effort: string;
  private readonly fallback: boolean;
  private readonly spend: Spend;
  private readonly ctx: EngineContext;
  private client: ClaudeClient | undefined;
  private readonly injected: boolean;

  constructor(ctx: EngineContext, client?: ClaudeClient) {
    this.ctx = ctx;
    this.model = ctx.settings.claudeModel;
    this.effort = ctx.settings.claudeEffort;
    this.fallback = ctx.settings.claudeServerSideFallback;
    this.spend = new Spend(ctx.settings, ctx.store);
    this.client = client;
    this.injected = client !== undefined;
  }

  /** A key was saved or removed: build the client again on the next call. */
  reloadKeys(): void {
    if (!this.injected) this.client = undefined;
  }

  private get hint(): KeyHint {
    return this.ctx.platform.keyHint ?? SCRIPT_KEY_HINT;
  }

  async status(): Promise<EngineStatus> {
    if (!this.client && !(await hasSecret(this.ctx.platform.secrets, "ANTHROPIC_API_KEY"))) {
      return {
        ready: false,
        reason: `No Claude API key saved. ${this.hint.missing}`,
        code: "noKey",
        params: { engine: "Claude", hint: `missing.${this.hint.kind}` },
      };
    }
    return { ready: true, reason: "" };
  }

  private async getClient(): Promise<ClaudeClient> {
    if (!this.client) {
      const apiKey = await this.ctx.platform.secrets.get("ANTHROPIC_API_KEY");
      // Without a key, say so (and build nothing, so a key saved later is picked up).
      if (!apiKey) {
        throw new EngineError(`No Claude API key saved. ${this.hint.missing}`, "noKey", {
          engine: "Claude",
          hint: `missing.${this.hint.kind}`,
        });
      }
      this.client = new Anthropic({
        apiKey,
        fetch: this.ctx.platform.fetch,
        // The Tauri webview calls the API directly; the key never leaves this computer
        // except to Anthropic.
        dangerouslyAllowBrowser: true,
      }) as unknown as ClaudeClient;
    }
    return this.client;
  }

  private async call(system: string, content: unknown, schema: Record<string, unknown>): Promise<string> {
    await this.spend.check();
    const client = await this.getClient();
    const params = {
      model: this.model,
      max_tokens: 32000,
      system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
      output_config: { effort: this.effort, format: { type: "json_schema", schema } },
      messages: [{ role: "user", content }],
    };
    let response: ClaudeMessage;
    try {
      const stream = this.fallback
        ? client.beta.messages.stream({
            betas: ["server-side-fallback-2026-07-01"],
            fallbacks: "default",
            ...params,
          })
        : client.messages.stream(params);
      response = await stream.finalMessage();
    } catch (exc) {
      throw translate(exc, this.hint);
    }

    const usage = response.usage;
    await this.spend.record(
      String(response.model ?? this.model),
      usage.input_tokens,
      usage.output_tokens,
      usage.cache_read_input_tokens ?? 0,
      usage.cache_creation_input_tokens ?? 0,
      this.model,
    );
    if (response.stop_reason === "refusal") throw new EngineError("Claude declined to do this one.", "refused", { engine: "Claude" });
    if (response.stop_reason === "max_tokens") throw new EngineError("Too long to handle in one go.", "tooLong");
    return response.content
      .filter((b) => b.type === "text")
      .map((b) => b.text ?? "")
      .join("");
  }

  async annotate(text: string, lang: string, level: string, _progress?: unknown, own = "en"): Promise<Annotation> {
    const { catalog } = this.ctx;
    const out = await this.call(
      catalog.systemPrompt(lang, own),
      userPrompt(catalog, text, lang, level),
      annotationJsonSchema(catalog.noteKinds),
    );
    return parseAnnotation(catalog, out, "Claude");
  }

  structured(system: string, user: string, schema: Record<string, unknown>): Promise<string> {
    return this.call(system, user, schema);
  }

  async extract(image: Uint8Array, mediaType: string, own = "en"): Promise<ImageText> {
    const content = [
      { type: "image", source: { type: "base64", media_type: mediaType, data: toBase64(image) } },
      { type: "text", text: IMAGE_REQUEST },
    ];
    const out = await this.call(this.ctx.catalog.imagePromptFor(own), content, imageJsonSchema());
    return parseImageText(out, "Claude");
  }
}

/** The API's own message, without the SDK's "401 {json}" wrapping. */
function apiMessage(exc: { message?: string; error?: unknown }): string {
  const body = exc.error as { error?: { message?: string }; message?: string } | undefined;
  return body?.error?.message ?? body?.message ?? exc.message ?? "";
}

/** API errors become the reader's own, with a next step; anything else is passed on. */
function translate(exc: unknown, hint: KeyHint): unknown {
  if (exc instanceof EngineError) return exc;
  if (exc instanceof Anthropic.APIConnectionError) {
    return new EngineError("Could not reach the Anthropic API.", "apiUnreachable", { service: "Anthropic" });
  }
  if (exc instanceof Anthropic.APIError) {
    const message = apiMessage(exc);
    const status = exc.status ?? 0;
    if (status === 401) {
      return new EngineError(
`Anthropic rejected the API key (${message}). ${hint.rejected}`, "claudeKeyRejected", {
        message,
        hint: `rejected.${hint.kind}`,
      });
    }
    if (status === 403) return new EngineError(`API key not allowed to do this: ${message}`, "claudeKeyForbidden", { message });
    if (status === 429) return new UsageLimitError("Anthropic API rate limit reached; try again shortly.", "claudeRateLimit");
    if (status === 402 || String(exc).toLowerCase().includes("credit")) {
      return new UsageLimitError("Anthropic API credits exhausted.", "claudeCredits");
    }
    return new EngineError(`API error ${status}: ${message}`, "claudeApiError", { status, message });
  }
  return exc;
}
