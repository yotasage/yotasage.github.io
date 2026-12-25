/**
 * N4a: cross-correlation for aligning two captures and for the formula function `xcorr(a, b)` (docs/plotter/notes-N4.md).
 *
 * The figure is the normalized cross-correlation ρ(τ): for each lag τ the Pearson correlation of the pairs
 * (a(t), b(t + τ)) over the samples where both exist, so a peak at τ > 0 means b lags a by τ, and moving b by −τ (its X
 * offset plus `shift = −τ`) puts it on a. The raw sums Σ a·b come from one zero-padded FFT of the packed pair a + i·b
 * and one inverse FFT (lib/dsp/fft.ts `fftSmoothSl`, in steps), sized so no lag in the range wraps; the per-lag means and energies come from
 * prefix sums, so every lag is an exact Pearson coefficient, 1 for a signal with itself at τ = 0. The peak's lag is
 * refined to a fraction of a sample by the parabola through the peak and its two neighbours.
 *
 * Alignment (`alignXcorrSl`): the reference's samples in the range set the grid (its own samples when its axis is
 * uniform; a uniform grid of as many points over the range when not). The other trace is read over the range widened
 * by the maximum lag on each side, so every lag compares the whole reference window with real samples (no triangle
 * bias towards small lags), and resampled onto that grid by linear interpolation; when its rate is higher than the
 * grid's, it is first decimated by the smallest 7-smooth factor k ≥ the rate ratio with the Send to FFT's anti-alias
 * chain (lib/waveforms/decimate.ts, 66 dB, zero phase), so nothing above the grid's Nyquist frequency folds in.
 * Caps: the reference window is at most `XCORR_MAX_SAMPLES` (2^20) grid points (more: decimated by the smallest
 * 7-smooth factor that fits), and the maximum lag at most the window, so the FFT is at most 2^22 points (64 MB of
 * float64 workspace, about half a second): a finer grid would not make the alignment better (the lag resolution is
 * already a millionth of the range) but would grow time and memory without bound.
 */

import { decimateSteps, MACS_PER_SLICE, smoothAtLeast, stageFilter } from '../waveforms/decimate';
import { fftSmoothSl, fftSmoothSlSteps, nextPow2 } from '../dsp/fft';
import { FormulaError } from './formulaError';
import type { Samples, Times } from './measurements';
import { reportProgress, sliceStep, type Sl } from './worker/sliced';

/** The most grid points of a correlation's reference window (see the file's comment). */
export const XCORR_MAX_SAMPLES = 1 << 20;
/** Sample times whose largest deviation from a straight line is at most this share of the step count as uniform. */
export const UNIFORM_TOLERANCE = 1e-3;
/** The rate ratio above which the other trace is decimated before it is interpolated. */
const DECIMATE_ABOVE = 1.001;

/** Counts the steps of a computation and reports its share done against an estimate (never past 98 % before the end). */
export class Ticks {
  private n = 0;
  constructor(private readonly total: number, private readonly from = 0, private readonly to = 1) {}
  readonly tick = (): void => {
    this.n++;
    reportProgress(this.from + (this.to - this.from) * Math.min(0.98, this.n / Math.max(1, this.total)));
  };
}

/** Runs `g`, calling `tick` before each of its yields. */
export function* ticked<T>(g: Generator<void, T, void>, tick: () => void): Sl<T> {
  for (;;) {
    const s = g.next();
    if (s.done) return s.value;
    tick();
    yield;
  }
}

const tOf = (x: Times, i: number): number => (x instanceof Float64Array ? x[i] : x.t0 + i * x.dt + x.off);

/** The first index whose time is ≥ t (ascending times). */
function lowerBound(x: Times, n: number, t: number): number {
  if (!(x instanceof Float64Array)) {
    if (!(x.dt > 0)) return 0;
    const i = Math.ceil((t - x.t0 - x.off) / x.dt - 1e-9);
    return Math.max(0, Math.min(n, i));
  }
  let lo = 0;
  let hi = n;
  while (lo < hi) {
    const m = (lo + hi) >>> 1;
    if (x[m] < t) lo = m + 1;
    else hi = m;
  }
  return lo;
}

