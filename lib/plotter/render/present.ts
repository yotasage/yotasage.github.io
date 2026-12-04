/**
 * Presenting a frame drawn for one view while the view has moved on (P3b1, for P3c): during a pan or zoom gesture
 * the page draws the last frame from the worker moved and scaled so that every data point lands where the new view
 * puts it, until the worker's next frame arrives. Inside a subplot both axes map data linearly (or linearly in
 * log10 on log axes) to pixels, so the move is an affine map per axis: `p_new = s · p_old + t`.
 */

export interface AxisView {
  min: number;
  max: number;
  log: boolean;
}

export interface PixelRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** `p_new = sx · p_old + tx` in X, `p_new = sy · p_old + ty` in Y (CSS pixels of the plot). */
export interface MovedFrame {
  sx: number;
  sy: number;
  tx: number;
  ty: number;
}

/** The axis value in the space where it maps linearly to pixels; NaN when it cannot (log of ≤ 0). */
function lin(v: number, log: boolean): number {
  return log ? (v > 0 ? Math.log10(v) : NaN) : v;
}

/** Scale and shift along one axis; `invert` for Y (larger values higher up). */
function axisMove(start: number, size: number, from: AxisView, to: AxisView, invert: boolean): [number, number] | null {
  if (from.log !== to.log) return null;
  const a0 = lin(from.min, from.log);
  const b0 = lin(from.max, from.log);
  const a1 = lin(to.min, to.log);
  const b1 = lin(to.max, to.log);
  const s0 = b0 - a0;
  const s1 = b1 - a1;
  if (!(Number.isFinite(s0) && Number.isFinite(s1) && Number.isFinite(a0) && Number.isFinite(a1)) || s0 <= 0 || s1 <= 0) {
    return null;
  }
  const s = s0 / s1;
  // Forward: p = start + u · size (X) or start + size − u · size (Y), with u = (v − a) / span.
  const t = invert ? (start + size) * (1 - s) + ((a1 - a0) / s1) * size : start * (1 - s) + ((a0 - a1) / s1) * size;
  return [s, t];
}

/**
 * The affine move of a frame drawn with the axes `fromX`/`fromY` so that it shows `toX`/`toY` inside `rect`; with no
 * Y views, Y stays as it was. `null` when the views cannot be mapped (a zero or non-finite span, a log axis with a
 * bound ≤ 0, or a change between linear and log): the presenter then waits for the next frame.
 */
export function movedFrameTransform(
  rect: PixelRect,
  fromX: AxisView,
  toX: AxisView,
  fromY?: AxisView | null,
  toY?: AxisView | null
): MovedFrame | null {
  const mx = axisMove(rect.x, rect.width, fromX, toX, false);
  if (!mx) return null;
  let my: [number, number] = [1, 0];
  if (fromY && toY) {
    const m = axisMove(rect.y, rect.height, fromY, toY, true);
    if (!m) return null;
    my = m;
  }
  return { sx: mx[0], tx: mx[1], sy: my[0], ty: my[1] };
}
