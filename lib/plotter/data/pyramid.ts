/**
 * Min/max pyramid of one channel's values (architecture §7, step P2b).
 *
 * Level k holds, for each complete bucket of 8^(k+1) samples, the minimum and the maximum of its finite values, in
 * an array of the values' own type (Float32Array levels for 32-bit data: exact, since every stored number is one of
 * the values). With a base bucket of 8 and a factor of 8 the levels add 2/8 + 2/64 + … = 2/7 ≈ 0.29 of the values'
 * size; the smallest positive value per bucket (for log axes) is kept from level 1 up (64 samples), another 1/56, so
 * the whole pyramid is about 0.30 × values. Level 0 has no smallest positive value: a query rereads its 8 samples.
 *
 * Only complete buckets are stored (`floor(n / size)` per level); a window's ragged ends are answered by finer
 * levels and, at the end, by the samples themselves, so every query is exact at the window's edges. An empty bucket
 * (no finite value) has min +Infinity and max -Infinity; one without a positive value has minPos +Infinity.
 *
 * The build is progressive: `PyramidBuilder.advance(end)` covers the samples `[0, end)` and fills every bucket that
 * lies inside, so the samples can be handed in chunks (a worker yielding between them, a streaming read) and the
 * pyramid answers queries on `[0, built)` at every point; a build in chunks gives the same arrays as one in one go.
 */
import type { Values } from './timeAxis';

/** Samples per bucket at level 0, and the factor between levels. */
export const PYRAMID_BASE = 8;
/** Samples per piece of `advanceUntil` (about 0.1 ms of warm code). */
export const PYRAMID_PIECE = 1 << 15;
const SHIFT = 3;

export interface PyramidLevel {
  /** Samples per bucket: 8^(level + 1). */
  size: number;
  /** Per complete bucket: smallest and largest finite value (+Infinity / -Infinity when it has none). */
  min: Values;
  max: Values;
  /** Smallest positive value per bucket (+Infinity when none); null at level 0. */
  minPos: Values | null;
}

export interface Pyramid {
  /** Samples of the channel. */
  n: number;
  /** Samples covered so far: every bucket inside `[0, built)` is filled; `n` when the build is done. */
  built: number;
  levels: PyramidLevel[];
  /** Buckets filled per level. */
  done: number[];
  /** Smallest positive transformed value over every sample, per `gain|offset` (architecture §6), when built. */
  posCache: Map<string, number>;
}

/** An affine transform of the values: `y' = y · gain + offset` (the order the copies of P1a used). */
export interface YTransform {
  gain: number;
  offset: number;
}

/** Min and max of a query; NaN when the window holds no finite value (no positive one, for `minPositive`). */
export interface MinMax {
  min: number;
  max: number;
}

function newLike(values: Values, length: number): Values {
  return values instanceof Float32Array ? new Float32Array(length) : new Float64Array(length);
}

/** Builds the pyramid of `values` in steps; `pyramid` answers queries on what is built at any time. */
export class PyramidBuilder {
  readonly pyramid: Pyramid;
  private readonly values: Values;
  /** Running smallest positive value of the level-1 bucket being filled by the level-0 pass. */
  private mpAcc = Infinity;

  constructor(values: Values) {
    this.values = values;
    const n = values.length;
    const levels: PyramidLevel[] = [];
    for (let k = 0, size = PYRAMID_BASE; ; k++, size *= PYRAMID_BASE) {
      const count = Math.floor(n / size);
      if (count < 1) break;
      // Not filled here (F52, U4a): `advance` writes every bucket it completes, and queries read only buckets inside
      // `built`, so a new builder costs an allocation, not a pass over 0.3 × the values (6–9 ms for 20M samples).
      const min = newLike(values, count);
      const max = newLike(values, count);
      const minPos: Values | null = k > 0 ? newLike(values, count) : null;
      levels.push({ size, min, max, minPos });
    }
    this.pyramid = { n, built: 0, levels, done: levels.map(() => 0), posCache: new Map() };
  }

  get complete(): boolean {
    return this.pyramid.built >= this.pyramid.n;
  }

  /** The array this builder reads. */
  get source(): Values {
    return this.values;
  }

