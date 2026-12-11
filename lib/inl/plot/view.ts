/**
 * V4a (D36, D37): the views of the INL & DNL analyser's charts, framework-free. A view is the frame's `ChartView` (an x
 * and y domain per panel, null = fitted to the data) kept per chart key `<kind>:<source>` with a back/forward history
 * of at most `HISTORY_MAX` views. Every operation is a pure function over plain objects, so the page keeps them in
 * React state: it reads the chart's `panels` (the domains drawn, the plot rects, log10 or linear) and returns a new
 * view. Zoom and pan are the plotter's `zoomDomainAroundPx` and `panDomainByPixels` (components/Plotter/
 * canvasPointerHelpers.ts) written out again, not imported (that module pulls the plotter's overlay code into the
 * page's chunk); view.test.ts compares the two over random linear and log domains. A panel that shares its x axis
 * (`xFrom`) has its x written to the panel it reads x from.
 */
import type { DisplayItem } from '../../plotter/scene/list';
import { DEFAULT_VIEW, panelYValue, type ChartPanel, type ChartView, type Domain, type PanelView } from './frame';

export type Axis = 'x' | 'y';

/** Views kept per chart key (back + now + forward). */
export const HISTORY_MAX = 50;
/** Consecutive changes with the same gesture tag within this many ms are one history entry (a wheel turn, a pinch, a pan drag). */
export const MERGE_GAP_MS = 600;
/** A zoom box with a side under this many px leaves that axis as it is (the plotter's 8 px). */
export const BOX_MIN_PX = 8;
/** The span factor of one `+`/`-` press. */
export const KEY_ZOOM = 1.25;
/** The room left above and below the data when Y is fitted, as a share of the span. */
export const FIT_PAD = 0.05;

/** The chart key of a kind and a source (`inl:log:A`, `overview:pair`). */
export const chartKey = (kind: string, source: string): string => `${kind}:${source}`;
/** The chart kind of a chart key (before the first `:`). */
export const kindOfKey = (key: string): string => {
  const i = key.indexOf(':');
  return i < 0 ? key : key.slice(0, i);
};

// ── Domain maths (the plotter's, linear and log10) ──────────────────────────────────────────────────────────────

/** Whether a domain can be drawn: finite, increasing by more than a few ulps, positive on a log axis. */
export function usable(d: readonly number[] | null | undefined, log: boolean): d is Domain {
  if (!d || d.length !== 2) return false;
  const [lo, hi] = d;
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || !(hi > lo)) return false;
  if (log) return lo > 0 && Math.log10(hi) - Math.log10(lo) > 1e-12;
  return hi - lo > 8 * Number.EPSILON * Math.max(Math.abs(lo), Math.abs(hi), Number.MIN_VALUE);
}

/** [lo, hi] zoomed by `factor` (< 1 in, > 1 out) around the pixel `anchorPx` of the axis [startPx, startPx + spanPx]; `invert` for a y axis (px down, values up). The plotter's `zoomDomainAroundPx`. */
export function zoomDomain(lo: number, hi: number, log: boolean, factor: number, anchorPx: number, startPx: number, spanPx: number, invert = false): [number, number] {
  const fracRaw = Math.max(0, Math.min(1, (anchorPx - startPx) / Math.max(1, spanPx)));
  const frac = invert ? 1 - fracRaw : fracRaw;
  if (log && lo > 0 && hi > 0) {
    const l0 = Math.log10(lo);
    const l1 = Math.log10(hi);
    const anchor = l0 + frac * (l1 - l0);
    return [Math.pow(10, anchor - (anchor - l0) * factor), Math.pow(10, anchor + (l1 - anchor) * factor)];
  }
  const anchor = lo + frac * (hi - lo);
  return [anchor - (anchor - lo) * factor, anchor + (hi - anchor) * factor];
}

/** [lo, hi] moved by `deltaPx` of an axis `spanPx` long (content follows the pointer; `invert` for a y axis). The plotter's `panDomainByPixels`. */
export function panDomain(lo: number, hi: number, log: boolean, deltaPx: number, spanPx: number, invert = false): [number, number] {
  if (spanPx <= 1) return [lo, hi];
  const sign = invert ? 1 : -1;
  if (log && lo > 0 && hi > 0) {
    const l0 = Math.log10(lo);
    const l1 = Math.log10(hi);
    const shift = (deltaPx / spanPx) * (l1 - l0) * sign;
    return [Math.pow(10, l0 + shift), Math.pow(10, l1 + shift)];
  }
  const shift = (deltaPx / spanPx) * (hi - lo) * sign;
  return [lo + shift, hi + shift];
}

// ── Views over a chart's panels ─────────────────────────────────────────────────────────────────────────────────

