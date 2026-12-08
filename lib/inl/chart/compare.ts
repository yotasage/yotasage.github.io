/**
 * L8b: the comparison charts of D12's chart module (design.md "Charts"), display lists for the plotter's writers like
 * results.ts: Runs (each included run's INL on its own line overlaid with the pooled INL bold, or each run's level
 * minus the pooled level in LSB, and the code × run map of those differences on a diverging scale with its legend),
 * Drift (one code's visits over clock time with their bars, the runs as bands, the pooled level), Logs (every log's
 * INL against its own codes, the pair's differential too) and Pair (P, N on P's codes and the differential overlaid
 * or side by side, the common mode against code with its median and range). LSB axes are plain decimals, volts and
 * seconds carry their SI prefix.
 */
import { linearTicks, prefixedAxisLabel, timeTicks } from '../../plotter/ticks';
import { textItem, type DisplayItem, type DisplayList } from '../../plotter/scene/list';
import type { LinearityResult, PooledLevel, RunLinearity } from '../linearityTypes';
import { axes, hline, limitOf, LIMIT_DASH, padded, pieces, range, resultsSeries, TICK_PX, vline, xOfValue, type CodeAxis, type Guides, type ResultsSeries } from './results';
import { drawNoise, noiseLayout, type NoiseData } from './noise';
import { font, runColour, type ChartTheme } from './theme';

export type CompareKind = 'runs' | 'drift' | 'logs' | 'pair' | 'noise' | 'updown';
export const COMPARE_KINDS: readonly CompareKind[] = ['runs', 'drift', 'logs', 'pair', 'noise', 'updown'];

const finite = (v: number) => Number.isFinite(v);

/** One line over codes: INL (or a difference) per code, its bar, breaks at missing codes. */
export interface CodeLine {
  name: string;
  colour: string;
  codes: Float64Array;
  values: Float64Array;
  bars: Float64Array | null;
  breakBefore: Uint8Array | null;
  bold?: boolean;
}

export const lineOfSeries = (s: ResultsSeries, name: string, colour: string, bold = false, bars = false): CodeLine => ({
  name, colour, codes: s.codes, values: s.inl, bars: bars ? s.inlBar : null, breakBefore: s.breakBefore, bold,
});

// ---- Runs ----

export interface RunLine {
  run: number;
  name: string;
  colour: string;
  /** The run's INL on its own line over its own codes (null when it has none); not drawn: see `inl`. */
  series: ResultsSeries | null;
  /** Per pooled code: the run's INL on the pooled line, `runInl` (NaN where the run lacks the code). */
  inl: Float64Array;
  /** Per pooled code: the run's level − the pooled level, in the pooled line's LSB (NaN where the run lacks the code). */
  diff: Float64Array;
}

export interface RunsData {
  pooled: ResultsSeries;
  runs: RunLine[];
  /** Largest |run − pooled| (LSB) and the largest spread between runs at one code (V), with that code. */
  maxAbs: number;
  spreadV: number;
  spreadCode: number;
  /** Largest |run − the counted run before it| (V), as the core's `differences`. */
  stepV: number;
  /** Largest |run INL − pooled INL| (LSB) of the overlay, and its code. */
  inlMaxAbs: number;
  inlMaxCode: number;
}

/**
 * D9 "normalised per run", the overlay's rule (L8c): the run's levels v are mapped onto the pooled levels P shown by
 * its own offset and gain, fitted by least squares on the codes it shares with them (v ≈ a + b·P; with fewer than 3
 * shared codes the mean offset alone), z = (v − a)/b, and taken against the pooled line:
 * INL_run(c) = INL_pooled(c) + (z_c − P_c)/LSB. A full run so keeps its own shape and a partial run is comparable,
 * where its own end-point line over a subset of codes would tilt it.
 */
export function runInl(pooled: ResultsSeries, r: RunLinearity): Float64Array {
  const own = new Map(r.table.levels.map((lv) => [lv.code, lv.value]));
  const n = pooled.codes.length;
  const v = new Float64Array(n).fill(NaN);
  let k = 0;
  let mp = 0;
  let mv = 0;
  for (let i = 0; i < n; i++) {
    v[i] = own.get(pooled.codes[i]) ?? NaN;
    if (finite(v[i]) && finite(pooled.levels[i])) (k++, (mp += pooled.levels[i]), (mv += v[i]));
  }
  const out = new Float64Array(n).fill(NaN);
  if (!k) return out;
  mp /= k;
  mv /= k;
  let spp = 0;
  let spv = 0;
  for (let i = 0; i < n; i++) {
    if (!finite(v[i]) || !finite(pooled.levels[i])) continue;
    spp += (pooled.levels[i] - mp) ** 2;
    spv += (pooled.levels[i] - mp) * (v[i] - mv);
  }
  const b = k >= 3 && spp > 0 && spv / spp > 0 ? spv / spp : 1;
  const a = mv - b * mp;
  for (let i = 0; i < n; i++) if (finite(v[i])) out[i] = pooled.inl[i] + ((v[i] - a) / b - pooled.levels[i]) / pooled.lsb;
  return out;
}

