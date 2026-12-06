// Touch gestures on the plot (U5b, ux.md §10, D30): the numbers and the pure parts of the two-finger pan and pinch.
// The page's side is components/Plotter/useCanvasTouch.ts.

/** A press held this long without moving places a vertical cursor. */
export const LONG_PRESS_MS = 500;
/** A finger that moves less than this (CSS px) since it went down is still a press or a tap. */
export const TOUCH_SLOP_PX = 10;
/** A tap is shorter than this; a second tap starting within it of the first one's end is a double tap. */
export const TAP_MS = 300;
/** How far apart (CSS px) the two taps of a double tap may be. */
export const DOUBLE_TAP_PX = 30;
/** Fingers whose line is within this angle of an axis zoom that axis only. */
export const AXIS_LOCK_DEG = 20;
/** A finger hits a cursor line within this distance (CSS px); a mouse within 9. */
export const TOUCH_HIT_PX = 20;
/** Fingers closer than this at the start are too close to measure a pinch: the gesture only pans. */
const MIN_PINCH_PX = 24;

export type PinchLock = 'x' | 'y' | null;

/** The axis a pinch zooms alone: 'x' when the fingers' line is within `deg` of horizontal, 'y' of vertical, else null. */
export function pinchLock(dx: number, dy: number, deg = AXIS_LOCK_DEG): PinchLock {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax === 0 && ay === 0) return null;
  const angle = (Math.atan2(ay, ax) * 180) / Math.PI; // 0 = horizontal, 90 = vertical
  if (angle <= deg) return 'x';
  if (angle >= 90 - deg) return 'y';
  return null;
}

/** The zoom factor of a pinch (current finger distance over the first; 1 when the fingers started too close). */
export function pinchScale(d0: number, d1: number): number {
  if (!(d0 >= MIN_PINCH_PX) || !(d1 > 0)) return 1;
  return Math.min(1000, Math.max(0.001, d1 / d0));
}

export interface PinchDomain {
  min: number;
  max: number;
  log?: boolean;
}

/**
 * The limits of one axis after a two-finger gesture: the value under the fingers' first centre `c0` stays under their
 * centre now `c1`, and the span is divided by `scale` (1: a pan). `start` and `span` are the plot area along the axis
 * in CSS px; `invert` for Y (values grow upwards). A log axis pans and zooms in decades.
 */
export function pinchDomain(dom: PinchDomain, c0: number, c1: number, scale: number, start: number, span: number, invert = false): [number, number] {
  if (!(span > 1) || !(scale > 0)) return [dom.min, dom.max];
  const log = !!dom.log && dom.min > 0 && dom.max > 0;
  const lo = log ? Math.log10(dom.min) : dom.min;
  const hi = log ? Math.log10(dom.max) : dom.max;
  const frac = (c: number) => (invert ? 1 - (c - start) / span : (c - start) / span);
  const v = lo + frac(c0) * (hi - lo);
  const width = (hi - lo) / scale;
  const nextLo = v - frac(c1) * width;
  const nextHi = nextLo + width;
  return log ? [Math.pow(10, nextLo), Math.pow(10, nextHi)] : [nextLo, nextHi];
}
