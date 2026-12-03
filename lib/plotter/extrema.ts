/**
 * Directional local extremum (peak / pit) finder and waveform cursor-jump utilities.
 * Used both to move placed markers to the nearest peak or pit in a chosen direction
 * along their snapped trace and for one-click A/B cursor edge/peak/threshold jumps.
 */

export type ExtremumKind = 'peak' | 'pit';
export type SearchDirection = 'left' | 'right';
export type ExtremumDirection = SearchDirection;

export interface ExtremumHit {
  index: number;
  x: number;
  y: number;
}

/** Binary search for the sample index closest to targetX in a sorted (ascending) Float64Array. */
export function nearestIndexAtX(x: Float64Array, targetX: number): number {
  const n = x.length;
  if (n <= 1) return 0;
  if (targetX <= x[0]) return 0;
  if (targetX >= x[n - 1]) return n - 1;
  let lo = 0;
  let hi = n - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (x[mid] < targetX) lo = mid + 1;
    else if (x[mid] > targetX) hi = mid - 1;
    else return mid;
  }
  const i0 = Math.max(0, Math.min(n - 1, hi));
  const i1 = Math.max(0, Math.min(n - 1, lo));
  return Math.abs(x[i0] - targetX) <= Math.abs(x[i1] - targetX) ? i0 : i1;
}

/**
 * Find the nearest local peak (maximum) or pit (minimum / trough) strictly in the
 * specified direction ('left' or 'right') from `currentX` along the trace (x, y).
 * Handles both strict extrema and flat-topped plateaus (picking plateau midpoint).
 */
export function findDirectionalExtremum(
  x: Float64Array,
  y: Float64Array,
  currentX: number,
  kind: ExtremumKind,
  direction: SearchDirection,
  opts: { minProminenceRatio?: number } = {}
): ExtremumHit | null {
  const n = Math.min(x.length, y.length);
  if (n < 3) return null;

  let yMin = Infinity;
  let yMax = -Infinity;
  for (let i = 0; i < n; i++) {
    const v = y[i];
    if (!Number.isFinite(v)) continue;
    if (v < yMin) yMin = v;
    if (v > yMax) yMax = v;
  }
  if (!Number.isFinite(yMin) || !Number.isFinite(yMax)) return null;
  const yRange = Math.max(yMax - yMin, 1e-18);
  const eps = yRange * 1e-9;
  const minProm = yRange * (opts.minProminenceRatio ?? 0.002);

  const extrema: number[] = [];
  let i = 1;
  while (i < n - 1) {
    const v = y[i];
    if (!Number.isFinite(v)) {
      i++;
      continue;
    }
    let j = i;
    while (j + 1 < n - 1 && Math.abs(y[j + 1] - v) <= eps) {
      j++;
    }
    const leftVal = y[i - 1];
    const rightVal = y[j + 1];
    if (Number.isFinite(leftVal) && Number.isFinite(rightVal)) {
      const isPeak = kind === 'peak' && v > leftVal + eps && v > rightVal + eps;
      const isPit = kind === 'pit' && v < leftVal - eps && v < rightVal - eps;
      if (isPeak || isPit) {
        extrema.push(Math.floor((i + j) / 2));
      }
    }
    i = j + 1;
  }

  if (extrema.length === 0) return null;

  const filterByProminence = (indices: number[]): number[] => {
    if (minProm <= 0 || indices.length <= 1) return indices;
    const win = Math.max(2, Math.min(24, Math.floor(n / 40)));
    const strong: number[] = [];
    for (const idx of indices) {
      const lo = Math.max(0, idx - win);
      const hi = Math.min(n - 1, idx + win);
      let ref = y[idx];
      for (let k = lo; k <= hi; k++) {
        const val = y[k];
        if (!Number.isFinite(val)) continue;
        if (kind === 'peak' ? val < ref : val > ref) ref = val;
      }
      if (Math.abs(y[idx] - ref) >= minProm) strong.push(idx);
    }
    return strong.length > 0 ? strong : indices;
  };

  const candidates = filterByProminence(extrema);
  const curIdx = nearestIndexAtX(x, currentX);
  const xSpan = Math.max(Math.abs(x[n - 1] - x[0]), 1e-18);
  const xTol = xSpan * 1e-12;

  if (direction === 'right') {
    for (let k = 0; k < candidates.length; k++) {
      const idx = candidates[k];
      if (idx > curIdx && x[idx] > currentX + xTol) {
        return { index: idx, x: x[idx], y: y[idx] };
      }
    }
  } else {
    for (let k = candidates.length - 1; k >= 0; k--) {
      const idx = candidates[k];
      if (idx < curIdx && x[idx] < currentX - xTol) {
        return { index: idx, x: x[idx], y: y[idx] };
      }
    }
  }

  return null;
}

/**
 * Find the next threshold crossing in the chosen direction (with linear X interpolation).
 */
export function findNextThresholdCrossing(
  x: Float64Array,
  y: Float64Array,
  currentX: number,
  level: number,
  direction: SearchDirection,
  edge: 'rising' | 'falling' | 'any' = 'any'
): { x: number; y: number } | null {
  const n = Math.min(x.length, y.length);
  if (n < 2 || !Number.isFinite(level)) return null;
  const curIdx = nearestIndexAtX(x, currentX);
  const xSpan = Math.max(Math.abs(x[n - 1] - x[0]), 1e-18);
  const xTol = xSpan * 1e-9;

  const checkSegment = (i0: number, i1: number): { x: number; y: number } | null => {
    const y0 = y[i0];
    const y1 = y[i1];
    if (!Number.isFinite(y0) || !Number.isFinite(y1)) return null;
    const isRise = y0 < level && y1 >= level;
    const isFall = y0 > level && y1 <= level;
    if (edge === 'rising' && !isRise) return null;
    if (edge === 'falling' && !isFall) return null;
    if (!isRise && !isFall) return null;
    const dy = y1 - y0;
    const t = Math.abs(dy) > 1e-18 ? (level - y0) / dy : 0.5;
    const xc = x[i0] + Math.max(0, Math.min(1, t)) * (x[i1] - x[i0]);
    if (direction === 'right' && xc <= currentX + xTol) return null;
    if (direction === 'left' && xc >= currentX - xTol) return null;
    return { x: xc, y: level };
  };

  if (direction === 'right') {
    for (let i = Math.max(0, curIdx); i < n - 1; i++) {
      const hit = checkSegment(i, i + 1);
      if (hit) return hit;
    }
  } else {
    for (let i = Math.min(n - 2, curIdx); i >= 0; i--) {
      const hit = checkSegment(i, i + 1);
      if (hit) return hit;
    }
  }
  return null;
}

/** Auto-compute a mid-level trigger threshold (50% between min and max). */
export function computeAutoMidThreshold(y: Float64Array): number {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < y.length; i++) {
    const v = y[i];
    if (!Number.isFinite(v)) continue;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return 0;
  return 0.5 * (lo + hi);
}
