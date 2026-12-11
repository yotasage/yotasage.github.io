/**
 * Step T1a (docs/inl-dnl/milestones-6.md, D67–D69): the frame every theory figure is drawn on. Framework-free: scales
 * from data to a panel's 340 × 220 view box, axis ticks by lib/plotter/ticks.ts, path strings for polylines, held
 * steps, bars, arrows and braces, numbers per locale with the fewest decimals, and the canonical form the unit tests
 * hash. A figure's data (`FigData`) is panels of items in view-box units, the numbers its labels show (`values`) and its
 * words' keys; the page (components/Inl/theoryFig/, T2) draws it as inline SVG and never computes a number itself.
 */

import { decimalsFor, exp10, linearTicks, logTicks, monoWidth } from '../../plotter/ticks';

/** A panel's view box (D68) and the size of its text, in view-box units. */
export const VIEW_W = 340;
export const VIEW_H = 220;
export const FONT = 11;
/** Tick labels and small tags. */
export const FONT_SMALL = 10;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The default plot area: room for Y tick labels and a rotated Y axis label on the left, X ticks and label below. */
export const PLOT: Readonly<Rect> = Object.freeze({ x: 48, y: 12, w: 282, h: 166 });

/** Data to view-box units along one axis; `at` maps a value, `k` is units per data unit (per decade on a log axis). */
export interface Scale {
  lo: number;
  hi: number;
  p0: number;
  p1: number;
  log: boolean;
  k: number;
  at(v: number): number;
}

export function linScale(lo: number, hi: number, p0: number, p1: number): Scale {
  const k = (p1 - p0) / (hi - lo);
  return { lo, hi, p0, p1, log: false, k, at: (v) => p0 + (v - lo) * k };
}

export function logScale(lo: number, hi: number, p0: number, p1: number): Scale {
  const l0 = Math.log10(lo);
  const k = (p1 - p0) / (Math.log10(hi) - l0);
  return { lo, hi, p0, p1, log: true, k, at: (v) => p0 + (Math.log10(v) - l0) * k };
}

/** X and Y scales over a plot rect (Y up). */
export function xScale(lo: number, hi: number, r: Rect = PLOT): Scale {
  return linScale(lo, hi, r.x, r.x + r.w);
}
export function yScale(lo: number, hi: number, r: Rect = PLOT): Scale {
  return linScale(lo, hi, r.y + r.h, r.y);
}

/** A tick: its value, its position along the axis (view-box units), its label's decimals, or `p` for a 10^p label. */
export interface Tick {
  v: number;
  at: number;
  d: number;
  p?: number;
}

export interface Axis {
  ticks: Tick[];
  /** Positions of minor ticks. */
  minor: number[];
  /** The axis label's word key (`inl.th.fig.<id>.<key>`), or none. */
  key?: string;
  log: boolean;
}

const decimalsOfLabel = (s: string): number => {
  const i = s.indexOf('.');
  return i < 0 ? 0 : s.length - i - 1;
};

/** Ticks of a linear axis by lib/plotter/ticks.ts (plain numbers, the fewest exact decimals, labels kept apart). */
export function linAxis(s: Scale, vertical: boolean, key?: string): Axis {
  const lo = Math.min(s.lo, s.hi);
  const hi = Math.max(s.lo, s.hi);
  const set = linearTicks(lo, hi, { lengthPx: Math.abs(s.p1 - s.p0), vertical, fontPx: FONT_SMALL, fmt: 'plain', measure: monoWidth });
  const ticks = set.ticks.map((t) => ({ v: t.value, at: s.at(t.value), d: decimalsOfLabel(t.label) }));
  return { ticks, minor: set.minorTicks.map((v) => s.at(v)), key, log: false };
}

/** Ticks of a log axis by lib/plotter/ticks.ts: decades (and labelled minors when they fit); powers of ten by `exp10`. */
export function logAxis(s: Scale, vertical: boolean, key?: string): Axis {
  const set = logTicks(Math.min(s.lo, s.hi), Math.max(s.lo, s.hi), { lengthPx: Math.abs(s.p1 - s.p0), vertical, fontPx: FONT_SMALL, fmt: 'plain', measure: monoWidth });
  const ticks = set.ticks.map((t): Tick => {
    const v = t.value;
    const e = Math.round(Math.log10(v));
    if ((v < 1e-3 || v >= 1e5) && Math.abs(v - exp10(e)) <= 1e-12 * v) return { v, at: s.at(v), d: 0, p: e };
    return { v, at: s.at(v), d: v >= 1 ? 0 : decimalsFor(v) };
  });
  return { ticks, minor: set.minorTicks.map((v) => s.at(v)), key, log: true };
}

