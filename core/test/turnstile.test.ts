/** Taking turns, against a small stand-in for DunneTurnstile and Ollama; never a real one. */

import { createServer as plainServer } from "node:http";
import { createServer as tlsServer } from "node:https";
import type { AddressInfo } from "node:net";

import { expect, test, vi } from "vitest";

import { Api } from "../api.ts";
import { needs, serviceAddress, Turnstile, type TurnstileChoice } from "../engines/turnstile.ts";
import { isNearby } from "../net.ts";
import type { ProgressReport } from "../progress.ts";
import { codeEnd, codeFits, pinnedRequest } from "../node/pinned.ts";
import { nodePlatform } from "../node/platform.ts";
import { type Farewell, PinnedError, type PinnedRequest } from "../platform.ts";
import { selfSigned } from "./certificate.ts";
import { ROOT, SAMPLE, testContext } from "./helpers.ts";

const HOST = "http://192.168.1.20";
const SERVICE = "https://192.168.1.20:7790";
const PRINT = "ab".repeat(32);
const OTHER = "cd".repeat(32);
const TOKEN = "a-token-for-the-network";
const FAST = { probe: 200, absent: 300, request: 200, poll: 20, retry: 5, lost: 60, idleCheck: 15, idle: 60, askAgain: 25, tick: 3, turn: 60_000 };
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

/** The code a service with this certificate would make. */
const codeFor = (print: string, first = "123456") => first + codeEnd(first, Buffer.from(print, "hex"));
const CODE = codeFor(PRINT);
const pass = (over = {}) => JSON.stringify({ address: SERVICE, token: TOKEN, fingerprint: PRINT, ...over });

/** The service's side: one claim at a time. */
function service() {
  const s = {
    up: true, print: PRINT, tls: true, slow: false, sent: [] as PinnedRequest[], token: "", code: "", refuse: "", busy: false, others: false, stop: false,
    claims: new Map<string, "active" | "waiting">(), n: 0,
    log: [] as string[], tokens: [] as [string, string | null][], forms: [] as URLSearchParams[], hosts: new Set<string>(),
    status: { cores: 8, ram_budget_gb: 32, gpus: [{ memory_gb: 24 }] } as Record<string, unknown>,
  };
  const fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    s.hosts.add(url.host);
    const token = new Headers(init?.headers).get("X-DunneTurnstile-Token");
    s.tokens.push([url.origin, token]);
    await pause(1);
    init?.signal?.throwIfAborted();
    if (url.port !== "7790" || (s.tls && url.protocol === "http:" && !url.hostname.startsWith("127."))) {
      s.log.push(url.port === "7790" ? `plain ${url.pathname}` : url.pathname);
      return url.pathname === "/api/tags" ? json(200, { models: [{ name: "qwen3:latest", size: 5e9 }] }) : json(200, {});
    }
    if (!s.up) throw new TypeError("connection refused");
    const form = new URLSearchParams(String(init?.body ?? ""));
    const path = url.pathname;
    if (path !== "/wait" && path !== "/beat") s.log.push(path);
    if (s.slow) return json(429, { error: "too many wrong tries" });
    if (path === "/pair") {
      if (!s.code) return json(410, { error: "no code" });
      if (form.get("code") !== s.code) return json(403, { error: "that is not the code" });
      s.code = "";
      return json(200, { token: s.token, server: "box" });
    }
    if (s.token && token !== s.token) return json(401, { error: "set DUNNETURNSTILE_TOKEN" });
    const id = form.get("id") ?? url.searchParams.get("id") ?? "";
    const free = () => !s.busy && ![...s.claims.values()].includes("active");
    const answer = (i: string) => json(200, { id: i, state: s.claims.get(i), position: 1, notices: 0, message: "WAITING: do not start yet. The GPU is taken." });
    switch (path) {
      case "/status":
        return json(200, { ...s.status, claims: [...[...s.claims].map(([i, state]) => ({ id: i, state })), ...(s.others ? [{ id: "x", state: "waiting" }] : [])] });
      case "/claim": {
        s.forms.push(form);
        if (s.refuse) return json(400, { error: s.refuse });
        const i = `c${++s.n}`;
        s.claims.set(i, free() ? "active" : "waiting");
        return answer(i);
      }
      case "/wait":
        if (!s.claims.has(id)) return json(404, { error: "gone" });
        if (s.claims.get(id) === "waiting" && free()) s.claims.set(id, "active");
        else await pause(5);
        return answer(id);
      case "/beat":
        if (!s.claims.has(id)) return json(404, { error: "gone" });
        if (!s.stop) await pause(5);
        return json(200, { id, stop: s.stop, notice: s.stop ? "the owner stopped this job: a game" : "" });
      case "/extend":
        return json(200, {});
      case "/release":
        s.claims.delete(id);
        return json(200, {});
    }
    return json(404, {});
  }) as typeof globalThis.fetch;
  /** The platform's checked connection: the same service, behind its certificate. */
  const pinned = async (q: PinnedRequest) => {
    if (!s.up) throw new PinnedError("unreachable");
    if (!s.tls) throw new PinnedError("noTls");
    const fits = q.check === "any" || ("code" in q.check ? codeFits(q.check.code, Buffer.from(s.print, "hex")) : q.check.fingerprint === s.print);
    if (!fits) throw new PinnedError("mismatch");
    s.sent.push(q);
    const form = new URLSearchParams(q.fields).toString();
    const res = await fetch(`${q.base}${q.path}${q.method === "GET" && form ? `?${form}` : ""}`, {
      method: q.method, headers: q.token ? { "X-DunneTurnstile-Token": q.token } : {}, ...(q.method === "POST" ? { body: form } : {}),
      signal: AbortSignal.timeout(q.timeoutMs),
    });
    return { status: res.status, body: await res.text(), fingerprint: s.print };
  };
  return { s, fetch, pinned };
}

