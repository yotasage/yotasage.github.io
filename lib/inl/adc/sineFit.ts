/**
 * Step K21 (BL402, D24): the amplitude and offset of a histogram test's sine from a sine fit of the codes in time. It
 * needs a record sampled evenly, which the code density test does not; the histogram's own amplitude comes from the end
 * codes. The start is the FFT tool's FFT and its IEEE 1057 four-parameter fit (`lib/dsp/`, called as they are).
 *
 * The test's sine overdrives the ADC, so readings in the end codes say only that the input lay beyond them. The parts of
 * the sine that reach there are left out, chosen by where the fit so far puts the reading (within half a code and
 * `MARGIN` residuals of an end code), not by the code read: with noise, dropping readings by their own code would keep
 * those that fell inwards and pull the amplitude down. `sineFit4` takes records without gaps only, so with readings left
 * out its result is carried on by Gauss–Newton steps of the same four parameters on the kept readings (`keptFit`).
 * At most `FIT_MAX` readings are fitted, the start of the longest unbroken run.
 *
 * Uncertainty: from the residual's mean square over the fitted readings and the normal equations of those readings, the
 * residual (noise, quantisation, the ADC's INL) taken as white.
 */

import { fftReal } from '../../dsp/fft';
import { sineFit4 } from '../../dsp/tone';
import type { Ranges } from './histogram';
import type { AdcSineFit } from './types';

/** Most readings fitted: about 0.1 s of work, and at 2^18 the amplitude's u is under 0.002 LSB for a clean sine. */
export const FIT_MAX = 1 << 18;
/** Fewest readings for a fit, and the readings of the first fit, whose start comes from an FFT. */
const FIT_MIN = 64;
const FIRST = 1 << 14;
/** A fit whose residual is over this share of the sine's own RMS is not of a sine sampled evenly (20 dB). */
const MAX_RESIDUAL = 0.1;
const MARGIN = 4;
const MAX_STEPS = 30;
const STOP = 1e-11;

/** The longest unbroken run of codes in the ranges: [from, to). */
function longestRun(values: ArrayLike<number>, ranges: Ranges): [number, number] {
  let best: [number, number] = [0, 0];
  const starts = ranges ? ranges.starts : [0];
  const ends = ranges ? ranges.ends : [values.length];
  for (let r = 0; r < starts.length; r++) {
    let from = starts[r];
    for (let i = starts[r]; i <= ends[r]; i++) if (i === ends[r] || !Number.isFinite(values[i])) {
      if (i - from > best[1] - best[0]) best = [from, i];
      from = i + 1;
    }
  }
  return best;
}

/** Cycles in the record from the largest line of a Hann-windowed FFT and its larger neighbour; null without one. */
function startCycles(x: Float64Array): number | null {
  const n = x.length;
  let mean = 0;
  for (const v of x) mean += v / n;
  const { re, im } = fftReal(x.map((v, i) => (v - mean) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n))));
  const mag = re.map((v, k) => Math.hypot(v, im[k]));
  let k0 = 1;
  for (let k = 2; k < mag.length - 1; k++) if (mag[k] > mag[k0]) k0 = k;
  if (!(mag[k0] > 0)) return null;
  const up = mag[k0 + 1] >= mag[k0 - 1];
  const r = (up ? mag[k0 + 1] : mag[k0 - 1]) / mag[k0];
  return k0 + ((up ? 1 : -1) * (2 * r - 1)) / (r + 1);
}

/** a·cos + b·sin + c at `cycles` in the record; the kept readings, their residual's sum of squares, (JᵀJ)⁻¹. */
interface Fit {
  a: number;
  b: number;
  c: number;
  cycles: number;
  used: number;
  rss: number;
  inv: number[][];
}

/** The inverse of a small matrix (Gauss–Jordan with pivoting); null when singular. */
function inverse(a: number[][]): number[][] | null {
  const n = a.length;
  const w = a.map((r, i) => [...r, ...r.map((_, j) => (i === j ? 1 : 0))]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(w[r][c]) > Math.abs(w[p][c])) p = r;
    if (!(Math.abs(w[p][c]) > 0)) return null;
    [w[c], w[p]] = [w[p], w[c]];
    const d = w[c][c];
    for (let j = 0; j < 2 * n; j++) w[c][j] /= d;
    for (let r = 0; r < n; r++) if (r !== c) {
      const f = w[r][c];
      if (f) for (let j = 0; j < 2 * n; j++) w[r][j] -= f * w[c][j];
    }
  }
  return w.map((r) => r.slice(n));
}

