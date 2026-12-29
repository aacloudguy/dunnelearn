/** Gemini through Google's API. */

import { ApiError, GoogleGenAI, ThinkingLevel } from "@google/genai";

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

export interface GeminiResponse {
  text?: string | undefined;
  modelVersion?: string | undefined;
  candidates?: { finishReason?: string | undefined }[] | undefined;
  usageMetadata?:
    | {
        promptTokenCount?: number | undefined;
        cachedContentTokenCount?: number | undefined;
        candidatesTokenCount?: number | undefined;
        thoughtsTokenCount?: number | undefined;
      }
    | undefined;
}

/** The part of the Google client the engine uses (tests pass a stand-in). */
export interface GeminiClient {
  models: { generateContent(params: Record<string, unknown>): Promise<GeminiResponse> };
}

const LEVELS: Record<string, ThinkingLevel> = {
  minimal: ThinkingLevel.MINIMAL,
  low: ThinkingLevel.LOW,
  medium: ThinkingLevel.MEDIUM,
  high: ThinkingLevel.HIGH,
};

export class GeminiEngine implements Engine {
  readonly name = "gemini";
  readonly label = "Gemini (API)";
  readonly paid = true;
  readonly local = false;
  readonly model: string;
  private readonly thinking: string;
  private readonly spend: Spend;
  private readonly ctx: EngineContext;
  private client: GeminiClient | undefined;
  private readonly injected: boolean;

