import { useEffect, useRef, type RefObject } from 'react';
import { findSubplotAtPx, hitTestAxisStrip } from '../../lib/plotter/interaction';
import type { PlotLayout } from '../../lib/plotter/layout';
import { mapPxToValue, pxToFigureX } from '../../lib/plotter/layoutMap';
import type { FigureConfig } from '../../lib/plotter/types';
import type { PageTrace } from '../../lib/plotter/traceResolve';
import { panBy, panFraction, wheelDelta, wheelRule, zoomAround, zoomFactor, type WheelOver } from '../../lib/plotter/wheel';

/** A gap this long between plain wheel events starts a new gesture (and the hint shows again). */
const GESTURE_GAP_MS = 600;

/**
 * The plot's wheel (X3a, D38, ux.md §2; rules in lib/plotter/wheel.ts). The listener is not passive and calls
 * `preventDefault` whenever a modifier is held, so the browser's Ctrl+wheel page zoom and Alt+wheel history never fire
 * over the plot; a plain wheel is left to the page (it scrolls) and shows the hint once per gesture.
 */
export function usePlotWheel(opts: {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  layoutRef: RefObject<PlotLayout<PageTrace> | null>;
  figure: FigureConfig;
  nudge: (patch: Partial<FigureConfig>) => void;
  onHint: () => void;
}) {
  const o = useRef(opts);
  o.current = opts;
  useEffect(() => {
    const canvas = opts.canvasRef.current;
    if (!canvas) return undefined;
    let lastPlain = -Infinity;
    // Events that come before the next frame build on the limits already asked for (a pinch sends many small ones),
    // not on the layout still shown; keyed by axis, reset when a new layout arrives.
    let pending: { layout: PlotLayout<PageTrace>; lims: Map<string, [number, number]> } | null = null;
    const onWheel = (e: WheelEvent) => {
      const { layoutRef, figure, nudge, onHint } = o.current;
      const layout = layoutRef.current;
      if (!layout || layout.subplots.length === 0) return;
      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const strip = hitTestAxisStrip(px, py, layout);
      const over: WheelOver = strip?.axis ?? 'plot';
      const act = wheelRule(e, over);
      if (act.kind === 'hint') {
        if (e.timeStamp - lastPlain > GESTURE_GAP_MS) onHint();
        lastPlain = e.timeStamp;
        return;
      }
      e.preventDefault();
      if (layout.isHistogram) return;
      const sub = (strip ? strip.subplot : findSubplotAtPx(px, py, layout)) ?? layout.subplots[0];
      const delta = wheelDelta(e);
      if (!pending || pending.layout !== layout) pending = { layout, lims: new Map() };
      const lims = pending.lims;
      if (act.axis === 'x') {
        const d = layout.xDomain;
        // F1: an eye lane after the first reads the pointer on its own X range, in the figure's X (the first lane's).
        const anchor = pxToFigureX(Math.max(sub.x, Math.min(sub.x + sub.width, px)), d, sub);
        const [lo, hi] = lims.get('x') ?? [d.min, d.max];
        const lim = act.kind === 'zoom' ? zoomAround(lo, hi, anchor, zoomFactor(delta), d.log) : panBy(lo, hi, panFraction(delta), d.log);
        if (!lim) return;
        lims.set('x', lim);
        nudge({ xLim: lim });
        return;
      }
      if (sub.kind !== 'analog') return;
      const right = act.axis === 'yRight' && !!sub.yRight;
      const d = right && sub.yRight ? sub.yRight : sub.yLeft;
      const anchor = mapPxToValue(Math.max(sub.y, Math.min(sub.y + sub.height, py)), d, sub.y, sub.height, true);
      // Up the screen is up the axis: a wheel turned away from the visitor (negative delta) pans Y up.
      const key = `${right ? 'r' : 'l'}${sub.index}`;
      const [lo, hi] = lims.get(key) ?? [d.min, d.max];
      const lim = act.kind === 'zoom' ? zoomAround(lo, hi, anchor, zoomFactor(delta), d.log) : panBy(lo, hi, -panFraction(delta), d.log);
      if (!lim) return;
      lims.set(key, lim);
      if (right) nudge({ yRightLim: lim });
      else if (layout.subplots.length > 1) {
        nudge({ subplotConfigs: { ...(figure.subplotConfigs ?? {}), [sub.index]: { ...(figure.subplotConfigs?.[sub.index] ?? {}), yLeftLim: lim } } });
      } else nudge({ yLeftLim: lim });
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [opts.canvasRef]);
}
