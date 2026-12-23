/**
 * L8a: the result charts of D12's chart module (design.md "Charts"): the transfer (levels with the chosen line and the
 * residual below), the INL per code with its band, the DNL as bars with error bars (the major carry marked) and the
 * DNL histogram. Each is a display list for the plotter's writers, so the page draws it with the canvas writer and an
 * export (L9) writes the same list as SVG or PDF. `resultsSeries` takes a linearity table and the bar choice (95 %
 * interval or u); pieces break at missing codes (no line or band across them), the pick and the hover are marked.
 */
import { ratioItems } from '../unitWords';
import { linearTicks, prefixedAxisLabel, type TickSet } from '../../plotter/ticks';
import { textItem, type DisplayItem, type DisplayList } from '../../plotter/scene/list';
import type { LinearityTable } from '../linearityTypes';
import type { LimitPath } from '../limits';
import { unitFactor, voltPrefix, type ValueUnit } from '../units';
import { carryTexts, fitSide, pastLines } from '../plot/fitSide';
import { linearPanel, TraceSink, viewDomain, type ChartPanel, type ChartView, type FrameInput, type FrameOutput } from '../plot/frame';
import type { CarryMark, PolyOverlay } from './arch';
import { font, type ChartTheme } from './theme';

export type ResultsKind = 'transfer' | 'inl' | 'dnl' | 'hist';
export const RESULTS_KINDS: readonly ResultsKind[] = ['transfer', 'inl', 'dnl', 'hist'];

/** One table's numbers in the chosen line's LSB, per level and per step. */
export interface ResultsSeries {
  codes: Float64Array;
  levels: Float64Array;
  inl: Float64Array;
  /** The bar: k·u (95 %) or u. */
  inlBar: Float64Array;
  /** A missing code before level i: lines and bands do not cross it. */
  breakBefore: Uint8Array;
  stepCode: Float64Array;
  stepPrev: Float64Array;
  dnl: Float64Array;
  dnlBar: Float64Array;
  /** The step spans codes that were not measured. */
  stepGap: Uint8Array;
  /** The step where the most bits change (the major carry), −1 when none. */
  majorCarry: number;
  lsb: number;
  offsetV: number;
  line: 'terminal' | 'best' | 'ideal';
  /** K15 (BL264): the unit of `inl`, `dnl` and their bars (absent: LSB), the factor from LSB and the unit as the axes
   *  write it (volts with the prefix that makes one LSB 1 to 1000: "mV"). */
  unit?: ValueUnit;
  k?: number;
  unitLabel?: string;
}

/** K15: the factor from LSB and the label of `unit` on a line of LSB `lsbV` V and full scale `fs` V (LSB when the
 *  unit cannot be had). Volts are scaled to the prefix of `voltPrefix`. */
export function seriesUnit(unit: ValueUnit, lsbV: number, fs: number): { unit: ValueUnit; k: number; unitLabel: string } {
  const k = unitFactor(unit, lsbV, fs);
  if (unit === 'lsb' || !finite(k)) return { unit: 'lsb', k: 1, unitLabel: 'LSB' };
  if (unit === 'v') {
    const [f, p] = voltPrefix(lsbV);
    return { unit, k: k * f, unitLabel: `${p}V` };
  }
  return { unit, k, unitLabel: '% FS' };
}

function bitsChanged(a: number, b: number): number {
  if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0) return 0;
  let x = (a ^ b) >>> 0;
  let n = 0;
  while (x) {
    n += x & 1;
    x >>>= 1;
  }
  return n;
}

export function resultsSeries(table: LinearityTable, interval: '95' | 'u', unit: ValueUnit = 'lsb'): ResultsSeries | null {
  const line = table.chosen;
  if (!line) return null;
  const n = table.levels.length;
  const m = table.steps.length;
  const su = seriesUnit(unit, line.lsb, table.fullScaleV);
  const k = su.k;
  const s: ResultsSeries = {
    codes: new Float64Array(n), levels: new Float64Array(n), inl: new Float64Array(n), inlBar: new Float64Array(n), breakBefore: new Uint8Array(n),
    stepCode: new Float64Array(m), stepPrev: new Float64Array(m), dnl: new Float64Array(m), dnlBar: new Float64Array(m), stepGap: new Uint8Array(m),
    majorCarry: -1, lsb: line.lsb, offsetV: line.offsetV, line: line.kind, ...su,
  };
  const stepInto = new Map<number, number>();
  let most = 1;
  for (let j = 0; j < m; j++) {
    const st = table.steps[j];
    s.stepCode[j] = st.code;
    s.stepPrev[j] = st.prevCode;
    s.dnl[j] = line.dnl[j] * k;
    s.dnlBar[j] = (interval === '95' ? line.dnlK[j] * line.dnlU[j] : line.dnlU[j]) * k;
    s.stepGap[j] = st.gap ? 1 : 0;
    stepInto.set(st.code, j);
    const b = st.gap ? 0 : bitsChanged(st.prevCode, st.code);
    if (b > most) {
      most = b;
      s.majorCarry = j;
    }
  }
  for (let i = 0; i < n; i++) {
    const lv = table.levels[i];
    s.codes[i] = lv.code;
    s.levels[i] = lv.value;
    s.inl[i] = line.inl[i] * k;
    s.inlBar[i] = (interval === '95' ? line.inlK[i] * line.inlU[i] : line.inlU[i]) * k;
    const j = stepInto.get(lv.code);
    s.breakBefore[i] = i > 0 && (j === undefined || s.stepGap[j] === 1) ? 1 : 0;
  }
  return s;
}

export interface ResultsLayout {
  kind: ResultsKind;
  plotX: number;
  plotY: number;
  plotW: number;
  plotH: number;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  /** Transfer: the residual strip below (LSB). */
  resY: number;
  resH: number;
  r0: number;
  r1: number;
  /** Histogram: the bins (DNL, LSB). */
  binLo: number;
  binW: number;
  counts: Int32Array;
}

