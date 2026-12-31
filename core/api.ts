/**
 * The reader's API, one function per endpoint.
 *
 * The dev server (dev/server.ts) wraps these in HTTP routes with the same paths, JSON and
 * status codes as the Python app. In Round 4 the UI calls them directly inside the page.
 */

import { carryOverOldDatabase, loadSettings, type Settings } from "./config.ts";
import { EngineError, type EngineContext, SpendCapError, UsageLimitError } from "./engines/index.ts";
import { isLocalHost, listModels, normalizeHost, OLLAMA_KV, OllamaEngine } from "./engines/ollama.ts";
import { NO_TURNS, serviceAddress, type Turnstile, TURNSTILE_KV, TURNSTILE_PORT, type TurnstileChoice } from "./engines/turnstile.ts";
import { FetchError, fetchPage, normaliseUrl, pageFromImage, pageFromText } from "./fetch.ts";
import { Catalog, isLevel, isOwnLanguage, LEVELS, OWN_LANGUAGES } from "./languages.ts";
import type { Page } from "./models.ts";
import { dirname, joinPath, type Platform } from "./platform.ts";
import { Recall, RecallError } from "./recall.ts";
import { ProgressBoard } from "./progress.ts";
import { Router } from "./router.ts";
import { CARD_STATUSES, type CardStatus, Store } from "./store.ts";
import { CardError, type CardKind, isGrade, STARRABLE, Study, type Verdict } from "./study.ts";
import { CodedError, codeOf, type MessageParams } from "./messages.ts";
import { pyStrip } from "./text.ts";
import { ZodError } from "zod";

/** An error the HTTP layer turns into `{"detail": message}` with this status. */
export class HttpError extends CodedError {
  readonly status: number;

  /** `code` and `params` (core/messages.ts) let the UI say it in its own language. */
  constructor(status: number, detail: string, code = "", params: MessageParams = {}) {
    super(detail, code, params);
    this.status = status;
  }

  static from(status: number, exc: Error): HttpError {
    const { code, params } = codeOf(exc);
    return new HttpError(status, exc.message, code, params);
  }
}

export const IMAGE_TYPES: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
  "image/gif": ".gif",
};
const DATA_URL = /^data:(image\/[a-z+.-]+);base64,(.+)$/su;
const IMAGE_ID = /^[0-9a-f]{20}$/u;

type Body = Record<string, unknown>;

function engineErrors(exc: unknown): unknown {
  if (exc instanceof SpendCapError) return HttpError.from(402, exc);
  if (exc instanceof UsageLimitError) return HttpError.from(429, exc);
  if (exc instanceof EngineError) return HttpError.from(502, exc);
  return exc;
}

/** Request checks, like the pydantic models in reader/server.py (all 422). */
function str(body: Body, key: string, required: true): string;
function str(body: Body, key: string, required?: false): string | undefined;
function str(body: Body, key: string, required = false): string | undefined {
  const value = body[key];
  if (value === undefined || value === null) {
    if (required) throw new HttpError(422, `'${key}' is required`);
    return undefined;
  }
  if (typeof value !== "string") throw new HttpError(422, `'${key}' must be a string`);
  return value;
}

function int(body: Body, key: string, required = false): number | undefined {
  const value = body[key];
  if (value === undefined || value === null) {
    if (required) throw new HttpError(422, `'${key}' is required`);
    return undefined;
  }
  if (typeof value !== "number" || !Number.isInteger(value)) throw new HttpError(422, `'${key}' must be a whole number`);
  return value;
}

function bool(body: Body, key: string): boolean | undefined {
  const value = body[key];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "boolean") throw new HttpError(422, `'${key}' must be true or false`);
  return value;
}

interface OllamaChoice {
  host?: string;
  model?: string;
}

/** The Ollama address and model saved in ⚙ (they override config.toml), or none. */
async function savedOllama(store: Store): Promise<OllamaChoice> {
  const raw = await store.getSetting(OLLAMA_KV);
  if (!raw) return {};
  try {
    const value = JSON.parse(raw) as Record<string, unknown>;
    const out: OllamaChoice = {};
    if (typeof value.host === "string" && normalizeHost(value.host)) out.host = normalizeHost(value.host)!;
    if (typeof value.model === "string" && value.model) out.model = value.model;
    return out;
  } catch {
    return {};
  }
}