/** The first index whose time is > t (ascending times). */
function upperBound(x: Times, n: number, t: number): number {
  if (!(x instanceof Float64Array)) {
    if (!(x.dt > 0)) return n;
    const i = Math.floor((t - x.t0 - x.off) / x.dt + 1e-9) + 1;
    return Math.max(0, Math.min(n, i));
  }
  let lo = 0;
  let hi = n;
  while (lo < hi) {
    const m = (lo + hi) >>> 1;
    if (x[m] <= t) lo = m + 1;
    else hi = m;
  }
  return lo;
}

/** The samples of a trace with times in [lo, hi]: indices [i0, i1). */
export interface Win {
  x: Times;
  y: Samples;
  i0: number;
  i1: number;
}

export function windowOf(x: Times, y: Samples, lo: number, hi: number): Win {
  const n = Math.min(x.length, y.length);
  return { x, y, i0: lowerBound(x, n, lo), i1: Math.max(lowerBound(x, n, lo), upperBound(x, n, hi)) };
}

/** True when the times are ascending, checking every sample of the window (array axes only; uniform axes are). */
export function* ascendingSl(w: Win, tick: () => void): Sl<boolean> {
  const x = w.x;
  if (!(x instanceof Float64Array)) return x.dt > 0;
  const st = sliceStep();
  for (let s = w.i0 + 1; s < w.i1; s += st) {
    const e = Math.min(w.i1, s + st);
    for (let i = s; i < e; i++) if (!(x[i] > x[i - 1])) return false;
    if (e < w.i1) {
      tick();
      yield;
    }
  }
  return true;
}

/** The window's step when its times are uniform within `UNIFORM_TOLERANCE` of a step, else null (one pass for an array axis). */
export function* uniformStepSl(w: Win, tick: () => void): Sl<number | null> {
  const x = w.x;
  const n = w.i1 - w.i0;
  if (!(x instanceof Float64Array)) return x.dt > 0 ? x.dt : null;
  if (n < 2) return null;
  const t0 = x[w.i0];
  const dt = (x[w.i1 - 1] - t0) / (n - 1);
  if (!(dt > 0) || !Number.isFinite(dt)) return null;
  const tol = UNIFORM_TOLERANCE * dt;
  const st = sliceStep();
  for (let s = w.i0; s < w.i1; s += st) {
    const e = Math.min(w.i1, s + st);
    for (let i = s; i < e; i++) if (!(Math.abs(x[i] - (t0 + (i - w.i0) * dt)) <= tol)) return null;
    if (e < w.i1) {
      tick();
      yield;
    }
  }
  return dt;
}

/** The window's samples as float64, a non-finite sample replaced by the one before it (the first ones by the first finite one). */
export function* cleanCopySl(y: Samples, i0: number, i1: number, tick: () => void): Sl<Float64Array> {
  const n = Math.max(0, i1 - i0);
  const out = new Float64Array(n);
  const st = sliceStep();
  let last = Number.NaN;
  let lead = 0;
  for (let s = 0; s < n; s += st) {
    const e = Math.min(n, s + st);
    for (let i = s; i < e; i++) {
      const v = y[i0 + i];
      if (Number.isFinite(v)) last = v;
      else if (last !== last) lead++;
      out[i] = last;
    }
    if (e < n) {
      tick();
      yield;
    }
  }
  const first = lead < n ? out[lead] : 0;
  for (let i = 0; i < lead; i++) out[i] = first;
  return out;
}

/** Estimated steps of `decimateSteps` on `n` samples by `k` (its slices of `MACS_PER_SLICE` multiply-adds and one per stage). */
function decimationSteps(n: number, k: number): number {
  if (k <= 1) return 0;
  const f = stagesOf(k);
  const nu = 1 / (2 * k);
  let rate = 1;
  let len = n;
  let steps = 0;
  for (let s = 0; s < f.length; s++) {
    const taps = stageFilter(f[s], rate, nu, s === f.length - 1).length;
    len = Math.ceil(len / f[s]);
    steps += Math.ceil((len * taps) / MACS_PER_SLICE) + 1;
    rate /= f[s];
  }
  return steps;
}

/** The prime factors of a 7-smooth k, largest first (decimate.ts's stage order). */
function stagesOf(k: number): number[] {
  const f: number[] = [];
  let r = k;
  for (const p of [7, 5, 3, 2]) while (r % p === 0) {
    f.push(p);
    r /= p;
  }
  return f;
}

