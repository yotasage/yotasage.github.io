/**
 * Fit Y (O1a, the owner's request of 2026-12-07): Y auto-scale of one trace (the selected, else the active one) or of
 * every trace, over the X range in view or the whole X axis. The data's min and max come from the data core (the
 * analysis kinds `yFit` / `yFitLog` of worker/analysis.ts: the pyramid's exact window or whole-record bounds with the
 * draw-time transforms, the smallest positive value on a log axis); this module picks the lanes and axes a fit
 * touches, pads the bounds as the layout's automatic Y does (`buildDomain`: 7 % of the span on a linear axis, none on
 * a log axis or a bar or stem plot's left axis) and writes them into the view as one zoom history entry (D3: view
 * changes are not undo entries; Zoom back undoes a fit, as it does the plain Fit). Framework-free and sample-free, so
 * the page can use it without the data. The limits of a fit are in fitYLimits.ts and a trace's rate in rate.ts, loaded on
 * first use (P5c).
 */

import type { PlotMode } from './types';

/** Share of the data's span added above and below by the automatic Y (layout.ts). */
export const AUTO_Y_PAD = 0.07;

export type FitYScope = 'selected' | 'all';
export type FitYRange = 'view' | 'all';

export interface YBounds {
  min: number;
  max: number;
}

/** What a fit reads of a lane of the layout (a `SubplotRect` of the page's layout, or its snapshot). */
export interface FitLane {
  index: number;
  kind: string;
  traces: ReadonlyArray<{ config: { id: string; yAxis?: 'left' | 'right'; datasetId: string }; kind: 'analog' | 'digital' }>;
  yLeft: { log: boolean };
  yRight: { log: boolean } | null;
}

/** One axis a fit sets: its lane, side, scale and the traces whose bounds it takes. */
export interface FitTarget {
  lane: number;
  right: boolean;
  log: boolean;
  traces: Array<{ id: string; datasetId: string }>;
}

/** Plot types whose Y is not a trace's values over X: Fit Y does not apply there. */
const NO_FIT_MODES: ReadonlySet<PlotMode> = new Set<PlotMode>(['xy', 'eye', 'histogram']);

interface TraceLike {
  config: { id: string; visible?: boolean };
  kind: 'analog' | 'digital';
}

/**
 * Why a fit cannot run (an i18n key for the tooltip of the disabled item), or null when it can: a plot type without a
 * Y over X, no analog trace shown, or (for the selected trace) none, a digital one or a hidden one.
 */
export function fitYBlock(scope: FitYScope, mode: PlotMode, traces: readonly TraceLike[], active: TraceLike | null): string | null {
  if (NO_FIT_MODES.has(mode)) return 'plotter.fitY.noMode';
  if (scope === 'selected') {
    if (!active) return 'plotter.fitY.noTrace';
    if (active.kind !== 'analog') return 'plotter.fitY.digital';
    if (active.config.visible === false) return 'plotter.fitY.hidden';
    return null;
  }
  return traces.some((t) => t.kind === 'analog' && t.config.visible !== false) ? null : 'plotter.fitY.noTrace';
}

/** The axes a fit sets: every analog lane's left and right axes with their analog traces, or only `traceId`'s. */
export function fitTargets(lanes: readonly FitLane[], traceId: string | null): FitTarget[] {
  const out: FitTarget[] = [];
  for (const lane of lanes) {
    if (lane.kind !== 'analog') continue;
    const left: FitTarget = { lane: lane.index, right: false, log: lane.yLeft.log, traces: [] };
    const right: FitTarget = { lane: lane.index, right: true, log: lane.yRight?.log ?? false, traces: [] };
    for (const tr of lane.traces) {
      if (tr.kind !== 'analog' || (traceId !== null && tr.config.id !== traceId)) continue;
      const side = tr.config.yAxis === 'right' && lane.yRight ? right : left;
      side.traces.push({ id: tr.config.id, datasetId: tr.config.datasetId });
    }
    if (left.traces.length) out.push(left);
    if (right.traces.length) out.push(right);
  }
  return out;
}
