/**
 * L12b: the chart tabs of the drift model and the auxiliary log, as display lists for the canvas and the figure
 * exports. Drift model: the fitted o(t) (V) and g(t) (V per code, shown in µV per code) over the visits' span, each with
 * its band (k·u from the coefficients' covariance), the reference time tRef dashed and the runs as shaded spans
 * numbered from 1. Auxiliary: one code's visit means against the auxiliary value with the fitted line.
 * V3b (D35): both on the frame. Drift model: panels `o` (offset, V) and `g` (gain, µV per code; x from `o`), x in hours
 * since `t0Ms`; traces `o`, `g` (the curves), `band:o`, `band:g` (their k·u bands), `run:<k>` (a run's shading in both
 * panels and its number; k the engine's run index, n − 1), `tref` (the reference time's lines and word). Auxiliary:
 * panel `main`; traces `points` (the visits' means) and `fit` (the fitted line and its name). Not traces: the axes,
 * the zero lines and the hover marks. K24b (BL292): with a change per run a third panel `change` (driftChange.ts).
 */
import { ratioItems } from '../unitWords';
import { textItem, type DisplayItem, type DisplayList } from '../../plotter/scene/list';
import type { DriftResult } from '../drift';
import type { AuxCode, AuxResult } from '../reference';
import { linearPanel, TraceSink, viewDomain, type ChartPanel, type ChartView, type FrameInput, type FrameOutput } from '../plot/frame';
import { axes, hline, padded, range, vlineItem, xOfValue, type CodeAxis } from './results';
import { changeIndexAt, changeLayout, changePanel, drawChange, driftChangeData, type ChangeCat, type ChangeLayout, type DriftChangeData } from './driftChange';
import { font, runColour, type ChartTheme } from './theme';

export { DRIFT_KINDS, type DriftKind } from './kinds';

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
  /** K24b (BL292): the change per run, when the model holds one. */
  change?: DriftChangeData;
}