/** `y` decimated by `k` (decimate.ts's chain; output j at input j·k). */
function* decimatedSl(y: Float64Array, k: number, tick: () => void): Sl<Float64Array> {
  if (k <= 1) return y;
  let out = y.length;
  const stages = stagesOf(k);
  for (const m of stages) out = Math.ceil(out / m);
  return yield* ticked(decimateSteps(y, { factor: k, stages, out }), tick);
}

/** Values on a uniform grid; only [vLo, vHi) lies within the source's samples (0 elsewhere). */
export interface OnGrid {
  y: Float64Array;
  vLo: number;
  vHi: number;
}

/** Linear interpolation of a uniform source (value i at s0 + i·sd) at g0 + j·gd, j < count. */
function* fromUniformSl(src: Float64Array, s0: number, sd: number, g0: number, gd: number, count: number, tick: () => void): Sl<OnGrid> {
  const out = new Float64Array(count);
  const ns = src.length;
  let vLo = count;
  let vHi = 0;
  const st = sliceStep();
  const eps = 1e-9;
  for (let s = 0; s < count; s += st) {
    const e = Math.min(count, s + st);
    for (let j = s; j < e; j++) {
      const u = (g0 + j * gd - s0) / sd;
      if (!(u >= -eps && u <= ns - 1 + eps)) continue;
      let i = Math.floor(u);
      if (i < 0) i = 0;
      if (i > ns - 2) i = Math.max(0, ns - 2);
      const f = ns > 1 ? u - i : 0;
      const a = src[i];
      out[j] = f === 0 || ns === 1 ? a : a + (src[i + 1] - a) * f;
      if (j < vLo) vLo = j;
      vHi = j + 1;
    }
    if (e < count) {
      tick();
      yield;
    }
  }
  return { y: out, vLo: Math.min(vLo, vHi), vHi };
}

/** Linear interpolation of a source with its own ascending times `xs` at g0 + j·gd, j < count. */
function* fromTimesSl(xs: Float64Array, src: Float64Array, g0: number, gd: number, count: number, tick: () => void): Sl<OnGrid> {
  const out = new Float64Array(count);
  const ns = src.length;
  let vLo = count;
  let vHi = 0;
  const st = sliceStep();
  let i = 0;
  for (let s = 0; s < count; s += st) {
    const e = Math.min(count, s + st);
    for (let j = s; j < e; j++) {
      const t = g0 + j * gd;
      if (ns === 0 || t < xs[0] || t > xs[ns - 1]) continue;
      while (i + 2 < ns && xs[i + 1] < t) i++;
      const x0 = xs[i];
      const x1 = ns > 1 ? xs[i + 1] : x0;
      const a = src[i];
      out[j] = ns > 1 && x1 > x0 ? a + (src[i + 1] - a) * ((t - x0) / (x1 - x0)) : a;
      if (j < vLo) vLo = j;
      vHi = j + 1;
    }
    if (e < count) {
      tick();
      yield;
    }
  }
  return { y: out, vLo: Math.min(vLo, vHi), vHi };
}

/** The window's own times as a float64 array (array axes only). */
function timesSub(w: Win): Float64Array {
  return (w.x as Float64Array).subarray(w.i0, w.i1);
}

// ---- The normalized cross-correlation ------------------------------------------------------------------------------

/** Pairs (a[i], b[i + k]) for kMin ≤ k ≤ kMax, b's samples only in [bLo, bHi); a lag with fewer than `minOverlap` pairs is NaN. */
export interface NccInput {
  a: Float64Array;
  b: Float64Array;
  bLo: number;
  bHi: number;
  kMin: number;
  kMax: number;
  minOverlap: number;
}

/** Points of FFT work per step (butterfly points and copies; a cos and sin made count two): about 1–3 ms at 2^21 points. */
function fftWork(): number {
  return 4 * sliceStep();
}

/** The FFT size `nccSl` uses: no lag of the range wraps. */
export function nccSize(na: number, nb: number, kMin: number, kMax: number): number {
  return nextPow2(Math.max(2, na + Math.max(0, kMax), nb + Math.max(0, -kMin)));
}