const findPanel = (panels: readonly ChartPanel[], id: string): ChartPanel | undefined => panels.find((p) => p.id === id);

/** The panel id a view's domain of `axis` is written to: x goes to the panel named by `xFrom` (a shared x axis). */
export function ownerOf(panels: readonly ChartPanel[], id: string, axis: Axis): string {
  if (axis === 'y') return id;
  let cur = id;
  for (let i = 0; i < 8; i++) {
    const p = findPanel(panels, cur);
    if (!p?.xFrom || p.xFrom === cur) return cur;
    cur = p.xFrom;
  }
  return cur;
}

/** A copy of `view` with `panel`'s `axis` set (null = fit), written to the owning panel; unchanged when it is the same. */
export function setDomain(view: ChartView | null | undefined, panels: readonly ChartPanel[], panel: string, axis: Axis, d: Domain | null): ChartView {
  const v = view ?? DEFAULT_VIEW;
  const owner = ownerOf(panels, panel, axis);
  const cur = v.panels[owner]?.[axis] ?? null;
  if (cur === d || (cur && d && cur[0] === d[0] && cur[1] === d[1])) return v;
  const pv: PanelView = { ...v.panels[owner] };
  if (d) pv[axis] = [d[0], d[1]];
  else delete pv[axis];
  const out: Record<string, PanelView> = { ...v.panels };
  if (pv.x || pv.y) out[owner] = pv;
  else delete out[owner];
  return { panels: out };
}

interface AxisOf {
  lo: number;
  hi: number;
  log: boolean;
  start: number;
  span: number;
  invert: boolean;
}
const axisOf = (p: ChartPanel, axis: Axis): AxisOf =>
  axis === 'x' ? { lo: p.x0, hi: p.x1, log: p.xLog, start: p.x, span: p.w, invert: false } : { lo: p.y0, hi: p.y1, log: p.yLog, start: p.y, span: p.h, invert: true };

/** Per-axis factors or pixel amounts; an axis left out (or a factor of 1, a shift of 0) is not changed. */
export interface PerAxis {
  x?: number;
  y?: number;
}

function applyAxes(view: ChartView | null | undefined, panels: readonly ChartPanel[], panel: string, f: (a: AxisOf, axis: Axis) => [number, number] | null): ChartView {
  const p = findPanel(panels, panel);
  let v = view ?? DEFAULT_VIEW;
  if (!p) return v;
  for (const axis of ['x', 'y'] as const) {
    const a = axisOf(p, axis);
    const d = f(a, axis);
    if (d && usable(d, a.log)) v = setDomain(v, panels, panel, axis, d);
  }
  return v;
}

/** Zoom `panel` around the pixel (px, py) by a factor per axis (< 1 in, > 1 out). */
export function zoomAt(view: ChartView | null | undefined, panels: readonly ChartPanel[], panel: string, factor: PerAxis, px: number, py: number): ChartView {
  return applyAxes(view, panels, panel, (a, axis) => {
    const k = factor[axis];
    if (k === undefined || k === 1 || !(k > 0) || !Number.isFinite(k)) return null;
    return zoomDomain(a.lo, a.hi, a.log, k, axis === 'x' ? px : py, a.start, a.span, a.invert);
  });
}

/** `+` / `-`: zoom `panel` about its centre (`inward` true for `+`), by `KEY_ZOOM` on the axes asked for. */
export function zoomCentre(view: ChartView | null | undefined, panels: readonly ChartPanel[], panel: string, inward: boolean, axes: readonly Axis[] = ['x', 'y']): ChartView {
  const p = findPanel(panels, panel);
  if (!p) return view ?? DEFAULT_VIEW;
  const k = inward ? 1 / KEY_ZOOM : KEY_ZOOM;
  return zoomAt(view, panels, panel, { x: axes.includes('x') ? k : undefined, y: axes.includes('y') ? k : undefined }, p.x + p.w / 2, p.y + p.h / 2);
}

/** Pan `panel` by pixels per axis (a drag of (dx, dy): the data follow the pointer). */
export function panBy(view: ChartView | null | undefined, panels: readonly ChartPanel[], panel: string, delta: PerAxis): ChartView {
  return applyAxes(view, panels, panel, (a, axis) => {
    const d = delta[axis];
    if (!d || !Number.isFinite(d)) return null;
    return panDomain(a.lo, a.hi, a.log, d, a.span, a.invert);
  });
}

