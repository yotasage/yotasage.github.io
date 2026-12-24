/**
 * N2b: a family of runs (a stepped trace) in the display list, for the canvas and every export alike: each shown run
 * its own line (never joined to the next run's start), coloured on the ramp of the stepped parameter
 * (lib/plotter/sweepView.ts), the envelope band under them once the data worker has made it (sweepCache.ts), and the
 * colour scale beside the legend naming the parameter and its values. docs/plotter/notes-N2b.md.
 */
import { columnEdgeLog, usesLogColumns } from '../data/draw';
import { type AxisDomain, mapValueToPx } from '../layout';
import { envelopeOf } from '../sweepCache';
import { runsMatch } from '../alignRuns';
import { colourScale, isFamily, runColours, shownRuns } from '../sweepView';
import { traceRunSeries } from '../traceData';
import type { MarkerShape, ResolvedTrace } from '../types';
import type { XYRun } from '../data/xy';
import { type DisplayItem, PointList, dashOf } from './list';
import { type SceneFigure, type SceneFont, type SceneSeries, type SceneSubplot, fontCss } from './figure';

/** The series buffer slot of the runs (traceData.ts keeps one buffer per trace and slot). */
const RUN_SLOT = 5;

const darkOf = (fig: SceneFigure): boolean => fig.theme.id === 'dark-scope';

/** True when `se` is a family drawn run by run. */
export const drawnAsRuns = (se: SceneSeries): boolean => se.kind === 'analog' && isFamily(se.trace.sweep);

function runPoints(xs: Float64Array, ys: Float64Array, xd: AxisDomain, yd: AxisDomain, s: SceneSubplot, step: boolean, out: PointList): void {
  let prevPy = 0;
  let px = 0;
  // `mapValueToPx` on a log axis with its ends' logarithms taken once, and a column's lowest and highest value share
  // their X: a family has thousands of points in every frame.
  const lo = xd.log ? Math.log10(Math.max(xd.min, 1e-18)) : 0;
  const hi = xd.log ? Math.log10(Math.max(xd.max, xd.min * 1.01, 1e-17)) : 0;
  for (let i = 0; i < xs.length; i++) {
    if (i === 0 || xs[i] !== xs[i - 1]) {
      px = xd.log ? s.x + (hi > lo ? (Math.log10(Math.max(xs[i], 1e-18)) - lo) / (hi - lo) : 0.5) * s.width : mapValueToPx(xs[i], xd, s.x, s.width);
    }
    const py = mapValueToPx(ys[i], yd, s.y, s.height, true);
    if (step && i > 0) out.push(px, prevPy);
    out.push(px, py);
    prevPy = py;
  }
}

/** A stretch of the envelope band in data units: the lowest and highest value at each X. */
export interface BandPart {
  x: number[];
  lo: number[];
  hi: number[];
}

/**
 * The envelope band where two runs or more count, reduced to the pixel columns in view (min of mins, max of maxes), as
 * stretches of two points or more; none until the data worker has made the envelope. For this list and the code exports.
 */
