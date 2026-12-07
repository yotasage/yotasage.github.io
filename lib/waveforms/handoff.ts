/**
 * The payload Send to FFT hands from the Plotter (/plotter/main) to the FFT / Spectrum Analyzer (/fft/main), and its
 * sliced build in the plotter's data core (O1d-1, milestones-2.md O1 item 7). Every evenly spaced sample in the range
 * is sent as it is stored (a Float32Array or Float64Array, never a JSON list); samples that are not evenly spaced are
 * resampled to a uniform grid of as many points or at `resampleRate` (linear interpolation, O1d-2); `reduceTo` reduces the result by decimation
 * with an anti-alias filter (lib/waveforms/decimate.ts). The samples never leave the device: they travel by
 * `BroadcastChannel` or IndexedDB (lib/waveforms/fftChannel.ts, handoffStore.ts).
 */

import { MAX_ARRAY_BYTES } from './limits';
import { decimateSteps, decimationPlan } from './decimate';

export const HANDOFF_VERSION = 2;

/**
 * The most samples a payload may carry: the plotter's byte budget (1.5 GiB) at 8 bytes, as the FFT tool keeps its
 * signal in a Float64Array.
 */
export const MAX_HANDOFF_SAMPLES = Math.floor(MAX_ARRAY_BYTES / 8);
/** The fewest samples the FFT tool analyses. */
export const MIN_HANDOFF_SAMPLES = 8;

export type HandoffSamples = Float32Array | Float64Array;

/**
 * How the samples were reduced: not at all (every sample in the range), decimated by `factor` with an anti-alias
 * filter, or resampled to a uniform grid of `from` points (the range's count) and then decimated by `factor` (1: not).
 */
export type HandoffReduction =
  | { kind: 'none' }
  | { kind: 'decimated'; factor: number }
  | { kind: 'resampled'; factor: number };

export interface FftHandoffPayload {
  version: 2;
  createdAt: number;
  sourceLabel: string;
  unit: string;
  /** The rate of `samples` in Hz on a time axis (the X unit converted), else in samples per X unit. */
  sampleRateHz: number;
  samples: HandoffSamples;
  reduction: HandoffReduction;
  /** Samples that were not finite (gaps) and were held at the last finite value. */
  filled: number;
}

export interface FftHandoffResult {
  ok: boolean;
  count: number;
  sampleRateHz: number;
  error?: string;
}

/** What the build gives: the result and, when it is `ok`, the payload. */
export interface FftHandoffBuild extends FftHandoffResult {
  payload?: FftHandoffPayload;
}

/** Seconds per X unit for the time units the payload's rate is converted from (it is in Hz); null for any other. */
export function secondsPerXUnit(xUnit: string): number | null {
  switch (xUnit.toLowerCase()) {
    case 's': return 1;
    case 'ms': return 1e-3;
    case 'us':
    case 'µs': return 1e-6;
    case 'ns': return 1e-9;
    case 'ps': return 1e-12;
    default: return null;
  }
}

/** The samples of one trace to send: `values[i0..i1)` at `xAt(i)`, shown as `values · gain + offset`. */
export interface HandoffSource {
  values: HandoffSamples;
  i0: number;
  i1: number;
  xAt: (i: number) => number;
  /** The axis is stored as start and step (else the samples are resampled to a uniform grid). */
  uniform: boolean;
  gain: number;
  offset: number;
  xUnit: string;
  sourceLabel: string;
  unit: string;
  /** Reduce to at most this many samples by decimation (null or undefined: every sample). */
  reduceTo?: number | null;
  /**
   * An uneven axis only: the rate of the uniform grid in samples per X unit (null or undefined: the range's average
   * rate, as many points as samples); see `resampledCount`.
   */
  resampleRate?: number | null;
  /** Clock for `createdAt` (tests). */
  now?: () => number;
}

/**
 * The points of the uniform grid an uneven axis is resampled to (O1d-2): `n` (the range's samples, its average rate)
 * without a rate, else the grid of `rate` samples per X unit over `span`, at least `MIN_HANDOFF_SAMPLES` and at most
 * `MAX_HANDOFF_SAMPLES`. The data core's plan (`planFromSpan`) and the payload use the same count.
 */
export function resampledCount(n: number, span: number, rate: number | null | undefined): number {
  if (!rate || !(rate > 0) || !Number.isFinite(rate) || !(span > 0) || !Number.isFinite(span)) return n;
  const m = Math.round(span * rate) + 1;
  return m >= MAX_HANDOFF_SAMPLES ? MAX_HANDOFF_SAMPLES : m <= MIN_HANDOFF_SAMPLES ? MIN_HANDOFF_SAMPLES : m;
}

/** Samples copied (and checked finite) per slice (≈ 1–3 ms). */
const COPY = 1 << 18;