  /**
   * A builder over `values`, whose first `pyramid.built` samples equal this builder's (P4a: a streaming read's arrays
   * grow, and are cut to their length at the end), keeping what is built. A change of precision starts over (the new
   * builder's `built` is 0).
   */
  rebase(values: Values): PyramidBuilder {
    const b = new PyramidBuilder(values);
    const src = this.pyramid;
    const dst = b.pyramid;
    const sameType = values instanceof Float32Array === this.values instanceof Float32Array;
    // Level 1's smallest positive values come from the level-0 pass: without a level 1 here they are not kept.
    if (!sameType || src.built > values.length || (dst.levels.length > 1 && src.levels.length < 2)) return b;
    const k = Math.min(src.levels.length, dst.levels.length);
    for (let i = 0; i < k; i++) {
      const s = src.levels[i];
      const d = dst.levels[i];
      const done = Math.min(src.done[i], d.min.length);
      d.min.set(s.min.subarray(0, done));
      d.max.set(s.max.subarray(0, done));
      if (s.minPos && d.minPos) d.minPos.set(s.minPos.subarray(0, done));
      dst.done[i] = done;
    }
    b.mpAcc = this.mpAcc;
    dst.built = src.built;
    return b;
  }

  /**
   * Covers the samples towards `end` in pieces of `PYRAMID_PIECE` until `end` or the time `deadline`
   * (`performance.now()`), at least one piece (F52, U4a): a step of a worker's job then stays near its time budget
   * even while the code is still cold (the first 2^19 samples took 6–12 ms before the JIT, 1–2 ms after).
   */
  advanceUntil(end: number, deadline: number): number {
    const p = this.pyramid;
    const e = Math.min(p.n, Math.floor(end));
    do this.advance(Math.min(e, p.built + PYRAMID_PIECE));
    while (p.built < e && performance.now() < deadline);
    return p.built;
  }

  /** Covers the samples `[0, end)` (clamped to [built, n]) and returns the samples now covered. */
  advance(end: number): number {
    const p = this.pyramid;
    const e = Math.min(p.n, Math.max(p.built, Math.floor(end)));
    if (e === p.built) return e;
    const { levels, done } = p;
    if (levels.length > 0) {
      const v = this.values;
      const L0 = levels[0];
      const mn = L0.min;
      const mx = L0.max;
      const mp1 = levels.length > 1 ? levels[1].minPos : null;
      const c1 = levels.length > 1 ? levels[1].min.length : 0;
      const target0 = Math.floor(e / PYRAMID_BASE);
      let mp = this.mpAcc;
      for (let j = done[0]; j < target0; j++) {
        if ((j & 7) === 0) mp = Infinity;
        let lo = Infinity;
        let hi = -Infinity;
        const s = j * PYRAMID_BASE;
        const stop = s + PYRAMID_BASE;
        for (let i = s; i < stop; i++) {
          const x = v[i];
          if (x < lo && x > -Infinity) lo = x;
          if (x > hi && x < Infinity) hi = x;
          if (x > 0 && x < mp) mp = x;
        }
        mn[j] = lo;
        mx[j] = hi;
        if ((j & 7) === 7 && mp1 !== null && j >> SHIFT < c1) mp1[j >> SHIFT] = mp;
      }
      this.mpAcc = mp;
      done[0] = target0;
      for (let k = 1; k < levels.length; k++) {
        const lv = levels[k];
        const prev = levels[k - 1];
        const target = Math.floor(e / lv.size);
        const pmn = prev.min;
        const pmx = prev.max;
        const pmp = k > 1 ? prev.minPos : null;
        const lmn = lv.min;
        const lmx = lv.max;
        const lmp = lv.minPos as Values;
        for (let j = done[k]; j < target; j++) {
          const c = j * PYRAMID_BASE;
          let lo = pmn[c];
          let hi = pmx[c];
          for (let i = c + 1; i < c + PYRAMID_BASE; i++) {
            const a = pmn[i];
            const b = pmx[i];
            if (a < lo) lo = a;
            if (b > hi) hi = b;
          }
          lmn[j] = lo;
          lmx[j] = hi;
          if (pmp !== null) {
            let m = pmp[c];
            for (let i = c + 1; i < c + PYRAMID_BASE; i++) if (pmp[i] < m) m = pmp[i];
            lmp[j] = m;
          }
        }
        done[k] = target;
      }
    }
    p.built = e;
    return e;
  }
}

/** The whole pyramid in one go. */
export function buildPyramid(values: Values): Pyramid {
  const b = new PyramidBuilder(values);
  b.advance(values.length);
  return b.pyramid;
}

/**
 * The pyramid built in chunks of `chunk` samples, calling `onChunk(pyramid, built)` after each (the overview can draw
 * what is there). A worker that must yield between chunks drives a `PyramidBuilder` itself.
 */
export function buildPyramidChunked(values: Values, chunk: number, onChunk?: (pyramid: Pyramid, built: number) => void): Pyramid {
  const b = new PyramidBuilder(values);
  const step = Math.max(1, Math.floor(chunk));
  while (!b.complete) {
    const built = b.advance(b.pyramid.built + step);
    if (onChunk) onChunk(b.pyramid, built);
  }
  return b.pyramid;
}

