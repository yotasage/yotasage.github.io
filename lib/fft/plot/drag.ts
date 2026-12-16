// U8b (D41 = the INL & DNL analyser's D51, the plotter's drag zoom): where a press on the plot is (`axisStripAt`: the
// plot area, the X axis strip under it, the Y axis strip beside it, on the right for Integrated noise) and which axes
// a drag zoom changes (`dragZoomAxes`): from the area both, from the X strip X only, from the Y strip Y only, a side
// under BOX_MIN leaving its axis. `dragZoomView` maps the box to new ranges, `boxOutView` (Alt on release) the view into
// the box. Kept out of view.ts (on the first load through usePlotView): this file is part of the scene chunk
// (scene.ts re-exports it, as `sceneHover`). drag.test.ts checks `dragZoomAxes` against the plotter's
// `resolveBoxZoomRect` (lib/plotter/interaction.ts, imported by the test only).
import { BOX_MIN, clampAxis, pxToValue, type Area, type AxisFrame, type Lim, type ViewFrame } from './view';

/** How far under the plot area its X axis strip reaches (the tick labels), CSS px. */
export const X_STRIP_PX = 24;
/** How far beside the plot area its Y axis strip reaches (the tick labels), CSS px. */
export const Y_STRIP_PX = 48;
/** A press that moves less than this (CSS px) stays a click (pin, select): D51's 4–5 px. */
export const DRAG_PX = 5;

/** Where a press is: inside the plot area, on the X axis strip, on the Y axis strip. */
export type DragFrom = 'plot' | 'x' | 'y';

/** The axis strips' side: the Y axis on the right (Integrated noise). */
export interface DragStrips {
  right?: boolean;
}

/** A box in CSS px, x0 ≤ x1 and y0 ≤ y1. */
export interface DragRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** A drag zoom resolved: the axes it changes and its box (an axis left out spans the area). */
export interface DragZoom {
  x: boolean;
  y: boolean;
  rect: DragRect;
}

/** Where (px, py) is: the plot area, its X strip (under it), its Y strip (left, or right with `right`), else null. */
export function axisStripAt(area: Area, px: number, py: number, right = false): DragFrom | null {
  const inX = px >= area.x && px <= area.x + area.width;
  const inY = py >= area.y && py <= area.y + area.height;
  if (inX && inY) return 'plot';
  const below = py - (area.y + area.height);
  if (inX && below > 0 && below <= X_STRIP_PX) return 'x';
  if (!inY) return null;
  const off = right ? px - (area.x + area.width) : area.x - px;
  return off > 0 && off <= Y_STRIP_PX ? 'y' : null;
}

/** `dragZoomAxes` for a known start place (the Zoom box tool's press outside the strips counts as the area). */
export function dragZoomFrom(area: Area, from: DragFrom, start: { x: number; y: number }, end: { x: number; y: number }): DragZoom | null {
  const cl = (v: number, a: number, s: number) => Math.max(a, Math.min(a + s, v));
  const x0 = cl(Math.min(start.x, end.x), area.x, area.width);
  const x1 = cl(Math.max(start.x, end.x), area.x, area.width);
  const y0 = cl(Math.min(start.y, end.y), area.y, area.height);
  const y1 = cl(Math.max(start.y, end.y), area.y, area.height);
  const x = from !== 'y' && x1 - x0 >= BOX_MIN;
  const y = from !== 'x' && y1 - y0 >= BOX_MIN;
  if (!x && !y) return null;
  return {
    x,
    y,
    rect: {
      x0: x ? x0 : area.x,
      x1: x ? x1 : area.x + area.width,
      y0: y ? y0 : area.y,
      y1: y ? y1 : area.y + area.height,
    },
  };
}

/**
 * D51, the plotter's right-drag (`resolveBoxZoomRect`): from a press at `start` to `end`, the axes a box zoom changes
 * and its box. Started in the plot area: both, clamped to it; on the X strip: X only; on the Y strip: Y only. A side
 * under BOX_MIN leaves its axis; null when no axis is left or the press is on neither the area nor a strip.
 */
export function dragZoomAxes(area: Area, start: { x: number; y: number }, end: { x: number; y: number }, strips: DragStrips = {}): DragZoom | null {
  const from = axisStripAt(area, start.x, start.y, !!strips.right);
  return from ? dragZoomFrom(area, from, start, end) : null;
}

const axisIn = (a: AxisFrame, p0: number, p1: number, origin: number, size: number, invert: boolean): Lim => {
  const u = pxToValue(a.lim, a.log, p0, origin, size, invert);
  const v = pxToValue(a.lim, a.log, p1, origin, size, invert);
  return clampAxis(u < v ? [u, v] : [v, u], a);
};

/** The ranges a drag zoom shows: the box's on the axes it changes, the frame's own on the others. */
export function dragZoomView(f: ViewFrame, area: Area, z: DragZoom): [Lim, Lim] {
  const r = z.rect;
  return [
    z.x ? axisIn(f.x, r.x0, r.x1, area.x, area.width, false) : f.x.lim,
    z.y ? axisIn(f.y, r.y0, r.y1, area.y, area.height, true) : f.y.lim,
  ];
}

const tf = (v: number, log: boolean) => (log ? Math.log10(Math.max(v, 1e-300)) : v);
const itf = (u: number, log: boolean) => (log ? 10 ** u : u);

/** One axis zoomed out so that its whole shown range lands on [p0, p1] of the axis drawn from `origin` over `size`. */
const axisOut = (a: AxisFrame, p0: number, p1: number, origin: number, size: number, invert: boolean): Lim => {
  const w = Math.abs(p1 - p0);
  if (!(w > 0) || !(size > 0) || w >= size) return a.lim;
  const lo = tf(a.lim[0], a.log);
  const span = tf(a.lim[1], a.log) - lo;
  const k = size / w;
  // The fraction of the axis (from its value-low end) where the box starts.
  const at = invert ? (origin + size - Math.max(p0, p1)) / size : (Math.min(p0, p1) - origin) / size;
  const nlo = lo - at * span * k;
  return clampAxis([itf(nlo, a.log), itf(nlo + span * k, a.log)], a);
};

/**
 * Alt on release (D51): the inverse of a box zoom, the view now shown fitted into `rect` (the box), so a box of half the
 * area's width shows twice the span. A side spanning the area (an axis left out) keeps that axis.
 */
export function boxOutView(f: ViewFrame, area: Area, rect: DragRect): [Lim, Lim] {
  return [axisOut(f.x, rect.x0, rect.x1, area.x, area.width, false), axisOut(f.y, rect.y0, rect.y1, area.y, area.height, true)];
}
