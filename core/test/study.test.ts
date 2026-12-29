// Study mode: snapshots, answer checking, FSRS scheduling, sessions, the dashboard and the API.
import { Rating } from "ts-fsrs";
import { describe, expect, test } from "vitest";

import { Api, HttpError } from "../api.ts";
import { UsageLimitError } from "../engines/index.ts";
import { Router } from "../router.ts";
import { dispatch } from "../routes.ts";
import {
  type CardPayload, CardError, checkAnswer, DEFAULT_STUDY, interleave, LEECH_LAPSES, normalise, snapshot, Study,
} from "../study.ts";
import { catalog, enginesOf, ROOT, sampleAnnotation, StubEngine, testContext } from "./helpers.ts";

const TEXT = "Wir unterschreiben morgen den Vertrag.";
const DAY = 86400 * 1000;

/** A clock the test can move. */
function clock(start = new Date(2026, 0, 5, 9, 0, 0)) {
  let now = start.getTime();
  return {
    now: () => new Date(now),
    advance: (ms: number) => {
      now += ms;
    },
  };
}

async function makeStudy() {
  const ctx = await testContext();
  const c = clock();
  return { study: new Study(ctx.store, ctx.catalog, c.now), store: ctx.store, clock: c };
}

async function makeApi() {
  const ctx = await testContext();
  const engine = new StubEngine("claude", await sampleAnnotation());
  const c = clock();
  const api = await Api.create({
    platform: ctx.platform, root: ROOT, settings: ctx.settings, store: ctx.store, clock: c.now,
    router: (x) => new Router(x, enginesOf(engine, new StubEngine("gemini", new UsageLimitError("x")))),
  });
  await api.annotate({ text: TEXT, lang: "de" });
  return { api, clock: c };
}

const status = async (p: Promise<unknown>) => {
  try {
    await p;
    return 200;
  } catch (exc) {
    if (exc instanceof HttpError) return exc.status;
    throw exc;
  }
};

const PAGE = { url: "https://example.de/a", title: "A" };

// ---------------------------------------------------------------- snapshots

test("snapshots take the word or the note from the annotation", async () => {
  const ann = await sampleAnnotation();
  const word = snapshot(ann, "say", { s: 0, t: 4, block: 3 });
  expect(word.lemma).toBe("der Vertrag");
  expect(word.payload.token).toMatchObject({ t: "Vertrag", gender: "m", gloss: expect.any(String) });
  expect(word.payload.sentence.tl).toBe(TEXT);
  expect(word.payload.block).toBe(3);
  const why = snapshot(ann, "why", { n: 1 });
  expect(why.lemma).toBe("unterschreiben");
  expect(why.payload.note).toMatchObject({ kind: "grammar", title: "Present tense for the future" });
  expect(() => snapshot(ann, "cloze", { s: 0, t: 99 })).toThrow(CardError);
  expect(() => snapshot(ann, "why", { n: 9 })).toThrow(CardError);
  expect(() => snapshot(ann, "point", { s: 0, t: 0 })).toThrow(CardError);
});

// ---------------------------------------------------------------- checking answers

