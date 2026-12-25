/**
 * The display list's lane contents (E1; from render/analog.ts, digital.ts, extras.ts and legend.ts): spans, reference
 * lines, the series of every mode, histogram, eye, X-Y, fills, fits, decoder frames, digital lanes, the mini FFT
 * inset, the legend and the hovered trace's emphasis. Samples are reduced here to one column per device pixel.
 */
import { formatDigitalValue } from '../../waveforms/vcd';
import { visibleTransitions } from '../data/digital';
import { XYReducer } from '../data/xy';
import { type AxisDomain, decimateSeries, mapValueToPx } from '../layout';
import { SeriesBuffer, drawSeries } from '../data/draw';
import { traceAxis, tracePyramid, traceRunSeries, traceSeries, traceValues, traceXf } from '../traceData';
import { shownColor } from '../traceStyle';
import type { HistogramData } from '../stats';
import type { MarkerShape, ResolvedTrace } from '../types';
import { MONO_FONT, crisp } from '../render/ctx';
import { type DLStroke, type DisplayItem, PointList, dashOf } from './list';
import { spectrogramItems } from './displaySpec';
import { drawnAsRuns, fillPairs, sweepHoverPath, sweepScaleItems, sweepSeriesItems, xyRuns } from './displaySweep';
import { type SceneFigure, type SceneFont, type SceneLegend, type SceneSeries, type SceneSubplot, fontCss } from './figure';

const LOG_BUFFERS = new WeakMap<object, SeriesBuffer[]>();

/**
 * `traceSeries` over the X domain `d` (U2a-1 of the FFT plan): on a log X axis the columns are equal in log10 X
 * (`DrawWindow.logX`), so every decade gets its share of the pixels and peaks are kept as on a linear axis; on a
 * linear axis it is `traceSeries` itself. The points are views into a buffer kept per (trace, slot), overwritten by
 * the next call with the same slot.
 */
export function axisSeries(
  tr: ResolvedTrace,
  d: AxisDomain,
  columns: number,
  slot = 0
): { xs: Float64Array; ys: Float64Array; mode: 'raw' | 'columns' } {
  if (!d.log) return traceSeries(tr, d.min, d.max, columns, slot);
  let bufs = LOG_BUFFERS.get(tr);
  if (!bufs) LOG_BUFFERS.set(tr, (bufs = []));
  const buf = bufs[slot] ?? (bufs[slot] = new SeriesBuffer());
  const mode = drawSeries(tracePyramid(tr), traceValues(tr), traceAxis(tr), traceXf(tr), { xMin: d.min, xMax: d.max, columns: Math.max(1, Math.round(columns)), logX: true }, buf);
  return { xs: buf.xs.subarray(0, buf.length), ys: buf.ys.subarray(0, buf.length), mode };
}

/** `axisSeries` of run `k` of a family, or of the whole trace (`k` -1). */
export const runOrWhole = (tr: ResolvedTrace, k: number, d: AxisDomain, columns: number, slot: number): { xs: Float64Array; ys: Float64Array } =>
  k < 0 ? axisSeries(tr, d, columns, slot) : traceRunSeries(tr, k, d.min, d.max, columns, slot, d.log);

/** Shared by every X-Y lane (its visited map is reused). */
const XY_REDUCER = new XYReducer();

const mono = (weight: string, size: number): SceneFont => ({ weight, size, family: MONO_FONT });

function yDomOf(s: SceneSubplot, se: { axis: 'left' | 'right' }): AxisDomain {
  return se.axis === 'right' && s.yRight ? s.yRight.domain : s.yLeft!.domain;
}

export function subplotContent(fig: SceneFigure, s: SceneSubplot, out: DisplayItem[]): void {
  if (s.kind === 'digital') digitalItems(fig, s, out);
  else if (s.kind === 'fft') insetItems(fig, s, out);
  else {
    const items: DisplayItem[] = [];
    spanItems(fig, s, items);
    refLineItems(fig, s, items);
    if (s.content === 'histogram') histogramItems(fig, s, items);
    else if (s.content === 'eye') eyeItems(fig, s, items);
    else if (s.content === 'spectrogram') spectrogramItems(fig, s, items);
    else if (s.content === 'xy') xyItems(fig, s, items);
    else if (s.content === 'series') {
      fillItems(fig, s, items);
      seriesItems(fig, s, items);
      fitItems(fig, s, items);
    }
    decoderItems(fig, s, items);
    out.push({ k: 'clip', x: s.x, y: s.y, w: s.width, h: s.height, items });
  }
}

function spanItems(fig: SceneFigure, s: SceneSubplot, out: DisplayItem[]): void {
  const xd = fig.x.domain;
  const font: SceneFont = { weight: '600', size: 10, family: fig.theme.fontFamily };
  for (const span of s.spans) {
    const fill = span.color || 'rgba(16,185,129,0.14)';
    const alpha = fill.startsWith('#') ? Math.max(0.02, Math.min(0.85, typeof span.opacity === 'number' ? span.opacity : 0.16)) : 1;
    if (span.orientation === 'v') {
      const px0 = mapValueToPx(span.min, xd, s.x, s.width);
      const px1 = mapValueToPx(span.max, xd, s.x, s.width);
      const left = Math.min(px0, px1);
      const rw = Math.abs(px1 - px0);
      out.push({ k: 'rect', x: left, y: s.y, w: rw, h: s.height, fill, alpha });
      if (span.showLabel !== false && span.label && rw >= 26) {
        out.push({ k: 'text', text: span.label, x: left + rw / 2, y: s.y + 6, font, color: fig.theme.muted, align: 'center', baseline: 'top', maxWidth: Math.max(20, rw - 8) });
      }
    } else {
      const yd = s.yLeft!.domain;
      const py0 = mapValueToPx(span.min, yd, s.y, s.height, true);
      const py1 = mapValueToPx(span.max, yd, s.y, s.height, true);
      const top = Math.min(py0, py1);
      const rh = Math.abs(py1 - py0);
      out.push({ k: 'rect', x: s.x, y: top, w: s.width, h: rh, fill, alpha });
      if (span.showLabel !== false && span.label && rh >= 14) {
        out.push({ k: 'text', text: span.label, x: s.x + s.width - 8, y: top + rh / 2, font, color: fig.theme.muted, align: 'right', baseline: 'middle' });
      }
    }
  }
}

