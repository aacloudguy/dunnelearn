// The desktop app's Platform, against fakes of Tauri's invoke, fs and fetch.
import { DOMParser } from "linkedom";
import { expect, test } from "vitest";

import { APP_KEY_HINT, KeychainSecrets, tauriPlatform, type TauriDeps, withoutOrigin } from "../platform.ts";

function fakes(keys: Record<string, string> = {}) {
  const calls: [string, Record<string, unknown> | undefined][] = [];
  const files = new Map<string, Uint8Array>();
  const dirs = new Set<string>();
  const invoke = (async (cmd: string, args?: Record<string, unknown>) => {
    calls.push([cmd, args]);
    const name = args?.name as string;
    switch (cmd) {
      case "secret_get":
        return keys[name] ?? null;
      case "secret_status":
        return name in keys;
      case "secret_set":
        keys[name] = args?.value as string;
        return null;
      case "secret_delete":
        delete keys[name];
        return null;
      case "db_open":
        return 7;
      case "db_all":
        return [{ a: 1 }];
      default:
        return null;
    }
  }) as TauriDeps["invoke"];
  const fs: TauriDeps["fs"] = {
    readTextFile: async (p) => new TextDecoder().decode(files.get(p)),
    readFile: async (p) => files.get(p)!,
    writeFile: async (p, d) => void files.set(p, d),
    exists: async (p) => files.has(p) || dirs.has(p),
    rename: async (a, b) => {
      files.set(b, files.get(a)!);
      files.delete(a);
    },
    readDir: async () => [{ name: "de", isDirectory: true }, { name: "x.txt", isDirectory: false }],
    mkdir: async (p) => void dirs.add(p),
  };
  const deps: TauriDeps = {
    invoke, fs, fetch: globalThis.fetch, memoryBytes: 16e9,
    parser: new DOMParser() as unknown as globalThis.DOMParser,
  };
  return { calls, files, dirs, deps, keys };
}

test("files go through plugin-fs; writing makes the folder", async () => {
  const { deps, dirs, files } = fakes();
  const p = tauriPlatform(deps);
  await p.files.writeBytes("/app/images/a.png", new Uint8Array([1]));
  expect(dirs.has("/app/images")).toBe(true);
  expect(files.get("/app/images/a.png")).toEqual(new Uint8Array([1]));
  expect(await p.files.listDirs("/res/languages")).toEqual(["de"]);
  expect(p.memoryBytes()).toBe(16e9);
  expect(p.env("ANTHROPIC_API_KEY")).toBeUndefined();
  expect(p.keyHint).toBe(APP_KEY_HINT);
  expect(p.parseDocument("<p>Hallo</p>", "text/html").querySelector("p")?.textContent).toBe("Hallo");
});

test("SQL goes to the app's commands with the handle", async () => {
  const { deps, calls } = fakes();
  const db = await tauriPlatform(deps).openDb("/app/dunnelearn.sqlite3");
  await db.run("INSERT INTO t VALUES (?)", ["x"]);
  expect(await db.all("SELECT 1")).toEqual([{ a: 1 }]);
  await db.close();
  expect(calls.slice(-4)).toEqual([
    ["db_open", { path: "/app/dunnelearn.sqlite3" }],
    ["db_run", { id: 7, sql: "INSERT INTO t VALUES (?)", params: ["x"] }],
    ["db_all", { id: 7, sql: "SELECT 1", params: [] }],
    ["db_close", { id: 7 }],
  ]);
});

test("keys are read once, forgotten on save or remove, and never asked for by other names", async () => {
  const { deps, calls } = fakes({ ANTHROPIC_API_KEY: "old-value" });
  const secrets = new KeychainSecrets(deps.invoke);
  expect(await secrets.get("ANTHROPIC_API_KEY")).toBe("old-value");
  expect(await secrets.get("ANTHROPIC_API_KEY")).toBe("old-value");
  expect(calls.filter(([c]) => c === "secret_get")).toHaveLength(1);
  expect(await secrets.get("GOOGLE_API_KEY")).toBeUndefined();
  expect(calls.some(([, a]) => a?.name === "GOOGLE_API_KEY")).toBe(false);

  await secrets.save("ANTHROPIC_API_KEY", "new-value");
  expect(await secrets.get("ANTHROPIC_API_KEY")).toBe("new-value");
  await secrets.remove("ANTHROPIC_API_KEY");
  expect(await secrets.stored("ANTHROPIC_API_KEY")).toBe(false);
  expect(await secrets.stored("GEMINI_API_KEY")).toBe(false);
});

test("engine status asks whether a key exists, never for the key (no Keychain prompt)", async () => {
  const { deps, calls } = fakes({ ANTHROPIC_API_KEY: "test-value" });
  const secrets = new KeychainSecrets(deps.invoke);
  expect(await secrets.has("ANTHROPIC_API_KEY")).toBe(true);
  expect(await secrets.has("GEMINI_API_KEY")).toBe(false);
  expect(await secrets.has("GOOGLE_API_KEY")).toBe(false);
  expect(calls.map(([c]) => c)).toEqual(["secret_status", "secret_status"]);
});

test("a keychain error reads as no key", async () => {
  const secrets = new KeychainSecrets((async () => {
    throw new Error("locked");
  }) as TauriDeps["invoke"]);
  expect(await secrets.get("GEMINI_API_KEY")).toBeUndefined();
});

test("a refused keychain read is asked again after a while, not kept for the session", async () => {
  let clock = 0;
  let reads = 0;
  let allow = false;
  const secrets = new KeychainSecrets((async (cmd: string) => {
    if (cmd !== "secret_get") return null;
    reads++;
    if (!allow) throw new Error("denied");
    return "test-value";
  }) as TauriDeps["invoke"], () => clock);
  expect(await secrets.get("ANTHROPIC_API_KEY")).toBeUndefined();
  clock = 29_000; // a page's other paragraphs don't each ask
  expect(await secrets.get("ANTHROPIC_API_KEY")).toBeUndefined();
  expect(reads).toBe(1);
  allow = true;
  clock = 31_000;
  expect(await secrets.get("ANTHROPIC_API_KEY")).toBe("test-value");
  clock = 9e9;
  expect(await secrets.get("ANTHROPIC_API_KEY")).toBe("test-value");
  expect(reads).toBe(2);
});

test("a read during a save doesn't keep the old key", async () => {
  let stored = "old-value";
  let finish: () => void = () => {};
  const secrets = new KeychainSecrets((async (cmd: string, args?: Record<string, unknown>) => {
    if (cmd === "secret_get") return stored;
    await new Promise<void>((r) => { finish = r; });
    stored = args?.value as string;
    return null;
  }) as TauriDeps["invoke"]);
  const saving = secrets.save("ANTHROPIC_API_KEY", "new-value");
  expect(await secrets.get("ANTHROPIC_API_KEY")).toBe("old-value");
  finish();
  await saving;
  expect(await secrets.get("ANTHROPIC_API_KEY")).toBe("new-value");
});

test("requests go out without an Origin header, keeping their own headers", async () => {
  const seen: Headers[] = [];
  const fetch = withoutOrigin((async (_input: RequestInfo | URL, init?: RequestInit) => {
    seen.push(new Headers(init?.headers));
    return new Response("ok");
  }) as typeof globalThis.fetch);
  await fetch("https://example.de", { headers: { "User-Agent": "DunneLearn/0.1" }, method: "GET" });
  await fetch("https://example.de");
  expect(seen[0]!.get("Origin")).toBe("");
  expect(seen[0]!.get("User-Agent")).toBe("DunneLearn/0.1");
  expect(seen[1]!.get("Origin")).toBe("");
});