/** The Runs overlay's lines: each run's INL on the pooled line (`runInl`), the pooled INL bold on top. */
export function runLines(d: RunsData, pooledName: string, ink: string): CodeLine[] {
  return [
    ...d.runs.map((r) => ({ name: r.name, colour: r.colour, codes: d.pooled.codes, values: r.inl, bars: null, breakBefore: d.pooled.breakBefore })),
    lineOfSeries(d.pooled, pooledName, ink, true),
  ];
}

/** The included runs of a result against its combined table, `name(run)` naming each. */
export function runsData(lin: LinearityResult, interval: '95' | 'u', name: (run: number) => string): RunsData | null {
  const pooled = resultsSeries(lin.table, interval);
  if (!pooled) return null;
  const lsb = pooled.lsb;
  const runs: RunLine[] = [];
  for (const r of lin.runs) {
    if (!r.included) continue;
    const own = new Map(r.table.levels.map((lv) => [lv.code, lv.value]));
    const diff = new Float64Array(pooled.codes.length);
    for (let i = 0; i < diff.length; i++) {
      const v = own.get(pooled.codes[i]);
      diff[i] = v === undefined ? NaN : (v - pooled.levels[i]) / lsb;
    }
    runs.push({ run: r.run, name: name(r.run), colour: runColour(r.run), series: resultsSeries(r.table, interval), inl: runInl(pooled, r), diff });
  }
  let inlMaxAbs = 0;
  let inlMaxCode = NaN;
  for (const r of runs) {
    for (let i = 0; i < r.inl.length; i++) {
      const d = Math.abs(r.inl[i] - pooled.inl[i]);
      if (finite(d) && d > inlMaxAbs) [inlMaxAbs, inlMaxCode] = [d, pooled.codes[i]];
    }
  }
  let maxAbs = 0;
  let spread = 0;
  let spreadCode = NaN;
  for (let i = 0; i < pooled.codes.length; i++) {
    let lo = Infinity;
    let hi = -Infinity;
    for (const r of runs) {
      const d = r.diff[i];
      if (!finite(d)) continue;
      maxAbs = Math.max(maxAbs, Math.abs(d));
      lo = Math.min(lo, d);
      hi = Math.max(hi, d);
    }
    if (hi > lo && hi - lo > spread) {
      spread = hi - lo;
      spreadCode = pooled.codes[i];
    }
  }
  let step = 0;
  for (let k = 1; k < runs.length; k++) {
    for (let i = 0; i < pooled.codes.length; i++) {
      const d = runs[k].diff[i] - runs[k - 1].diff[i];
      if (finite(d)) step = Math.max(step, Math.abs(d));
    }
  }
  return { pooled, runs, maxAbs, spreadV: spread * Math.abs(lsb), spreadCode, stepV: step * Math.abs(lsb), inlMaxAbs, inlMaxCode };
}

// ---- Up against down (F24) ----

export interface UpDownData {
  /** The rising runs' mean INL, the falling runs' and (with both) up − down, the hysteresis per code, bold. */
  lines: CodeLine[];
  upRuns: number;
  downRuns: number;
  /** Largest |up − down| (LSB) and its code (NaN when the runs go one way). */
  maxAbs: number;
  maxCode: number;
}

/**
 * The counted runs split by their direction in code (`dir(run)`: +1 rising, −1 falling), each group's INL the mean of
 * its runs' INL on the pooled line (`runInl`, so offset and gain drift between runs does not show as hysteresis).
 */
export function updownData(d: RunsData, dir: (run: number) => number, words: { up: string; down: string; diff: string }, colours: readonly [string, string, string]): UpDownData {
  const n = d.pooled.codes.length;
  const mean = (want: number) => {
    const sum = new Float64Array(n);
    const k = new Float64Array(n);
    let runs = 0;
    for (const r of d.runs) {
      if (dir(r.run) !== want) continue;
      runs++;
      for (let i = 0; i < n; i++) if (finite(r.inl[i])) (sum[i] += r.inl[i]), k[i]++;
    }
    return { runs, v: Float64Array.from(sum, (x, i) => (k[i] ? x / k[i] : NaN)) };
  };
  const up = mean(1);
  const dn = mean(-1);
  const line = (name: string, colour: string, values: Float64Array, bold = false): CodeLine => ({ name, colour, codes: d.pooled.codes, values, bars: null, breakBefore: d.pooled.breakBefore, bold });
  const lines: CodeLine[] = [];
  if (up.runs) lines.push(line(words.up, colours[0], up.v));
  if (dn.runs) lines.push(line(words.down, colours[1], dn.v));
  let maxAbs = NaN;
  let maxCode = NaN;
  if (up.runs && dn.runs) {
    const diff = Float64Array.from(up.v, (u, i) => u - dn.v[i]);
    maxAbs = 0;
    for (let i = 0; i < n; i++) if (finite(diff[i]) && Math.abs(diff[i]) > maxAbs) [maxAbs, maxCode] = [Math.abs(diff[i]), d.pooled.codes[i]];
    lines.push(line(words.diff, colours[2], diff, true));
  }
  return { lines, upRuns: up.runs, downRuns: dn.runs, maxAbs, maxCode };
}