export interface Guides {
  half: boolean;
  one: boolean;
  /** L8c (F26): typed ± limits in LSB for the INL and the DNL (null or absent: none), drawn beside the guides. */
  inlLimit?: number | null;
  dnlLimit?: number | null;
  /** K15 (BL273): a limit per code range or a curve, a ± path in LSB (lib/inl/limits.ts `limitGuides`), drawn on the
   *  INL and DNL charts (not the histogram) with its legend name; the number above is then null. */
  inlPath?: LimitNamed | null;
  dnlPath?: LimitNamed | null;
}

export type LimitNamed = LimitPath;

/** K15: the limit path a results chart of `kind` draws, or null. */
export const limitPathOf = (guides: Guides, kind: string): LimitNamed | null => (kind === 'inl' ? guides.inlPath : kind === 'dnl' ? guides.dnlPath : null) ?? null;

/** K15: a path's largest value (0 without one). */

/** K15: the legend name of a typed limit of `lim` LSB in the series' unit ("±0.5 LSB", "±48.83 mV"). */
export const limitName = (lim: number, s: Pick<ResultsSeries, 'k' | 'unitLabel'>): string => `±${+(lim * (s.k ?? 1)).toPrecision(4)} ${s.unitLabel ?? 'LSB'}`;

/** The typed limit a chart of `kind` draws (the histogram the DNL's), or NaN. */
export function limitOf(guides: Guides, kind: string): number {
  const v = kind === 'inl' || kind === 'runs' || kind === 'logs' || kind === 'pair' || kind === 'updown' ? guides.inlLimit : kind === 'dnl' || kind === 'hist' ? guides.dnlLimit : null;
  return typeof v === 'number' && v > 0 ? v : NaN;
}

/**
 * E4d: where a carry's bit name sits: 11 px from the plot's bottom (`up`, a step up) or top edge, or, when that is on a
 * guide line, just past the line it would sit on (fitText.ts' pastLines; `line`: that guide's value, so every writer
 * hangs the name from the line itself, 3 px or pt clear of it), within the plot's half. The Python and TikZ specs ask
 * the same.
 */
export function carryLabelPlace(L: Pick<ResultsLayout, 'plotH' | 'y0' | 'y1'>, guides: Guides, kind: string, up: boolean, k = 1): { off: number; line: number | null } {
  const lim = limitOf(guides, kind) * k;
  const vals = [...(guides.half ? [0.5 * k, -0.5 * k] : []), ...(guides.one ? [k, -k] : []), ...(Number.isFinite(lim) ? [lim, -lim] : [])].filter((g) => g > L.y0 && g < L.y1);
  const dist = (g: number) => ((up ? g - L.y0 : L.y1 - g) / (L.y1 - L.y0)) * L.plotH;
  const off = pastLines(11, 12, vals.map(dist), 3, L.plotH / 2);
  const line = off === 11 ? null : (vals.find((g) => Math.abs(dist(g) + 3 - off) < 1e-9) ?? null);
  return { off, line };
}

/** The limit line's dash, so it reads apart from the ±0.5 and ±1 guides. */
export const LIMIT_DASH = [9, 3, 2, 3];

export const TICK_PX = 10;
const finite = (v: number) => Number.isFinite(v);

export function range(values: ArrayLike<number>, bars?: ArrayLike<number>): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (!finite(v)) continue;
    const b = bars && finite(bars[i]) ? bars[i] : 0;
    lo = Math.min(lo, v - b);
    hi = Math.max(hi, v + b);
  }
  return lo <= hi ? [lo, hi] : [0, 0];
}

export function padded(lo: number, hi: number, min: number): [number, number] {
  if (hi - lo < min) {
    const c = (lo + hi) / 2;
    lo = c - min / 2;
    hi = c + min / 2;
  }
  const pad = (hi - lo) * 0.06;
  return [lo - pad, hi + pad];
}

/** The DNL histogram's bins: about √n of them (5 … 40) over the measured DNL. */
export function dnlBins(dnl: ArrayLike<number>): { lo: number; width: number; counts: Int32Array } {
  const [lo0, hi0] = range(dnl);
  let n = 0;
  for (let i = 0; i < dnl.length; i++) if (finite(dnl[i])) n++;
  const nb = Math.max(5, Math.min(40, Math.round(Math.sqrt(n))));
  const span = Math.max(hi0 - lo0, 1e-6);
  const width = span / nb;
  const lo = lo0 - width * 0.5;
  const counts = new Int32Array(nb + 1);
  for (let i = 0; i < dnl.length; i++) if (finite(dnl[i])) counts[Math.min(nb, Math.max(0, Math.floor((dnl[i] - lo) / width)))]++;
  return { lo, width, counts };
}

