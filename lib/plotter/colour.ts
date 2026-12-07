/**
 * The colour and value checks of the plotter's exporters and workspace reader (docs/plotter/security.md §3): apart from
 * escape.ts, whose code, TeX and markup escapes load only with the exports, so the page's first load takes only these
 * (P5c). escape.ts re-exports them.
 */

/** The colour a trace gets when its own is not a colour (hostile or broken workspace). */
export const FALLBACK_COLOUR = '#2563eb';

// ---------------------------------------------------------------------------------------------- colours

export interface Rgba {
  r: number;
  g: number;
  b: number;
  /** 0..1 */
  a: number;
}

const NAMED: Record<string, [number, number, number]> = {
  black: [0, 0, 0],
  white: [255, 255, 255],
  red: [255, 0, 0],
  green: [0, 128, 0],
  blue: [0, 0, 255],
  gray: [128, 128, 128],
  grey: [128, 128, 128],
  orange: [255, 165, 0],
  purple: [128, 0, 128],
  yellow: [255, 255, 0],
  cyan: [0, 255, 255],
  magenta: [255, 0, 255],
};

const HEX_RE = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/;
const NUM = '(\\d{1,3}(?:\\.\\d+)?|\\.\\d+)';
const RGB_RE = new RegExp(`^rgba?\\(\\s*${NUM}\\s*,\\s*${NUM}\\s*,\\s*${NUM}\\s*(?:,\\s*${NUM}(%?)\\s*)?\\)$`);

/**
 * Reads `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`, `rgb(r, g, b)`, `rgba(r, g, b, a)` and a few CSS names; anything
 * else (including every string with a quote, bracket of another kind or space outside `rgb()`) is `null`.
 */
export function parseColour(value: unknown): Rgba | null {
  if (typeof value !== 'string' || value.length > 64) return null;
  const s = value.trim().toLowerCase();
  let m = HEX_RE.exec(s);
  if (m) {
    const h = m[1];
    if (h.length <= 4) {
      const d = (i: number) => parseInt(h[i] + h[i], 16);
      return { r: d(0), g: d(1), b: d(2), a: h.length === 4 ? d(3) / 255 : 1 };
    }
    const d = (i: number) => parseInt(h.slice(i, i + 2), 16);
    return { r: d(0), g: d(2), b: d(4), a: h.length === 8 ? d(6) / 255 : 1 };
  }
  m = RGB_RE.exec(s);
  if (m) {
    const c = (v: string) => Math.max(0, Math.min(255, Math.round(Number(v))));
    let a = m[4] === undefined ? 1 : Number(m[4]) / (m[5] ? 100 : 1);
    a = Math.max(0, Math.min(1, a));
    return { r: c(m[1]), g: c(m[2]), b: c(m[3]), a };
  }
  const n = Object.prototype.hasOwnProperty.call(NAMED, s) ? NAMED[s] : undefined;
  return n ? { r: n[0], g: n[1], b: n[2], a: 1 } : null;
}

/** The colour as written when it is one `parseColour` reads (safe in XML attributes as it is), else `fallback`. */
export function safeColour(value: unknown, fallback: string): string {
  return parseColour(value) ? (value as string).trim() : fallback;
}

const hex2 = (n: number) => n.toString(16).padStart(2, '0');

/** `#rrggbb`, or `#rrggbbaa` when not opaque (what Matplotlib reads); `fallback` (also a colour) when invalid. */
export function colourHex(value: unknown, fallback: string): string {
  const c = parseColour(value) ?? parseColour(fallback) ?? { r: 0, g: 0, b: 0, a: 1 };
  const base = `#${hex2(c.r)}${hex2(c.g)}${hex2(c.b)}`;
  return c.a >= 1 ? base : base + hex2(Math.round(c.a * 255));
}

/** Six hex digits without `#`, for xcolor's `HTML` model. */
export function colourHex6(value: unknown, fallback: string): string {
  return colourHex(value, fallback).slice(1, 7);
}

/** RGB in 0..1 for pdf-lib; `fallback` when the value is no colour. */
export function colourRgb01(value: unknown, fallback: [number, number, number]): [number, number, number] {
  const c = parseColour(value);
  return c ? [c.r / 255, c.g / 255, c.b / 255] : fallback;
}

// ---------------------------------------------------------------------------------------------- numbers, enums

/** `value` when it is a finite number, else `fallback`. */
export function finiteOr<T>(value: unknown, fallback: T): number | T {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** `value` when it is one of `allowed`, else `fallback`. */
export function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}