/**
 * BL317: how far down (+) or up (−) a label box [x0, x1] × [y, y + h] moves to keep clear of the boxes in `taken` (flat
 * [x0, x1, y0, y1] each; the box is added where it ends): 0 when it overlaps none, else h + 2 at a time away from the
 * nearer of the edges `lo` and `hi` to the first free place between them (0 when none is free). The reference-line
 * labels of a lane, the FFT's legend band and callouts use it, so labels that do not overlap stay where they were.
 */
export function stackLabel(taken: number[], x0: number, x1: number, y: number, h: number, lo: number, hi: number): number {
  const free = (t: number): boolean => {
    for (let i = 0; i < taken.length; i += 4) if (x0 < taken[i + 1] && taken[i] < x1 && t < taken[i + 3] && taken[i + 2] < t + h) return false;
    return true;
  };
  let d = 0;
  if (!free(y)) {
    const step = (y - lo <= hi - y - h ? 1 : -1) * (h + 2);
    for (d = step; y + d >= lo && y + d + h <= hi && !free(y + d); d += step);
    if (y + d < lo || y + d + h > hi) d = 0;
  }
  taken.push(x0, x1, y + d, y + d + h);
  return d;
}

const REF_FONT_SIZE = 10.5;

/**
 * U7f (BL322): each reference line's label width and its `stackLabel` shift (figure units, + down) in `s`, in the
 * order of `s.refLines` (0 for a line with no label). The display list and the TikZ and matplotlib writers all place
 * their labels by it, so the code exports stack the labels as the picture does.
 */
export function refLabelPlaces(fig: SceneFigure, s: SceneSubplot): { tw: number; shift: number }[] {
  const css = fontCss({ weight: '600', size: REF_FONT_SIZE, family: fig.theme.fontFamily });
  const takenH: number[] = [];
  const takenV: number[] = [];
  const out: { tw: number; shift: number }[] = [];
  for (const ref of s.refLines) {
    if (!ref.label) {
      out.push({ tw: 0, shift: 0 });
      continue;
    }
    const tw = fig.measure(ref.label, css);
    let shift: number;
    if (ref.orientation === 'h') {
      const dom = ref.yAxis === 'right' && s.yRight ? s.yRight.domain : s.yLeft!.domain;
      const py = crisp(mapValueToPx(ref.value, dom, s.y, s.height, true));
      const rx = s.x + s.width - tw - 12;
      const ry0 = Math.max(s.y + 4, py - 18);
      shift = stackLabel(takenH, rx, rx + tw + 8, ry0, 15, s.y + 4, s.y + s.height);
    } else {
      const lx = crisp(mapValueToPx(ref.value, fig.x.domain, s.x, s.width)) + 6;
      shift = stackLabel(takenV, lx - 3, lx + tw + 5, s.y + 10, 16, s.y + 4, s.y + s.height);
    }
    out.push({ tw, shift });
  }
  return out;
}

function refLineItems(fig: SceneFigure, s: SceneSubplot, out: DisplayItem[]): void {
  const theme = fig.theme;
  const font: SceneFont = { weight: '600', size: REF_FONT_SIZE, family: theme.fontFamily };
  const places = s.refLines.some((r) => r.label) ? refLabelPlaces(fig, s) : null;
  for (let i = 0; i < s.refLines.length; i++) {
    const ref = s.refLines[i];
    const color = shownColor(theme, ref.color || theme.muted);
    const stroke: DLStroke = { color, width: 1.25, dash: [5, 4] };
    if (ref.orientation === 'h') {
      const dom = ref.yAxis === 'right' && s.yRight ? s.yRight.domain : s.yLeft!.domain;
      const py = crisp(mapValueToPx(ref.value, dom, s.y, s.height, true));
      out.push({ k: 'path', xy: Float64Array.of(s.x, py, s.x + s.width, py), stroke });
      if (ref.label) {
        const { tw, shift } = places![i];
        const rx = s.x + s.width - tw - 12;
        const ry = Math.max(s.y + 4, py - 18) + shift;
        out.push({ k: 'rrect', x: rx, y: ry, w: tw + 8, h: 15, r: 3, fill: theme.legendBg });
        out.push({ k: 'text', text: ref.label, x: rx + 4, y: ry + 7.5, font, color, align: 'left', baseline: 'middle' });
      }
    } else {
      const px = crisp(mapValueToPx(ref.value, fig.x.domain, s.x, s.width));
      out.push({ k: 'path', xy: Float64Array.of(px, s.y, px, s.y + s.height), stroke });
      if (ref.label) {
        const { tw, shift } = places![i];
        const lx = px + 6;
        const ly = s.y + 12 + shift;
        out.push({ k: 'rrect', x: lx - 3, y: ly - 2, w: tw + 8, h: 16, r: 3, fill: theme.legendBg });
        out.push({ k: 'text', text: ref.label, x: lx + 1, y: ly + 1, font, color, align: 'left', baseline: 'top' });
      }
    }
  }
}