/** Diverging colour of `t` in [−1, 1]: blue below, a light neutral at 0, vermilion above (Okabe–Ito ends). */
export function divergingColour(t: number): string {
  const c = Math.max(-1, Math.min(1, t));
  const mid = [0xf4, 0xf1, 0xec];
  const end = c < 0 ? [0x00, 0x72, 0xb2] : [0xd5, 0x5e, 0x00];
  const f = Math.abs(c);
  const ch = (i: number) => Math.round(mid[i] + (end[i] - mid[i]) * f);
  return `rgb(${ch(0)}, ${ch(1)}, ${ch(2)})`;
}

/** Colour bins of the map (each side), so the cells are a few filled paths rather than one item each. */
const MAP_BINS = 8;

// ---- Drift ----

export interface DriftPoint {
  /** Middle of the visit, ms on the log's own clock. */
  ms: number;
  startMs: number;
  endMs: number;
  mean: number;
  bar: number;
  run: number;
  /** Counted in the level (role `run`). */
  used: boolean;
}

export interface DriftData {
  code: number;
  points: DriftPoint[];
  runs: Array<{ run: number; name: string; fromMs: number; toMs: number }>;
  pooled: PooledLevel | null;
  pooledBar: number;
  timed: boolean;
}

// ---- Layout and input ----

export interface CompareWords {
  code: string;
  inl: string;
  diff: string;
  pooled: string;
  level: string;
  time: string;
  clock: string;
  cm: string;
  /** "median −3.02990 V · range 1.09 mV", made by the page. */
  cmNote: string;
  /** "Code 31" and the like over the drift chart. */
  driftTitle: string;
  map: string;
  noRuns: string;
  /** L8c: the noise chart's axes and the fitted line's name. */
  sigma?: string;
  levelV?: string;
  fit?: string;
}

export interface ComparePanel extends CodeAxis {
  plotY: number;
  plotH: number;
  y0: number;
  y1: number;
}

export interface CompareLayout {
  kind: CompareKind;
  /** The INL panels (one, or three for the pair side by side) and the strip below (map or common mode). */
  panels: ComparePanel[];
  strip: ComparePanel | null;
  /** Runs: the map's rows, Drift: the time axis (ms) in `x0`/`x1` of panels[0]. */
  rows: number;
}

export interface CompareInput {
  width: number;
  height: number;
  kind: CompareKind;
  theme: ChartTheme;
  guides: Guides;
  pick: number | null;
  hover: number | null;
  words: CompareWords;
  utc?: boolean;
  /** Runs: the data and the difference view; Logs: the lines; Pair: P, N on P's codes, the differential, side by side. */
  runs?: RunsData | null;
  diffView?: boolean;
  lines?: CodeLine[];
  side?: boolean;
  cm?: { levels: PooledLevel[]; median: number; min: number; max: number; colour: string } | null;
  drift?: DriftData | null;
  /** L8c: the noise chart's data. */
  noise?: NoiseData | null;
}

export interface CompareChart {
  list: DisplayList;
  layout: CompareLayout;
  /** Lines (or drift points) drawn, map cells filled, LSB tick labels. */
  marks: number;
  cells: number;
  lsbTicks: string[];
}

const PLOT_X = 58;
const RIGHT = 12;
const TOP = 14;
const X_AXIS = 34;
const LEGEND_H = 24;

function linesRange(lines: readonly CodeLine[], g: number): [number, number, number, number] {
  let c0 = Infinity;
  let c1 = -Infinity;
  let lo = -g;
  let hi = g;
  for (const l of lines) {
    const [a, b] = range(l.codes);
    c0 = Math.min(c0, a);
    c1 = Math.max(c1, b);
    const [p, q] = range(l.values, l.bars ?? undefined);
    lo = Math.min(lo, p, 0);
    hi = Math.max(hi, q, 0);
  }
  if (!(c1 >= c0)) [c0, c1] = [0, 1];
  const [y0, y1] = padded(lo, hi, 0.02);
  return [c0 - 0.75, c1 + 0.75, y0, y1];
}