function setup(choice: Partial<TurnstileChoice> = {}, over: { ollama?: string; env?: Record<string, string>; times?: Partial<typeof FAST> } = {}) {
  const { s, fetch, pinned } = service();
  const c: TurnstileChoice = { on: true, address: "", tokenFor: SERVICE, ...choice };
  // Paired before, unless a test says otherwise.
  const kept: Record<string, string> = { DUNNETURNSTILE_TOKEN: pass() };
  const platform = nodePlatform({
    fetch, pinned, env: (n) => over.env?.[n], deviceName: "iPad",
    secrets: { get: async (n) => kept[n], save: async (n, v) => void (kept[n] = v) },
  });
  const turns = new Turnstile({
    platform, choice: () => c, ollama: () => over.ollama ?? `${HOST}:11434`,
    modelBytes: async () => 5e9, unload: async () => void s.log.push("unload"),
  }, { ...FAST, ...over.times });
  return { s, turns, c, kept };
}
const until = (ok: () => boolean) => vi.waitFor(() => { if (!ok()) throw new Error("not yet"); }, { timeout: 2000, interval: 3 });

test("only addresses at home are asked", () => {
  for (const h of ["localhost", "127.0.0.1", ["10", 1, 2, 3].join("."), "192.168.1.20", "172.16.0.1", "100.64.0.1", "tower.local", "tower", "[::1]", "[fd00::1]"]) expect(isNearby(h), h).toBe(true);
  for (const h of ["8.8.8.8", "172.32.0.1", "100.128.0.1", "example.com", "192.168.1.20.example.com", "[2001:db8::1]", ""]) expect(isNearby(h), h).toBe(false);
  expect(serviceAddress("https://192.168.1.20:11434")).toBe(SERVICE);
  expect(serviceAddress(`${HOST}:11434`, `${HOST}:9000`)).toBe("https://192.168.1.20:9000");
  // http for this computer, https for every other.
  expect(serviceAddress("http://localhost:11434")).toBe("http://127.0.0.1:7790");
  expect(serviceAddress("https://127.0.0.1:11434")).toBe("http://127.0.0.1:7790");
  expect(serviceAddress("http://134744072:11434")).toBeNull(); // 8.8.8.8 in disguise
  expect(serviceAddress(`${HOST}:11434`, "http://example.com:7790")).toBeNull();
});

test("what a claim asks for", () => {
  expect(needs({ cores: 8, ram_budget_gb: 32, gpus: [{ memory_gb: 24 }] }, 5e9)).toEqual({ gpu: 1, cpu: 1, ram: 1 });
  expect(needs({ cores: 8, ram_budget_gb: 32, gpus: [{ memory_gb: 0 }] }, 5e9)).toEqual({ gpu: 1, cpu: 1, ram: 7 });
  expect(needs({ cores: 8, ram_budget_gb: 4, gpus: [{ memory_gb: 0 }] }, 5e9)).toEqual({ all: 1 });
  expect(needs({ cores: 8, ram_budget_gb: 16, gpus: [] }, 5e9)).toEqual({ cpu: 4, ram: 7 });
});