describe("checking answers", () => {
  const payload = (t: string, lemma: string, extra: Partial<CardPayload["token"]> = {}): CardPayload => ({
    sentence: { tl: `… ${t} …`, en: "…" },
    token: { t, lemma, reading: "", gloss: "", gender: "", pos: "noun", form: "", case: "", ...extra },
  });

  test("German say cards want the article: missing is almost, another gender is wrong", async () => {
    const c = await catalog();
    const card = { kind: "say", lang: "de" };
    const p = payload("Vertrag", "der Vertrag", { gender: "m" });
    expect(checkAnswer(card, p, "der Vertrag", c)).toMatchObject({ verdict: "right", suggested: Rating.Good });
    expect(checkAnswer(card, p, " Der Vertrag. ", c).verdict).toBe("right");
    expect(checkAnswer(card, p, "Vertrag", c)).toMatchObject({ verdict: "almost", reason: "article", suggested: Rating.Hard });
    expect(checkAnswer(card, p, "die Vertrag", c)).toMatchObject({ verdict: "wrong", reason: "gender", suggested: Rating.Again });
    expect(checkAnswer(card, p, "der vertrag", c)).toMatchObject({ verdict: "almost", reason: "capital" });
    expect(checkAnswer(card, p, "der Vertrg", c)).toMatchObject({ verdict: "almost", reason: "typo" });
    expect(checkAnswer(card, p, "das Abkommen", c).verdict).toBe("wrong");
    expect(checkAnswer(card, p, "", c).verdict).toBe("wrong");
  });

  test("cloze cards want the form in the sentence; accents and one-letter slips are almost", async () => {
    const c = await catalog();
    const card = { kind: "cloze", lang: "fr" };
    const p = payload("réunions", "la réunion (f)");
    expect(checkAnswer(card, p, "réunions", c).verdict).toBe("right");
    expect(checkAnswer(card, p, "reunions", c)).toMatchObject({ verdict: "almost", reason: "accent" });
    expect(checkAnswer(card, p, "réunion", c)).toMatchObject({ verdict: "almost", reason: "typo" });
    expect(checkAnswer(card, p, "Réunions", c).verdict).toBe("right");
  });

  test("French gender tags and l' are handled", async () => {
    const c = await catalog();
    const card = { kind: "say", lang: "fr" };
    const p = payload("hôpital", "l'hôpital (m)");
    expect(checkAnswer(card, p, "l'hôpital", c)).toMatchObject({ verdict: "right", expected: "l'hôpital" });
    expect(checkAnswer(card, p, "l’hôpital", c).verdict).toBe("right");
    expect(checkAnswer(card, p, "hôpital", c)).toMatchObject({ verdict: "almost", reason: "article" });
  });

  test("Japanese accepts kanji or the kana reading, but has no near misses", async () => {
    const c = await catalog();
    const card = { kind: "cloze", lang: "ja" };
    const p = payload("食べた", "食べる", { reading: "たべた", pos: "verb" });
    expect(checkAnswer(card, p, "食べた", c).verdict).toBe("right");
    expect(checkAnswer(card, p, "たべた", c)).toMatchObject({ verdict: "right", reason: "reading" });
    expect(checkAnswer(card, p, "タベタ", c).verdict).toBe("right");
    expect(checkAnswer(card, p, "たべだ", c).verdict).toBe("wrong");
  });

  test("why cards are rated by the reader", async () => {
    const c = await catalog();
    const p: CardPayload = { sentence: { tl: "x", en: "x" }, note: { n: 1, kind: "grammar", anchor: "a", title: "T", body: "B" } };
    expect(checkAnswer({ kind: "why", lang: "de" }, p, "because", c)).toMatchObject({ verdict: "self", expected: "B" });
  });

  test("normalise trims edge punctuation and unifies apostrophes", () => {
    expect(normalise("  «l’heure»  ")).toBe("l'heure");
    expect(normalise("「食べた」。")).toBe("食べた");
  });
});

// ---------------------------------------------------------------- interleaving

test("interleaving never puts two cards from one sentence side by side when it can help it", () => {
  const c = (kind: string, sentence: string, page = "p") => ({ kind, sentence, page_url: page });
  const order = interleave([c("cloze", "A"), c("cloze", "A"), c("say", "A"), c("cloze", "B"), c("why", "C", "q")]);
  for (let i = 1; i < order.length; i++) {
    const same = order[i]!.sentence === order[i - 1]!.sentence;
    // Three cards share sentence A, so with five cards no two of them need to touch.
    expect(same).toBe(false);
  }
  expect(order).toHaveLength(5);
});

// ---------------------------------------------------------------- scheduling

