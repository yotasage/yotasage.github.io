/**
 * K22 (BL406): an ADC chart's view as a range of codes: which codes a view shows, and the view that shows codes a to b
 * with the value axes fitted to them (the transition levels chart has its DNL and INL apart). The view is an ordinary one
 * of the chart (lib/inl/plot/view.ts), so Fit, Back and Forward, the session and the exports treat it as any zoom.
 */
import { DEFAULT_VIEW, type ChartView } from '../plot/frame';
import { adcLayout, type AdcChartData, type AdcChartKind } from './adc';

/** The first and last code whose middle the view shows, or null when it shows none. */
export function codesOfView(kind: AdcChartKind, d: AdcChartData, view: ChartView | null | undefined): [number, number] | null {
  const L = adcLayout(kind, 600, 400, d, view);
  const lo = Math.min(L.x0, L.x1);
  const hi = Math.max(L.x0, L.x1);
  const a = Math.max(d.codeMin, Math.ceil(lo));
  const b = Math.min(d.codeMin + d.m - 1, Math.floor(hi));
  return a <= b ? [a, b] : null;
}

/** Whether a to b can be shown: whole codes of the ADC, a below b. */
export const goodRange = (d: AdcChartData, a: number, b: number): boolean => Number.isInteger(a) && Number.isInteger(b) && a >= d.codeMin && b <= d.codeMin + d.m - 1 && a < b;

/** The view of codes a to b (checked by `goodRange`); every code: the fitted view. */
export function rangeView(kind: AdcChartKind, d: AdcChartData, a: number, b: number): ChartView {
  const i = a - d.codeMin;
  const j = b - d.codeMin + 1;
  if (i <= 0 && j >= d.m) return DEFAULT_VIEW;
  const cut = (v: Float64Array) => v.subarray(i, j);
  const L = adcLayout(kind, 600, 400, {
    ...d, m: j - i, codeMin: a, counts: d.counts ? cut(d.counts) : null, ideal: d.ideal ? cut(d.ideal) : null, dnl: cut(d.dnl), dnlBar: cut(d.dnlBar), inl: cut(d.inl), inlBar: cut(d.inlBar),
  });
  const top = { x: [L.x0, L.x1] as [number, number], y: [L.y0, L.y1] as [number, number] };
  return { panels: kind === 'hist' ? { main: top } : { dnl: top, inl: { y: [L.l0, L.l1] } } };
}
