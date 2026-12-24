/**
 * L11b (D12): the ADC test charts as display lists for the plotter's writers, so the page draws them with the canvas
 * writer and an export can write the same list as SVG or PDF. `hist`: the code density (counts per code as bars) with
 * the ideal density of the input (ramp: H_ideal over the inner codes; sine: the arcsine density of the found amplitude
 * and centre, the clipped share in the end codes); `trans`: the DNL per code (bars with error bars) above the INL per
 * transition (band and line) on one code axis. Missing codes are shaded and marked by a triangle in every panel. With
 * more codes than pixels the bars and the band become one min–max column per pixel.
 */
import { textItem, type DisplayItem, type DisplayList } from '../../plotter/scene/list';
import type { AdcResult } from '../adc/types';
import type { Limits } from '../limits';
import { adcLimitLines, type AdcLimitLine, type AdcLimitLines } from './adcLimits';
import { linearPanel, TraceSink, viewDomain, type ChartPanel, type ChartView, type FrameInput, type FrameOutput, type PlacedText } from '../plot/frame';
import { axes, hline, hlineItem, LIMIT_DASH, padded, pieces, vline, xOfValue, type CodeAxis } from './results';
import { font, type ChartTheme } from './theme';
import { idealCounts } from '../adc/density';
import { placeText } from './adcWords';

export { idealCounts } from '../adc/density';

export type AdcChartKind = 'hist' | 'trans';

/** The numbers a chart draws, indexed by code − codeMin. */
export interface AdcChartData {
  m: number;
  codeMin: number;
  /** Histogram only: counts and the ideal count per code (NaN where the input gives none). */
  counts: Float64Array | null;
  ideal: Float64Array | null;
  /** The chosen line's DNL per code, INL per transition, and their bars (k·u or u). */
  dnl: Float64Array;
  dnlBar: Float64Array;
  inl: Float64Array;
  inlBar: Float64Array;
  /** Missing codes (codes, not indices). */
  missing: readonly number[];
  /** K23: the typed limits (adcLimits.ts), drawn ± on the DNL and INL; absent without one. */
  limits?: AdcLimitLines | null;
}

/** The chart data of a result on `line` with bars `k`·u (k = 1 for u). */
export function adcChartData(r: AdcResult, line: 'terminal' | 'best-fit', k: number, limits?: Limits, inputUnit = 'V'): AdcChartData {
  const lim = adcLimitLines(r, line, limits, inputUnit);
  const tr = r.transitions;
  const l = line === 'best-fit' ? tr.bestFit : tr.terminal;
  const scale = (u: Float64Array) => Float64Array.from(u, (v) => v * k);
  return {
    m: tr.m,
    codeMin: tr.codeMin,
    counts: r.histogram ? r.histogram.counts : null,
    ideal: r.histogram ? idealCounts(r.histogram, tr.m) : null,
    dnl: l.dnl,
    dnlBar: scale(l.dnlU),
    inl: l.inl,
    inlBar: scale(l.inlU),
    missing: tr.missing,
    ...(lim ? { limits: lim } : {}),
  };
}

export interface AdcLayout extends CodeAxis {
  kind: AdcChartKind;
  /** The top panel (histogram, or DNL) and the INL panel below it (trans only). */
  plotY: number;
  plotH: number;
  y0: number;
  y1: number;
  lowY: number;
  lowH: number;
  l0: number;
  l1: number;
  /** V3a: codes across the plot for the bar widths (all codes, or the x domain's width when a view sets it). */
  codesShown: number;
}

const finite = Number.isFinite;

