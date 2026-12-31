// Fetching and splitting pages, plus parity with the earlier Python fetcher (fixtures).
import { describe, expect, test } from "vitest";

import {
  acceptLanguage, cleanMarkdown, decodePage, detectLang, FetchError, fetchPage, harvestLinks,
  htmlToParagraphs, isCjkHeavy, joinCjk, MAX_PAGE_BYTES, normaliseUrl, pageFromImage, pageFromText,
  parseHtml, parseRedditRss, redditClosed, redditRssUrl, splitLong, stripRuby,
} from "../fetch.ts";
import { nodePlatform } from "../node/platform.ts";
import { catalog, parity, testSettings } from "./helpers.ts";

const F = parity.fetch;
const platform = nodePlatform();
const ctx = async () => ({ catalog: await catalog(), settings: await testSettings(), platform });

describe("parity with Python", () => {
  test("language detection", async () => {
    const c = await catalog();
    const differ = F.detect.filter((d: { text: string; lang: string }) => detectLang(d.text, c) !== d.lang);
    expect(differ.map((d: { text: string; lang: string }) => [d.text, d.lang, detectLang(d.text, c)])).toEqual([]);
  });
  test("CJK-heavy", () => {
    for (const d of F.cjk_heavy) expect(isCjkHeavy(d.text), d.text).toBe(d.heavy);
  });
  test("split_long", () => {
    for (const d of F.split) expect(splitLong(d.text, d.max), d.text).toEqual(d.chunks);
  });
  test("join_cjk, clean_markdown, html_to_paragraphs", () => {
    for (const d of F.join_cjk) expect(joinCjk(d.text), d.text).toBe(d.joined);
    for (const d of F.clean_markdown) expect(cleanMarkdown(d.text), d.text).toBe(d.clean);
    for (const d of F.html_to_paragraphs) expect(htmlToParagraphs(d.html), d.html).toEqual(d.paras);
  });
  test("Reddit feeds become the same pages", async () => {
    const x = await ctx();
    for (const d of F.reddit) expect(parseRedditRss(d.xml, d.url, x)).toEqual(d.page);
  });
  test("URL helpers, ruby and links", () => {
    for (const [u, want] of Object.entries(F.reddit_rss_url)) expect(redditRssUrl(u)).toBe(want);
    for (const [u, want] of Object.entries(F.normalise_url)) expect(normaliseUrl(u)).toBe(want);
    for (const [c, want] of Object.entries(F.accept_language)) expect(acceptLanguage(c)).toBe(want);
    expect(stripRuby("<p><ruby>良<rp>(</rp><rt>よ</rt><rp>)</rp></ruby>い<ruby>日本<RT class=x>にほん</RT ></ruby></p>"))
      .toBe(F.strip_ruby);
    expect(harvestLinks(F.html, "https://www.tagesschau.de/artikel.html", 10)).toEqual(F.harvest_links);
  });
  test("pasted text and images become the same pages (same paste: keys)", async () => {
    const x = await ctx();
    for (const d of F.paste) expect(await pageFromText(d.text, d.title, x)).toEqual(d.page);
    expect(pageFromImage(F.image.found, "abc", x.catalog)).toEqual(F.image.page);
  });
});

test("split_long respects the limit and loses nothing", () => {
  const text = Array(30).fill("Das ist ein ziemlich langer Satz über Verträge.").join(" ");
  const chunks = splitLong(text, 200);
  expect(chunks.length).toBeGreaterThan(1);
  expect(chunks.every((c) => c.length <= 200)).toBe(true);
  expect(chunks.join(" ")).toBe(text);
});

test("Japanese sentences split with no spaces inserted", () => {
  const text = "「行くぞ！」彼は言った。でも、誰も来なかった。".repeat(12);
  const chunks = splitLong(text, 240);
  expect(chunks.length).toBeGreaterThan(1);
  expect(chunks.every((c) => c.length <= 80)).toBe(true);
  expect(chunks.join("")).toBe(text);
  expect(chunks.some((c) => c.startsWith("」") || c.startsWith("。"))).toBe(false);
});

test("image without text is refused", async () => {
  const c = await catalog();
  expect(() => pageFromImage({ title: "", pieces: [] }, "x", c)).toThrow(FetchError);
});

test("bad feed raises", async () => {
  const x = await ctx();
  expect(() => parseRedditRss("<html>nope", "https://www.reddit.com/r/de/", x)).toThrow(FetchError);
});