  constructor(ctx: EngineContext, client?: GeminiClient) {
    this.ctx = ctx;
    this.model = ctx.settings.geminiModel;
    this.thinking = ctx.settings.geminiThinking;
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

  private async key(): Promise<string | undefined> {
    const { secrets } = this.ctx.platform;
    return (await secrets.get("GEMINI_API_KEY")) ?? (await secrets.get("GOOGLE_API_KEY"));
  }

  async status(): Promise<EngineStatus> {
    const { secrets } = this.ctx.platform;
    if (!this.client && !(await hasSecret(secrets, "GEMINI_API_KEY")) && !(await hasSecret(secrets, "GOOGLE_API_KEY"))) {
      return {
        ready: false,
        reason: `No Gemini API key saved. ${this.hint.missing}`,
        code: "noKey",
        params: { engine: "Gemini", hint: `missing.${this.hint.kind}` },
      };
    }
    return { ready: true, reason: "" };
  }

  private async getClient(): Promise<GeminiClient> {
    if (!this.client) {
      const apiKey = await this.key();
      // Without a key, say so (and build nothing, so a key saved later is picked up).
      if (!apiKey) {
        throw new EngineError(`No Gemini API key saved. ${this.hint.missing}`, "noKey", {
          engine: "Gemini",
          hint: `missing.${this.hint.kind}`,
        });
      }
      this.client = new GoogleGenAI({
        apiKey,
        httpOptions: { fetch: this.ctx.platform.fetch },
      }) as unknown as GeminiClient;
    }
    return this.client;
  }

  private async call(system: string, contents: unknown, schema: Record<string, unknown>): Promise<string> {
    await this.spend.check();
    let level: ThinkingLevel | undefined;
    if (this.thinking) {
      level = LEVELS[this.thinking.toLowerCase()];
      if (!level) {
        throw new EngineError(
          `[gemini] thinking = '${this.thinking}' isn't valid: use minimal, low, medium ` +
            "or high in config.toml.",
          "geminiThinking",
          { value: this.thinking },
        );
      }
    }
    let response: GeminiResponse;
    try {
      response = await (await this.getClient()).models.generateContent({
        model: this.model,
        contents,
        config: {
          systemInstruction: system,
          responseMimeType: "application/json",
          responseJsonSchema: schema,
          maxOutputTokens: 32000,
          ...(level ? { thinkingConfig: { thinkingLevel: level } } : {}),
        },
      });
    } catch (exc) {
      throw translate(exc, this.hint);
    }

    const usage = response.usageMetadata;
    if (usage) {
      const prompt = usage.promptTokenCount ?? 0;
      const cached = usage.cachedContentTokenCount ?? 0;
      // Thinking is billed as output; cached tokens are part of the prompt count.
      const out = (usage.candidatesTokenCount ?? 0) + (usage.thoughtsTokenCount ?? 0);
      const servedBy = response.modelVersion || this.model;
      await this.spend.record(servedBy, prompt - cached, out, cached, 0, this.model);
    }

    const reason = String(response.candidates?.[0]?.finishReason ?? "");
    if (reason.includes("MAX_TOKENS")) throw new EngineError("Too long to handle in one go.", "tooLong");
    if (["SAFETY", "PROHIBITED", "BLOCKLIST"].some((r) => reason.includes(r))) {
      throw new EngineError("Gemini declined to do this one.", "refused", { engine: "Gemini" });
    }
    if (!response.text) throw new EngineError("Gemini returned no answer.", "noAnswer", { engine: "Gemini" });
    return response.text;
  }

  async annotate(text: string, lang: string, level: string, _progress?: unknown, own = "en"): Promise<Annotation> {
    const { catalog } = this.ctx;
    const out = await this.call(
      catalog.systemPrompt(lang, own),
      userPrompt(catalog, text, lang, level),
      annotationJsonSchema(catalog.noteKinds),
    );
    return parseAnnotation(catalog, out, "Gemini");
  }

  structured(system: string, user: string, schema: Record<string, unknown>): Promise<string> {
    return this.call(system, user, schema);
  }

  async extract(image: Uint8Array, mediaType: string, own = "en"): Promise<ImageText> {
    const contents = [
      {
        role: "user",
        parts: [{ inlineData: { data: toBase64(image), mimeType: mediaType } }, { text: IMAGE_REQUEST }],
      },
    ];
    const out = await this.call(this.ctx.catalog.imagePromptFor(own), contents, imageJsonSchema());
    return parseImageText(out, "Gemini");
  }
}

/** The API's own message: the SDK wraps it as JSON inside its error text. */
function detailOf(exc: Error): string {
  const match = /\{[\s\S]*\}/.exec(exc.message);
  if (match) {
    try {
      const body = JSON.parse(match[0]) as { error?: { message?: string } };
      if (body.error?.message) return body.error.message;
    } catch {
      // not JSON: use the text as it is
    }
  }
  return exc.message;
}

/** Turn a Gemini API error into the reader's own error, with a next step. */
export function translate(exc: unknown, hint: KeyHint = SCRIPT_KEY_HINT): unknown {
  if (exc instanceof EngineError) return exc;
  if (!(exc instanceof ApiError)) {
    if (exc instanceof TypeError) return new EngineError("Could not reach the Gemini API.", "apiUnreachable", { service: "Gemini" });
    return exc;
  }
  const code = exc.status ?? 0;
  const detail = detailOf(exc);
  const lowered = detail.toLowerCase();
  if (code === 401 || lowered.includes("api_key_invalid") || lowered.includes("api key not valid")) {
    return new EngineError(`Google rejected the Gemini API key. ${hint.rejected}`, "geminiKeyRejected", {
      hint: `rejected.${hint.kind}`,
    });
  }
  if (code === 402 || (code === 403 && (lowered.includes("billing") || lowered.includes("payment")))) {
    return new UsageLimitError("Gemini billing needs attention in Google AI Studio.", "geminiBilling");
  }
  if (code === 429) return new UsageLimitError("Gemini rate limit or daily quota reached; try again later.", "geminiRateLimit");
  if (code === 403) return new EngineError(`Gemini API key not allowed to do this: ${detail}`, "geminiKeyForbidden", { message: detail });
  if (code === 404) {
    return new EngineError(`Gemini model not found; check [gemini] model in config.toml: ${detail}`, "geminiModel", {
      message: detail,
    });
  }
  return new EngineError(`Gemini API error ${code}: ${detail}`, "geminiApiError", { status: code, message: detail });
}
