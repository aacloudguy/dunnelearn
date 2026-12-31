/**
 * The reader's JSON routes, shared by the dev server (dev/server.ts, over HTTP) and the
 * desktop app (app/main.ts, inside the page). Paths, JSON and status codes match the
 * Python app (reader/server.py). Stored images (`/api/image-file/…`) are not JSON and are
 * served by each host itself through `Api.imageFile`.
 */

import { type Api, HttpError } from "./api.ts";

export type Body = Record<string, unknown>;

export interface Reply {
  status: number;
  /** The JSON answer, or `{detail}` when status is not 200. */
  data: unknown;
}

const TRUE = new Set(["1", "true", "yes", "on"]);

/**
 * Run one request against the API. `url` is the path with its query string
 * ("/api/page?url=…&lang=de"). Unknown routes give 404; unexpected failures give 500 and
 * are passed to `onError` for the log.
 */
export async function dispatch(
  api: Api,
  method: string,
  url: string,
  body: Body = {},
  onError: (route: string, exc: unknown) => void = (route, exc) => console.error(`${route} failed:`, exc),
): Promise<Reply> {
  const parsed = new URL(url, "http://127.0.0.1");
  const q = (name: string) => parsed.searchParams.get(name) ?? undefined;
  const route = `${method.toUpperCase()} ${parsed.pathname}`;
  const refresh = TRUE.has((q("refresh") ?? "").toLowerCase());
  const routes: Record<string, () => Promise<unknown>> = {
    "GET /api/state": () => api.state(),
    "GET /api/page": () => api.page(q("url"), q("lang"), refresh),
    "POST /api/paste": () => api.paste(body, q("lang")),
    "POST /api/image": () => api.image(body),
    "POST /api/annotate": () => api.annotate(body),
    "GET /api/progress": async () => api.progressNow(),
    "POST /api/seen": () => api.seen(body),
    "GET /api/wortschatz": () => api.wortschatz(q("lang")),
    "POST /api/settings": () => api.settings(body),
    "GET /api/ollama/models": () => api.ollamaModels(q("host")),
    "GET /api/turnstile": () => api.turnstile(TRUE.has((q("check") ?? "").toLowerCase())),
    "POST /api/turnstile": () => api.turnstileDo(body),
    "POST /api/cards": () => api.addCard(body),
    "GET /api/cards": () => api.cards(q("lang")),
    "POST /api/cards/update": () => api.updateCard(body),
    "POST /api/study/candidates": () => api.candidates(body),
    "GET /api/study/session": () => api.session(q("lang"), q("minutes")),
    "POST /api/study/check": () => api.check(body),
    "POST /api/study/answer": () => api.answer(body),
    "GET /api/study/progress": () => api.progress(q("lang")),
    "POST /api/study/questions": () => api.questions(body),
    "POST /api/study/recall": () => api.recallPage(body),
    "POST /api/study/keep": () => api.keep(body),
  };
  try {
    const run = routes[route];
    if (!run) throw new HttpError(404, "Not Found");
    return { status: 200, data: await run() };
  } catch (exc) {
    if (exc instanceof HttpError) {
      // The code lets the UI translate it (core/messages.ts); the Python app sends only detail.
      const data = exc.code ? { detail: exc.message, code: exc.code, params: exc.params } : { detail: exc.message };
      return { status: exc.status, data };
    }
    onError(route, exc);
    return { status: 500, data: { detail: "Internal Server Error" } };
  }
}
