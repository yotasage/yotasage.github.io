/**
 * Power-of-2 Min-Max Pyramid for sub-millisecond visual decimation of 1M+ point traces.
 * Cached automatically via WeakMap keyed on the source Float64Array so panning and
 * zooming large captures touches at most ~2 × pixelWidth pyramid buckets.
 */

export interface PyramidLevel {
  stride: number;
  minY: Float64Array;
  maxY: Float64Array;
  minIdx: Int32Array;
  maxIdx: Int32Array;
}

export interface MinMaxPyramid {
  length: number;
  levels: PyramidLevel[];
}

const PYRAMID_MIN_N = 8192;
const pyramidCache = new WeakMap<Float64Array, MinMaxPyramid>();

export function buildMinMaxPyramid(y: Float64Array): MinMaxPyramid {
  const n = y.length;
  const levels: PyramidLevel[] = [];
  if (n < 16) return { length: n, levels };

  const s0 = 4;
  const b0 = Math.ceil(n / s0);
  const minY0 = new Float64Array(b0);
  const maxY0 = new Float64Array(b0);
  const minI0 = new Int32Array(b0);
  const maxI0 = new Int32Array(b0);
  for (let b = 0; b < b0; b++) {
    const start = b * s0;
    const end = Math.min(n, start + s0);
    let lo = Infinity;
    let hi = -Infinity;
    let loI = start;
    let hiI = start;
    for (let i = start; i < end; i++) {
      const v = y[i];
      if (!Number.isFinite(v)) continue;
      if (v < lo) { lo = v; loI = i; }
      if (v > hi) { hi = v; hiI = i; }
    }
    minY0[b] = lo;
    maxY0[b] = hi;
    minI0[b] = loI;
    maxI0[b] = hiI;
  }
  levels.push({ stride: s0, minY: minY0, maxY: maxY0, minIdx: minI0, maxIdx: maxI0 });

  let prev = levels[0];
  while (prev.minY.length > 512) {
    const pLen = prev.minY.length;
    const nextLen = Math.ceil(pLen / 2);
    const minY = new Float64Array(nextLen);
    const maxY = new Float64Array(nextLen);
    const minIdx = new Int32Array(nextLen);
    const maxIdx = new Int32Array(nextLen);
    for (let b = 0; b < nextLen; b++) {
      const a = b * 2;
      const c = a + 1;
      if (c >= pLen) {
        minY[b] = prev.minY[a];
        maxY[b] = prev.maxY[a];
        minIdx[b] = prev.minIdx[a];
        maxIdx[b] = prev.maxIdx[a];
      } else {
        if (prev.minY[a] <= prev.minY[c]) {
          minY[b] = prev.minY[a];
          minIdx[b] = prev.minIdx[a];
        } else {
          minY[b] = prev.minY[c];
          minIdx[b] = prev.minIdx[c];
        }
        if (prev.maxY[a] >= prev.maxY[c]) {
          maxY[b] = prev.maxY[a];
          maxIdx[b] = prev.maxIdx[a];
        } else {
          maxY[b] = prev.maxY[c];
          maxIdx[b] = prev.maxIdx[c];
        }
      }
    }
    const lvl: PyramidLevel = { stride: prev.stride * 2, minY, maxY, minIdx, maxIdx };
    levels.push(lvl);
    prev = lvl;
  }

  return { length: n, levels };
}

export function getOrBuildPyramid(y: Float64Array): MinMaxPyramid | null {
  if (y.length < PYRAMID_MIN_N) return null;
  let cached = pyramidCache.get(y);
  if (!cached || cached.length !== y.length) {
    cached = buildMinMaxPyramid(y);
    pyramidCache.set(y, cached);
  }
  return cached;
}