/** V3a: `view` sets the domains of panel `main` (x and y; on `hist` x is the DNL, y the count) and `res` (y). */
export function resultsLayout(kind: ResultsKind, width: number, height: number, s: ResultsSeries, guides: Guides = { half: false, one: false }, view?: ChartView | null): ResultsLayout {
  const plotX = 58;
  const plotY = 14;
  const plotW = Math.max(10, width - plotX - 12);
  const full = Math.max(20, height - plotY - 36);
  const L: ResultsLayout = { kind, plotX, plotY, plotW, plotH: full, x0: 0, x1: 1, y0: 0, y1: 1, resY: 0, resH: 0, r0: -1, r1: 1, binLo: 0, binW: 1, counts: new Int32Array(0) };
  const [c0, c1] = range(kind === 'dnl' ? s.stepCode : s.codes);
  L.x0 = c0 - 0.75;
  L.x1 = c1 + 0.75;
  const lim = limitOf(guides, kind);
  const g = (s.k ?? 1) * Math.max(guides.one ? 1 : guides.half ? 0.5 : 0, Number.isFinite(lim) ? lim : 0, limitPathOf(guides, kind)?.max ?? 0);
  if (kind === 'transfer') {
    [L.y0, L.y1] = padded(...range(s.levels), Math.abs(s.lsb) || 1e-6);
    L.plotH = Math.max(10, Math.round(full * 0.7));
    L.resY = plotY + L.plotH + 10;
    L.resH = Math.max(8, full - L.plotH - 10);
    const r = residuals(s);
    const [a, b] = range(r);
    const m = Math.max(Math.abs(a), Math.abs(b), 0.05 * (s.k ?? 1)) * 1.15;
    L.r0 = -m;
    L.r1 = m;
  } else if (kind === 'inl' || kind === 'dnl') {
    const [a, b] = kind === 'inl' ? range(s.inl, s.inlBar) : range(s.dnl, s.dnlBar);
    [L.y0, L.y1] = padded(Math.min(a, 0, -g), Math.max(b, 0, g), 0.02 * (s.k ?? 1));
  } else {
    const bins = dnlBins(s.dnl);
    L.binLo = bins.lo;
    L.binW = bins.width;
    L.counts = bins.counts;
    L.x0 = Math.min(bins.lo, -g);
    L.x1 = Math.max(bins.lo + bins.width * bins.counts.length, g);
    let most = 1;
    for (const c of bins.counts) most = Math.max(most, c);
    L.y0 = 0;
    L.y1 = most * 1.1;
  }
  const vx = viewDomain(view, 'main', 'x');
  if (vx) [L.x0, L.x1] = vx;
  const vy = viewDomain(view, 'main', 'y');
  if (vy) [L.y0, L.y1] = vy;
  const vr = kind === 'transfer' ? viewDomain(view, 'res', 'y') : null;
  if (vr) [L.r0, L.r1] = vr;
  return L;
}

/** V3a: the panels a results layout draws (`main`; `res` under the transfer, sharing its x). */
export function resultsPanels(L: ResultsLayout): ChartPanel[] {
  const main = linearPanel('main', L.plotX, L.plotY, L.plotW, L.plotH, L.x0, L.x1, L.y0, L.y1);
  return L.kind === 'transfer' ? [main, linearPanel('res', L.plotX, L.resY, L.plotW, L.resH, L.x0, L.x1, L.r0, L.r1, { xFrom: 'main' })] : [main];
}

/** Level minus the chosen line, in that line's LSB. */
export function residuals(s: ResultsSeries): Float64Array {
  const out = new Float64Array(s.codes.length);
  const k = s.k ?? 1;
  for (let i = 0; i < out.length; i++) out[i] = ((s.levels[i] - s.offsetV - s.lsb * s.codes[i]) / s.lsb) * k;
  return out;
}

/** A horizontal code axis: what `xOfValue` and `axes` need of a layout. */
export interface CodeAxis {
  plotX: number;
  plotW: number;
  x0: number;
  x1: number;
}

export const xOfValue = (L: CodeAxis, v: number): number => L.plotX + ((v - L.x0) / (L.x1 - L.x0)) * L.plotW;

/** The code (a level's, or a step's on the DNL chart) nearest to `px`, null on the histogram or with nothing near. */
export function codeAt(L: ResultsLayout, s: ResultsSeries, px: number): number | null {
  if (L.kind === 'hist') return null;
  const codes = L.kind === 'dnl' ? s.stepCode : s.codes;
  let best: number | null = null;
  let bestD = Infinity;
  for (let i = 0; i < codes.length; i++) {
    const d = Math.abs(xOfValue(L, codes[i]) - px);
    if (d < bestD) {
      bestD = d;
      best = codes[i];
    }
  }
  return best;
}

/** The histogram's bin under `px` (−1 when none). */
export function binAt(L: ResultsLayout, px: number): number {
  if (L.kind !== 'hist') return -1;
  const v = L.x0 + ((px - L.plotX) / L.plotW) * (L.x1 - L.x0);
  const b = Math.floor((v - L.binLo) / L.binW);
  return b >= 0 && b < L.counts.length ? b : -1;
}

export interface ResultsWords {
  code: string;
  level: string;
  residual: string;
  inl: string;
  dnl: string;
  dnlValue: string;
  count: string;
  line: string;
  majorCarry: string;
  /** L13b: a carry mark's name ("bit 5", "segment 3"); without it the marks are not labelled. */
  carry?(m: CarryMark): string;
  /** K9 (BL290): the legend's name of the ticks the bit weights predict on the carry bars. */
  predicted?: string;
}

/** V3a: `view`, `style` and `names` of the frame (frame.ts); trace ids in docs/inl-dnl/modules.md. */
export interface ResultsInput extends FrameInput {
  width: number;
  height: number;
  kind: ResultsKind;
  series: ResultsSeries;
  theme: ChartTheme;
  colour: string;
  guides: Guides;
  pick: number | null;
  hover: number | null;
  words: ResultsWords;
  /** L13b: the major-carry and segment steps marked on the DNL chart, the polynomial INL drawn on the INL chart. */
  carries?: readonly CarryMark[];
  poly?: readonly PolyOverlay[];
  /** L12b: another INL of the same codes drawn faint (before or after the drift correction), named top right. */
  compare?: { series: ResultsSeries; label: string } | null;
}

export interface ResultsChart extends FrameOutput {
  list: DisplayList;
  /** Points or bars drawn, and pieces broken at missing codes. */
  marks: number;
  gaps: number;
  /** The tick labels of the axes in LSB (plain decimals, never an SI prefix). */
  lsbTicks: string[];
  /** L13b: carry steps marked (DNL), their labels as `code:label`, polynomial curves drawn (INL). */
  carries: number;
  carryLabels: string[];
  polys: number;
  /** L12b: points of the faint comparison INL drawn. */
  compared: number;
  /** K9: the predicted-DNL ticks drawn (BL290) and the code axis's tick labels (BL460). */
  predicted: number;
  codeTicks: string[];
}

