/**
 * K29: `Y` (fit a panel's values to the x in view) and the fit of typed codes (chart/codeRange.ts), out of view.ts so the
 * page loads them on the first use (plotViews.ts `fitYActive`), not with itself.
 */
import type { DisplayItem } from '../../plotter/scene/list';
import { DEFAULT_VIEW, panelYValue, type ChartPanel, type ChartView, type Domain } from './frame';
import { findPanel, fromAxis, setDomain, toAxis, usable } from './view';

/** The room beside the values fitted, as a share of their span. */
export const FIT_PAD = 0.05;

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
  if (!p || p.yFixed) return v;
  const e = extent(p.x0, p.x1);
  return setDomain(v, panels, panel, 'y', e ? padExtent(e[0], e[1], p.yLog) : null);
}

/** BL727: whether an item runs from the plot's top edge to its foot (the picked or hovered code's line, a carry's, a shaded
 *  code): it stands for a place on x and has no value. Data past both edges ends elsewhere, so it still counts. */
function edgeToEdge(it: DisplayItem, p: ChartPanel): boolean {
  const ends = (a: number, b: number) => Math.abs(Math.min(a, b) - p.y) < 1 && Math.abs(Math.max(a, b) - p.y - p.h) < 1;
  if (it.k === 'rect' || it.k === 'rrect') return ends(it.y, it.y + it.h);
  return it.k === 'path' && it.xy.length === 4 && it.xy[0] === it.xy[2] && ends(it.xy[1], it.xy[3]);
}

/**
 * The y extent (data units) of the points a panel's items draw inside its x range: path and marker points and rects
 * (bars) whose x is in the plot. Items are in px, so it reads them on the panel's drawn y axis; text, images and what
 * goes edge to edge (`edgeToEdge`) are left out. Pass the clip's items (`panelItems` of legend.ts), which hold only what the chart drew as data.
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
      if (edgeToEdge(it, p)) continue;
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