function histogramItems(fig: SceneFigure, s: SceneSubplot, out: DisplayItem[]): void {
  const h = s.histogram;
  if (!h) return;
  if (h.multi) return histogramMultiItems(fig, s, h, out);
  const xd = fig.x.domain;
  const yd = s.yLeft!.domain;
  const hist = h.data;
  const st = h.series.style;
  const zeroY = mapValueToPx(0, yd, s.y, s.height, true);
  for (let i = 0; i < hist.heights.length; i++) {
    const px0 = mapValueToPx(hist.edges[i], xd, s.x, s.width);
    const px1 = mapValueToPx(hist.edges[i + 1], xd, s.x, s.width);
    const py = mapValueToPx(hist.heights[i], yd, s.y, s.height, true);
    const r = { x: px0 + 0.5, y: py, w: Math.max(1, px1 - px0 - 1), h: Math.max(0, zeroY - py) };
    out.push({ k: 'rect', ...r, fill: st.color, alpha: 0.78 * st.opacity });
    out.push({ k: 'rect', ...r, stroke: { color: fig.theme.axesBg, width: 0.8 } });
  }
  if (h.gaussian && hist.std > 1e-12) {
    const steps = 120;
    const scale = h.density ? 1 : hist.totalCount * hist.binWidth;
    const xy = new Float64Array((steps + 1) * 2);
    for (let i = 0; i <= steps; i++) {
      const xv = xd.min + (i / steps) * (xd.max - xd.min);
      const z = (xv - hist.mean) / hist.std;
      const pdf = (scale / (hist.std * Math.sqrt(2 * Math.PI))) * Math.exp(-0.5 * z * z);
      xy[2 * i] = mapValueToPx(xv, xd, s.x, s.width);
      xy[2 * i + 1] = mapValueToPx(pdf, yd, s.y, s.height, true);
    }
    out.push({ k: 'path', xy, stroke: { color: h.gaussianColor, width: 2.1 } });
  }
}

/** The Gaussian of a histogram's mean and σ over the X domain, in its own scale (density or counts). */
function gaussianXY(hist: HistogramData, density: boolean, xd: AxisDomain, yd: AxisDomain, s: SceneSubplot): Float64Array {
  const steps = 120;
  const scale = density ? 1 : hist.totalCount * hist.binWidth;
  const xy = new Float64Array((steps + 1) * 2);
  for (let i = 0; i <= steps; i++) {
    const xv = xd.min + (i / steps) * (xd.max - xd.min);
    const z = (xv - hist.mean) / hist.std;
    xy[2 * i] = mapValueToPx(xv, xd, s.x, s.width);
    xy[2 * i + 1] = mapValueToPx((scale / (hist.std * Math.sqrt(2 * Math.PI))) * Math.exp(-0.5 * z * z), yd, s.y, s.height, true);
  }
  return xy;
}

/**
 * N5: several traces on shared bins: each translucent in its colour with its outline on top, then per trace its mean
 * (solid) and mean ± σ (dashed) across the lane, and its Gaussian when asked for.
 */
function histogramMultiItems(fig: SceneFigure, s: SceneSubplot, h: NonNullable<SceneSubplot['histogram']>, out: DisplayItem[]): void {
  const xd = fig.x.domain;
  const yd = s.yLeft!.domain;
  const zeroY = mapValueToPx(0, yd, s.y, s.height, true);
  for (const m of h.multi ?? []) {
    const hist = m.data;
    const st = m.series.style;
    const line = new PointList(hist.heights.length * 2 + 2);
    line.push(mapValueToPx(hist.edges[0], xd, s.x, s.width), zeroY);
    for (let i = 0; i < hist.heights.length; i++) {
      const px0 = mapValueToPx(hist.edges[i], xd, s.x, s.width);
      const px1 = mapValueToPx(hist.edges[i + 1], xd, s.x, s.width);
      const py = mapValueToPx(hist.heights[i], yd, s.y, s.height, true);
      if (hist.heights[i] > 0) out.push({ k: 'rect', x: px0, y: py, w: Math.max(0.5, px1 - px0), h: Math.max(0, zeroY - py), fill: st.color, alpha: 0.36 * st.opacity });
      line.push(px0, py);
      line.push(px1, py);
    }
    line.push(mapValueToPx(hist.edges[hist.edges.length - 1], xd, s.x, s.width), zeroY);
    out.push({ k: 'path', xy: line.array(), stroke: { color: st.color, width: 1.4 }, alpha: Math.min(1, 0.95 * st.opacity + 0.05) });
  }
  for (const m of h.multi ?? []) {
    const { mean, std } = m.stats;
    const color = m.series.style.color;
    const vx = (v: number) => crisp(mapValueToPx(v, xd, s.x, s.width));
    out.push({ k: 'path', xy: Float64Array.of(vx(mean), s.y, vx(mean), s.y + s.height), stroke: { color, width: 1.8 } });
    if (std > 0) {
      const xy = Float64Array.of(vx(mean - std), s.y, vx(mean - std), s.y + s.height, vx(mean + std), s.y, vx(mean + std), s.y + s.height);
      out.push({ k: 'path', xy, starts: [0, 2], stroke: { color, width: 1.2, dash: [5, 4] } });
    }
    if (h.gaussian && m.data.std > 1e-12) out.push({ k: 'path', xy: gaussianXY(m.data, h.density, xd, yd, s), stroke: { color, width: 2.1, dash: [2, 2] } });
  }
}