/**
 * K9 (BL425): whether point `i` of `xs` belongs in a view of x in [lo, hi]: inside it, or the end of a segment to a
 * neighbour that reaches into it (so lines still run to the plot's edges). Every point is in a view holding them all.
 */
export function inView(xs: ArrayLike<number>, i: number, lo: number, hi: number): boolean {
  const v = xs[i];
  if (v >= lo && v <= hi) return true;
  const cross = (j: number) => j >= 0 && j < xs.length && Math.min(v, xs[j]) <= hi && Math.max(v, xs[j]) >= lo;
  return cross(i - 1) || cross(i + 1);
}

/**
 * Lines through finite points, a new piece after a break or a NaN. K9 (BL425): with `lo`, `hi` (the x domain shown)
 * the points far outside it are left out (`inView`), so a zoomed chart of many codes carries only what it shows.
 */
export function pieces(xs: ArrayLike<number>, ys: ArrayLike<number>, brk: ArrayLike<number> | null, X: (v: number) => number, Y: (v: number) => number, lo = -Infinity, hi = Infinity): { xy: Float64Array; starts: number[] } {
  const xy: number[] = [];
  const starts: number[] = [];
  let open = false;
  const all = lo === -Infinity && hi === Infinity;
  for (let i = 0; i < xs.length; i++) {
    if (!finite(ys[i]) || !finite(xs[i]) || (!all && !inView(xs, i, lo, hi))) {
      open = false;
      continue;
    }
    if (!open || (brk && brk[i])) starts.push(xy.length / 2);
    open = true;
    xy.push(X(xs[i]), Y(ys[i]));
  }
  return { xy: Float64Array.from(xy), starts };
}

/** K9 (BL436): a major-carry bar at least this long (px) has its name beside its end rather than at the zero line. */
export const MAJOR_FAR_PX = 24;

const NICE = [1, 2, 5];

/** The `k`-th nice integer step (1, 2, 5, 10, 20, …). */
const niceStep = (k: number) => NICE[k % 3] * 10 ** Math.floor(k / 3);

/**
 * K9 (BL460): a code axis's ticks on whole codes only, at least two when the domain holds two. The plotter's ticks are
 * kept when they are all whole and at least two; else (a step under 1 or of 2.5, which left one tick labelled "5.0")
 * the smallest step of 1, 2, 5, 10, … not under the plotter's, made smaller until two ticks fit.
 */
export function codeTicks(x0: number, x1: number, xt: Pick<TickSet, 'ticks' | 'minorTicks'>): Pick<TickSet, 'ticks' | 'minorTicks'> {
  const whole = xt.ticks.filter((t) => Number.isInteger(t.value));
  if (whole.length === xt.ticks.length && whole.length >= 2) return xt;
  if (!(x1 > x0) || !Number.isFinite(x0) || !Number.isFinite(x1)) return { ticks: whole, minorTicks: [] };
  const v = xt.ticks.map((t) => t.value);
  const raw = v.length >= 2 ? Math.abs(v[1] - v[0]) : x1 - x0;
  let k = 0;
  while (niceStep(k) < raw && k < 60) k++;
  const at = (step: number) => {
    const out: number[] = [];
    for (let c = Math.ceil(x0 / step) * step; c <= x1 && out.length < 1000; c += step) out.push(c);
    return out;
  };
  let vals = at(niceStep(k));
  while (vals.length < 2 && k > 0) vals = at(niceStep(--k));
  const step = niceStep(k);
  const sub = step >= 2 ? step / (NICE[k % 3] === 2 ? 2 : 5) : 0;
  const minorTicks: number[] = [];
  if (sub >= 1 && Number.isInteger(sub)) for (let c = Math.ceil(x0 / sub) * sub; c <= x1 && minorTicks.length < 5000; c += sub) if (c % step) minorTicks.push(c);
  return { ticks: vals.map((c) => ({ value: c, label: c < 0 ? `−${-c}` : String(c) })), minorTicks };
}

/** The plot box, grid, ticks and labels of one Y range over the code axis; returns the Y tick labels (plain for LSB). */
export function axes(items: DisplayItem[], th: ChartTheme, L: CodeAxis, y0: number, y1: number, top: number, h: number, yLabel: string, xLabel: string | null, prefix: boolean, intX: boolean, xOut?: string[]): string[] {
  const right = L.plotX + L.plotW;
  const bottom = top + h;
  const tf = font(th.mono, TICK_PX);
  items.push({ k: 'rect', x: L.plotX, y: top, w: L.plotW, h, fill: th.plot, stroke: { color: th.grid, width: 1 } });
  const grid: number[] = [];
  const minor: number[] = [];
  const Y = (v: number) => top + h - ((v - y0) / (y1 - y0)) * h;
  // Volts carry their SI prefix in the axis label; LSB and counts are plain numbers.
  const yt = linearTicks(y0, y1, { lengthPx: h, vertical: true, fontPx: TICK_PX, prefixInLabel: prefix, fmt: prefix ? 'si' : 'plain' });
  for (const t of yt.ticks) {
    const py = Math.round(Y(t.value)) + 0.5;
    grid.push(L.plotX, py, right, py);
    items.push(textItem(t.label, L.plotX - 4, py, tf, th.ink2, 'right', 'middle'));
  }
  for (const v of yt.minorTicks) {
    const py = Math.round(Y(v)) + 0.5;
    minor.push(L.plotX, py, L.plotX + 3, py);
  }
  if (xLabel !== null) {
    const xt0 = linearTicks(L.x0, L.x1, { lengthPx: L.plotW, fontPx: TICK_PX, fmt: 'plain' });
    const xt = intX ? codeTicks(L.x0, L.x1, xt0) : xt0;
    for (const t of xt.ticks) {
      const px = Math.round(xOfValue(L, t.value)) + 0.5;
      grid.push(px, top, px, bottom);
      items.push(textItem(t.label, px, bottom + 3, tf, th.ink2, 'center', 'top'));
      xOut?.push(t.label);
    }
    for (const v of xt.minorTicks) {
      const px = Math.round(xOfValue(L, v)) + 0.5;
      minor.push(px, bottom - 3, px, bottom);
    }
    items.push(textItem(xLabel, L.plotX + L.plotW / 2, bottom + 17, font(th.sans, 10.5), th.ink2, 'center', 'top'));
  }
  if (grid.length) items.push({ k: 'path', xy: Float64Array.from(grid), segments: true, stroke: { color: th.grid, width: 1 } });
  if (minor.length) items.push({ k: 'path', xy: Float64Array.from(minor), segments: true, stroke: { color: th.axis, width: 1 } });
  const label = prefix ? prefixedAxisLabel(yLabel, yt.exp) : yLabel;
  items.push(textItem(label, 11, top + h / 2, font(th.sans, 10.5), th.ink2, 'center', 'middle', { rotate: -Math.PI / 2, maxWidth: h }));
  return yt.ticks.map((t) => t.label);
}