function lowerBound(arr: Float64Array, target: number): number {
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (arr[mid] < target) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function upperBound(arr: Float64Array, target: number): number {
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (arr[mid] <= target) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function decimateWithPyramid(
  x: Float64Array,
  y: Float64Array,
  xMin: number,
  xMax: number,
  targetBuckets: number
): { xs: Float64Array; ys: Float64Array } | null {
  const n = Math.min(x.length, y.length);
  if (n < PYRAMID_MIN_N) return null;
  if (x[0] > x[n - 1] || x[0] > x[n >>> 1] || x[n >>> 1] > x[n - 1]) return null;

  const start = Math.max(0, lowerBound(x, xMin) - 1);
  const end = Math.min(n - 1, upperBound(x, xMax));
  const span = end - start + 1;
  const buckets = Math.max(64, Math.floor(targetBuckets));
  if (span <= buckets * 2) return null;

  const pyramid = getOrBuildPyramid(y);
  if (!pyramid || pyramid.levels.length === 0) return null;

  const samplesPerBucket = span / buckets;
  let chosen: PyramidLevel | null = null;
  for (let l = pyramid.levels.length - 1; l >= 0; l--) {
    if (pyramid.levels[l].stride <= samplesPerBucket * 0.5) {
      chosen = pyramid.levels[l];
      break;
    }
  }
  if (!chosen) return null;

  const outX: number[] = [];
  const outY: number[] = [];
  const stride = chosen.stride;
  const lvlLen = chosen.minY.length;

  for (let b = 0; b < buckets; b++) {
    const sIdx = start + Math.floor((b * span) / buckets);
    const eIdx = Math.min(end, start + Math.floor(((b + 1) * span) / buckets) - 1);
    if (eIdx < sIdx) continue;
    const bStart = Math.max(0, Math.floor(sIdx / stride));
    const bEnd = Math.min(lvlLen - 1, Math.floor(eIdx / stride));
    let lo = Infinity;
    let hi = -Infinity;
    let loI = sIdx;
    let hiI = sIdx;
    for (let k = bStart; k <= bEnd; k++) {
      if (chosen.minY[k] < lo) { lo = chosen.minY[k]; loI = chosen.minIdx[k]; }
      if (chosen.maxY[k] > hi) { hi = chosen.maxY[k]; hiI = chosen.maxIdx[k]; }
    }
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) continue;
    if (loI <= hiI) {
      outX.push(x[loI], x[hiI]);
      outY.push(lo, hi);
    } else {
      outX.push(x[hiI], x[loI]);
      outY.push(hi, lo);
    }
  }

  return { xs: Float64Array.from(outX), ys: Float64Array.from(outY) };
}

/**
 * Exact minimum and maximum of the finite values of `y[i0..i1]` (both inclusive) from the pyramid (F7): full
 * buckets of one level in the middle (the buckets keep finite values only), the partial buckets at the edges
 * scanned sample by sample. The level's stride is near sqrt(span / 2), so a window of 10M samples costs about 9k
 * reads instead of 10M. Returns null when `y` is too short to have a pyramid (the caller scans); min and max are
 * +Infinity and -Infinity when no value in the window is finite.
 */
export function pyramidRangeMinMax(y: Float64Array, i0: number, i1: number): { min: number; max: number } | null {
  const pyramid = getOrBuildPyramid(y);
  if (!pyramid || pyramid.levels.length === 0) return null;
  const a = Math.max(0, i0);
  const b = Math.min(y.length - 1, i1);
  const r = { min: Infinity, max: -Infinity };
  if (b < a) return r;
  const span = b - a + 1;
  let level: PyramidLevel | null = null;
  for (const l of pyramid.levels) {
    if (2 * l.stride * l.stride > span) break;
    level = l;
  }
  const s = level ? level.stride : 1;
  const bA = Math.ceil(a / s);
  const bB = Math.floor((b + 1) / s) - 1;
  if (!level || bA > bB) {
    scanFinite(y, a, b, r);
    return r;
  }
  scanFinite(y, a, bA * s - 1, r);
  const { minY, maxY } = level;
  let lo = r.min;
  let hi = r.max;
  for (let k = bA; k <= bB; k++) {
    if (minY[k] < lo) lo = minY[k];
    if (maxY[k] > hi) hi = maxY[k];
  }
  r.min = lo;
  r.max = hi;
  scanFinite(y, (bB + 1) * s, b, r);
  return r;
}

function scanFinite(y: Float64Array, from: number, to: number, r: { min: number; max: number }): void {
  let lo = r.min;
  let hi = r.max;
  for (let i = from; i <= to; i++) {
    const v = y[i];
    if (!Number.isFinite(v)) continue;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  r.min = lo;
  r.max = hi;
}
