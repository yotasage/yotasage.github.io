/**
 * The plot's wheel rules (X3a, D38, ux.md §2): every wheel action needs a modifier, so nothing pans or zooms by
 * accident. A plain wheel only shows the hint; Ctrl+wheel (also a touchpad pinch, which browsers send as Ctrl+wheel)
 * zooms X over the plot and that axis over an axis; Ctrl+Shift+wheel zooms Y; Shift+wheel pans X (over a Y axis,
 * that axis); Alt+wheel pans Y. Framework-free: usePlotWheel.ts applies the result to the view.
 */

/** What the pointer is over: the plot area, or one of the axis strips. */
export type WheelOver = 'plot' | 'x' | 'yLeft' | 'yRight';

export type WheelAction =
  | { kind: 'hint' }
  | { kind: 'zoom' | 'pan'; axis: 'x' | 'yLeft' | 'yRight' };

export interface WheelMods {
  ctrlKey: boolean;
  metaKey?: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

/** The action of one wheel event over `over`. */
export function wheelRule(m: WheelMods, over: WheelOver): WheelAction {
  const ctrl = m.ctrlKey || !!m.metaKey;
  const yOf = over === 'yRight' ? 'yRight' : 'yLeft';
  if (ctrl) {
    if (over !== 'plot') return { kind: 'zoom', axis: over };
    return { kind: 'zoom', axis: m.shiftKey ? 'yLeft' : 'x' };
  }
  if (m.shiftKey) return { kind: 'pan', axis: over === 'yLeft' || over === 'yRight' ? over : 'x' };
  if (m.altKey) return { kind: 'pan', axis: yOf };
  return { kind: 'hint' };
}

/** The wheel's distance in pixels (line and page modes scaled), the larger of the two directions. */
export function wheelDelta(e: { deltaX: number; deltaY: number; deltaMode?: number }): number {
  const d = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
  return d * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 600 : 1);
}

/** The span factor of a zoom by `delta` pixels: 100 px (one mouse notch) is about 1.17; a pinch's small steps are smooth. */
export function zoomFactor(delta: number): number {
  return Math.exp(Math.max(-300, Math.min(300, delta)) * 0.0016);
}

const lg = (v: number) => Math.log10(Math.max(1e-300, v));

/** [min, max] scaled by `factor` around `anchor` (in decades on a log axis); null when the result is not a range. */
export function zoomAround(min: number, max: number, anchor: number, factor: number, log = false): [number, number] | null {
  let lo: number;
  let hi: number;
  if (log) {
    const a = lg(anchor);
    lo = 10 ** (a - (a - lg(min)) * factor);
    hi = 10 ** (a + (lg(max) - a) * factor);
  } else {
    lo = anchor - (anchor - min) * factor;
    hi = anchor + (max - anchor) * factor;
  }
  return Number.isFinite(lo) && Number.isFinite(hi) && hi > lo ? [lo, hi] : null;
}

/** [min, max] moved by `frac` of its span (in decades on a log axis). */
export function panBy(min: number, max: number, frac: number, log = false): [number, number] | null {
  let lo: number;
  let hi: number;
  if (log) {
    const s = frac * (lg(max) - lg(min));
    lo = 10 ** (lg(min) + s);
    hi = 10 ** (lg(max) + s);
  } else {
    const s = frac * (max - min);
    lo = min + s;
    hi = max + s;
  }
  return Number.isFinite(lo) && Number.isFinite(hi) && hi > lo ? [lo, hi] : null;
}

/** A pan's fraction of the span for `delta` pixels of wheel: 100 px moves 12 %. */
export const panFraction = (delta: number): number => delta * 0.0012;