function withOllama(settings: Settings, configured: Required<OllamaChoice>, saved: OllamaChoice): Settings {
  return { ...settings, ollamaHost: saved.host ?? configured.host, ollamaModel: saved.model ?? configured.model };
}

async function savedTurnstile(store: Store): Promise<TurnstileChoice> {
  try {
    const v = JSON.parse((await store.getSetting(TURNSTILE_KV)) || "{}") as Record<string, unknown>;
    const text = (x: unknown) => (typeof x === "string" ? x : "");
    return { on: v.on === true, address: text(v.address), tokenFor: text(v.tokenFor) };
  } catch {
    return NO_TURNS;
  }
}

/** Study-mode mistakes in a request are the caller's (422), like pydantic's. */
async function studyErrors<T>(job: () => Promise<T>): Promise<T> {
  try {
    return await job();
  } catch (exc) {
    if (exc instanceof CardError) throw new HttpError(422, exc.message);
    if (exc instanceof RecallError) throw new HttpError(422, exc.message, exc.code, exc.params);
    if (exc instanceof ZodError) throw new HttpError(422, exc.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
    throw exc;
  }
}

function bytesToHexSha256(bytes: Uint8Array): Promise<string> {
  return crypto.subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>).then((d) =>
    Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join(""),
  );
}