/** The lines each panel draws (Runs: the runs and the pooled one, or the differences; Logs: input.lines; Pair: one or three). */
function panelLines(input: CompareInput): CodeLine[][] {
  if (input.kind === 'runs') {
    const d = input.runs;
    if (!d) return [[]];
    if (input.diffView) {
      const zero: CodeLine = { name: input.words.pooled, colour: input.theme.ink, codes: d.pooled.codes, values: new Float64Array(d.pooled.codes.length), bars: null, breakBefore: d.pooled.breakBefore, bold: true };
      return [[zero, ...d.runs.map((r) => ({ name: r.name, colour: r.colour, codes: d.pooled.codes, values: r.diff, bars: null, breakBefore: d.pooled.breakBefore }))]];
    }
    return [runLines(d, input.words.pooled, input.theme.ink)];
  }
  const lines = input.lines ?? [];
  if (input.kind === 'pair' && input.side) return lines.map((l) => [l]);
  return [lines];
}

export function compareLayout(input: CompareInput): CompareLayout {
  const { width, height, kind } = input;
  const plotW = Math.max(10, width - PLOT_X - RIGHT);
  const lim = input.kind === 'runs' && input.diffView ? NaN : limitOf(input.guides, kind);
  const g = Math.max(input.guides.one ? 1 : input.guides.half ? 0.5 : 0, Number.isFinite(lim) ? lim : 0);
  const L: CompareLayout = { kind, panels: [], strip: null, rows: 0 };
  if (kind === 'noise') {
    L.panels.push(noiseLayout(input.noise ?? null, width, height));
    return L;
  }
  if (kind === 'drift') {
    const d = input.drift;
    const plotX = 70;
    const pw = Math.max(10, width - plotX - RIGHT);
    let t0 = Infinity;
    let t1 = -Infinity;
    for (const p of d?.points ?? []) {
      t0 = Math.min(t0, p.startMs);
      t1 = Math.max(t1, p.endMs);
    }
    if (!(t1 > t0)) [t0, t1] = [0, 1000];
    const pad = (t1 - t0) * 0.04;
    // Visits left out (short, outside the runs) can carry bars far wider than the rest: their means count, their bars not.
    const vals = (d?.points ?? []).map((p) => p.mean);
    const bars = (d?.points ?? []).map((p) => (p.used ? p.bar : 0));
    if (d?.pooled) {
      vals.push(d.pooled.value);
      bars.push(d.pooledBar);
    }
    const [lo, hi] = range(vals, bars);
    const [y0, y1] = padded(lo, hi, Math.max(Math.abs(lo + hi) * 1e-7, 1e-7));
    L.panels.push({ plotX, plotW: pw, x0: t0 - pad, x1: t1 + pad, plotY: TOP + 14, plotH: Math.max(10, height - TOP - 14 - X_AXIS), y0, y1 });
    return L;
  }
  const groups = panelLines(input);
  let stripH = 0;
  if (kind === 'runs' && input.runs) {
    L.rows = input.runs.runs.length;
    stripH = L.rows ? Math.min(Math.max(L.rows * 14, 24), Math.round(height * 0.3)) : 0;
  } else if (kind === 'pair' && input.cm) stripH = Math.max(40, Math.round((height - TOP) * 0.3));
  const below = kind === 'runs' ? (stripH ? stripH + 8 + LEGEND_H : 0) : stripH ? stripH + X_AXIS : 0;
  const avail = Math.max(30, height - TOP - X_AXIS - below);
  const all = groups.flat();
  const [x0, x1, y0, y1] = linesRange(all, g);
  if (groups.length === 3 && width >= 600) {
    const gap = 14;
    const w3 = (plotW - 2 * (gap + PLOT_X - 10)) / 3;
    for (let k = 0; k < 3; k++) L.panels.push({ plotX: PLOT_X + k * (w3 + gap + PLOT_X - 10), plotW: Math.max(10, w3), x0, x1, plotY: TOP, plotH: avail, y0, y1 });
  } else if (groups.length === 3) {
    const h3 = (avail - 2 * X_AXIS) / 3;
    for (let k = 0; k < 3; k++) L.panels.push({ plotX: PLOT_X, plotW, x0, x1, plotY: TOP + k * (h3 + X_AXIS), plotH: Math.max(10, h3), y0, y1 });
  } else L.panels.push({ plotX: PLOT_X, plotW, x0, x1, plotY: TOP, plotH: avail, y0, y1 });
  if (stripH) {
    const last = L.panels[L.panels.length - 1];
    const sy = last.plotY + last.plotH + X_AXIS;
    if (kind === 'runs') L.strip = { plotX: PLOT_X, plotW, x0, x1, plotY: sy, plotH: stripH, y0: 0, y1: L.rows };
    else {
      const lv = input.cm!.levels;
      const [a, b] = range(lv.map((q) => q.value), lv.map((q) => q.u));
      const [s0, s1] = padded(Math.min(a, input.cm!.min), Math.max(b, input.cm!.max), Math.max(Math.abs(a) * 1e-7, 1e-7));
      L.strip = { plotX: PLOT_X, plotW, x0, x1, plotY: sy, plotH: stripH, y0: s0, y1: s1 };
    }
  }
  return L;
}