function eyeItems(fig: SceneFigure, s: SceneSubplot, out: DisplayItem[]): void {
  const e = s.eye;
  if (!e) return;
  const xd = (s.xOwn ?? fig.x).domain;
  const yd = s.yLeft!.domain;
  const st = e.series.style;
  const f = e.folded;
  if (e.persistence && f.count > 0 && fig.images) {
    // The picture covers the domain it was made for (O2e: one of another domain, drawn while the new one is made,
    // is stretched to where that domain lies in this one; the lane's clip cuts what falls outside).
    const m = e.image;
    if (m) {
      const x0 = mapValueToPx(m.xMin, xd, s.x, s.width);
      const x1 = mapValueToPx(m.xMax, xd, s.x, s.width);
      const y0 = mapValueToPx(m.yMax, yd, s.y, s.height, true);
      const y1 = mapValueToPx(m.yMin, yd, s.y, s.height, true);
      const same = m.xMin === xd.min && m.xMax === xd.max && m.yMin === yd.min && m.yMax === yd.max;
      const img = m.image;
      out.push({
        k: 'image',
        ...(same ? { x: s.x, y: s.y, w: s.width, h: s.height } : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }),
        width: img.width,
        height: img.height,
        pixels: img.pixels,
        alpha: Math.max(0.25, Math.min(1, st.opacity)),
      });
    }
  } else {
    const stroke = { color: st.color, width: Math.max(1, st.lineWidth) };
    const alpha = Math.max(0.16, Math.min(0.85, st.opacity));
    for (let sg = 0; sg < f.count; sg++) {
      const a = f.starts[sg];
      const b = f.starts[sg + 1];
      const xy = new Float64Array((b - a) * 2);
      for (let i = a; i < b; i++) {
        xy[2 * (i - a)] = mapValueToPx(f.px[i], xd, s.x, s.width);
        xy[2 * (i - a) + 1] = mapValueToPx(f.py[i], yd, s.y, s.height, true);
      }
      if (b > a) out.push({ k: 'path', xy, stroke, alpha });
    }
  }
  const mask = e.mask;
  if (mask && mask.polygon.length >= 3) {
    const xy = new Float64Array(mask.polygon.length * 2);
    mask.polygon.forEach(([mx, my], i) => {
      xy[2 * i] = mapValueToPx(mx, xd, s.x, s.width);
      xy[2 * i + 1] = mapValueToPx(my, yd, s.y, s.height, true);
    });
    out.push({
      k: 'path',
      xy,
      close: true,
      fill: mask.passed ? 'rgba(16, 185, 129, 0.16)' : 'rgba(220, 38, 38, 0.20)',
      stroke: { color: mask.passed ? '#10b981' : '#dc2626', width: 1.6 },
    });
    // O2c: the badge's box is placed clear of the legend by the scene (eyeBadge.ts).
    const b = e.badge;
    if (b) {
      out.push({ k: 'rrect', x: b.box.x, y: b.box.y, w: b.box.width, h: b.box.height, r: 4, fill: mask.passed ? '#059669' : '#dc2626' });
      out.push({ k: 'text', text: b.text, x: b.box.x + 7, y: b.box.y + b.box.height / 2, font: b.font, color: '#ffffff', align: 'left', baseline: 'middle' });
    }
  } else if (e.metrics && e.threshold !== null) {
    const py = crisp(mapValueToPx(e.threshold, yd, s.y, s.height, true));
    out.push({ k: 'path', xy: Float64Array.of(s.x, py, s.x + s.width, py), stroke: { color: fig.theme.muted, width: 1, dash: [4, 4] }, alpha: 0.7 });
  }
}

function xyItems(fig: SceneFigure, s: SceneSubplot, out: DisplayItem[]): void {
  const xSrc = s.xyX;
  if (!xSrc) return;
  const xd = fig.x.domain;
  const xVals = traceValues(xSrc.trace);
  const xT = traceXf(xSrc.trace);
  for (const se of s.series) {
    if (se.id === xSrc.id) continue;
    const yVals = traceValues(se.trace);
    const yT = traceXf(se.trace);
    const n = Math.min(xVals.length, yVals.length);
    const yd = yDomOf(s, se);
    // BL754: each run of a family a curve of its own, never joined to the next.
    const runs = xyRuns(xSrc.trace, se.trace);
    // One point per newly occupied device pixel (F13), segments kept where they join drawn cells.
    const count = XY_REDUCER.reduce(
      xVals,
      yVals,
      {
        xMin: xd.min,
        xMax: xd.max,
        yMin: yd.min,
        yMax: yd.max,
        width: Math.max(1, Math.round(s.width * fig.dpr)),
        height: Math.max(1, Math.round(s.height * fig.dpr)),
        logX: xd.log,
        logY: yd.log,
      },
      { lines: true, n, xMap: { gain: xT.gain, offset: xT.offset }, yMap: { gain: yT.gain, offset: yT.offset }, runs }
    );
    const idx = XY_REDUCER.indices;
    const pts = new PointList(count);
    const starts: number[] = [];
    let pen = false;
    for (let k = 0; k < count; k++) {
      const i = idx[k];
      if (i < 0) {
        pen = false;
        continue;
      }
      if (!pen) starts.push(pts.n);
      pts.push(mapValueToPx(xVals[i] * xT.gain + xT.offset, xd, s.x, s.width), mapValueToPx(yVals[i] * yT.gain + yT.offset, yd, s.y, s.height, true));
      pen = true;
    }
    if (pts.n > 0) {
      out.push({ k: 'path', xy: pts.array(), starts, stroke: { color: se.style.color, width: se.style.lineWidth, dash: dashOf(se.style.lineStyle) }, alpha: se.style.opacity });
    }
  }
}