/** A box in px (any two corners). */
export interface PxBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** The fractions [a, b] of an axis a box covers, clamped to the plot; null when under `BOX_MIN_PX`. */
function boxSide(a: AxisOf, p0: number, p1: number): [number, number] | null {
  const lo = Math.max(a.start, Math.min(a.start + a.span, Math.min(p0, p1)));
  const hi = Math.max(a.start, Math.min(a.start + a.span, Math.max(p0, p1)));
  if (hi - lo < BOX_MIN_PX || a.span <= 1) return null;
  const f0 = (lo - a.start) / a.span;
  const f1 = (hi - a.start) / a.span;
  return a.invert ? [1 - f1, 1 - f0] : [f0, f1];
}

const toAxis = (v: number, log: boolean) => (log ? Math.log10(v) : v);
const fromAxis = (v: number, log: boolean) => (log ? Math.pow(10, v) : v);

/**
 * Box zoom: the box's data range becomes the domain (`out` false), or, an Alt-box, the domain shown now is squeezed
 * into the box (`out` true, the inverse: a box zoom in with the same box afterwards shows today's domain again). An
 * axis whose side is under `BOX_MIN_PX` (or not in `axes`) is left as it is; in log10 on a log axis.
 */
export function boxZoom(view: ChartView | null | undefined, panels: readonly ChartPanel[], panel: string, box: PxBox, opts: { out?: boolean; axes?: readonly Axis[] } = {}): ChartView {
  const axes = opts.axes ?? ['x', 'y'];
  return applyAxes(view, panels, panel, (a, axis) => {
    if (!axes.includes(axis)) return null;
    const side = axis === 'x' ? boxSide(a, box.x0, box.x1) : boxSide(a, box.y0, box.y1);
    if (!side) return null;
    const [f0, f1] = side;
    const l0 = toAxis(a.lo, a.log);
    const l1 = toAxis(a.hi, a.log);
    if (!opts.out) return [fromAxis(l0 + f0 * (l1 - l0), a.log), fromAxis(l0 + f1 * (l1 - l0), a.log)];
    const span = (l1 - l0) / (f1 - f0);
    const n0 = l0 - f0 * span;
    return [fromAxis(n0, a.log), fromAxis(n0 + span, a.log)];
  });
}

/** Fit everything: every panel back to its data. */
export const fitAll = (): ChartView => DEFAULT_VIEW;

/** Fit one panel's axes (x through its owner) back to the data. */
export function fitPanel(view: ChartView | null | undefined, panels: readonly ChartPanel[], panel: string, axes: readonly Axis[] = ['x', 'y']): ChartView {
  let v = view ?? DEFAULT_VIEW;
  for (const axis of axes) v = setDomain(v, panels, panel, axis, null);
  return v;
}

/** A y extent padded by `FIT_PAD` (in log10 on a log axis; a single value gets room of its own); null when there is none. */
export function padExtent(lo: number, hi: number, log: boolean, pad = FIT_PAD): Domain | null {
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi < lo || (log && lo <= 0)) return null;
  const a = toAxis(lo, log);
  const b = toAxis(hi, log);
  const span = b - a;
  const room = span > 0 ? span * pad : log ? 0.5 : Math.max(Math.abs(a) * pad, 1e-12);
  const d: Domain = [fromAxis(a - room, log), fromAxis(b + room, log)];
  return usable(d, log) ? d : null;
}

/**
 * `Y`: fit `panel`'s y over the x in view. `extent(x0, x1)` gives the data's y extent between the x drawn (from the
 * chart's data, or `itemsYExtent` of the panel's items); null (no data there) fits y to all the data.
 */
export function fitY(view: ChartView | null | undefined, panels: readonly ChartPanel[], panel: string, extent: (x0: number, x1: number) => readonly [number, number] | null): ChartView {
  const p = findPanel(panels, panel);
  const v = view ?? DEFAULT_VIEW;
  if (!p) return v;
  const e = extent(p.x0, p.x1);
  return setDomain(v, panels, panel, 'y', e ? padExtent(e[0], e[1], p.yLog) : null);
}

/**
 * The y extent (data units) of the points a panel's items draw inside its x range: path and marker points and rects
 * (bars) whose x is in the plot. Items are in px, so it reads them on the panel's drawn y axis; text and images are
 * left out. Pass the clip's items (`panelItems` of legend.ts), which hold only what the chart drew as data.
 */