/** Estimated steps of `nccSl` (for progress). */
export function nccSteps(na: number, nb: number, kMin: number, kMax: number): number {
  const st = sliceStep();
  const m = nccSize(na, nb, kMin, kMax);
  return 4 + Math.ceil((2 * m - na - nb) / st) + Math.ceil(Math.max(na, nb) / st) + Math.ceil(na / st) + Math.ceil(nb / st) + fftSmoothSlSteps(m, fftWork()) + Math.ceil(m / 2 / st) + fftSmoothSlSteps(m, fftWork(), true) + Math.ceil((kMax - kMin + 1) / st);
}

/** ρ(k) for k = kMin … kMax (index k − kMin), as the file's comment defines it. */
export function* nccSl(inp: NccInput, tick: () => void): Sl<Float64Array> {
  const { a, b, kMin, kMax } = inp;
  const na = a.length;
  const nb = b.length;
  const bLo = Math.max(0, Math.min(nb, inp.bLo));
  const bHi = Math.max(bLo, Math.min(nb, inp.bHi));
  const st = sliceStep();
  const m = nccSize(na, nb, kMin, kMax);
  // Each large array in a step of its own, and the padding the values do not fill written in steps: the system maps a
  // new array's pages at their first write, which the FFT's bit reversal would otherwise do for thousands of pages in
  // one step (17 ms measured on 2^21 points).
  const re = new Float64Array(m);
  tick();
  yield;
  const im = new Float64Array(m);
  tick();
  yield;
  for (let s = na; s < m; s += st) {
    re.fill(0, s, Math.min(m, s + st));
    tick();
    yield;
  }
  for (let s = nb; s < m; s += st) {
    im.fill(0, s, Math.min(m, s + st));
    tick();
    yield;
  }
  // Means (a over all, b over its samples), then the centred values packed as re + i·im.
  let sa = 0;
  let sb = 0;
  for (let s = 0; s < Math.max(na, nb); s += st) {
    const e = Math.min(Math.max(na, nb), s + st);
    for (let i = s; i < Math.min(e, na); i++) sa += a[i];
    for (let i = Math.max(s, bLo); i < Math.min(e, bHi); i++) sb += b[i];
    tick();
    yield;
  }
  const ma = na > 0 ? sa / na : 0;
  const mb = bHi > bLo ? sb / (bHi - bLo) : 0;
  const pa = new Float64Array(na + 1);
  const paa = new Float64Array(na + 1);
  tick();
  yield;
  const pb = new Float64Array(nb + 1);
  const pbb = new Float64Array(nb + 1);
  tick();
  yield;
  for (let s = 0; s < na; s += st) {
    const e = Math.min(na, s + st);
    for (let i = s; i < e; i++) {
      const v = a[i] - ma;
      re[i] = v;
      pa[i + 1] = pa[i] + v;
      paa[i + 1] = paa[i] + v * v;
    }
    tick();
    yield;
  }
  for (let s = 0; s < nb; s += st) {
    const e = Math.min(nb, s + st);
    for (let i = s; i < e; i++) {
      const v = i >= bLo && i < bHi ? b[i] - mb : 0;
      im[i] = v;
      pb[i + 1] = pb[i] + v;
      pbb[i + 1] = pbb[i] + v * v;
    }
    tick();
    yield;
  }
  yield* fftSmoothSl(re, im, false, fftWork(), tick);
  // Z = A + iB with A, B the spectra of the real a and b: A_q = (Z_q + conj Z_−q)/2, B_q = (Z_q − conj Z_−q)/(2i);
  // R_q = conj(A_q)·B_q and R_−q = conj(R_q), written over Z for the inverse.
  const half = m >>> 1;
  for (let s = 0; s <= half; s += st) {
    const e = Math.min(half + 1, s + st);
    for (let q = s; q < e; q++) {
      const r = (m - q) & (m - 1);
      const pr = re[q];
      const pi = im[q];
      const qr = re[r];
      const qi = -im[r];
      const ar = 0.5 * (pr + qr);
      const ai = 0.5 * (pi + qi);
      // (P − Q)/(2i) = (dI − i·dR)/2 with d = P − Q.
      const br = 0.5 * (pi - qi);
      const bi = -0.5 * (pr - qr);
      const rr = ar * br + ai * bi;
      const ri = ar * bi - ai * br;
      re[q] = rr;
      im[q] = ri;
      re[r] = rr;
      im[r] = -ri;
    }
    if (e <= half) {
      tick();
      yield;
    }
  }
  yield* fftSmoothSl(re, im, true, fftWork(), tick);
  const out = new Float64Array(Math.max(0, kMax - kMin + 1));
  const min = Math.max(2, inp.minOverlap);
  for (let s = 0; s < out.length; s += st) {
    const e = Math.min(out.length, s + st);
    for (let o = s; o < e; o++) {
      const k = kMin + o;
      const i0 = Math.max(0, bLo - k);
      const i1 = Math.min(na, bHi - k);
      const cnt = i1 - i0;
      if (cnt < min) {
        out[o] = Number.NaN;
        continue;
      }
      const xa = pa[i1] - pa[i0];
      const xaa = paa[i1] - paa[i0];
      const xb = pb[i1 + k] - pb[i0 + k];
      const xbb = pbb[i1 + k] - pbb[i0 + k];
      const xab = re[k & (m - 1)];
      const va = xaa - (xa * xa) / cnt;
      const vb = xbb - (xb * xb) / cnt;
      const den = Math.sqrt(va * vb);
      out[o] = den > 0 ? (xab - (xa * xb) / cnt) / den : Number.NaN;
    }
    tick();
    yield;
  }
  return out;
}

