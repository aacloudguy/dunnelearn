/**
 * The looks, as data. `build-tokens.ts` turns this into static/tokens.css; edit here, never
 * there. Day, Night and Sepia are DunneLens's measured sets (emir's day/night sets plus
 * DunneLens's Sepia); Paper is DunneLearn's own warm reading look. DunneLearn adds the
 * tokens it needs on top (`hl`, the lower-trust tag, the field on the band, content colours).
 *
 * Content colours (word gender, note kinds) are not written per look: `HUES` gives each
 * one its hue, and the generator finds, for every look, the shade of that hue that passes
 * the contrast gate as text, as a mark and as a dot behind a number.
 */

export type Tokens = Record<string, string>;

export interface Look {
  scheme: "light" | "dark";
  /** Names the look's primitives (--p-<family>-…). */
  family: string;
  base: Tokens;
  /** With contrast on: only what changes. */
  more: Tokens;
}

/** Brand colours, named once (DunneCorp navy, gold and steel, from emir's tokens). */
export const BRAND: Record<string, string> = {
  "#060E1C": "navy-950",
  "#0A1526": "navy-925",
  "#12233D": "navy-850",
  "#1E3A5F": "navy-700",
  "#2B4A73": "navy-650",
  "#3D5C85": "navy-600",
  "#F2C766": "gold-300",
  "#E0A93B": "gold-400",
  "#D39A2C": "gold-500",
  "#8F6312": "gold-700",
  "#1F5FA8": "steel-600",
  "#143F73": "steel-750",
  "#9CC3F5": "steel-200",
  "#B9D6FA": "steel-100",
  "#FFFFFF": "white",
};

/** The navy band, the same in every light look. */
const BAND_LIGHT: Tokens = {
  chrome: "#1E3A5F", "chrome-hover": "#2B4A73", "chrome-text": "#EAF0F7", "chrome-muted": "#B2C4DC",
  "chrome-line": "#3D5C85", "chrome-focus": "#FFFFFF", "chrome-field": "#10243F",
  "chrome-accent": "#F2C766", "chrome-err": "#FFB4A8",
  "chrome-main-top": "#F2C766", "chrome-main-bottom": "#D39A2C", "chrome-main-edge": "#8F6312", "chrome-main-text": "#060E1C",
};
const BAND_LIGHT_MORE: Tokens = {
  chrome: "#12233D", "chrome-text": "#FFFFFF", "chrome-muted": "#DEE6F0", "chrome-line": "#AAB6C9", "chrome-field": "#0A1526",
};