const fail = (error: string): FftHandoffBuild => ({ ok: false, count: 0, sampleRateHz: 1, error });

/**
 * The payload of `src`, sliced (a yield every `COPY` samples or `MACS_PER_SLICE` multiply-adds, so the data core
 * answers frames between slices). Evenly spaced samples keep their array type; non-finite ones are held at the last
 * finite value (counted in `filled`).
 */
export function* fftHandoffSteps(src: HandoffSource): Generator<void, FftHandoffBuild> {
  const { values, xAt, uniform, gain, offset } = src;
  const i0 = Math.max(0, src.i0);
  const i1 = Math.min(values.length, src.i1);
  const n = i1 - i0;
  if (n < MIN_HANDOFF_SAMPLES) return fail(n <= 0 ? 'The range holds no samples.' : `The range holds ${n} samples; the FFT needs at least ${MIN_HANDOFF_SAMPLES}.`);
  // The X ends: the first and last finite X of the range.
  let a = i0;
  let b = i1 - 1;
  while (a < b && !Number.isFinite(xAt(a))) a++;
  while (b > a && !Number.isFinite(xAt(b))) b--;
  const x0 = xAt(a);
  const span = xAt(b) - x0;
  if (!(span > 0)) return fail('The range has no extent in X.');
  // An uneven axis goes onto a uniform grid of `m` points (the average rate: m = n, or the rate asked for).
  const m = uniform ? n : resampledCount(n, span, src.resampleRate);
  const plan = decimationPlan(m, src.reduceTo);
  if (plan.out > MAX_HANDOFF_SAMPLES) return fail(`The range holds ${m} samples, more than the FFT Analyzer takes (${MAX_HANDOFF_SAMPLES}); reduce them first.`);
  const plain = gain === 1 && offset === 0;
  const Out = values instanceof Float32Array ? Float32Array : Float64Array;
  const out: HandoffSamples = new Out(m);
  let filled = 0;
  let held = 0;
  let first = -1;
  if (uniform) {
    for (let s = i0; s < i1; s += COPY) {
      const e = Math.min(i1, s + COPY);
      const o = s - i0;
      if (plain) out.set(values.subarray(s, e), o);
      else for (let i = s; i < e; i++) out[i - i0] = values[i] * gain + offset;
      for (let k = o, end = e - i0; k < end; k++) {
        const v = out[k];
        if (v - v === 0) {
          held = v;
          if (first < 0) first = k;
        } else {
          out[k] = held;
          filled++;
        }
      }
      yield;
    }
  } else {
    // Linear interpolation onto m evenly spaced points over the same span (the axis is sorted; an unsorted one is
    // walked as it is, as before O1d).
    let j = i0;
    const step = span / (m - 1);
    for (let s = 0; s < m; s += COPY) {
      const e = Math.min(m, s + COPY);
      for (let k = s; k < e; k++) {
        const t = x0 + k * step;
        while (j + 1 < i1 - 1 && xAt(j + 1) < t) j++;
        const t0 = xAt(j);
        const t1 = xAt(j + 1);
        const y0 = values[j] * gain + offset;
        const y1 = values[j + 1] * gain + offset;
        const al = t1 > t0 ? (t - t0) / (t1 - t0) : 0;
        let v = y0 + (y1 - y0) * (al < 0 ? 0 : al > 1 ? 1 : al);
        if (v - v === 0) {
          held = v;
          if (first < 0) first = k;
        } else {
          v = held;
          filled++;
        }
        out[k] = v;
      }
      yield;
    }
  }
  if (first < 0) return fail('The range holds no finite samples.');
  // Gaps before the first finite value take that value.
  if (first > 0) out.fill(out[first], 0, first);
  const samples = plan.factor === 1 ? out : yield* decimateSteps(out, plan);
  const sec = secondsPerXUnit(src.xUnit) ?? 1;
  const rate = ((m - 1) / span / plan.factor) / sec;
  if (!Number.isFinite(rate) || rate <= 0) return fail('The range gives no finite sample rate.');
  const reduction: HandoffReduction = !uniform ? { kind: 'resampled', factor: plan.factor } : plan.factor > 1 ? { kind: 'decimated', factor: plan.factor } : { kind: 'none' };
  const payload: FftHandoffPayload = {
    version: HANDOFF_VERSION,
    createdAt: (src.now ?? Date.now)(),
    sourceLabel: src.sourceLabel,
    unit: src.unit || 'V',
    sampleRateHz: rate,
    samples,
    reduction,
    filled,
  };
  return { ok: true, count: samples.length, sampleRateHz: rate, payload };
}

/** `fftHandoffSteps` run to the end (tests and the harness). */
export function buildFftHandoff(src: HandoffSource): FftHandoffBuild {
  const g = fftHandoffSteps(src);
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
  }
}
