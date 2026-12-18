/**
 * K13a (BL499): view operations of view.ts that the page does not use (kept, with view.test.ts's checks of them, for
 * the charts that will), out of view.ts so the page's first load does not carry them.
 */
import { DEFAULT_VIEW, type ChartPanel, type ChartView } from './frame';
import { setDomain, type Axis } from './view';

/** The chart kind of a chart key (before the first `:`). */
export const kindOfKey = (key: string): string => {
  const i = key.indexOf(':');
  return i < 0 ? key : key.slice(0, i);
};

/** Fit one panel's axes (x through its owner) back to the data. */
export function fitPanel(view: ChartView | null | undefined, panels: readonly ChartPanel[], panel: string, axes: readonly Axis[] = ['x', 'y']): ChartView {
  let v = view ?? DEFAULT_VIEW;
  for (const axis of axes) v = setDomain(v, panels, panel, axis, null);
  return v;
}

/** The y extent of data points (`xs[i]`, `ys[i]`) with x in [x0, x1], NaN skipped (positive only for a log axis). */
export function pointsYExtent(xs: ArrayLike<number>, ys: ArrayLike<number>, x0: number, x1: number, log = false): [number, number] | null {
  let lo = Infinity;
  let hi = -Infinity;
  const n = Math.min(xs.length, ys.length);
  for (let i = 0; i < n; i++) {
    const x = xs[i];
    const y = ys[i];
    if (!(x >= x0 && x <= x1) || !Number.isFinite(y) || (log && y <= 0)) continue;
    if (y < lo) lo = y;
    if (y > hi) hi = y;
  }
  return hi >= lo ? [lo, hi] : null;
}