test("parse_html keeps the article and appends same-site links", async () => {
  const page = parseHtml(F.html, "https://www.tagesschau.de/artikel.html", await ctx());
  expect(page.lang).toBe("de");
  expect(page.title).toBe("Neue Regeln für den Mittelstand");
  expect(page.blocks[0]!.kind).toBe("heading");
  expect(page.blocks.filter((b) => b.kind === "heading")).toHaveLength(1); // title not repeated
  expect(page.blocks.some((b) => b.kind === "para" && b.text.includes("Mittelstand"))).toBe(true);
  expect(page.blocks.at(-1)!.kind).toBe("link");
  expect(page.blocks.some((b) => b.text.includes("Wirtschaft") && b.kind === "para")).toBe(true);
  expect(page.blocks.map((b) => b.id)).toEqual(page.blocks.map((_, i) => i));
});

test("parse_html refuses a page with no text", async () => {
  const x = await ctx();
  expect(() => parseHtml("<html><body></body></html>", "https://x.de/", x)).toThrow("No readable text");
});

test("printed furigana is removed before extraction", async () => {
  const html = `<html><head><title>日本のニュース</title></head><body><article><p>${
    "<ruby>良<rt>よ</rt></ruby>い天気です。今日は東京で大切な会議がありました。".repeat(4)
  }</p></article></body></html>`;
  const page = parseHtml(html, "https://www3.nhk.or.jp/news/x.html", await ctx());
  const para = page.blocks.find((b) => b.kind === "para")!;
  expect(para.text.startsWith("良い天気です。")).toBe(true);
  expect(para.lang).toBe("ja");
});

describe("page encodings", () => {
  const bytes = (...parts: (string | number[])[]) =>
    new Uint8Array(parts.flatMap((p) => (typeof p === "string" ? [...p].map((c) => c.charCodeAt(0)) : p)));
  const HTML = "text/html";

  test("the header, the <meta>, a byte-order mark, else UTF-8", () => {
    const latin1 = bytes("Gr", [0xf6, 0xdf], "e");
    expect(decodePage(latin1, "text/html; charset=ISO-8859-1")).toBe("Größe");
    expect(decodePage(latin1, 'text/html; charset="iso-8859-1"')).toBe("Größe");
    expect(decodePage(bytes('<meta charset="windows-1252">', [0x84], "Ja", [0x93]), HTML)).toContain("„Ja“");
    expect(decodePage(bytes('<META http-equiv="Content-Type" content="text/html; charset=Shift_JIS">', [0x93, 0xfa, 0x96, 0x7b]), HTML))
      .toContain("日本");
    expect(decodePage(bytes("<meta charset='euc-jp'>", [0xc6, 0xfc, 0xcb, 0xdc]), HTML)).toContain("日本");
    // The header wins over the <meta>; the mark wins over both and isn't part of the text.
    expect(decodePage(bytes("<meta charset=utf-8>", [0xfc]), "text/html; charset=iso-8859-1")).toContain("ü");
    expect(decodePage(bytes([0xef, 0xbb, 0xbf, 0xc3, 0xbc]), "text/html; charset=iso-8859-1")).toBe("ü");
    expect(decodePage(bytes([0xff, 0xfe, 0xfc, 0]), HTML)).toBe("ü");
  });

  test("unknown names are passed over", () => {
    const utf8 = new TextEncoder().encode("Größe");
    expect(decodePage(utf8, HTML)).toBe("Größe");
    expect(decodePage(utf8, "text/html; charset=nonsense")).toBe("Größe");
    expect(decodePage(bytes("<meta charset=iso-8859-15>", [0xa4]), "text/html; charset=nonsense")).toContain("€");
    expect(decodePage(new TextEncoder().encode("<meta charset=utf-16>ü"), HTML)).toContain("ü");
    // "charset" in the text isn't a <meta>.
    expect(decodePage(new TextEncoder().encode("<p>charset=iso-8859-1 ü</p>"), HTML)).toContain("ü");
  });
});

test("links with &amp; in their address keep all their parameters", () => {
  const html = '<a class="x" href="/artikel?id=5&amp;seite=2">Eine lange Schlagzeile für diesen Test</a>';
  expect(harvestLinks(html, "https://x.de/", 5)).toEqual([["Eine lange Schlagzeile für diesen Test", "https://x.de/artikel?id=5&seite=2"]]);
});

