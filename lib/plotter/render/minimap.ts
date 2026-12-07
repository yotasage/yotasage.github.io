/**
 * The overview minimap's picture (P3c3a; drawn by the data core, presented by `OverviewMinimap`): sparklines of the
 * first four visible analog traces over the whole X range, through the min/max pyramid for a sorted X axis, and dots
 * (at most 4000 per trace, evenly strided) for an unsorted one, which a line would scribble across (F12).
 */

import { axisSorted } from '../data/timeAxis';
import { traceAxis, traceLength, traceRunSeries, traceSeries, traceTimeAt, traceValueAt, traceXRange, traceYRange } from '../traceData';
import { isFamily, shownRuns } from '../sweepView';
import type { ResolvedTrace } from '../types';
import type { Ctx2D } from './ctx';

/** The traces the minimap draws (and whose X range it spans). */
export function minimapTraces(traces: ResolvedTrace[]): ResolvedTrace[] {
  return traces.filter((tr) => tr.config.visible && tr.kind === 'analog' && traceLength(tr) >= 2);
}

/** The X range from each axis's cached bounds, so an unsorted X axis (F12) spans its real minimum and maximum. */
export function minimapRange(analog: ResolvedTrace[]): [number, number] | null {
  let min = Infinity;
  let max = -Infinity;
  for (const tr of analog) {
    const b = traceXRange(tr, false);
    if (b.min < min) min = b.min;
    if (b.max > max) max = b.max;
  }
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) return null;
  return [min, max];
}

/**
 * Draws the minimap on `ctx` (its transform already scaled by the DPR) of `w × h` CSS pixels; returns the X range
 * drawn, or null when there is none (nothing is drawn then).
 */
export function renderMinimap(ctx: Ctx2D, traces: ResolvedTrace[], w: number, h: number, isSiteDark: boolean): [number, number] | null {
  const analog = minimapTraces(traces);
  const fullRange = minimapRange(analog);
  ctx.clearRect(0, 0, w, h);
  if (!fullRange) return null;

  const shownTraces = analog.slice(0, 4);
  let yMin = Infinity;
  let yMax = -Infinity;
  for (const tr of shownTraces) {
    const b = traceYRange(tr, false);
    if (b.min < yMin) yMin = b.min;
    if (b.max > yMax) yMax = b.max;
  }
  if (!Number.isFinite(yMin) || !Number.isFinite(yMax) || yMax <= yMin) {
    yMin = -1;
    yMax = 1;
  }
  const ySpan = yMax - yMin;
  const xSpan = fullRange[1] - fullRange[0];
  const px = (v: number) => ((v - fullRange[0]) / xSpan) * w;
  const py = (v: number) => h - 4 - ((v - yMin) / ySpan) * (h - 8);

  ctx.strokeStyle = isSiteDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, h / 2);
  ctx.lineTo(w, h / 2);
  ctx.stroke();

  for (const tr of shownTraces) {
    ctx.globalAlpha = 0.72;
    if (!axisSorted(traceAxis(tr)) && !isFamily(tr.sweep)) {
      ctx.fillStyle = tr.config.color;
      const n = traceLength(tr);
      const step = Math.max(1, Math.ceil(n / 4000));
      for (let i = 0; i < n; i += step) {
        const xv = traceTimeAt(tr, i);
        const yv = traceValueAt(tr, i);
        if (Number.isFinite(xv) && Number.isFinite(yv)) ctx.fillRect(px(xv) - 0.75, py(yv) - 0.75, 1.5, 1.5);
      }
      continue;
    }
    ctx.strokeStyle = tr.config.color;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    // N2b: a family of runs, each shown run its own line (never joined to the next run's start).
    for (const k of isFamily(tr.sweep) ? shownRuns(tr.sweep, tr.config.sweepView) : [-1]) {
      const { xs, ys } = k < 0 ? traceSeries(tr, fullRange[0], fullRange[1], Math.min(260, w), 4) : traceRunSeries(tr, k, fullRange[0], fullRange[1], Math.min(260, w), 4);
      for (let i = 0; i < xs.length; i++) {
        if (i === 0) ctx.moveTo(px(xs[i]), py(ys[i]));
        else ctx.lineTo(px(xs[i]), py(ys[i]));
      }
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  return fullRange;
}
