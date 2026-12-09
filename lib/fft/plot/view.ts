// U2b-1: the plot's view model (ux.md §4, D17), framework-free: limits, zoom about a point (linear and log), pan, box
// to limits, two fingers (U5b-1: pinch and pan, each locked to an axis within 20°), Fit, clamping, the zoom history
// and the rule that keeps a stored view for a new analysis. The view is the shown X and Y range of a tab (the FFT
// store's `view.limits`, outside undo); null on an axis is the figure's home (Fit). The React gestures
// (components/Fft/usePlotView.ts) only call these. Kept apart so that it can move into lib/plotter/ when the INL & DNL
// analyser's same interactions are unified with these (coordinator, 2026-12-08); the only FFT type it reads is
// `ViewLimits` ({ x, y } of [min, max] or null).
import { pinchLock, pinchScale, TOUCH_SLOP_PX, type PinchLock } from '../../plotter/touch';
import { panBy, wheelDelta, zoomAround, zoomFactor } from '../../plotter/wheel';
import type { ViewLimits } from '../state/doc';

export type Lim = [number, number];

/** One axis as the page sees it: its shown range, its home (the figure's own range), log or not and its data step. */
export interface AxisFrame {
  lim: Lim;
  home: Lim;
  log: boolean;
  /** The smallest X step of the data (a bin, a sample); 0 when unknown. The view never gets narrower than two. */
  step: number;
}

/** The view's limits and the home of both axes of a shown figure (scene.ts `sceneFrame`). */
export interface ViewFrame {
  x: AxisFrame;
  y: AxisFrame;
}

/** What one wheel event does on the plot (ux.md §4, R8): every action needs a modifier. */
export type FftWheel = 'hint' | 'zoomX' | 'panX' | 'zoomY' | 'panY';

/**
 * Ctrl+wheel zooms X about the pointer (a touchpad pinch arrives as Ctrl+wheel), Shift+wheel pans X, Alt+wheel zooms
 * Y; Ctrl+Shift+wheel also zooms Y (the plotter's rule) and Alt+Shift+wheel pans Y. A plain wheel only hints.
 */
export function fftWheelRule(m: { ctrlKey: boolean; metaKey?: boolean; shiftKey: boolean; altKey: boolean }): FftWheel {
  if (m.ctrlKey || m.metaKey) return m.shiftKey ? 'zoomY' : 'zoomX';
  if (m.altKey) return m.shiftKey ? 'panY' : 'zoomY';
  if (m.shiftKey) return 'panX';
  return 'hint';
}

const tf = (v: number, log: boolean) => (log ? Math.log10(Math.max(v, 1e-300)) : v);
const itf = (u: number, log: boolean) => (log ? 10 ** u : u);

/** The value at pixel `px` of an axis drawn from `origin` over `size` px (`invert`: Y, values grow upwards). */
export function pxToValue(lim: Lim, log: boolean, px: number, origin: number, size: number, invert = false): number {
  let f = size > 0 ? (px - origin) / size : 0;
  if (invert) f = 1 - f;
  const a = tf(lim[0], log);
  return itf(a + f * (tf(lim[1], log) - a), log);
}

/** The pixel of `v` on the axis (the inverse of `pxToValue`). */
export function valueToPx(lim: Lim, log: boolean, v: number, origin: number, size: number, invert = false): number {
  const a = tf(lim[0], log);
  const s = tf(lim[1], log) - a;
  const f = s !== 0 ? (tf(v, log) - a) / s : 0.5;
  return origin + (invert ? 1 - f : f) * size;
}

const MAX_ZOOM_OUT = 100;
/** The share of the view that always stays over the home range (pans and zooms never lose the data). */
const MIN_OVER = 0.1;

/**
 * `lim` kept in reach of the data: no narrower than two steps of the data (or a millionth of the home span), no wider
 * than 100 times the home span, and at least a tenth of it over the home range (moved back when not). Log axes stay
 * positive and work in decades.
 */
