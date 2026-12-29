#!/usr/bin/env node
/**
 * Builds the desktop app's web files into dist-app/ (Tauri's frontendDist):
 *
 *   dist-app/index.html          static/index.html plus one <script> for the core
 *   dist-app/static/…            the UI, unchanged, at the same /static/ paths as the servers
 *   dist-app/static/core.js      app/main.ts with the TypeScript core, bundled
 *   dist-app/splash.*            the splash window (app/splash/)
 *
 *   npm run app:build
 */
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { build } from "vite";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "dist-app");
const CORE_TAG = '<script src="/static/core.js"></script>';

await rm(OUT, { recursive: true, force: true });
await mkdir(join(OUT, "static"), { recursive: true });

await build({
  configFile: false,
  root: ROOT,
  logLevel: "warn",
  build: {
    outDir: join(OUT, "static"),
    emptyOutDir: false,
    // WKWebView on macOS 13, WebView2, WebKitGTK.
    target: "safari16",
    sourcemap: false,
    lib: { entry: join(ROOT, "app", "main.ts"), formats: ["iife"], name: "DunneLearnApp", fileName: () => "core.js" },
  },
});

await cp(join(ROOT, "static"), join(OUT, "static"), { recursive: true });
await cp(join(ROOT, "app", "splash"), OUT, { recursive: true });

const html = await readFile(join(ROOT, "static", "index.html"), "utf8");
const first = '<script src="/static/i18n.js"></script>';
if (!html.includes(first)) throw new Error(`static/index.html no longer has ${first}`);
await writeFile(join(OUT, "index.html"), html.replace(first, `${CORE_TAG}\n  ${first}`));
console.log(`built ${OUT}`);
