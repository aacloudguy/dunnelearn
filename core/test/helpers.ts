/** Shared test setup, like tests/conftest.py. */

import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { loadSettings, type Settings } from "../config.ts";
import { Catalog } from "../languages.ts";
import type { Engine, EngineContext, EngineStatus } from "../engines/index.ts";
import { annotationSchema, type Annotation, type ImageText } from "../models.ts";
import { nodeFiles, nodePlatform, openNodeDb } from "../node/platform.ts";
import type { Platform, SecretName } from "../platform.ts";
import { Store } from "../store.ts";

export const ROOT = fileURLToPath(new URL("../../", import.meta.url)).replace(/[\\/]$/, "");
export const CONFIG = join(ROOT, "config.toml");

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const parity: any = JSON.parse(
  readFileSync(new URL("./fixtures/parity.json", import.meta.url), "utf8"),
);

export const SAMPLE = parity.sample as Record<string, unknown>;
export const LEGACY_SAMPLE = parity.legacy_sample as Record<string, unknown>;

let catalogPromise: Promise<Catalog> | undefined;
export function catalog(): Promise<Catalog> {
  catalogPromise ??= Catalog.load(nodeFiles, ROOT);
  return catalogPromise;
}

export function tmpDir(): string {
  return mkdtempSync(join(tmpdir(), "dunnelearn-test-"));
}

/** config.toml's settings with a fresh database path, like the `settings` fixture. */
export async function testSettings(overrides: Partial<Settings> = {}): Promise<Settings> {
  const base = await loadSettings(nodeFiles, CONFIG, await catalog(), { env: () => undefined });
  return { ...base, dbPath: join(tmpDir(), "test.sqlite3"), ...overrides };
}

/** Copy languages/<source> to <dir>/<code>, then change keys in its TOML. */
export function copyLanguage(
  dir: string,
  source: string,
  code: string,
  changes: Record<string, string> = {},
): string {
  const folder = join(dir, code);
  cpSync(join(ROOT, "languages", source), folder, { recursive: true });
  const toml = join(folder, "language.toml");
  const pending: Record<string, string> = { code, ...changes };
  const out: string[] = [];
  for (const line of readFileSync(toml, "utf8").replace(/\n$/, "").split("\n")) {
    const key = line.split("=", 1)[0]!.trim();
    if (key in pending) {
      out.push(`${key} = "${pending[key]}"`);
      delete pending[key];
    } else {
      out.push(line);
    }
  }
  out.splice(1, 0, ...Object.entries(pending).map(([k, v]) => `${k} = "${v}"`));
  writeFileSync(toml, out.join("\n") + "\n", "utf8");
  return folder;
}

// ---------------------------------------------------------------- engines


export async function sampleAnnotation(): Promise<Annotation> {
  return annotationSchema((await catalog()).noteKinds).parse(SAMPLE) as Annotation;
}

/** A context like the `settings` + `store` fixtures; no keys unless given. */
export async function testContext(
  opts: { settings?: Partial<Settings>; secrets?: Partial<Record<SecretName, string>>; platform?: Partial<Platform> } = {},
): Promise<EngineContext> {
  const settings = await testSettings(opts.settings);
  const c = await catalog();
  const store = await Store.open(await openNodeDb(settings.dbPath), c.noteKinds);
  const secrets = opts.secrets ?? {};
  const platform = nodePlatform({
    secrets: { get: async (name) => secrets[name] },
    fetch: (async () => {
      throw new Error("no network in tests");
    }) as typeof fetch,
    ...opts.platform,
  });
  return { settings, store, catalog: c, platform };
}

export class StubEngine implements Engine {
  readonly label: string;
  readonly paid = true;
  readonly local = false;
  calls = 0;
  last: [string, string] = ["", ""];
  /** The reader's own language of the last annotate call. */
  lastOwn = "";
  readonly name: string;
  readonly model: string;
  result: Annotation | Error;
  found: ImageText | Error;

  constructor(name: string, result: Annotation | Error, model = "stub", found?: ImageText | Error) {
    this.name = name;
    this.label = `${name} engine`;
    this.model = model;
    this.result = result;
    this.found = found ?? { title: "", pieces: [] };
  }

  async annotate(_text: string, lang: string, level: string, _progress?: unknown, own = "en"): Promise<Annotation> {
    this.calls++;
    this.last = [lang, level];
    this.lastOwn = own;
    if (this.result instanceof Error) throw this.result;
    return this.result;
  }

  async extract(): Promise<ImageText> {
    this.calls++;
    if (this.found instanceof Error) throw this.found;
    return this.found;
  }

  async status(): Promise<EngineStatus> {
    return { ready: true, reason: "" };
  }
}

export const enginesOf = (...engines: Engine[]) => new Map(engines.map((e) => [e.name, e]));
