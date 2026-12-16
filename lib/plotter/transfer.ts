/**
 * N4a: the transfer function estimate H(f) = Pxy / Pxx of an input x and an output y by Welch averaging, for the
 * formula functions `tfmag(x, y)`, `tfphase(x, y)` and `tfcoh(x, y)` (docs/plotter/notes-N4.md).
 *
 * Both signals on one uniform grid (xcorr.ts `commonGridSl`) are cut into segments of `nseg` samples (a power of two,
 * by default the largest ≤ n / 8, kept within 16 … 16384, so at least about 15 segments are averaged) overlapping by
 * half; each segment loses its mean, is weighted by a periodic Hann window, and both are transformed by one complex
 * FFT of x + i·y. The sums Pxx = Σ|X|², Pyy = Σ|Y|² and Pxy = Σ conj(X)·Y over the segments give H = Pxy / Pxx (the H1
 * estimator: unbiased by noise on the output), its magnitude in dB, its phase in degrees (unwrapped along frequency,
 * starting from the first bin's value in (−180°, 180°]) and the coherence |Pxy|² / (Pxx·Pyy) (1: y is all a linear
 * response to x). The frequencies are q / (nseg·dt) for q = 1 … nseg/2 (the mean-free DC bin is left out).
 */

import { fftInPlace, fftPlan } from '../dsp/fft';
import { DEFAULT_WINDOW_PARAMS, generateWindow } from '../dsp/windows';
import { sliceStep, type Sl } from './worker/sliced';

export const TF_MIN_SEGMENT = 16;
export const TF_MAX_SEGMENT = 16384;

export interface TransferResult {
  f: Float64Array;
  magDb: Float64Array;
  phaseDeg: Float64Array;
  coherence: Float64Array;
  segments: number;
  nseg: number;
}

/** The default segment: the largest power of two ≤ n / 8 within TF_MIN_SEGMENT … TF_MAX_SEGMENT. */
export function welchSegment(n: number): number {
  let p = TF_MIN_SEGMENT;
  while (p * 2 <= n / 8 && p * 2 <= TF_MAX_SEGMENT) p *= 2;
  return p;
}

/** H(f) of input `x` and output `y` (the same uniform grid, step `dt`), with segments of `nseg` (a power of two). */
export function* transferSl(x: Float64Array, y: Float64Array, dt: number, nseg?: number | null, tick?: () => void): Sl<TransferResult> {
  const n = Math.min(x.length, y.length);
  let seg = nseg ?? welchSegment(n);
  if (!Number.isFinite(seg) || seg < TF_MIN_SEGMENT || seg > TF_MAX_SEGMENT || (seg & (seg - 1)) !== 0) throw new Error(`The segment length must be a power of two from ${TF_MIN_SEGMENT} to ${TF_MAX_SEGMENT}.`);
  if (seg > n) seg = TF_MIN_SEGMENT;
  if (n < 2 * TF_MIN_SEGMENT) throw new Error(`The transfer function needs at least ${2 * TF_MIN_SEGMENT} samples.`);
  if (!(dt > 0)) throw new Error('The X values must rise for the transfer function.');
  const half = seg >>> 1;
  const win = generateWindow('hann', seg, DEFAULT_WINDOW_PARAMS);
  const plan = fftPlan(seg);
  const re = new Float64Array(seg);
  const im = new Float64Array(seg);
  const sxx = new Float64Array(half + 1);
  const syy = new Float64Array(half + 1);
  const sxr = new Float64Array(half + 1);
  const sxi = new Float64Array(half + 1);
  const per = 4 * sliceStep();
  let work = 0;
  let segments = 0;
  for (let s = 0; s + seg <= n; s += half) {
    let mx = 0;
    let my = 0;
    for (let i = 0; i < seg; i++) {
      mx += x[s + i];
      my += y[s + i];
    }
    mx /= seg;
    my /= seg;
    for (let i = 0; i < seg; i++) {
      re[i] = (x[s + i] - mx) * win[i];
      im[i] = (y[s + i] - my) * win[i];
    }
    fftInPlace(plan, re, im);
    for (let q = 0; q <= half; q++) {
      const r = (seg - q) & (seg - 1);
      const pr = re[q];
      const pi = im[q];
      const qr = re[r];
      const qi = -im[r];
      // X = (P + conj Z_−q)/2, Y = (P − conj Z_−q)/(2i).
      const xr = 0.5 * (pr + qr);
      const xi = 0.5 * (pi + qi);
      const yr = 0.5 * (pi - qi);
      const yi = -0.5 * (pr - qr);
      sxx[q] += xr * xr + xi * xi;
      syy[q] += yr * yr + yi * yi;
      sxr[q] += xr * yr + xi * yi;
      sxi[q] += xr * yi - xi * yr;
    }
    segments++;
    work += seg * 3;
    if (work >= per) {
      work = 0;
      tick?.();
      yield;
    }
  }
  const f = new Float64Array(half);
  const magDb = new Float64Array(half);
  const phaseDeg = new Float64Array(half);
  const coherence = new Float64Array(half);
  let prev = Number.NaN;
  let turn = 0;
  for (let q = 1; q <= half; q++) {
    const o = q - 1;
    f[o] = q / (seg * dt);
    const px = sxx[q];
    const hr = px > 0 ? sxr[q] / px : Number.NaN;
    const hi = px > 0 ? sxi[q] / px : Number.NaN;
    magDb[o] = 20 * Math.log10(Math.hypot(hr, hi));
    const ph = (Math.atan2(hi, hr) * 180) / Math.PI;
    if (prev === prev && ph === ph) {
      const d = ph + turn - prev;
      if (d > 180) turn -= 360 * Math.round(d / 360);
      else if (d < -180) turn += 360 * Math.round(-d / 360);
    }
    phaseDeg[o] = ph === ph ? ph + turn : Number.NaN;
    if (ph === ph) prev = phaseDeg[o];
    const den = px * syy[q];
    coherence[o] = den > 0 ? (sxr[q] * sxr[q] + sxi[q] * sxi[q]) / den : Number.NaN;
  }
  return { f, magDb, phaseDeg, coherence, segments, nseg: seg };
}
