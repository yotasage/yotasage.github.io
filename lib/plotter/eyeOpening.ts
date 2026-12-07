/**
 * O2a: the measured opening of a folded eye and the mask placed in it. The eye's displayed span is cut into bins of
 * phase; in each bin the upper rail is the lowest sample at or above the threshold and the lower rail the highest
 * sample below it, and the bin's gap is their difference (when both are present). An opening is a run of at least
 * `OPENING_MIN_BINS` bins whose gap is at least `OPENING_MIN_GAP` of the amplitude, not touching either end of the
 * span (an opening cut by the fold's wrap cannot hold a mask); of several, the one with the largest summed gap wins. Framework-free: the data
 * worker runs `eyeOpeningSl` over the flat folded eye in steps, `evaluateEyeMask` (eyePersistence.ts) drains it over
 * the scene's segments, with the same arithmetic.
 */

import type { EyeConfig, EyeMetrics } from './types';
import { reportProgress, sliceStep, type Sl } from './worker/sliced';

/**
 * Why there is no opening (the page turns it into a note):
 * - `noData`: fewer than two folded segments, or no UI;
 * - `oneLevel`: at most phases the fold holds one level only (a quarter of the bins or fewer hold samples on both
 *   sides of the threshold): the UI is likely a whole period of a clock-like signal (try the half-period UI), or the
 *   signal does not switch;
 * - `closed`: both levels are there but no gap of at least `OPENING_MIN_GAP` of the amplitude;
 * - `atEdge`: the only opening touches an end of the displayed span (split by the wrap): align an edge.
 */
export type EyeOpeningReason = 'noData' | 'oneLevel' | 'closed' | 'atEdge';

/** The opening, in the folded eye's coordinates (phase from the fold's start in the X unit, values in the Y unit). */
export interface EyeOpening {
  /** The phase interval of the open bins. */
  x0: number;
  x1: number;
  width: number;
  centerX: number;
  /** The rails in the middle bin of the interval, their gap and their midpoint. */
  top: number;
  bottom: number;
  height: number;
  centerY: number;
}

export interface EyeOpeningResult {
  opening: EyeOpening | null;
  reason: EyeOpeningReason | null;
  /** The threshold and amplitude used (from the eye's metrics when there are any, else the folded samples' extremes). */
  threshold: number;
  amplitude: number;
}

/** Bins per UI of the displayed span. */
export const OPENING_BINS_PER_UI = 64;
/** The smallest gap of an open bin, as a fraction of the amplitude. */
export const OPENING_MIN_GAP = 0.1;
/** The fewest open bins in a row that make an opening (1/16 UI). */
export const OPENING_MIN_BINS = 4;

/**
 * The opening of the folded eye whose `total` points are `px` (phase in [0, span)) and `py`, as a resumable
 * computation. The threshold is `cfg.threshold`, else the midpoint of the metrics' high and low means, else of the
 * points' extremes; the amplitude is the metrics' high − low mean, else the points' range.
 */