export function clampAxis(lim: Lim, a: Pick<AxisFrame, 'home' | 'log' | 'step'>): Lim {
  const { home, log } = a;
  let lo = tf(lim[0] > 0 || !log ? lim[0] : home[0], log);
  let hi = tf(lim[1] > 0 || !log ? lim[1] : home[1], log);
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return home;
  if (hi < lo) [lo, hi] = [hi, lo];
  const h0 = tf(home[0], log);
  const h1 = tf(home[1], log);
  const hs = Math.max(h1 - h0, Number.MIN_VALUE);
  // The narrowest view: two data steps (measured in linear units, around the view's centre), at least 1e-6 of home.
  const c = (lo + hi) / 2;
  const cLin = itf(c, log);
  const minLin = Math.max(2 * a.step, 1e-6 * (home[1] - home[0]));
  const minSpan = log ? Math.max(tf(cLin + minLin / 2, log) - tf(Math.max(cLin - minLin / 2, cLin * 1e-9), log), 1e-9) : minLin;
  if (hi - lo < minSpan) {
    lo = c - minSpan / 2;
    hi = c + minSpan / 2;
  }
  const maxSpan = MAX_ZOOM_OUT * hs;
  if (hi - lo > maxSpan) {
    lo = c - maxSpan / 2;
    hi = c + maxSpan / 2;
  }
  // At least MIN_OVER of the view (or all of home, when home is narrower) over the home range.
  const need = Math.min(MIN_OVER * (hi - lo), hs);
  if (hi < h0 + need) {
    const d = h0 + need - hi;
    lo += d;
    hi += d;
  } else if (lo > h1 - need) {
    const d = lo - (h1 - need);
    lo -= d;
    hi -= d;
  }
  return [itf(lo, log), itf(hi, log)];
}

/** Whether a stored range still makes sense for an axis (the persistence rule; looser than `clampAxis` by half). */
export function keepAxis(lim: Lim | null, a: Pick<AxisFrame, 'home' | 'log' | 'step'>): boolean {
  if (!lim) return true;
  const [l0, l1] = lim;
  if (!Number.isFinite(l0) || !Number.isFinite(l1) || !(l1 > l0) || (a.log && !(l0 > 0))) return false;
  if (a.step > 0 && l1 - l0 < 2 * a.step * 0.999) return false;
  const lo = tf(l0, a.log);
  const hi = tf(l1, a.log);
  const h0 = tf(a.home[0], a.log);
  const h1 = tf(a.home[1], a.log);
  const hs = h1 - h0;
  if (!(hs > 0)) return false;
  if (hi - lo > MAX_ZOOM_OUT * hs * 1.001) return false;
  const over = Math.min(hi, h1) - Math.max(lo, h0);
  return over >= Math.min((MIN_OVER / 2) * (hi - lo), hs * 0.5);
}

/**
 * The stored `limits` for a figure whose axes are `frame` (only `home`, `log`, `step` are read): each axis kept when
 * it still makes sense, else fitted (null). Returns `limits` itself when nothing changed, null when both fit.
 */
export function keepLimits(limits: ViewLimits | null, frame: { x: Pick<AxisFrame, 'home' | 'log' | 'step'>; y: Pick<AxisFrame, 'home' | 'log' | 'step'> }): ViewLimits | null {
  if (!limits) return null;
  const kx = keepAxis(limits.x, frame.x);
  const ky = keepAxis(limits.y, frame.y);
  if (kx && ky) return limits;
  const x = kx ? limits.x : null;
  const y = ky ? limits.y : null;
  return x || y ? { x, y } : null;
}

/** Limits from the frame's two axes; an axis back at its home is stored as null (Fit), so a fitted view stays null. */
export function limitsOf(x: Lim, y: Lim, f: ViewFrame): ViewLimits | null {
  const home = (l: Lim, a: AxisFrame) => Math.abs(l[0] - a.home[0]) <= 1e-12 * Math.abs(a.home[1] - a.home[0]) && Math.abs(l[1] - a.home[1]) <= 1e-12 * Math.abs(a.home[1] - a.home[0]);
  const lx = home(x, f.x) ? null : x;
  const ly = home(y, f.y) ? null : y;
  return lx || ly ? { x: lx, y: ly } : null;
}

/** The plot area in CSS px (the analog subplot). */
export interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** One wheel event's new [x, y] ranges, or null for the hint (nothing changes). */
export function wheelView(f: ViewFrame, area: Area, e: { deltaX: number; deltaY: number; deltaMode?: number; ctrlKey: boolean; metaKey?: boolean; shiftKey: boolean; altKey: boolean }, px: number, py: number): [Lim, Lim] | null {
  const act = fftWheelRule(e);
  if (act === 'hint') return null;
  const d = wheelDelta(e);
  let x = f.x.lim;
  let y = f.y.lim;
  if (act === 'zoomX') {
    const anchor = pxToValue(x, f.x.log, px, area.x, area.width);
    x = zoomAround(x[0], x[1], anchor, zoomFactor(d), f.x.log) ?? x;
  } else if (act === 'zoomY') {
    const anchor = pxToValue(y, f.y.log, py, area.y, area.height, true);
    y = zoomAround(y[0], y[1], anchor, zoomFactor(d), f.y.log) ?? y;
  } else if (act === 'panX') {
    x = panBy(x[0], x[1], d * 0.0012, f.x.log) ?? x;
  } else {
    y = panBy(y[0], y[1], -d * 0.0012, f.y.log) ?? y;
  }
  return [clampAxis(x, f.x), clampAxis(y, f.y)];
}