function fillItems(fig: SceneFigure, s: SceneSubplot, out: DisplayItem[]): void {
  const xd = fig.x.domain;
  const maxBuckets = Math.max(180, Math.round(s.width * 0.7));
  for (const f of s.fills) {
    const yd = yDomOf(s, f.series);
    // BL754: one area, or one per run of a family.
    for (const pair of fillPairs(fig, f.series, f.peer, f.color)) {
      const a = runOrWhole(f.series.trace, pair.a, xd, maxBuckets, 1);
      const b = runOrWhole(f.peer, pair.b, xd, maxBuckets, 2);
      if (a.xs.length < 2 || b.xs.length < 2) continue;
      const xy = new Float64Array((a.xs.length + b.xs.length) * 2);
      let o = 0;
      for (let i = 0; i < a.xs.length; i++) {
        xy[o++] = mapValueToPx(a.xs[i], xd, s.x, s.width);
        xy[o++] = mapValueToPx(a.ys[i], yd, s.y, s.height, true);
      }
      for (let i = b.xs.length - 1; i >= 0; i--) {
        xy[o++] = mapValueToPx(b.xs[i], xd, s.x, s.width);
        xy[o++] = mapValueToPx(b.ys[i], yd, s.y, s.height, true);
      }
      out.push({ k: 'path', xy, close: true, fill: pair.colour, alpha: f.opacity });
    }
  }
}

/** A trace's points in figure units, `step` with the corner before each sample. */
function seriesPoints(xs: ArrayLike<number>, ys: ArrayLike<number>, xd: AxisDomain, yd: AxisDomain, s: SceneSubplot, step: boolean): Float64Array {
  const n = xs.length;
  const xy = new Float64Array((step && n > 0 ? 2 * n - 1 : n) * 2);
  let o = 0;
  let prevPy = 0;
  for (let i = 0; i < n; i++) {
    const px = mapValueToPx(xs[i], xd, s.x, s.width);
    const py = mapValueToPx(ys[i], yd, s.y, s.height, true);
    if (step && i > 0) {
      xy[o++] = px;
      xy[o++] = prevPy;
    }
    xy[o++] = px;
    xy[o++] = py;
    prevPy = py;
  }
  return xy;
}

function seriesItems(fig: SceneFigure, s: SceneSubplot, out: DisplayItem[]): void {
  const xd = fig.x.domain;
  const mode = fig.mode;
  const columns = Math.max(1, Math.round(s.width * fig.dpr));
  const barCount = Math.max(1, s.series.filter((t) => t.kind === 'analog').length);
  s.series.forEach((se, traceIdx) => {
    const yd = yDomOf(s, se);
    // N2b: a family of runs, each run its own line (displaySweep.ts).
    if (drawnAsRuns(se) && mode !== 'bar' && mode !== 'stem') return sweepSeriesItems(fig, s, se, yd, out);
    const { xs, ys } = axisSeries(se.trace, xd, columns);
    if (xs.length === 0) return;
    const st = se.style;
    const alpha = st.opacity;
    if (mode === 'bar') {
      const zeroY = mapValueToPx(0, yd, s.y, s.height, true);
      const slotW = xs.length > 1 ? Math.max(3, (s.width / xs.length) * 0.78) : 16;
      const singleW = Math.max(2, slotW / barCount);
      for (let i = 0; i < xs.length; i++) {
        const cx = mapValueToPx(xs[i], xd, s.x, s.width);
        const py = mapValueToPx(ys[i], yd, s.y, s.height, true);
        out.push({ k: 'rect', x: cx - slotW / 2 + traceIdx * singleW, y: Math.min(py, zeroY), w: Math.max(1.5, singleW - 1), h: Math.abs(zeroY - py), fill: st.color, alpha });
      }
    } else if (mode === 'stem') {
      const zeroY = mapValueToPx(0, yd, s.y, s.height, true);
      const shape: MarkerShape = st.marker === 'none' ? 'circle' : st.marker;
      for (let i = 0; i < xs.length; i++) {
        const px = mapValueToPx(xs[i], xd, s.x, s.width);
        const py = mapValueToPx(ys[i], yd, s.y, s.height, true);
        // Stems after the first are 1.4 wide: the engine's markers left that width behind (kept, no visible change).
        out.push({ k: 'path', xy: Float64Array.of(px, zeroY, px, py), stroke: { color: st.color, width: i === 0 ? st.lineWidth : 1.4 }, alpha });
        out.push({ k: 'markers', shape, xy: Float64Array.of(px, py), size: Math.max(3, st.markerSize), color: st.color, alpha });
      }
    } else if (mode === 'scatter') {
      const shape: MarkerShape = st.marker === 'none' ? 'circle' : st.marker;
      out.push({ k: 'markers', shape, xy: seriesPoints(xs, ys, xd, yd, s, false), size: Math.max(3.5, st.markerSize), color: st.color, alpha, dash: dashOf(st.lineStyle) });
    } else {
      const xy = seriesPoints(xs, ys, xd, yd, s, mode === 'step');
      out.push({ k: 'path', xy, stroke: { color: st.color, width: st.lineWidth, dash: dashOf(st.lineStyle) }, alpha });
      if (mode === 'area') {
        const baseY = mapValueToPx(Math.max(yd.min, 0), yd, s.y, s.height, true);
        const poly = new Float64Array(xy.length + 4);
        poly.set(xy);
        poly[xy.length] = mapValueToPx(xs[xs.length - 1], xd, s.x, s.width);
        poly[xy.length + 1] = baseY;
        poly[xy.length + 2] = mapValueToPx(xs[0], xd, s.x, s.width);
        poly[xy.length + 3] = baseY;
        out.push({ k: 'path', xy: poly, close: true, fill: st.color, alpha: 0.2 * st.opacity });
      }
      if (st.marker !== 'none' && xs.length <= 250) {
        out.push({ k: 'markers', shape: st.marker, xy: seriesPoints(xs, ys, xd, yd, s, false), size: st.markerSize, color: st.color, alpha });
      }
    }
  });
}

