/**
 * Colour contrast for the canvas palettes (U6b, ux.md §11, F40): WCAG 2 relative luminance and contrast ratio,
 * alpha compositing over the canvas, and moving a colour towards white or black (keeping its hue) until it reaches a
 * ratio. Framework-free; the unit test checks every plot theme's text, line and trace colours against its canvas.
 */

export type Rgb = readonly [number, number, number];

/** Parses `#rgb`, `#rrggbb`, `#rrggbbaa`, `rgb(…)` and `rgba(…)`; channels 0–255 and alpha 0–1, or null. */
export function parseColor(c: string): { rgb: Rgb; a: number } | null {
  const s = c.trim().toLowerCase();
  if (s[0] === '#') {
    const h = s.slice(1);
    if (!/^[0-9a-f]+$/.test(h)) return null;
    if (h.length === 3) return { rgb: [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16)], a: 1 };
    if (h.length === 6 || h.length === 8) {
      const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
      return { rgb: [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)], a };
    }
    return null;
  }
  const m = /^rgba?\(([^)]*)\)$/.exec(s);
  if (!m) return null;
  const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
  if (p.length < 3 || p.some((v) => !Number.isFinite(v))) return null;
  return { rgb: [p[0], p[1], p[2]], a: p.length > 3 ? p[3] : 1 };
}

const lin = (v: number): number => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
};

/** WCAG 2 relative luminance of an opaque colour. */
export function luminance(rgb: Rgb): number {
  return 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
}

/** `top` drawn over the opaque `under` (source-over). */
export function over(top: { rgb: Rgb; a: number }, under: Rgb): Rgb {
  const a = top.a;
  return [top.rgb[0] * a + under[0] * (1 - a), top.rgb[1] * a + under[1] * (1 - a), top.rgb[2] * a + under[2] * (1 - a)];
}

const opaque = (c: string, under: Rgb): Rgb => {
  const p = parseColor(c);
  if (!p) throw new Error(`not a colour: ${c}`);
  return p.a >= 1 ? p.rgb : over(p, under);
};

/**
 * Contrast ratio (1–21) of `fg` on `bg`. A translucent `bg` is first laid over `base` (white when left out), and a
 * translucent `fg` over the result, as the canvas draws them.
 */
export function contrastRatio(fg: string, bg: string, base = '#ffffff'): number {
  const b = opaque(bg, opaque(base, [255, 255, 255]));
  const f = opaque(fg, b);
  const l1 = luminance(f);
  const l2 = luminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

const hex2 = (v: number): string => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0');
export const toHex = (rgb: Rgb): string => `#${hex2(rgb[0])}${hex2(rgb[1])}${hex2(rgb[2])}`;

/**
 * `color` mixed towards white (on a dark `bg`) or black (on a light one) just enough to reach `min`, as `#rrggbb`;
 * unchanged (but opaque) when it already does. The hue stays; only lightness and chroma move.
 */
export function withContrast(color: string, bg: string, min: number): string {
  const b = opaque(bg, [255, 255, 255]);
  const c = opaque(color, b);
  const ratio = (rgb: Rgb) => {
    const l1 = luminance(rgb);
    const l2 = luminance(b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  };
  if (ratio(c) >= min) return toHex(c);
  const target = luminance(b) < 0.18 ? 255 : 0;
  const mix = (t: number): Rgb => [c[0] + (target - c[0]) * t, c[1] + (target - c[1]) * t, c[2] + (target - c[2]) * t];
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (ratio(mix(mid)) >= min) hi = mid;
    else lo = mid;
  }
  // Rounding to 8 bits can lose a hair of contrast: step further until the rounded colour passes.
  let t = hi;
  let out = toHex(mix(t));
  while (t < 1 && contrastRatio(out, toHex(b)) < min) {
    t = Math.min(1, t + 0.004);
    out = toHex(mix(t));
  }
  return out;
}
