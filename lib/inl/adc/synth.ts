/**
 * Step L11a: synthetic ADCs with a known transfer, for the unit tests, `npm run check` (check-adc.mjs) and L11b's
 * `?inlFixture=adc`. Transition levels are in LSB on the code scale (an ideal ADC has T[k] = k − 0.5); `adcTruth`
 * computes the terminal and best-fit DNL and INL straight from the definitions (research-methods.md §2), apart from
 * transitions.ts. The inputs are random (uniform ramp positions, sine phases, Gaussian noise), so the counts are truly
 * multinomial and a recovered value must lie within its uncertainty of the truth.
 */

import { normal, plainPart, rng } from '../synth';
import type { Part } from '../types';

export interface AdcSpec {
  bits: number;
  seed: number;
  /** Random code-width errors, LSB (normal). */
  dnlSigma: number;
  /** An INL bow of about bowLsb·sin(π·(k − 1)/(M − 2)) (added to the widths, so the levels stay in order). */
  bowLsb?: number;
  /** Codes of zero width (missing codes). */
  missing?: number[];
}

/** Transition levels T[1 … M − 1] (index 0 NaN) with T[1] = 0.5 and T[M − 1] = M − 1.5 (end-point exact). */
export function adcLevels(spec: AdcSpec): Float64Array {
  const m = 2 ** spec.bits;
  const r = rng(spec.seed);
  const z = normal(r);
  const w = new Float64Array(m);
  const bow = (k: number) => (spec.bowLsb ?? 0) * Math.sin((Math.PI * (k - 1)) / (m - 2));
  for (let k = 1; k < m - 1; k++) w[k] = Math.max(0.05, 1 + spec.dnlSigma * z() + bow(k + 1) - bow(k));
  for (const c of spec.missing ?? []) w[c] = 0;
  const t = new Float64Array(m).fill(NaN);
  t[1] = 0.5;
  for (let k = 2; k < m; k++) t[k] = t[k - 1] + w[k - 1];
  // Scale the widths so the end transition is M − 1.5 (every width stays ≥ 0, so the levels stay in order).
  const s = (m - 2) / (t[m - 1] - t[1]);
  for (let k = 1; k < m; k++) t[k] = 0.5 + (t[k] - 0.5) * s;
  return t;
}

export interface AdcTruthLine {
  lsb: number;
  offset: number;
  dnl: Float64Array;
  inl: Float64Array;
}

/** The truth's DNL and INL on its terminal and best-fit lines, and its missing codes (DNL ≤ −0.9). */
export function adcTruth(t: Float64Array): { terminal: AdcTruthLine; bestFit: AdcTruthLine; missing: number[] } {
  const m = t.length;
  const line = (lsb: number, offset: number): AdcTruthLine => {
    const dnl = new Float64Array(m).fill(NaN);
    const inl = new Float64Array(m).fill(NaN);
    for (let k = 1; k < m; k++) inl[k] = (t[k] - (offset + k * lsb)) / lsb;
    for (let k = 1; k < m - 1; k++) dnl[k] = (t[k + 1] - t[k]) / lsb - 1;
    return { lsb, offset, dnl, inl };
  };
  const qT = (t[m - 1] - t[1]) / (m - 2);
  const terminal = line(qT, t[1] - qT);
  let sk = 0;
  let st = 0;
  let skk = 0;
  let skt = 0;
  const n = m - 1;
  for (let k = 1; k < m; k++) {
    sk += k;
    st += t[k];
    skk += k * k;
    skt += k * t[k];
  }
  const b = (n * skt - sk * st) / (n * skk - sk * sk);
  const bestFit = line(b, (st - b * sk) / n);
  const missing: number[] = [];
  for (let k = 1; k < m - 1; k++) if (terminal.dnl[k] <= -0.9) missing.push(k);
  return { terminal, bestFit, missing };
}

/** The code of an input x (LSB): the number of transitions at or below x. */
export function quantise(t: Float64Array, x: number): number {
  let lo = 1;
  let hi = t.length; // first k with t[k] > x lies in [lo, hi]
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (t[mid] <= x) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

/** Codes of a ramp: n inputs uniform on [fromLsb, toLsb]. */
export function rampCodes(t: Float64Array, o: { n: number; fromLsb: number; toLsb: number; seed: number }): Float64Array {
  const r = rng(o.seed);
  const out = new Float64Array(o.n);
  for (let i = 0; i < o.n; i++) out[i] = quantise(t, o.fromLsb + (o.toLsb - o.fromLsb) * r());
  return out;
}

/** Codes of a sine C + A·sin(φ) at n random phases (amplitude and centre in LSB on the code scale). */
export function sineCodes(t: Float64Array, o: { n: number; amplitudeLsb: number; centreLsb: number; seed: number }): Float64Array {
  const r = rng(o.seed);
  const out = new Float64Array(o.n);
  for (let i = 0; i < o.n; i++) out[i] = quantise(t, o.centreLsb + o.amplitudeLsb * Math.sin(2 * Math.PI * r()));
  return out;
}

/** A stepped test: the input held at fromLsb, fromLsb + stepLsb, … ≤ toLsb for perStep readings each, the ADC seeing it
 *  with Gaussian noise; the input in volts (zeroV + x·lsbV) as a source would log it, with optional meter noise. */
export function steppedAdc(t: Float64Array, o: { fromLsb: number; toLsb: number; stepLsb: number; perStep: number; noiseLsb: number; seed: number; lsbV: number; zeroV: number; meterNoiseV?: number }): { input: Float64Array; codes: Float64Array; tV: Float64Array } {
  const z = normal(rng(o.seed));
  const steps = Math.floor((o.toLsb - o.fromLsb) / o.stepLsb + 1e-9) + 1;
  const n = steps * o.perStep;
  const input = new Float64Array(n);
  const codes = new Float64Array(n);
  for (let s = 0, i = 0; s < steps; s++) {
    const x = o.fromLsb + s * o.stepLsb;
    for (let j = 0; j < o.perStep; j++, i++) {
      input[i] = o.zeroV + x * o.lsbV + (o.meterNoiseV ?? 0) * z();
      codes[i] = quantise(t, x + o.noiseLsb * z());
    }
  }
  return { input, codes, tV: Float64Array.from(t, (v) => o.zeroV + v * o.lsbV) };
}

/** Fixture logs for the core and L11b (`?inlFixture=adc`): a sine histogram (`adc-sine`, 8 bits, a missing code 77),
 *  and a stepped test as an input log (`adc-in`, V) with its code log (`adc-code`), one reading a second. */
export function adcFixtureParts(): Part[] {
  const t = adcLevels({ bits: 8, seed: 11, dnlSigma: 0.08, bowLsb: 0.6, missing: [77] });
  const start = Date.UTC(2026, 11, 8, 9);
  const times = (n: number) => Float64Array.from({ length: n }, (_, i) => start + 1000 * i);
  const sine = sineCodes(t, { n: 400_000, amplitudeLsb: 130, centreLsb: 127.8, seed: 12 });
  const t6 = adcLevels({ bits: 6, seed: 13, dnlSigma: 0.1, missing: [20] });
  const st = steppedAdc(t6, { fromLsb: -1, toLsb: 64, stepLsb: 0.1, perStep: 20, noiseLsb: 0.3, seed: 14, lsbV: 0.01, zeroV: 0 });
  const tm = times(st.input.length);
  return [plainPart('adc-sine', times(sine.length), sine, 'Code', ''), plainPart('adc-in', tm, st.input, 'DCV', 'V'), plainPart('adc-code', tm, st.codes, 'Code', '')];
}
