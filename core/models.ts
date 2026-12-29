/**
 * Data shapes shared by the fetcher, the engines and the UI.
 *
 * Validation uses zod. The JSON schemas sent to the engines are built by hand in exactly
 * the shape pydantic produced, so every engine sees the same schema as before; a parity
 * test checks this against the Python output.
 */

import { z } from "zod";

export const GENDERS = ["m", "f", "n", "pl", ""] as const;
export const POLITENESS = ["casual", "polite", "honorific", "humble", ""] as const;
export const SOURCE_LANGS = ["tl", "en"] as const;
export const PIECE_KINDS = ["speech", "thought", "narration", "sfx", "sign", "caption"] as const;
export const BLOCK_KINDS = ["heading", "para", "comment", "link", "meta", "bubble"] as const;

export const Token = z.strictObject({
  t: z.string(),
  lemma: z.string(),
  reading: z.string(),
  romaji: z.string(),
  pos: z.string(),
  gender: z.enum(GENDERS),
  politeness: z.enum(POLITENESS),
  case: z.string(),
  form: z.string(),
  plural: z.string(),
  gloss: z.string(),
  notes: z.array(z.int()),
});
export type Token = z.infer<typeof Token>;

export const Sentence = z.strictObject({
  en: z.string(),
  tl: z.string(),
  tokens: z.array(Token),
});
export type Sentence = z.infer<typeof Sentence>;

function noteSchema(kinds: readonly string[]) {
  return z.strictObject({
    n: z.int(),
    kind: z.string().refine((k) => kinds.includes(k), {
      error: (issue) => `unknown note kind '${String(issue.input)}'`,
    }),
    depth: z.int(),
    anchor: z.string(),
    title: z.string(),
    body: z.string(),
  });
}
export type Note = z.infer<ReturnType<typeof noteSchema>>;

/** Read German-only annotations saved before multi-language support. */
export function upgradeV1(data: unknown): unknown {
  if (typeof data !== "object" || data === null || Array.isArray(data)) return data;
  const d = data as Record<string, unknown>;
  const sentences = d.sentences;
  if (!Array.isArray(sentences) || sentences.length === 0) return data;
  const first = sentences[0] as unknown;
  if (typeof first !== "object" || first === null || !("de" in first) || "tl" in first) {
    return data;
  }
  return {
    ...d,
    source_lang: d.source_lang === "de" ? "tl" : "en",
    sentences: sentences.map((s: Record<string, unknown>) => {
      const { de, ...rest } = s;
      return {
        ...rest,
        tl: de,
        tokens: (s.tokens as Record<string, unknown>[]).map((tok) => ({
          reading: "",
          romaji: "",
          politeness: "",
          ...tok,
        })),
      };
    }),
  };
}

/** The annotation validator for a given set of note kinds (they come from the languages). */
export function annotationSchema(kinds: readonly string[]) {
  return z.preprocess(
    upgradeV1,
    z.strictObject({
      source_lang: z.enum(SOURCE_LANGS),
      sentences: z.array(Sentence),
      notes: z.array(noteSchema(kinds)),
    }),
  );
}
export type Annotation = {
  source_lang: (typeof SOURCE_LANGS)[number];
  sentences: Sentence[];
  notes: Note[];
};

export const ImagePiece = z.strictObject({
  kind: z.enum(PIECE_KINDS),
  text: z.string(),
  speaker: z.string(),
});
export const ImageText = z.strictObject({
  title: z.string(),
  pieces: z.array(ImagePiece),
});
export type ImageText = z.infer<typeof ImageText>;

// ---------------------------------------------------------------- pages

/** Language of a page or block: a target-language code, "en", or "other". */
export type Lang = string;

export const Block = z.object({
  id: z.int(),
  kind: z.enum(BLOCK_KINDS),
  text: z.string(),
  lang: z.string(),
  href: z.string().default(""),
  meta: z.string().default(""),
  depth: z.int().default(0),
});
export type Block = z.infer<typeof Block>;
export type BlockKind = Block["kind"];

export const Page = z.object({
  url: z.string(),
  title: z.string(),
  site: z.string(),
  lang: z.string(),
  blocks: z.array(Block),
  is_index: z.boolean().default(false),
  image: z.string().default(""),
});
export type Page = z.infer<typeof Page>;

// ---------------------------------------------------------------- JSON schemas

type Json = Record<string, unknown>;
const str = (title: string): Json => ({ title, type: "string" });
const int = (title: string): Json => ({ title, type: "integer" });
const strEnum = (title: string, values: readonly string[]): Json => ({
  enum: [...values],
  title,
  type: "string",
});
const ref = (title: string, def: string): Json => ({
  items: { $ref: `#/$defs/${def}` },
  title,
  type: "array",
});
const object = (title: string, properties: Json, extra: Json = {}): Json => ({
  additionalProperties: false,
  ...extra,
  properties,
  required: Object.keys(properties),
  title,
  type: "object",
});