/** The code nearest to `px` among `codes` on a panel (null when none). */
export function nearestCode(P: CodeAxis, codes: ArrayLike<number>, px: number): number | null {
  let best: number | null = null;
  let bestD = Infinity;
  for (let i = 0; i < codes.length; i++) {
    const d = Math.abs(xOfValue(P, codes[i]) - px);
    if (d < bestD) {
      bestD = d;
      best = codes[i];
    }
  }
  return best;
}

/** The panel under `px` (the pair side by side has three), or the first. */
export function panelAt(L: CompareLayout, px: number): ComparePanel {
  return L.panels.find((p) => px >= p.plotX && px <= p.plotX + p.plotW) ?? L.panels[0];
}

/** The drift point nearest to `px` (−1 when none). */
export function driftPointAt(L: CompareLayout, d: DriftData | null | undefined, px: number): number {
  const P = L.panels[0];
  let best = -1;
  let bestD = 24;
  for (let i = 0; i < (d?.points.length ?? 0); i++) {
    const dd = Math.abs(xOfValue(P, d!.points[i].ms) - px);
    if (dd < bestD) {
      bestD = dd;
      best = i;
    }
  }
  return best;
}

/** A row of coloured names at the top of a panel. */
function legend(out: DisplayItem[], P: ComparePanel, lines: readonly CodeLine[], th: ChartTheme): void {
  let x = P.plotX + 6;
  const f = font(th.sans, 10.5, '600');
  for (const l of lines) {
    if (x > P.plotX + P.plotW - 30) break;
    out.push({ k: 'rect', x, y: P.plotY + 8, w: 10, h: l.bold ? 3 : 2, fill: l.colour });
    out.push(textItem(l.name, x + 13, P.plotY + 9, f, l.colour, 'left', 'middle'));
    x += 13 + l.name.length * 6.4 + 12;
  }
}

function drawLines(input: CompareInput, items: DisplayItem[], P: ComparePanel, lines: readonly CodeLine[], yLabel: string, ticks: string[]): number {
  const th = input.theme;
  ticks.push(...axes(items, th, P, P.y0, P.y1, P.plotY, P.plotH, yLabel, input.words.code, false, true));
  const inner: DisplayItem[] = [];
  const X = (v: number) => xOfValue(P, v);
  const Y = (v: number) => P.plotY + P.plotH - ((v - P.y0) / (P.y1 - P.y0)) * P.plotH;
  if (input.guides.half) for (const g of [0.5, -0.5]) if (g > P.y0 && g < P.y1) hline(inner, P, Y(g), th.ink2, 1, [4, 3]);
  if (input.guides.one) for (const g of [1, -1]) if (g > P.y0 && g < P.y1) hline(inner, P, Y(g), th.ink, 1, [7, 3]);
  const lim = input.kind === 'runs' && input.diffView ? NaN : limitOf(input.guides, input.kind);
  if (finite(lim)) for (const g of [lim, -lim]) if (g > P.y0 && g < P.y1) hline(inner, P, Y(g), th.excluded, 1.5, LIMIT_DASH);
  hline(inner, P, Y(0), th.axis, 1.5);
  let marks = 0;
  // Thin lines first, the bold (pooled) one on top.
  for (const l of [...lines].sort((a, b) => Number(!!a.bold) - Number(!!b.bold))) {
    if (l.bars) {
      const up = pieces(l.codes, Array.from(l.values, (v, i) => v + (finite(l.bars![i]) ? l.bars![i] : 0)), l.breakBefore, X, Y);
      const dn = pieces(l.codes, Array.from(l.values, (v, i) => v - (finite(l.bars![i]) ? l.bars![i] : 0)), l.breakBefore, X, Y);
      const n = up.xy.length / 2;
      for (let k = 0; k < up.starts.length && up.starts.length === dn.starts.length; k++) {
        const a = up.starts[k];
        const b = k + 1 < up.starts.length ? up.starts[k + 1] : n;
        const poly: number[] = [];
        for (let i = a; i < b; i++) poly.push(up.xy[2 * i], up.xy[2 * i + 1]);
        for (let i = b - 1; i >= a; i--) poly.push(dn.xy[2 * i], dn.xy[2 * i + 1]);
        if (poly.length >= 4) inner.push({ k: 'path', xy: Float64Array.from(poly), close: true, fill: l.colour, alpha: 0.14 });
      }
    }
    const p = pieces(l.codes, l.values, l.breakBefore, X, Y);
    const n = p.xy.length / 2;
    if (!n) continue;
    marks++;
    if (n >= 2) inner.push({ k: 'path', xy: p.xy, starts: p.starts, stroke: { color: l.colour, width: l.bold ? 2.5 : 1.25 } });
    if (n <= 300) inner.push({ k: 'markers', shape: 'circle', xy: p.xy, size: l.bold ? 2.5 : 2, color: l.colour });
    if (input.pick !== null) {
      const i = l.codes.indexOf(input.pick);
      if (i >= 0 && finite(l.values[i])) inner.push({ k: 'markers', shape: 'circle', xy: Float64Array.of(X(l.codes[i]), Y(l.values[i])), size: 4.5, color: th.accent });
    }
  }
  pickHover(input, inner, P);
  items.push({ k: 'clip', x: P.plotX, y: P.plotY, w: P.plotW, h: P.plotH, items: inner });
  legend(items, P, lines, th);
  return marks;
}