test("links and furigana: markup inside is fine, unclosed tags cost no more than their length", () => {
  const long = "Eine lange Schlagzeile für diesen Test";
  expect(harvestLinks(`<a href="/a">kaputt <a href="/b"><h3><span>${long}</span></h3><abbr>x</abbr></a>`, "https://x.de/", 5))
    .toEqual([[`${long} x`, "https://x.de/b"]]);
  expect(stripRuby("良<rt>よ</rt>い<rt><b>x</b></rt>日")).toBe("良い日");
  const began = performance.now();
  for (const bad of ['<a href="/x">', "<a ", '<a href="/x"', "<a href='x' href='x' ", "<rt>", "<rt ", "<rp>x<rt>"]) {
    const html = bad.repeat(100_000);
    harvestLinks(html, "https://x.de/", 40);
    stripRuby(html);
  }
  harvestLinks(`<a href="/x">${"<".repeat(500_000)}</a>`, "https://x.de/", 40);
  const slashes = "/".repeat(100_000);
  harvestLinks(`<a href="/a${slashes}b">Eine lange Schlagzeile für diesen Test</a>`.repeat(20), `https://x.de/a${slashes}b`, 40);
  harvestLinks(`<a href="/x">${"<".repeat(19_000)}</a>`.repeat(200), "https://x.de/", 40);
  expect(performance.now() - began).toBeLessThan(5000); // minutes, when quadratic
});

