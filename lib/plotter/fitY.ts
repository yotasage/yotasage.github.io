/**
 * Fit Y (O1a, the owner's request of 2026-12-07): Y auto-scale of one trace (the selected, else the active one) or of
 * every trace, over the X range in view or the whole X axis. The data's min and max come from the data core (the
 * analysis kinds `yFit` / `yFitLog` of worker/analysis.ts: the pyramid's exact window or whole-record bounds with the
 * draw-time transforms, the smallest positive value on a log axis); this module picks the lanes and axes a fit
 * touches, pads the bounds as the layout's automatic Y does (`buildDomain`: 7 % of the span on a linear axis, none on
 * a log axis or a bar or stem plot's left axis) and writes them into the view as one zoom history entry (D3: view
 * changes are not undo entries; Zoom back undoes a fit, as it does the plain Fit). Framework-free and sample-free, so
 * the page can use it without the data.
 */

import type { FigureView, Limits } from './figureView';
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

/** The union of bounds (nulls and non-finite ones skipped); null when none is left. */
export function unionBounds(list: ReadonlyArray<YBounds | null | undefined>): YBounds | null {
  let min = Infinity;
  let max = -Infinity;
  for (const b of list) {
    if (!b || !Number.isFinite(b.min) || !Number.isFinite(b.max)) continue;
    if (b.min < min) min = b.min;
    if (b.max > max) max = b.max;
  }
  return min <= max ? { min, max } : null;
}

/**
 * The limits the automatic Y would show for these bounds (layout.ts `buildDomain`): on a log axis the bounds (the
 * minimum is the smallest positive value) with at least a tenth of a decade; on a linear one the span padded by
 * `pad` of itself on each side, a flat trace ±10 % of its value (±1 at zero). Null without finite bounds.
 */
export function fitLimits(b: YBounds | null, log: boolean, pad = AUTO_Y_PAD): Limits | null {
  if (!b || !Number.isFinite(b.min) || !Number.isFinite(b.max)) return null;
  let lo = b.min;
  let hi = b.max;
  if (log) {
    if (!(hi > 0)) return null;
    lo = Math.max(lo, 1e-18);
    hi = Math.max(hi, lo * 1.1);
    return [lo, hi];
  }
  if (hi <= lo) {
    const p = Math.abs(lo) > 0 ? Math.abs(lo) * 0.1 : 1;
    return [lo - p, hi + p];
  }
  const p = (hi - lo) * pad;
  return [lo - p, hi + p];
}

/** The pad of an axis as the automatic Y uses it: none on the left axis of a bar or stem plot. */
export function autoPad(mode: PlotMode, right: boolean): number {
  return !right && (mode === 'bar' || mode === 'stem') ? 0 : AUTO_Y_PAD;
}

/**
 * The view change of a fit: with one lane the figure's `yLeftLim` / `yRightLim`, with several the lanes' own limits
 * (the layout reads the subplot limits first there), merged into the current maps so the other lanes keep theirs.
 */
export function fitViewPatch(view: FigureView, lanes: number, fits: ReadonlyArray<{ lane: number; right: boolean; lim: Limits }>): Partial<FigureView> {
  const patch: Partial<FigureView> = {};
  for (const f of fits) {
    if (lanes <= 1) {
      if (f.right) patch.yRightLim = f.lim;
      else patch.yLeftLim = f.lim;
      continue;
    }
    const key = f.right ? 'subplotYRightLimits' : 'subplotYLimits';
    const map = (patch[key] ??= { ...(view[key] ?? {}) }) as Record<number, Limits>;
    map[f.lane] = f.lim;
  }
  return patch;
}

// ---- Sampling rate (O1a item 2) ----------------------------------------------------------------------------------

/** How a trace's samples are spaced in time (worker/analysis.ts `timing`, from `axisTiming.ts`). */
export interface AxisTiming {
  n: number;
  /** The axis is stored as start and step. */
  uniform: boolean;
  /** The step of a uniform axis; else (last − first) / (n − 1). NaN with fewer than two samples. */
  step: number;
  /** Smallest and largest step between neighbours (finite times only); equal to `step` on a uniform axis. */
  minStep: number;
  maxStep: number;
}

/** The statistics line of a trace's rate: a key and its parameters, or null with fewer than two samples. */
export function rateLine(
  tm: AxisTiming | null,
  xUnit: string,
  fmt: (v: number, unit: string) => string
): { key: string; params: Record<string, string> } | null {
  if (!tm || tm.n < 2 || !(Math.abs(tm.step) > 0) || !Number.isFinite(tm.step)) return null;
  // Samples per X unit: S/s for time in seconds, S/<unit> for any other unit, a plain number without one.
  const rateUnit = xUnit ? `S/${xUnit}` : '';
  const stepUnit = xUnit;
  const rate = fmt(1 / Math.abs(tm.step), rateUnit);
  if (tm.uniform) return { key: 'plotter.fitY.rateUniform', params: { rate, step: fmt(tm.step, stepUnit) } };
  return {
    key: 'plotter.fitY.rateAverage',
    params: { rate, min: fmt(tm.minStep, stepUnit), max: fmt(tm.maxStep, stepUnit) },
  };
}