test("switched off, or away from home, the service is never asked", async () => {
  const off = setup({ on: false });
  expect(await off.turns.run(async () => "ok")).toBe("ok");
  const away = setup({}, { ollama: "https://ollama.example.com" });
  expect(await away.turns.run(async () => "ok")).toBe("ok");
  expect([...off.s.hosts, ...away.s.hosts]).toEqual([]);
});

test("no service: Ollama as usual, and it isn't asked again at once", async () => {
  const { s, turns } = setup();
  s.up = false;
  expect(await turns.run(async () => 1)).toBe(1);
  const asked = s.tokens.length;
  expect(await turns.run(async () => 2)).toBe(2);
  expect(s.tokens.length).toBe(asked);
  await pause(FAST.absent);
  s.up = true;
  await turns.run(async () => 3);
  expect(s.n).toBe(1);
});

test("several paragraphs share one claim; the model leaves before the claim ends", async () => {
  const { s, turns } = setup();
  await Promise.all([1, 2, 3].map((n) => turns.run(async () => { expect([...s.claims.values()]).toEqual(["active"]); await pause(5); return n; })));
  expect(s.n).toBe(1);
  const [form] = s.forms;
  expect(form!.get("work")).toBe("DunneLearn: translating a page");
  expect(form!.get("host")).toBeNull(); // the name was given once, with the code
  expect(form!.get("gpu")).toBe("1");
  await until(() => s.claims.size === 0); // idle long enough
  expect(s.log.slice(-2)).toEqual(["unload", "/release"]);
});

test("an idle claim goes back as soon as somebody waits, or when the app rests", async () => {
  const a = setup({}, { times: { idle: 60_000 } });
  await a.turns.run(async () => 1);
  await pause(40);
  expect(a.s.claims.size).toBe(1);
  a.s.others = true;
  await until(() => a.s.claims.size === 0);

  const b = setup({}, { times: { idle: 60_000, idleCheck: 60_000 } });
  await b.turns.run(async () => 1);
  await b.turns.rest();
  expect(b.s.claims.size).toBe(0);
});

test("a turn that is over is extended if nobody waits, else given back", async () => {
  const { s, turns } = setup({}, { times: { turn: 20, idle: 60_000, idleCheck: 60_000 } });
  await turns.run(async () => 1);
  await pause(25);
  await turns.run(async () => 2);
  expect(s.log).toContain("/extend");
  expect(s.n).toBe(1);
  await pause(25);
  s.others = true;
  await turns.run(async () => 3);
  expect(s.n).toBe(2);
});

test("in line: says so, starts when its turn comes, and counts the wait apart", async () => {
  const { s, turns } = setup();
  s.busy = true;
  const heard: ProgressReport[] = [];
  let ran = false;
  const done = turns.run(async () => { ran = true; }, (r) => heard.push(r));
  await until(() => heard.some((r) => r.phase === "turn"));
  expect(ran).toBe(false);
  expect(heard.find((r) => r.phase === "turn")).toEqual({ phase: "turn", position: 1 });
  expect((await turns.state()).hold).toEqual({ state: "waiting", position: 1, reason: "The GPU is taken." });
  await pause(30);
  s.busy = false;
  await done;
  expect(heard.at(-1)!.phase).toBe("working");
  expect(heard.at(-1)!.waited).toBeGreaterThan(20);
  expect((await turns.state()).hold).toBeNull();
});

test("the owner's stop ends the call and pauses; it goes on only when the reader says so", async () => {
  const { s, turns } = setup();
  let calls = 0;
  const done = turns.run(async (signal) => {
    if (++calls > 1) return "again";
    s.stop = true;
    await new Promise((_, no) => signal!.addEventListener("abort", () => no(new Error("aborted"))));
    return "never";
  });
  await until(() => calls === 1 && s.claims.size === 0);
  s.stop = false;
  await pause(60);
  expect((await turns.state()).hold).toEqual({ state: "paused", position: null, reason: "the owner stopped this job: a game" });
  expect(s.n).toBe(1); // no new claim by itself
  turns.resume();
  expect(await done).toBe("again");
  expect(s.n).toBe(2);
});