function span(values: ArrayLike<number>, bars?: ArrayLike<number>): [number, number] {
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

/** V3a: `view` sets panel `main` (hist) or `dnl` (trans, its x shared by `inl`) and `inl` (its y). */
export function adcLayout(kind: AdcChartKind, width: number, height: number, d: AdcChartData, view?: ChartView | null): AdcLayout {
  const plotX = 58;
  const plotY = 14;
  const plotW = Math.max(10, width - plotX - 12);
  const full = Math.max(20, height - plotY - 36);
  const L: AdcLayout = { kind, plotX, plotW, x0: d.codeMin - 0.75, x1: d.codeMin + d.m - 0.25, plotY, plotH: full, y0: 0, y1: 1, lowY: 0, lowH: 0, l0: -1, l1: 1, codesShown: d.m };
  if (kind === 'hist') {
    const [, a] = span(d.counts ?? []);
    const [, b] = span(d.ideal ?? []);
    L.y1 = Math.max(a, b, 1) * 1.08;
  } else {
    L.plotH = Math.max(10, Math.round((full - 12) / 2));
    L.lowY = plotY + L.plotH + 12;
    L.lowH = Math.max(10, full - L.plotH - 12);
    const [a, b] = span(d.dnl, d.dnlBar);
    // Room over the DNL's upper limit for the panel's corner words ("end-point line", the missing codes).
    const limit = d.limits?.dnl?.max ?? 0;
    const bottom = Math.min(a, 0, -0.5, -limit);
    [L.y0, L.y1] = padded(bottom, Math.max(b, 0, 0.5, limit && limit + 0.18 * (limit - bottom)), 0.02);
    const [c, e] = span(d.inl, d.inlBar);
    [L.l0, L.l1] = padded(Math.min(c, 0, -0.5, -(d.limits?.inl?.max ?? 0)), Math.max(e, 0, 0.5, d.limits?.inl?.max ?? 0), 0.02);
  }
  const top = kind === 'hist' ? 'main' : 'dnl';
  const vx = viewDomain(view, top, 'x');
  if (vx) {
    [L.x0, L.x1] = vx;
    L.codesShown = vx[1] - vx[0];
  }
  const vy = viewDomain(view, top, 'y');
  if (vy) [L.y0, L.y1] = vy;
  const vl = kind === 'trans' ? viewDomain(view, 'inl', 'y') : null;
  if (vl) [L.l0, L.l1] = vl;
  return L;
}

/** V3a: the panels of an ADC layout (`main`; or `dnl` over `inl`, which shares its x). */
export function adcPanels(L: AdcLayout): ChartPanel[] {
  if (L.kind === 'hist') return [linearPanel('main', L.plotX, L.plotY, L.plotW, L.plotH, L.x0, L.x1, L.y0, L.y1)];
  return [linearPanel('dnl', L.plotX, L.plotY, L.plotW, L.plotH, L.x0, L.x1, L.y0, L.y1), linearPanel('inl', L.plotX, L.lowY, L.plotW, L.lowH, L.x0, L.x1, L.l0, L.l1, { xFrom: 'dnl' })];
}

/** The code nearest to `px` (null outside the codes). */
export function adcCodeAt(L: AdcLayout, d: AdcChartData, px: number): number | null {
  const v = L.x0 + ((px - L.plotX) / L.plotW) * (L.x1 - L.x0);
  const k = Math.round(v - d.codeMin);
  return k >= 0 && k < d.m ? d.codeMin + k : null;
}

export interface AdcWords {
  code: string;
  count: string;
  ideal: string;
  dnl: string;
  inl: string;
  missing: string;
  line: string;
  /** K23: a limit per code range or a curve in words ("DNL limit per code range (LSB)"); one number names itself. */
  dnlLimit?: string;
  inlLimit?: string;
}

/** K23: the trace of a limit and its legend name: `limDnl` "DNL ±0.5 LSB", `limInl`. */
export const LIMIT_TRACE = { dnl: 'limDnl', inl: 'limInl' } as const;
export const adcLimitName = (k: 'dnl' | 'inl', l: AdcLimitLine, w: AdcWords): string => (l.value !== null ? `${w[k]} ±${+l.value.toPrecision(4)} LSB` : (k === 'dnl' ? w.dnlLimit : w.inlLimit) ?? `${w[k]} ±`);

export interface AdcChartInput extends FrameInput {
  width: number;
  height: number;
  kind: AdcChartKind;
  data: AdcChartData;
  theme: ChartTheme;
  colour: string;
  words: AdcWords;
  /** The picked and hovered code. */
  pick: number | null;
  hover: number | null;
}

export interface AdcChart extends FrameOutput {
  list: DisplayList;
  layout: AdcLayout;
  /** Bars (codes or pixel columns) drawn, missing codes marked, points of the ideal density, INL points. */
  bars: number;
  missing: number;
  ideal: number;
  inlPoints: number;
}

/** The indices of the codes in the x domain, one either side (all of them with the default domain). */
function codesIn(L: AdcLayout, d: AdcChartData): [number, number] {
  return [Math.max(0, Math.floor(L.x0 - d.codeMin) - 1), Math.min(d.m - 1, Math.ceil(L.x1 - d.codeMin) + 1)];
}

/** Bars from y = 0 (or the column's min) to each value: one rectangle per code, or one min–max column per pixel. */
function barPath(d: AdcChartData, values: ArrayLike<number>, X: (c: number) => number, Y: (v: number) => number, L: AdcLayout, fromZero: boolean): { xy: Float64Array; starts: number[]; n: number } {
  const xy: number[] = [];
  const starts: number[] = [];
  const perCode = L.plotW / Math.max(1, L.codesShown);
  const [k0, k1] = codesIn(L, d);
  const rect = (x0: number, x1: number, ya: number, yb: number) => {
    starts.push(xy.length / 2);
    xy.push(x0, ya, x1, ya, x1, yb, x0, yb);
  };
  if (perCode >= 1.5) {
    const half = Math.max(0.5, Math.min(0.4 * perCode, 14));
    for (let k = k0; k <= k1; k++) {
      const v = values[k];
      if (!finite(v) || v === 0) continue;
      const x = X(d.codeMin + k);
      rect(x - half, x + half, Y(0), Y(v));
    }
    return { xy: Float64Array.from(xy), starts, n: starts.length };
  }
  // Fewer pixels than codes: one column per pixel from its smallest to its largest value (and 0 for bars from zero).
  let col = -1;
  let lo = Infinity;
  let hi = -Infinity;
  const flush = () => {
    if (col >= 0 && lo <= hi) rect(col, col + 1, Y(fromZero ? Math.min(lo, 0) : lo), Y(fromZero ? Math.max(hi, 0) : hi));
  };
  for (let k = k0; k <= k1; k++) {
    const v = values[k];
    if (!finite(v)) continue;
    const c = Math.floor(X(d.codeMin + k));
    if (c !== col) {
      flush();
      col = c;
      lo = Infinity;
      hi = -Infinity;
    }
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  flush();
  return { xy: Float64Array.from(xy), starts, n: starts.length };
}

export function adcList(input: AdcChartInput, L: AdcLayout = adcLayout(input.kind, input.width, input.height, input.data, input.view)): AdcChart {
  const { data: d, theme: th, colour: c, words: w } = input;
  const T = new TraceSink(input.style, input.names);
  if (d.missing.length) T.add('missing', w.missing, 'guide', th.excluded, L.kind === 'hist' ? 'main' : 'dnl');
  const items: DisplayItem[] = [{ k: 'rect', x: 0, y: 0, w: input.width, h: input.height, fill: th.bg }];
  const X = (code: number) => xOfValue(L, code);
  const Y = (v: number) => L.plotY + L.plotH - ((v - L.y0) / (L.y1 - L.y0)) * L.plotH;
  const LY = (v: number) => L.lowY + L.lowH - ((v - L.l0) / (L.l1 - L.l0)) * L.lowH;
  const cw = Math.max(1, L.plotW / Math.max(1, L.codesShown));
  let bars = 0;
  let ideal = 0;
  let inlPoints = 0;
  let texts: PlacedText[] | undefined;
  // Missing codes: a shaded column over each panel and a triangle at the panel's foot.
  const markMissing = (out: DisplayItem[], top: number, h: number) => {
    const tri: number[] = [];
    for (const code of d.missing) {
      const x = X(code);
      T.put(out, 'missing', { k: 'rect', x: x - cw / 2, y: top, w: cw, h, fill: th.excluded, alpha: 0.16 });
      tri.push(x, top + h - 5);
    }
    if (tri.length) T.put(out, 'missing', { k: 'markers', shape: 'triangle', xy: Float64Array.from(tri), size: 5, color: th.excluded });
  };
  const pickHover = (out: DisplayItem[], top: number, h: number) => {
    if (input.pick !== null) vline(out, Math.round(X(input.pick)) + 0.5, top, h, th.accent, 1.5);
    if (input.hover !== null) vline(out, Math.round(X(input.hover)) + 0.5, top, h, th.ink2, 1, [2, 2]);
  };

  if (L.kind === 'hist') {
    T.add('counts', w.count, 'bars', c, 'main');
    T.add('ideal', w.ideal, 'line', th.ink, 'main');
    axes(items, th, L, L.y0, L.y1, L.plotY, L.plotH, w.count, w.code, false, true);
    const inner: DisplayItem[] = [];
    markMissing(inner, L.plotY, L.plotH);
    const b = barPath(d, d.counts ?? [], X, Y, L, true);
    bars = b.n;
    if (b.n) T.put(inner, 'counts', { k: 'path', xy: b.xy, starts: b.starts, fill: c, alpha: 0.75 });
    if (d.ideal) {
      const codes = Float64Array.from({ length: d.m }, (_, k) => d.codeMin + k);
      const p = pieces(codes, d.ideal, null, X, Y);
      ideal = p.xy.length / 2;
      if (ideal >= 2) T.put(inner, 'ideal', { k: 'path', xy: p.xy, starts: p.starts, stroke: { color: th.ink, width: 1.5, dash: [6, 3] } });
    }
    pickHover(inner, L.plotY, L.plotH);
    items.push({ k: 'clip', x: L.plotX, y: L.plotY, w: L.plotW, h: L.plotH, items: inner });
    if (input.ownLegend !== false) T.put(items, 'ideal', textItem(`╌ ${w.ideal}`, L.plotX + L.plotW - 6, L.plotY + 4, font(th.sans, 10.5, '600'), th.ink2, 'right', 'top', { maxWidth: L.plotW / 2 }));
  } else {
    T.add('dnl', w.dnl, 'bars', c, 'dnl');
    T.add('bars', `${w.dnl} ±`, 'guide', th.ink, 'dnl');
    T.add('inl', w.inl, 'line', c, 'inl');
    T.add('band', `${w.inl} ±`, 'band', c, 'inl');
    for (const k of ['dnl', 'inl'] as const) if (d.limits?.[k]) T.add(LIMIT_TRACE[k], adcLimitName(k, d.limits[k]!, w), 'guide', th.excluded, k);
    const limit = (out: DisplayItem[], k: 'dnl' | 'inl', y: (v: number) => number, lo: number, hi: number) => {
      const l = d.limits?.[k];
      if (!l) return;
      if (l.value !== null) for (const v of [l.value, -l.value]) if (v > lo && v < hi) T.put(out, LIMIT_TRACE[k], hlineItem(L, y(v), th.excluded, 1.5, LIMIT_DASH));
      if (!l.path) return;
      const xy: number[] = [];
      const starts: number[] = [];
      for (const sg of [1, -1]) {
        l.path.x.forEach((x, i) => {
          if (i === 0 || l.path!.breaks.includes(i)) starts.push(xy.length / 2);
          xy.push(X(x), y(sg * l.path!.y[i]));
        });
      }
      T.put(out, LIMIT_TRACE[k], { k: 'path', xy: Float64Array.from(xy), starts, stroke: { color: th.excluded, width: 1.5, dash: LIMIT_DASH } });
    };
    axes(items, th, L, L.y0, L.y1, L.plotY, L.plotH, `${w.dnl} (LSB)`, null, false, true);
    axes(items, th, L, L.l0, L.l1, L.lowY, L.lowH, `${w.inl} (LSB)`, w.code, false, true);
    const top: DisplayItem[] = [];
    markMissing(top, L.plotY, L.plotH);
    hline(top, L, Y(0), th.axis, 1.5);
    const b = barPath(d, d.dnl, X, Y, L, true);
    bars = b.n;
    if (b.n) T.put(top, 'dnl', { k: 'path', xy: b.xy, starts: b.starts, fill: c, alpha: 0.85 });
    if (cw >= 3) {
      const err: number[] = [];
      const cap = Math.min(4, cw * 0.3);
      const [k0, k1] = codesIn(L, d);
      for (let k = k0; k <= k1; k++) {
        const v = d.dnl[k];
        const e = d.dnlBar[k];
        if (!finite(v) || !finite(e) || e <= 0) continue;
        const x = X(d.codeMin + k);
        err.push(x, Y(v - e), x, Y(v + e), x - cap, Y(v - e), x + cap, Y(v - e), x - cap, Y(v + e), x + cap, Y(v + e));
      }
      if (err.length) T.put(top, 'bars', { k: 'path', xy: Float64Array.from(err), segments: true, stroke: { color: th.ink, width: 1 } });
    }
    limit(top, 'dnl', Y, L.y0, L.y1);
    // K28 (BL720): the line's name where nothing is drawn (the pick and hover lines come and go: not counted).
    const line = textItem(w.line, 0, 0, font(th.sans, 10.5, '600'), th.ink2, 'right', 'top', { maxWidth: L.plotW / 2 });
    texts = [placeText(line, Math.min(L.plotW / 2, w.line.length * 10.5 * 0.62), { x: L.plotX, y: L.plotY, w: L.plotW, h: L.plotH }, top, d.missing.length > 0 && input.ownLegend !== false)];
    pickHover(top, L.plotY, L.plotH);
    items.push({ k: 'clip', x: L.plotX, y: L.plotY, w: L.plotW, h: L.plotH, items: top });
    const low: DisplayItem[] = [];
    markMissing(low, L.lowY, L.lowH);
    // INL per transition k sits between codes k − 1 and k: x = code − 0.5.
    const xs = Float64Array.from({ length: d.m }, (_, k) => d.codeMin + k - 0.5);
    const up = pieces(xs, Float64Array.from(d.inl, (v, k) => v + (finite(d.inlBar[k]) ? d.inlBar[k] : 0)), null, X, LY);
    const dn = pieces(xs, Float64Array.from(d.inl, (v, k) => v - (finite(d.inlBar[k]) ? d.inlBar[k] : 0)), null, X, LY);
    const n = up.xy.length / 2;
    for (let q = 0; q < up.starts.length && up.starts.length === dn.starts.length; q++) {
      const a = up.starts[q];
      const e = q + 1 < up.starts.length ? up.starts[q + 1] : n;
      const poly: number[] = [];
      for (let i = a; i < e; i++) poly.push(up.xy[2 * i], up.xy[2 * i + 1]);
      for (let i = e - 1; i >= a; i--) poly.push(dn.xy[2 * i], dn.xy[2 * i + 1]);
      if (poly.length >= 4) T.put(low, 'band', { k: 'path', xy: Float64Array.from(poly), close: true, fill: c, alpha: 0.18 });
    }
    hline(low, L, LY(0), th.axis, 1.5);
    const p = pieces(xs, d.inl, null, X, LY);
    inlPoints = p.xy.length / 2;
    if (inlPoints >= 2) T.put(low, 'inl', { k: 'path', xy: p.xy, starts: p.starts, stroke: { color: c, width: 1.5 } });
    if (inlPoints && inlPoints <= 300) T.put(low, 'inl', { k: 'markers', shape: 'circle', xy: p.xy, size: 2.5, color: c });
    limit(low, 'inl', LY, L.l0, L.l1);
    pickHover(low, L.lowY, L.lowH);
    items.push({ k: 'clip', x: L.plotX, y: L.lowY, w: L.plotW, h: L.lowH, items: low });
    items.push(texts[0].item);
  }
  if (d.missing.length && input.ownLegend !== false) T.put(items, 'missing', textItem(`▲ ${w.missing}`, L.plotX + 6, L.plotY + 4, font(th.sans, 10.5, '600'), th.excluded, 'left', 'top', { maxWidth: L.plotW / 2 }));
  return { list: { width: input.width, height: input.height, items }, layout: L, bars, missing: d.missing.length, ideal, inlPoints, traces: T.done(), panels: adcPanels(L), ...(texts ? { texts } : {}) };
}