function fitItems(fig: SceneFigure, s: SceneSubplot, out: DisplayItem[]): void {
  const f = s.fit;
  if (!f) return;
  const xd = fig.x.domain;
  const yd = yDomOf(s, f.series);
  const fit = f.result;
  const steps = 160;
  const pts = new PointList(steps + 1);
  for (let i = 0; i <= steps; i++) {
    const xv = xd.min + (i / steps) * (xd.max - xd.min);
    const yv = fit.evaluate(xv);
    if (!Number.isFinite(yv)) continue;
    pts.push(mapValueToPx(xv, xd, s.x, s.width), mapValueToPx(yv, yd, s.y, s.height, true));
  }
  if (pts.n > 0) out.push({ k: 'path', xy: pts.array(), stroke: { color: f.color, width: 2, dash: [6, 4] } });
  if (f.showResiduals && fit.residualsX.length > 0) {
    const stride = Math.max(1, Math.floor(fit.residualsX.length / 90));
    const p = new PointList(Math.ceil(fit.residualsX.length / stride) * 2);
    for (let i = 0; i < fit.residualsX.length; i += stride) {
      const xv = fit.residualsX[i];
      const fitY = fit.evaluate(xv);
      const px = mapValueToPx(xv, xd, s.x, s.width);
      p.push(px, mapValueToPx(fitY, yd, s.y, s.height, true));
      p.push(px, mapValueToPx(fitY + fit.residualsY[i], yd, s.y, s.height, true));
    }
    out.push({ k: 'path', xy: p.array(), segments: true, stroke: { color: f.residualColor, width: 1 }, alpha: 0.5 });
  }
}

function decoderItems(fig: SceneFigure, s: SceneSubplot, out: DisplayItem[]): void {
  if (s.decoders.length === 0) return;
  const xd = fig.x.domain;
  const pillH = 18;
  const items: DisplayItem[] = [];
  s.decoders.forEach(({ decoder, frames }, rowIdx) => {
    const ry = s.y + 6 + rowIdx * (pillH + 4);
    for (const f of frames) {
      if (f.tEnd < xd.min || f.tStart > xd.max) continue;
      const x0 = Math.max(s.x, mapValueToPx(f.tStart, xd, s.x, s.width));
      const x1 = Math.min(s.x + s.width, mapValueToPx(f.tEnd, xd, s.x, s.width));
      const w = Math.max(8, x1 - x0);
      const fill = f.kind === 'error' ? 'rgba(220,38,38,0.85)' : f.kind === 'addr' ? 'rgba(37,99,235,0.85)' : 'rgba(15,118,110,0.85)';
      items.push({ k: 'rrect', x: x0, y: ry, w, h: pillH, r: 4, fill });
      if (w > 22) {
        items.push({ k: 'text', text: f.label, x: x0 + w / 2, y: ry + pillH / 2, font: mono('700', 9.5), color: '#ffffff', align: 'center', baseline: 'middle', maxWidth: w - 6 });
      }
    }
    if (frames.length === 0) {
      items.push({ k: 'text', text: `${decoder.protocol.toUpperCase()}: no frames in view`, x: s.x + 8, y: ry + 3, font: mono('600', 9.5), color: fig.theme.muted, align: 'left', baseline: 'top' });
    }
  });
  out.push({ k: 'clip', x: s.x, y: s.y, w: s.width, h: s.height, items });
}