test("a service that asks for a code: nothing runs until it is let in", async () => {
  const { s, turns, c, kept } = setup({ tokenFor: "" });
  s.token = TOKEN;
  let ran = false;
  const done = turns.run(async () => { ran = true; });
  await pause(80);
  expect(ran).toBe(false);
  expect(s.n).toBe(0);
  expect(new Set(s.sent.map((q) => `${q.path} ${String(q.check)} ${q.token}`))).toEqual(new Set(["/status any undefined"]));
  expect((await turns.state()).hold?.state).toBe("token");
  s.code = CODE;
  await expect(turns.pair("123456")).rejects.toMatchObject({ code: "turnCodeShape" });
  c.tokenFor = await turns.pair(CODE.replace(/(....)/g, "$1 "));
  expect(c.tokenFor).toBe(SERVICE);
  expect(JSON.parse(kept.DUNNETURNSTILE_TOKEN!)).toEqual({ address: SERVICE, token: TOKEN, fingerprint: PRINT });
  expect(s.sent.find((q) => q.path === "/pair")!.fields).toEqual({ code: CODE, name: "DunneLearn (iPad)" });
  await done;
  expect(ran).toBe(true);
  // The token went to the service alone, and only with its certificate checked.
  expect(s.tokens.filter(([, t]) => t === TOKEN).every(([o]) => o === SERVICE)).toBe(true);
  expect(s.sent.filter((q) => q.token).every((q) => typeof q.check === "object" && "fingerprint" in q.check && q.check.fingerprint === PRINT)).toBe(true);
});

test("an answer without a token isn't trusted: another computer always needs a code", async () => {
  const { s, turns, kept } = setup({ tokenFor: "" });
  delete kept.DUNNETURNSTILE_TOKEN;
  s.token = ""; // answers anybody
  expect(await turns.state(true)).toMatchObject({ found: "token" });
  expect(s.sent.map((q) => q.path)).toEqual(["/status"]);
});

test("each refused code has its own words", async () => {
  const { s, turns } = setup({ tokenFor: "" });
  s.token = TOKEN;
  await expect(turns.pair(CODE)).rejects.toMatchObject({ code: "turnNoCode" });
  s.code = codeFor(PRINT, "654321");
  await expect(turns.pair(CODE)).rejects.toMatchObject({ code: "turnWrongCode" });
  s.slow = true;
  await expect(turns.pair(CODE)).rejects.toMatchObject({ code: "turnTooManyTries" });
  s.up = false;
  await expect(turns.pair(CODE)).rejects.toMatchObject({ code: "turnNotFound" });
});

test("a code that wasn't made for the certificate shown is never sent", async () => {
  const { s, turns, kept } = setup({ tokenFor: "" });
  s.token = TOKEN;
  s.code = CODE;
  s.print = OTHER; // someone in between
  const before = kept.DUNNETURNSTILE_TOKEN;
  await expect(turns.pair(CODE)).rejects.toMatchObject({ code: "turnCodeMisfit" });
  expect(s.sent).toEqual([]);
  expect(s.tokens).toEqual([]);
  expect(kept.DUNNETURNSTILE_TOKEN).toBe(before);
});

test("another certificate than the one kept: no request reaches it, and nothing runs", async () => {
  const { s, turns, c } = setup();
  s.token = TOKEN;
  s.print = OTHER;
  let ran = false;
  const done = turns.run(async () => { ran = true; });
  await pause(80);
  expect(ran).toBe(false);
  expect(s.sent).toEqual([]);
  expect(s.tokens).toEqual([]);
  expect((await turns.state()).hold?.state).toBe("changed");
  s.code = codeFor(OTHER);
  c.tokenFor = await turns.pair(s.code);
  await done;
  expect(ran).toBe(true);
});

test("the certificate changes during a turn: the next call waits", async () => {
  const { s, turns, c } = setup({}, { times: { idle: 60_000, idleCheck: 60_000 } });
  await turns.run(async () => 1);
  s.print = OTHER;
  await pause(40);
  let ran = false;
  const done = turns.run(async () => { ran = true; });
  await pause(60);
  expect(ran).toBe(false);
  c.on = false;
  await done;
});