/** Least squares of the four parameters over the readings not in `out`, from p; null when it does not settle. */
function keptFit(x: Float64Array, out: Uint8Array, p: Pick<Fit, 'a' | 'b' | 'c' | 'cycles'>): Fit | null {
  const n = x.length;
  let { a, b, c, cycles } = p;
  const s = new Float64Array(14);
  for (let step = 0; step < MAX_STEPS; step++) {
    // s: the sums of cos², cos·sin, cos, cos·d, sin², sin, sin·d, 1, d, d², then the residual's products with each.
    s.fill(0);
    let rss = 0;
    const w = (2 * Math.PI * cycles) / n;
    for (let i = 0; i < n; i++) if (!out[i]) {
      const co = Math.cos(w * i);
      const si = Math.sin(w * i);
      const d = (i / n) * (b * co - a * si);
      const r = x[i] - a * co - b * si - c;
      s[0] += co * co; s[1] += co * si; s[2] += co; s[3] += co * d;
      s[4] += si * si; s[5] += si; s[6] += si * d;
      s[7]++; s[8] += d; s[9] += d * d;
      s[10] += r * co; s[11] += r * si; s[12] += r; s[13] += r * d;
      rss += r * r;
    }
    if (s[7] < 8) return null;
    const inv = inverse([[s[0], s[1], s[2], s[3]], [s[1], s[4], s[5], s[6]], [s[2], s[5], s[7], s[8]], [s[3], s[6], s[8], s[9]]]);
    if (!inv) return null;
    const [da, db, dc, dw] = inv.map((row) => row[0] * s[10] + row[1] * s[11] + row[2] * s[12] + row[3] * s[13]);
    if (step > 0 && Math.max(Math.abs(da), Math.abs(db), Math.abs(dc), Math.abs(dw) * Math.hypot(a, b)) <= STOP * Math.hypot(a, b, c)) return { a, b, c, cycles, used: s[7], rss, inv };
    a += da;
    b += db;
    c += dc;
    cycles += dw / (2 * Math.PI);
    if (!Number.isFinite(a + b + c + cycles) || cycles <= 0) return null;
  }
  return null;
}

/** The readings to leave out: where the fit lies within `margin` of the end codes 0 and m − 1. */
function beyond(n: number, f: Fit, m: number, margin: number): Uint8Array {
  const out = new Uint8Array(n);
  const w = (2 * Math.PI * f.cycles) / n;
  for (let i = 0; i < n; i++) {
    const v = f.a * Math.cos(w * i) + f.b * Math.sin(w * i) + f.c;
    if (v < margin || v > m - 1 - margin) out[i] = 1;
  }
  return out;
}

/** The sine fit of a column of codes from `codeMin` with `m` codes: amplitude and offset in codes. */
export function fitCodeSine(values: ArrayLike<number>, ranges: Ranges, codeMin: number, m: number): AdcSineFit {
  const [from, to] = longestRun(values, ranges);
  const n = Math.min(FIT_MAX, to - from);
  const none = (key: 'fit-few' | 'fit-no-sine', params: Record<string, number>): AdcSineFit => ({ kind: 'none', why: { key, params } });
  if (n < FIT_MIN) return none('fit-few', { samples: n, min: FIT_MIN });
  const x = Float64Array.from({ length: n }, (_, i) => values[from + i] - codeMin);
  // The frequency from the start of the record: its fit is close enough to carry on over the whole of it.
  const n0 = Math.min(n, FIRST);
  const head = x.subarray(0, n0);
  const cycles0 = startCycles(head);
  const start = cycles0 !== null && cycles0 >= 0.5 ? sineFit4(head, cycles0) : null;
  // A strongly clipped sine may leave the shared fit at its start, which is close enough to carry on from.
  if (!start) return none('fit-no-sine', { samples: n });
  // First without the end codes' own readings, then twice without the parts of the sine that reach there.
  let fit = keptFit(head, Uint8Array.from(head, (v) => (v <= 0 || v >= m - 1 ? 1 : 0)), { a: start.a, b: start.b, c: start.offset, cycles: start.cycles });
  for (let k = 0; k < 2 && fit; k++) {
    const whole: Fit = k ? fit : { ...fit, cycles: (fit.cycles * n) / n0 };
    fit = keptFit(x, beyond(n, whole, m, 0.5 + MARGIN * Math.sqrt(fit.rss / fit.used)), whole);
  }
  const amplitude = fit ? Math.hypot(fit.a, fit.b) : 0;
  const residual = fit ? Math.sqrt(fit.rss / fit.used) : 0;
  if (!fit || residual > (MAX_RESIDUAL * amplitude) / Math.SQRT2) return none('fit-no-sine', { samples: n });
  const s2 = fit.rss / (fit.used - 4);
  const [ca, cb] = [fit.a / amplitude, fit.b / amplitude];
  const { inv } = fit;
  return {
    kind: 'fit', amplitudeLsb: amplitude, amplitudeU: Math.sqrt(s2 * (ca * ca * inv[0][0] + 2 * ca * cb * inv[0][1] + cb * cb * inv[1][1])),
    centreLsb: fit.c, offsetLsb: fit.c - (m - 1) / 2, offsetU: Math.sqrt(s2 * inv[2][2]), cycles: fit.cycles, cyclesPerSample: fit.cycles / n,
    residualLsb: residual, samples: n, used: fit.used, clipped: n - fit.used, from,
  };
}