function digitalItems(fig: SceneFigure, s: SceneSubplot, out: DisplayItem[]): void {
  const theme = fig.theme;
  const xd = fig.x.domain;
  const laneCount = Math.max(1, s.series.length);
  const laneH = s.height / laneCount;
  const padY = Math.max(4, Math.min(8, laneH * 0.16));
  const dark = theme.id === 'dark-scope';
  s.series.forEach((se, idx) => {
    const top = s.y + idx * laneH;
    const yHi = top + padY;
    const yLo = top + laneH - padY;
    const yMid = 0.5 * (yHi + yLo);
    if (idx % 2 === 1) out.push({ k: 'rect', x: s.x, y: top, w: s.width, h: laneH, fill: dark ? 'rgba(255,255,255,0.025)' : 'rgba(15,23,42,0.028)' });
    if (idx > 0) out.push({ k: 'path', xy: Float64Array.of(s.x, top, s.x + s.width, top), stroke: { color: theme.grid, width: 0.7 } });
    const name = se.label.length > 14 ? `${se.label.slice(0, 13)}…` : se.label;
    out.push({ k: 'text', text: name, x: s.x - 10, y: yMid, font: { weight: '600', size: 11, family: theme.fontFamily }, color: se.style.color, align: 'right', baseline: 'middle' });
    const dig = se.trace.digital;
    if (!dig || dig.times.length === 0) return;
    const items: DisplayItem[] = [];
    const vis = visibleTransitions(dig.times, xd.min, xd.max);
    if (dig.width <= 1) {
      const pts = new PointList(2 * (vis.end - vis.start) + 2);
      for (let i = vis.start; i < vis.end; i++) {
        const t0 = dig.times[i];
        const t1 = i + 1 < dig.times.length ? dig.times[i + 1] : xd.max;
        if (t1 < xd.min || t0 > xd.max) continue;
        const x0 = mapValueToPx(Math.max(t0, xd.min), xd, s.x, s.width);
        const x1 = mapValueToPx(Math.min(t1, xd.max), xd, s.x, s.width);
        const val = dig.values[i].toLowerCase();
        const yv = val === '1' ? yHi : val === '0' ? yLo : yMid;
        pts.push(x0, yv);
        pts.push(x1, yv);
      }
      if (pts.n > 0) items.push({ k: 'path', xy: pts.array(), stroke: { color: se.style.color, width: Math.max(1.5, se.style.lineWidth) } });
    } else {
      const radix = se.trace.config.radix ?? dig.radix ?? 'hex';
      for (let i = vis.start; i < vis.end; i++) {
        const t0 = dig.times[i];
        const t1 = i + 1 < dig.times.length ? dig.times[i + 1] : xd.max;
        if (t1 < xd.min || t0 > xd.max) continue;
        const x0 = mapValueToPx(Math.max(t0, xd.min), xd, s.x, s.width);
        const x1 = mapValueToPx(Math.min(t1, xd.max), xd, s.x, s.width);
        const segW = x1 - x0;
        if (segW < 1) continue;
        const b = Math.min(4, segW * 0.28);
        const raw = dig.values[i];
        const unknown = raw.toLowerCase().includes('x') || raw.toLowerCase().includes('z');
        items.push({
          k: 'path',
          xy: Float64Array.of(x0, yMid, x0 + b, yHi, x1 - b, yHi, x1, yMid, x1 - b, yLo, x0 + b, yLo),
          close: true,
          fill: unknown ? 'rgba(239,68,68,0.18)' : dark ? 'rgba(56,189,248,0.12)' : 'rgba(15,118,110,0.09)',
          stroke: { color: unknown ? '#ef4444' : se.style.color, width: 1.4 },
        });
        if (segW >= 34) {
          items.push({ k: 'text', text: formatDigitalValue(raw, dig.width, radix), x: 0.5 * (x0 + x1), y: yMid, font: { weight: '600', size: 10.5, family: theme.fontFamily }, color: theme.fg, align: 'center', baseline: 'middle', maxWidth: Math.max(10, segW - 10) });
        }
      }
    }
    out.push({ k: 'clip', x: s.x, y: top, w: s.width, h: laneH, items });
  });
}

function insetItems(fig: SceneFigure, s: SceneSubplot, out: DisplayItem[]): void {
  const ins = s.inset;
  if (!ins) return;
  const theme = fig.theme;
  const fd = ins.xDomain;
  const yd = s.yLeft!.domain;
  const grid = new PointList(32);
  for (const tk of fd.ticks) {
    const px = crisp(mapValueToPx(tk.value, fd, s.x, s.width));
    grid.push(px, s.y);
    grid.push(px, s.y + s.height);
  }
  for (const tk of yd.ticks) {
    const py = crisp(mapValueToPx(tk.value, yd, s.y, s.height, true));
    grid.push(s.x, py);
    grid.push(s.x + s.width, py);
  }
  if (grid.n > 0) out.push({ k: 'path', xy: grid.array(), segments: true, stroke: { color: theme.grid, width: 0.8 } });

  const { xs, ys } = decimateSeries(ins.fft.freqs, ins.fft.magDb, fd.min, fd.max, Math.max(200, Math.round(s.width)));
  const spectrum: DisplayItem[] = [];
  if (xs.length > 1) {
    const xy = seriesPoints(xs, ys, fd, yd, s, false);
    spectrum.push({ k: 'path', xy, stroke: { color: ins.color, width: 1.6 } });
    const poly = new Float64Array(xy.length + 4);
    poly.set(xy);
    poly.set([mapValueToPx(xs[xs.length - 1], fd, s.x, s.width), s.y + s.height, mapValueToPx(xs[0], fd, s.x, s.width), s.y + s.height], xy.length);
    spectrum.push({ k: 'path', xy: poly, close: true, fill: ins.color, alpha: 0.14 });
  }
  out.push({ k: 'clip', x: s.x, y: s.y, w: s.width, h: s.height, items: spectrum });

  const badgeFont = mono('600', 10);
  const tw = fig.measure(ins.badge, fontCss(badgeFont)) + 12;
  out.push({ k: 'rrect', x: s.x + s.width - tw - 8, y: s.y + 6, w: tw, h: 18, r: 4, fill: theme.legendBg, stroke: { color: theme.legendBorder, width: 1 } });
  out.push({ k: 'text', text: ins.badge, x: s.x + s.width - tw - 2, y: s.y + 15, font: badgeFont, color: theme.fg, align: 'left', baseline: 'middle' });

  const tSign = fig.tickDirection === 'in' ? 1 : -1;
  const tickStroke: DLStroke = { color: theme.spine, width: 1 };
  const sx0 = crisp(s.x);
  const sy1 = crisp(s.y + s.height);
  for (const tk of yd.ticks) {
    const py = crisp(mapValueToPx(tk.value, yd, s.y, s.height, true));
    if (py < s.y - 2 || py > s.y + s.height + 2) continue;
    out.push({ k: 'path', xy: Float64Array.of(sx0, py, sx0 + 4 * tSign, py), stroke: tickStroke });
    out.push({ k: 'text', text: tk.label, x: s.x - 7, y: py, font: fig.fonts.tick, color: theme.muted, align: 'right', baseline: 'middle' });
  }
  for (const tk of fd.ticks) {
    const px = crisp(mapValueToPx(tk.value, fd, s.x, s.width));
    if (px < s.x - 2 || px > s.x + s.width + 2) continue;
    out.push({ k: 'path', xy: Float64Array.of(px, sy1, px, sy1 - 4 * tSign), stroke: tickStroke });
    out.push({ k: 'text', text: tk.label, x: px, y: s.y + s.height + 5, font: fig.fonts.tick, color: theme.muted, align: 'center', baseline: 'top' });
  }
  const lf = fig.fonts.label;
  out.push({ k: 'text', text: ins.yLabel, x: 16, y: s.y + s.height / 2, font: { ...lf, size: Math.max(9.5, lf.size - 1) }, color: theme.fg, align: 'center', baseline: 'middle', rotate: -Math.PI / 2 });
}

