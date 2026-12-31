/**
 * The desktop app's entry point (built to dist-app/static/core.js, loaded before
 * reader.js). It starts the TypeScript core inside the page and gives the UI
 * `window.DunneLearnCore`, which takes the place of the HTTP API.
 *
 * Bundled files (config.toml, languages/, prompts/) are read from the app's
 * resources. Everything personal lives in the OS app-data folder: the database, stored
 * pictures, and an optional settings.toml that is merged over config.toml.
 */

import { invoke } from "@tauri-apps/api/core";
import { getVersion } from "@tauri-apps/api/app";
import { appDataDir, resourceDir } from "@tauri-apps/api/path";
import * as fs from "@tauri-apps/plugin-fs";
import { fetch as tauriFetch } from "@tauri-apps/plugin-http";

import { Api } from "../core/api.ts";
import { joinPath } from "../core/platform.ts";
import { dispatch, type Body } from "../core/routes.ts";
import { KeychainSecrets, type KeyName, tauriPlatform, withoutOrigin } from "./platform.ts";

const DB_NAME = "dunnelearn.sqlite3";

// The shared UI learns it runs in the app, and on which system (reader.css makes room for
// the macOS traffic lights on the band, which is the overlay title bar there; reader.js
// words read-aloud and paste hints for it). iPadOS calls itself "Macintosh", so a touch
// screen tells an iPad from a Mac.
const IOS = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Mac/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
document.documentElement.classList.add("is-tauri");
if (IOS) document.documentElement.classList.add("platform-ios");
const SYSTEM = navigator.platform || navigator.userAgent;
if (!IOS && /Mac/i.test(SYSTEM)) document.documentElement.classList.add("platform-macos");
else if (/Win/i.test(SYSTEM)) document.documentElement.classList.add("platform-windows");
else if (!IOS && /Linux|X11/i.test(SYSTEM)) document.documentElement.classList.add("platform-linux");

// What the owner of a shared computer sees beside DunneLearn's claim (core/engines/turnstile.ts).
const DEVICE = IOS ? (/iPhone|iPod/i.test(navigator.userAgent) ? "iPhone" : "iPad") : /Mac/i.test(SYSTEM) ? "Mac" : /Win/i.test(SYSTEM) ? "Windows PC" : "Linux PC";

// Copy the console to the terminal of `npm run app:dev` (release builds ignore it).
for (const level of ["info", "warn", "error"] as const) {
  const original = console[level].bind(console);
  console[level] = (...args: unknown[]) => {
    original(...args);
    const message = args.map((a) => (a instanceof Error ? `${a.message}\n${a.stack}` : String(a))).join(" ");
    void invoke("dev_log", { level, message }).catch(() => undefined);
  };
}
window.addEventListener("error", (e) => console.error("uncaught:", e.error ?? e.message));
window.addEventListener("unhandledrejection", (e) => console.error("unhandled rejection:", e.reason));

type Stage = "prepare" | "import" | "languages" | "settings" | "library" | "engines";
type StageState = "active" | "done" | "error";

const stage = (name: Stage, state: StageState, detail = "") =>
  invoke("startup_stage", { stage: name, state, detail }).catch(() => undefined);

let current: Stage | null = null;
function begin(name: Stage) {
  if (current) void stage(current, "done");
  current = name;
  void stage(name, "active");
}

/** Name the step in an error, so a startup failure says what it was doing. */
function step<T>(what: string, p: Promise<T>): Promise<T> {
  return p.catch((err: unknown) => {
    throw new Error(`${what}: ${err instanceof Error ? err.message : String(err)}`);
  });
}

async function hasLibrary(dataDir: string): Promise<boolean> {
  for (const name of [DB_NAME, "lesebrille.sqlite3"]) {
    if (await fs.exists(joinPath(dataDir, name))) return true;
  }
  return false;
}

