/**
 * N2b: a family of runs (a stepped trace) in the display list, for the canvas and every export alike: each shown run
 * its own line (never joined to the next run's start), coloured on the ramp of the stepped parameter
 * (lib/plotter/sweepView.ts), the envelope band under them once the data worker has made it (sweepCache.ts), and the
 * colour scale beside the legend naming the parameter and its values. docs/plotter/notes-N2b.md.
 */
import { type AxisDomain, mapValueToPx } from '../layout';
import { envelopeOf } from '../sweepCache';
import { colourScale, isFamily, runColours, shownRuns } from '../sweepView';
import { traceRunSeries } from '../traceData';
import type { MarkerShape } from '../types';
import { type DisplayItem, PointList, dashOf } from './list';
import { type SceneFigure, type SceneFont, type SceneSeries, type SceneSubplot, fontCss } from './figure';

/** The series buffer slot of the runs (traceData.ts keeps one buffer per trace and slot). */
const RUN_SLOT = 5;

const darkOf = (fig: SceneFigure): boolean => fig.theme.id === 'dark-scope';

/** True when `se` is a family drawn run by run. */
export const drawnAsRuns = (se: SceneSeries): boolean => se.kind === 'analog' && isFamily(se.trace.sweep);

function runPoints(xs: Float64Array, ys: Float64Array, xd: AxisDomain, yd: AxisDomain, s: SceneSubplot, step: boolean, out: PointList): void {
  let prevPy = 0;
  for (let i = 0; i < xs.length; i++) {
    const px = mapValueToPx(xs[i], xd, s.x, s.width);
    const py = mapValueToPx(ys[i], yd, s.y, s.height, true);
    if (step && i > 0) out.push(px, prevPy);
    out.push(px, py);
    prevPy = py;
  }
}