export function legendItems(fig: SceneFigure, out: DisplayItem[]): void {
  // F1: several eye lanes have a legend each.
  for (const lg of [fig.legend, ...(fig.laneLegends ?? [])]) if (lg) legendBoxItems(fig, lg, out);
  sweepScaleItems(fig, out);
}

function legendBoxItems(fig: SceneFigure, lg: SceneLegend, out: DisplayItem[]): void {
  const theme = fig.theme;
  const box = lg.box;
  const font = lg.font;
  const css = fontCss(font);
  if (box.outsideTop) {
    let curX = box.x;
    const cy = box.y + box.height * 0.5;
    for (const it of lg.entries) {
      out.push({ k: 'path', xy: Float64Array.of(curX, cy, curX + 16, cy), stroke: { color: it.color, width: 2.2, dash: dashOf(it.lineStyle) } });
      out.push({ k: 'text', text: it.label, x: curX + 21, y: cy, font, color: theme.fg, align: 'left', baseline: 'middle' });
      curX += fig.measure(it.label, css) + 32;
    }
    return;
  }
  out.push({
    k: 'rrect',
    x: box.x,
    y: box.y,
    w: box.width,
    h: box.height,
    r: 6,
    fill: theme.legendBg,
    shadow: { color: theme.id === 'dark-scope' ? 'rgba(0,0,0,0.45)' : 'rgba(15,23,42,0.08)', blur: 8, offsetY: 2 },
  });
  out.push({ k: 'rrect', x: box.x, y: box.y, w: box.width, h: box.height, r: 6, stroke: { color: theme.legendBorder, width: 1 } });
  if (box.separators.length > 0) {
    const p = new PointList(box.separators.length * 2);
    for (const sy of box.separators) {
      const yy = Math.round(box.y + sy) + 0.5;
      p.push(box.x + box.padX * 0.5, yy);
      p.push(box.x + box.width - box.padX * 0.5, yy);
    }
    out.push({ k: 'path', xy: p.array(), segments: true, stroke: { color: theme.legendBorder, width: 1 } });
  }
  lg.entries.forEach((it, idx) => {
    const ry = box.y + box.itemY[idx];
    const x0 = box.x + box.padX;
    out.push({ k: 'path', xy: Float64Array.of(x0, ry, x0 + 18, ry), stroke: { color: it.color, width: 2.2, dash: dashOf(it.lineStyle) } });
    if (it.marker !== 'none' || lg.scatter) {
      out.push({ k: 'markers', shape: it.marker === 'none' ? 'circle' : it.marker, xy: Float64Array.of(x0 + 9, ry), size: 3, color: it.color });
    }
    const maxWidth = box.width - box.padX * 2 - 24;
    // E51 (FFT E1c-2): an entry wrapped by computeLegendBox draws a text item per line around its row's centre.
    const lines = box.lines?.[idx];
    if (!lines) out.push({ k: 'text', text: it.label, x: x0 + 24, y: ry, font, color: theme.fg, align: 'left', baseline: 'middle', maxWidth });
    else {
      const lh = box.lineH ?? box.rowH;
      lines.forEach((text, k) => out.push({ k: 'text', text, x: x0 + 24, y: ry + (k - (lines.length - 1) / 2) * lh, font, color: theme.fg, align: 'left', baseline: 'middle', maxWidth }));
    }
  });
}

/** The hovered trace's soft emphasis over the series (the base layer's last items). */
export function hoveredItems(fig: SceneFigure, out: DisplayItem[]): void {
  for (const h of fig.hovered) {
    const s = fig.subplots.find((p) => p.index === h.subplot);
    if (!s) continue;
    const se: SceneSeries = h.series;
    const xd = fig.x.domain;
    if (drawnAsRuns(se)) {
      const runs = sweepHoverPath(fig, s, se, yDomOf(s, se));
      if (runs) out.push({ k: 'clip', x: s.x, y: s.y, w: s.width, h: s.height, items: [{ k: 'path', xy: runs.xy, starts: runs.starts, stroke: { color: se.style.color, width: se.style.lineWidth + 1.4 }, alpha: 0.42 }] });
      continue;
    }
    const { xs, ys } = axisSeries(se.trace, xd, s.width * fig.dpr, 3);
    if (xs.length < 2) continue;
    const xy = seriesPoints(xs, ys, xd, yDomOf(s, se), s, fig.mode === 'step');
    out.push({ k: 'clip', x: s.x, y: s.y, w: s.width, h: s.height, items: [{ k: 'path', xy, stroke: { color: se.style.color, width: se.style.lineWidth + 1.4 }, alpha: 0.42 }] });
  }
}