describe("scheduling", () => {
  test("settings default to off, and are checked", async () => {
    const { study } = await makeStudy();
    expect(await study.settings()).toEqual(DEFAULT_STUDY);
    expect((await study.saveSettings({ enabled: true, minutes: 5 })).minutes).toBe(5);
    expect((await study.settings()).enabled).toBe(true);
    await expect(study.saveSettings({ minutes: 7 })).rejects.toThrow();
    await expect(study.saveSettings({ retention: 0.99 })).rejects.toThrow();
    await expect(study.saveSettings({ nonsense: 1 })).rejects.toThrow();
  });

  test("a new card is due at once, Good moves it on, and it comes back later", async () => {
    const { study, clock } = await makeStudy();
    const ann = await sampleAnnotation();
    const card = await study.add("de", "say", ann, { s: 0, t: 4 }, PAGE);
    expect(card.state).toBe(0);
    expect((await study.dueCount("de")).due).toBe(1);
    // Adding the same word from the same page again gives the same card.
    expect((await study.add("de", "say", ann, { s: 0, t: 4 }, PAGE)).id).toBe(card.id);

    const check = await study.check(card.id, "der Vertrag");
    expect(check.verdict).toBe("right");
    // Each rating's interval is longer than the one before it.
    const iv = [1, 2, 3, 4].map((g) => check.intervals[g]!);
    expect(iv[0]! <= iv[1]! && iv[1]! <= iv[2]! && iv[2]! < iv[3]!).toBe(true);

    await study.answer(card.id, Rating.Easy, "right", 4000);
    expect((await study.dueCount("de")).due).toBe(0);
    clock.advance(60 * DAY);
    expect((await study.dueCount("de")).due).toBe(1);
  });

  test("important cards come back sooner than ordinary ones", async () => {
    const { study, clock } = await makeStudy();
    const ann = await sampleAnnotation();
    const plain = await study.add("de", "say", ann, { s: 0, t: 4 }, PAGE);
    const vip = await study.add("de", "cloze", ann, { s: 0, t: 1 }, PAGE, true);
    expect(vip.important).toBe(true);
    // Same history for both: Good, then Good a few days later.
    for (const id of [plain.id, vip.id]) await study.answer(id, Rating.Good);
    clock.advance(3 * DAY);
    const a = await study.answer(plain.id, Rating.Good);
    const b = await study.answer(vip.id, Rating.Good);
    expect(b.due).toBeLessThan(a.due);
  });

  test("a card becomes a leech after enough lapses, once", async () => {
    const { study, clock } = await makeStudy();
    const card = await study.add("de", "say", await sampleAnnotation(), { s: 0, t: 4 }, PAGE);
    await study.answer(card.id, Rating.Good);
    let leechFlags = 0;
    for (let i = 0; i < LEECH_LAPSES + 2; i++) {
      clock.advance(10 * DAY);
      await study.answer(card.id, Rating.Good); // back into review
      clock.advance(10 * DAY);
      if ((await study.answer(card.id, Rating.Again)).leech) leechFlags++;
    }
    expect(leechFlags).toBe(1);
    expect((await study.list("de"))[0]!.leech).toBe(true);
  });

  test("sessions cap new cards per day and offer struggling cards for spare time", async () => {
    const { study, clock } = await makeStudy();
    const ann = await sampleAnnotation();
    await study.saveSettings({ new_per_day: 2 });
    const cards = [
      await study.add("de", "say", ann, { s: 0, t: 4 }, PAGE),
      await study.add("de", "cloze", ann, { s: 0, t: 1 }, PAGE),
      await study.add("de", "cloze", ann, { s: 0, t: 2 }, PAGE),
      await study.add("de", "why", ann, { n: 1 }, PAGE),
    ];
    let session = await study.session("de");
    expect(session.cards).toHaveLength(2);
    for (const c of session.cards) await study.answer(c.id, Rating.Good);
    // Today's allowance is used up.
    expect((await study.session("de")).cards.filter((c) => c.state === 0)).toHaveLength(0);

    // Tomorrow: two more new ones, and the struggler shows up as spare-time practice.
    clock.advance(DAY);
    const struggler = session.cards[0]!;
    for (let i = 0; i < 3; i++) {
      clock.advance(5 * DAY);
      await study.answer(struggler.id, Rating.Good);
      await study.answer(struggler.id, Rating.Again);
      await study.answer(struggler.id, Rating.Good);
    }
    session = await study.session("de");
    expect(session.cards.some((c) => c.state === 0)).toBe(true);
    const due = new Set(session.cards.map((c) => c.id));
    expect(session.extra.every((c) => !due.has(c.id))).toBe(true);
    expect(cards).toHaveLength(4);
  });

  test("known and ignored cards leave sessions; ignored words are no longer offered", async () => {
    const { study } = await makeStudy();
    const ann = await sampleAnnotation();
    const a = await study.add("de", "say", ann, { s: 0, t: 4 }, PAGE);
    const b = await study.add("de", "cloze", ann, { s: 0, t: 1 }, PAGE);
    await study.update(a.id, { status: "known" });
    await study.update(b.id, { status: "ignored" });
    expect((await study.session("de")).cards).toHaveLength(0);
    expect(await study.candidates("de", ["unterschreiben", "morgen", "der Vertrag", "morgen"])).toEqual(["morgen"]);
    // Starring an ignored word again is an explicit choice: it's offered again afterwards.
    expect((await study.add("de", "cloze", ann, { s: 0, t: 1 }, PAGE)).status).toBe("active");
    expect((await study.session("de")).cards.map((c) => c.id)).toEqual([b.id]);
    // A card that is active already keeps its schedule.
    await study.answer(b.id, Rating.Good);
    const before = (await study.progress("de")).totals.reviews;
    const again = await study.add("de", "cloze", ann, { s: 0, t: 1 }, PAGE);
    expect([again.id, again.status, (await study.progress("de")).totals.reviews]).toEqual([b.id, "active", before]);
  });
});

