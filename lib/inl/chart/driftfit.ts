/**
 * L12b: the chart tabs of the drift model and the auxiliary log, as display lists for the canvas and the figure
 * exports. Drift model: the fitted o(t) (V) and g(t) (V per code, shown in µV per code) over the visits' span, each with
 * its band (k·u from the coefficients' covariance), the reference time tRef dashed and the runs as shaded spans
 * numbered from 1. Auxiliary: one code's visit means against the auxiliary value with the fitted line.
 */
import { textItem, type DisplayItem, type DisplayList } from '../../plotter/scene/list';
import type { DriftResult } from '../drift';
import type { AuxCode, AuxResult } from '../reference';
import { axes, hline, padded, range, vline, xOfValue, type CodeAxis } from './results';
import { font, runColour, type ChartTheme } from './theme';

export const DRIFT_KINDS = ['model', 'aux'] as const;
export type DriftKind = (typeof DRIFT_KINDS)[number];

const H = 3_600_000;
const finite = Number.isFinite;

export interface DriftModelData {
  /** Hours since the first curve point (`t0Ms`, the log's own clock). */
  t0Ms: number;
  tH: Float64Array;
  o: Float64Array;
  oBar: Float64Array;
  /** g in µV per code. */
  g: Float64Array;
  gBar: Float64Array;
  tRefH: number;
  runs: Array<{ n: number; fromH: number; toH: number }>;
  offsetDegree: number;
  gainDegree: number;
}

/** The curve with k·u bands (k 1.96 for the 95 % interval, 1 for u) and the runs that fall in its span. */
export function driftModelData(d: DriftResult | null, runs: ReadonlyArray<{ startMs: number; endMs: number }>, interval: '95' | 'u'): DriftModelData | null {
  if (!d || d.curve.tMs.length < 2) return null;
  const k = interval === '95' ? 1.96 : 1;
  const c = d.curve;
  const t0 = c.tMs[0];
  const t1 = c.tMs[c.tMs.length - 1];
  const hours = (ms: number) => (ms - t0) / H;
  return {
    t0Ms: t0,
    tH: Float64Array.from(c.tMs, hours),
    o: Float64Array.from(c.o),
    oBar: Float64Array.from(c.oU, (u) => k * u),
    g: Float64Array.from(c.g, (v) => v * 1e6),
    gBar: Float64Array.from(c.gU, (u) => k * u * 1e6),
    tRefH: hours(d.tRefMs),
    runs: runs.map((r, i) => ({ n: i + 1, fromH: hours(Math.max(r.startMs, t0)), toH: hours(Math.min(r.endMs, t1)) })).filter((r) => r.toH > r.fromH),
    offsetDegree: d.offsetDegree,
    gainDegree: d.gainDegree,
  };
}

export interface DriftModelLayout extends CodeAxis {
  oY: number;
  oH: number;
  gY: number;
  gH: number;
  o0: number;
  o1: number;
  g0: number;
  g1: number;
}

function bandRange(v: Float64Array, bar: Float64Array, min: number): [number, number] {
  let lo = 0;
  let hi = 0;
  for (let i = 0; i < v.length; i++) {
    if (!finite(v[i])) continue;
    const b = finite(bar[i]) ? bar[i] : 0;
    lo = Math.min(lo, v[i] - b);
    hi = Math.max(hi, v[i] + b);
  }
  return padded(lo, hi, min);
}

export function driftModelLayout(d: DriftModelData, width: number, height: number): DriftModelLayout {
  const plotX = 58;
  const plotW = Math.max(10, width - plotX - 12);
  const top = 14;
  const bottom = 36;
  const gap = 18;
  const total = Math.max(40, height - top - bottom - gap);
  const oH = Math.round(total * 0.55);
  const gH = total - oH;
  const [x0, x1] = range(d.tH);
  const [o0, o1] = bandRange(d.o, d.oBar, 1e-6);
  const [g0, g1] = bandRange(d.g, d.gBar, 0.01);
  return { plotX, plotW, x0, x1: x1 > x0 ? x1 : x0 + 1, oY: top, oH, gY: top + oH + gap, gH, o0, o1, g0, g1 };
}

export interface DriftModelWords {
  time: string;
  o: string;
  g: string;
  tRef: string;
  run(n: number): string;
}

export interface DriftModelInput {
  width: number;
  height: number;
  data: DriftModelData;
  theme: ChartTheme;
  colour: string;
  words: DriftModelWords;
  hover: number | null;
}