export const hlineItem = (L: CodeAxis, y: number, color: string, width: number, dash?: number[]): DisplayItem => ({ k: 'path', xy: Float64Array.of(L.plotX, y, L.plotX + L.plotW, y), stroke: { color, width, ...(dash ? { dash } : {}) } });
export const vlineItem = (x: number, top: number, h: number, color: string, width: number, dash?: number[]): DisplayItem => ({ k: 'path', xy: Float64Array.of(x, top, x, top + h), stroke: { color, width, ...(dash ? { dash } : {}) } });

export function hline(out: DisplayItem[], L: CodeAxis, y: number, color: string, width: number, dash?: number[]): void {
  out.push(hlineItem(L, y, color, width, dash));
}

export function vline(out: DisplayItem[], x: number, top: number, h: number, color: string, width: number, dash?: number[]): void {
  out.push(vlineItem(x, top, h, color, width, dash));
}

export function resultsList(input: ResultsInput, L: ResultsLayout = resultsLayout(input.kind, input.width, input.height, input.series, input.guides, input.view)): ResultsChart {
  const { series: s, theme: th, colour: c, words: w } = input;
  const T = new TraceSink(input.style, input.names, input.ratio);
  const items: DisplayItem[] = [{ k: 'rect', x: 0, y: 0, w: input.width, h: input.height, fill: th.bg }];
  const inner: DisplayItem[] = [];
  const X = (v: number) => xOfValue(L, v);
  const Y = (v: number) => L.plotY + L.plotH - ((v - L.y0) / (L.y1 - L.y0)) * L.plotH;
  const hl = (code: number | null) => (code !== null && finite(code) ? Math.round(X(code)) + 0.5 : null);
  let marks = 0;
  let gaps = 0;
  const lsbTicks: string[] = [];
  for (let i = 0; i < s.breakBefore.length; i++) gaps += s.breakBefore[i];
  let carries = 0;
  let polys = 0;
  let compared = 0;
  const carryLabels: string[] = [];
  const xTicks: string[] = [];
  let predicted = 0;
  // K15 (BL264): the guides and limits are in LSB; drawn where they fall in the series' unit (`k`), still named in LSB.
  const k = s.k ?? 1;
  const ul = s.unitLabel ?? 'LSB';
  const lim = limitOf(input.guides, input.kind);
  const lpath = limitPathOf(input.guides, input.kind);
  // The guides' traces: ±0.5 and ±1 LSB and the typed limit, listed whenever they are switched on.
  if (L.kind !== 'transfer') {
    if (input.guides.half) T.add('half', '±0.5 LSB', 'guide', th.ink2, 'main');
    if (input.guides.one) T.add('one', '±1 LSB', 'guide', th.ink, 'main');
    if (finite(lim)) T.add('limit', limitName(lim, s), 'guide', th.excluded, 'main');
    else if (lpath) T.add('limit', lpath.name ?? 'limit', 'guide', th.excluded, 'main');
  }
  const guides = (into: DisplayItem[]) => {
    if (input.guides.half) for (const g of [0.5 * k, -0.5 * k]) if (g > L.y0 && g < L.y1) T.put(into, 'half', hlineItem(L, Y(g), th.ink2, 1, [4, 3]));
    if (input.guides.one) for (const g of [k, -k]) if (g > L.y0 && g < L.y1) T.put(into, 'one', hlineItem(L, Y(g), th.ink, 1, [7, 3]));
    if (finite(lim)) {
      for (const g of [lim * k, -lim * k]) if (g > L.y0 && g < L.y1) T.put(into, 'limit', hlineItem(L, Y(g), th.excluded, 1.5, LIMIT_DASH));
    } else if (lpath?.draw) T.put(into, 'limit', lpath.draw(X, Y, k, th.excluded) as DisplayItem);
  };
  const pickX = hl(input.pick);
  const hoverX = hl(input.hover);

  if (L.kind === 'transfer') {
    T.add('level', w.level, 'points', c, 'main');
    T.add('line', w.line, 'line', th.ink2, 'main');
    T.add('residual', w.residual, 'line', c, 'res');
    axes(items, th, L, L.y0, L.y1, L.plotY, L.plotH, `${w.level} (V)`, null, true, true);
    lsbTicks.push(...axes(items, th, L, L.r0, L.r1, L.resY, L.resH, w.residual.replace('(LSB)', `(${ul})`), w.code, false, true, xTicks));
    const lineXY = Float64Array.of(L.plotX, Y(s.offsetV + s.lsb * L.x0), L.plotX + L.plotW, Y(s.offsetV + s.lsb * L.x1));
    T.put(inner, 'line', { k: 'path', xy: lineXY, stroke: { color: th.ink2, width: 1, dash: [6, 3] } });
    const p = pieces(s.codes, s.levels, s.breakBefore, X, Y, L.x0, L.x1);
    marks = p.xy.length / 2;
    if (marks) T.put(inner, 'level', { k: 'markers', shape: 'circle', xy: p.xy, size: marks > 300 ? 2 : 3, color: c });
    const res = residuals(s);
    const RY = (v: number) => L.resY + L.resH - ((v - L.r0) / (L.r1 - L.r0)) * L.resH;
    const rInner: DisplayItem[] = [];
    hline(rInner, L, RY(0), th.axis, 1.5);
    const rp = pieces(s.codes, res, s.breakBefore, X, RY, L.x0, L.x1);
    if (rp.xy.length >= 4) T.put(rInner, 'residual', { k: 'path', xy: rp.xy, starts: rp.starts, stroke: { color: c, width: 1.25 } });
    if (rp.xy.length) T.put(rInner, 'residual', { k: 'markers', shape: 'circle', xy: rp.xy, size: 2, color: c });
    if (pickX !== null) vline(rInner, pickX, L.resY, L.resH, th.accent, 1.5);
    if (hoverX !== null) vline(rInner, hoverX, L.resY, L.resH, th.ink2, 1, [2, 2]);
    items.push({ k: 'clip', x: L.plotX, y: L.resY, w: L.plotW, h: L.resH, items: rInner });
    // K27c (BL707): the line's name on the right where the levels are not: below rising ones, above falling ones.
    const up = s.levels[s.levels.length - 1] >= s.levels[0];
    T.put(items, 'line', textItem(w.line, L.plotX + L.plotW - 6, up ? L.plotY + L.plotH - 4 : L.plotY + 4, font(th.sans, 10.5, '600'), th.ink2, 'right', up ? 'bottom' : 'top', { maxWidth: L.plotW / 2 }));
  } else if (L.kind === 'inl') {
    T.add('inl', w.inl, 'line', c, 'main');
    T.add('band', `${w.inl} ±`, 'band', c, 'main');
    if (input.compare) T.add('compare', input.compare.label, 'line', th.ink2, 'main');
    (input.poly ?? []).forEach((p, j) => T.add(p.id ?? `poly:${p.degree}`, p.label, 'line', j ? th.ink : th.ink2, 'main'));
    lsbTicks.push(...axes(items, th, L, L.y0, L.y1, L.plotY, L.plotH, `${w.inl} (${ul})`, w.code, false, true, xTicks));
    // The band: each piece's upper edge forward, lower edge back.
    const up = pieces(s.codes, Array.from(s.inl, (v, i) => v + (finite(s.inlBar[i]) ? s.inlBar[i] : 0)), s.breakBefore, X, Y, L.x0, L.x1);
    const dn = pieces(s.codes, Array.from(s.inl, (v, i) => v - (finite(s.inlBar[i]) ? s.inlBar[i] : 0)), s.breakBefore, X, Y, L.x0, L.x1);
    const n = up.xy.length / 2;
    for (let k = 0; k < up.starts.length && up.starts.length === dn.starts.length; k++) {
      const a = up.starts[k];
      const b = k + 1 < up.starts.length ? up.starts[k + 1] : n;
      const poly: number[] = [];
      for (let i = a; i < b; i++) poly.push(up.xy[2 * i], up.xy[2 * i + 1]);
      for (let i = b - 1; i >= a; i--) poly.push(dn.xy[2 * i], dn.xy[2 * i + 1]);
      if (poly.length >= 4) T.put(inner, 'band', { k: 'path', xy: Float64Array.from(poly), close: true, fill: c, alpha: 0.18 });
    }
    guides(inner);
    hline(inner, L, Y(0), th.axis, 1.5);
    // L12b: the other INL (pooled or drift-corrected), faint and dashed under the shown one.
    if (input.compare) {
      const o = input.compare.series;
      const q = pieces(o.codes, o.inl, o.breakBefore, X, Y, L.x0, L.x1);
      compared = q.xy.length / 2;
      if (compared >= 2) T.put(inner, 'compare', { k: 'path', xy: q.xy, starts: q.starts, stroke: { color: th.ink2, width: 1.25, dash: [5, 3] }, alpha: 0.8 });
      if (compared) T.put(inner, 'compare', textItem(`╌ ${input.compare.label}`, L.plotX + L.plotW - 6, L.plotY + 4, font(th.sans, 10.5, '600'), th.ink2, 'right', 'top', { maxWidth: L.plotW / 2 }));
    }
    const p = pieces(s.codes, s.inl, s.breakBefore, X, Y, L.x0, L.x1);
    marks = p.xy.length / 2;
    if (marks >= 2) T.put(inner, 'inl', { k: 'path', xy: p.xy, starts: p.starts, stroke: { color: c, width: 1.5 } });
    if (marks) T.put(inner, 'inl', { k: 'markers', shape: 'circle', xy: p.xy, size: marks > 300 ? 1.5 : 2.5, color: c });
    // L13b: the polynomial INL (2nd order dashed, 3rd dotted) over the measured codes in view, named top left.
    const [m0, m1] = range(s.codes);
    const pc0 = Math.max(m0, L.x0);
    const pc1 = Math.min(m1, L.x1);
    (input.poly ?? []).forEach((p, j) => {
      const id = p.id ?? `poly:${p.degree}`;
      const col = j ? th.ink : th.ink2;
      if (pc1 > pc0 || m1 === m0) {
        const xy: number[] = [];
        const n = Math.max(2, Math.min(400, Math.round(Math.abs(X(pc1) - X(pc0)) / 2)));
        for (let i = 0; i <= n; i++) {
          const code = pc0 + ((pc1 - pc0) * i) / n;
          const x = (code - p.centre) / (p.half || 1);
          let y = 0;
          for (let q = p.coef.length - 1; q >= 0; q--) y = y * x + p.coef[q];
          xy.push(X(code), Y(y * k));
        }
        T.put(inner, id, { k: 'path', xy: Float64Array.from(xy), stroke: { color: col, width: 1.5, dash: p.id ? [9, 3, 2, 3] : p.degree === 2 ? [7, 3] : [2, 2] } });
      }
      T.put(inner, id, textItem(`${p.id ? '╍' : p.degree === 2 ? '╌' : '┈'} ${p.label}`, L.plotX + 6, L.plotY + 4 + j * 13, font(th.sans, 10.5, '600'), col, 'left', 'top', { maxWidth: L.plotW / 2 }));
      if (!T.hidden(id)) polys++;
    });
    if (input.pick !== null) {
      const i = s.codes.indexOf(input.pick);
      if (i >= 0 && finite(s.inl[i])) inner.push({ k: 'markers', shape: 'circle', xy: Float64Array.of(X(s.codes[i]), Y(s.inl[i])), size: 5, color: th.accent });
    }
  } else if (L.kind === 'dnl') {
    T.add('dnl', w.dnl, 'bars', c, 'main');
    T.add('bars', `${w.dnl} ±`, 'guide', th.ink, 'main');
    if (s.majorCarry >= 0 && finite(s.dnl[s.majorCarry])) T.add('major', w.majorCarry, 'bars', th.accent, 'main');
    if (input.carries?.length) T.add('carry', 'carry steps', 'points', th.ink2, 'main');
    if (input.carries?.some((m) => finite(m.predicted))) T.add('predicted', w.predicted ?? 'predicted DNL', 'guide', th.ink, 'main');
    lsbTicks.push(...axes(items, th, L, L.y0, L.y1, L.plotY, L.plotH, `${w.dnl} (${ul})`, w.code, false, true, xTicks));
    guides(inner);
    const half = Math.max(0.5, Math.min(0.35 * Math.abs(X(1) - X(0)), 14));
    const bars: number[] = [];
    const barStarts: number[] = [];
    const gapBars: number[] = [];
    const gapStarts: number[] = [];
    const err: number[] = [];
    const y0 = Y(0);
    // K9 (BL425): bars more than a code outside the x domain shown are left out (all are in the default view).
    const shownX = (c: number) => c >= L.x0 - 1 && c <= L.x1 + 1;
    for (let j = 0; j < s.dnl.length; j++) {
      const v = s.dnl[j];
      if (!finite(v) || j === s.majorCarry || !shownX(s.stepCode[j])) continue;
      const x = X(s.stepCode[j]);
      const [arr, st] = s.stepGap[j] ? [gapBars, gapStarts] : [bars, barStarts];
      st.push(arr.length / 2);
      arr.push(x - half, y0, x + half, y0, x + half, Y(v), x - half, Y(v));
    }
    if (bars.length) T.put(inner, 'dnl', { k: 'path', xy: Float64Array.from(bars), starts: barStarts, fill: c, alpha: 0.85 });
    if (gapBars.length) T.put(inner, 'dnl', { k: 'path', xy: Float64Array.from(gapBars), starts: gapStarts, fill: c, alpha: 0.35 });
    for (let j = 0; j < s.dnl.length; j++) {
      const v = s.dnl[j];
      if (!finite(v) || !shownX(s.stepCode[j])) continue;
      marks++;
      const b = s.dnlBar[j];
      if (!finite(b) || b <= 0) continue;
      const x = X(s.stepCode[j]);
      const cap = Math.min(half, 4);
      err.push(x, Y(v - b), x, Y(v + b), x - cap, Y(v - b), x + cap, Y(v - b), x - cap, Y(v + b), x + cap, Y(v + b));
    }
    const mc = s.majorCarry;
    // L13b: every major-carry and segment step gets a small triangle under the plot's top edge (or over its bottom edge
    // when the step goes up), the largest ones the bit's name; the table's major carry keeps its own label with the bit.
    const cm = input.carries ?? [];
    const mcMark = mc >= 0 ? cm.find((m) => m.code === s.stepCode[mc]) : undefined;
    const tri: number[] = [];
    const showCarries = !T.hidden('carry');
    for (const m of cm) {
      const x = X(m.code);
      if (x < L.plotX || x > L.plotX + L.plotW) continue;
      const up = m.dnl >= 0;
      tri.push(x, up ? L.plotY + L.plotH - 5 : L.plotY + 5);
      if (showCarries) carries++;
      if (m.label && w.carry) {
        if (showCarries) carryLabels.push(`${m.code}:${w.carry(m)}`);
        if (m === mcMark) continue;
        const at = carryLabelPlace(L, input.guides, input.kind, up, k);
        const ty = at.line !== null ? Y(at.line) + (up ? -3 : 3) : up ? L.plotY + L.plotH - at.off : L.plotY + at.off;
        T.put(inner, 'carry', textItem(w.carry(m), x, ty, font(th.sans, 10, '600'), th.ink2, 'center', up ? 'bottom' : 'top'));
      }
    }
    if (tri.length) T.put(inner, 'carry', { k: 'markers', shape: 'triangle', xy: Float64Array.from(tri), size: 3, color: th.ink2, alpha: 0.75 });
    // K9 (BL290): what the bit weights predict for each carry step, a short level tick across its bar.
    const ticks: number[] = [];
    const tw = half + 2;
    for (const m of cm) {
      const x = X(m.code);
      if (!finite(m.predicted) || x < L.plotX - tw || x > L.plotX + L.plotW + tw) continue;
      const y = Math.round(Y(m.predicted * k)) + 0.5;
      ticks.push(x - tw, y, x + tw, y);
    }
    if (!T.hidden('predicted')) predicted = ticks.length / 4;
    if (mc >= 0 && finite(s.dnl[mc])) {
      const x = X(s.stepCode[mc]);
      T.put(inner, 'major', { k: 'rect', x: x - half, y: Math.min(y0, Y(s.dnl[mc])), w: 2 * half, h: Math.abs(Y(s.dnl[mc]) - y0), fill: th.accent, alpha: 0.85 });
      // The words on the other side of the zero line from the bar.
      const below = s.dnl[mc] < 0;
      // E4c: on the side away from the plot's middle when it fits, else on the other side, else shorter (the legend
      // names the bar): estimated at 0.62 em, more than any of the fonts' bold digits and letters.
      const bit = mcMark && w.carry ? ` (${w.carry(mcMark)})` : '';
      const prefer = x > L.plotX + L.plotW / 2 ? 'left' : 'right';
      const room = { left: x - half - 3 - L.plotX - 2, right: L.plotX + L.plotW - 2 - (x + half + 3) };
      const fit = fitSide(carryTexts(w.majorCarry, s.stepPrev[mc], s.stepCode[mc], bit), prefer, room, (t) => t.length * 10.5 * 0.62);
      const tx = fit.side === 'left' ? x - half - 3 : x + half + 3;
      const same = fit.side === prefer && fit.text.length === carryTexts(w.majorCarry, s.stepPrev[mc], s.stepCode[mc], bit)[0].length;
      // K9 (BL436): beside the bar's end, where the plot is free, when the bar is long enough; else over the zero line.
      const end = Y(s.dnl[mc]);
      const far = Math.abs(end - y0) >= MAJOR_FAR_PX;
      const ty = far ? Math.max(L.plotY + 8, Math.min(L.plotY + L.plotH - 8, end)) : below ? y0 - 4 : y0 + 4;
      T.put(inner, 'major', textItem(fit.text, tx, ty, font(th.sans, 10.5, '600'), th.accent, fit.side === 'left' ? 'right' : 'left', far ? 'middle' : below ? 'bottom' : 'top', { maxWidth: same ? L.plotW / 2 : Math.max(10, room[fit.side]) }));
    }
    hline(inner, L, y0, th.axis, 1.5);
    if (ticks.length) T.put(inner, 'predicted', { k: 'path', xy: Float64Array.from(ticks), segments: true, stroke: { color: th.ink, width: 2 } });
    if (err.length) T.put(inner, 'bars', { k: 'path', xy: Float64Array.from(err), segments: true, stroke: { color: th.ink, width: 1 } });
  } else {
    T.add('bins', w.count, 'bars', c, 'main');
    axes(items, th, L, L.y0, L.y1, L.plotY, L.plotH, w.count, `${w.dnlValue} (${ul})`, false, false);
    const bars: number[] = [];
    const starts: number[] = [];
    const y0 = Y(0);
    for (let b = 0; b < L.counts.length; b++) {
      if (!L.counts[b]) continue;
      marks += L.counts[b];
      const a = X(L.binLo + b * L.binW) + 0.5;
      const z = X(L.binLo + (b + 1) * L.binW) - 0.5;
      starts.push(bars.length / 2);
      bars.push(a, y0, z, y0, z, Y(L.counts[b]), a, Y(L.counts[b]));
    }
    if (bars.length) T.put(inner, 'bins', { k: 'path', xy: Float64Array.from(bars), starts, fill: c, alpha: 0.85 });
    for (const g of [input.guides.half ? 0.5 : NaN, input.guides.one ? 1 : NaN]) {
      if (!finite(g)) continue;
      for (const v of [g * k, -g * k]) if (v > L.x0 && v < L.x1) T.put(inner, g === 1 ? 'one' : 'half', vlineItem(Math.round(X(v)) + 0.5, L.plotY, L.plotH, g === 1 ? th.ink : th.ink2, 1, g === 1 ? [7, 3] : [4, 3]));
    }
    if (finite(lim)) for (const v of [lim * k, -lim * k]) if (v > L.x0 && v < L.x1) T.put(inner, 'limit', vlineItem(Math.round(X(v)) + 0.5, L.plotY, L.plotH, th.excluded, 1.5, LIMIT_DASH));
    vline(inner, Math.round(X(0)) + 0.5, L.plotY, L.plotH, th.axis, 1.5);
    // The picked code's step: its bin outlined.
    const j = input.pick === null ? -1 : s.stepCode.indexOf(input.pick);
    if (j >= 0 && finite(s.dnl[j])) {
      const b = Math.min(L.counts.length - 1, Math.max(0, Math.floor((s.dnl[j] - L.binLo) / L.binW)));
      const a = X(L.binLo + b * L.binW);
      const z = X(L.binLo + (b + 1) * L.binW);
      inner.push({ k: 'rect', x: a, y: Y(L.counts[b]), w: z - a, h: y0 - Y(L.counts[b]), stroke: { color: th.accent, width: 2 } });
    }
  }
  if (L.kind !== 'hist') {
    if (pickX !== null) vline(inner, pickX, L.plotY, L.plotH, th.accent, 1.5);
    if (hoverX !== null) vline(inner, hoverX, L.plotY, L.plotH, th.ink2, 1, [2, 2]);
  }
  items.push({ k: 'clip', x: L.plotX, y: L.plotY, w: L.plotW, h: L.plotH, items: inner });
  return { list: { width: input.width, height: input.height, items: ratioItems(items, input.ratio) }, marks, gaps, lsbTicks, carries, carryLabels, polys, compared, predicted, codeTicks: xTicks, traces: T.done(), panels: resultsPanels(L) };
}
