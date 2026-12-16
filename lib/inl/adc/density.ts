/**
 * IEEE 1241's code density equations (step T1b of docs/inl-dnl/milestones-6.md split them out of histogram.ts and
 * chart/adc.ts, which re-export them): the levels of a ramp (eq. 20) and of a sine (eq. 27) histogram with their
 * covariance, the ideal count per code read the other way, and the 99 % quantile of β₉₉. Pure; the theory's figures
 * import them without the rest of the ADC test.
 */

import { AdcError } from './error';
import type { LevelCov } from './transitions';
import type { AdcHistogram, AdcSine } from './types';

/** Two-sided 99 % normal quantile (Doernberg, Lee and Hodges 1984, eq. 2.8). */
export const Z99 = 2.5758293035489004;

/** IEEE 1241 eq. 20 (ramp): the levels in LSB and their covariance given the inner total. */
export function rampLevels(h: Float64Array): { t: Float64Array; cov: LevelCov; hIdeal: number; inner: number } {
  const m = h.length;
  let inner = 0;
  for (let k = 1; k < m - 1; k++) inner += h[k];
  if (m < 3 || !(inner > 0)) throw new AdcError('No samples in the inner codes: a ramp histogram needs codes 1 … M − 2.');
  const hIdeal = inner / (m - 2);
  const t = new Float64Array(m).fill(NaN);
  const F = new Float64Array(m);
  const g = new Float64Array(m).fill(1 / hIdeal);
  let cum = 0;
  for (let k = 1; k < m; k++) {
    t[k] = 0.5 + cum / hIdeal;
    F[k] = cum / inner;
    cum += k < m - 1 ? h[k] : 0;
  }
  return { t, cov: { kind: 'cumulative', F, g, c: inner }, hIdeal, inner };
}

/** IEEE 1241 eq. 27 (sine): the levels in LSB on the end transitions' scale, their covariance, and the sine itself. */
export function sineLevels(h: Float64Array): { t: Float64Array; cov: LevelCov; sine: AdcSine } {
  const m = h.length;
  let s = 0;
  for (let k = 0; k < m; k++) s += h[k];
  const tp = new Float64Array(m).fill(NaN);
  const F = new Float64Array(m);
  const gp = new Float64Array(m);
  let cum = 0;
  for (let k = 1; k < m; k++) {
    cum += h[k - 1];
    F[k] = cum / s;
    tp[k] = -Math.cos(Math.PI * F[k]);
    gp[k] = (Math.PI * Math.sin(Math.PI * F[k])) / s;
  }
  const d = tp[m - 1] - tp[1];
  if (m < 3 || !(d > 0)) throw new AdcError('The samples fall in one code: a sine histogram needs codes 1 … M − 2.');
  const a = (m - 2) / d;
  const c = 0.5 - a * tp[1];
  const t = new Float64Array(m).fill(NaN);
  const g = new Float64Array(m);
  for (let k = 1; k < m; k++) {
    t[k] = c + a * tp[k];
    g[k] = a * gp[k];
  }
  // The amplitude and centre from T'[1] (H[0]) and T'[M − 1] (H[M − 1]): first-order propagation.
  const v11 = gp[1] * gp[1] * s * F[1] * (1 - F[1]);
  const vmm = gp[m - 1] * gp[m - 1] * s * F[m - 1] * (1 - F[m - 1]);
  const v1m = gp[1] * gp[m - 1] * s * F[1] * (1 - F[m - 1]);
  const dA1 = (m - 2) / (d * d);
  const dAm = -dA1;
  const dC1 = -a - tp[1] * dA1;
  const dCm = -tp[1] * dAm;
  const q = (x1: number, xm: number) => Math.sqrt(Math.max(0, x1 * x1 * v11 + xm * xm * vmm + 2 * x1 * xm * v1m));
  const sine: AdcSine = {
    amplitudeLsb: a, amplitudeU: q(dA1, dAm), centreLsb: c, offsetLsb: c - (m - 1) / 2, offsetU: q(dC1, dCm),
    overdriveLowLsb: a * (1 + tp[1]), overdriveHighLsb: a * (1 - tp[m - 1]),
  };
  return { t, cov: { kind: 'cumulative', F, g, c: s }, sine };
}

/** The ideal count of each code for the histogram's input (IEEE 1241 eq. 20 and 27 read the other way). */
export function idealCounts(h: Pick<AdcHistogram, 'input' | 'sine' | 'hIdeal' | 'total'>, m: number): Float64Array {
  const out = new Float64Array(m).fill(NaN);
  if (h.input === 'ramp' || !h.sine) {
    for (let k = 1; k < m - 1; k++) out[k] = h.hIdeal;
    return out;
  }
  const { amplitudeLsb: a, centreLsb: c } = h.sine;
  // Code k spans [k − 0.5, k + 0.5] on the code scale (T[1] = 0.5); the arcsine CDF of a sine of amplitude a about c.
  const cdf = (x: number) => (x <= c - a ? 0 : x >= c + a ? 1 : 0.5 + Math.asin((x - c) / a) / Math.PI);
  for (let k = 0; k < m; k++) {
    const lo = k === 0 ? 0 : cdf(k - 0.5);
    const hi = k === m - 1 ? 1 : cdf(k + 0.5);
    out[k] = h.total * (hi - lo);
  }
  return out;
}
