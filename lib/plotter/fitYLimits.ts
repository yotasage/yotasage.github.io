// Fit Y's limits (O1a, fitY.ts): the padded bounds of the data core's answer and the view change they make. Loaded by
// components/Plotter/useFitY.ts with `await import` on the first fit (P5c); fitY.ts keeps what a key press decides at once.

import type { FigureView, Limits } from './figureView';
import { AUTO_Y_PAD, type YBounds } from './fitY';
import type { PlotMode } from './types';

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
