import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";

import { nodePlatform } from "../node/platform.ts";
import { dirname, joinPath } from "../platform.ts";

test("joinPath and dirname", () => {
  expect(joinPath("/a/", "b", "/c.txt")).toBe("/a/b/c.txt");
  expect(dirname("/a/b/c.txt")).toBe("/a/b");
  expect(dirname("c.txt")).toBe(".");
  expect(dirname("/c.txt")).toBe("/");
});

test("Windows folders (the app's data folder there)", () => {
  const app = "C:\\Users\\Ana\\AppData\\Roaming\\com.dunnecorp.dunnelearn";
  expect(joinPath(app, "dunnelearn.sqlite3")).toBe(`${app}/dunnelearn.sqlite3`);
  expect(joinPath(`${app}\\`, "images", "a.png")).toBe(`${app}/images/a.png`);
  expect(joinPath("C:\\", "x")).toBe("C:/x");
  expect(dirname(`${app}/images/a.png`)).toBe(`${app}/images`);
  expect(dirname(app)).toBe("C:\\Users\\Ana\\AppData\\Roaming");
  expect(dirname("C:\\x.txt")).toBe("C:\\");
});

test("node db runs statements and returns rows", async () => {
  const p = nodePlatform();
  const db = await p.openDb(join(mkdtempSync(join(tmpdir(), "dl-")), "sub", "t.sqlite3"));
  await db.exec("CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT);");
  await db.run("INSERT INTO kv VALUES (?, ?)", ["a", "1"]);
  expect(await db.all("SELECT * FROM kv")).toEqual([{ key: "a", value: "1" }]);
  await db.close();
});

test("node files write into new folders and list sub-folders", async () => {
  const { files } = nodePlatform();
  const root = mkdtempSync(join(tmpdir(), "dl-"));
  await files.writeBytes(join(root, "x", "y.bin"), new Uint8Array([1, 2]));
  expect(await files.readBytes(join(root, "x", "y.bin"))).toEqual(new Uint8Array([1, 2]));
  expect(await files.listDirs(root)).toEqual(["x"]);
  expect(await files.exists(join(root, "nope"))).toBe(false);
});