test("a DunneTurnstile from before 0.2: everything waits, and it is told apart", async () => {
  const { s, turns, c } = setup();
  s.token = "x".repeat(20);
  s.tls = false;
  let ran = false;
  const done = turns.run(async () => { ran = true; });
  await pause(60);
  expect(ran).toBe(false);
  expect((await turns.state()).hold?.state).toBe("old");
  await expect(turns.pair(CODE)).rejects.toMatchObject({ code: "turnOld" });
  // Over plain http it was only asked whether it is there.
  expect(new Set(s.log)).toEqual(new Set(["/status"]));
  expect(s.tokens.every(([, t]) => t === null)).toBe(true);
  c.on = false;
  await done;
});

test("another computer is never asked over plain http, except whether it is an old one", async () => {
  const { s, turns } = setup();
  await turns.run(async () => 1);
  s.up = false;
  await pause(FAST.lost + 40);
  await turns.run(async () => 2);
  expect(s.log.filter((l) => l.startsWith("plain"))).toEqual([]);
});

test("the token goes only to the address it was made for", async () => {
  for (const kept of [pass({ address: "https://192.168.1.99:7790" }), TOKEN, pass({ fingerprint: "" })]) {
    const t = setup();
    t.s.token = TOKEN;
    t.kept.DUNNETURNSTILE_TOKEN = kept;
    const done = t.turns.run(async () => 1);
    await pause(20);
    expect((await t.turns.state()).hold?.state).toBe("token");
    expect(t.s.tokens.every(([, x]) => x === null)).toBe(true);
    t.c.on = false;
    await done;
  }
});

test("too many wrong tries from here: it waits longer before it asks again", async () => {
  const { s, turns, c } = setup();
  s.slow = true;
  const done = turns.run(async () => "ok");
  await pause(FAST.askAgain * 2 - 10);
  expect(s.sent.length).toBe(1);
  expect((await turns.state()).hold?.state).toBe("token");
  c.on = false;
  expect(await done).toBe("ok");
});

test("on this computer: plain http, no code and no token", async () => {
  const { s, turns } = setup({}, { ollama: "http://localhost:11434" });
  await turns.run(async () => 1);
  expect(s.n).toBe(1);
  expect(s.sent).toEqual([]);
  expect(s.tokens.every(([o, t]) => t === null && /^http:\/\/(127\.0\.0\.1|localhost):/.test(o))).toBe(true);
  await expect(turns.pair(CODE)).rejects.toMatchObject({ code: "turnNoCodeHere" });
});

test("the guide's example code", () => {
  const print = Buffer.from("00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff", "hex");
  expect(codeFits("123456869200", print)).toBe(true);
  for (const wrong of ["123456869201", "123457869200", "123456", ""]) expect(codeFits(wrong, print)).toBe(false);
});

test("the dev server's connection sends nothing before the certificate is checked", async () => {
  const heard: string[] = [];
  const server = tlsServer({ ...selfSigned(), minVersion: "TLSv1.3" }, (req, res) => {
    heard.push(`${req.method} ${req.url} ${String(req.headers["x-dunneturnstile-token"])}`);
    res.end("{}");
  });
  const old = plainServer((_req, res) => res.end("{}"));
  await Promise.all([server, old].map((x) => new Promise<void>((r) => x.listen(0, "127.0.0.1", r))));
  const at = (x: { address(): unknown }) => `https://127.0.0.1:${(x.address() as AddressInfo).port}`;
  const ask = { base: at(server), method: "GET" as const, path: "/status", fields: { a: "1" }, timeoutMs: 3000 };
  try {
    const { fingerprint } = await pinnedRequest({ ...ask, check: "any" });
    expect(await pinnedRequest({ ...ask, token: TOKEN, check: { fingerprint } })).toEqual({ status: 200, body: "{}", fingerprint });
    expect(heard).toEqual(["GET /status?a=1 undefined", `GET /status?a=1 ${TOKEN}`]);
    await expect(pinnedRequest({ ...ask, token: TOKEN, check: { fingerprint: OTHER } })).rejects.toMatchObject({ kind: "mismatch" });
    await expect(pinnedRequest({ ...ask, token: TOKEN, check: "any" })).rejects.toMatchObject({ kind: "mismatch" });
    await expect(pinnedRequest({ ...ask, method: "POST", path: "/pair", fields: {}, check: { code: codeFor(OTHER) } })).rejects.toMatchObject({ kind: "mismatch" });
    expect(heard.length).toBe(2);
    await expect(pinnedRequest({ ...ask, base: at(old), check: "any" })).rejects.toMatchObject({ kind: "noTls" });
  } finally {
    server.close();
    old.close();
  }
  await expect(pinnedRequest({ ...ask, check: "any" })).rejects.toMatchObject({ kind: "unreachable" });
});

