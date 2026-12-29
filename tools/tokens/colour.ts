/**
 * Colour maths for the token generator and the contrast gate: WCAG 2.x contrast
 * (as emir's contrast.ts and DunneLens's check-contrast.mjs), and OKLCH, so a colour's
 * lightness can be changed while its hue stays the same.
 */

export type Rgb = [number, number, number];

export function parseHex(value: string): Rgb | null {
  const m = /^#([0-9a-f]{6})$/i.exec(value.trim());
  if (!m) return null;
  return [0, 2, 4].map((i) => parseInt(m[1]!.slice(i, i + 2), 16)) as Rgb;
}

export function toHex([r, g, b]: Rgb): string {
  return "#" + [r, g, b].map((c) => Math.round(Math.min(255, Math.max(0, c))).toString(16).padStart(2, "0")).join("").toUpperCase();
}

function channel(c: number): number {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function luminance([r, g, b]: Rgb): number {
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** `a` laid over `b` at `amount` (0–1), like color-mix(in srgb, a amount, b). */
export function mix(a: Rgb, b: Rgb, amount: number): Rgb {
  return [0, 1, 2].map((i) => a[i]! * amount + b[i]! * (1 - amount)) as Rgb;
}

// ---------------------------------------------------------------- OKLCH

const toLinear = (c: number) => channel(c);
const fromLinear = (v: number) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

export function rgbToOklch(rgb: Rgb): [number, number, number] {
  const [r, g, b] = rgb.map(toLinear) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(A, B), Math.atan2(B, A)];
}

/** OKLCH to sRGB, or null when the colour is outside sRGB. */
function oklchToRgbRaw(L: number, C: number, h: number): Rgb | null {
  const A = C * Math.cos(h);
  const B = C * Math.sin(h);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  const lin = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  if (lin.some((v) => v < -1e-4 || v > 1 + 1e-4)) return null;
  return lin.map((v) => fromLinear(Math.min(1, Math.max(0, v)))) as Rgb;
}

/** OKLCH to sRGB, lowering chroma (never hue or lightness) until it fits. */
export function oklchToRgb(L: number, C: number, h: number): Rgb {
  let lo = 0;
  let hi = C;
  let best = oklchToRgbRaw(L, 0, h) ?? ([L * 255, L * 255, L * 255] as Rgb);
  if (oklchToRgbRaw(L, C, h)) return oklchToRgbRaw(L, C, h)!;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    const rgb = oklchToRgbRaw(L, mid, h);
    if (rgb) {
      best = rgb;
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return best;
}

/**
 * The colour nearest to `base` (same hue, as much of its chroma as fits) whose contrast
 * against every colour in `against` is at least `target`. On light grounds it darkens,
 * on dark grounds it lightens; a colour that already passes is kept as it is.
 */
export function fitContrast(base: Rgb, against: readonly Rgb[], target: number, dark: boolean): Rgb {
  const passes = (rgb: Rgb) => against.every((g) => contrast(rgb, g) >= target);
  const rounded = (rgb: Rgb) => parseHex(toHex(rgb))!;
  if (passes(rounded(base))) return rounded(base);
  const [L0, C, h] = rgbToOklch(base);
  // Search the lightness between the base and the far end (black on light, white on dark).
  let near = L0;
  let far = dark ? 1 : 0;
  for (let i = 0; i < 40; i++) {
    const mid = (near + far) / 2;
    if (passes(rounded(oklchToRgb(mid, C, h)))) far = mid;
    else near = mid;
  }
  const out = rounded(oklchToRgb(far, C, h));
  if (!passes(out)) throw new Error(`no colour of this hue reaches ${target}:1 here`);
  return out;
}