/** A drag from the gesture's start frame `f` by (dx, dy) px: the data under the pointer moves with it. */
export function dragView(f: ViewFrame, area: Area, dx: number, dy: number): [Lim, Lim] {
  const x = panBy(f.x.lim[0], f.x.lim[1], -dx / Math.max(1, area.width), f.x.log) ?? f.x.lim;
  const y = panBy(f.y.lim[0], f.y.lim[1], dy / Math.max(1, area.height), f.y.log) ?? f.y.lim;
  return [clampAxis(x, f.x), clampAxis(y, f.y)];
}

/** The smallest box side (px) that zooms; a narrower side keeps that axis (a flat box zooms X only). */
export const BOX_MIN = 5;

/** The box from (x0, y0) to (x1, y1) as new ranges, or null when it is too small on both sides (a click). */
export function boxView(f: ViewFrame, area: Area, x0: number, y0: number, x1: number, y1: number): [Lim, Lim] | null {
  const cx = (v: number) => Math.max(area.x, Math.min(area.x + area.width, v));
  const cy = (v: number) => Math.max(area.y, Math.min(area.y + area.height, v));
  const ax = cx(x0), bx = cx(x1), ay = cy(y0), by = cy(y1);
  const wide = Math.abs(bx - ax) >= BOX_MIN;
  const tall = Math.abs(by - ay) >= BOX_MIN;
  if (!wide && !tall) return null;
  let x = f.x.lim;
  let y = f.y.lim;
  if (wide) {
    const a = pxToValue(f.x.lim, f.x.log, Math.min(ax, bx), area.x, area.width);
    const b = pxToValue(f.x.lim, f.x.log, Math.max(ax, bx), area.x, area.width);
    x = [a, b];
  }
  if (tall) {
    const a = pxToValue(f.y.lim, f.y.log, Math.max(ay, by), area.y, area.height, true);
    const b = pxToValue(f.y.lim, f.y.log, Math.min(ay, by), area.y, area.height, true);
    y = [a, b];
  }
  return [clampAxis(x, f.x), clampAxis(y, f.y)];
}

/** Two touch points (CSS px). */
export type Touch2 = [{ x: number; y: number }, { x: number; y: number }];

/**
 * U5b-1 (ux.md §7, the plotter's §10 and lib/plotter/touch.ts): what a two-finger gesture may move. `pinch` is the axis a
 * pinch zooms alone, from the fingers' line at the start (within AXIS_LOCK_DEG of horizontal: X, of vertical: Y, else
 * both); `pan` the axis the fingers' centre pans alone, from its path once it has left TOUCH_SLOP_PX (undefined until
 * then: no pan, so a pinch whose centre wobbles leaves the other axis alone; null: both axes pan).
 */
export interface TouchLock {
  pinch: PinchLock;
  pan: PinchLock | undefined;
}

const mid = (t: Touch2) => ({ x: (t[0].x + t[1].x) / 2, y: (t[0].y + t[1].y) / 2 });
const gap = (t: Touch2) => Math.hypot(t[1].x - t[0].x, t[1].y - t[0].y);

/** The lock of a gesture that starts with the fingers at `start`. */
export const touchLockAt = (start: Touch2): TouchLock => ({ pinch: pinchLock(start[1].x - start[0].x, start[1].y - start[0].y), pan: undefined });

/** `lock` with its pan axis decided once the fingers' centre has moved more than the slop from where it started. */
export function touchLockNow(lock: TouchLock, start: Touch2, now: Touch2): TouchLock {
  if (lock.pan !== undefined) return lock;
  const c0 = mid(start);
  const c1 = mid(now);
  const dx = c1.x - c0.x;
  const dy = c1.y - c0.y;
  return Math.hypot(dx, dy) > TOUCH_SLOP_PX ? { pinch: lock.pinch, pan: pinchLock(dx, dy) } : lock;
}

/** One axis: the value under the centre `c0` goes under `c1` and the span is divided by `scale`; unchanged when neither. */
function touchAxis(a: AxisFrame, origin: number, size: number, c0: number, c1: number, scale: number, invert: boolean): Lim {
  if (scale === 1 && c0 === c1) return a.lim;
  const fr = (px: number) => {
    const f = size > 0 ? (px - origin) / size : 0;
    return invert ? 1 - f : f;
  };
  const lo = tf(a.lim[0], a.log);
  const span = tf(a.lim[1], a.log) - lo;
  const v = lo + fr(c0) * span;
  const w = span / scale;
  const nl = v - fr(c1) * w;
  return [itf(nl, a.log), itf(nl + w, a.log)];
}

