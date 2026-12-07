/**
 * Decimation with an anti-alias filter (plotter step O1d-1, milestones-2.md O1 item 7), framework-free and sliced:
 * Send to FFT may reduce a long record to at most N samples without folding content above the new Nyquist frequency
 * into the spectrum. The factor is the smallest 7-smooth integer k ≥ n / N, made of stages (largest factors first,
 * the smallest last) so 10 M samples cost about 6 multiply-adds each instead of the ≈ 40 of one long filter.
 *
 * Every stage is a linear-phase windowed-sinc FIR (Kaiser window, `ATTEN_DB` stopband) followed by keeping every m-th
 * sample. With ν the final Nyquist frequency (in cycles per input sample of the whole chain):
 * - the last stage passes 0 … `PASS`·ν (ripple ≈ 0.005 dB) and stops from ν up;
 * - an earlier stage passes the same band and stops from (its output rate − ν), so nothing aliases into 0 … ν, and
 *   what it leaves between is above ν, which the last stage removes.
 * The taps sum to 1 (DC passes exactly) and the record's ends are extended by their first and last sample, so a
 * constant stays constant to the last sample. Output j sits at input index j·k (no delay).
 */

import { MIN_REDUCE_TO } from './handoffBase';

/** The passband edge, as a fraction of the new Nyquist frequency. */
export const PASS = 0.8;
/** The stopband attenuation each stage is designed for (≥ 60 dB with margin for the window formula's spread). */
export const ATTEN_DB = 66;
/** Multiply-adds per slice of `decimateSteps` (≈ 1–3 ms in V8). */
export const MACS_PER_SLICE = 1_500_000;

/** Kaiser's window parameter β for an attenuation of `a` dB. */
function kaiserBeta(a: number): number {
  if (a > 50) return 0.1102 * (a - 8.7);
  if (a >= 21) return 0.5842 * (a - 21) ** 0.4 + 0.07886 * (a - 21);
  return 0;
}

/** The modified Bessel function I0 by its series (converges fast for the β used here). */
function besselI0(x: number): number {
  let sum = 1;
  let term = 1;
  const q = (x * x) / 4;
  for (let k = 1; k < 200; k++) {
    term *= q / (k * k);
    sum += term;
    if (term < sum * 1e-17) break;
  }
  return sum;
}

/**
 * A linear-phase low-pass FIR (odd length) passing 0 … `fp` and stopping from `fs` (both in cycles per sample,
 * 0 < fp < fs ≤ 0.5), windowed sinc with a Kaiser window for `atten` dB; its taps sum to 1.
 */
export function kaiserLowpass(fp: number, fs: number, atten = ATTEN_DB): Float64Array {
  const dw = 2 * Math.PI * (fs - fp);
  let len = Math.ceil((atten - 7.95) / (2.285 * dw)) + 1;
  if (len % 2 === 0) len++;
  len = Math.max(3, len);
  const mid = (len - 1) / 2;
  const fc = (fp + fs) / 2;
  const beta = kaiserBeta(atten);
  const i0b = besselI0(beta);
  const h = new Float64Array(len);
  let sum = 0;
  for (let i = 0; i < len; i++) {
    const t = i - mid;
    const sinc = t === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * t) / (Math.PI * t);
    const r = t / mid;
    const w = besselI0(beta * Math.sqrt(Math.max(0, 1 - r * r))) / i0b;
    h[i] = sinc * w;
    sum += h[i];
  }
  for (let i = 0; i < len; i++) h[i] /= sum;
  return h;
}

/** The smallest integer ≥ x whose prime factors are all ≤ 7. */
export function smoothAtLeast(x: number): number {
  for (let k = Math.max(1, Math.ceil(x)); ; k++) {
    let r = k;
    for (const p of [2, 3, 5, 7]) while (r % p === 0) r /= p;
    if (r === 1) return k;
  }
}

/** The prime factors of a 7-smooth `k`, largest first, with the smallest moved last (the last stage's factor). */
function stageFactors(k: number): number[] {
  const f: number[] = [];
  let r = k;
  for (const p of [7, 5, 3, 2]) while (r % p === 0) {
    f.push(p);
    r /= p;
  }
  return f;
}

/** How a record of `n` samples is reduced to at most `reduceTo`: the factor, its stages and the samples left. */
export interface DecimationPlan {
  factor: number;
  stages: number[];
  out: number;
}

// The smallest number of samples a reduction may ask for: MIN_REDUCE_TO in handoffBase.ts (the page's checks use it, P5c).
export { MIN_REDUCE_TO };

