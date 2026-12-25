/**
 * L8b (split from compare.ts in V3b): the comparison charts' input, words and layout: the INL panels (one, or three for
 * the pair side by side, stacked under 600 px), the strip below (the Runs map or the pair's common mode), the Drift
 * chart's time axis, the Noise chart's panel (noise.ts), and the pointer maths on them.
 * V3b (D35): on the frame. Panel ids: `main` (the INL panel, the Drift and Noise charts), `panel:1` and `panel:2` (the
 * pair's N and differential side by side or stacked; x from `main`), `map` (the Runs map; x from `main`, its rows
 * fixed) and `cm` (the pair's common mode; x from `main`). A set x domain of `main` sets every panel's x, a set y
 * domain sets that panel's y.
 */
import type { DisplayList } from '../../plotter/scene/list';
import type { PooledLevel } from '../linearityTypes';
import { limitOf, padded, range, xOfValue, type CodeAxis, type Guides } from './results';
import { noiseLayout, type NoiseData } from './noise';
import type { ChartTheme } from './theme';
import { linearPanel, viewDomain, type ChartPanel, type FrameInput, type FrameOutput } from '../plot/frame';
import { runLines, type CodeLine, type CompareUnit, type DriftData, type DriftReadings, type RunsData } from './compareData';
import type { LimitPath } from '../limits';

import type { CompareKind } from './kinds';
export { COMPARE_KINDS, type CompareKind } from './kinds';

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
  /** K11 (BL268): another code's name, the readings strip's trace and its time axis. */
  codeOf?: (c: number) => string;
  visit?: string;
  visitAxis?: string;
  map: string;
  noRuns: string;
  /** L8c: the noise chart's axes and the fitted line's name. */
  sigma?: string;
  levelV?: string;
  fit?: string;
}