/** Python's base64.b64decode(validate=False): characters outside the alphabet are skipped. */
function decodeBase64(text: string): Uint8Array {
  let clean = text.replace(/[^A-Za-z0-9+/]/gu, "");
  const rem = clean.length % 4;
  if (rem === 1) throw new HttpError(400, "That image could not be read.", "imageUnreadable");
  if (rem) clean += "=".repeat(4 - rem);
  const binary = atob(clean);
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

export interface ApiOptions {
  platform: Platform;
  /** The folder that holds config.toml, reader/ and static/. */
  root: string;
  configPath?: string;
  overlay?: string;
  /** Where the database lives, instead of config.toml's `[storage] db_path` (the app's data folder). */
  dbPath?: string;
  /** Told as each startup step begins (the desktop app's splash). */
  progress?: (stage: "languages" | "settings" | "library") => void;
  log?: (message: string) => void;
  /** For tests: a ready settings, store or router. */
  settings?: Settings;
  store?: Store;
  router?: (ctx: EngineContext) => Router;
  /** For tests: study mode's clock. */
  clock?: () => Date;
}

export class Api {
  readonly ctx: EngineContext;
  readonly router: Router;
  readonly study: Study;
  readonly recall: Recall;
  readonly board = new ProgressBoard();
  private readonly imagesDir: string;
  /** config.toml's (or settings.toml's) Ollama address and model, before ⚙'s. */
  private readonly ollamaConfigured: Required<OllamaChoice>;

  private constructor(
    ctx: EngineContext,
    router: Router,
    ollamaConfigured: Required<OllamaChoice>,
    clock?: () => Date,
  ) {
    this.ctx = ctx;
    this.ollamaConfigured = ollamaConfigured;
    this.router = router;
    this.study = new Study(ctx.store, ctx.catalog, clock);
    this.recall = new Recall(ctx, router, this.study);
    this.imagesDir = joinPath(dirname(ctx.settings.dbPath), "images");
  }

  static async create(opts: ApiOptions): Promise<Api> {
    const { platform } = opts;
    opts.progress?.("languages");
    const catalog = await Catalog.load(platform.files, opts.root);
    opts.progress?.("settings");
    let settings =
      opts.settings ??
      (await loadSettings(platform.files, opts.configPath ?? joinPath(opts.root, "config.toml"), catalog, {
        overlay: opts.overlay,
        env: (n) => platform.env(n),
      }));
    if (opts.dbPath) settings = { ...settings, dbPath: opts.dbPath };
    opts.progress?.("library");
    let store = opts.store;
    if (!store) {
      // Before opening the database, or a fresh empty one would block the move for good.
      if (await carryOverOldDatabase(platform.files, settings.dbPath)) {
        (opts.log ?? console.log)("Moved your reading history to dunnelearn.sqlite3 (DunneLearn's new name).");
      }
      store = await Store.open(await platform.openDb(settings.dbPath), catalog.noteKinds);
    }
    const configured = { host: settings.ollamaHost, model: settings.ollamaModel };
    settings = withOllama(settings, configured, await savedOllama(store));
    const turnstile = await savedTurnstile(store);
    if (turnstile.tokenFor.startsWith("http://")) { // from before DunneTurnstile 0.2, which knows it no longer
      turnstile.tokenFor = "";
      await platform.secrets.remove?.("DUNNETURNSTILE_TOKEN").catch(() => {});
      await store.setSetting(TURNSTILE_KV, JSON.stringify(turnstile));
    }
    settings = { ...settings, turnstile };
    const ctx: EngineContext = { settings, store, catalog, platform };
    return new Api(ctx, opts.router ? opts.router(ctx) : new Router(ctx), configured, opts.clock);
  }

  async close(): Promise<void> {
    await this.rest();
    return this.ctx.store.close();
  }

  /** Gives back an unused turn on a shared computer (the app goes to the background). */
  async rest(): Promise<void> {
    await this.turns()?.rest();
  }

  /** Turns belong to the built-in Ollama engine; a plug-in in its place has none. */
  private turns(): Turnstile | undefined {
    const engine = this.router.engines.get("ollama");
    return engine instanceof OllamaEngine ? engine.turns : undefined;
  }

  private lang(value: unknown, what = "lang"): string | undefined {
    if (value === undefined || value === null || value === "") return undefined;
    if (!this.ctx.catalog.has(value)) {
      const known = [...this.ctx.catalog.languages.keys()].sort().join(", ");
      throw new HttpError(422, `${what}: unsupported language ${JSON.stringify(value)}; known: ${known}`);
    }
    return value;
  }

  // ---------------------------------------------------------------- helpers

  private async pagePayload(page: Page, lang: string) {
    const annotations: Record<string, unknown> = {};
    for (const block of page.blocks) {
      if (block.kind === "meta") continue;
      const hit = await this.router.cached(block.text, lang);
      if (hit) {
        annotations[String(block.id)] = {
          annotation: hit.annotation,
          engine: hit.engine,
          model: hit.model,
          cached: true,
        };
      }
    }
    return { page, annotations, lang };
  }

  private async spendInfo() {
    return {
      month_usd: Math.round((await this.ctx.store.monthSpend()) * 1e4) / 1e4,
      cap_usd: this.ctx.settings.monthlyCapUsd,
    };
  }

  /** For ⚙: where Ollama is, and config.toml's address to fall back to. */
  private ollamaInfo() {
    const { ollamaHost: host, ollamaModel: model } = this.ctx.settings;
    return { host, model, here: isLocalHost(host), default_host: this.ollamaConfigured.host };
  }

  private async prefs() {
    const lang = await this.router.lang();
    const levels: Record<string, string> = {};
    for (const code of this.ctx.catalog.languages.keys()) levels[code] = await this.router.level(code);
    return {
      engine: await this.router.engineName(),
      fallback: await this.router.fallbackName(),
      engines: await this.router.describe(),
      lang,
      levels,
      own: await this.router.own(),
      own_languages: Object.keys(OWN_LANGUAGES),
      spend: await this.spendInfo(),
      ollama: this.ollamaInfo(),
      turnstile: (await this.turns()?.state()) ?? null,
      study: { ...(await this.study.settings()), ...(await this.study.dueCount(lang)) },
    };
  }

  // ---------------------------------------------------------------- endpoints

  /** GET /api/state */
  async state() {
    const { settings, catalog, store } = this.ctx;
    return {
      ...(await this.prefs()),
      familiar_after: settings.familiarAfter,
      seen: await store.seenCounts(await this.router.lang()),
      level_names: [...LEVELS],
      languages: [...catalog.languages.values()].map((l) => ({
        code: l.code,
        name: l.name,
        native: l.native,
        speech: l.speech,
        voices: [...l.voices],
        colour: l.colour,
        script: l.script,
        ruby: l.ruby,
        note_kinds: l.note_kinds,
      })),
      bookmarks: settings.bookmarks.map((g) => ({ group: g.group, lang: g.lang, items: g.items })),
    };
  }

  /** GET /api/page?url=&lang=&refresh= */
  async page(url: string | undefined, lang?: string, refresh = false) {
    if (!url) throw new HttpError(422, "'url' is required");
    const target = this.lang(lang) ?? (await this.router.lang());
    const stored = url.startsWith("paste:") || url.startsWith("image:");
    const key = stored ? url : normaliseUrl(url);
    const { store, settings } = this.ctx;
    let page = refresh && !stored ? null : await store.getPage(key, settings.pageCacheMinutes * 60);
    if (!page) {
      if (stored) throw new HttpError(404, "That text or image is no longer available.", "pageGone");
      try {
        page = await fetchPage(key, this.ctx, target);
      } catch (exc) {
        if (exc instanceof FetchError) throw HttpError.from(422, exc);
        throw exc;
      }
      page.url = key;
      await store.putPage(page);
    }
    return this.pagePayload(page, target);
  }

  /** POST /api/paste?lang= */
  async paste(body: Body, lang?: string) {
    const text = str(body, "text", true);
    const title = str(body, "title") ?? "";
    const target = this.lang(lang) ?? (await this.router.lang());
    let page: Page;
    try {
      page = await pageFromText(text, pyStrip(title), this.ctx);
    } catch (exc) {
      if (exc instanceof FetchError) throw HttpError.from(422, exc);
      throw exc;
    }
    await this.ctx.store.putPage(page);
    return this.pagePayload(page, target);
  }

  /** POST /api/image */
  async image(body: Body) {
    const data = str(body, "data", true);
    const target = this.lang(body.lang) ?? (await this.router.lang());
    const m = DATA_URL.exec(pyStrip(data));
    const mediaType = m?.[1];
    if (!m || !mediaType || !(mediaType in IMAGE_TYPES)) {
      throw new HttpError(415, "Please use a PNG, JPEG, WebP or GIF image.", "imageType");
    }
    let raw: Uint8Array;
    try {
      raw = decodeBase64(m[2]!);
    } catch {
      throw new HttpError(400, "That image could not be read.", "imageUnreadable");
    }
    const maxMb = this.ctx.settings.imageMaxMb;
    if (raw.length > maxMb * 1024 * 1024) throw new HttpError(413, `Images up to ${maxMb} MB, please.`, "imageTooBig", { mb: maxMb });
    const imageId = (await bytesToHexSha256(raw)).slice(0, 20);
    const existing = await this.ctx.store.getPage(`image:${imageId}`, 0);
    if (existing) return this.pagePayload(existing, target);

    await this.ctx.platform.files.writeBytes(joinPath(this.imagesDir, imageId + IMAGE_TYPES[mediaType]), raw);
    let page: Page;
    let note: string;
    try {
      const result = await this.router.extract(raw, mediaType);
      note = result.note;
      page = pageFromImage(result.found, imageId, this.ctx.catalog);
    } catch (exc) {
      if (exc instanceof FetchError) throw HttpError.from(422, exc);
      throw engineErrors(exc);
    }
    await this.ctx.store.putPage(page);
    return { ...(await this.pagePayload(page, target)), note };
  }

  /** GET /api/image-file/{id}: the stored image's bytes and type. */
  async imageFile(imageId: string): Promise<{ bytes: Uint8Array; mediaType: string }> {
    if (!IMAGE_ID.test(imageId)) throw new HttpError(404, "No such image");
    for (const [mediaType, ext] of Object.entries(IMAGE_TYPES)) {
      const path = joinPath(this.imagesDir, imageId + ext);
      if (await this.ctx.platform.files.exists(path)) {
        return { bytes: await this.ctx.platform.files.readBytes(path), mediaType };
      }
    }
    throw new HttpError(404, "No such image");
  }

  /** POST /api/annotate */
  async annotate(body: Body) {
    const text = pyStrip(str(body, "text", true));
    const lang = this.lang(body.lang);
    if (!text) throw new HttpError(400, "Empty text");
    // The UI's name for this request, so GET /api/progress can say how it is getting on.
    const ticket = str(body, "ticket")?.slice(0, 64);
    if (ticket) this.board.start(ticket);
    const board = this.board;
    const follow = ticket
      ? { working: (info: Parameters<ProgressBoard["working"]>[1]) => board.working(ticket, info),
          report: (r: Parameters<ProgressBoard["report"]>[1]) => board.report(ticket, r) }
      : undefined;
    try {
      const result = await this.router.annotate(text, lang ?? (await this.router.lang()), follow);
      return {
        annotation: result.annotation,
        engine: result.engine,
        model: result.model,
        cached: result.cached,
        note: result.note,
        spend: await this.spendInfo(),
      };
    } catch (exc) {
      throw engineErrors(exc);
    } finally {
      if (ticket) this.board.end(ticket);
    }
  }

  /** GET /api/progress: the open annotation requests, by the UI's ticket. */
  progressNow() {
    return this.board.snapshot();
  }

  /** POST /api/seen */
  async seen(body: Body) {
    const lemma = str(body, "lemma", true);
    const lang = this.lang(body.lang) ?? (await this.router.lang());
    const count = await this.ctx.store.logSeen(
      lang,
      lemma,
      str(body, "gloss") ?? "",
      str(body, "gender") ?? "",
      str(body, "pos") ?? "",
      str(body, "example") ?? "",
    );
    return { count };
  }

  /** GET /api/wortschatz?lang= */
  async wortschatz(lang?: string) {
    const target = this.lang(lang) ?? (await this.router.lang());
    return { lang: target, words: await this.ctx.store.seenWords(target) };
  }

  /** POST /api/settings */
  async settings(body: Body) {
    // Everything is checked before anything changes, as pydantic did.
    const engine = str(body, "engine");
    const fallback = str(body, "fallback");
    const lang = this.lang(body.lang);
    const level = str(body, "level");
    if (level !== undefined && !isLevel(level)) {
      throw new HttpError(422, `level must be one of ${LEVELS.join(", ")}`);
    }
    const levelLang = this.lang(body.level_lang, "level_lang");
    const own = str(body, "own");
    if (own !== undefined && !isOwnLanguage(own)) {
      throw new HttpError(422, `own must be one of ${Object.keys(OWN_LANGUAGES).join(", ")}`);
    }
    const study = body.study;
    if (study !== undefined && (typeof study !== "object" || study === null || Array.isArray(study))) {
      throw new HttpError(422, "'study' must be an object");
    }
    const ollama = body.ollama === undefined ? undefined : await this.ollamaChoice(body.ollama);
    const turns = body.turnstile === undefined ? undefined : this.turnstileChoice(body.turnstile);
    if (study !== undefined) await studyErrors(() => this.study.saveSettings(study));
    if (ollama) {
      await this.ctx.store.setSetting(OLLAMA_KV, JSON.stringify(ollama));
      this.ctx.settings = withOllama(this.ctx.settings, this.ollamaConfigured, ollama);
      this.router.reloadSettings();
    }
    if (turns) await this.saveTurnstile(turns);
    try {
      if (engine) {
        await this.router.setEngine(engine);
        if (engine !== "ollama") this.turns()?.cancelWaiting();
      }
      if (fallback !== undefined) await this.router.setFallback(fallback);
    } catch (exc) {
      if (exc instanceof RangeError) throw new HttpError(422, exc.message);
      throw exc;
    }
    if (own) await this.router.setOwn(own);
    if (lang) await this.router.setLang(lang);
    if (level) await this.router.setLevel(levelLang ?? (await this.router.lang()), level);
    return { ...(await this.prefs()), seen: await this.ctx.store.seenCounts(await this.router.lang()) };
  }

  /** The saved Ollama choice after applying `{host?, model?}`; "" goes back to config.toml's. */
  private async ollamaChoice(value: unknown): Promise<OllamaChoice> {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      throw new HttpError(422, "'ollama' must be an object");
    }
    const host = str(value as Body, "host");
    const model = str(value as Body, "model");
    const next = await savedOllama(this.ctx.store);
    if (host !== undefined) {
      if (!host.trim()) delete next.host;
      else {
        const tidy = normalizeHost(host);
        if (!tidy) throw new HttpError(422, `Not an Ollama address: ${host}`, "ollamaBadHost", { host });
        next.host = tidy;
      }
    }
    if (model !== undefined) {
      const name = model.trim();
      if (name.length > 200 || /[\s\p{Cc}]/u.test(name)) {
        throw new HttpError(422, `Not an Ollama model name: ${name}`, "ollamaBadModel", { model: name });
      }
      if (name) next.model = name;
      else delete next.model;
    }
    return next;
  }

  /** GET /api/ollama/models?host=: what the Ollama there has pulled (for ⚙'s chooser). */
  async ollamaModels(host?: string) {
    const target = host?.trim() ? normalizeHost(host) : this.ctx.settings.ollamaHost;
    if (!target) throw new HttpError(422, `Not an Ollama address: ${host}`, "ollamaBadHost", { host: host ?? "" });
    const models = await listModels((url, init) => this.ctx.platform.fetch(url, init), target);
    return { host: target, here: isLocalHost(target), reachable: models !== null, models: models ?? [] };
  }

  /** The saved choice after applying `{on?, address?}`; "" goes back to port 7790 beside Ollama. */
  private turnstileChoice(value: unknown): TurnstileChoice {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
      throw new HttpError(422, "'turnstile' must be an object");
    }
    const { on } = value as Body;
    if (on !== undefined && typeof on !== "boolean") throw new HttpError(422, "'on' must be true or false");
    const next = { ...(this.ctx.settings.turnstile ?? NO_TURNS) };
    if (on !== undefined) next.on = on;
    const address = str(value as Body, "address");
    if (address !== undefined) {
      // http or https follows from which computer it is, never from what was typed.
      const tidy = address.trim() ? normalizeHost(address.trim().replace(/^https?:\/\//i, ""), TURNSTILE_PORT) : "";
      if (tidy === null) throw new HttpError(422, `Not an address: ${address}`, "turnBadAddress", { host: address });
      if (tidy && !serviceAddress(tidy, tidy)) {
        throw new HttpError(422, "Taking turns works only on your own network.", "turnNotHome");
      }
      next.address = tidy;
    }
    return next;
  }

  private async saveTurnstile(choice: TurnstileChoice): Promise<void> {
    await this.ctx.store.setSetting(TURNSTILE_KV, JSON.stringify(choice));
    this.ctx.settings = { ...this.ctx.settings, turnstile: choice };
    this.turns()?.forget();
  }

  /** GET /api/turnstile?check=: taking turns on Ollama's computer; `check` looks for the service now. */
  async turnstile(check = false) {
    return (await this.turns()?.state(check)) ?? null;
  }

  /** POST /api/turnstile: `{pair: code}` or `{resume: true}`. The token is never sent back. */
  async turnstileDo(body: Body) {
    const turns = this.turns();
    if (!turns) throw new HttpError(404, "Not Found");
    const pair = str(body, "pair");
    try {
      if (pair !== undefined) {
        const tokenFor = await turns.pair(pair);
        await this.saveTurnstile({ ...(this.ctx.settings.turnstile ?? NO_TURNS), on: true, tokenFor });
      }
    } catch (exc) {
      if (exc instanceof EngineError) throw new HttpError(422, exc.message, exc.code, exc.params);
      throw exc;
    }
    if (body.resume === true) turns.resume();
    return turns.state(pair !== undefined);
  }

  // ---------------------------------------------------------------- study mode

  /** POST /api/cards: star a word (cloze / say) or a note (why) from an annotated paragraph. */
  async addCard(body: Body) {
    const lang = this.lang(body.lang) ?? (await this.router.lang());
    const kind = str(body, "kind", true);
    if (!(STARRABLE as readonly string[]).includes(kind)) {
      throw new HttpError(422, `kind must be one of ${STARRABLE.join(", ")}`);
    }
    const text = pyStrip(str(body, "text", true));
    const where = { s: int(body, "s"), t: int(body, "t"), n: int(body, "n"), block: int(body, "block") };
    const page = { url: str(body, "url") ?? "", title: str(body, "title") ?? "" };
    const important = bool(body, "important") ?? false;
    // The snapshot comes from the saved annotation, never from the request.
    const hit = text ? await this.router.cached(text, lang) : null;
    if (!hit) throw new HttpError(422, "That paragraph hasn't been annotated yet.");
    return studyErrors(async () => ({
      card: await this.study.add(lang, kind as CardKind, hit.annotation, where, page, important),
      due: (await this.study.dueCount(lang)).due,
    }));
  }

  /** GET /api/cards?lang= */
  async cards(lang?: string) {
    const target = this.lang(lang) ?? (await this.router.lang());
    return { lang: target, cards: await this.study.list(target) };
  }

  /** POST /api/cards/update: {id, status?: active|known|ignored, important?} */
  async updateCard(body: Body) {
    const id = int(body, "id", true)!;
    const status = str(body, "status");
    if (status !== undefined && !(CARD_STATUSES as readonly string[]).includes(status)) {
      throw new HttpError(422, `status must be one of ${CARD_STATUSES.join(", ")}`);
    }
    const important = bool(body, "important");
    return studyErrors(async () => ({ card: await this.study.update(id, { status: status as CardStatus | undefined, important }) }));
  }

  /** POST /api/study/candidates: {lang, lemmas} → the lemmas not yet in the deck nor ignored. */
  async candidates(body: Body) {
    const lang = this.lang(body.lang) ?? (await this.router.lang());
    const lemmas = body.lemmas;
    if (!Array.isArray(lemmas) || !lemmas.every((l) => typeof l === "string")) {
      throw new HttpError(422, "'lemmas' must be a list of strings");
    }
    return { lemmas: await this.study.candidates(lang, lemmas as string[]) };
  }

  /** GET /api/study/session?lang=&minutes= */
  async session(lang?: string, minutes?: string) {
    const target = this.lang(lang) ?? (await this.router.lang());
    let length: number | undefined;
    if (minutes !== undefined && minutes !== "") {
      length = Number(minutes);
      if (![5, 10, 15].includes(length)) throw new HttpError(422, "minutes must be 5, 10 or 15");
    }
    return this.study.session(target, length);
  }

  /** POST /api/study/check: {id, typed} → verdict, expected answer, and what each rating would do. */
  async check(body: Body) {
    const id = int(body, "id", true)!;
    const typed = str(body, "typed") ?? "";
    return studyErrors(() => this.study.check(id, typed));
  }

  /** POST /api/study/answer: {id, rating 1–4, verdict?, duration_ms?} */
  async answer(body: Body) {
    const id = int(body, "id", true)!;
    const rating = body.rating;
    if (!isGrade(rating)) throw new HttpError(422, "rating must be 1 (again), 2 (hard), 3 (good) or 4 (easy)");
    const verdict = str(body, "verdict") ?? "";
    if (!["", "right", "almost", "wrong", "self"].includes(verdict)) throw new HttpError(422, "unknown verdict");
    const duration = int(body, "duration_ms") ?? 0;
    return studyErrors(() => this.study.answer(id, rating, verdict as Verdict | "", duration));
  }

  /** GET /api/study/progress?lang= : the learning dashboard. */
  async progress(lang?: string) {
    const target = this.lang(lang) ?? (await this.router.lang());
    return this.study.progress(target);
  }

  // ---------------------------------------------------------------- study mode, step 2

  /** The page a study request names: it must have been read here (pages are kept). */
  private async studyPage(body: Body): Promise<Page> {
    const url = str(body, "url", true);
    const stored = url.startsWith("paste:") || url.startsWith("image:");
    const page = await this.ctx.store.getPage(stored ? url : normaliseUrl(url), Number.MAX_SAFE_INTEGER);
    if (!page) throw new HttpError(404, "Open that page first.");
    return page;
  }

  /** POST /api/study/questions: {url, lang} → the page's key points as questions (pretest ones marked). */
  async questions(body: Body) {
    const page = await this.studyPage(body);
    const lang = this.lang(body.lang) ?? (await this.router.lang());
    try {
      const result = await studyErrors(() => this.recall.questions(page, lang));
      return { ...result, spend: await this.spendInfo() };
    } catch (exc) {
      throw engineErrors(exc);
    }
  }

  /** POST /api/study/recall: {url, lang, text, pretest?: {"1": "answer"}} → what was covered and missed. */
  async recallPage(body: Body) {
    const page = await this.studyPage(body);
    const lang = this.lang(body.lang) ?? (await this.router.lang());
    const text = str(body, "text", true);
    const raw = body.pretest ?? {};
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw new HttpError(422, "'pretest' must be an object");
    const pretest = new Map<number, string>();
    for (const [k, v] of Object.entries(raw)) {
      const n = Number(k);
      if (!Number.isInteger(n) || typeof v !== "string") throw new HttpError(422, "'pretest' maps point numbers to answers");
      pretest.set(n, v);
    }
    try {
      const result = await studyErrors(() => this.recall.recall(page, lang, text, pretest));
      return { ...result, spend: await this.spendInfo() };
    } catch (exc) {
      throw engineErrors(exc);
    }
  }

  /** POST /api/study/keep: {url, lang, n: [point numbers], important?} → the new point cards. */
  async keep(body: Body) {
    const page = await this.studyPage(body);
    const lang = this.lang(body.lang) ?? (await this.router.lang());
    const ns = body.n;
    if (!Array.isArray(ns) || !ns.length || !ns.every((n) => Number.isInteger(n))) {
      throw new HttpError(422, "'n' must be a list of point numbers");
    }
    const important = bool(body, "important") ?? false;
    return studyErrors(async () => ({ cards: await this.recall.keep(page, lang, ns as number[], important) }));
  }
}