/** Whole-number ticks (codes) from `from` to `to` every `every`. */
export function codeAxis(s: Scale, from: number, to: number, every: number, key?: string): Axis {
  const ticks: Tick[] = [];
  for (let c = from; c <= to; c += every) ticks.push({ v: c, at: s.at(c), d: 0 });
  return { ticks, minor: [], key, log: false };
}

/** One plot area of a panel: its rect, axes (x null: no tick labels, the plot below shares them) and its zero line. */
export interface Plot {
  rect: Rect;
  x: Axis | null;
  y: Axis;
  /** Y position of the emphasised zero line, or none. */
  zeroAt?: number;
}

/**
 * What an item is, for its look (the page maps each to a class of styles/InlTheoryFig.module.css):
 * - `line` a data line, `dash` a dashed reference line (a fitted or ideal line), `dotted` a dotted helper line;
 * - `dot` a filled marker, `hollow` an open one, `ring` a ring around a point to look at, `cross` a × marker;
 * - `fill` a filled shape (bars, a ▲), `band` a translucent band, `errbar` an error bar;
 * - `guide` the dashed ±0.5/±1 LSB guides, `zero` the emphasised zero line;
 * - `arrow` an annotation arrow's shaft, `head` its head (filled), `brace` a brace, `leader` a thin leader line;
 * - `text` words (Inter), `num` numbers and words with numbers (tabular), `mono` bit patterns and tags (JetBrains Mono).
 */
export type Role =
  | 'line' | 'dash' | 'dotted' | 'dot' | 'hollow' | 'ring' | 'cross' | 'fill' | 'band' | 'errbar' | 'guide' | 'zero'
  | 'arrow' | 'head' | 'brace' | 'leader' | 'text' | 'num' | 'mono';

/** A colour beside the data colours: the accent ("look here"), a fault, a muted structure colour, or ink. */
export type Tone = 'accent' | 'bad' | 'muted' | 'ink';

export interface PathItem {
  t: 'path';
  d: string;
  role: Role;
  /** Data colour (index into the analyser's per-theme log order) or a tone; neither: ink. */
  c?: number;
  tone?: Tone;
}

export interface CircleItem {
  t: 'circle';
  x: number;
  y: number;
  r: number;
  role: Role;
  c?: number;
  tone?: Tone;
}

export interface TextItem {
  t: 'text';
  x: number;
  y: number;
  anchor: 'start' | 'middle' | 'end';
  role: Role;
  /** Word key (`inl.th.fig.<id>.<key>`), whose `{name}` placeholders take the figure's `values` (or `vals`). */
  key?: string;
  /** Literal text (bit patterns, symbols), the same in every language. */
  text?: string;
  /** Values of this item only (a run number), before the figure's. */
  vals?: Record<string, FigValue>;
  /** Font size, default `FONT`. */
  size?: number;
  c?: number;
  tone?: Tone;
}

export type Item = PathItem | CircleItem | TextItem;

export interface Panel {
  /** Panel id within the figure (`a`, `b`). */
  id: string;
  plots: Plot[];
  items: Item[];
  /** Panel title's word key, or none. */
  key?: string;
}

/** A number a label shows: rounded to `d` decimals (trailing zeros dropped when `few`), with a + when `plus`. */
export interface FigValue {
  v: number;
  d: number;
  few?: boolean;
  plus?: boolean;
}

export interface FigData {
  id: string;
  panels: Panel[];
  values: Record<string, FigValue>;
  /** The numbers drawn, by name (levels, DNL, INL, counts …): what the tests compare with the engine and what an export
   *  or the harness can read without parsing paths. */
  series: Record<string, number[]>;
  /** Every word key the figure's items use, and the readout keys of an interactive figure. */
  keys: string[];
}

export const val = (v: number, d: number, o: { few?: boolean; plus?: boolean } = {}): FigValue => ({ v, d, ...o });

// ---- Numbers per locale ----

export type Loc = 'en' | 'nb';
export const MINUS = '−';
const NARROW = ' ';

/** `v` with `d` decimals: U+2212 for minus, no negative zero, a decimal comma in Norwegian, thousands split by a narrow
 *  space from 10 000 on; `few` drops trailing zeros (the fewest decimals that show the rounded value). */
export function fmtNum(v: number, d: number, loc: Loc, o: { few?: boolean; plus?: boolean } = {}): string {
  if (!Number.isFinite(v)) return '–';
  let s = Math.abs(v).toFixed(d);
  const zero = Number(s) === 0;
  if (o.few && s.indexOf('.') >= 0) s = s.replace(/0+$/, '').replace(/\.$/, '');
  const dot = s.indexOf('.');
  let int = dot < 0 ? s : s.slice(0, dot);
  if (int.length > 4) int = int.replace(/\B(?=(\d{3})+$)/g, NARROW);
  s = dot < 0 ? int : int + (loc === 'nb' ? ',' : '.') + s.slice(dot + 1);
  if (zero) return s;
  return v < 0 ? MINUS + s : o.plus ? `+${s}` : s;
}