/**
 * Two fingers from `start` to `now` on the start frame `f` under `lock`: the pinch's zoom (the fingers' distance now
 * over at the start) on its axis, or on both outside the 20° cones; the centre's pan on the pan lock's axis, or both.
 * An axis neither zoomed nor panned keeps its limits exactly. Log axes zoom and pan in decades; the result is clamped.
 */
export function touchView(f: ViewFrame, area: Area, start: Touch2, now: Touch2, lock: TouchLock): [Lim, Lim] {
  // A pan's distance can differ from the start's by rounding alone: that is no zoom.
  const k = pinchScale(gap(start), gap(now));
  const s = Math.abs(k - 1) < 1e-9 ? 1 : k;
  const c0 = mid(start);
  const c1 = mid(now);
  const panX = lock.pan === 'x' || lock.pan === null;
  const panY = lock.pan === 'y' || lock.pan === null;
  const x = touchAxis(f.x, area.x, area.width, c0.x, panX ? c1.x : c0.x, lock.pinch === 'y' ? 1 : s, false);
  const y = touchAxis(f.y, area.y, area.height, c0.y, panY ? c1.y : c0.y, lock.pinch === 'x' ? 1 : s, true);
  return [x === f.x.lim ? x : clampAxis(x, f.x), y === f.y.lim ? y : clampAxis(y, f.y)];
}

// ---- Zoom to tone and to band (U2b-2, R5) ------------------------------------------------------------------------

/** Zoom to tone: this many bins each side of f0. */
export const TONE_BINS = 32;

/**
 * Zoom to tone (T): X ±`bins` bins around `f0` (clamped as every view, positive on a log axis), Y its home. Null when
 * the frame has no frequency to zoom to (`df` or `f0` not a positive number).
 */
export function toneLimits(f: ViewFrame, f0: number, df: number, bins = TONE_BINS): ViewLimits | null {
  if (!(df > 0) || !(f0 >= 0) || !Number.isFinite(f0)) return null;
  let lo = f0 - bins * df;
  const hi = f0 + bins * df;
  if (f.x.log && lo <= 0) lo = Math.max(f.x.home[0], Math.min(df, f0 / 2));
  return limitsOf(clampAxis([lo, hi], f.x), f.y.home, f);
}

/** Zoom to band: X the analysis band (`band`; the whole span when none is set), Y its home. */
export function bandLimits(f: ViewFrame, band: readonly [number, number] | null): ViewLimits | null {
  if (!band || !(band[1] > band[0])) return null;
  return limitsOf(clampAxis([band[0], band[1]], f.x), f.y.home, f);
}

// ---- Fit and the zoom history ---------------------------------------------------------------------------------------

/** Fit: the figure's home on both axes. */
export const FIT: ViewLimits | null = null;

/** The zoom history of one tab (Back, Forward): views as the store keeps them, `index` the one shown. */
export interface ViewHistory {
  entries: (ViewLimits | null)[];
  index: number;
}

export const ZOOM_HISTORY_LIMIT = 30;

const samePair = (a: Lim | null, b: Lim | null) => a === b || (!!a && !!b && a[0] === b[0] && a[1] === b[1]);

/** Whether two views are the same (null is Fit). */
export function sameView(a: ViewLimits | null, b: ViewLimits | null): boolean {
  if (a === b) return true;
  return samePair(a?.x ?? null, b?.x ?? null) && samePair(a?.y ?? null, b?.y ?? null);
}

/** A history that starts at `initial` (the view on screen before the first change). */
export function createViewHistory(initial: ViewLimits | null = null): ViewHistory {
  return { entries: [initial], index: 0 };
}

/** `next` after the shown entry (the forward entries are dropped; nothing when it is the shown view; at most `limit`). */
export function pushView(h: ViewHistory, next: ViewLimits | null, limit = ZOOM_HISTORY_LIMIT): ViewHistory {
  if (sameView(h.entries[h.index] ?? null, next)) return h;
  const entries = h.entries.slice(0, h.index + 1);
  entries.push(next);
  while (entries.length > limit) entries.shift();
  return { entries, index: entries.length - 1 };
}

/** One step back (-1) or forward (1): the new history and the view to show, or null at the end. */
export function stepView(h: ViewHistory, dir: -1 | 1): { history: ViewHistory; view: ViewLimits | null } | null {
  const i = h.index + dir;
  if (i < 0 || i >= h.entries.length) return null;
  return { history: { entries: h.entries, index: i }, view: h.entries[i] };
}

export const canStepBack = (h: ViewHistory): boolean => h.index > 0;
export const canStepForward = (h: ViewHistory): boolean => h.index < h.entries.length - 1;