export function itemsYExtent(items: readonly DisplayItem[], p: ChartPanel): [number, number] | null {
  let top = Infinity;
  let bottom = -Infinity;
  const xl = p.x - 1e-9;
  const xr = p.x + p.w + 1e-9;
  const take = (y: number) => {
    if (Number.isFinite(y)) {
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  };
  const walk = (list: readonly DisplayItem[]) => {
    for (const it of list) {
      if (it.k === 'path' || it.k === 'markers') {
        const xy = it.xy;
        for (let i = 0; i + 1 < xy.length; i += 2) if (xy[i] >= xl && xy[i] <= xr) take(xy[i + 1]);
      } else if (it.k === 'rect' || it.k === 'rrect') {
        if (it.x + it.w >= xl && it.x <= xr) {
          take(it.y);
          take(it.y + it.h);
        }
      } else if (it.k === 'clip') walk(it.items);
    }
  };
  walk(items);
  if (!(bottom >= top)) return null;
  return [panelYValue(p, bottom), panelYValue(p, top)];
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

// ── History per chart key ──────────────────────────────────────────────────────────────────────────────────────

export interface ViewHistory {
  now: ChartView;
  back: readonly ChartView[];
  fwd: readonly ChartView[];
  /** The gesture of the last change (see `pushView`) and when it was. */
  tag: string | null;
  at: number;
}
/** The views of every chart key, for React state. */
export type Views = Readonly<Record<string, ViewHistory>>;

const START: ViewHistory = Object.freeze({ now: DEFAULT_VIEW, back: Object.freeze([]), fwd: Object.freeze([]), tag: null, at: 0 }) as ViewHistory;

/** The view of a chart key (the default, everything fitted, when there is none). */
export const viewOf = (views: Views, key: string): ChartView => views[key]?.now ?? DEFAULT_VIEW;
export const canBack = (views: Views, key: string): boolean => (views[key]?.back.length ?? 0) > 0;
export const canForward = (views: Views, key: string): boolean => (views[key]?.fwd.length ?? 0) > 0;

/** Whether two views set the same domains. */
export function sameView(a: ChartView, b: ChartView): boolean {
  const ka = Object.keys(a.panels).filter((k) => a.panels[k]?.x || a.panels[k]?.y);
  const kb = Object.keys(b.panels).filter((k) => b.panels[k]?.x || b.panels[k]?.y);
  if (ka.length !== kb.length) return false;
  const same = (p?: Domain | null, q?: Domain | null) => (!p && !q) || (!!p && !!q && p[0] === q[0] && p[1] === q[1]);
  return ka.every((k) => same(a.panels[k]?.x, b.panels[k]?.x) && same(a.panels[k]?.y, b.panels[k]?.y));
}

/**
 * A new view for `key`. The view shown is kept for Back (at most `HISTORY_MAX` - 1 kept, oldest dropped) and the
 * forward views are dropped. The merge rule: a change with a `gesture.tag` equal to the last change's tag within
 * `MERGE_GAP_MS` of it replaces the view shown without a new entry, so one wheel turn, pinch or pan drag is one step
 * back (tags such as `wheel:x`, `wheel:y`, `pan:<pointer down time>`; box zoom, fit, `+`/`-` and keys pass none). A view
 * equal to the one shown changes nothing (same object returned).
 */
export function pushView(views: Views, key: string, next: ChartView, gesture?: { tag: string; at: number }): Views {
  const h = views[key] ?? START;
  if (sameView(h.now, next)) {
    return gesture && h.tag === gesture.tag ? { ...views, [key]: { ...h, at: gesture.at } } : views;
  }
  const merge = !!gesture && h.tag === gesture.tag && gesture.at - h.at <= MERGE_GAP_MS && gesture.at >= h.at;
  const back = merge ? h.back : [...h.back, h.now].slice(-(HISTORY_MAX - 1));
  return { ...views, [key]: { now: next, back, fwd: merge ? h.fwd : [], tag: gesture?.tag ?? null, at: gesture?.at ?? 0 } };
}

/** Back one view (unchanged when there is none). */
export function backView(views: Views, key: string): Views {
  const h = views[key];
  if (!h || h.back.length === 0) return views;
  return { ...views, [key]: { now: h.back[h.back.length - 1], back: h.back.slice(0, -1), fwd: [...h.fwd, h.now], tag: null, at: 0 } };
}

/** Forward one view (unchanged when there is none). */
export function forwardView(views: Views, key: string): Views {
  const h = views[key];
  if (!h || h.fwd.length === 0) return views;
  return { ...views, [key]: { now: h.fwd[h.fwd.length - 1], back: [...h.back, h.now], fwd: h.fwd.slice(0, -1), tag: null, at: 0 } };
}

/** The views shown, per chart key (what the session keeps; histories are not saved). */
export function shownViews(views: Views): Record<string, ChartView> {
  const out: Record<string, ChartView> = {};
  for (const [k, h] of Object.entries(views)) if (Object.keys(h.now.panels).length) out[k] = h.now;
  return out;
}

/** Histories starting from views read back from a session (each with no back or forward). */
export function viewsFrom(shown: Readonly<Record<string, ChartView>> | undefined): Views {
  const out: Record<string, ViewHistory> = {};
  for (const [k, v] of Object.entries(shown ?? {})) out[k] = { ...START, now: v };
  return out;
}