export function bandParts(fig: SceneFigure, s: SceneSubplot, se: SceneSeries): BandPart[] {
  const sw = se.trace.sweep!;
  const view = se.trace.config.sweepView;
  const env = envelopeOf(se.trace, view?.hidden?.length ? shownRuns(sw, view) : null);
  const out: BandPart[] = [];
  if (!env || env.x.length === 0) return out;
  const xd = fig.x.domain;
  const columns = Math.max(1, Math.round(s.width * fig.dpr));
  const ex = env.x;
  // First grid index at or after the view's left edge (one before, so the band reaches the edge).
  let a = 0;
  let b = ex.length;
  while (a < b) {
    const m = (a + b) >>> 1;
    if (ex[m] < xd.min) a = m + 1;
    else b = m;
  }
  const from = Math.max(0, a - 1);
  let part: BandPart = { x: [], lo: [], hi: [] };
  const flush = () => {
    if (part.x.length >= 2) out.push(part);
    part = { x: [], lo: [], hi: [] };
  };
  const width = (xd.max - xd.min) / columns;
  // On a log axis the columns are equal in log10 X, as the runs' own (BL753): the grid rises, so the edge moves with it.
  const logX = usesLogColumns(xd.min, xd.max, xd.log);
  let lc = -1;
  let next = xd.min;
  let col = NaN;
  let cx = 0;
  let lo = Infinity;
  let hi = -Infinity;
  const emit = () => {
    if (lo <= hi) {
      part.x.push(cx);
      part.lo.push(lo);
      part.hi.push(hi);
    }
  };
  for (let i = from; i < ex.length; i++) {
    const x = ex[i];
    if (env.count[i] < 2) {
      emit();
      lo = Infinity;
      hi = -Infinity;
      col = NaN;
      flush();
      if (x > xd.max) break;
      continue;
    }
    if (logX) while (lc < columns && x >= next) next = columnEdgeLog(xd.min, xd.max, columns, ++lc + 1);
    const c = logX ? lc : Math.floor((x - xd.min) / width);
    if (c !== col) {
      emit();
      lo = Infinity;
      hi = -Infinity;
      col = c;
      cx = c < 0 || c >= columns ? x : logX ? columnEdgeLog(xd.min, xd.max, columns, c + 0.5) : xd.min + (c + 0.5) * width;
    }
    if (env.min[i] < lo) lo = env.min[i];
    if (env.max[i] > hi) hi = env.max[i];
    if (x > xd.max) break;
  }
  emit();
  flush();
  return out;
}

/** The band's opacity over the series' own. */
export const BAND_ALPHA = 0.16;

function bandItems(fig: SceneFigure, s: SceneSubplot, se: SceneSeries, yd: AxisDomain, out: DisplayItem[]): void {
  const xd = fig.x.domain;
  for (const p of bandParts(fig, s, se)) {
    // Along the highest values, then back along the lowest.
    const n = p.x.length;
    const xy = new Float64Array(4 * n);
    for (let i = 0, o = 4 * n - 2; i < n; i++, o -= 2) {
      const px = mapValueToPx(p.x[i], xd, s.x, s.width);
      xy[2 * i] = px;
      xy[2 * i + 1] = mapValueToPx(p.hi[i], yd, s.y, s.height, true);
      xy[o] = px;
      xy[o + 1] = mapValueToPx(p.lo[i], yd, s.y, s.height, true);
    }
    out.push({ k: 'path', xy, close: true, fill: se.style.color, alpha: BAND_ALPHA * se.style.opacity });
  }
}

/** The shown runs of family `se` with the colour each is drawn in. */
export function runsShown(fig: SceneFigure, se: SceneSeries): { k: number; colour: string }[] {
  const sw = se.trace.sweep!;
  const view = se.trace.config.sweepView;
  const colours = runColours(sw, view, darkOf(fig));
  return shownRuns(sw, view).map((k) => ({ k, colour: colours ? colours[k] : se.style.color }));
}

/** Each shown run of family `se` as its own line (or markers in Scatter), the envelope band first. */
export function sweepSeriesItems(fig: SceneFigure, s: SceneSubplot, se: SceneSeries, yd: AxisDomain, out: DisplayItem[]): void {
  if (se.trace.config.sweepView?.envelope) bandItems(fig, s, se, yd, out);
  const xd = fig.x.domain;
  const mode = fig.mode;
  const columns = Math.max(1, Math.round(s.width * fig.dpr));
  const st = se.style;
  const alpha = st.opacity;
  const scatter = mode === 'scatter';
  const step = mode === 'step';
  for (const { k, colour: color } of runsShown(fig, se)) {
    const { xs, ys } = traceRunSeries(se.trace, k, xd.min, xd.max, columns, RUN_SLOT, xd.log);
    if (xs.length === 0) continue;
    const pts = new PointList(xs.length * (step ? 2 : 1));
    runPoints(xs, ys, xd, yd, s, step && !scatter, pts);
    if (scatter) {
      const shape: MarkerShape = st.marker === 'none' ? 'circle' : st.marker;
      out.push({ k: 'markers', shape, xy: pts.array(), size: Math.max(3.5, st.markerSize), color, alpha, dash: dashOf(st.lineStyle) });
      continue;
    }
    out.push({ k: 'path', xy: pts.array(), stroke: { color, width: st.lineWidth, dash: dashOf(st.lineStyle) }, alpha });
    if (st.marker !== 'none' && xs.length <= 250) {
      const m = new PointList(xs.length);
      runPoints(xs, ys, xd, yd, s, false, m);
      out.push({ k: 'markers', shape: st.marker, xy: m.array(), size: st.markerSize, color, alpha });
    }
  }
}

