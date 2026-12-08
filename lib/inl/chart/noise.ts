/**
 * L8c (F20): the Noise chart of the comparison tabs, a display list like compare.ts: every visit's σ against its level
 * (small, faded; a visit far above the rest pinned to the top as a triangle), the per-code σ (larger), the fitted
 * σ = a + b·|V| per log, the pick and the hover as vertical lines at the code's level. σ carries its SI prefix in the
 * axis label; the level axis is plain volts.
 */
import { textItem, type DisplayItem } from '../../plotter/scene/list';
import type { NoiseFit, NoisePoints } from '../noise';
import type { CompareInput, ComparePanel } from './compare';
import { axes, padded, vline, xOfValue } from './results';
import { font } from './theme';

export interface NoiseSeries {
  name: string;
  colour: string;
  pts: NoisePoints;
  fit: NoiseFit | null;
}

export interface NoiseData {
  series: NoiseSeries[];
}

const PLOT_X = 58;
const RIGHT = 12;
const TOP = 14;
const X_AXIS = 34;

export function noiseLayout(d: NoiseData | null, width: number, height: number): ComparePanel {
  let x0 = Infinity;
  let x1 = -Infinity;
  let hi = 0;
  for (const s of d?.series ?? []) {
    for (const arr of [s.pts.x, s.pts.codeX]) for (const v of arr) if (Number.isFinite(v)) (x0 = Math.min(x0, v)), (x1 = Math.max(x1, v));
    for (const v of s.pts.codeSigma) if (Number.isFinite(v)) hi = Math.max(hi, v);
  }
  // Visits up to 3× the largest per-code σ set the range; a visit caught in the settling (σ far above) is pinned to
  // the top as a triangle rather than flattening the rest.
  const cap = hi > 0 ? hi * 3 : Infinity;
  for (const s of d?.series ?? []) for (const v of s.pts.sigma) if (Number.isFinite(v) && v <= cap) hi = Math.max(hi, v);
  if (!(x1 >= x0)) [x0, x1] = [0, 1];
  const [a, b] = padded(x0, x1, Math.max(Math.abs(x0), Math.abs(x1), 1e-3) * 0.01);
  return { plotX: PLOT_X, plotW: Math.max(10, width - PLOT_X - RIGHT), x0: a, x1: b, plotY: TOP, plotH: Math.max(10, height - TOP - X_AXIS), y0: 0, y1: hi > 0 ? hi * 1.12 : 1e-6 };
}

/** The level (V) of `code` in the first series that holds it, or NaN. */
export function noiseCodeX(d: NoiseData, code: number | null): number {
  if (code === null) return NaN;
  for (const s of d.series) {
    const i = s.pts.codes.indexOf(code);
    if (i >= 0) return s.pts.codeX[i];
  }
  return NaN;
}

/** The code whose level is nearest to `px` (null when none). */
export function noiseCodeAt(P: ComparePanel, d: NoiseData, px: number): number | null {
  let best: number | null = null;
  let bestD = Infinity;
  for (const s of d.series) {
    for (let i = 0; i < s.pts.codes.length; i++) {
      const dd = Math.abs(xOfValue(P, s.pts.codeX[i]) - px);
      if (dd < bestD) [bestD, best] = [dd, s.pts.codes[i]];
    }
  }
  return best;
}

export function drawNoise(input: CompareInput, items: DisplayItem[], P: ComparePanel, d: NoiseData): number {
  const th = input.theme;
  const w = input.words;
  axes(items, th, P, P.y0, P.y1, P.plotY, P.plotH, w.sigma ?? 'σ (V)', w.levelV ?? 'Level (V)', true, false);
  const X = (v: number) => xOfValue(P, v);
  const Y = (v: number) => P.plotY + P.plotH - ((v - P.y0) / (P.y1 - P.y0)) * P.plotH;
  const inner: DisplayItem[] = [];
  let marks = 0;
  for (const s of d.series) {
    const vis: number[] = [];
    const above: number[] = [];
    for (let i = 0; i < s.pts.x.length; i++) {
      if (s.pts.sigma[i] > P.y1) above.push(X(s.pts.x[i]), P.plotY + 5);
      else vis.push(X(s.pts.x[i]), Y(s.pts.sigma[i]));
    }
    if (vis.length) inner.push({ k: 'markers', shape: 'circle', xy: Float64Array.from(vis), size: 1.75, color: s.colour, alpha: 0.35 });
    if (above.length) inner.push({ k: 'markers', shape: 'triangle', xy: Float64Array.from(above), size: 3, color: s.colour, alpha: 0.6 });
    const per: number[] = [];
    for (let i = 0; i < s.pts.codes.length; i++) per.push(X(s.pts.codeX[i]), Y(s.pts.codeSigma[i]));
    if (per.length) {
      inner.push({ k: 'markers', shape: 'circle', xy: Float64Array.from(per), size: 3, color: s.colour });
      marks++;
    }
    if (s.fit) {
      const f = s.fit;
      const xs = [P.x0, ...(P.x0 < 0 && P.x1 > 0 ? [0] : []), P.x1];
      const xy: number[] = [];
      for (const v of xs) xy.push(X(v), Y(f.a + f.b * Math.abs(v)));
      inner.push({ k: 'path', xy: Float64Array.from(xy), stroke: { color: s.colour, width: 2, dash: [6, 3] } });
    }
    const pick = noiseCodeX({ series: [s] }, input.pick);
    const pi = input.pick === null ? -1 : s.pts.codes.indexOf(input.pick);
    if (pi >= 0) inner.push({ k: 'markers', shape: 'circle', xy: Float64Array.of(X(pick), Y(s.pts.codeSigma[pi])), size: 5, color: th.accent });
  }
  const at = (v: number) => (Number.isFinite(v) ? Math.round(X(v)) + 0.5 : null);
  const px = at(noiseCodeX(d, input.pick));
  const hx = at(noiseCodeX(d, input.hover));
  if (px !== null) vline(inner, px, P.plotY, P.plotH, th.accent, 1.5);
  if (hx !== null) vline(inner, hx, P.plotY, P.plotH, th.ink2, 1, [2, 2]);
  items.push({ k: 'clip', x: P.plotX, y: P.plotY, w: P.plotW, h: P.plotH, items: inner });
  // Legend: each log's name, and the fitted line's.
  let x = P.plotX + 6;
  const f = font(th.sans, 10.5, '600');
  for (const s of d.series) {
    const label = s.fit && w.fit ? `${s.name} · ${w.fit}` : s.name;
    if (x > P.plotX + P.plotW - 30) break;
    items.push({ k: 'rect', x, y: P.plotY + 8, w: 10, h: 2, fill: s.colour });
    items.push(textItem(label, x + 13, P.plotY + 9, f, s.colour, 'left', 'middle'));
    x += 13 + label.length * 6.4 + 12;
  }
  return marks;
}
