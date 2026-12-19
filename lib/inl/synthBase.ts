/**
 * The small pure core of synth.ts (step T1b of docs/inl-dnl/milestones-6.md): the seeded uniform and normal sources, a
 * DAC's levels from bit weights with errors, and the INL and DNL of a level table straight from the definitions. Split
 * out so the theory's figures (lib/inl/theory/) import these without the synthetic logs; synth.ts re-exports them.
 */

/** sfc32 seeded through splitmix32: uniform numbers in [0, 1). */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  const split = () => {
    s = (s + 0x9e3779b9) >>> 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
    return (z ^ (z >>> 16)) >>> 0;
  };
  let a = split();
  let b = split();
  let c = split();
  let d = split();
  return () => {
    const t = (((a + b) >>> 0) + d) >>> 0;
    d = (d + 1) >>> 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) >>> 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) >>> 0;
    return t / 4294967296;
  };
}

/** Standard normal numbers from a uniform source (Box–Muller, both values used). */
export function normal(r: () => number): () => number {
  let spare = NaN;
  return () => {
    if (spare === spare) {
      const v = spare;
      spare = NaN;
      return v;
    }
    const u = 1 - r();
    const a = 2 * Math.PI * r();
    const m = Math.sqrt(-2 * Math.log(u));
    spare = m * Math.sin(a);
    return m * Math.cos(a);
  };
}

/** A DAC's levels: code k = zero + k·lsb + the errors of its set bits + a random error + tweaks. */
export interface DacSpec {
  codes: number;
  zeroV: number;
  lsbV: number;
  /** Error of each bit's weight, bit 0 = the LSB (V). */
  bitErrorsV?: number[];
  /** σ of an independent error per code, in LSB. */
  randomLsb?: number;
  seed?: number;
  /** Added to single codes (a non-monotonic code). */
  tweaks?: Array<{ code: number; deltaV: number }>;
  /** K6b: a segmented DAC, its top `thermometerMsbs` bits as 2^s − 1 equal unary segments of 2^(bits − s) codes each;
   *  segment j (0-based, switched on from code (j + 1)·2^(bits − s)) adds `segmentErrorsV[j]`. */
  thermometerMsbs?: number;
  segmentErrorsV?: number[];
}

/** Segments on at code k of a DAC with `codes` codes and `msbs` thermometer bits (0 without segments). */
export function segmentsOn(k: number, codes: number, msbs: number): number {
  if (!(msbs > 0)) return 0;
  const low = Math.round(Math.log2(codes)) - msbs;
  return k >> low;
}

export function dacLevels(spec: DacSpec): Float64Array {
  const out = new Float64Array(spec.codes);
  const g = normal(rng(spec.seed ?? 1));
  const be = spec.bitErrorsV ?? [];
  for (let k = 0; k < spec.codes; k++) {
    let v = spec.zeroV + k * spec.lsbV;
    for (let b = 0; b < be.length; b++) if ((k >> b) & 1) v += be[b];
    const on = segmentsOn(k, spec.codes, spec.thermometerMsbs ?? 0);
    for (let j = 0; j < on; j++) v += spec.segmentErrorsV?.[j] ?? 0;
    if (spec.randomLsb) v += spec.randomLsb * spec.lsbV * g();
    out[k] = v;
  }
  for (const t of spec.tweaks ?? []) if (t.code >= 0 && t.code < spec.codes) out[t.code] += t.deltaV;
  return out;
}

/** The INL and DNL of a level table by IEEE 1241's terminal (end-point) and independent (least-squares) lines (D10). */
export interface LinearityTruth {
  /** End-point line: lsb = (L[N−1] − L[0]) / (N − 1), offset = L[0]. */
  lsb: number;
  offset: number;
  /** dnl[k] = (L[k] − L[k−1]) / lsb − 1 for k ≥ 1; dnl[0] = 0. */
  dnl: Float64Array;
  /** inl[k] = (L[k] − (offset + k·lsb)) / lsb. */
  inl: Float64Array;
  /** Least-squares line L ≈ bestOffset + k·bestLsb and the INL against it, in its LSB. */
  bestLsb: number;
  bestOffset: number;
  inlBest: Float64Array;
  /** [code, value] of the largest |DNL| and |INL| (end-point). */
  maxDnl: [number, number];
  maxInl: [number, number];
  /** √(mean of DNL² over the N − 1 steps) (IEEE 1241 eq. 45). */
  rmsDnl: number;
  /** Codes k whose step L[k] − L[k−1] goes against the line's direction. */
  nonMonotonicAt: number[];
}

export function linearityTruth(levels: ArrayLike<number>): LinearityTruth {
  const n = levels.length;
  const lsb = n > 1 ? (levels[n - 1] - levels[0]) / (n - 1) : NaN;
  const offset = levels[0];
  const dnl = new Float64Array(n);
  const inl = new Float64Array(n);
  let maxDnl: [number, number] = [0, 0];
  let maxInl: [number, number] = [0, 0];
  let s2 = 0;
  const bad: number[] = [];
  for (let k = 0; k < n; k++) {
    inl[k] = (levels[k] - (offset + k * lsb)) / lsb;
    if (Math.abs(inl[k]) > Math.abs(maxInl[1])) maxInl = [k, inl[k]];
    if (k === 0) continue;
    const step = levels[k] - levels[k - 1];
    dnl[k] = step / lsb - 1;
    s2 += dnl[k] * dnl[k];
    if (Math.abs(dnl[k]) > Math.abs(maxDnl[1])) maxDnl = [k, dnl[k]];
    if (step * lsb <= 0) bad.push(k);
  }
  let sk = 0;
  let sv = 0;
  for (let k = 0; k < n; k++) {
    sk += k;
    sv += levels[k];
  }
  const mk = sk / n;
  const mv = sv / n;
  let skk = 0;
  let skv = 0;
  for (let k = 0; k < n; k++) {
    skk += (k - mk) * (k - mk);
    skv += (k - mk) * (levels[k] - mv);
  }
  const bestLsb = skv / skk;
  const bestOffset = mv - bestLsb * mk;
  const inlBest = new Float64Array(n);
  for (let k = 0; k < n; k++) inlBest[k] = (levels[k] - (bestOffset + k * bestLsb)) / bestLsb;
  return { lsb, offset, dnl, inl, bestLsb, bestOffset, inlBest, maxDnl, maxInl, rmsDnl: n > 1 ? Math.sqrt(s2 / (n - 1)) : 0, nonMonotonicAt: bad };
}