export const LOOKS: Record<"paper" | "day" | "night" | "sepia", Look> = {
  // DunneLearn's own: warm paper, brown-black ink, a rust accent (the reader's look since 2025).
  paper: {
    scheme: "light",
    family: "paper",
    base: {
      bg: "#FAF7F0", surface: "#FFFDF8", panel: "#F6F1E7", subtle: "#F0EADD", line: "#E2DACB", "line-strong": "#857C6C",
      ink: "#23201B", "ink-muted": "#5D574C", accent: "#8A3B12", "on-accent": "#FFFFFF", "accent-ink": "#7A3310",
      "accent-wash": "#F5E6DA", ok: "#2A6B3F", warn: "#7A5200", err: "#A8281F", "on-status": "#FFFFFF", focus: "#1A1712",
      ...BAND_LIGHT,
      "select-wash": "#F3E6D8", "select-bar": "#8A3B12", "select-ink": "#23201B",
      bw: "1px",
      "btn-main-top": "#9A4618", "btn-main-bottom": "#8A3B12", "btn-main-edge": "#5A250A", "btn-main-text": "#FFFFFF",
      "btn-main-rim": "rgba(255, 255, 255, 0.35)",
      "tile-top": "#FFFDF8", "tile-bottom": "#F7F2E8", "tile-line": "#E2DACB", edge: "#B8A888", rim: "#FFFDF8",
      drop: "rgba(35, 32, 27, 0.16)", well: "#FFFDF8", "well-in": "rgba(35, 32, 27, 0.2)",
      "shadow-sm": "0 1px 2px rgba(40, 30, 10, 0.06)", "shadow-md": "0 2px 8px rgba(40, 30, 10, 0.1)",
      "shadow-lg": "0 8px 28px rgba(40, 30, 10, 0.16)",
      hl: "#FFF1C2", "trust-ink": "#7A5200", "trust-bg": "#FBEFCF", "trust-line": "#C8A656", "on-kind": "#FFFFFF",
    },
    more: {
      bg: "#FFFDF8", panel: "#FFFDF8", line: "#6E6556", "line-strong": "#4A4339", ink: "#15130F", "ink-muted": "#3F3A32",
      accent: "#6A2B0B", "accent-ink": "#5A240A", ok: "#1D4F2D", warn: "#5A3C00", err: "#7E1D16", focus: "#15130F",
      ...BAND_LIGHT_MORE,
      "select-bar": "#6A2B0B", "select-ink": "#15130F", bw: "2px",
      "btn-main-top": "#6A2B0B", "btn-main-bottom": "#6A2B0B", "btn-main-edge": "#2E1204", "tile-line": "#4A4339", edge: "#4A4339",
      "trust-ink": "#4F3500",
    },
  },
  day: {
    scheme: "light",
    family: "slate",
    base: {
      bg: "#F6F9FC", surface: "#FFFFFF", panel: "#F2F6FB", subtle: "#E6EFF9", line: "#D6E0EC", "line-strong": "#74859B",
      ink: "#12233D", "ink-muted": "#566579", accent: "#1F5FA8", "on-accent": "#FFFFFF", "accent-ink": "#174C87",
      "accent-wash": "#E6EFF9", ok: "#0B6B4F", warn: "#6B4300", err: "#B3261E", "on-status": "#FFFFFF", focus: "#0A1526",
      ...BAND_LIGHT,
      "select-wash": "#E6EFF9", "select-bar": "#1F5FA8", "select-ink": "#12233D",
      bw: "1px",
      "btn-main-top": "#2B6BB8", "btn-main-bottom": "#1F5FA8", "btn-main-edge": "#123E73", "btn-main-text": "#FFFFFF",
      "btn-main-rim": "rgba(255, 255, 255, 0.45)",
      "tile-top": "#FFFFFF", "tile-bottom": "#F2F6FB", "tile-line": "#D6E0EC", edge: "#8FA6C4", rim: "#FFFFFF",
      drop: "rgba(18, 35, 61, 0.16)", well: "#FFFFFF", "well-in": "rgba(18, 35, 61, 0.2)",
      "shadow-sm": "0 1px 2px rgba(18, 35, 61, 0.06)", "shadow-md": "0 2px 8px rgba(18, 35, 61, 0.1)",
      "shadow-lg": "0 8px 24px rgba(18, 35, 61, 0.14)",
      hl: "#FDF1C4", "trust-ink": "#6B4300", "trust-bg": "#FCEFD2", "trust-line": "#C9A24A", "on-kind": "#FFFFFF",
    },
    more: {
      bg: "#FFFFFF", panel: "#FFFFFF", line: "#5B6B82", "line-strong": "#2C3A4F", ink: "#0A1526", "ink-muted": "#36455B",
      accent: "#143F73", "accent-ink": "#143F73", ok: "#064D38", warn: "#4A2E00", err: "#8C1A14", focus: "#0A1526",
      ...BAND_LIGHT_MORE,
      "select-wash": "#D6E4F5", "select-bar": "#143F73", "select-ink": "#0A1526", bw: "2px",
      "btn-main-top": "#143F73", "btn-main-bottom": "#143F73", "btn-main-edge": "#0A1526", "tile-line": "#2C3A4F", edge: "#2C3A4F",
      "trust-ink": "#4A2E00",
    },
  },
  night: {
    scheme: "dark",
    family: "navy",
    base: {
      bg: "#060E1C", surface: "#0C182B", panel: "#0F1C31", subtle: "#13223A", line: "#1E2D47", "line-strong": "#6B7C99",
      ink: "#F2F4F8", "ink-muted": "#93A1B8", accent: "#9CC3F5", "on-accent": "#060E1C", "accent-ink": "#B9D6FA",
      "accent-wash": "#13223A", ok: "#5FD0A6", warn: "#F4CF85", err: "#FF8A80", "on-status": "#060E1C", focus: "#F2F4F8",
      chrome: "#0F1C31", "chrome-hover": "#1B2C48", "chrome-text": "#F2F4F8", "chrome-muted": "#A0AEC4", "chrome-line": "#2A3C5A",
      "chrome-focus": "#F2F4F8", "chrome-field": "#060E1C", "chrome-accent": "#F2C766", "chrome-err": "#FF8A80",
      "chrome-main-top": "#F2C766", "chrome-main-bottom": "#D39A2C", "chrome-main-edge": "#8F6312", "chrome-main-text": "#060E1C",
      "select-wash": "#182A46", "select-bar": "#E0A93B", "select-ink": "#F2F4F8",
      bw: "1px",
      "btn-main-top": "#F2C766", "btn-main-bottom": "#D39A2C", "btn-main-edge": "#8F6312", "btn-main-text": "#060E1C",
      "btn-main-rim": "rgba(255, 255, 255, 0.6)",
      "tile-top": "#16263F", "tile-bottom": "#12203A", "tile-line": "transparent", edge: "#134074",
      rim: "rgba(156, 195, 245, 0.38)", drop: "rgba(0, 0, 0, 0.45)", well: "#030812", "well-in": "rgba(0, 0, 0, 0.7)",
      "shadow-sm": "0 1px 2px rgba(0, 0, 0, 0.35)", "shadow-md": "0 2px 8px rgba(0, 0, 0, 0.4)",
      "shadow-lg": "0 8px 24px rgba(0, 0, 0, 0.5)",
      hl: "#3A3216", "trust-ink": "#F4CF85", "trust-bg": "#3A2C0D", "trust-line": "#A07C1C", "on-kind": "#060E1C",
    },
    more: {
      line: "#6B7C99", "line-strong": "#AAB6C9", ink: "#FFFFFF", "ink-muted": "#C5CEDD", accent: "#B9D6FA", "accent-ink": "#FFFFFF",
      ok: "#7FE0BB", warn: "#FFE2A6", err: "#FFB0A8", focus: "#FFFFFF", "chrome-text": "#FFFFFF", "chrome-muted": "#D6DEEA",
      "chrome-line": "#AAB6C9", "chrome-focus": "#FFFFFF", "select-bar": "#F2C766", "select-ink": "#FFFFFF", bw: "2px",
      "tile-line": "#AAB6C9", edge: "#3D6FB0", "trust-ink": "#FFE2A6",
    },
  },
  sepia: {
    scheme: "light",
    family: "sepia",
    base: {
      bg: "#F4ECD8", surface: "#FBF6EA", panel: "#F8F1E1", subtle: "#EADFC6", line: "#DCCDAE", "line-strong": "#8A7559",
      ink: "#3A2A1A", "ink-muted": "#66523C", accent: "#7A4A1F", "on-accent": "#FFFFFF", "accent-ink": "#693E18",
      "accent-wash": "#EADFC6", ok: "#3A6226", warn: "#784E00", err: "#962A1A", "on-status": "#FFFFFF", focus: "#241A0F",
      ...BAND_LIGHT,
      "select-wash": "#F0E4CA", "select-bar": "#7A4A1F", "select-ink": "#3A2A1A",
      bw: "1px",
      "btn-main-top": "#8C5A2E", "btn-main-bottom": "#7A4A1F", "btn-main-edge": "#4E2E12", "btn-main-text": "#FFFFFF",
      "btn-main-rim": "rgba(255, 255, 255, 0.35)",
      "tile-top": "#FFFBF2", "tile-bottom": "#F6EEDC", "tile-line": "#DCCDAE", edge: "#B39C78", rim: "#FFFBF2",
      drop: "rgba(58, 42, 26, 0.16)", well: "#FFFBF2", "well-in": "rgba(58, 42, 26, 0.2)",
      "shadow-sm": "0 1px 2px rgba(58, 42, 26, 0.06)", "shadow-md": "0 2px 8px rgba(58, 42, 26, 0.1)",
      "shadow-lg": "0 8px 24px rgba(58, 42, 26, 0.14)",
      hl: "#F3DFA6", "trust-ink": "#784E00", "trust-bg": "#F0E0BA", "trust-line": "#B39C78", "on-kind": "#FFFFFF",
    },
    more: {
      bg: "#FBF6EA", panel: "#FBF6EA", line: "#6A5640", "line-strong": "#4A3A28", ink: "#241A0F", "ink-muted": "#4A3A28",
      accent: "#5A3412", "accent-ink": "#4A2A0E", ok: "#2C4F1C", warn: "#5A3C00", err: "#7E2012", focus: "#241A0F",
      ...BAND_LIGHT_MORE,
      "select-bar": "#5A3412", "select-ink": "#241A0F", bw: "2px",
      "btn-main-top": "#5A3412", "btn-main-bottom": "#5A3412", "btn-main-edge": "#241A0F", "tile-line": "#4A3A28", edge: "#4A3A28",
      "trust-ink": "#5A3C00",
    },
  },
};

