/** The Node platform: used by the dev server and the tests. */

import { mkdir, readdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { totalmem } from "node:os";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { DOMParser } from "linkedom";

import { pinnedRequest } from "./pinned.ts";
import type { Db, Files, Platform, Row, Secrets, SqlValue } from "../platform.ts";

export const nodeFiles: Files = {
  readText: (path) => readFile(path, "utf8"),
  readBytes: async (path) => new Uint8Array(await readFile(path)),
  async writeBytes(path, data) {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, data);
  },
  async exists(path) {
    try {
      await stat(path);
      return true;
    } catch {
      return false;
    }
  },
  rename: (from, to) => rename(from, to),
  async listDirs(dir) {
    const entries = await readdir(dir, { withFileTypes: true });
    return entries.filter((e) => e.isDirectory()).map((e) => e.name);
  },
};

/** Keys come from the environment, as `run.sh` exports them from the Keychain. */
export const envSecrets: Secrets = {
  get: async (name) => process.env[name] || undefined,
};

export async function openNodeDb(path: string): Promise<Db> {
  if (path !== ":memory:") await mkdir(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  const params = (p: readonly SqlValue[] | undefined) => (p ?? []) as SqlValue[];
  return {
    exec: async (sql) => void db.exec(sql),
    run: async (sql, p) => void db.prepare(sql).run(...params(p)),
    all: async <T extends Row = Row>(sql: string, p?: readonly SqlValue[]) =>
      db.prepare(sql).all(...params(p)) as T[],
    close: async () => db.close(),
  };
}

export function nodePlatform(overrides: Partial<Platform> = {}): Platform {
  return {
    fetch: globalThis.fetch.bind(globalThis),
    pinned: pinnedRequest,
    files: nodeFiles,
    secrets: envSecrets,
    openDb: openNodeDb,
    parseDocument: (text, type) =>
      new DOMParser().parseFromString(text, type) as unknown as Document,
    memoryBytes: () => totalmem(),
    env: (name) => process.env[name],
    ...overrides,
  };
}
