/**
 * The languages DunneLearn can teach.
 *
 * Each language is a folder `languages/<code>/` with `language.toml` and `prompt.md`.
 * Python loads them when the module is imported; here they are loaded once, through the
 * platform's files, into a `Catalog` that the rest of the core is given.
 */

import { parse as parseToml } from "smol-toml";

import { type Files, joinPath } from "./platform.ts";

export const LEVELS = ["beginner", "intermediate", "returning", "advanced"] as const;
export type Level = (typeof LEVELS)[number];
const COLOURS = ["gender", "politeness", "none"] as const;
const SCRIPTS = ["latin", "cjk"] as const;

/** Margin-note kinds every language may use; each language.toml can add its own. */
export const CORE_NOTE_KINDS: readonly string[] = [
  "grammar",
  "word_order",
  "case",
  "etymology",
  "false_friend",
  "register",
  "business",
  "idiom",
  "compound",
  "regional",
  "culture",
  "spelling",
  "pronunciation",
];

export class LanguageError extends Error {}

export interface Language {
  code: string;
  name: string;
  native: string;
  speech: string;
  voices: string[];
  colour: (typeof COLOURS)[number];
  script: (typeof SCRIPTS)[number];
  ruby: boolean;
  detect_chars: string;
  note_kinds: Record<string, string>;
  order: number;
  dir: "ltr";
}

export const LEVEL_BRIEF: Record<Level, string> = {
  beginner:
    "Beginner: knows very little of the language. Keep notes short, plain and friendly. " +
    "Explain basic grammar when it appears and define any grammar term you use. Most notes " +
    "should be depth 1 or 2.",
  intermediate:
    "Intermediate: knows the core grammar but has a limited vocabulary. Focus on useful " +
    "words, common patterns and anything that would trip them up.",
  returning:
    "Returning: learned the language years or decades ago. The grammar mostly comes back; " +
    "the vocabulary does not. Flag spelling, words and usage that have changed since then, " +
    "newer loanwords, and false friends.",
  advanced:
    "Advanced: reads comfortably. Skip the basics. Focus on nuance, register, idiom, " +
    "etymology and cultural context.",
};

export function isLevel(value: unknown): value is Level {
  return typeof value === "string" && (LEVELS as readonly string[]).includes(value);
}

async function loadOne(files: Files, folder: string, name: string): Promise<Language> {
  const where = joinPath(folder, "language.toml");
  let raw: Record<string, unknown>;
  try {
    raw = parseToml(await files.readText(where)) as Record<string, unknown>;
  } catch (exc) {
    throw new LanguageError(`${where}: ${(exc as Error).message}`);
  }
  if (!(await files.exists(joinPath(folder, "prompt.md")))) {
    throw new LanguageError(`${folder}: prompt.md is missing`);
  }
  const text = (key: string, fallback?: string): string => {
    const value = key in raw ? raw[key] : fallback;
    if (typeof value !== "string" || (fallback === undefined && !value)) {
      throw new LanguageError(`${where}: '${key}' must be a non-empty string`);
    }
    return value;
  };
  const code = text("code");
  if (code !== name) {
    throw new LanguageError(`${where}: code '${code}' does not match its folder '${name}'`);
  }
  if (text("dir", "ltr") !== "ltr") {
    throw new LanguageError(`${where}: only left-to-right languages are supported (dir = 'ltr')`);
  }
  const colour = text("colour");
  if (!(COLOURS as readonly string[]).includes(colour)) {
    throw new LanguageError(`${where}: colour must be one of ${COLOURS.join(", ")}`);
  }
  const script = text("script", "latin");
  if (!(SCRIPTS as readonly string[]).includes(script)) {
    throw new LanguageError(`${where}: script must be one of ${SCRIPTS.join(", ")}`);
  }
  const voices = raw.voices ?? [];
  const kinds = raw.note_kinds ?? {};
  if (!Array.isArray(voices) || !voices.every((v) => typeof v === "string")) {
    throw new LanguageError(`${where}: voices must be a list of names`);
  }
  if (
    typeof kinds !== "object" ||
    kinds === null ||
    Array.isArray(kinds) ||
    !Object.values(kinds).every((v) => typeof v === "string")
  ) {
    throw new LanguageError(`${where}: [note_kinds] must map each kind to its label`);
  }
  return {
    code,
    name: text("name"),
    native: text("native"),
    speech: text("speech"),
    voices: voices as string[],
    colour: colour as Language["colour"],
    script: script as Language["script"],
    ruby: Boolean(raw.ruby ?? false),
    detect_chars: text("detect_chars", ""),
    note_kinds: { ...(kinds as Record<string, string>) },
    order: Math.trunc(Number(raw.order ?? 100)),
    dir: "ltr",
  };
}

/** Every language folder under `root`, by code, in picker order (then by code). */
export async function discover(files: Files, root: string): Promise<Map<string, Language>> {
  const names = (await files.listDirs(root)).filter((n) => !n.startsWith(".") && !n.startsWith("_"));
  const langs = await Promise.all(names.map((n) => loadOne(files, joinPath(root, n), n)));
  langs.sort((a, b) => a.order - b.order || (a.code < b.code ? -1 : a.code > b.code ? 1 : 0));
  if (langs.length === 0) throw new LanguageError(`no languages found in ${root}`);
  return new Map(langs.map((l) => [l.code, l]));
}

export const STUDY_TASKS = ["questions", "recall"] as const;
export type StudyTask = (typeof STUDY_TASKS)[number];

/**
 * The languages a reader can choose as their own: the translation column, glosses, notes
 * and study mode are written in it. Left-to-right only, like the languages to learn. The
 * interface shows each by its name in the interface language; the prompts use these names.
 */