/** Bytes the pyramid's levels hold. */
export function pyramidBytes(p: Pyramid): number {
  let bytes = 0;
  for (const lv of p.levels) bytes += lv.min.byteLength + lv.max.byteLength + (lv.minPos ? lv.minPos.byteLength : 0);
  return bytes;
}

const CACHE = new WeakMap<Values, Pyramid>();
const BUILDERS = new WeakMap<Pyramid, PyramidBuilder>();

/**
 * A builder whose pyramid is the cached pyramid of `values` while it is built (P3b2: the data worker advances it in
 * slices after a load and reports `progress { built }`). `getPyramid` completes it in place when a query needs the
 * whole pyramid first, so the work is never done twice. Returns the running builder when there is one, and `null`
 * when the pyramid is already complete.
 */
export function progressiveBuilder(values: Values): PyramidBuilder | null {
  const p = CACHE.get(values);
  if (p && p.n === values.length) {
    if (p.built === p.n) return null;
    const known = BUILDERS.get(p);
    if (known) return known;
  }
  const b = new PyramidBuilder(values);
  CACHE.set(values, b.pyramid);
  BUILDERS.set(b.pyramid, b);
  return b;
}

/** Makes `b` (a builder over `values`) the cached pyramid of `values`, as `progressiveBuilder` would (P4a). */
export function adoptBuilder(values: Values, b: PyramidBuilder): void {
  if (b.source !== values) throw new Error('adoptBuilder: the builder reads another array');
  CACHE.set(values, b.pyramid);
  BUILDERS.set(b.pyramid, b);
}

/** The cached pyramid of `values` as far as it is built, without building anything. */
export function cachedPyramid(values: Values): Pyramid | undefined {
  const p = CACHE.get(values);
  return p && p.n === values.length ? p : undefined;
}

/** The complete pyramid of `values`, built on first use and kept as long as the array lives. */
export function getPyramid(values: Values): Pyramid {
  let p = CACHE.get(values);
  if (p && p.n === values.length && p.built !== p.n) {
    const b = BUILDERS.get(p);
    if (b) {
      b.advance(p.n);
      return p;
    }
  }
  if (!p || p.n !== values.length || p.built !== p.n) {
    p = buildPyramid(values);
    CACHE.set(values, p);
  }
  return p;
}

// ---- Raw min/max of an index range --------------------------------------------------------------------------

let accLo = Infinity;
let accHi = -Infinity;

function scanRaw(v: Values, a: number, b: number): void {
  let lo = accLo;
  let hi = accHi;
  for (let i = a; i <= b; i++) {
    const x = v[i];
    if (x < lo && x > -Infinity) lo = x;
    if (x > hi && x < Infinity) hi = x;
  }
  accLo = lo;
  accHi = hi;
}

/** Folds `v[a..b]` into the accumulators: full buckets of the coarsest level that has one, ragged ends below. */
function accumulate(levels: PyramidLevel[], v: Values, top: number, a: number, b: number): void {
  for (let L = top; L >= 0; L--) {
    const lv = levels[L];
    const s = lv.size;
    const bA = Math.ceil(a / s);
    const bB = Math.floor((b + 1) / s) - 1;
    if (bA > bB) continue;
    if (a < bA * s) accumulate(levels, v, L - 1, a, bA * s - 1);
    const mn = lv.min;
    const mx = lv.max;
    let lo = accLo;
    let hi = accHi;
    for (let k = bA; k <= bB; k++) {
      const x = mn[k];
      const y = mx[k];
      if (x < lo) lo = x;
      if (y > hi) hi = y;
    }
    accLo = lo;
    accHi = hi;
    if ((bB + 1) * s <= b) accumulate(levels, v, L - 1, (bB + 1) * s, b);
    return;
  }
  scanRaw(v, a, b);
}

/**
 * Exact min and max of the finite values `values[a..b]` (both inclusive, clamped to what is built) into `out`; NaN
 * when there is none. A window of any length costs at most about 16 buckets per level plus 14 samples.
 */
export function rangeMinMax(p: Pyramid, values: Values, a: number, b: number, out: MinMax = { min: NaN, max: NaN }): MinMax {
  const i0 = Math.max(0, a);
  const i1 = Math.min(p.built - 1, b);
  accLo = Infinity;
  accHi = -Infinity;
  if (i1 >= i0) accumulate(p.levels, values, p.levels.length - 1, i0, i1);
  if (accLo <= accHi) {
    out.min = accLo;
    out.max = accHi;
  } else {
    out.min = NaN;
    out.max = NaN;
  }
  return out;
}

/**
 * Min and max of the transformed values `values[a..b] · gain + offset` (finite raw values only), mapped from the raw
 * min and max: the map is monotone, so this equals the min and max of a materialised copy; a negative gain swaps them.
 */
