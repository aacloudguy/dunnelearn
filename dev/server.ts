/**
 * Development server: DunneLearn's UI (static/) on the TypeScript core, with the same
 * HTTP API as the Python app. For developers only until the Tauri app (Round 4).
 *
 *   npm run dev            # keys from the Keychain, like run.sh (dev/run.sh)
 *
 * It listens on 127.0.0.1 only and refuses any other address: DunneLearn has no login.
 */

import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { delimiter, extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { Api, HttpError } from "../core/api.ts";
import { nodePlatform } from "../core/node/platform.ts";
import { dispatch } from "../core/routes.ts";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const STATIC = join(ROOT, "static");
const LOOPBACK = new Set(["127.0.0.1", "localhost", "::1"]);
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

function send(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) {
  const data = body instanceof Uint8Array ? body : Buffer.from(JSON.stringify(body));
  res.writeHead(status, {
    "content-type": body instanceof Uint8Array ? "application/octet-stream" : "application/json",
    "content-length": String(data.length),
    ...headers,
  });
  res.end(data);
}

async function readBody(req: IncomingMessage, limit: number): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > limit) throw new HttpError(413, "Request too large.");
    chunks.push(chunk as Buffer);
  }
  if (size === 0) return {};
  try {
    const body: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (typeof body !== "object" || body === null || Array.isArray(body)) throw new Error("not an object");
    return body as Record<string, unknown>;
  } catch {
    throw new HttpError(422, "The request body must be a JSON object.");
  }
}

/** As in the app (src-tauri/tauri.conf.json), and no other page may frame this one. */
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; " +
  "object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

async function serveStatic(res: ServerResponse, path: string): Promise<void> {
  const file = normalize(join(STATIC, path));
  if (!file.startsWith(STATIC + sep)) throw new HttpError(404, "Not Found");
  let data: Buffer;
  try {
    data = await readFile(file);
  } catch {
    throw new HttpError(404, "Not Found");
  }
  // no-cache: the browser revalidates, so an updated UI file is never served stale.
  send(res, 200, new Uint8Array(data), {
    "content-type": TYPES[extname(file)] ?? "application/octet-stream",
    "cache-control": "no-cache",
  });
}

/**
 * There's no login, so only DunneLearn's own page may use the API. Other websites open in
 * the same browser can send requests to 127.0.0.1 too, and a site can point its own name
 * there (DNS rebinding) to read the answers. Returns why a request is refused, or "".
 */
export function refusal(req: Pick<IncomingMessage, "method" | "headers">, path: string): string {
  const { host = "", origin, "sec-fetch-site": site, "content-type": type = "" } = req.headers;
  if (!LOOPBACK.has(host.replace(/:\d+$/, "").replace(/^\[(.*)\]$/, "$1").toLowerCase())) return "Unknown host.";
  if (!path.startsWith("/api/")) return "";
  if (origin !== undefined && origin !== `http://${host}`) return "Requests from other sites are refused.";
  if (site !== undefined && site !== "same-origin" && site !== "none") return "Requests from other sites are refused.";
  // A page elsewhere can't send JSON without the browser asking this server first.
  if (req.method === "POST" && !/^application\/json\s*(;|$)/i.test(type)) return "Send JSON (application/json).";
  return "";
}

/** "//" and the like are not addresses; an error outside the handler would end the server. */
function address(path = "/"): URL {
  try {
    return new URL(path, "http://127.0.0.1");
  } catch {
    throw new HttpError(400, "Bad Request");
  }
}

export function handler(api: Api) {
  const limit = Math.ceil(api.ctx.settings.imageMaxMb * 1024 * 1024 * 1.4) + 1024 * 1024;
  return async (req: IncomingMessage, res: ServerResponse) => {
    let route = `${req.method}`;
    try {
      const url = address(req.url);
      route += ` ${url.pathname}`;
      const refused = refusal(req, url.pathname);
      if (refused) throw new HttpError(403, refused);
      if (route === "GET /") {
        const html = await readFile(join(STATIC, "index.html"));
        return send(res, 200, new Uint8Array(html), { "content-type": TYPES[".html"]!, "cache-control": "no-store", "content-security-policy": CSP });
      }
      if (req.method === "GET" && url.pathname.startsWith("/static/")) {
        return await serveStatic(res, decodeURIComponent(url.pathname.slice("/static/".length)));
      }
      if (req.method === "GET" && url.pathname.startsWith("/api/image-file/")) {
        const { bytes, mediaType } = await api.imageFile(url.pathname.slice("/api/image-file/".length));
        return send(res, 200, bytes, { "content-type": mediaType });
      }
      const body = req.method === "POST" ? await readBody(req, limit) : {};
      const reply = await dispatch(api, req.method ?? "GET", req.url ?? "/", body);
      return send(res, reply.status, reply.data);
    } catch (exc) {
      if (exc instanceof HttpError) return send(res, exc.status, { detail: exc.message });
      console.error(`${route} failed:`, exc);
      return send(res, 500, { detail: "Internal Server Error" });
    }
  };
}

/**
 * DUNNELEARN_DEV_CLOCK_DAYS=<n>: study mode's clock runs n days ahead (dev server only),
 * so cards can be seen coming due again. The page's own "due in …" still uses the real time.
 */
export function devClock(env: NodeJS.ProcessEnv = process.env): (() => Date) | undefined {
  const days = Number(env.DUNNELEARN_DEV_CLOCK_DAYS ?? "");
  if (!env.DUNNELEARN_DEV_CLOCK_DAYS || !Number.isFinite(days) || days === 0) return undefined;
  return () => new Date(Date.now() + days * 86_400_000);
}

/**
 * DUNNELEARN_ENGINE_MODULES=<path>[:<path>…] (`;` between paths on Windows, like PATH):
 * engine plug-in modules, loaded before the core starts. Each calls registerEngine()
 * (core/engines/index.ts). A module that fails to load is reported and skipped, so
 * the reader still starts. Returns the modules that loaded.
 */
export async function loadEngineModules(
  env: NodeJS.ProcessEnv = process.env,
  load: (url: string) => Promise<unknown> = (url) => import(url),
  warn: (message: string) => void = console.warn,
): Promise<string[]> {
  const loaded: string[] = [];
  for (const path of (env.DUNNELEARN_ENGINE_MODULES ?? "").split(delimiter).map((p) => p.trim()).filter(Boolean)) {
    try {
      await load(pathToFileURL(resolve(path)).href);
      loaded.push(path);
    } catch (exc) {
      warn(`Could not load the engine module ${path}: ${(exc as Error).message}`);
    }
  }
  return loaded;
}

async function main() {
  const modules = await loadEngineModules();
  if (modules.length) console.log(`Engine modules: ${modules.join(", ")}`);
  const clock = devClock();
  if (clock) console.log(`Study mode's clock: ${process.env.DUNNELEARN_DEV_CLOCK_DAYS} days ahead.`);
  const api = await Api.create({ platform: nodePlatform(), root: ROOT, clock });
  const { host, port } = api.ctx.settings;
  if (!LOOPBACK.has(host)) {
    console.error(`Refusing to listen on ${host}: DunneLearn has no login, so it only listens on 127.0.0.1.`);
    process.exit(1);
  }
  const server = createServer(handler(api));
  server.listen(port, host === "localhost" ? "127.0.0.1" : host, () => {
    console.log(`DunneLearn (TypeScript core) running on http://${host}:${port}`);
  });
  const stop = () => server.close(() => void api.close().then(() => process.exit(0)));
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