/** The largest finite value, its index and the parabola's vertex offset (−0.5…0.5) through it and its neighbours. */
export interface Peak {
  i: number;
  frac: number;
  value: number;
  /** The peak is the first or last finite value (the true one may lie beyond the range). */
  atLimit: boolean;
}

export function peakOf(r: Float64Array): Peak | null {
  let best = -1;
  let bv = -Infinity;
  let first = -1;
  let last = -1;
  for (let i = 0; i < r.length; i++) {
    const v = r[i];
    if (v !== v) continue;
    if (first < 0) first = i;
    last = i;
    if (v > bv) {
      bv = v;
      best = i;
    }
  }
  if (best < 0) return null;
  let frac = 0;
  const l = best > 0 ? r[best - 1] : Number.NaN;
  const h = best + 1 < r.length ? r[best + 1] : Number.NaN;
  if (l === l && h === h) {
    const d = l - 2 * bv + h;
    if (d < 0) frac = Math.max(-0.5, Math.min(0.5, (0.5 * (l - h)) / d));
  }
  return { i: best, frac, value: bv, atLimit: best === first || best === last };
}

// ---- Align by cross-correlation -----------------------------------------------------------------------------------

export interface AlignXcorrOptions {
  /** The range compared (the reference's samples in it); open ends: the reference's record. */
  lo?: number;
  hi?: number;
  /** The largest lag searched, in X units; absent or null: half the range. */
  maxLag?: number | null;
}

export type AlignFailure = 'tooShort' | 'unsorted' | 'flat' | 'noOverlap' | 'noEdge' | 'noRefEdge';

export interface AlignXcorrResult {
  /** What to add to the aligned trace's X offset (−lag); null when the alignment failed (`reason`). */
  shift: number | null;
  /** τ of the peak: the aligned trace lags the reference by τ. */
  lag: number | null;
  /** Pearson ρ at the peak's sample (1: the same shape; below about 0.5 the match is doubtful). */
  coefficient: number | null;
  /** The peak is at the end of the lag range: the true delay may be larger than `maxLag`. */
  atLimit: boolean;
  /** Grid points of the reference window, the grid's step and the lag range used (X units). */
  samples: number;
  dt: number;
  maxLag: number;
  /** Decimation factors used before the correlation (1: none). */
  decimation: { ref: number; other: number };
  reason: AlignFailure | null;
}

function failXcorr(reason: AlignFailure, samples = 0, dt = 0, maxLag = 0): AlignXcorrResult {
  return { shift: null, lag: null, coefficient: null, atLimit: false, samples, dt, maxLag, decimation: { ref: 1, other: 1 }, reason };
}

/** A trace's times and samples as a job reads them (`timesOf`, `samplesOf`: the display X with its offset). */
export interface TraceSamples {
  x: Times;
  y: Samples;
}

