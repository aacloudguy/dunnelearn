/**
 * Fetch a page and split it into blocks.
 *
 * Article extraction moves from trafilatura to Mozilla Readability; language detection
 * from langdetect to tinyld (its 70 KB "light" build). Everything else is ported 1:1, with Python's whitespace
 * and code-point lengths, so the same text splits into the same blocks.
 */

import { Readability } from "@mozilla/readability";
import { detect } from "tinyld/light";

import type { Settings } from "./config.ts";
import type { Catalog } from "./languages.ts";
import type { Block, BlockKind, ImageText, Lang, Page } from "./models.ts";
import { CodedError } from "./messages.ts";
import { isNearby } from "./net.ts";
import type { Platform } from "./platform.ts";
import { cpLen, cpSlice, PY_SPACE, pyStrip, sha256Hex, unescape } from "./text.ts";

const S = `[${PY_SPACE}]`;

const SENTENCE_END = new RegExp(`(?<=[.!?…])${S}+(?=["„»«¿¡(A-ZÀ-ÖØ-Þ0-9])`, "u");
// Japanese: split after 。！？ (or after the closing bracket that follows one); no spaces.
const JA_SENTENCE_END = /(?<=[。！？!?])(?![」』）)！？!?。…])|(?<=[。！？!?][」』）)])/u;
const KANA = /[぀-ヿ]/u;
const CJK = /[぀-ヿ㐀-鿿々〆ヶ]/u;
const CJK_ALL = /[぀-ヿ㐀-鿿々〆ヶ]/gu;
// Both stop at the next opening tag of their kind, so a page full of unclosed tags takes
// linear time, not quadratic (the text after each one would be scanned to the end).
const ANCHOR = /<a\b([^<>]*)>([^<]*(?:<(?!\/a>|a\b)[^<]*)*)<\/a>/giu;
const HREF = /href=["']([^"'#]+)["']/iu;
const RUBY_ANNOTATION = new RegExp(`<(rt|rp)\\b[^<>]*>[^<]*(?:<(?!/?(?:rt|rp)\\b)[^<]*)*</\\1${S}*>`, "giu");
/** Longer than any headline's markup. */
const MAX_LINK_MARKUP = 20_000;
/** Longer than any address a site links to. */
const MAX_HREF = 2000;
const MAX_REDIRECTS = 10;
/** Far more than any article: a bigger "page" would only freeze the reader. */
export const MAX_PAGE_BYTES = 10 * 1024 * 1024;
const TAGS = /<[^<>]+>/gu;
// Screen-reader labels from play/audio icons that leak into link text.
const MEDIA_LABEL = new RegExp(
  `^(?:(?:Play|Video|Audio|Liveblog|Podcast|Galerie)${S}+)+`,
  "iu",
);
const MD_LINK = /\[([^\]]+)\]\([^)]+\)/gu;
const CJK_CLASS = "[\\u3000-\\u30ff\\u3400-\\u9fff々〆ヶ！？（）「」『』]";
const CJK_GAP = new RegExp(`(?<=${CJK_CLASS})${S}+(?=${CJK_CLASS})`, "gu");
const RUNS = new RegExp(`${S}+`, "gu");

export class FetchError extends CodedError {}

export interface FetchContext {
  catalog: Catalog;
  settings: Settings;
  platform: Pick<Platform, "fetch" | "parseDocument">;
}

export function isCjkHeavy(text: string): boolean {
  return (text.match(CJK_ALL)?.length ?? 0) > cpLen(text) * 0.3;
}

/** Which of the supported languages (or English) a piece of text is in. */
export function detectLang(text: string, catalog: Catalog, fallback: Lang = "en"): Lang {
  const sample = pyStrip(text);
  if (!sample) return fallback;
  if (CJK.test(sample)) {
    // Kana means Japanese. Kanji alone is Japanese for short headings, else unknown.
    if (catalog.has("ja") && (KANA.test(sample) || (isCjkHeavy(sample) && cpLen(sample) <= 16))) {
      return "ja";
    }
    if (isCjkHeavy(sample)) return "other";
  }
  if (cpLen(sample) < 12) {
    for (const lang of catalog.languages.values()) {
      if (lang.detect_chars && [...lang.detect_chars].some((c) => sample.includes(c))) {
        return lang.code;
      }
    }
    return fallback;
  }
  const code = detect(sample);
  if (!code) return fallback;
  if (catalog.has(code) || code === "en") return code;
  return cpLen(sample) < 40 ? fallback : "other";
}

