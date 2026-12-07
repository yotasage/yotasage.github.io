/**
 * N5: histograms of several traces on shared bins. The bins span the union of the traces' finite values, and their
 * count is the figure's `histogram.bins` (the visitor's setting, limited to 4–120 as `computeHistogram`), so every
 * trace is counted on the same edges and the overlays compare bin for bin. Each trace also gets its mean, σ, min, max
 * and count computed exactly as `computeStats` does over the whole record (the same filtering of non-finite X and Y,
 * the same order of the sums), which the plot's mean and ±σ markers and the export's table use.
 */
import type { HistogramData } from './stats';

/** A trace's statistics as `computeStats` gives them (σ with n − 1). */
export interface HistStats {
  count: number;
  mean: number;
  std: number;
  min: number;
  max: number;
}

/** One trace of a shared histogram. */
export interface HistTrace {
  id: string;
  /** Its counts on the shared edges (`mean`/`std` of the data are the population values, as `computeHistogram`). */
  data: HistogramData;
  stats: HistStats;
}

/**
 * Mean, σ (n − 1), min, max and count of the samples with finite X and Y, in `computeStats`'s order of operations.
 * `x` null: every time counts as finite (a channel's time axis, which is not materialised for this).
 */
export function histStats(x: ArrayLike<number> | null, y: ArrayLike<number>): HistStats | null {
  const n = x ? Math.min(x.length, y.length) : y.length;
  let count = 0;
  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const v = y[i];
    if (!Number.isFinite(v) || (x && !Number.isFinite(x[i]))) continue;
    if (v < min) min = v;
    if (v > max) max = v;
    sum += v;
    count++;
  }
  if (count === 0) return null;
  const mean = sum / count;
  let m2 = 0;
  for (let i = 0; i < n; i++) {
    const v = y[i];
    if (!Number.isFinite(v) || (x && !Number.isFinite(x[i]))) continue;
    const d = v - mean;
    m2 += d * d;
  }
  const variance = count > 1 ? m2 / (count - 1) : 0;
  return { count, mean, std: Math.sqrt(variance), min, max };
}

/** The finite range of `y` (null when there is no finite value). */
function rangeOf(y: ArrayLike<number>): [number, number] | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < y.length; i++) {
    const v = y[i];
    if (!Number.isFinite(v)) continue;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return lo <= hi ? [lo, hi] : null;
}

/** The bin count used for `requested` (as `computeHistogram`). */
export const histBinCount = (requested: number): number => Math.max(4, Math.min(120, Math.round(requested)));

/**
 * Histograms of every trace on the same bins over the union of their ranges (traces with fewer than two finite values
 * are left out; null when none is left).
 */
export function sharedHistograms(
  traces: readonly { id: string; x: ArrayLike<number> | null; y: ArrayLike<number> }[],
  binsRequested: number,
  density: boolean
): HistTrace[] | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (const t of traces) {
    const r = rangeOf(t.y);
    if (!r) continue;
    if (r[0] < lo) lo = r[0];
    if (r[1] > hi) hi = r[1];
  }
  if (!(lo <= hi)) return null;
  const bins = histBinCount(binsRequested);
  const span = hi > lo ? hi - lo : 1;
  const binWidth = span / bins;
  const edges: number[] = [];
  const centers: number[] = [];
  for (let i = 0; i <= bins; i++) edges.push(lo + i * binWidth);
  for (let i = 0; i < bins; i++) centers.push(lo + (i + 0.5) * binWidth);
  const out: HistTrace[] = [];
  for (const t of traces) {
    const counts = new Float64Array(bins);
    let n = 0;
    let sum = 0;
    for (let i = 0; i < t.y.length; i++) {
      const v = t.y[i];
      if (!Number.isFinite(v)) continue;
      let b = Math.floor((v - lo) / binWidth);
      if (b >= bins) b = bins - 1;
      if (b < 0) b = 0;
      counts[b]++;
      n++;
      sum += v;
    }
    if (n < 2) continue;
    const mean = sum / n;
    let m2 = 0;
    for (let i = 0; i < t.y.length; i++) {
      const v = t.y[i];
      if (Number.isFinite(v)) m2 += (v - mean) * (v - mean);
    }
    const stats = histStats(t.x, t.y);
    if (!stats) continue;
    const heights: number[] = [];
    for (let i = 0; i < bins; i++) heights.push(density ? counts[i] / (n * binWidth) : counts[i]);
    out.push({
      id: t.id,
      data: { edges: edges.slice(), centers: centers.slice(), heights, mean, std: Math.sqrt(m2 / n), binWidth, totalCount: n },
      stats,
    });
  }
  return out.length > 0 ? out : null;
}