/** The curve with k·u bands (k 1.96 for the 95 % interval, 1 for u) and the runs that fall in its span. */
export function driftModelData(d: DriftResult | null, runs: ReadonlyArray<{ startMs: number; endMs: number }>, interval: '95' | 'u'): DriftModelData | null {
  if (!d || d.curve.tMs.length < 2) return null;
  const k = interval === '95' ? 1.96 : 1;
  const c = d.curve;
  const t0 = c.tMs[0];
  const t1 = c.tMs[c.tMs.length - 1];
  const hours = (ms: number) => (ms - t0) / H;
  const change = driftChangeData(d, interval);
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
    ...(change ? { change } : {}),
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
  /** K24b: the panel of the change per run. */
  change?: ChangeLayout;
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

export function driftModelLayout(d: DriftModelData, width: number, height: number, view?: ChartView | null): DriftModelLayout {
  const plotX = 58;
  const plotW = Math.max(10, width - plotX - 12);
  const top = 14;
  const bottom = 36;
  const gap = 18;
  // K24b: the change per run takes the foot of the chart, its categories' names below it.
  const cRoom = d.change ? 18 : 0;
  const total = Math.max(d.change ? 60 : 40, height - top - bottom - gap - cRoom);
  // The largest panel where nothing drifts over time beside it.
  const cH = d.change ? Math.round(total * (d.offsetDegree || d.gainDegree ? 0.38 : 0.5)) : 0;
  const oH = Math.round((total - cH) * 0.55);
  const gH = total - cH - oH;
  const [x0, x1] = range(d.tH);
  const [o0, o1] = bandRange(d.o, d.oBar, 1e-6);
  const [g0, g1] = bandRange(d.g, d.gBar, 0.01);
  const L: DriftModelLayout = { plotX, plotW, x0, x1: x1 > x0 ? x1 : x0 + 1, oY: top, oH, gY: top + oH + gap, gH, o0, o1, g0, g1 };
  const vx = viewDomain(view, 'o', 'x');
  if (vx) [L.x0, L.x1] = vx;
  const vo = viewDomain(view, 'o', 'y');
  if (vo) [L.o0, L.o1] = vo;
  const vg = viewDomain(view, 'g', 'y');
  if (vg) [L.g0, L.g1] = vg;
  if (d.change) L.change = changeLayout(d.change, plotX, plotW, L.gY + gH + bottom, cH, view);
  return L;
}

/** V3b: the drift model's panels, `o` over `g` (x from `o`). */
export function driftModelPanels(L: DriftModelLayout): ChartPanel[] {
  return [linearPanel('o', L.plotX, L.oY, L.plotW, L.oH, L.x0, L.x1, L.o0, L.o1), linearPanel('g', L.plotX, L.gY, L.plotW, L.gH, L.x0, L.x1, L.g0, L.g1, { xFrom: 'o' }), ...(L.change ? [changePanel(L.change)] : [])];
}

export interface DriftModelWords {
  time: string;
  o: string;
  g: string;
  tRef: string;
  run(n: number): string;
  /** K24b: the third panel's axis and its categories' names. */
  change?: string;
  cat?(c: ChangeCat): string;
}

export interface DriftModelInput extends FrameInput {
  width: number;
  height: number;
  data: DriftModelData;
  theme: ChartTheme;
  colour: string;
  words: DriftModelWords;
  /** The curve's point, or from `data.tH.length` on the change per run's category (K24b). */
  hover: number | null;
}

export interface DriftModelChart extends FrameOutput {
  list: DisplayList;
  layout: DriftModelLayout;
  points: number;
  bands: number;
  runs: number;
  /** K24b: the dots of the change per run drawn. */
  changes: number;
}

function band(xs: Float64Array, v: Float64Array, bar: Float64Array, X: (v: number) => number, Y: (v: number) => number, colour: string): DisplayItem | null {
  const up: number[] = [];
  const dn: number[] = [];
  for (let i = 0; i < xs.length; i++) {
    if (!finite(v[i]) || !finite(bar[i])) continue;
    up.push(X(xs[i]), Y(v[i] + bar[i]));
    dn.push(X(xs[i]), Y(v[i] - bar[i]));
  }
  if (up.length < 4) return null;
  const poly = [...up];
  for (let i = dn.length - 2; i >= 0; i -= 2) poly.push(dn[i], dn[i + 1]);
  return { k: 'path', xy: Float64Array.from(poly), close: true, fill: colour, alpha: 0.2 };
}

interface DriftWords {
  /** Each run's name: its top in px, null when it is left to the legend. */
  names: Array<number | null>;
  /** The reference time's word: its anchor, null when it is left to the legend. */
  ref: { x: number; y: number; align: 'left' | 'right'; base: 'bottom' | 'top' } | null;
}

/**
 * K27c (BL809): where the run names and the reference time's word go in the offset panel, clear of the curve: the names
 * at the top, else all at the foot, else each where it is free; the word right or left of its line at the foot, then at the
 * top. In a panel too low for one of them it is left out (the legend names the runs and the line).
 */
function driftWords(input: DriftModelInput, L: DriftModelLayout, curve: boolean): DriftWords {
  const { data: d, words: w } = input;
  const X = (v: number) => xOfValue(L, v);
  const Y = (q: number) => L.oY + L.oH - ((q - L.o0) / (L.o1 - L.o0)) * L.oH;
  // The curve's height over a stretch of x.
  const over = (a: number, b: number): [number, number] => {
    let lo = Infinity;
    let hi = -Infinity;
    const put = (y: number) => ((lo = Math.min(lo, y)), (hi = Math.max(hi, y)));
    for (let i = 0; curve && i < d.tH.length; i++) {
      if (!finite(d.o[i])) continue;
      const x = X(d.tH[i]);
      if (x >= a && x <= b) put(Y(d.o[i]));
      if (i + 1 >= d.tH.length || !finite(d.o[i + 1])) continue;
      const z = X(d.tH[i + 1]);
      for (const e of [a, b]) if (x < e && z > e) put(Y(d.o[i]) + ((Y(d.o[i + 1]) - Y(d.o[i])) * (e - x)) / (z - x));
    }
    return [lo, hi];
  };
  const boxes: Array<[number, number, number, number]> = [];
  const free = (x0: number, y0: number, x1: number, y1: number): boolean => {
    if (y0 < L.oY || y1 > L.oY + L.oH) return false;
    const [lo, hi] = over(x0, x1);
    return (lo > y1 + 1 || hi < y0 - 1) && boxes.every((b) => b[0] > x1 || b[2] < x0 || b[1] > y1 || b[3] < y0);
  };
  const NH = 11;
  const rows = [L.oY + 3, L.oY + L.oH - 3 - NH];
  const span = d.runs.map((r): [number, number] => {
    const x = X(r.fromH) + 3;
    return [x, x + Math.min(w.run(r.n).length * 9.5 * 0.55, Math.max(20, X(r.toH) - X(r.fromH) - 4))];
  });
  const at = (k: number, y: number) => free(span[k][0], y, span[k][1], y + NH);
  const row = rows.find((y) => span.every((_, k) => at(k, y)));
  const names = span.map((_, k) => row ?? rows.find((y) => at(k, y)) ?? null);
  names.forEach((y, k) => y !== null && boxes.push([span[k][0], y, span[k][1], y + NH]));
  const tx = X(d.tRefH);
  const tw = Math.min(w.tRef.length * 10 * 0.55, L.plotW / 3);
  let ref: DriftWords['ref'] = null;
  for (const base of ['bottom', 'top'] as const) {
    for (const align of ['left', 'right'] as const) {
      const x = align === 'left' ? tx + 4 : tx - 4;
      const y = base === 'bottom' ? L.oY + L.oH - 4 : L.oY + 3;
      const [x0, x1] = align === 'left' ? [x, x + tw] : [x - tw, x];
      if (!ref && x0 >= L.plotX && x1 <= L.plotX + L.plotW && (base === 'bottom' ? free(x0, y - 12, x1, y) : free(x0, y, x1, y + 12))) ref = { x, y, align, base };
    }
  }
  return { names, ref };
}

export function driftModelList(input: DriftModelInput, L: DriftModelLayout = driftModelLayout(input.data, input.width, input.height, input.view)): DriftModelChart {
  const { data: d, theme: th, colour: c, words: w } = input;
  const T = new TraceSink(input.style, input.names, input.ratio);
  const runId = (r: { n: number }) => `run:${r.n - 1}`;
  T.add('o', w.o, 'line', c, 'o');
  T.add('band:o', `${w.o} ±`, 'band', c, 'o');
  T.add('g', w.g, 'line', c, 'g');
  T.add('band:g', `${w.g} ±`, 'band', c, 'g');
  d.runs.forEach((r, j) => T.add(runId(r), w.run(r.n), 'band', runColour(j), 'o'));
  T.add('tref', w.tRef, 'guide', th.ink2, 'o');
  const items: DisplayItem[] = [{ k: 'rect', x: 0, y: 0, w: input.width, h: input.height, fill: th.bg }];
  const X = (v: number) => xOfValue(L, v);
  let bands = 0;
  let points = 0;
  const at = driftWords(input, L, !T.hidden('o'));
  const panel = (id: 'o' | 'g', top: number, h: number, y0: number, y1: number, v: Float64Array, bar: Float64Array, label: string, prefix: boolean, xLabel: string | null) => {
    axes(items, th, L, y0, y1, top, h, label, xLabel, prefix, false);
    const Y = (q: number) => top + h - ((q - y0) / (y1 - y0)) * h;
    const inner: DisplayItem[] = [];
    // The runs as alternating shaded spans, numbered from 1 at the top of the offset panel.
    d.runs.forEach((r, j) => {
      T.put(inner, runId(r), { k: 'rect', x: X(r.fromH), y: top, w: Math.max(1, X(r.toH) - X(r.fromH)), h, fill: runColour(j), alpha: 0.07 });
      const y = at.names[j];
      if (top === L.oY && y !== null) T.put(inner, runId(r), textItem(w.run(r.n), X(r.fromH) + 3, y, font(th.sans, 9.5), th.ink2, 'left', 'top', { maxWidth: Math.max(20, X(r.toH) - X(r.fromH) - 4) }));
    });
    const b = band(d.tH, v, bar, X, Y, c);
    if (b) {
      T.put(inner, `band:${id}`, b);
      if (!T.hidden(`band:${id}`)) bands++;
    }
    hline(inner, L, Y(0), th.axis, 1.5);
    const xy: number[] = [];
    for (let i = 0; i < v.length; i++) if (finite(v[i])) xy.push(X(d.tH[i]), Y(v[i]));
    if (xy.length >= 4) T.put(inner, id, { k: 'path', xy: Float64Array.from(xy), stroke: { color: c, width: 1.75 } });
    if (!T.hidden(id)) points += xy.length / 2;
    T.put(inner, 'tref', vlineItem(Math.round(X(d.tRefH)) + 0.5, top, h, th.ink2, 1, [6, 3]));
    if (input.hover !== null && input.hover >= 0 && input.hover < d.tH.length) inner.push(vlineItem(Math.round(X(d.tH[input.hover])) + 0.5, top, h, th.accent, 1, [2, 2]));
    items.push({ k: 'clip', x: L.plotX, y: top, w: L.plotW, h, items: inner });
  };
  panel('o', L.oY, L.oH, L.o0, L.o1, d.o, d.oBar, w.o, true, null);
  panel('g', L.gY, L.gH, L.g0, L.g1, d.g, d.gBar, w.g, false, w.time);
  let changes = 0;
  if (d.change && L.change) {
    // A run's dots have the colour of its shading.
    const colourOf = (run: number) => runColour(Math.max(0, d.runs.findIndex((r) => r.n === run + 1)));
    for (const run of d.change.runs) T.add(`run:${run}`, w.run(run + 1), 'points', colourOf(run), 'change');
    changes = drawChange(items, T, d.change, L.change, th, { y: w.change ?? 'Δ (V)', cat: w.cat ?? ((c) => `${c.kind} ${c.index}`) }, colourOf, input.hover === null ? -1 : input.hover - d.tH.length);
  }
  // The word sits outside the clips: with a set x domain, left out when tRef is outside it.
  const tx = X(d.tRefH);
  if (at.ref && (!viewDomain(input.view, 'o', 'x') || (tx >= L.plotX - 0.5 && tx <= L.plotX + L.plotW + 0.5))) T.put(items, 'tref', textItem(w.tRef, at.ref.x, at.ref.y, font(th.sans, 10), th.ink2, at.ref.align, at.ref.base, { maxWidth: L.plotW / 3 }));
  return { list: { width: input.width, height: input.height, items: ratioItems(items, input.ratio) }, layout: L, points, bands, runs: d.runs.length, changes, traces: T.done(), panels: driftModelPanels(L) };
}

/** The curve point nearest to `px`, or over the change per run its category after the curve's points (−1 outside). */
export function driftIndexAt(L: DriftModelLayout, d: DriftModelData, px: number, py = -1): number {
  if (d.change && L.change && py >= L.change.y - 18) {
    const i = changeIndexAt(d.change, L.change, px, py);
    return i < 0 ? -1 : d.tH.length + i;
  }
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

export function auxLayout(c: AuxCode, width: number, height: number, view?: ChartView | null, titled = false): AuxLayout {
  const plotX = 58;
  const plotY = titled ? 30 : 14;
  const plotW = Math.max(10, width - plotX - 12);
  const plotH = Math.max(20, height - plotY - 36);
  const xs = c.points.map((p) => p.aux);
  const ys = c.points.map((p) => p.v);
  const [a0, a1] = range(xs);
  const [x0, x1] = viewDomain(view, 'main', 'x') ?? padded(a0, a1, 1e-3);
  const [b0, b1] = range(ys);
  const [y0, y1] = viewDomain(view, 'main', 'y') ?? padded(b0, b1, 1e-6);
  return { plotX, plotY, plotW, plotH, x0, x1, y0, y1 };
}

export interface AuxInput extends FrameInput {
  width: number;
  height: number;
  code: AuxCode;
  theme: ChartTheme;
  colour: string;
  /** V6c: `title` above the plot (the code shown and why); none leaves the plot where it was. */
  words: { x: string; y: string; fit: string; title?: string };
  hover: number | null;
}

export interface AuxChart extends FrameOutput {
  list: DisplayList;
  layout: AuxLayout;
  points: number;
  line: boolean;
}

export function auxList(input: AuxInput, L: AuxLayout = auxLayout(input.code, input.width, input.height, input.view, !!input.words.title)): AuxChart {
  const { code: c, theme: th, colour, words: w } = input;
  const T = new TraceSink(input.style, input.names, input.ratio);
  const items: DisplayItem[] = [{ k: 'rect', x: 0, y: 0, w: input.width, h: input.height, fill: th.bg }];
  axes(items, th, L, L.y0, L.y1, L.plotY, L.plotH, w.y, w.x, true, false);
  if (w.title) items.push(textItem(w.title, L.plotX, L.plotY - 4, font(th.sans, 11, '600'), th.ink, 'left', 'bottom', { maxWidth: L.plotW }));
  const X = (v: number) => xOfValue(L, v);
  const Y = (v: number) => L.plotY + L.plotH - ((v - L.y0) / (L.y1 - L.y0)) * L.plotH;
  const inner: DisplayItem[] = [];
  const line = finite(c.slope) && finite(c.interceptV);
  T.add('points', w.y, 'points', colour, 'main');
  if (line) T.add('fit', w.fit, 'line', th.ink2, 'main');
  if (line) T.put(inner, 'fit', { k: 'path', xy: Float64Array.of(X(L.x0), Y(c.interceptV + c.slope * L.x0), X(L.x1), Y(c.interceptV + c.slope * L.x1)), stroke: { color: th.ink2, width: 1.25, dash: [6, 3] } });
  const xy: number[] = [];
  for (const p of c.points) if (finite(p.aux) && finite(p.v)) xy.push(X(p.aux), Y(p.v));
  if (xy.length) T.put(inner, 'points', { k: 'markers', shape: 'circle', xy: Float64Array.from(xy), size: 3.5, color: colour });
  if (input.hover !== null && input.hover >= 0 && input.hover < c.points.length) {
    const p = c.points[input.hover];
    inner.push({ k: 'markers', shape: 'circle', xy: Float64Array.of(X(p.aux), Y(p.v)), size: 6, color: th.accent });
  }
  items.push({ k: 'clip', x: L.plotX, y: L.plotY, w: L.plotW, h: L.plotH, items: inner });
  if (line) T.put(items, 'fit', textItem(`╌ ${w.fit}`, L.plotX + L.plotW - 6, L.plotY + 4, font(th.sans, 10.5, '600'), th.ink2, 'right', 'top', { maxWidth: L.plotW * 0.7 }));
  return { list: { width: input.width, height: input.height, items: ratioItems(items, input.ratio) }, layout: L, points: xy.length / 2, line, traces: T.done(), panels: [linearPanel('main', L.plotX, L.plotY, L.plotW, L.plotH, L.x0, L.x1, L.y0, L.y1)] };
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