/**
 * The shift that puts `other` on `ref` by the peak of their normalized cross-correlation over the range (the file's
 * comment). Times are the display X (offsets included), so the shift is added to `other`'s current X offset.
 */
export function* alignXcorrSl(ref: TraceSamples, other: TraceSamples, opts: AlignXcorrOptions): Sl<AlignXcorrResult> {
  const nr = Math.min(ref.x.length, ref.y.length);
  const no = Math.min(other.x.length, other.y.length);
  if (nr < 4 || no < 4) return failXcorr('tooShort');
  const lo = opts.lo ?? tOf(ref.x, 0);
  const hi = opts.hi ?? tOf(ref.x, nr - 1);
  const rw = windowOf(ref.x, ref.y, lo, hi);
  const n = rw.i1 - rw.i0;
  if (n < 8) return failXcorr('tooShort', n);
  const st = sliceStep();
  // The first part (5 %): the reference's axis (an array axis is read twice).
  const pre = new Ticks(2 * Math.ceil(n / st), 0, 0.05);
  if (!(yield* ascendingSl(rw, pre.tick))) return failXcorr('unsorted', n);
  const rdt = yield* uniformStepSl(rw, pre.tick);
  reportProgress(0.05);

  // The grid.
  const kr = rdt !== null && n > XCORR_MAX_SAMPLES ? smoothAtLeast(n / XCORR_MAX_SAMPLES) : 1;
  const count = rdt !== null ? Math.ceil(n / kr) : Math.min(n, XCORR_MAX_SAMPLES);
  const g0 = tOf(ref.x, rw.i0);
  const gdt = rdt !== null ? rdt * kr : (tOf(ref.x, rw.i1 - 1) - g0) / (count - 1);
  if (!(gdt > 0)) return failXcorr('tooShort', n);
  const wantLag = opts.maxLag !== undefined && opts.maxLag !== null && Number.isFinite(opts.maxLag) && opts.maxLag > 0 ? opts.maxLag : 0.5 * (count - 1) * gdt;
  const L = Math.max(1, Math.min(count, Math.round(wantLag / gdt)));
  const nb = count + 2 * L;
  const b0 = g0 - L * gdt;
  // The other trace over the widened range, with room for the anti-alias filter's reach (its step judged from its
  // record's ends first, then checked over the samples read).
  const dtGuess = (tOf(other.x, no - 1) - tOf(other.x, 0)) / (no - 1);
  const kOf = (d: number | null) => (d !== null && d > 0 && gdt / d > DECIMATE_ABOVE ? smoothAtLeast(gdt / d) : 1);
  const kGuess = kOf(dtGuess);
  const pad = dtGuess > 0 ? 64 * kGuess * dtGuess : 0;
  const ow = windowOf(other.x, other.y, b0 - pad, b0 + (nb - 1) * gdt + pad);
  const nOther = ow.i1 - ow.i0;
  if (nOther < 2) return failXcorr('noOverlap', count, gdt, L * gdt);
  const arrayOther = other.x instanceof Float64Array;
  const total =
    (arrayOther ? 2 * Math.ceil(nOther / st) : 0) + Math.ceil(n / st) + decimationSteps(n, kr) + (rdt === null ? Math.ceil(count / st) : 0) +
    Math.ceil(nOther / st) + decimationSteps(nOther, kGuess) + Math.ceil(nb / st) +
    nccSteps(count, nb, 0, 2 * L);
  const tk = new Ticks(total, 0.05, 1);
  if (!(yield* ascendingSl(ow, tk.tick))) return failXcorr('unsorted', count, gdt, L * gdt);
  const odt = yield* uniformStepSl(ow, tk.tick);
  const ko = kOf(odt);

  // The reference on the grid.
  const rClean = yield* cleanCopySl(ref.y, rw.i0, rw.i1, tk.tick);
  let a: Float64Array;
  if (rdt !== null) a = yield* decimatedSl(rClean, kr, tk.tick);
  else a = (yield* fromTimesSl(timesSub(rw), rClean, g0, gdt, count, tk.tick)).y;
  if (a.length > count) a = a.subarray(0, count);

  // The other on the widened grid.
  const oClean = yield* cleanCopySl(other.y, ow.i0, ow.i1, tk.tick);
  let b: OnGrid;
  if (odt !== null) {
    const d = yield* decimatedSl(oClean, ko, tk.tick);
    b = yield* fromUniformSl(d, tOf(other.x, ow.i0), odt * ko, b0, gdt, nb, tk.tick);
  } else b = yield* fromTimesSl(timesSub(ow), oClean, b0, gdt, nb, tk.tick);
  if (b.vHi - b.vLo < 2) return failXcorr('noOverlap', count, gdt, L * gdt);

  const minOverlap = Math.max(8, Math.ceil(count / 4));
  const rho = yield* nccSl({ a, b: b.y, bLo: b.vLo, bHi: b.vHi, kMin: 0, kMax: 2 * L, minOverlap }, tk.tick);
  const pk = peakOf(rho);
  const base = { samples: count, dt: gdt, maxLag: L * gdt, decimation: { ref: kr, other: ko } };
  if (!pk) return { ...failXcorr(b.vHi - b.vLo < minOverlap ? 'noOverlap' : 'flat'), ...base };
  const lag = (pk.i + pk.frac - L) * gdt;
  return { shift: -lag, lag, coefficient: pk.value, atLimit: pk.atLimit, reason: null, ...base };
}