export function rangeMinMaxT(p: Pyramid, values: Values, a: number, b: number, t: YTransform, out: MinMax = { min: NaN, max: NaN }): MinMax {
  rangeMinMax(p, values, a, b, out);
  if (out.min === out.min) mapMinMax(out, t);
  return out;
}

/** Maps a raw min/max through `y · gain + offset` in place. */
export function mapMinMax(out: MinMax, t: YTransform): MinMax {
  const lo = out.min * t.gain + t.offset;
  const hi = out.max * t.gain + t.offset;
  if (t.gain >= 0) {
    out.min = lo;
    out.max = hi;
  } else {
    out.min = hi;
    out.max = lo;
  }
  return out;
}

// ---- Smallest positive transformed value ------------------------------------------------------------------

let posBest = Infinity;

function posRaw(v: Values, a: number, b: number, g: number, o: number): void {
  let best = posBest;
  for (let i = a; i <= b; i++) {
    const x = v[i];
    if (x - x !== 0) continue; // NaN, ±Infinity
    const y = x * g + o;
    if (y > 0 && y < best) best = y;
  }
  posBest = best;
}

/** Buckets `k0..k1` of level L: whole buckets above 0 give their transformed min, straddling ones are opened. */
function posBuckets(levels: PyramidLevel[], v: Values, L: number, k0: number, k1: number, g: number, o: number, direct: boolean): void {
  const lv = levels[L];
  const mn = lv.min;
  const mx = lv.max;
  const mp = direct ? lv.minPos : null;
  const s = lv.size;
  for (let k = k0; k <= k1; k++) {
    const lo = mn[k];
    const hi = mx[k];
    if (!(lo <= hi)) continue;
    let tl = lo * g + o;
    let th = hi * g + o;
    if (g < 0) {
      const t = tl;
      tl = th;
      th = t;
    }
    if (!(th > 0) || !(tl < posBest)) continue;
    if (tl > 0) {
      posBest = tl;
      continue;
    }
    if (mp !== null) {
      // gain > 0 and offset 0: positive after the map exactly when positive before, so the stored value answers.
      const m = mp[k];
      if (!(m < Infinity)) continue;
      const y = m * g + o;
      if (y > 0) {
        if (y < posBest) posBest = y;
        continue;
      }
    }
    if (L === 0) posRaw(v, k * s, k * s + s - 1, g, o);
    else posBuckets(levels, v, L - 1, k * PYRAMID_BASE, k * PYRAMID_BASE + PYRAMID_BASE - 1, g, o, direct);
  }
}

function posRange(levels: PyramidLevel[], v: Values, top: number, a: number, b: number, g: number, o: number, direct: boolean): void {
  for (let L = top; L >= 0; L--) {
    const s = levels[L].size;
    const bA = Math.ceil(a / s);
    const bB = Math.floor((b + 1) / s) - 1;
    if (bA > bB) continue;
    if (a < bA * s) posRange(levels, v, L - 1, a, bA * s - 1, g, o, direct);
    posBuckets(levels, v, L, bA, bB, g, o, direct);
    if ((bB + 1) * s <= b) posRange(levels, v, L - 1, (bB + 1) * s, b, g, o, direct);
    return;
  }
  posRaw(v, a, b, g, o);
}

/**
 * Smallest positive value of `values[a..b] · gain + offset` (finite raw values only), NaN when none: exact. Buckets
 * wholly above or below 0 after the map are answered from their min and max; with gain > 0 and offset 0 a bucket
 * crossing 0 is answered by its smallest positive value; otherwise it is opened (in the worst case, data crossing
 * the threshold everywhere, this reads every sample once).
 */
export function minPositive(p: Pyramid, values: Values, a: number, b: number, t: YTransform): number {
  const i0 = Math.max(0, a);
  const i1 = Math.min(p.built - 1, b);
  posBest = Infinity;
  if (i1 >= i0) posRange(p.levels, values, p.levels.length - 1, i0, i1, t.gain, t.offset, t.gain > 0 && t.offset === 0);
  return posBest < Infinity ? posBest : NaN;
}

/** `minPositive` over every sample, cached per (gain, offset) on the complete pyramid (architecture §6). */
export function minPositiveAll(p: Pyramid, values: Values, t: YTransform): number {
  if (p.built !== p.n) return minPositive(p, values, 0, p.n - 1, t);
  const key = `${t.gain}|${t.offset}`;
  const hit = p.posCache.get(key);
  if (hit !== undefined) return hit;
  const r = minPositive(p, values, 0, p.n - 1, t);
  if (p.posCache.size >= 16) p.posCache.clear();
  p.posCache.set(key, r);
  return r;
}