/** JSON schema for structured outputs (additionalProperties false everywhere). */
export function annotationJsonSchema(kinds: readonly string[]): Json {
  return {
    $defs: {
      Note: object("Note", {
        n: int("N"),
        kind: strEnum("Kind", kinds),
        depth: int("Depth"),
        anchor: str("Anchor"),
        title: str("Title"),
        body: str("Body"),
      }),
      Sentence: object("Sentence", {
        en: str("En"),
        tl: str("Tl"),
        tokens: ref("Tokens", "Token"),
      }),
      Token: object(
        "Token",
        {
          t: str("T"),
          lemma: str("Lemma"),
          reading: str("Reading"),
          romaji: str("Romaji"),
          pos: str("Pos"),
          gender: strEnum("Gender", GENDERS),
          politeness: strEnum("Politeness", POLITENESS),
          case: str("Case"),
          form: str("Form"),
          plural: str("Plural"),
          gloss: str("Gloss"),
          notes: { items: { type: "integer" }, title: "Notes", type: "array" },
        },
        { description: "One target-language word, in sentence order." },
      ),
    },
    ...object("Annotation", {
      source_lang: strEnum("Source Lang", SOURCE_LANGS),
      sentences: ref("Sentences", "Sentence"),
      notes: ref("Notes", "Note"),
    }),
  };
}

export function imageJsonSchema(): Json {
  return {
    $defs: {
      ImagePiece: object("ImagePiece", {
        kind: strEnum("Kind", PIECE_KINDS),
        text: str("Text"),
        speaker: str("Speaker"),
      }),
    },
    ...object("ImageText", { title: str("Title"), pieces: ref("Pieces", "ImagePiece") }),
  };
}

// ---------------------------------------------------------------- study mode (step 2)

/** One key point of a page, as a question the reader can answer from memory. */
export const StudyPoint = z.strictObject({
  question_tl: z.string(),
  question_en: z.string(),
  answer_tl: z.string(),
  answer_en: z.string(),
  /** The page's own sentence(s) that say it, verbatim. */
  quote: z.string(),
  block: z.int(),
  /** One of the 2–3 questions to ask before reading. */
  pretest: z.boolean(),
});
export type StudyPoint = z.infer<typeof StudyPoint>;
export const StudyPoints = z.strictObject({ points: z.array(StudyPoint) });
export type StudyPoints = z.infer<typeof StudyPoints>;

export const POINT_RESULTS = ["covered", "partly", "missed"] as const;
export const PRETEST_RESULTS = ["right", "partly", "wrong", "skipped"] as const;

/** The engine's comparison of what the reader remembered with the key points. */
export const RecallFeedback = z.strictObject({
  points: z.array(z.strictObject({ n: z.int(), result: z.enum(POINT_RESULTS), comment: z.string() })),
  pretest: z.array(z.strictObject({ n: z.int(), result: z.enum(PRETEST_RESULTS), comment: z.string() })),
  mistakes: z.array(z.strictObject({ claim: z.string(), correction: z.string(), n: z.int() })),
  language: z.array(z.strictObject({ original: z.string(), corrected: z.string(), why: z.string() })),
  summary: z.string(),
});
export type RecallFeedback = z.infer<typeof RecallFeedback>;

const bool = (title: string): Json => ({ title, type: "boolean" });

export function studyPointsJsonSchema(): Json {
  return {
    $defs: {
      StudyPoint: object("StudyPoint", {
        question_tl: str("Question Tl"),
        question_en: str("Question En"),
        answer_tl: str("Answer Tl"),
        answer_en: str("Answer En"),
        quote: str("Quote"),
        block: int("Block"),
        pretest: bool("Pretest"),
      }),
    },
    ...object("StudyPoints", { points: ref("Points", "StudyPoint") }),
  };
}

export function recallJsonSchema(): Json {
  return {
    $defs: {
      PointResult: object("PointResult", {
        n: int("N"),
        result: strEnum("Result", POINT_RESULTS),
        comment: str("Comment"),
      }),
      PretestResult: object("PretestResult", {
        n: int("N"),
        result: strEnum("Result", PRETEST_RESULTS),
        comment: str("Comment"),
      }),
      Mistake: object("Mistake", { claim: str("Claim"), correction: str("Correction"), n: int("N") }),
      LanguageFix: object("LanguageFix", { original: str("Original"), corrected: str("Corrected"), why: str("Why") }),
    },
    ...object("RecallFeedback", {
      points: ref("Points", "PointResult"),
      pretest: ref("Pretest", "PretestResult"),
      mistakes: ref("Mistakes", "Mistake"),
      language: ref("Language", "LanguageFix"),
      summary: str("Summary"),
    }),
  };
}
