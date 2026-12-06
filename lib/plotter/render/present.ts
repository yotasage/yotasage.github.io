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

/** The view limits a frame was asked for, as the plot host keeps them (`FigureView`'s shape). */
export interface ViewLimits {
  xLim: [number, number] | null;
  yLeftLim: [number, number] | null;
  yRightLim: [number, number] | null;
  subplotYLimits?: Record<number, [number, number]> | null;
  subplotYRightLimits?: Record<number, [number, number]> | null;
}

/** What `movedFrames` needs of a frame's layout (a `PlotLayout` or its snapshot). */
export interface FrameAxes {
  xDomain: AxisView;
  subplots: ReadonlyArray<PixelRect & { index: number; kind: string; yLeft: AxisView; yRight: AxisView | null }>;
}

type Lim = [number, number] | null | undefined;

const sameLim = (a: Lim, b: Lim) => (!a && !b) || (!!a && !!b && a[0] === b[0] && a[1] === b[1]);

/** The view's limit of a subplot's Y axis as the layout reads it (subplot limits with several lanes, left and right since O1a, then the figure's on lane 0). */
function yLimOf(v: ViewLimits, index: number, lanes: number, right: boolean): Lim {
  const sub = lanes > 1 ? (right ? v.subplotYRightLimits : v.subplotYLimits)?.[index] : null;
  if (right) return sub ?? (index === 0 ? v.yRightLim : null);
  return sub ?? (index === 0 ? v.yLeftLim : null);
}

/** The domain `d` moved to `to` when the view's limit changed from `from` (else `d` as it is). */
function target(d: AxisView, from: Lim, to: Lim): AxisView {
  return to && !sameLim(from, to) ? { min: Math.min(to[0], to[1]), max: Math.max(to[0], to[1]), log: d.log } : d;
}

/** True when the two views have the same limits on every axis. */
export function sameViewLimits(a: ViewLimits, b: ViewLimits): boolean {
  if (!sameLim(a.xLim, b.xLim) || !sameLim(a.yLeftLim, b.yLeftLim) || !sameLim(a.yRightLim, b.yRightLim)) return false;
  for (const key of ['subplotYLimits', 'subplotYRightLimits'] as const) {
    const x = a[key] ?? {};
    const y = b[key] ?? {};
    const keys = new Set([...Object.keys(x), ...Object.keys(y)]);
    for (const k of keys) if (!sameLim(x[Number(k)], y[Number(k)])) return false;
  }
  return true;
}

/**
 * Per subplot, the move of a frame drawn for the view `from` (its layout `frame`) that shows the view `to` (U4a): X
 * and both Y axes, linear or log, each axis moving only when its limit changed between the two views (so an axis
 * the layout set by itself, such as an automatic Y, stays as drawn). A subplot is `null` when it stays as drawn:
 * nothing moved, the mini-FFT lane (its X is frequency), a move `movedFrameTransform` refuses, or left and right Y
 * axes that would need different moves. `moved` is true when any subplot moves. The targets are returned so the
 * overlay can be drawn on the same axes.
 */
export function movedFrames(
  frame: FrameAxes,
  from: ViewLimits,
  to: ViewLimits
): { moves: (MovedFrame | null)[]; moved: boolean; x: AxisView; y: Array<{ left: AxisView; right: AxisView | null } | null> } {
  const toX = target(frame.xDomain, from.xLim, to.xLim);
  const lanes = frame.subplots.filter((s) => s.kind !== 'fft').length;
  const moves: (MovedFrame | null)[] = [];
  const y: Array<{ left: AxisView; right: AxisView | null } | null> = [];
  let moved = false;
  for (const sub of frame.subplots) {
    if (sub.kind === 'fft') {
      moves.push(null);
      y.push(null);
      continue;
    }
    const analog = sub.kind === 'analog';
    const left = analog ? target(sub.yLeft, yLimOf(from, sub.index, lanes, false), yLimOf(to, sub.index, lanes, false)) : sub.yLeft;
    const right = analog && sub.yRight ? target(sub.yRight, yLimOf(from, sub.index, lanes, true), yLimOf(to, sub.index, lanes, true)) : sub.yRight;
    let m = movedFrameTransform(sub, frame.xDomain, toX, sub.yLeft, left);
    if (m && sub.yRight && right) {
      const r = movedFrameTransform(sub, frame.xDomain, toX, sub.yRight, right);
      if (!r || Math.abs(r.sy - m.sy) > 1e-9 * Math.max(1, Math.abs(m.sy)) || Math.abs(r.ty - m.ty) > 1e-6) m = null;
    }
    const still = !m || (m.sx === 1 && m.tx === 0 && m.sy === 1 && m.ty === 0);
    moves.push(still ? null : m);
    y.push(still ? null : { left, right });
    if (!still) moved = true;
  }
  return { moves, moved, x: toX, y };
}