export interface DriftModelChart {
  list: DisplayList;
  layout: DriftModelLayout;
  points: number;
  bands: number;
  runs: number;
}

function band(out: DisplayItem[], xs: Float64Array, v: Float64Array, bar: Float64Array, X: (v: number) => number, Y: (v: number) => number, colour: string): boolean {
  const up: number[] = [];
  const dn: number[] = [];
  for (let i = 0; i < xs.length; i++) {
    if (!finite(v[i]) || !finite(bar[i])) continue;
    up.push(X(xs[i]), Y(v[i] + bar[i]));
    dn.push(X(xs[i]), Y(v[i] - bar[i]));
  }
  if (up.length < 4) return false;
  const poly = [...up];
  for (let i = dn.length - 2; i >= 0; i -= 2) poly.push(dn[i], dn[i + 1]);
  out.push({ k: 'path', xy: Float64Array.from(poly), close: true, fill: colour, alpha: 0.2 });
  return true;
}

export function driftModelList(input: DriftModelInput, L: DriftModelLayout = driftModelLayout(input.data, input.width, input.height)): DriftModelChart {
  const { data: d, theme: th, colour: c, words: w } = input;
  const items: DisplayItem[] = [{ k: 'rect', x: 0, y: 0, w: input.width, h: input.height, fill: th.bg }];
  const X = (v: number) => xOfValue(L, v);
  let bands = 0;
  let points = 0;
  const panel = (top: number, h: number, y0: number, y1: number, v: Float64Array, bar: Float64Array, label: string, prefix: boolean, xLabel: string | null) => {
    axes(items, th, L, y0, y1, top, h, label, xLabel, prefix, false);
    const Y = (q: number) => top + h - ((q - y0) / (y1 - y0)) * h;
    const inner: DisplayItem[] = [];
    // The runs as alternating shaded spans, numbered from 1 at the top of the offset panel.
    d.runs.forEach((r, j) => {
      inner.push({ k: 'rect', x: X(r.fromH), y: top, w: Math.max(1, X(r.toH) - X(r.fromH)), h, fill: runColour(j), alpha: 0.07 });
      if (top === L.oY) inner.push(textItem(w.run(r.n), X(r.fromH) + 3, top + 3, font(th.sans, 9.5), th.ink2, 'left', 'top', { maxWidth: Math.max(20, X(r.toH) - X(r.fromH) - 4) }));
    });
    if (band(inner, d.tH, v, bar, X, Y, c)) bands++;
    hline(inner, L, Y(0), th.axis, 1.5);
    const xy: number[] = [];
    for (let i = 0; i < v.length; i++) if (finite(v[i])) xy.push(X(d.tH[i]), Y(v[i]));
    if (xy.length >= 4) inner.push({ k: 'path', xy: Float64Array.from(xy), stroke: { color: c, width: 1.75 } });
    points += xy.length / 2;
    vline(inner, Math.round(X(d.tRefH)) + 0.5, top, h, th.ink2, 1, [6, 3]);
    if (input.hover !== null && input.hover >= 0 && input.hover < d.tH.length) vline(inner, Math.round(X(d.tH[input.hover])) + 0.5, top, h, th.accent, 1, [2, 2]);
    items.push({ k: 'clip', x: L.plotX, y: top, w: L.plotW, h, items: inner });
  };
  panel(L.oY, L.oH, L.o0, L.o1, d.o, d.oBar, w.o, true, null);
  panel(L.gY, L.gH, L.g0, L.g1, d.g, d.gBar, w.g, false, w.time);
  items.push(textItem(w.tRef, X(d.tRefH) + 4, L.oY + L.oH - 4, font(th.sans, 10), th.ink2, 'left', 'bottom', { maxWidth: L.plotW / 3 }));
  return { list: { width: input.width, height: input.height, items }, layout: L, points, bands, runs: d.runs.length };
}

/** The curve point nearest to `px` (−1 outside the plot). */
export function driftIndexAt(L: DriftModelLayout, d: DriftModelData, px: number): number {
  if (px < L.plotX || px > L.plotX + L.plotW) return -1;
  const h = L.x0 + ((px - L.plotX) / L.plotW) * (L.x1 - L.x0);
  let best = -1;
  for (let i = 0; i < d.tH.length; i++) if (best < 0 || Math.abs(d.tH[i] - h) < Math.abs(d.tH[best] - h)) best = i;
  return best;
}