/** The plan for `n` samples and `reduceTo` (none, or not fewer than `n`: factor 1, every sample kept). */
export function decimationPlan(n: number, reduceTo?: number | null): DecimationPlan {
  if (!reduceTo || !Number.isFinite(reduceTo) || reduceTo >= n || n < 2) return { factor: 1, stages: [], out: n };
  const target = Math.max(MIN_REDUCE_TO, Math.floor(reduceTo));
  if (target >= n) return { factor: 1, stages: [], out: n };
  const factor = smoothAtLeast(n / target);
  const stages = stageFactors(factor);
  let out = n;
  for (const m of stages) out = Math.ceil(out / m);
  return { factor, stages, out };
}

/** One stage's filter: `m` the factor, `rate` its input rate and `nu` the final Nyquist, both per input sample of the chain. */
export function stageFilter(m: number, rate: number, nu: number, last: boolean): Float64Array {
  const fp = (PASS * nu) / rate;
  const fs = last ? nu / rate : 1 / m - nu / rate;
  return kaiserLowpass(fp, Math.min(0.5, fs));
}

type Samples = Float32Array | Float64Array;

/**
 * O3c: the work of a decimation in multiply-adds of its folded filters (each output sample (len + 1) / 2), as
 * `decimateSteps` ticks it: the share of a send's preparation (handoff.ts).
 */
export function decimationWork(n: number, plan: DecimationPlan): number {
  if (plan.factor === 1) return 0;
  const nu = 1 / (2 * plan.factor);
  let rate = 1;
  let len = n;
  let work = 0;
  for (let k = 0; k < plan.stages.length; k++) {
    const m = plan.stages[k];
    const h = stageFilter(m, rate, nu, k === plan.stages.length - 1);
    len = Math.ceil(len / m);
    work += len * ((h.length + 1) >> 1);
    rate /= m;
  }
  return work;
}

/** One stage: `x` filtered by the symmetric odd-length `h` and every `m`-th sample kept (ends held), sliced. */
function* stageSteps(x: Samples, h: Float64Array, m: number, tick?: (work: number) => void): Generator<void, Float64Array> {
  const n = x.length;
  const len = h.length;
  const mid = (len - 1) >> 1;
  const outN = Math.ceil(n / m);
  const y = new Float64Array(outN);
  const last = n - 1;
  const perSlice = Math.max(1, Math.floor(MACS_PER_SLICE / len));
  for (let s = 0; s < outN; s += perSlice) {
    const e = Math.min(outN, s + perSlice);
    for (let j = s; j < e; j++) {
      const a = j * m - mid;
      let acc = 0;
      if (a >= 0 && a + len - 1 <= last) {
        // Folded: h is symmetric, so pairs share a tap.
        let lo = a;
        let hi = a + len - 1;
        for (let t = 0; t < mid; t++, lo++, hi--) acc += h[t] * (x[lo] + x[hi]);
        acc += h[mid] * x[a + mid];
      } else {
        for (let t = 0; t < len; t++) {
          const i = a + t;
          acc += h[t] * x[i < 0 ? 0 : i > last ? last : i];
        }
      }
      y[j] = acc;
    }
    tick?.((e - s) * (mid + 1));
    if (e < outN) yield;
  }
  return y;
}

/**
 * `x` decimated by the plan's stages (a copy into a Float64Array when the factor is 1), yielding between slices; `tick`
 * hears each slice's multiply-adds (`decimationWork` in all, O3c).
 */
export function* decimateSteps(x: Samples, plan: DecimationPlan, tick?: (work: number) => void): Generator<void, Float64Array> {
  if (plan.factor === 1) return Float64Array.from(x);
  const nu = 1 / (2 * plan.factor);
  let cur: Samples = x;
  let rate = 1;
  for (let k = 0; k < plan.stages.length; k++) {
    const m = plan.stages[k];
    const h = stageFilter(m, rate, nu, k === plan.stages.length - 1);
    cur = yield* stageSteps(cur, h, m, tick);
    rate /= m;
    yield;
  }
  return cur as Float64Array;
}

/** `decimateSteps` run to the end. */
export function decimate(x: Samples, plan: DecimationPlan): Float64Array {
  const g = decimateSteps(x, plan);
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
  }
}

/** The amplitude response (dB) of the whole chain at `f` cycles per input sample, from each stage's taps. */
export function chainResponseDb(plan: DecimationPlan, f: number): number {
  if (plan.factor === 1) return 0;
  const nu = 1 / (2 * plan.factor);
  let rate = 1;
  let db = 0;
  for (let k = 0; k < plan.stages.length; k++) {
    const m = plan.stages[k];
    const h = stageFilter(m, rate, nu, k === plan.stages.length - 1);
    const fr = f / rate;
    const mid = (h.length - 1) / 2;
    let re = 0;
    for (let i = 0; i < h.length; i++) re += h[i] * Math.cos(2 * Math.PI * fr * (i - mid));
    db += 20 * Math.log10(Math.max(1e-300, Math.abs(re)));
    rate /= m;
  }
  return db;
}