function pickHover(input: CompareInput, inner: DisplayItem[], P: ComparePanel): void {
  const at = (c: number | null) => (c !== null && finite(c) ? Math.round(xOfValue(P, c)) + 0.5 : null);
  const px = at(input.pick);
  const hx = at(input.hover);
  if (px !== null) vline(inner, px, P.plotY, P.plotH, input.theme.accent, 1.5);
  if (hx !== null) vline(inner, hx, P.plotY, P.plotH, input.theme.ink2, 1, [2, 2]);
}

/** The code × run map: a column per pooled code, a row per run, quantised colours drawn as one path per bin. */
function drawMap(input: CompareInput, items: DisplayItem[], S: ComparePanel, d: RunsData): number {
  const th = input.theme;
  items.push({ k: 'rect', x: S.plotX, y: S.plotY, w: S.plotW, h: S.plotH, fill: th.plot, stroke: { color: th.grid, width: 1 } });
  const rowH = S.plotH / Math.max(1, d.runs.length);
  const m = Math.max(d.maxAbs, 1e-6);
  const bins: number[][] = Array.from({ length: 2 * MAP_BINS + 1 }, () => []);
  const starts: number[][] = Array.from({ length: 2 * MAP_BINS + 1 }, () => []);
  const X = (v: number) => xOfValue(S, v);
  let cells = 0;
  const tf = font(input.theme.sans, 10);
  d.runs.forEach((r, k) => {
    const y = S.plotY + k * rowH;
    items.push(textItem(r.name, S.plotX - 4, y + rowH / 2, tf, r.colour, 'right', 'middle', { maxWidth: S.plotX - 6 }));
    for (let i = 0; i < r.diff.length; i++) {
      const v = r.diff[i];
      if (!finite(v)) continue;
      cells++;
      const b = Math.round((v / m) * MAP_BINS) + MAP_BINS;
      const a = X(d.pooled.codes[i] - 0.5);
      const z = X(d.pooled.codes[i] + 0.5);
      starts[b].push(bins[b].length / 2);
      bins[b].push(a, y, z, y, z, y + rowH, a, y + rowH);
    }
  });
  const inner: DisplayItem[] = [];
  bins.forEach((xy, b) => {
    if (xy.length) inner.push({ k: 'path', xy: Float64Array.from(xy), starts: starts[b], fill: divergingColour((b - MAP_BINS) / MAP_BINS) });
  });
  if (input.pick !== null) {
    const a = X(input.pick - 0.5);
    inner.push({ k: 'rect', x: a, y: S.plotY + 1, w: X(input.pick + 0.5) - a, h: S.plotH - 2, stroke: { color: th.accent, width: 2 } });
  }
  if (input.hover !== null) vline(inner, Math.round(X(input.hover)) + 0.5, S.plotY, S.plotH, th.ink2, 1, [2, 2]);
  items.push({ k: 'clip', x: S.plotX, y: S.plotY, w: S.plotW, h: S.plotH, items: inner });
  // The legend: a bar from −m to +m with its ends and middle written.
  const ly = S.plotY + S.plotH + 8;
  const lw = Math.min(180, S.plotW * 0.5);
  const lx = S.plotX + S.plotW - lw;
  const n = 2 * MAP_BINS + 1;
  for (let b = 0; b < n; b++) items.push({ k: 'rect', x: lx + (b * lw) / n, y: ly, w: lw / n + 0.5, h: 8, fill: divergingColour((b - MAP_BINS) / MAP_BINS) });
  const lf = font(th.mono, TICK_PX);
  const dec = m >= 0.1 ? 3 : m >= 0.01 ? 4 : 5;
  items.push(textItem((-m).toFixed(dec).replace('-', '−'), lx, ly + 10, lf, th.ink2, 'left', 'top'));
  items.push(textItem('0', lx + lw / 2, ly + 10, lf, th.ink2, 'center', 'top'));
  items.push(textItem(`+${m.toFixed(dec)}`, lx + lw, ly + 10, lf, th.ink2, 'right', 'top'));
  items.push(textItem(input.words.map, lx - 8, ly + 4, font(th.sans, 10.5), th.ink2, 'right', 'middle', { maxWidth: Math.max(40, lx - S.plotX - 8) }));
  return cells;
}