test("switching off while waiting goes on without a turn", async () => {
  const { s, turns, c } = setup({ tokenFor: "" });
  s.token = TOKEN;
  const done = turns.run(async () => "ok");
  await pause(20);
  c.on = false;
  expect(await done).toBe("ok");
});

test("a claim that can never be granted says why", async () => {
  const { s, turns } = setup();
  s.refuse = "this computer lends no GPU";
  await expect(turns.run(async () => 1)).rejects.toMatchObject({ code: "turnRefused", params: { reason: "this computer lends no GPU" } });
});

test("another engine chosen: those waiting give up, and leave the line", async () => {
  const { s, turns } = setup();
  s.busy = true;
  const done = turns.run(async () => 1);
  const failed = expect(done).rejects.toMatchObject({ code: "turnCancelled" });
  await until(() => s.claims.size === 1);
  turns.cancelWaiting();
  await failed;
  await until(() => s.claims.size === 0);
});

test("the service disappears while waiting: after a while, on without it", async () => {
  const { s, turns } = setup();
  s.busy = true;
  const done = turns.run(async () => "ok");
  await until(() => s.claims.size === 1);
  s.up = false;
  expect(await done).toBe("ok");
});

test("a claim that ended while the device slept is asked for again", async () => {
  const { s, turns } = setup({}, { times: { idle: 60_000, idleCheck: 60_000 } });
  await turns.run(async () => 1);
  s.claims.clear();
  await pause(30);
  await turns.run(async () => 2);
  expect(s.n).toBe(2);
});

test("inside `dunneturnstile run` it doesn't wait for itself", async () => {
  const { s, turns } = setup({}, { env: { DUNNETURNSTILE_CLAIMS: `${SERVICE}#abc#gpus=1` } });
  await turns.run(async () => 1);
  expect(s.n).toBe(0);
});

test("Settings: the choice survives a restart; the token never comes back; a real call takes its turn", async () => {
  const { s, fetch, pinned } = service();
  const kept: Record<string, string> = {};
  const answer = JSON.stringify({ message: { content: JSON.stringify(SAMPLE) }, done: true, done_reason: "stop" });
  const ollama = (async (input: string, init?: RequestInit) =>
    String(input).endsWith("/api/chat") ? (s.log.push("chat"), new Response(answer + "\n")) : fetch(input, init)) as typeof globalThis.fetch;
  const ctx = await testContext({
    settings: { ollamaHost: `${HOST}:11434`, ollamaModel: "qwen3" },
    platform: { fetch: ollama, pinned, secrets: { get: async (n) => kept[n], save: async (n, v) => void (kept[n] = v) } },
  });
  const api = await Api.create({ platform: ctx.platform, root: ROOT, settings: ctx.settings, store: ctx.store });
  s.token = TOKEN;
  s.code = CODE;
  expect(await api.turnstile()).toMatchObject({ on: false, service: SERVICE, found: null });
  expect(await api.turnstile(true)).toMatchObject({ on: false, found: "token" });
  await expect(api.settings({ turnstile: { address: "example.com" } })).rejects.toMatchObject({ code: "turnNotHome" });
  await expect(api.turnstileDo({ pair: codeFor(PRINT, "654321") })).rejects.toMatchObject({ code: "turnWrongCode" });
  const paired = await api.turnstileDo({ pair: CODE });
  expect(paired).toMatchObject({ on: true, found: "present" });
  expect(JSON.stringify([paired, await api.state(), await ctx.store.getSetting("turnstile")])).not.toContain(TOKEN);

  await api.router.engines.get("ollama")!.annotate("Hallo Welt.", "de", "beginner");
  expect(s.log.indexOf("/claim")).toBeGreaterThan(-1);
  expect(s.log.indexOf("/claim")).toBeLessThan(s.log.indexOf("chat"));

  const again = await Api.create({ platform: ctx.platform, root: ROOT, settings: ctx.settings, store: ctx.store });
  expect(await again.turnstile()).toMatchObject({ on: true });
  expect((await again.settings({ turnstile: { on: false } })).turnstile).toMatchObject({ on: false });
  await api.rest();
  expect(s.claims.size).toBe(0);
});

