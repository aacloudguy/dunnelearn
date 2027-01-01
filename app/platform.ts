/**
 * The desktop app's Platform: the core in the Tauri webview. Page fetches and API calls go
 * through Rust (plugin-http, so no CORS), files through plugin-fs, and SQLite and the OS
 * keychain through the app's own commands (src-tauri/src).
 *
 * Everything Tauri-specific comes in as `TauriDeps`, so the tests can pass fakes.
 */

import type { Db, Files, KeyHint, PinnedAnswer, PinnedRequest, Platform, Row, SecretName, Secrets, SqlValue } from "../core/platform.ts";
import { dirname, PinnedError } from "../core/platform.ts";

export interface TauriDeps {
  invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T>;
  fetch: typeof globalThis.fetch;
  fs: {
    readTextFile(path: string): Promise<string>;
    readFile(path: string): Promise<Uint8Array>;
    writeFile(path: string, data: Uint8Array): Promise<void>;
    exists(path: string): Promise<boolean>;
    rename(from: string, to: string): Promise<void>;
    readDir(path: string): Promise<{ name: string; isDirectory: boolean }[]>;
    mkdir(path: string, options: { recursive: boolean }): Promise<void>;
  };
  /** Read once at startup (`memory_bytes`). */
  memoryBytes: number | null;
  parser?: DOMParser;
}

export const APP_KEY_HINT: KeyHint = {
  kind: "app",
  missing: "Save it in ⚙ → API keys.",
  rejected: "Save a new one in ⚙ → API keys.",
};

/** The keys the app keeps in the OS keychain; GOOGLE_API_KEY exists only as a variable. */
export const KEY_NAMES = ["ANTHROPIC_API_KEY", "GEMINI_API_KEY", "DUNNETURNSTILE_TOKEN"] as const;
export type KeyName = (typeof KEY_NAMES)[number];
const isKeyName = (name: string): name is KeyName => (KEY_NAMES as readonly string[]).includes(name);

const ASK_AGAIN_MS = 30_000;

/**
 * Keys read from the keychain once per session (macOS may ask the person to allow each
 * read), and forgotten when one is saved or removed. A read that failed (the person said
 * no, or the keychain was locked) counts as "no key" only briefly: long enough that one
 * page's paragraphs don't each ask again, short enough that trying again asks.
 */
export class KeychainSecrets implements Secrets {
  private readonly cache = new Map<KeyName, { value: Promise<string | undefined>; until: number }>();
  private readonly invoke: TauriDeps["invoke"];
  private readonly now: () => number;

  constructor(invoke: TauriDeps["invoke"], now: () => number = Date.now) {
    this.invoke = invoke;
    this.now = now;
  }

  get(name: SecretName): Promise<string | undefined> {
    if (!isKeyName(name)) return Promise.resolve(undefined);
    let hit = this.cache.get(name);
    if (!hit || this.now() >= hit.until) {
      const entry = { value: Promise.resolve<string | undefined>(undefined), until: Infinity };
      entry.value = this.invoke<string | null>("secret_get", { name }).then(
        (v) => v || undefined,
        () => {
          entry.until = this.now() + ASK_AGAIN_MS;
          return undefined;
        },
      );
      this.cache.set(name, entry);
      hit = entry;
    }
    return hit.value;
  }

  /** Asks the keychain whether a key exists without reading it (no macOS prompt). */
  async has(name: SecretName): Promise<boolean> {
    if (!isKeyName(name)) return false;
    return this.invoke<boolean>("secret_status", { name }).catch(() => false);
  }

  stored(name: KeyName): Promise<boolean> {
    return this.has(name);
  }

  async save(name: KeyName, value: string): Promise<void> {
    // Forgotten afterwards, so a read during the save can't keep the old key.
    await this.invoke("secret_set", { name, value }).finally(() => this.cache.delete(name));
  }

  async remove(name: KeyName): Promise<void> {
    await this.invoke("secret_delete", { name }).finally(() => this.cache.delete(name));
  }
}

/**
 * Requests as the Python app sends them: without the `Origin` header plugin-http adds by
 * default (an empty value removes it, with its `unsafe-headers` feature). Sites such as
 * Reddit treat a browser-style cross-site request from a tool with suspicion.
 */
export function withoutOrigin(fetch: typeof globalThis.fetch): typeof globalThis.fetch {
  return (input, init) => {
    const headers = new Headers(init?.headers);
    if (!headers.has("Origin")) headers.set("Origin", "");
    return fetch(input, { ...init, headers });
  };
}

export function tauriFiles(fs: TauriDeps["fs"]): Files {
  return {
    readText: (path) => fs.readTextFile(path),
    readBytes: (path) => fs.readFile(path),
    async writeBytes(path, data) {
      await fs.mkdir(dirname(path), { recursive: true });
      await fs.writeFile(path, data);
    },
    exists: (path) => fs.exists(path),
    rename: (from, to) => fs.rename(from, to),
    async listDirs(dir) {
      return (await fs.readDir(dir)).filter((e) => e.isDirectory).map((e) => e.name);
    },
  };
}

export async function openTauriDb(invoke: TauriDeps["invoke"], path: string): Promise<Db> {
  const id = await invoke<number>("db_open", { path });
  const params = (p: readonly SqlValue[] | undefined) => p ?? [];
  return {
    exec: (sql) => invoke("db_exec", { id, sql }),
    run: (sql, p) => invoke("db_run", { id, sql, params: params(p) }),
    all: <T extends Row = Row>(sql: string, p?: readonly SqlValue[]) =>
      invoke<T[]>("db_all", { id, sql, params: params(p) }),
    close: () => invoke("db_close", { id }),
  };
}

/** src-tauri/src/turnstile.rs: the certificate check can't be done from a page. */
export async function tauriPinned(invoke: TauriDeps["invoke"], request: PinnedRequest): Promise<PinnedAnswer> {
  const { check, ...rest } = request;
  try {
    return await invoke<PinnedAnswer>("turnstile_request", {
      request: { ...rest, ...(check === "any" ? {} : check) },
    });
  } catch (err) {
    const text = err instanceof Error ? err.message : String(err);
    const kind = (["mismatch", "noTls"] as const).find((k) => text === k);
    throw new PinnedError(kind ?? "unreachable", text);
  }
}

export function tauriPlatform(deps: TauriDeps, secrets = new KeychainSecrets(deps.invoke), deviceName?: string): Platform {
  const parser = deps.parser ?? new DOMParser();
  return {
    fetch: deps.fetch,
    pinned: (request) => tauriPinned(deps.invoke, request),
    atQuit: (farewell) => deps.invoke("at_quit", { farewell }),
    files: tauriFiles(deps.fs),
    secrets,
    openDb: (path) => openTauriDb(deps.invoke, path),
    parseDocument: (text, type) => parser.parseFromString(text, type),
    memoryBytes: () => deps.memoryBytes,
    // The app has no environment settings: config comes from config.toml and settings.toml.
    env: () => undefined,
    deviceName,
    keyHint: APP_KEY_HINT,
  };
}