describe("fetchPage", () => {
  const fake = (body: string, init: ResponseInit & { url?: string } = {}) => {
    const calls: { url: string; headers: Headers }[] = [];
    const fetch = async (url: string | URL | Request, opts?: RequestInit) => {
      calls.push({ url: String(url), headers: new Headers(opts?.headers) });
      const res = new Response(body, { headers: { "content-type": "text/html" }, ...init });
      Object.defineProperty(res, "url", { value: init.url ?? String(url) });
      return res;
    };
    return { calls, fetch: fetch as typeof globalThis.fetch };
  };

  test("asks for the learner's language and parses HTML", async () => {
    const f = fake(F.html);
    const x = { ...(await ctx()), platform: { ...platform, fetch: f.fetch } };
    const page = await fetchPage("tagesschau.de/artikel.html", x, "de");
    expect(f.calls[0]!.url).toBe("https://tagesschau.de/artikel.html");
    expect(f.calls[0]!.headers.get("accept-language")).toBe("de,en;q=0.5");
    expect(f.calls[0]!.headers.get("user-agent")).toBe(x.settings.userAgent);
    expect(page.lang).toBe("de");
  });

  test("Reddit goes through the Atom feed", async () => {
    const f = fake(F.reddit[0].xml, { headers: { "content-type": "application/atom+xml" } });
    const x = { ...(await ctx()), platform: { ...platform, fetch: f.fetch } };
    const page = await fetchPage("https://www.reddit.com/r/de/", x);
    expect(f.calls[0]!.url).toBe("https://www.reddit.com/r/de/.rss");
    expect(page.is_index).toBe(true);
  });

  test("Reddit closed to apps (404, 403 or 429 since Nov 2026) is said plainly; other sites are not", async () => {
    const x = await ctx();
    const notFoundFeed = '<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><title>Not Found</title></feed>';
    const withFetch = (fetch: typeof globalThis.fetch) => ({ ...x, platform: { ...platform, fetch } });
    for (const status of [404, 403, 429]) {
      for (const headers of [{ "x-ratelimit-remaining": "0.0" }, {}] as Record<string, string>[]) {
        const err = await fetchPage("https://www.reddit.com/r/de/", withFetch(fake(notFoundFeed, { status, headers }).fetch)).catch((e: unknown) => e);
        expect(err).toBeInstanceOf(FetchError);
        expect((err as FetchError).code).toBe("redditClosed");
      }
    }
    await expect(fetchPage("x.de", withFetch(fake("", { status: 404 }).fetch))).rejects.toThrow("answered 404");
    const busy = await fetchPage("x.de", withFetch(fake("", { status: 429 }).fetch)).catch((e: unknown) => e);
    expect((busy as FetchError).code).toBe("siteTooMany");
    expect(redditClosed(200)).toBe(false);
    expect(redditClosed(500)).toBe(false);
  });

  test("a page in an older encoding reads correctly", async () => {
    const para = "Die Bürgermeisterin erklärte, daß die Straße für längere Zeit gesperrt bleibt. ".repeat(6);
    const html = `<html><head><title>Größe</title></head><body><article><p>${para}</p><p>${para}</p></article></body></html>`;
    const fetch = (async () => new Response(Uint8Array.from(html, (c) => c.charCodeAt(0)), {
      headers: { "content-type": "text/html; charset=iso-8859-1" },
    })) as typeof globalThis.fetch;
    const page = await fetchPage("x.de", { ...(await ctx()), platform: { ...platform, fetch } });
    expect(page.title).toBe("Größe");
    expect(page.blocks.find((b) => b.kind === "para")!.text).toContain("Bürgermeisterin erklärte, daß die Straße");
  });

  test("a page that is too big is refused, announced or not", async () => {
    const x = await ctx();
    const read = (res: () => Response) =>
      fetchPage("x.de", { ...x, platform: { ...platform, fetch: (async () => res()) as typeof globalThis.fetch } }).catch((e: unknown) => e);
    const headers = { "content-type": "text/html" };
    expect(await read(() => new Response("x", { headers: { ...headers, "content-length": String(MAX_PAGE_BYTES + 1) } })))
      .toMatchObject({ code: "pageTooBig" });
    let sent = 0;
    const endless = new ReadableStream<Uint8Array>({ pull: (c) => { sent += 1 << 20; c.enqueue(new Uint8Array(1 << 20)); } });
    expect(await read(() => new Response(endless, { headers }))).toMatchObject({ code: "pageTooBig" });
    expect(sent).toBeLessThan(MAX_PAGE_BYTES * 2);
  });

  test("redirects are followed, but not from the internet into the reader's own network", async () => {
    const x = await ctx();
    const visit = async (start: string, to: Record<string, string>) => {
      const asked: string[] = [];
      const fetch = (async (url: string, init?: RequestInit) => {
        asked.push(url);
        expect(init).toMatchObject({ redirect: "manual", maxRedirections: 0 });
        delete (init as { maxRedirections?: number }).maxRedirections; // as Tauri's HTTP plugin does
        return to[url] ? new Response(null, { status: 302, headers: { location: to[url]! } }) : new Response(F.html, { headers: { "content-type": "text/html" } });
      }) as typeof globalThis.fetch;
      const got = await fetchPage(start, { ...x, platform: { ...platform, fetch } }).catch((e: unknown) => e);
      return { asked, got };
    };
    const ok = await visit("http://x.de/a", { "http://x.de/a": "https://x.de/a", "https://x.de/a": "/b" });
    expect(ok.got).toMatchObject({ url: "https://x.de/b" });
    for (const home of ["http://192.168.1.1/", "http://localhost:11434/api/tags", "http://127.0.0.1/", "http://2130706433/", "http://[::1]/", "file:///etc/passwd"]) {
      const { asked, got } = await visit("https://x.de/a", { "https://x.de/a": home });
      expect(got, home).toMatchObject({ code: "siteRedirect" });
      expect(asked, home).toEqual(["https://x.de/a"]);
    }
    // Also at a later hop.
    const later = await visit("http://x.de/a", { "http://x.de/a": "https://x.de/a", "https://x.de/a": "http://192.168.1.1/" });
    expect(later.got).toMatchObject({ code: "siteRedirect" });
    // An address at home that the reader opens may redirect at home.
    expect((await visit("http://192.168.1.5/a", { "http://192.168.1.5/a": "http://192.168.1.5/b" })).got).toMatchObject({ url: "http://192.168.1.5/b" });
    const round = await visit("https://x.de/a", { "https://x.de/a": "https://x.de/a" });
    expect(round.got).toMatchObject({ code: "siteRedirect" });
    expect(round.asked.length).toBeLessThan(15);
  });

  test("errors are explained", async () => {
    const x = await ctx();
    const withFetch = (fetch: typeof globalThis.fetch) => ({ ...x, platform: { ...platform, fetch } });
    await expect(fetchPage("x.de", withFetch(fake("", { status: 429 }).fetch))).rejects.toThrow("too many requests");
    await expect(fetchPage("x.de", withFetch(fake("", { status: 404 }).fetch))).rejects.toThrow("answered 404");
    await expect(fetchPage("x.de", withFetch(fake("%PDF", { headers: { "content-type": "application/pdf" } }).fetch)))
      .rejects.toThrow("Not a web page (application/pdf)");
    const down = (async () => { throw Object.assign(new TypeError("fetch failed"), { cause: { code: "ENOTFOUND" } }); }) as typeof globalThis.fetch;
    await expect(fetchPage("x.de", withFetch(down))).rejects.toThrow("Could not reach the site: ENOTFOUND");
  });
});