// ---------------------------------------------------------------- dashboard

test("progress: counts, activity, streak, forecast, and early-days flags", async () => {
  const { study, clock } = await makeStudy();
  const ann = await sampleAnnotation();
  const card = await study.add("de", "say", ann, { s: 0, t: 4 }, PAGE);
  await study.add("de", "why", ann, { n: 1 }, PAGE);
  await study.answer(card.id, Rating.Good, "right", 5000);
  clock.advance(DAY);
  await study.answer(card.id, Rating.Good, "right", 3000);

  const p = await study.progress("de");
  expect(p.counts.new).toBe(1);
  expect(p.totals.reviews).toBe(2);
  expect(p.days).toHaveLength(2);
  expect(p.streak.current).toBe(2);
  expect(p.today.reviews).toBe(1);
  expect(p.forecast).toHaveLength(30);
  expect(p.retention.weeks).toHaveLength(12);
  expect(p.growth.at(-1)?.cards).toBe(2);
  expect(p.reliable).toEqual({ retention: false, calibration: false });
  expect(p.hardest.map((c) => c.id)).toEqual([card.id]);
});

// ---------------------------------------------------------------- API

describe("API", () => {
  test("star, list, review and update through the routes", async () => {
    const { api } = await makeApi();
    const added = await dispatch(api, "POST", "/api/cards", { lang: "de", kind: "say", text: TEXT, s: 0, t: 4, url: PAGE.url, title: "A" });
    expect(added.status).toBe(200);
    const { card } = added.data as { card: { id: number; lemma: string } };
    expect(card.lemma).toBe("der Vertrag");
    expect((await api.state()).study).toMatchObject({ enabled: false, due: 1 });

    const session = await dispatch(api, "GET", "/api/study/session?lang=de&minutes=5");
    expect((session.data as { cards: unknown[] }).cards).toHaveLength(1);
    const check = await dispatch(api, "POST", "/api/study/check", { id: card.id, typed: "Vertrag" });
    expect(check.data).toMatchObject({ verdict: "almost", reason: "article" });
    const answer = await dispatch(api, "POST", "/api/study/answer", { id: card.id, rating: 2, verdict: "almost", duration_ms: 3000 });
    expect(answer.status).toBe(200);

    const upd = await dispatch(api, "POST", "/api/cards/update", { id: card.id, important: true });
    expect((upd.data as { card: { important: boolean } }).card.important).toBe(true);
    const list = await dispatch(api, "GET", "/api/cards?lang=de");
    expect((list.data as { cards: unknown[] }).cards).toHaveLength(1);
    const prog = await dispatch(api, "GET", "/api/study/progress?lang=de");
    expect((prog.data as { totals: { reviews: number } }).totals.reviews).toBe(1);

    const settings = await api.settings({ study: { enabled: true, minutes: 15 } });
    expect(settings.study).toMatchObject({ enabled: true, minutes: 15 });
  });

  test("bad requests are 422s", async () => {
    const { api } = await makeApi();
    const base = { lang: "de", text: TEXT, s: 0 };
    expect(await status(api.addCard({ ...base, kind: "say", t: 42 }))).toBe(422);
    expect(await status(api.addCard({ ...base, kind: "point", t: 1 }))).toBe(422);
    expect(await status(api.addCard({ ...base, kind: "say", t: "1" }))).toBe(422);
    expect(await status(api.addCard({ lang: "de", kind: "say", text: "Nicht annotiert.", s: 0, t: 0 }))).toBe(422);
    expect(await status(api.updateCard({ id: 999, status: "known" }))).toBe(422);
    expect(await status(api.updateCard({ id: 1, status: "forgotten" }))).toBe(422);
    expect(await status(api.answer({ id: 1, rating: 5 }))).toBe(422);
    expect(await status(api.session("de", "7"))).toBe(422);
    expect(await status(api.settings({ study: { minutes: 7 } }))).toBe(422);
    expect(await status(api.settings({ study: "on" }))).toBe(422);
    expect(await status(api.candidates({ lang: "de", lemmas: [1] }))).toBe(422);
  });
});