/**
 * Split a long paragraph at sentence boundaries into chunks <= maxChars. Japanese packs
 * far more words into each character, so its limit is a third as long.
 */
export function splitLong(text: string, maxChars: number): string[] {
  text = pyStrip(text);
  const japanese = isCjkHeavy(text);
  if (japanese) maxChars = Math.max(80, Math.floor(maxChars / 3));
  if (cpLen(text) <= maxChars) return text ? [text] : [];
  const chunks: string[] = [];
  let current = "";
  const joiner = japanese ? "" : " ";
  for (let sentence of text.split(japanese ? JA_SENTENCE_END : SENTENCE_END)) {
    sentence = pyStrip(sentence);
    if (!sentence) continue;
    if (current && cpLen(current) + joiner.length + cpLen(sentence) > maxChars) {
      chunks.push(current);
      current = sentence;
    } else {
      current = current ? `${current}${joiner}${sentence}` : sentence;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

/** Japanese has no spaces between words; drop ones left behind by HTML layout. */
export function joinCjk(text: string): string {
  return text.replace(CJK_GAP, "");
}

export function cleanMarkdown(text: string): string {
  text = text.replace(MD_LINK, "$1");
  text = text.replace(/[*_`]{1,3}([^*_`]+)[*_`]{1,3}/gu, "$1");
  text = text.replace(new RegExp(`^&gt;${S}?|^>${S}?`, "gmu"), "");
  return joinCjk(pyStrip(unescape(text)));
}

class Builder {
  readonly blocks: Block[] = [];
  private readonly maxChars: number;
  private readonly fallback: Lang;
  private readonly catalog: Catalog;

  constructor(maxChars: number, fallback: Lang, catalog: Catalog) {
    this.maxChars = maxChars;
    this.fallback = fallback;
    this.catalog = catalog;
  }

  add(
    kind: BlockKind,
    text: string,
    { href = "", meta = "", depth = 0 }: { href?: string; meta?: string; depth?: number } = {},
  ): void {
    const pieces = kind === "link" ? [pyStrip(text)] : splitLong(text, this.maxChars);
    pieces.forEach((piece, i) => {
      if (!piece) return;
      this.blocks.push({
        id: this.blocks.length,
        kind,
        text: piece,
        lang: detectLang(piece, this.catalog, this.fallback),
        href,
        meta: i === 0 ? meta : "",
        depth,
      });
    });
  }

  push(block: Omit<Block, "id" | "href" | "meta" | "depth"> & Partial<Block>): void {
    this.blocks.push({ href: "", meta: "", depth: 0, ...block, id: this.blocks.length });
  }
}

/** The language with the most text on the page (Japanese characters count triple). */
export function pageLanguage(blocks: Block[]): Lang {
  const totals = new Map<Lang, number>();
  for (const b of blocks) {
    const weight = b.lang === "ja" ? 3 : 1;
    totals.set(b.lang, (totals.get(b.lang) ?? 0) + cpLen(b.text) * weight);
  }
  let best = "en";
  let most = -1;
  for (const [lang, total] of totals) {
    if (total > most) {
      best = lang;
      most = total;
    }
  }
  return best;
}

function page(p: Omit<Page, "is_index" | "image"> & Partial<Page>): Page {
  return { is_index: false, image: "", ...p };
}

// ---------------------------------------------------------------- Reddit

function hostOf(url: string): string {
  try {
    return new URL(url).host.toLowerCase();
  } catch {
    return "";
  }
}

export function isReddit(url: string): boolean {
  const host = hostOf(url);
  return host === "reddit.com" || host.endsWith(".reddit.com");
}

/**
 * Reddit switched its RSS feeds off for apps (announced for 13 Nov 2026, "no replacement";
 * since 17 Nov they answer an empty "Not Found" feed), and new Data API access is closed.
 * Since then the feed answers 404, 403 or 429 whatever the subreddit, so any of those
 * means "closed", not "missing" or "busy". The feed parser below stays, in case it returns.
 */
export function redditClosed(status: number): boolean {
  return status === 404 || status === 403 || status === 429;
}

export const REDDIT_CLOSED =
  "Reddit stopped letting apps like DunneLearn read it in November 2026. To read a post here, copy its text in your browser and paste it on the start page under “Paste text”.";

/** Reddit's public Atom feed for a subreddit or a thread (includes comments). */
export function redditRssUrl(url: string): string {
  let path = new URL(url).pathname.replace(/\/+$/, "");
  for (const suffix of [".json", ".rss"]) if (path.endsWith(suffix)) path = path.slice(0, -suffix.length);
  return `https://www.reddit.com${path}/.rss`;
}

const MD_DIV = /<div class="md">(.*?)<\/div>/su;
// A paragraph made only of "[link] [comments]"-style footer links (any language).
const FOOTER_ONLY = new RegExp(`^(?:\\[[^\\]]{1,20}\\]${S}*)+$`, "u");
const THREAD = /\/comments\/[a-z0-9]+/iu;

/** Reddit feed HTML -> plain paragraphs, without the 'submitted by …' footer. */
export function htmlToParagraphs(fragment: string): string[] {
  const md = MD_DIV.exec(fragment);
  let body = md ? md[1]! : fragment;
  body = body.replace(new RegExp(`<br${S}*/?>|</p>|</li>|</blockquote>|</h\\p{Nd}>`, "giu"), "\n\n");
  const text = unescape(body.replace(TAGS, ""));
  const paras = text.split(new RegExp(`\\n${S}*\\n`, "u")).map((p) => pyStrip(p.replace(RUNS, " ")));
  return paras.filter((p) => p && !/^submitted by\b/u.test(p) && !FOOTER_ONLY.test(p));
}

const ATOM = "http://www.w3.org/2005/Atom";

function children(el: Element, name: string): Element[] {
  return Array.from(el.children).filter((c) => (c.localName || c.tagName) === name);
}
function childText(el: Element, ...path: string[]): string | null {
  let cur: Element | undefined = el;
  for (const name of path) {
    cur = cur ? children(cur, name)[0] : undefined;
  }
  return cur ? (cur.textContent ?? "") : null;
}

interface Entry {
  title: string;
  link: string;
  author: string;
  content: string;
}

function entry(e: Element): Entry {
  const title = pyStrip(childText(e, "title") || "");
  const link = children(e, "link")[0]?.getAttribute("href") ?? "";
  let author = pyStrip(childText(e, "author", "name") || "?");
  if (author.startsWith("/u/")) author = author.slice(3);
  return { title: unescape(title), link, author, content: childText(e, "content") || "" };
}

/** Turn a Reddit Atom feed (subreddit listing or thread) into a Page. */
export function parseRedditRss(xml: string, url: string, ctx: Omit<FetchContext, "platform"> & {
  platform: Pick<Platform, "parseDocument">;
}): Page {
  const { settings, catalog } = ctx;
  let root: Element | null;
  try {
    root = ctx.platform.parseDocument(xml, "text/xml").documentElement;
  } catch {
    root = null;
  }
  // linkedom reports the XHTML namespace for XML roots, so the attribute is checked first.
  const ns = root?.getAttribute("xmlns") || root?.namespaceURI || "";
  if (!root || (root.localName || root.tagName) !== "feed" || (ns && ns !== ATOM)) {
    throw new FetchError("Reddit sent something that isn't a feed.", "redditNotFeed");
  }
  const entries = children(root, "entry").map(entry);
  if (entries.length === 0) throw new FetchError("Nothing to read here (empty or private subreddit).", "redditEmpty");
  const feedTitle = pyStrip(unescape(childText(root, "title") || "Reddit"));

  if (!THREAD.test(new URL(url).pathname)) {
    const b = new Builder(settings.maxParagraphChars, "en", catalog);
    for (const e of entries.slice(0, settings.maxLinkBlocks)) {
      b.add("link", e.title, { href: e.link, meta: `u/${e.author}` });
    }
    const label = children(root, "category")[0]?.getAttribute("label") ?? "";
    return page({
      url,
      title: label || feedTitle,
      site: "reddit.com",
      lang: pageLanguage(b.blocks),
      blocks: b.blocks,
      is_index: true,
    });
  }

  const first = entries[0]!;
  const paras = htmlToParagraphs(first.content);
  const lang = detectLang(`${first.title} ${paras.join(" ")}`, catalog, "en");
  const b = new Builder(settings.maxParagraphChars, lang, catalog);
  b.add("heading", first.title);
  b.push({ kind: "meta", text: `u/${first.author}`, lang });
  for (const para of paras) b.add("para", para);
  const external = [...first.content.matchAll(/<a href="([^"]+)">([^<]*)<\/a>/gu)]
    .filter((m) => m[2] === "[link]")
    .map((m) => m[1]!);
  if (external.length && !isReddit(external[0]!)) {
    const href = unescape(external[0]!);
    const host = hostOf(href).replace(/^www\./, "");
    b.push({ kind: "meta", text: `Linked article: ${host}`, lang, href });
  }
  for (const c of entries.slice(1, settings.redditCommentLimit + 1)) {
    let isFirst = true;
    for (const para of htmlToParagraphs(c.content)) {
      if (para === "[deleted]" || para === "[removed]") continue;
      b.add("comment", para, { meta: isFirst ? `u/${c.author}` : "" });
      isFirst = false;
    }
  }
  return page({
    url,
    title: first.title,
    site: "reddit.com",
    lang: pageLanguage(b.blocks),
    blocks: b.blocks,
  });
}

// ---------------------------------------------------------------- general web

/** Not a pattern: /\/+$/ takes quadratic time on a long run of slashes inside the address. */
function noTrailingSlash(s: string): string {
  let end = s.length;
  while (end > 0 && s[end - 1] === "/") end--;
  return s.slice(0, end);
}

/** Headline-like links on the same site: [text, absolute url]. */
export function harvestLinks(html: string, baseUrl: string, limit: number): [string, string][] {
  const baseHost = hostOf(baseUrl).replace(/^www\./, "");
  const baseKey = noTrailingSlash(baseUrl.split("?")[0]!);
  const seen = new Set<string>();
  const found: [string, string][] = [];
  for (const m of html.matchAll(ANCHOR)) {
    const href = HREF.exec(m[1]!)?.[1];
    if (!href || href.length > MAX_HREF || m[2]!.length > MAX_LINK_MARKUP) continue;
    let text = unescape(m[2]!.replace(TAGS, " "));
    text = pyStrip(text.replace(RUNS, " "));
    text = joinCjk(text.replace(MEDIA_LABEL, ""));
    const n = cpLen(text);
    if (n < 25 || n > 180) continue;
    let absolute: URL;
    try {
      absolute = new URL(unescape(href), baseUrl);
    } catch {
      continue;
    }
    if (absolute.protocol !== "http:" && absolute.protocol !== "https:") continue;
    if (absolute.host.toLowerCase().replace(/^www\./, "") !== baseHost) continue;
    const key = noTrailingSlash(absolute.href.split("?")[0]!);
    if (seen.has(key) || key === baseKey) continue;
    seen.add(key);
    found.push([text, absolute.href]);
    if (found.length >= limit) break;
  }
  return found;
}

/** Drop printed furigana (<rt>, <rp>) so 良<rt>よ</rt>い reads as 良い, not 良よい. */
export function stripRuby(html: string): string {
  return html.replace(RUBY_ANNOTATION, "");
}

const BLOCK_SELECTOR = "h1, h2, h3, h4, h5, h6, p, li, blockquote, pre, dt, dd";
// Page furniture Readability sometimes leaves in: captions, embeds, menus, forms.
const FURNITURE = "script, style, noscript, template, svg, figure, figcaption, nav, aside, form, button";
const SENTENCE_MARK = /[.!?…:;。！？」』"»]/u;

/** "11月28日 17:58", "28.11.2026, 19.03 Uhr", "(2026年11月29日 2:21更新)". */
function isMostlyDigits(text: string): boolean {
  const digits = text.match(/\p{Nd}/gu)?.length ?? 0;
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  return digits >= 4 && digits >= 2 * letters;
}

/**
 * The article's text blocks in reading order: headings and paragraphs. Like trafilatura,
 * it leaves out tables, captions, blocks that are mostly links or sit inside one (menus,
 * tables of contents, "related" lists, teaser cards), short labels such as "4 Min", and
 * dates and times.
 */
function articleLines(doc: Document): { heading: boolean; text: string }[] {
  type Line = { heading: boolean; level: number; text: string };
  for (const el of Array.from(doc.querySelectorAll(FURNITURE))) el.remove();
  const lines: Line[] = [];
  for (const el of Array.from(doc.querySelectorAll(BLOCK_SELECTOR))) {
    if (el.closest("table")) continue;
    if (el.querySelector(BLOCK_SELECTOR)) continue; // its inner blocks are read instead
    if (el.closest("a")) continue; // a teaser card: the whole block is a link
    const raw = el.textContent ?? "";
    const text = joinCjk(pyStrip(raw.replace(RUNS, " ")));
    if (!text) continue;
    const linked = Array.from(el.querySelectorAll("a")).reduce(
      (n, a) => n + cpLen(pyStrip((a.textContent ?? "").replace(RUNS, " "))),
      0,
    );
    if (linked >= 0.8 * cpLen(text)) continue;
    const level = /^h([1-6])$/iu.exec(el.tagName)?.[1];
    const heading = level !== undefined;
    if (!heading && cpLen(text) < 15 && !SENTENCE_MARK.test(text)) continue;
    if (!heading && cpLen(text) < 30 && isMostlyDigits(text)) continue; // dates, times
    lines.push({ heading, level: Number(level ?? 7), text });
  }
  // Drop headings with no paragraph under them (empty boxes: "Videos", "Newsletter").
  const kept: Line[] = [];
  lines.forEach((line, i) => {
    if (line.heading) {
      let hasBody = false;
      for (const next of lines.slice(i + 1)) {
        if (!next.heading) {
          hasBody = true;
          break;
        }
        if (next.level <= line.level) break;
      }
      if (!hasBody) return;
    }
    kept.push(line);
  });
  return kept.map(({ heading, text }) => ({ heading, text }));
}

const squash = (s: string) => s.replace(RUNS, "");
const TITLE_SEPARATOR = /^[|\-–—:·»]/u;

/**
 * "Headline | Site": when the page's first heading is the start of the title, the heading
 * is the title (Readability keeps the site name on titles without spaces, like Japanese).
 */
function articleTitle(title: string, lines: { heading: boolean; text: string }[]): string {
  const first = lines.find((l) => l.heading);
  if (!first) return title;
  const t = squash(title);
  const h = squash(first.text);
  if (h && t.startsWith(h) && (t === h || TITLE_SEPARATOR.test(t.slice(h.length)))) {
    return first.text;
  }
  return title;
}

/**
 * A front page: most of its headings are links to articles (at least 10 headings, 75% or
 * more linked). Measured on the bookmark sites: front pages 0.73–0.98, articles 0.00–0.67.
 * Its teasers are left out, so it is shown as a list of links (`is_index`).
 */
export function isFrontPage(doc: Document): boolean {
  const headings = Array.from(doc.querySelectorAll("h1, h2, h3, h4"));
  if (headings.length < 10) return false;
  const linked = headings.filter((h) => h.closest("a") || h.querySelector("a")).length;
  return linked / headings.length >= 0.75;
}

export function parseHtml(html: string, url: string, ctx: Omit<FetchContext, "platform"> & {
  platform: Pick<Platform, "parseDocument">;
}): Page {
  const { settings, catalog, platform } = ctx;
  html = stripRuby(html);
  const host = hostOf(url);
  let title = host;
  let lines: { heading: boolean; text: string }[] = [];
  try {
    const doc = platform.parseDocument(html, "text/html");
    const front = isFrontPage(doc);
    const article = new Readability(doc).parse();
    title = pyStrip(article?.title ?? "") || host;
    if (article?.content && !front) {
      lines = articleLines(platform.parseDocument(article.content, "text/html"));
      title = articleTitle(title, lines);
    }
  } catch {
    lines = [];
  }
  const body = lines.map((l) => l.text).join("\n");
  const lang = detectLang(`${title} ${cpSlice(body, 2000)}`, catalog, "en");
  const b = new Builder(settings.maxParagraphChars, lang, catalog);
  b.add("heading", title);
  for (const line of lines) {
    if (line.heading) {
      // Skip a repeat of the page title (often with a kicker word prepended).
      if (line.text === title || line.text.endsWith(title) || squash(line.text) === squash(title)) {
        continue;
      }
      b.add("heading", line.text);
    } else {
      b.add("para", line.text);
    }
  }

  const bodyChars = b.blocks.filter((x) => x.kind === "para").reduce((n, x) => n + cpLen(x.text), 0);
  const isIndex = bodyChars < 600;
  for (const [text, href] of harvestLinks(html, url, isIndex ? settings.maxLinkBlocks : 12)) {
    b.add("link", text, { href });
  }

  if (b.blocks.length <= 1) {
    throw new FetchError(
      "No readable text found on this page (it may be paywalled or need JavaScript).",
      "noText",
    );
  }
  return page({
    url,
    title,
    site: host.replace(/^www\./, ""),
    lang: pageLanguage(b.blocks),
    blocks: b.blocks,
    is_index: isIndex,
  });
}

export async function pageFromText(
  text: string,
  title: string,
  ctx: Pick<FetchContext, "catalog" | "settings">,
): Promise<Page> {
  const lang = detectLang(cpSlice(text, 2000), ctx.catalog, "en");
  const b = new Builder(ctx.settings.maxParagraphChars, lang, ctx.catalog);
  if (title) b.add("heading", title);
  for (const para of text.split(new RegExp(`\\n${S}*\\n|\\n`, "u"))) b.add("para", para);
  if (b.blocks.length === 0) throw new FetchError("Nothing to read: the pasted text was empty.", "pasteEmpty");
  const key = (await sha256Hex(`${title}\x00${text}`)).slice(0, 16);
  return page({
    url: `paste:${key}`,
    title: title || "Pasted text",
    site: "pasted",
    lang: pageLanguage(b.blocks),
    blocks: b.blocks,
  });
}

/** One row per speech bubble / caption / sign, in the reading order the engine returned. */
export function pageFromImage(found: ImageText, imageId: string, catalog: Catalog): Page {
  const blocks: Block[] = [];
  const fallback = detectLang(cpSlice(found.pieces.map((p) => p.text).join(" "), 2000), catalog, "en");
  for (const piece of found.pieces) {
    const text = pyStrip(piece.text);
    if (!text) continue;
    blocks.push({
      id: blocks.length,
      kind: "bubble",
      text,
      lang: detectLang(text, catalog, fallback),
      href: "",
      meta: piece.speaker ? `${piece.kind} · ${piece.speaker}` : piece.kind,
      depth: 0,
    });
  }
  if (blocks.length === 0) throw new FetchError("No readable text was found in that image.", "imageEmpty");
  return page({
    url: `image:${imageId}`,
    title: found.title || "Image",
    site: "image",
    lang: pageLanguage(blocks),
    blocks,
    image: imageId,
  });
}

export function normaliseUrl(url: string): string {
  url = pyStrip(url);
  return /^https?:\/\//iu.test(url) ? url : `https://${url}`;
}

/** Ask sites for the language being learned first (Le Monde serves English otherwise). */
export function acceptLanguage(lang: string): string {
  return lang === "en" ? "en" : `${lang},en;q=0.5`;
}

/**
 * Follows redirects itself: a site on the internet may not send the reader on to their own
 * computer or home network, whose answer would then go to the engine. An address the reader
 * opens themselves may be anywhere.
 */
async function follow(url: string, ctx: FetchContext, lang: string): Promise<{ res: Response; at: string }> {
  const init: RequestInit & { maxRedirections?: number } = {
    headers: { "User-Agent": ctx.settings.userAgent, "Accept-Language": acceptLanguage(lang) },
    redirect: "manual",
    maxRedirections: 0, // the app's fetch knows only this one
    signal: AbortSignal.timeout(ctx.settings.fetchTimeoutSeconds * 1000),
  };
  let at = url;
  for (let hop = 0; ; hop++) {
    const res = await ctx.platform.fetch(at, { ...init }); // a copy: the app's fetch removes maxRedirections from it
    const location = [301, 302, 303, 307, 308].includes(res.status) ? res.headers.get("location") : null;
    if (!location) return { res, at };
    void res.body?.cancel().catch(() => {});
    const next = new URL(location, at);
    if (!next.hash) next.hash = new URL(at).hash;
    const web = next.protocol === "http:" || next.protocol === "https:";
    if (!web || hop >= MAX_REDIRECTS || (isNearby(next.hostname) && !isNearby(new URL(at).hostname))) {
      throw new FetchError(`The site sends its readers on to an address DunneLearn doesn't open: ${next.origin}`, "siteRedirect", { to: next.host || next.protocol });
    }
    at = next.href;
  }
}

async function get(url: string, ctx: FetchContext, lang: string, reddit = false): Promise<{ res: Response; at: string }> {
  let res: Response;
  let at: string;
  try {
    ({ res, at } = await follow(url, ctx, lang));
  } catch (exc) {
    if (exc instanceof FetchError) throw exc;
    const e = exc as Error & { cause?: { code?: string } };
    const cause = e.cause?.code ?? e.name;
    throw new FetchError(`Could not reach the site: ${cause}`, "siteUnreachable", { cause });
  }
  if (reddit && redditClosed(res.status)) throw new FetchError(REDDIT_CLOSED, "redditClosed");
  if (res.status === 429) {
    throw new FetchError("The site says “too many requests”. Wait a minute and press reload.", "siteTooMany");
  }
  if (!res.ok) throw new FetchError(`The site answered ${res.status}.`, "siteStatus", { status: res.status });
  return { res, at };
}

/** A page's bytes, refusing one that is too big as soon as that is known. */
async function pageBytes(res: Response): Promise<Uint8Array> {
  const tooBig = () => {
    const mb = MAX_PAGE_BYTES / 1024 / 1024;
    return new FetchError(`This page is too big (over ${mb} MB).`, "pageTooBig", { mb });
  };
  if (Number(res.headers.get("content-length") ?? 0) > MAX_PAGE_BYTES) throw tooBig();
  if (!res.body) return new Uint8Array(await res.arrayBuffer());
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_PAGE_BYTES) {
      void reader.cancel().catch(() => {});
      throw tooBig();
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    bytes.set(c, at);
    at += c.length;
  }
  return bytes;
}

/**
 * A page's text in the encoding it says it has, in the order browsers use: a byte-order
 * mark, the Content-Type header, a <meta> near the top; otherwise UTF-8. A name nobody
 * knows is passed over. (`Response.text()` always reads UTF-8.)
 */
export function decodePage(bytes: Uint8Array, contentType: string): string {
  const [a, b, c] = bytes;
  let bom = "";
  if (a === 0xef && b === 0xbb && c === 0xbf) bom = "utf-8";
  else if (a === 0xfe && b === 0xff) bom = "utf-16be";
  else if (a === 0xff && b === 0xfe) bom = "utf-16le";
  const CHARSET = /charset\s*=\s*["']?\s*([^\s"'/;>]+)/iu;
  const top = new TextDecoder("windows-1252").decode(bytes.subarray(0, 4096));
  let meta = "";
  for (const [tag] of top.matchAll(/<meta\b[^>]*>/giu)) meta ||= CHARSET.exec(tag)?.[1] ?? "";
  // The <meta> was readable as ASCII, so the page can't be UTF-16 (browsers do the same).
  if (/^utf-?16/iu.test(meta)) meta = "utf-8";
  for (const label of [bom, CHARSET.exec(contentType)?.[1], meta]) {
    if (!label) continue;
    try {
      return new TextDecoder(label).decode(bytes);
    } catch {
      // an unknown name: try the next
    }
  }
  return new TextDecoder().decode(bytes);
}

export async function fetchPage(url: string, ctx: FetchContext, lang = "de"): Promise<Page> {
  url = normaliseUrl(url);
  if (isReddit(url)) {
    const { res } = await get(redditRssUrl(url), ctx, lang, true);
    return parseRedditRss(decodePage(await pageBytes(res), res.headers.get("content-type") ?? ""), url, ctx);
  }
  const { res, at } = await get(url, ctx, lang);
  const ctype = res.headers.get("content-type") ?? "";
  if (!ctype.includes("html") && !ctype.includes("text")) {
    throw new FetchError(`Not a web page (${ctype || "unknown type"}).`, "notHtml", { type: ctype || "?" });
  }
  return parseHtml(decodePage(await pageBytes(res), ctype), at, ctx);
}
