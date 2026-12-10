/**
 * E1 (D87): the Export tab's palettes and its colour-blind check. Part of the tab's shell (D95): framework-free and
 * importing nothing of the rest of `lib/inl/`.
 *
 * Palettes, mapped onto a figure's traces by their order (`paletteOf(id, n)`):
 * - `analyser`: As in the Analyser, the traces' own colours (every entry `colour: null`; the default).
 * - `okabe-ito`: Okabe & Ito's eight colours (Color Universal Design, jfly.uni-koeln.de/color, Fig. 16), in the site's
 *   order (blue, vermilion, bluish green, reddish purple, orange, sky blue, yellow), black last.
 * - `grey`: four greys from black; each trace also gets a dash and a marker of its own, so traces stay apart in print.
 * - `tol-bright`, `tol-muted`: Paul Tol's qualitative schemes (sronpersonalpages.nl/~pault, "Qualitative colour
 *   schemes"; muted without its pale grey for bad data).
 * - `black`: every trace black, told apart by dash and marker.
 * A coloured palette shorter than the traces repeats its colours with the next dash (solid, dashed, dotted, dashdot),
 * so no two traces of up to 4 × its length look the same.
 *
 * The check (`simulate`, `closePairs`): protanopia, deuteranopia and tritanopia by the severity-1.0 matrices of
 * Machado, Oliveira and Fernandes (2009, IEEE TVCG 15(6), their Table 1) applied to linear sRGB and clipped, and the
 * greyscale print as the colour's relative luminance (Rec. 709 weights on linear sRGB); colours compared by CIEDE2000
 * (Sharma, Wu and Dalal 2005) on CIELAB under D65. `closePairs` names every pair closer than the limit (ΔE00 10 by
 * default) in each vision, except pairs a dash or a marker already tells apart.
 */
import type { LineStyle, MarkerShape } from '../../plotter/types';

export type PaletteId = 'analyser' | 'okabe-ito' | 'grey' | 'tol-bright' | 'tol-muted' | 'black';
export const PALETTE_IDS: readonly PaletteId[] = ['analyser', 'okabe-ito', 'grey', 'tol-bright', 'tol-muted', 'black'];
export const isPaletteId = (v: unknown): v is PaletteId => typeof v === 'string' && (PALETTE_IDS as readonly string[]).includes(v);

/** Okabe & Ito's colours (published as RGB 0–255; here as hex), in the site's order with black last. */
export const OKABE_ITO_COLOURS: readonly string[] = ['#0072B2', '#D55E00', '#009E73', '#CC79A7', '#E69F00', '#56B4E9', '#F0E442', '#000000'];
/** Paul Tol's bright scheme, in his order. */
export const TOL_BRIGHT: readonly string[] = ['#4477AA', '#EE6677', '#228833', '#CCBB44', '#66CCEE', '#AA3377', '#BBBBBB'];
/** Paul Tol's muted scheme, in his order (his pale grey `#DDDDDD` for bad data left out). */
export const TOL_MUTED: readonly string[] = ['#CC6677', '#332288', '#DDCC77', '#117733', '#88CCEE', '#882255', '#44AA99', '#999933', '#AA4499'];
/** The greyscale palette's greys, from black (CIELAB L* 0, 32.7, 53.6, 73.0). */
export const GREYS: readonly string[] = ['#000000', '#4D4D4D', '#808080', '#B3B3B3'];

const DASHES: readonly LineStyle[] = ['solid', 'dashed', 'dotted', 'dashdot'];
const MARKS: readonly MarkerShape[] = ['circle', 'square', 'triangle', 'diamond', 'cross'];

/** One trace's look from a palette: `colour` null keeps the trace's own; dash and marker only where the palette sets them. */
export interface PaletteEntry {
  colour: string | null;
  dash?: LineStyle;
  marker?: MarkerShape;
}

function cycled(list: readonly string[], n: number): PaletteEntry[] {
  const out: PaletteEntry[] = new Array(n);
  const m = list.length;
  for (let i = 0; i < n; i++) {
    const round = (i / m) | 0;
    out[i] = round ? { colour: list[i % m], dash: DASHES[round % 4] } : { colour: list[i] };
  }
  return out;
}

