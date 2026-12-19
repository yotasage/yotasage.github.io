/**
 * P4 (D51): drag zoom's geometry, beside the views of view.ts: where a press is (`dragFrom`) and which axes a drag
 * zoom changes (`dragZoomAxes`), checked against the plotter's `resolveBoxZoomRect` in dragZoom.test.ts.
 */
import type { ChartPanel } from './frame';
import { BOX_MIN_PX, type Axis, type PxBox } from './view';

/** How far below a panel its x-axis strip reaches, in px (the tick labels and the axis title). */
export const AXIS_STRIP_PX = 44;
/** A press that moves less than this many px is a click (it picks a code), not a drag (D51: 4–5 px). */
export const DRAG_PX = 5;

/** Where a press is: inside a panel's plot, on the x-axis strip under it, on the y-axis strip beside it. */
export type DragFrom = 'plot' | 'x' | 'y';

const shown = (panels: readonly ChartPanel[]) => panels.filter((p) => p.w > 0 && p.h > 0);

/**
 * The panel a press at (px, py) is on and where: inside its plot; on the x-axis strip under it (`AXIS_STRIP_PX`, the
 * nearest panel above); on the y-axis strip left or right of it (the nearest panel in that row); null elsewhere.
 */
export function dragFrom(panels: readonly ChartPanel[], px: number, py: number): { panel: ChartPanel; from: DragFrom } | null {
  const ps = shown(panels);
  for (const p of ps) if (px >= p.x && px <= p.x + p.w && py >= p.y && py <= p.y + p.h) return { panel: p, from: 'plot' };
  let best: ChartPanel | null = null;
  let bd = Infinity;
  for (const p of ps) {
    const d = py - (p.y + p.h);
    if (px >= p.x && px <= p.x + p.w && d > 0 && d <= AXIS_STRIP_PX && d < bd) {
      bd = d;
      best = p;
    }
  }
  if (best) return { panel: best, from: 'x' };
  for (const p of ps) {
    if (py < p.y || py > p.y + p.h) continue;
    const d = px < p.x ? p.x - px : px - p.x - p.w;
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  return best ? { panel: best, from: 'y' } : null;
}

/** A drag zoom resolved: the panel it zooms, the axes it changes and the box in px (the band drawn while dragging). */
export interface DragZoom {
  panel: string;
  axes: Axis[];
  /** x0 < x1, y0 < y1; an axis left out spans the panel (x only: the panels stacked with it). */
  box: PxBox;
  /** The drag crossed into another panel stacked with the start's (x only). */
  crossed: boolean;
}

/**
 * D51, the plotter's right-drag (lib/plotter/interaction.ts `resolveBoxZoomRect`, checked against it in
 * dragZoom.test.ts): from a press at `start` to `end`, which axes a box zoom changes. Started in the plot: both, clamped
 * to the panel; started on the x-axis strip: x only; on the y-axis strip: y only; a drag from the plot into another panel
 * stacked with it (sharing its x range): x only. `xOnly` forces x (the Sweep's time). A side under `BOX_MIN_PX` leaves
 * its axis; null when no axis is left or the press is on no panel. Apply with `boxZoom(view, panels, panel, box, { axes })`.
 */
export function dragZoomAxes(panels: readonly ChartPanel[], start: { x: number; y: number }, end: { x: number; y: number }, opts: { xOnly?: boolean } = {}): DragZoom | null {
  const w = dragFrom(panels, start.x, start.y);
  if (!w) return null;
  const p = w.panel;
  const column = shown(panels).filter((q) => q.x < p.x + p.w && q.x + q.w > p.x);
  const lo = Math.min(start.y, end.y);
  const hi = Math.max(start.y, end.y);
  const crossed = w.from === 'plot' && !opts.xOnly && column.some((q) => q !== p && hi >= q.y && lo <= q.y + q.h);
  // K9 (BL429): a panel without a y view takes the x side of a box only, and nothing from its y-axis strip.
  if (p.yFixed && w.from === 'y') return null;
  const mode: DragFrom | 'xy' = opts.xOnly || w.from === 'x' || crossed || p.yFixed ? 'x' : w.from === 'y' ? 'y' : 'xy';
  const cl = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
  const x0 = cl(Math.min(start.x, end.x), p.x, p.x + p.w);
  const x1 = cl(Math.max(start.x, end.x), p.x, p.x + p.w);
  const y0 = cl(lo, p.y, p.y + p.h);
  const y1 = cl(hi, p.y, p.y + p.h);
  const sx = mode !== 'y' && x1 - x0 >= BOX_MIN_PX;
  const sy = mode !== 'x' && y1 - y0 >= BOX_MIN_PX;
  if (!sx && !sy) return null;
  let top = p.y;
  let bottom = p.y + p.h;
  if (mode === 'x') {
    for (const q of column) {
      top = Math.min(top, q.y);
      bottom = Math.max(bottom, q.y + q.h);
    }
  }
  return {
    panel: p.id,
    axes: sx && sy ? ['x', 'y'] : sx ? ['x'] : ['y'],
    box: { x0: sx ? x0 : p.x, x1: sx ? x1 : p.x + p.w, y0: sy ? y0 : top, y1: sy ? y1 : bottom },
    crossed,
  };
}