export const valueText = (x: FigValue, loc: Loc): string => fmtNum(x.v, x.d, loc, x);

const SUP: Record<string, string> = { '-': '⁻', '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };

export function tickText(t: Tick, loc: Loc): string {
  if (t.p !== undefined) return `10${String(t.p).replace(/./g, (ch) => SUP[ch] ?? ch)}`;
  return fmtNum(t.v, t.d, loc);
}

/** A word with `{name}` placeholders filled from `vals`, then the figure's `values` (unknown names are left). */
export function fillWords(words: string, fig: FigData, loc: Loc, vals?: Record<string, FigValue>): string {
  return words.replace(/\{(\w+)\}/g, (m, name: string) => {
    const x = vals?.[name] ?? fig.values[name];
    return x ? valueText(x, loc) : m;
  });
}

/** T2: the numbers a word shows, as `name=value` (each rounded to its decimals) in order: a label's `data-v`, which the
 *  browser area `theoryfig` compares with the same list written from the engine in Node. Empty when it shows none. */
export function dataV(words: string, fig: FigData, vals?: Record<string, FigValue>): string {
  const out: string[] = [];
  for (const m of words.matchAll(/\{(\w+)\}/g)) {
    const x = vals?.[m[1]] ?? fig.values[m[1]];
    if (x) out.push(`${m[1]}=${Number(x.v.toFixed(x.d))}`);
  }
  return out.join(' ');
}

// ---- Paths (coordinates to 0.01 unit) ----

/** A coordinate as written in a path: two decimals, no negative zero. */
export function n2(v: number): string {
  const r = Math.round(v * 100) / 100;
  return r === 0 ? '0' : String(r);
}

/** A polyline through (xs[i], ys[i]), skipping non-finite points (a gap starts a new run). */
export function polyPath(xs: ArrayLike<number>, ys: ArrayLike<number>): string {
  let d = '';
  let pen = false;
  for (let i = 0; i < xs.length; i++) {
    const x = xs[i];
    const y = ys[i];
    if (!(Number.isFinite(x) && Number.isFinite(y))) {
      pen = false;
      continue;
    }
    d += `${pen ? 'L' : 'M'}${n2(x)} ${n2(y)}`;
    pen = true;
  }
  return d;
}

export const linePath = (x1: number, y1: number, x2: number, y2: number): string => `M${n2(x1)} ${n2(y1)}L${n2(x2)} ${n2(y2)}`;

/** Held steps: each level from x(k − half) to x(k + half) at its value, joined by risers. */
export function heldPath(sx: Scale, sy: Scale, codes: ArrayLike<number>, values: ArrayLike<number>, half = 0.5): string {
  let d = '';
  for (let i = 0; i < codes.length; i++) {
    const y = n2(sy.at(values[i]));
    d += `${i ? 'L' : 'M'}${n2(sx.at(codes[i] - half))} ${y}L${n2(sx.at(codes[i] + half))} ${y}`;
  }
  return d;
}

/** Rectangles from y0 to y1[i] centred on xc[i] with half width `hw`, as one path (bars of one colour). */
export function barsPath(xc: ArrayLike<number>, y0: number | ArrayLike<number>, y1: ArrayLike<number>, hw: number): string {
  let d = '';
  for (let i = 0; i < xc.length; i++) {
    const b = typeof y0 === 'number' ? y0 : y0[i];
    if (!(Number.isFinite(y1[i]) && Number.isFinite(b))) continue;
    d += `M${n2(xc[i] - hw)} ${n2(b)}H${n2(xc[i] + hw)}V${n2(y1[i])}H${n2(xc[i] - hw)}Z`;
  }
  return d;
}

/** Vertical error bars at x[i] from lo[i] to hi[i] with caps of half width `cap`. */
export function errPath(x: ArrayLike<number>, lo: ArrayLike<number>, hi: ArrayLike<number>, cap = 2.5): string {
  let d = '';
  for (let i = 0; i < x.length; i++) {
    d += `M${n2(x[i])} ${n2(lo[i])}V${n2(hi[i])}M${n2(x[i] - cap)} ${n2(lo[i])}H${n2(x[i] + cap)}M${n2(x[i] - cap)} ${n2(hi[i])}H${n2(x[i] + cap)}`;
  }
  return d;
}

/** × markers of half size `s`. */
export function crossPath(x: ArrayLike<number>, y: ArrayLike<number>, s = 3): string {
  let d = '';
  for (let i = 0; i < x.length; i++) d += `M${n2(x[i] - s)} ${n2(y[i] - s)}L${n2(x[i] + s)} ${n2(y[i] + s)}M${n2(x[i] - s)} ${n2(y[i] + s)}L${n2(x[i] + s)} ${n2(y[i] - s)}`;
  return d;
}

/** ▲ (up) markers with their tip at (x, y). */
export function trianglePath(x: number, y: number, s = 4): string {
  return `M${n2(x)} ${n2(y)}L${n2(x + s)} ${n2(y + 1.7 * s)}L${n2(x - s)} ${n2(y + 1.7 * s)}Z`;
}

/** An arrow from (x1, y1) to (x2, y2): its shaft (stopping at the head) and its filled head of length `h`. */
export function arrowItems(x1: number, y1: number, x2: number, y2: number, o: { c?: number; tone?: Tone; h?: number } = {}): Item[] {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (!(len > 0)) return [];
  const h = Math.min(o.h ?? 4.5, 0.6 * len);
  const ux = dx / len;
  const uy = dy / len;
  const bx = x2 - ux * h;
  const by = y2 - uy * h;
  const w = 0.55 * h;
  const tone = o.tone;
  const c = o.c;
  const shaft: PathItem = { t: 'path', d: linePath(x1, y1, bx, by), role: 'arrow', ...(c !== undefined ? { c } : {}), ...(tone ? { tone } : {}) };
  const head: PathItem = {
    t: 'path', d: `M${n2(x2)} ${n2(y2)}L${n2(bx - uy * w)} ${n2(by + ux * w)}L${n2(bx + uy * w)} ${n2(by - ux * w)}Z`, role: 'head',
    ...(c !== undefined ? { c } : {}), ...(tone ? { tone } : {}),
  };
  return [shaft, head];
}

/** A brace along x = `x` from y1 to y2, its tip pointing `side` (+1 right, −1 left) by `depth`. */
export function bracePath(x: number, y1: number, y2: number, side: 1 | -1, depth = 5): string {
  const a = Math.min(y1, y2);
  const b = Math.max(y1, y2);
  const m = (a + b) / 2;
  const q = side * depth;
  const h = side * depth * 0.5;
  return `M${n2(x)} ${n2(a)}Q${n2(x + h)} ${n2(a)} ${n2(x + h)} ${n2(a + Math.min(4, (m - a) / 2))}L${n2(x + h)} ${n2(m - Math.min(3, (m - a) / 2))}Q${n2(x + h)} ${n2(m)} ${n2(x + q)} ${n2(m)}` +
    `Q${n2(x + h)} ${n2(m)} ${n2(x + h)} ${n2(m + Math.min(3, (b - m) / 2))}L${n2(x + h)} ${n2(b - Math.min(4, (b - m) / 2))}Q${n2(x + h)} ${n2(b)} ${n2(x)} ${n2(b)}`;
}

export const pathItem = (d: string, role: Role, o: { c?: number; tone?: Tone } = {}): PathItem => ({ t: 'path', d, role, ...o });
export const circle = (x: number, y: number, r: number, role: Role, o: { c?: number; tone?: Tone } = {}): CircleItem => ({ t: 'circle', x, y, r, role, ...o });
export function text(x: number, y: number, anchor: TextItem['anchor'], role: Role, what: { key?: string; text?: string; vals?: Record<string, FigValue> }, o: { c?: number; tone?: Tone; size?: number } = {}): TextItem {
  return { t: 'text', x, y, anchor, role, ...what, ...o };
}

/** Horizontal dashed guides at the given values across a plot rect (±0.5, ±1 LSB). */
export function guidePath(sy: Scale, r: Rect, at: readonly number[]): string {
  let d = '';
  for (const v of at) if (v >= Math.min(sy.lo, sy.hi) && v <= Math.max(sy.lo, sy.hi)) d += `M${n2(r.x)} ${n2(sy.at(v))}H${n2(r.x + r.w)}`;
  return d;
}

/** The keys of every text item, in order, without repeats. */
export function keysOf(panels: Panel[], extra: readonly string[] = []): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (k: string | undefined) => {
    if (k && !seen.has(k)) {
      seen.add(k);
      out.push(k);
    }
  };
  for (const p of panels) {
    add(p.key);
    for (const pl of p.plots) {
      add(pl.x?.key);
      add(pl.y.key);
    }
    for (const it of p.items) if (it.t === 'text') add(it.key);
  }
  for (const k of extra) add(k);
  return out;
}

/** The figure's data as canonical JSON, every number rounded to 1e-9 (non-finite ones as strings): what the unit
 *  tests hash, the same on Node 22 and 26. */
export function figCanon(x: unknown): string {
  return JSON.stringify(x, (_k, v) => {
    if (typeof v === 'number') return Number.isFinite(v) ? Math.round(v * 1e9) / 1e9 : String(v);
    if (ArrayBuffer.isView(v)) return Array.from(v as unknown as ArrayLike<number>, (y) => (Number.isFinite(y) ? Math.round(y * 1e9) / 1e9 : String(y)));
    return v;
  });
}