/** The envelope band where two runs or more count, reduced to the pixel columns in view (min of mins, max of maxes). */
function bandItems(fig: SceneFigure, s: SceneSubplot, se: SceneSeries, yd: AxisDomain, out: DisplayItem[]): void {
  const sw = se.trace.sweep!;
  const view = se.trace.config.sweepView;
  const env = envelopeOf(se.trace, view?.hidden?.length ? shownRuns(sw, view) : null);
  if (!env || env.x.length === 0) return;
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
  const top: number[] = [];
  const bottom: number[] = [];
  const flush = () => {
    if (top.length >= 4) {
      const xy = new Float64Array(top.length + bottom.length);
      xy.set(top);
      for (let i = bottom.length - 2, o = top.length; i >= 0; i -= 2, o += 2) {
        xy[o] = bottom[i];
        xy[o + 1] = bottom[i + 1];
      }
      out.push({ k: 'path', xy, close: true, fill: se.style.color, alpha: 0.16 * se.style.opacity });
    }
    top.length = 0;
    bottom.length = 0;
  };
  const width = (xd.max - xd.min) / columns;
  let col = NaN;
  let cx = 0;
  let lo = Infinity;
  let hi = -Infinity;
  const emit = () => {
    if (lo <= hi) {
      const px = mapValueToPx(cx, xd, s.x, s.width);
      top.push(px, mapValueToPx(hi, yd, s.y, s.height, true));
      bottom.push(px, mapValueToPx(lo, yd, s.y, s.height, true));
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
    const c = Math.floor((x - xd.min) / width);
    if (c !== col) {
      emit();
      lo = Infinity;
      hi = -Infinity;
      col = c;
      cx = c < 0 || c >= columns ? x : xd.min + (c + 0.5) * width;
    }
    if (env.min[i] < lo) lo = env.min[i];
    if (env.max[i] > hi) hi = env.max[i];
    if (x > xd.max) break;
  }
  emit();
  flush();
}

/** Each shown run of family `se` as its own line (or markers in Scatter), the envelope band first. */
export function sweepSeriesItems(fig: SceneFigure, s: SceneSubplot, se: SceneSeries, yd: AxisDomain, out: DisplayItem[]): void {
  const sw = se.trace.sweep!;
  const view = se.trace.config.sweepView;
  if (view?.envelope) bandItems(fig, s, se, yd, out);
  const colours = runColours(sw, view, darkOf(fig));
  const xd = fig.x.domain;
  const mode = fig.mode;
  const columns = Math.max(1, Math.round(s.width * fig.dpr));
  const st = se.style;
  const alpha = st.opacity;
  const scatter = mode === 'scatter';
  const step = mode === 'step';
  for (const k of shownRuns(sw, view)) {
    const { xs, ys } = traceRunSeries(se.trace, k, xd.min, xd.max, columns, RUN_SLOT);
    if (xs.length === 0) continue;
    const color = colours ? colours[k] : st.color;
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

/** The hovered family's soft emphasis: every shown run, one path of separate parts. */
export function sweepHoverPath(fig: SceneFigure, s: SceneSubplot, se: SceneSeries, yd: AxisDomain): { xy: Float64Array; starts: number[] } | null {
  const sw = se.trace.sweep!;
  const xd = fig.x.domain;
  const pts = new PointList(1024);
  const starts: number[] = [];
  for (const k of shownRuns(sw, se.trace.config.sweepView)) {
    const { xs, ys } = traceRunSeries(se.trace, k, xd.min, xd.max, s.width * fig.dpr, RUN_SLOT);
    if (xs.length < 2) continue;
    starts.push(pts.n);
    runPoints(xs, ys, xd, yd, s, fig.mode === 'step', pts);
  }
  return starts.length > 0 ? { xy: pts.array(), starts } : null;
}

/**
 * The colour scale of each coloured family, shown with the legend: a box in the lane's upper corner away from the
 * legend, the parameter's name over a row per run (a short line in its colour and its value), or over a ramp with
 * its lowest, middle and highest value when more than `SCALE_ROWS` runs are shown.
 */
export function sweepScaleItems(fig: SceneFigure, out: DisplayItem[]): void {
  const lg = fig.legend;
  if (!lg) return;
  const dark = darkOf(fig);
  const theme = fig.theme;
  const font: SceneFont = lg.font;
  const titleFont: SceneFont = { ...font, weight: '700' };
  const css = fontCss(font);
  const tcss = fontCss(titleFont);
  const rowH = Math.round(font.size * 1.5);
  for (const s of fig.subplots) {
    if (s.content !== 'series') continue;
    const scales = s.series.filter((se) => drawnAsRuns(se) && se.trace.config.visible).map((se) => colourScale(se.trace.sweep!, se.trace.config.sweepView, dark)).filter((x) => x !== null);
    if (scales.length === 0) continue;
    const legendLeft = lg.box.x + lg.box.width / 2 < s.x + s.width / 2;
    let y = s.y + 8;
    for (const sc of scales) {
      const labelW = Math.max(fig.measure(sc.title, tcss), ...sc.rows.map((r) => fig.measure(r.label, css) + 22));
      const w = Math.ceil(labelW + 16);
      const rampH = sc.ramp ? 8 : 0;
      const h = 8 + rowH + rampH + sc.rows.length * rowH + 4;
      const x = legendLeft ? s.x + s.width - w - 8 : s.x + 8;
      if (h > s.height - 16) continue;
      out.push({ k: 'rrect', x, y, w, h, r: 6, fill: theme.legendBg, stroke: { color: theme.legendBorder, width: 1 } });
      out.push({ k: 'text', text: sc.title, x: x + 8, y: y + 4 + rowH / 2, font: titleFont, color: theme.fg, align: 'left', baseline: 'middle' });
      let ry = y + 4 + rowH;
      if (sc.ramp) {
        const n = 24;
        const bw = (w - 16) / n;
        const lo = sc.rows[0].colour;
        const hi = sc.rows[sc.rows.length - 1].colour;
        for (let i = 0; i < n; i++) out.push({ k: 'rect', x: x + 8 + i * bw, y: ry, w: bw + 0.5, h: 6, fill: mixHex(lo, sc.rows[1].colour, hi, i / (n - 1)) });
        ry += rampH;
      }
      for (const row of sc.rows) {
        const cy = ry + rowH / 2;
        out.push({ k: 'path', xy: Float64Array.of(x + 8, cy, x + 22, cy), stroke: { color: row.colour, width: 2.4 } });
        out.push({ k: 'text', text: row.label, x: x + 28, y: cy, font, color: theme.fg, align: 'left', baseline: 'middle' });
        ry += rowH;
      }
      y += h + 6;
    }
  }
}

/** Between three colours (low, middle, high) at u in [0, 1], channel by channel. */
function mixHex(a: string, m: string, b: string, u: number): string {
  const [p, q, f] = u < 0.5 ? [a, m, u * 2] : [m, b, (u - 0.5) * 2];
  const ch = (h: string, i: number) => parseInt(h.slice(1 + 2 * i, 3 + 2 * i), 16);
  return `#${[0, 1, 2].map((i) => Math.round(ch(p, i) + (ch(q, i) - ch(p, i)) * f).toString(16).padStart(2, '0')).join('')}`;
}