test("quitting during a turn: the host knows what to give back; another model chosen meanwhile replaces the old one", async () => {
  const { s, pinned } = service();
  const answer = JSON.stringify({ message: { content: JSON.stringify(SAMPLE) }, done: true, done_reason: "stop" });
  const unloaded: string[] = [];
  const said: (Farewell | null)[] = [];
  const ollama = (async (input: string, init?: RequestInit) => {
    const { model, keep_alive } = JSON.parse(String(init?.body ?? "{}"));
    if (String(input).endsWith("/api/generate") && keep_alive === 0) unloaded.push(model);
    return String(input).endsWith("/api/chat") ? new Response(answer + "\n") : new Response('{"models":[]}');
  }) as typeof globalThis.fetch;
  s.token = TOKEN;
  const ctx = await testContext({
    settings: { ollamaHost: `${HOST}:11434`, ollamaModel: "qwen3", turnstile: { on: true, address: "", tokenFor: SERVICE } },
    platform: { fetch: ollama, pinned, secrets: { get: async () => pass(), save: async () => {} }, atQuit: async (f) => void said.push(f) },
  });
  const api = await Api.create({ platform: ctx.platform, root: ROOT, settings: ctx.settings, store: ctx.store });
  await api.settings({ turnstile: { on: true } });
  const engine = api.router.engines.get("ollama")!;
  (api.ctx.settings.turnstile as TurnstileChoice).tokenFor = SERVICE;
  await engine.annotate("Hallo Welt.", "de", "beginner");
  await vi.waitFor(() => expect(said.at(-1)).toMatchObject({ base: SERVICE, token: TOKEN, fingerprint: PRINT, models: [{ host: `${HOST}:11434`, model: "qwen3" }] }));
  await api.settings({ ollama: { model: "gemma4" } });
  await vi.waitFor(() => expect(said.at(-1)).toMatchObject({ models: [] }));
  expect(unloaded).toEqual(["qwen3"]);
  await engine.annotate("Hallo Mond.", "de", "beginner");
  await vi.waitFor(() => expect(said.at(-1)).toMatchObject({ models: [{ model: "gemma4" }] }));
  await api.rest();
  await vi.waitFor(() => expect(said.at(-1)).toBeNull());
  expect(unloaded).toEqual(["qwen3", "gemma4"]);
  expect(s.claims.size).toBe(0);
  // Quitting while it still waits: its place in line goes back too.
  s.busy = true;
  const waits = engine.annotate("Hallo Mars.", "de", "beginner");
  await vi.waitFor(() => expect(said.at(-1)).toMatchObject({ base: SERVICE, id: [...s.claims.keys()][0], token: TOKEN, models: [] }));
  s.busy = false;
  await waits;
  await vi.waitFor(() => expect(said.at(-1)).toMatchObject({ models: [{ model: "gemma4" }] }));
  await api.rest();
  await vi.waitFor(() => expect(said.at(-1)).toBeNull());
});

test("a token from before DunneTurnstile 0.2 is deleted at the next start", async () => {
  const removed: string[] = [];
  const ctx = await testContext({ platform: { secrets: { get: async () => TOKEN, save: async () => {}, remove: async (n) => void removed.push(n) } } });
  await ctx.store.setSetting("turnstile", JSON.stringify({ on: true, address: "", tokenFor: `${HOST}:7790` }));
  await Api.create({ platform: ctx.platform, root: ROOT, settings: ctx.settings, store: ctx.store });
  expect(removed).toEqual(["DUNNETURNSTILE_TOKEN"]);
  expect(JSON.parse((await ctx.store.getSetting("turnstile"))!)).toEqual({ on: true, address: "", tokenFor: "" });
});

test("⚙ takes an address with or without http(s)", async () => {
  const ctx = await testContext({ settings: { ollamaHost: `${HOST}:11434` } });
  const api = await Api.create({ platform: ctx.platform, root: ROOT, settings: ctx.settings, store: ctx.store });
  for (const address of ["192.168.1.30", "http://192.168.1.30:7790", "https://192.168.1.30"]) {
    expect((await api.settings({ turnstile: { address } })).turnstile).toMatchObject({ service: "https://192.168.1.30:7790" });
  }
});