/** One area between two traces: the run of each (-1: a trace without runs, whole) and its colour. */
export interface FillPair {
  a: number;
  b: number;
  colour: string;
}

/**
 * BL754: the areas of the fill between series `se` and `peer`. Without runs, one. With a family on one side, one per shown
 * run, between that run and the other trace; with families of the same runs on both, between run k and run k where both
 * are shown. Two families of other runs have no pairs, so nothing is filled. In a run's own colour when `se` is a family.
 */
export function fillPairs(fig: SceneFigure, se: SceneSeries, peer: ResolvedTrace, colour: string): FillPair[] {
  const sb = peer.kind === 'analog' && isFamily(peer.sweep) ? peer.sweep : null;
  if (!drawnAsRuns(se)) return sb ? shownRuns(sb, peer.config.sweepView).map((b) => ({ a: -1, b, colour })) : [{ a: -1, b: -1, colour }];
  const own = runsShown(fig, se);
  if (!sb) return own.map((r) => ({ a: r.k, b: -1, colour: r.colour }));
  if (!runsMatch(se.trace.sweep, sb)) return [];
  const shown = new Set(shownRuns(sb, peer.config.sweepView));
  return own.filter((r) => shown.has(r.k)).map((r) => ({ a: r.k, b: r.k, colour: r.colour }));
}

/**
 * BL754: the stretches of points an X-Y curve is drawn in, `y` against `x` sample by sample: each run of the family on
 * its own (hidden ones left out), or null for two traces without runs.
 */
export function xyRuns(x: ResolvedTrace, y: ResolvedTrace): XYRun[] | null {
  const of = (t: ResolvedTrace) => (t.kind === 'analog' && isFamily(t.sweep) ? t.sweep : null);
  const sx = of(x);
  const sy = of(y);
  const sw = sy ?? sx;
  if (!sw) return null;
  const hidden = new Set([...(sy ? (y.config.sweepView?.hidden ?? []) : []), ...(sx && (!sy || runsMatch(sx, sy)) ? (x.config.sweepView?.hidden ?? []) : [])]);
  return sw.runs.filter((r, k) => r.count > 0 && !hidden.has(k));
}

/** The hovered family's soft emphasis: every shown run, one path of separate parts. */
export function sweepHoverPath(fig: SceneFigure, s: SceneSubplot, se: SceneSeries, yd: AxisDomain): { xy: Float64Array; starts: number[] } | null {
  const sw = se.trace.sweep!;
  const xd = fig.x.domain;
  const pts = new PointList(1024);
  const starts: number[] = [];
  for (const k of shownRuns(sw, se.trace.config.sweepView)) {
    const { xs, ys } = traceRunSeries(se.trace, k, xd.min, xd.max, s.width * fig.dpr, RUN_SLOT, xd.log);
    if (xs.length < 2) continue;
    starts.push(pts.n);
    runPoints(xs, ys, xd, yd, s, fig.mode === 'step', pts);
  }
  return starts.length > 0 ? { xy: pts.array(), starts } : null;
}

/** A family's colour scale as placed: its box, the title's and each row's middle (figure units), the ramp's strip. */
export interface ScaleBox {
  x: number;
  y: number;
  w: number;
  h: number;
  title: string;
  titleY: number;
  /** 24 pieces from the lowest to the highest colour, `w` wide each and 6 high; null when each run has a row. */
  ramp: { y: number; w: number; colours: string[] } | null;
  rows: { colour: string; label: string; y: number }[];
}

/**
 * The colour scale of each coloured family, shown with the legend: a box in the lane's upper corner away from the
 * legend, the parameter's name over a row per run (a short line in its colour and its value), or over a ramp with
 * its lowest, middle and highest value when more than `SCALE_ROWS` runs are shown. `stretch`: how much wider than the
 * figure's own font the text is drawn (a script's font). For this list and the code exports.
 */