/** The first `n` traces' looks from palette `id` (an unknown id: the traces' own). */
export function paletteOf(id: PaletteId, n: number): PaletteEntry[] {
  const k = Math.max(0, Math.min(4096, Math.floor(Number.isFinite(n) ? n : 0)));
  switch (id) {
    case 'okabe-ito':
      return cycled(OKABE_ITO_COLOURS, k);
    case 'tol-bright':
      return cycled(TOL_BRIGHT, k);
    case 'tol-muted':
      return cycled(TOL_MUTED, k);
    case 'grey': {
      // Grey by i mod 4, dash shifted each round of four, so (grey, dash) is unique over 16 traces and the marker
      // (i mod 5) over 20.
      const out: PaletteEntry[] = new Array(k);
      for (let i = 0; i < k; i++) out[i] = { colour: GREYS[i & 3], dash: DASHES[(i + (i >> 2)) & 3], marker: MARKS[i % 5] };
      return out;
    }
    case 'black': {
      const out: PaletteEntry[] = new Array(k);
      for (let i = 0; i < k; i++) out[i] = { colour: '#000000', dash: DASHES[i & 3], marker: MARKS[i % 5] };
      return out;
    }
    default: {
      const out: PaletteEntry[] = new Array(k);
      for (let i = 0; i < k; i++) out[i] = { colour: null };
      return out;
    }
  }
}

// ── Colour maths ───────────────────────────────────────────────────────────────────────────────────────────────

/** sRGB in 0–1 per channel. */
export type Rgb = readonly [number, number, number];
export interface Lab {
  L: number;
  a: number;
  b: number;
}

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const RGB_FN = /^rgba?\(\s*([0-9.]+)(%?)\s*[,\s]\s*([0-9.]+)(%?)\s*[,\s]\s*([0-9.]+)(%?)\s*(?:[,/]\s*[0-9.]+%?\s*)?\)$/i;

/** A CSS colour as sRGB 0–1 (hex of 3, 4, 6 or 8 digits, or `rgb()`/`rgba()`; alpha ignored), or null. */
export function parseColour(c: string): Rgb | null {
  const s = c.trim();
  const h = HEX.exec(s);
  if (h) {
    const d = h[1];
    if (d.length <= 4) return [parseInt(d[0] + d[0], 16) / 255, parseInt(d[1] + d[1], 16) / 255, parseInt(d[2] + d[2], 16) / 255];
    return [parseInt(d.slice(0, 2), 16) / 255, parseInt(d.slice(2, 4), 16) / 255, parseInt(d.slice(4, 6), 16) / 255];
  }
  const f = RGB_FN.exec(s);
  if (!f) return null;
  const ch = (v: string, pct: string): number => Math.min(1, Math.max(0, pct ? Number(v) / 100 : Number(v) / 255));
  const r = ch(f[1], f[2]), g = ch(f[3], f[4]), b = ch(f[5], f[6]);
  return Number.isFinite(r + g + b) ? [r, g, b] : null;
}

/** sRGB 0–1 as `#rrggbb`. */
export function hexOf(c: Rgb): string {
  let s = '#';
  for (let i = 0; i < 3; i++) s += Math.round(Math.min(1, Math.max(0, c[i])) * 255).toString(16).padStart(2, '0');
  return s;
}

/** IEC 61966-2-1 transfer functions. */
export const toLinear = (v: number): number => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
export const fromLinear = (v: number): number => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);

export type Deficiency = 'protan' | 'deutan' | 'tritan';
export type Vision = 'normal' | Deficiency | 'grey';
export const VISIONS: readonly Vision[] = ['normal', 'protan', 'deutan', 'tritan', 'grey'];

/** Machado, Oliveira and Fernandes (2009), Table 1, severity 1.0 (dichromacy), row-major, on linear RGB. */
export const MACHADO_1: Readonly<Record<Deficiency, readonly number[]>> = {
  protan: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  deutan: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  tritan: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039],
};

const clip01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** `c` as seen in `vision` (sRGB 0–1): the deficiency's matrix on linear sRGB, clipped; `grey`: the luminance as a grey. */
export function simulate(c: Rgb, vision: Vision): Rgb {
  if (vision === 'normal') return c;
  const r = toLinear(c[0]), g = toLinear(c[1]), b = toLinear(c[2]);
  if (vision === 'grey') {
    const y = fromLinear(clip01(0.2126 * r + 0.7152 * g + 0.0722 * b));
    return [y, y, y];
  }
  const m = MACHADO_1[vision];
  return [
    fromLinear(clip01(m[0] * r + m[1] * g + m[2] * b)),
    fromLinear(clip01(m[3] * r + m[4] * g + m[5] * b)),
    fromLinear(clip01(m[6] * r + m[7] * g + m[8] * b)),
  ];
}

// D65 white of sRGB (IEC 61966-2-1 matrix rows summed).
const XN = 0.9505, YN = 1, ZN = 1.089;
const labF = (t: number): number => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);

/** sRGB 0–1 as CIELAB (D65). */
export function labOf(c: Rgb): Lab {
  const r = toLinear(c[0]), g = toLinear(c[1]), b = toLinear(c[2]);
  const x = 0.4124 * r + 0.3576 * g + 0.1805 * b;
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const z = 0.0193 * r + 0.1192 * g + 0.9505 * b;
  const fx = labF(x / XN), fy = labF(y / YN), fz = labF(z / ZN);
  return { L: 116 * fy - 16, a: 500 * (fx - fy), b: 200 * (fy - fz) };
}