function drawCm(input: CompareInput, items: DisplayItem[], S: ComparePanel): void {
  const th = input.theme;
  const cm = input.cm!;
  axes(items, th, S, S.y0, S.y1, S.plotY, S.plotH, `${input.words.cm} (V)`, input.words.code, true, true);
  const inner: DisplayItem[] = [];
  const X = (v: number) => xOfValue(S, v);
  const Y = (v: number) => S.plotY + S.plotH - ((v - S.y0) / (S.y1 - S.y0)) * S.plotH;
  inner.push({ k: 'rect', x: S.plotX, y: Y(cm.max), w: S.plotW, h: Math.max(1, Y(cm.min) - Y(cm.max)), fill: cm.colour, alpha: 0.1 });
  hline(inner, S, Y(cm.median), cm.colour, 1, [6, 3]);
  const codes = Float64Array.from(cm.levels, (q) => q.code);
  const vals = Float64Array.from(cm.levels, (q) => q.value);
  const p = pieces(codes, vals, null, X, Y);
  if (p.xy.length >= 4) inner.push({ k: 'path', xy: p.xy, starts: p.starts, stroke: { color: cm.colour, width: 1.25 } });
  if (p.xy.length) inner.push({ k: 'markers', shape: 'circle', xy: p.xy, size: 2, color: cm.colour });
  pickHover(input, inner, S);
  items.push({ k: 'clip', x: S.plotX, y: S.plotY, w: S.plotW, h: S.plotH, items: inner });
  items.push(textItem(input.words.cmNote, S.plotX + S.plotW - 6, S.plotY + 4, font(th.sans, 10.5, '600'), cm.colour, 'right', 'top', { maxWidth: S.plotW - 12 }));
}