export interface ComparePanel extends CodeAxis {
  /** V3b: the panel's id on the frame (`main`, `panel:1`, `panel:2`, `map`, `cm`); absent: `main`. */
  id?: string;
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

export interface CompareInput extends FrameInput {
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
  /** K11 (BL268): the picked visit (its index in `drift.points`) and its readings, drawn as a strip under the plot. */
  pickVisit?: number | null;
  driftReadings?: DriftReadings | null;
  /** L8c: the noise chart's data. */
  noise?: NoiseData | null;
  /** K26a (BL895): Runs, Up/down, Logs and Pair in V or % FS (compareData.ts `CompareUnit`); absent: LSB. */
  unit?: CompareUnit | null;
}

/** K26a (BL895): the unit's word ("LSB" without one). */
export const unitWord = (input: Pick<CompareInput, 'unit'>): string => input.unit?.label ?? 'LSB';
/** The typed limits' factor (the source's line onto the unit). */
export const limitK = (input: Pick<CompareInput, 'unit'>): number => input.unit?.k ?? 1;
/** Panel `i`'s ±0.5 and ±1 LSB guides' factor (its own line's). */
export const panelK = (input: Pick<CompareInput, 'unit'>, i: number): number => input.unit?.panelK?.[i] ?? input.unit?.k ?? 1;
/** K26a (BL895): the INL limit per code range or curve (K15) a comparison draws, in its source's LSB; none on Runs'
 *  differences, Drift or Noise. */
export const comparePath = (input: Pick<CompareInput, 'kind' | 'diffView' | 'guides'>): LimitPath | null =>
  input.kind === 'drift' || input.kind === 'noise' || (input.kind === 'runs' && input.diffView) ? null : input.guides.inlPath ?? null;

export interface CompareChart extends FrameOutput {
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
/** K11 (BL268): the visit's readings strip under the Drift plot: a gap, the strip and its time axis. */
const VISIT_GAP = 6;
const VISIT_H = 58;
const VISIT_AXIS = 30;
/** The pair's three panels side by side (or stacked): P, N, the differential. */
const SIDE_IDS = ['main', 'panel:1', 'panel:2'];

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
export function panelLines(input: CompareInput): CodeLine[][] {
  if (input.kind === 'runs') {
    const d = input.runs;
    if (!d) return [[]];
    if (input.diffView) {
      const zero: CodeLine = { name: input.words.pooled, colour: input.theme.ink, codes: d.pooled.codes, values: new Float64Array(d.pooled.codes.length), bars: null, breakBefore: d.pooled.breakBefore, bold: true, id: 'pooled' };
      return [[zero, ...d.runs.map((r) => ({ name: r.name, colour: r.colour, codes: d.pooled.codes, values: r.diff, bars: null, breakBefore: d.pooled.breakBefore, id: `run:${r.run}` }))]];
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
  // K26a (BL895): the guides and the limits where they fall in the unit.
  const kg = Math.max(limitK(input), ...(input.unit?.panelK ?? []));
  const g = Math.max((input.guides.one ? 1 : input.guides.half ? 0.5 : 0) * kg, (Number.isFinite(lim) ? lim : comparePath(input)?.max ?? 0) * limitK(input));
  const L: CompareLayout = { kind, panels: [], strip: null, rows: 0 };
  const view = input.view;
  const vx = viewDomain(view, 'main', 'x');
  const vy = (id: string) => viewDomain(view, id, 'y');
  if (kind === 'noise') {
    L.panels.push(noiseLayout(input.noise ?? null, width, height, view));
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
    const all = [...(d?.points ?? []), ...(d?.more ?? []).flatMap((m) => m.points)];
    const vals = all.map((p) => p.mean);
    const bars = all.map((p) => (p.used ? p.bar : 0));
    if (d?.pooled) {
      vals.push(d.pooled.value);
      bars.push(d.pooledBar);
    }
    const [lo, hi] = range(vals, bars);
    const [y0, y1] = padded(lo, hi, Math.max(Math.abs(lo + hi) * 1e-7, 1e-7));
    // K11 (BL268): the picked visit's readings in a strip of their own under the plot (its own time axis).
    const rd = input.driftReadings;
    const room = rd ? VISIT_GAP + VISIT_H + VISIT_AXIS : 0;
    const plotH = Math.max(10, height - TOP - 14 - X_AXIS - room);
    L.panels.push({ id: 'main', plotX, plotW: pw, x0: t0 - pad, x1: t1 + pad, plotY: TOP + 14, plotH, y0, y1 });
    viewed(L.panels[0], vx, vy('main'));
    if (rd) {
      let a = Infinity;
      let b = -Infinity;
      const v = rd.kind === 'points' ? rd.v : null;
      for (let i = 0; i < (v ? v.length : rd.min.length); i++) {
        const lo2 = v ? v[i] : rd.min[i];
        const hi2 = v ? v[i] : rd.max[i];
        if (Number.isFinite(lo2)) a = Math.min(a, lo2);
        if (Number.isFinite(hi2)) b = Math.max(b, hi2);
      }
      if (!(b >= a)) [a, b] = [rd.mean - 1e-6, rd.mean + 1e-6];
      const [sy0, sy1] = padded(a, b, Math.max(Math.abs(a + b) * 1e-7, 1e-7));
      L.strip = { id: 'visit', plotX, plotW: pw, x0: rd.fromMs, x1: Math.max(rd.toMs, rd.fromMs + 1), plotY: TOP + 14 + plotH + X_AXIS + VISIT_GAP, plotH: VISIT_H, y0: sy0, y1: sy1 };
      viewed(L.strip, viewDomain(view, 'visit', 'x'), vy('visit'));
    }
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
    for (let k = 0; k < 3; k++) L.panels.push({ id: SIDE_IDS[k], plotX: PLOT_X + k * (w3 + gap + PLOT_X - 10), plotW: Math.max(10, w3), x0, x1, plotY: TOP, plotH: avail, y0, y1 });
  } else if (groups.length === 3) {
    const h3 = (avail - 2 * X_AXIS) / 3;
    for (let k = 0; k < 3; k++) L.panels.push({ id: SIDE_IDS[k], plotX: PLOT_X, plotW, x0, x1, plotY: TOP + k * (h3 + X_AXIS), plotH: Math.max(10, h3), y0, y1 });
  } else L.panels.push({ id: 'main', plotX: PLOT_X, plotW, x0, x1, plotY: TOP, plotH: avail, y0, y1 });
  for (const P of L.panels) viewed(P, vx, vy(P.id ?? 'main'));
  if (stripH) {
    const last = L.panels[L.panels.length - 1];
    const sy = last.plotY + last.plotH + X_AXIS;
    if (kind === 'runs') L.strip = { id: 'map', plotX: PLOT_X, plotW, x0, x1, plotY: sy, plotH: stripH, y0: 0, y1: L.rows };
    else {
      const lv = input.cm!.levels;
      const [a, b] = range(lv.map((q) => q.value), lv.map((q) => q.u));
      const [s0, s1] = padded(Math.min(a, input.cm!.min), Math.max(b, input.cm!.max), Math.max(Math.abs(a) * 1e-7, 1e-7));
      L.strip = { id: 'cm', plotX: PLOT_X, plotW, x0, x1, plotY: sy, plotH: stripH, y0: s0, y1: s1 };
    }
    // The map's rows are fixed; the common mode takes its own y.
    viewed(L.strip, vx, L.strip.id === 'cm' ? vy('cm') : null);
  }
  return L;
}

/** A set domain replaces the fitted one. */
function viewed(P: ComparePanel, x: readonly [number, number] | null, y: readonly [number, number] | null): void {
  if (x) [P.x0, P.x1] = x;
  if (y) [P.y0, P.y1] = y;
}

/** V3b: the frame's panels of a comparison layout (ids as the file's header says; `map` and `cm` share `main`'s x). */
export function comparePanels(L: CompareLayout): ChartPanel[] {
  const out = L.panels.map((P, k) => linearPanel(P.id ?? (k ? SIDE_IDS[k] : 'main'), P.plotX, P.plotY, P.plotW, P.plotH, P.x0, P.x1, P.y0, P.y1, k ? { xFrom: 'main' } : {}));
  if (L.strip) out.push(linearPanel(L.strip.id ?? 'map', L.strip.plotX, L.strip.plotY, L.strip.plotW, L.strip.plotH, L.strip.x0, L.strip.x1, L.strip.y0, L.strip.y1, L.strip.id === 'visit' ? {} : L.strip.id === 'cm' ? { xFrom: 'main' } : { xFrom: 'main', yFixed: true }));
  return out;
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
