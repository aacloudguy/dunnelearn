/**
 * Everything the core needs from the computer it runs on. The core never imports Node or
 * Tauri itself: Node supplies `core/node/platform.ts` (dev server, tests); the Tauri app
 * will supply its own in Round 4 (plugin-http fetch, plugin-sql, Keychain through Rust).
 */

export type SqlValue = string | number | null;
export type Row = Record<string, SqlValue>;

/** A small async SQL interface: Node's `node:sqlite` now, `tauri-plugin-sql` later. */
export interface Db {
  /** Several statements at once (schema, migrations). */
  exec(sql: string): Promise<void>;
  run(sql: string, params?: readonly SqlValue[]): Promise<void>;
  all<T extends Row = Row>(sql: string, params?: readonly SqlValue[]): Promise<T[]>;
  close(): Promise<void>;
}

export interface Files {
  readText(path: string): Promise<string>;
  readBytes(path: string): Promise<Uint8Array>;
  /** Creates missing parent folders. */
  writeBytes(path: string, data: Uint8Array): Promise<void>;
  exists(path: string): Promise<boolean>;
  rename(from: string, to: string): Promise<void>;
  /** Names of the sub-folders of `dir`. */
  listDirs(dir: string): Promise<string[]>;
}

/** The secrets the core may ask for. Values are never logged or returned to the UI. */
export type SecretName = "ANTHROPIC_API_KEY" | "GEMINI_API_KEY" | "GOOGLE_API_KEY";

export interface Secrets {
  get(name: SecretName): Promise<string | undefined>;
  /**
   * Whether a key is stored, without reading it. The app's keychain can answer this
   * without asking the person; engines use it for their status. Defaults to `get`.
   */
  has?(name: SecretName): Promise<boolean>;
}

/** `secrets.has`, or `get` where a platform has no cheaper check. */
export async function hasSecret(secrets: Secrets, name: SecretName): Promise<boolean> {
  return secrets.has ? secrets.has(name) : (await secrets.get(name)) !== undefined;
}

/** What to tell people about saving an API key; each host has its own way. */
export interface KeyHint {
  /** Which way of saving keys this is, for the UI's translated hint (err.hint.*). */
  kind: "script" | "app";
  /** After "No Claude API key saved." */
  missing: string;
  /** After "Anthropic rejected the API key (…)." */
  rejected: string;
}

/** The Python app's and the dev server's way: the Keychain script, then a restart. */
export const SCRIPT_KEY_HINT: KeyHint = {
  kind: "script",
  missing: "Run set-api-key.command, then restart.",
  rejected: "Set it again with set-api-key.command, then restart DunneLearn.",
};

export interface Platform {
  /** Every outgoing HTTP call goes through this: pages, Ollama, and both SDKs. */
  fetch: typeof globalThis.fetch;
  files: Files;
  secrets: Secrets;
  openDb(path: string): Promise<Db>;
  /** Parse HTML or XML into a DOM Document (the webview's own DOMParser; linkedom in Node). */
  parseDocument(text: string, type: "text/html" | "text/xml"): Document;
  /** This computer's physical memory in bytes, or null if unknown. */
  memoryBytes(): number | null;
  env(name: string): string | undefined;
  /** How people save a key here; defaults to SCRIPT_KEY_HINT. */
  keyHint?: KeyHint;
}

/**
 * Join path parts with "/" (the core only builds paths below folders it was given). The
 * first part may be a Windows folder (`C:\Users\…`); Windows takes "/" in the rest.
 */
export function joinPath(...parts: string[]): string {
  return parts
    .filter((p) => p !== "")
    .map((p, i) => (i === 0 ? (/^[A-Za-z]:[\\/]*$/.test(p) ? p.slice(0, 2) : p.replace(/[\\/]+$/, "")) : p.replace(/^[\\/]+|[\\/]+$/g, "")))
    .join("/");
}

/** The folder of `path`, with "/" or (Windows) a backslash between parts. */
export function dirname(path: string): string {
  const i = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  if (i < 0) return ".";
  if (i === 0) return path[0]!;
  if (i === 2 && /^[A-Za-z]:/.test(path)) return path.slice(0, 3); // C:\x → C:\
  return path.slice(0, i);
}

export function isAbsolute(path: string): boolean {
  return path.startsWith("/") || /^[A-Za-z]:[\\/]/.test(path);
}