function drawDrift(input: CompareInput, items: DisplayItem[], P: ComparePanel, d: DriftData): number {
  const th = input.theme;
  const tf = font(th.mono, TICK_PX);
  items.push({ k: 'rect', x: P.plotX, y: P.plotY, w: P.plotW, h: P.plotH, fill: th.plot, stroke: { color: th.grid, width: 1 } });
  const X = (ms: number) => xOfValue(P, ms);
  const Y = (v: number) => P.plotY + P.plotH - ((v - P.y0) / (P.y1 - P.y0)) * P.plotH;
  const bottom = P.plotY + P.plotH;
  const grid: number[] = [];
  const yt = linearTicks(P.y0, P.y1, { lengthPx: P.plotH, vertical: true, fontPx: TICK_PX, prefixInLabel: true, fmt: 'si' });
  for (const t of yt.ticks) {
    const py = Math.round(Y(t.value)) + 0.5;
    grid.push(P.plotX, py, P.plotX + P.plotW, py);
    items.push(textItem(t.label, P.plotX - 4, py, tf, th.ink2, 'right', 'middle'));
  }
  // Time: clock times when the log has them (seconds from an origin), else seconds from its start.
  const o = { lengthPx: P.plotW, fontPx: TICK_PX, utc: input.utc };
  const origin = Math.floor(P.x0 / 1000);
  const xt = d.timed ? timeTicks(P.x0 / 1000 - origin, P.x1 / 1000 - origin, origin, o) : linearTicks(P.x0 / 1000, P.x1 / 1000, { ...o, prefixInLabel: true, fmt: 'si' });
  for (const t of xt.ticks) {
    const ms = (d.timed ? t.value + origin : t.value) * 1000;
    const px = Math.round(X(ms)) + 0.5;
    grid.push(px, P.plotY, px, bottom);
    items.push(textItem(t.label, px, bottom + 3, tf, th.ink2, 'center', 'top'));
  }
  if (grid.length) items.push({ k: 'path', xy: Float64Array.from(grid), segments: true, stroke: { color: th.grid, width: 1 } });
  const xLabel = d.timed ? input.words.clock : prefixedAxisLabel(`${input.words.time} (s)`, xt.exp);
  items.push(textItem(xLabel, P.plotX + P.plotW / 2, bottom + 17, font(th.sans, 10.5), th.ink2, 'center', 'top'));
  items.push(textItem(prefixedAxisLabel(`${input.words.level} (V)`, yt.exp), 11, P.plotY + P.plotH / 2, font(th.sans, 10.5), th.ink2, 'center', 'middle', { rotate: -Math.PI / 2, maxWidth: P.plotH }));
  items.push(textItem(input.words.driftTitle, P.plotX, P.plotY - 4, font(th.sans, 11, '600'), th.ink, 'left', 'bottom', { maxWidth: P.plotW }));
  const inner: DisplayItem[] = [];
  // Run bands; a name that would touch the one before it moves a line down.
  let lastEnd = -Infinity;
  let row = 0;
  for (const r of d.runs) {
    const a = X(r.fromMs);
    const z = X(r.toMs);
    inner.push({ k: 'rect', x: a, y: P.plotY, w: Math.max(1, z - a), h: P.plotH, fill: runColour(r.run), alpha: 0.1 });
    const tx = Math.max(a, P.plotX) + 3;
    row = tx < lastEnd ? row + 1 : 0;
    lastEnd = tx + r.name.length * 6 + 6;
    inner.push(textItem(r.name, tx, P.plotY + 3 + row * 13, font(th.sans, 10, '600'), runColour(r.run), 'left', 'top'));
  }
  if (d.pooled) {
    const v = d.pooled.value;
    if (finite(d.pooledBar) && d.pooledBar > 0) inner.push({ k: 'rect', x: P.plotX, y: Y(v + d.pooledBar), w: P.plotW, h: Math.max(1, Y(v - d.pooledBar) - Y(v + d.pooledBar)), fill: th.ink2, alpha: 0.12 });
    hline(inner, P, Y(v), th.ink2, 1.25, [6, 3]);
  }
  const err: number[] = [];
  let marks = 0;
  for (const p of d.points) {
    const x = X(p.ms);
    if (finite(p.bar) && p.bar > 0) err.push(x, Y(p.mean - p.bar), x, Y(p.mean + p.bar), x - 3, Y(p.mean - p.bar), x + 3, Y(p.mean - p.bar), x - 3, Y(p.mean + p.bar), x + 3, Y(p.mean + p.bar));
    // The visit's span as a short bar under the point.
    inner.push({ k: 'path', xy: Float64Array.of(X(p.startMs), Y(p.mean), X(p.endMs), Y(p.mean)), stroke: { color: p.run >= 0 ? runColour(p.run) : th.outside, width: 1, ...(p.used ? {} : { dash: [3, 2] }) } });
    marks++;
  }
  if (err.length) inner.push({ k: 'path', xy: Float64Array.from(err), segments: true, stroke: { color: th.ink, width: 1 } });
  for (const p of d.points) inner.push({ k: 'markers', shape: 'circle', xy: Float64Array.of(X(p.ms), Y(p.mean)), size: 4, color: p.used && p.run >= 0 ? runColour(p.run) : th.outside });
  if (input.hover !== null && input.hover >= 0 && input.hover < d.points.length) vline(inner, Math.round(X(d.points[input.hover].ms)) + 0.5, P.plotY, P.plotH, th.ink2, 1, [2, 2]);
  items.push({ k: 'clip', x: P.plotX, y: P.plotY, w: P.plotW, h: P.plotH, items: inner });
  return marks;
}

/** The chart as a display list. Drift's `hover` is a point index, the others' a code. */
export function compareList(input: CompareInput, L: CompareLayout = compareLayout(input)): CompareChart {
  const th = input.theme;
  const w = input.words;
  const items: DisplayItem[] = [{ k: 'rect', x: 0, y: 0, w: input.width, h: input.height, fill: th.bg }];
  const lsbTicks: string[] = [];
  let marks = 0;
  let cells = 0;
  if (input.kind === 'drift') {
    if (input.drift) marks = drawDrift(input, items, L.panels[0], input.drift);
  } else if (input.kind === 'noise') {
    if (input.noise) marks = drawNoise(input, items, L.panels[0], input.noise);
  } else {
    const groups = panelLines(input);
    const yLabel = input.kind === 'runs' && input.diffView ? w.diff : `${w.inl} (LSB)`;
    // Side by side, the Y label is written once (at the left edge).
    L.panels.forEach((P, k) => {
      marks += drawLines(input, items, P, groups[k] ?? [], k === 0 || P.plotX === L.panels[0].plotX ? yLabel : '', lsbTicks);
    });
    if (input.kind === 'runs' && input.runs && L.strip) cells = drawMap(input, items, L.strip, input.runs);
    else if (input.kind === 'runs' && input.runs && !input.runs.runs.length) items.push(textItem(w.noRuns, input.width / 2, input.height / 2, font(th.sans, 12), th.ink2, 'center', 'middle'));
    if (input.kind === 'pair' && input.cm && L.strip) drawCm(input, items, L.strip);
  }
  return { list: { width: input.width, height: input.height, items }, layout: L, marks, cells, lsbTicks };
}