export function* eyeOpeningSl(px: ArrayLike<number>, py: ArrayLike<number>, total: number, segments: number, cfg: EyeConfig, metrics: EyeMetrics | null): Sl<EyeOpeningResult> {
  const ui = cfg.uiPeriod;
  const spanUi = Math.max(1, cfg.uiSpan);
  const span = spanUi * ui;
  const st = sliceStep();
  let threshold: number;
  let amplitude: number;
  if (metrics) {
    threshold = cfg.threshold ?? 0.5 * (metrics.highMean + metrics.lowMean);
    amplitude = metrics.highMean - metrics.lowMean;
  } else {
    let min = Infinity;
    let max = -Infinity;
    for (let s = 0; s < total; s += st) {
      const e = Math.min(total, s + st);
      for (let i = s; i < e; i++) {
        const v = py[i];
        if (v < min) min = v;
        if (v > max) max = v;
      }
      if (e < total) {
        reportProgress((0.5 * e) / total);
        yield;
      }
    }
    threshold = cfg.threshold ?? 0.5 * (min + max);
    amplitude = max - min;
  }
  const none = (reason: EyeOpeningReason): EyeOpeningResult => ({ opening: null, reason, threshold, amplitude });
  if (segments < 2 || total < 2 || !(ui > 0) || !(span > 0)) return none('noData');
  if (!(amplitude > 0) || !Number.isFinite(threshold)) return none('oneLevel');

  const nb = Math.max(16, Math.min(4096, Math.round(OPENING_BINS_PER_UI * spanUi)));
  const up = new Float64Array(nb).fill(Infinity);
  const lo = new Float64Array(nb).fill(-Infinity);
  const scale = nb / span;
  for (let s = 0; s < total; s += st) {
    const e = Math.min(total, s + st);
    for (let i = s; i < e; i++) {
      const v = py[i];
      let b = Math.floor(px[i] * scale);
      if (b < 0) b = 0;
      else if (b >= nb) b = nb - 1;
      if (v >= threshold) {
        if (v < up[b]) up[b] = v;
      } else if (v > lo[b]) lo[b] = v;
    }
    if (e < total) {
      reportProgress(0.5 + (0.5 * e) / total);
      yield;
    }
  }

  // Runs of open bins; the interior one with the largest summed gap.
  const minGap = OPENING_MIN_GAP * amplitude;
  // O2c: a bin no sample falls in (a record sampled a few times per UI at phases locked to it) neither opens nor
  // closes a run: it is skipped, so such an eye's opening is not cut into pieces narrower than a mask. A run's width
  // counts the bins from its first open bin to its last; the rails are read in its open bin nearest the middle.
  let both = 0;
  let filled = 0;
  let firstFilled = -1;
  let lastFilled = -1;
  for (let b = 0; b < nb; b++) {
    if (up[b] === Infinity && lo[b] === -Infinity) continue;
    filled++;
    if (firstFilled < 0) firstFilled = b;
    lastFilled = b;
  }
  let best = -1;
  let bestEnd = -1;
  let bestArea = -Infinity;
  let edgeRun = false;
  let runStart = -1;
  let runEnd = -1;
  let area = 0;
  for (let b = 0; b <= nb; b++) {
    if (b < nb && up[b] === Infinity && lo[b] === -Infinity) continue;
    const has = b < nb && up[b] !== Infinity && lo[b] !== -Infinity;
    if (has) both++;
    const open = has && up[b] - lo[b] >= minGap;
    if (open) {
      if (runStart < 0) {
        runStart = b;
        area = 0;
      }
      runEnd = b;
      area += up[b] - lo[b];
    } else if (runStart >= 0) {
      const end = runEnd;
      if (end - runStart + 1 < OPENING_MIN_BINS) {
        // Too narrow to hold a mask (and what a few samples per bin of noise can leave by chance).
      } else if (runStart === firstFilled || end === lastFilled) edgeRun = true;
      else if (area > bestArea) {
        bestArea = area;
        best = runStart;
        bestEnd = end;
      }
      runStart = -1;
    }
  }
  // `oneLevel`: a quarter of the bins that hold samples or fewer hold both levels (all of them for a dense record).
  if (best < 0) return none(edgeRun ? 'atEdge' : both * 4 <= filled ? 'oneLevel' : 'closed');
  const mid = (best + bestEnd) / 2;
  let bc = best;
  for (let b = best; b <= bestEnd; b++) {
    if (up[b] !== Infinity && lo[b] !== -Infinity && up[b] - lo[b] >= minGap && Math.abs(b - mid) < Math.abs(bc - mid)) bc = b;
  }
  const x0 = best / scale;
  const x1 = (bestEnd + 1) / scale;
  const top = up[bc];
  const bottom = lo[bc];
  return {
    opening: { x0, x1, width: x1 - x0, centerX: 0.5 * (x0 + x1), top, bottom, height: top - bottom, centerY: 0.5 * (top + bottom) },
    reason: null,
    threshold,
    amplitude,
  };
}

/**
 * The hexagonal mask inside an opening, scaled to it: half width `marginX` of the opening's width, half height
 * `marginY` of its height (each clamped to 0.05–0.45, so the mask stays inside), centred on the opening.
 */
export function eyeMaskInOpening(eye: EyeConfig, o: EyeOpening): Array<[number, number]> {
  const halfX = Math.max(0.05, Math.min(0.45, eye.mask?.marginX ?? 0.22)) * o.width;
  const halfY = Math.max(0.05, Math.min(0.45, eye.mask?.marginY ?? 0.24)) * o.height;
  const flatX = halfX * 0.52;
  const cx = o.centerX;
  const cy = o.centerY;
  return [
    [cx - halfX, cy],
    [cx - flatX, cy + halfY],
    [cx + flatX, cy + halfY],
    [cx + halfX, cy],
    [cx + flatX, cy - halfY],
    [cx - flatX, cy - halfY],
  ];
}