export function scaleBoxes(fig: SceneFigure, stretch = 1): ScaleBox[] {
  const out: ScaleBox[] = [];
  const lg = fig.legend;
  if (!lg) return out;
  const dark = darkOf(fig);
  const css = fontCss(lg.font);
  const tcss = fontCss({ ...lg.font, weight: '700' });
  const rowH = Math.round(lg.font.size * 1.5);
  for (const s of fig.subplots) {
    if (s.content !== 'series') continue;
    const scales = s.series.filter((se) => drawnAsRuns(se) && se.trace.config.visible).map((se) => colourScale(se.trace.sweep!, se.trace.config.sweepView, dark)).filter((x) => x !== null);
    if (scales.length === 0) continue;
    const legendLeft = lg.box.x + lg.box.width / 2 < s.x + s.width / 2;
    let y = s.y + 8;
    for (const sc of scales) {
      const labelW = Math.max(stretch * fig.measure(sc.title, tcss), ...sc.rows.map((r) => stretch * fig.measure(r.label, css) + 22));
      const w = Math.ceil(labelW + 16);
      const rampH = sc.ramp ? 8 : 0;
      const h = 8 + rowH + rampH + sc.rows.length * rowH + 4;
      const x = legendLeft ? s.x + s.width - w - 8 : s.x + 8;
      if (h > s.height - 16) continue;
      let ry = y + 4 + rowH;
      let ramp: ScaleBox['ramp'] = null;
      if (sc.ramp) {
        const n = 24;
        const lo = sc.rows[0].colour;
        const hi = sc.rows[sc.rows.length - 1].colour;
        ramp = { y: ry, w: (w - 16) / n, colours: Array.from({ length: n }, (_, i) => mixHex(lo, sc.rows[1].colour, hi, i / (n - 1))) };
        ry += rampH;
      }
      const rows = sc.rows.map((r, i) => ({ colour: r.colour, label: r.label, y: ry + i * rowH + rowH / 2 }));
      out.push({ x, y, w, h, title: sc.title, titleY: y + 4 + rowH / 2, ramp, rows });
      y += h + 6;
    }
  }
  return out;
}

export function sweepScaleItems(fig: SceneFigure, out: DisplayItem[]): void {
  const lg = fig.legend;
  if (!lg) return;
  const theme = fig.theme;
  const font: SceneFont = lg.font;
  for (const b of scaleBoxes(fig)) {
    const x = b.x;
    out.push({ k: 'rrect', x, y: b.y, w: b.w, h: b.h, r: 6, fill: theme.legendBg, stroke: { color: theme.legendBorder, width: 1 } });
    out.push({ k: 'text', text: b.title, x: x + 8, y: b.titleY, font: { ...font, weight: '700' }, color: theme.fg, align: 'left', baseline: 'middle' });
    if (b.ramp) for (let i = 0; i < b.ramp.colours.length; i++) out.push({ k: 'rect', x: x + 8 + i * b.ramp.w, y: b.ramp.y, w: b.ramp.w + 0.5, h: 6, fill: b.ramp.colours[i] });
    for (const row of b.rows) {
      out.push({ k: 'path', xy: Float64Array.of(x + 8, row.y, x + 22, row.y), stroke: { color: row.colour, width: 2.4 } });
      out.push({ k: 'text', text: row.label, x: x + 28, y: row.y, font, color: theme.fg, align: 'left', baseline: 'middle' });
    }
  }
}

/** Between three colours (low, middle, high) at u in [0, 1], channel by channel. */
function mixHex(a: string, m: string, b: string, u: number): string {
  const [p, q, f] = u < 0.5 ? [a, m, u * 2] : [m, b, (u - 0.5) * 2];
  const ch = (h: string, i: number) => parseInt(h.slice(1 + 2 * i, 3 + 2 * i), 16);
  return `#${[0, 1, 2].map((i) => Math.round(ch(p, i) + (ch(q, i) - ch(p, i)) * f).toString(16).padStart(2, '0')).join('')}`;
}