export const OWN_LANGUAGES: Readonly<Record<string, string>> = {
  en: "English", de: "German", fr: "French", es: "Spanish", ja: "Japanese", it: "Italian",
  pt: "Portuguese", nl: "Dutch", pl: "Polish", cs: "Czech", sv: "Swedish", da: "Danish",
  no: "Norwegian", fi: "Finnish", ru: "Russian", uk: "Ukrainian", tr: "Turkish", el: "Greek",
  hu: "Hungarian", ro: "Romanian", zh: "Chinese", ko: "Korean", vi: "Vietnamese",
  id: "Indonesian", hi: "Hindi",
};
export const isOwnLanguage = (code: unknown): code is string =>
  typeof code === "string" && Object.hasOwn(OWN_LANGUAGES, code);

/**
 * Fill a prompt's reader placeholders. With English the result is exactly the prompt as it
 * was before readers had a choice, so saved annotations and their cache keys stay valid.
 */
export function fillReader(prompt: string, own: string, target: string): string {
  const reader = OWN_LANGUAGES[own] ?? "English";
  const english = reader === "English";
  const article = /^[AEIO]/.test(reader) ? "an" : "a";
  const readerNote = english
    ? ""
    : ` The reader's own language is ${reader}: everything this prompt calls ${reader} goes in the fields named "en" (and "…_en"), even though their names say English. Write everything meant for the reader in ${reader}: glosses, the \`form\` and \`case\` descriptions, note titles and bodies, questions, answers, comments, corrections and summaries. Where this prompt gives English examples for such fields (like "3sg pres" or "past simple of 'run'"), write the same in ${reader}. Only quotations and examples in the language being learned stay in it.`;
  // English's own section is written for any reader already.
  const langNote = english || target === "English"
    ? ""
    : `\n\n(This section was written for English speakers. Where it compares ${target} with English, such as false friends and look-alike words, compare it with ${reader} instead, and leave out what only matters to an English speaker.)`;
  return prompt
    .replaceAll("{READER_A}", `${article} ${reader}`)
    .replaceAll("{READER_NOTE}", readerNote)
    .replaceAll("{LANG_NOTE}", langNote)
    // Where a model would otherwise copy the page's language (the recall's corrections).
    .replaceAll("{IN_READER}", english ? "" : `, in ${reader}`)
    .replaceAll("{READER}", reader);
}

/** Every note kind the annotator may use: the shared ones, then each language's own. */
export function noteKinds(languages: Map<string, Language>): string[] {
  const kinds = [...CORE_NOTE_KINDS];
  for (const lang of languages.values()) {
    for (const k of Object.keys(lang.note_kinds)) if (!kinds.includes(k)) kinds.push(k);
  }
  return kinds;
}

/** The languages plus the prompt texts, loaded once. */
export class Catalog {
  readonly languages: Map<string, Language>;
  readonly imagePrompt: string;
  readonly noteKinds: string[];
  /** Study mode's prompts (prompts/study-*.md); "" where a copy has none. */
  readonly studyPrompts: Readonly<Record<StudyTask, string>>;
  private readonly corePrompt: string;
  private readonly langPrompts: Map<string, string>;

  constructor(
    languages: Map<string, Language>,
    corePrompt: string,
    langPrompts: Map<string, string>,
    imagePrompt: string,
    studyPrompts: Partial<Record<StudyTask, string>> = {},
  ) {
    this.languages = languages;
    this.corePrompt = corePrompt;
    this.langPrompts = langPrompts;
    this.imagePrompt = imagePrompt;
    this.studyPrompts = { questions: studyPrompts.questions ?? "", recall: studyPrompts.recall ?? "" };
    this.noteKinds = noteKinds(languages);
  }

  /** `root` holds `languages/` and `prompts/` (the repository, or the app's resources). */
  static async load(files: Files, root: string): Promise<Catalog> {
    const langsDir = joinPath(root, "languages");
    const prompts = joinPath(root, "prompts");
    const languages = await discover(files, langsDir);
    const langPrompts = new Map<string, string>();
    for (const code of languages.keys()) {
      langPrompts.set(code, await files.readText(joinPath(langsDir, code, "prompt.md")));
    }
    const study: Partial<Record<StudyTask, string>> = {};
    for (const task of STUDY_TASKS) {
      const path = joinPath(prompts, `study-${task}.md`);
      if (await files.exists(path)) study[task] = await files.readText(path);
    }
    return new Catalog(
      languages,
      await files.readText(joinPath(prompts, "core.md")),
      langPrompts,
      await files.readText(joinPath(prompts, "image.md")),
      study,
    );
  }

  language(code: string): Language {
    const lang = this.languages.get(code);
    if (!lang) throw new RangeError(`unsupported language '${code}'`);
    return lang;
  }

  has(code: unknown): code is string {
    return typeof code === "string" && this.languages.has(code);
  }

  /** A study-mode system prompt for one target language ("" if this copy has none). */
  studyPrompt(task: StudyTask, code: string, own = "en"): string {
    const lang = this.language(code);
    const filled = this.studyPrompts[task].replaceAll("{LANG}", lang.name).replaceAll("{NATIVE}", lang.native);
    return fillReader(filled, own, lang.name);
  }

  /** The fixed (cacheable) system prompt for annotating into one target language. */
  systemPrompt(code: string, own = "en"): string {
    const lang = this.language(code);
    const core = this.corePrompt.replaceAll("{LANG}", lang.name).replaceAll("{NATIVE}", lang.native);
    return `${fillReader(core, own, lang.name)}\n\n${this.langPrompts.get(code) ?? ""}`;
  }

  /** The image transcription prompt, with its title in the reader's language. */
  imagePromptFor(own = "en"): string {
    return fillReader(this.imagePrompt, own, "");
  }
}