// ---- The formula function xcorr(a, b) -----------------------------------------------------------------------------

/** A formula result with its own X (a lag or a frequency axis). */
export interface OwnAxis {
  x: Float64Array;
  y: Float64Array;
}

/**
 * `a` and `b` (both on the formula's times `x`) on a uniform grid: as they are when `x` is uniform, else resampled
 * linearly onto as many points over the same span; decimated together when longer than `XCORR_MAX_SAMPLES`.
 */
export function* commonGridSl(x: Float64Array, a: Float64Array, b: Float64Array, cap: number, tick: () => void): Sl<{ dt: number; a: Float64Array; b: Float64Array; t0: number }> {
  const n = Math.min(x.length, a.length, b.length);
  const w: Win = { x, y: a, i0: 0, i1: n };
  if (!(yield* ascendingSl(w, tick))) throw new FormulaError('rising');
  let dt = yield* uniformStepSl(w, tick);
  let ga = yield* cleanCopySl(a, 0, n, tick);
  let gb = yield* cleanCopySl(b, 0, n, tick);
  if (dt === null) {
    dt = (x[n - 1] - x[0]) / (n - 1);
    ga = (yield* fromTimesSl(x.subarray(0, n), ga, x[0], dt, n, tick)).y;
    gb = (yield* fromTimesSl(x.subarray(0, n), gb, x[0], dt, n, tick)).y;
  }
  if (n > cap) {
    const k = smoothAtLeast(n / cap);
    ga = yield* decimatedSl(ga, k, tick);
    gb = yield* decimatedSl(gb, k, tick);
    dt *= k;
  }
  return { dt, a: ga, b: gb, t0: x[0] };
}

/**
 * `xcorr(a, b[, maxLag])`: ρ(τ) against the lag τ (X = lag in X units, −maxLag … maxLag; default half the record), as
 * the file's comment defines it: a peak at τ > 0 means b lags a by τ. A lag with fewer than two pairs is NaN.
 */
export function* xcorrTraceSl(x: Float64Array, a: Float64Array, b: Float64Array, maxLag: number | null): Sl<OwnAxis> {
  const n = Math.min(x.length, a.length, b.length);
  if (n < 4) throw new FormulaError('fewSamples', { fn: 'xcorr', n: 4 });
  const tick = (): void => undefined;
  const g = yield* commonGridSl(x, a, b, XCORR_MAX_SAMPLES, tick);
  const m = g.a.length;
  const want = maxLag !== null && Number.isFinite(maxLag) && maxLag > 0 ? Math.round(maxLag / g.dt) : Math.floor(m / 2);
  const L = Math.max(0, Math.min(m - 2, want));
  const rho = yield* nccSl({ a: g.a, b: g.b, bLo: 0, bHi: m, kMin: -L, kMax: L, minOverlap: 2 }, tick);
  const lags = new Float64Array(2 * L + 1);
  for (let k = -L; k <= L; k++) lags[k + L] = k * g.dt;
  return { x: lags, y: rho };
}