async function start(): Promise<{ api: Api; secrets: KeychainSecrets }> {
  begin("prepare");
  const [resources, dataDir, memory] = await Promise.all([
    step("resource folder", resourceDir()),
    step("data folder", appDataDir()),
    invoke<number | null>("memory_bytes").catch(() => null),
  ]);
  await step(`creating ${dataDir}`, fs.mkdir(dataDir, { recursive: true }));

  // First start: offer to copy the Python version's data/ before a new library exists.
  // Not on iPad or iPhone: each device starts its own library.
  if (!IOS && !(await hasLibrary(dataDir))) {
    void stage("prepare", "done");
    current = null; // import_data reports its own stage
    await invoke("import_data", { ask: true }).catch((err: unknown) => console.warn("import:", err));
  }

  const deps = { invoke, fetch: withoutOrigin(tauriFetch as typeof globalThis.fetch), fs, memoryBytes: memory };
  const secrets = new KeychainSecrets(invoke);
  const platform = tauriPlatform(deps, secrets, DEVICE);
  const overlay = joinPath(dataDir, "settings.toml");
  const api = await Api.create({
    platform,
    root: resources,
    overlay: (await fs.exists(overlay)) ? overlay : undefined,
    dbPath: joinPath(dataDir, DB_NAME),
    progress: (s) => begin(s),
    log: (m) => console.info(m),
  });
  begin("engines");
  for (const [name, engine] of api.router.engines) {
    const t = performance.now();
    const status = await engine.status();
    console.info(`engine ${name}: ${status.ready ? "ready" : "not ready"} (${Math.round(performance.now() - t)} ms)`);
  }
  void stage("engines", "done");
  current = null;
  return { api, secrets };
}

const ready = start();
ready.catch((err: unknown) => {
  if (current) void stage(current, "error", String(err));
  void invoke("startup_failed", { message: err instanceof Error ? err.message : String(err) });
});

// In the background or closing: a turn on a shared computer that nobody uses now goes back.
document.addEventListener("visibilitychange", () => {
  if (document.hidden) void ready.then(({ api }) => api.rest()).catch(() => undefined);
});
window.addEventListener("pagehide", () => void ready.then(({ api }) => api.rest()).catch(() => undefined));

let shown = false;
const images = new Map<string, Promise<string>>();

async function libraryIsEmpty(api: Api): Promise<boolean> {
  const [row] = await api.ctx.store.db.all<{ n: number }>(
    "SELECT (SELECT COUNT(*) FROM pages) + (SELECT COUNT(*) FROM seen) + (SELECT COUNT(*) FROM api_spend) AS n",
  );
  return (row?.n ?? 0) === 0;
}

declare global {
  interface Window {
    DunneLearnCore: unknown;
  }
}

window.DunneLearnCore = {
  /** Same answers as the HTTP API: `{status, data}` with `{detail}` on errors. */
  async request(method: string, path: string, body?: Body) {
    const { api } = await ready;
    const reply = await dispatch(api, method, path, body ?? {});
    if (!shown && path.startsWith("/api/state")) {
      // reader.js renders right after its first state; then the window may appear.
      shown = true;
      setTimeout(() => void invoke("startup_done"), 30);
    }
    return reply;
  },

  /** A stored picture as a blob: URL (there is no /api/image-file/ server here). */
  imageUrl(id: string): Promise<string> {
    let url = images.get(id);
    if (!url) {
      url = ready.then(async ({ api }) => {
        const { bytes, mediaType } = await api.imageFile(id);
        return URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: mediaType }));
      });
      images.set(id, url);
    }
    return url;
  },

  keys: {
    async status(name: KeyName) {
      return (await ready).secrets.stored(name);
    },
    async save(name: KeyName, value: string) {
      const { api, secrets } = await ready;
      await secrets.save(name, value);
      api.router.reloadKeys();
    },
    async remove(name: KeyName) {
      const { api, secrets } = await ready;
      await secrets.remove(name);
      api.router.reloadKeys();
    },
  },

  /** The app's version, for ⚙ (from tauri.conf.json). */
  version(): Promise<string> {
    return getVersion();
  },

  async canImport() {
    return !IOS && libraryIsEmpty((await ready).api);
  },

  /** Close the library, copy one in, start again. */
  async importData() {
    const { api } = await ready;
    if (!(await libraryIsEmpty(api))) throw new Error("DunneLearn already has reading history here.");
    await api.close();
    try {
      await invoke("import_data", { ask: false });
    } finally {
      location.reload();
    }
  },
};