/**
 * Hues of the content colours: word gender (`m f n pl`) and the note kinds (`k-<kind>`).
 * A new note kind needs a hue here (a test checks), chosen to stay apart from its neighbours.
 */
export const HUES: Record<string, string> = {
  m: "#2E64B0", f: "#B8322A", n: "#2A8A52", pl: "#8A5BB5",
  "k-grammar": "#2E64B0", "k-word_order": "#2E64B0", "k-case": "#4A55A8", "k-etymology": "#8A5A12",
  "k-false_friend": "#C0392B", "k-register": "#7A4FA0", "k-business": "#0F7D74", "k-idiom": "#B0671B",
  "k-compound": "#6B7A12", "k-regional": "#2A8A52", "k-culture": "#A0466E", "k-spelling": "#5D574C",
  "k-pronunciation": "#5D574C",
  // English
  "k-phrasal_verb": "#00838F",
  // French / Spanish
  "k-agreement": "#5C6BC0", "k-subjunctive": "#AD1457", "k-liaison": "#00897B", "k-ser_estar": "#E65100",
  // Japanese: distinct hues, so each note's dot is easy to match to its words
  "k-kanji": "#C62828", "k-particle": "#00838F", "k-conjugation": "#6A1B9A", "k-keigo": "#283593",
  "k-counter": "#6D4C41", "k-onomatopoeia": "#C49000", "k-character_voice": "#EF6C00", "k-slang": "#2E7D32",
  // Japanese politeness underlines
  "pol-polite": "#2E64B0", "pol-honorific": "#8A5BB5", "pol-humble": "#C07A12",
  // The learning dashboard's series (study mode): fitted like the rest, so a bar or a line
  // passes as text (well above the 3:1 graphics need). Never the only cue: every chart has
  // labels and a table.
  "chart-1": "#1F5FA8", "chart-2": "#C07A12", "chart-3": "#2A8A52", "chart-4": "#B8322A", "chart-5": "#7A4FA0",
};

/**
 * The small flag badges beside a page's original language: artwork, the same in every
 * look (like book covers in DunneLens). Their letters sit on a halo, not on the flag.
 */
export const FLAGS: Record<string, string> = {
  "flag-de-1": "#222222", "flag-de-2": "#C8102E", "flag-de-3": "#E8B200",
  "flag-fr-1": "#0055A4", "flag-fr-2": "#FFFFFF", "flag-fr-3": "#EF4135",
  "flag-es-1": "#AA151B", "flag-es-2": "#F1BF00",
  "flag-ja-1": "#BC002D", "flag-ja-2": "#FFFFFF",
  "flag-ink-dark": "#222222", "flag-ink-light": "#FFFFFF", "flag-halo-dark": "#000000", "flag-halo-light": "#FFFFFF",
};

/** Content colours pass as text on every ground; tuned above the bar, as the standard asks. */
export const CONTENT_TARGET = { normal: 5.5, more: 7.5 };
/** Grounds a content colour may sit on. */
export const GROUNDS = ["bg", "surface", "panel", "subtle"] as const;