const DEG = Math.PI / 180;
const P25_7 = 6103515625; // 25^7

/** CIEDE2000 colour difference (kL = kC = kH = 1), as Sharma, Wu and Dalal (2005) give it, hue means included. */
export function deltaE00(p: Lab, q: Lab): number {
  const c1 = Math.hypot(p.a, p.b), c2 = Math.hypot(q.a, q.b);
  const cm = (c1 + c2) / 2;
  const cm7 = cm ** 7;
  const g = 0.5 * (1 - Math.sqrt(cm7 / (cm7 + P25_7)));
  const a1 = (1 + g) * p.a, a2 = (1 + g) * q.a;
  const c1p = Math.hypot(a1, p.b), c2p = Math.hypot(a2, q.b);
  let h1 = c1p === 0 ? 0 : Math.atan2(p.b, a1) / DEG;
  if (h1 < 0) h1 += 360;
  let h2 = c2p === 0 ? 0 : Math.atan2(q.b, a2) / DEG;
  if (h2 < 0) h2 += 360;
  const dL = q.L - p.L, dC = c2p - c1p;
  const cc = c1p * c2p;
  let dh = 0;
  if (cc !== 0) {
    dh = h2 - h1;
    if (dh > 180) dh -= 360;
    else if (dh < -180) dh += 360;
  }
  const dH = 2 * Math.sqrt(cc) * Math.sin((dh / 2) * DEG);
  const Lm = (p.L + q.L) / 2, Cm = (c1p + c2p) / 2;
  let hm = h1 + h2;
  if (cc !== 0) hm = Math.abs(h1 - h2) <= 180 ? hm / 2 : hm < 360 ? (hm + 360) / 2 : (hm - 360) / 2;
  const T = 1 - 0.17 * Math.cos((hm - 30) * DEG) + 0.24 * Math.cos(2 * hm * DEG) + 0.32 * Math.cos((3 * hm + 6) * DEG) - 0.2 * Math.cos((4 * hm - 63) * DEG);
  const dTheta = 30 * Math.exp(-(((hm - 275) / 25) ** 2));
  const Cm7 = Cm ** 7;
  const Rc = 2 * Math.sqrt(Cm7 / (Cm7 + P25_7));
  const l50 = (Lm - 50) ** 2;
  const Sl = 1 + (0.015 * l50) / Math.sqrt(20 + l50);
  const Sc = 1 + 0.045 * Cm;
  const Sh = 1 + 0.015 * Cm * T;
  const Rt = -Math.sin(2 * dTheta * DEG) * Rc;
  const tl = dL / Sl, tc = dC / Sc, th = dH / Sh;
  return Math.sqrt(tl * tl + tc * tc + th * th + Rt * tc * th);
}

/** A trace for the check: its colour, and its dash and marker when they tell it apart from the others. */
export type CheckTrace = string | { colour: string; dash?: string; marker?: string };

export interface ClosePair {
  /** The two traces' indices in the list given (a < b). */
  a: number;
  b: number;
  vision: Vision;
  dE: number;
}

/** The ΔE00 under which two traces are named (D87). */
export const CLOSE_LIMIT = 10;

/** Every pair of `traces` closer than `limit` (ΔE00) in each of `visions`, closest first; pairs whose dash or marker
 *  differ, and colours that cannot be read, are left out. */
export function closePairs(traces: readonly CheckTrace[], limit = CLOSE_LIMIT, visions: readonly Vision[] = VISIONS): ClosePair[] {
  const n = traces.length;
  const rgb: (Rgb | null)[] = new Array(n);
  const dash: (string | undefined)[] = new Array(n);
  const mark: (string | undefined)[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const t = traces[i];
    if (typeof t === 'string') rgb[i] = parseColour(t);
    else {
      rgb[i] = t && typeof t.colour === 'string' ? parseColour(t.colour) : null;
      dash[i] = t?.dash;
      mark[i] = t?.marker;
    }
  }
  const out: ClosePair[] = [];
  for (const v of visions) {
    const lab: (Lab | null)[] = rgb.map((c) => (c ? labOf(simulate(c, v)) : null));
    for (let i = 0; i < n; i++) {
      const p = lab[i];
      if (!p) continue;
      for (let j = i + 1; j < n; j++) {
        const q = lab[j];
        if (!q || (dash[i] ?? 'solid') !== (dash[j] ?? 'solid') || (mark[i] ?? 'none') !== (mark[j] ?? 'none')) continue;
        const d = deltaE00(p, q);
        if (d < limit) out.push({ a: i, b: j, vision: v, dE: d });
      }
    }
  }
  return out.sort((x, y) => x.dE - y.dE || x.a - y.a || x.b - y.b);
}