// ---- Level against the auxiliary value ----

/** The code shown: the picked one when it has points, else the mid-scale code with points. */
export function auxCodeOf(aux: AuxResult | null, pick: number | null): AuxCode | null {
  const codes = (aux?.codes ?? []).filter((c) => c.points.length > 0);
  if (!codes.length) return null;
  const hit = pick === null ? undefined : codes.find((c) => c.code === pick);
  if (hit) return hit;
  const mid = (codes[0].code + codes[codes.length - 1].code) / 2;
  return codes.reduce((a, b) => (Math.abs(b.code - mid) < Math.abs(a.code - mid) ? b : a));
}

export interface AuxLayout extends CodeAxis {
  plotY: number;
  plotH: number;
  y0: number;
  y1: number;
}

export function auxLayout(c: AuxCode, width: number, height: number): AuxLayout {
  const plotX = 58;
  const plotY = 14;
  const plotW = Math.max(10, width - plotX - 12);
  const plotH = Math.max(20, height - plotY - 36);
  const xs = c.points.map((p) => p.aux);
  const ys = c.points.map((p) => p.v);
  const [a0, a1] = range(xs);
  const [x0, x1] = padded(a0, a1, 1e-3);
  const [b0, b1] = range(ys);
  const [y0, y1] = padded(b0, b1, 1e-6);
  return { plotX, plotY, plotW, plotH, x0, x1, y0, y1 };
}

export interface AuxInput {
  width: number;
  height: number;
  code: AuxCode;
  theme: ChartTheme;
  colour: string;
  words: { x: string; y: string; fit: string };
  hover: number | null;
}

export function auxList(input: AuxInput, L: AuxLayout = auxLayout(input.code, input.width, input.height)): { list: DisplayList; layout: AuxLayout; points: number; line: boolean } {
  const { code: c, theme: th, colour, words: w } = input;
  const items: DisplayItem[] = [{ k: 'rect', x: 0, y: 0, w: input.width, h: input.height, fill: th.bg }];
  axes(items, th, L, L.y0, L.y1, L.plotY, L.plotH, w.y, w.x, true, false);
  const X = (v: number) => xOfValue(L, v);
  const Y = (v: number) => L.plotY + L.plotH - ((v - L.y0) / (L.y1 - L.y0)) * L.plotH;
  const inner: DisplayItem[] = [];
  const line = finite(c.slope) && finite(c.interceptV);
  if (line) inner.push({ k: 'path', xy: Float64Array.of(X(L.x0), Y(c.interceptV + c.slope * L.x0), X(L.x1), Y(c.interceptV + c.slope * L.x1)), stroke: { color: th.ink2, width: 1.25, dash: [6, 3] } });
  const xy: number[] = [];
  for (const p of c.points) if (finite(p.aux) && finite(p.v)) xy.push(X(p.aux), Y(p.v));
  if (xy.length) inner.push({ k: 'markers', shape: 'circle', xy: Float64Array.from(xy), size: 3.5, color: colour });
  if (input.hover !== null && input.hover >= 0 && input.hover < c.points.length) {
    const p = c.points[input.hover];
    inner.push({ k: 'markers', shape: 'circle', xy: Float64Array.of(X(p.aux), Y(p.v)), size: 6, color: th.accent });
  }
  items.push({ k: 'clip', x: L.plotX, y: L.plotY, w: L.plotW, h: L.plotH, items: inner });
  if (line) items.push(textItem(`╌ ${w.fit}`, L.plotX + L.plotW - 6, L.plotY + 4, font(th.sans, 10.5, '600'), th.ink2, 'right', 'top', { maxWidth: L.plotW * 0.7 }));
  return { list: { width: input.width, height: input.height, items }, layout: L, points: xy.length / 2, line };
}

/** The visit nearest to the pointer (−1 when none is within 12 px). */
export function auxIndexAt(L: AuxLayout, c: AuxCode, px: number, py: number): number {
  let best = -1;
  let bd = 144;
  c.points.forEach((p, i) => {
    const dx = xOfValue(L, p.aux) - px;
    const dy = L.plotY + L.plotH - ((p.v - L.y0) / (L.y1 - L.y0)) * L.plotH - py;
    if (dx * dx + dy * dy < bd) (bd = dx * dx + dy * dy), (best = i);
  });
  return best;
}
