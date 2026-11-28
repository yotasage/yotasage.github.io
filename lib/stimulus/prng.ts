// Deterministic PRNG and noise distribution generators (zero dependencies).
// Uses Mulberry32 for fast reproducible streams, Box-Muller for Gaussian white noise,
// and Paul Kellet's 7-pole pinking filter calibrated to exact zero-mean unit-RMS.

import type { NoiseType } from './types';

export interface Prng {
  /** Uniform float in [0, 1). */
  next(): number;
  /** Standard normal N(0, 1) sample. */
  nextGaussian(): number;
}

/** Deterministic 32-bit Mulberry32 PRNG with cached Box-Muller spare. */
export function createPrng(seed: number): Prng {
  let state = (Math.floor(seed) >>> 0) || 0x9e3779b9;
  let hasSpare = false;
  let spare = 0;

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const nextGaussian = (): number => {
    if (hasSpare) {
      hasSpare = false;
      return spare;
    }
    let u = 0;
    let v = 0;
    // Avoid log(0)
    while (u <= 1e-12) u = next();
    v = next();
    const r = Math.sqrt(-2 * Math.log(u));
    const theta = 2 * Math.PI * v;
    spare = r * Math.sin(theta);
    hasSpare = true;
    return r * Math.cos(theta);
  };

  return { next, nextGaussian };
}

/**
 * Generates an N-sample noise sequence of the chosen distribution scaled to exact target RMS.
 * For white and uniform noise, the sequence is generated from the PRNG; for pink (1/f) noise,
 * a 7-stage Kellet filter warms up for 128 samples, is DC-centered, and normalized to targetRms.
 */
export function generateNoiseArray(
  n: number,
  type: NoiseType,
  targetRms: number,
  rng: Prng,
): Float64Array {
  const out = new Float64Array(n);
  if (n <= 0 || !Number.isFinite(targetRms) || targetRms <= 0) return out;

  if (type === 'white') {
    for (let i = 0; i < n; i++) {
      out[i] = rng.nextGaussian() * targetRms;
    }
    return out;
  }

  if (type === 'uniform') {
    // Uniform [-a, a] has RMS = a / sqrt(3) => a = sqrt(3) * targetRms
    const halfSpan = Math.sqrt(3) * targetRms;
    for (let i = 0; i < n; i++) {
      out[i] = (rng.next() * 2 - 1) * halfSpan;
    }
    return out;
  }

  // Pink (1/f) noise via Paul Kellet's economy/accurate IIR filter bank
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;

  const stepPink = (): number => {
    const white = rng.nextGaussian();
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.96900 * b2 + white * 0.1538520;
    b3 = 0.86650 * b3 + white * 0.3104856;
    b4 = 0.55000 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.0168980;
    const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
    b6 = white * 0.115926;
    return pink;
  };

  // Warm up filter state so initial samples follow 1/f statistics
  for (let w = 0; w < 128; w++) stepPink();

  let sum = 0;
  for (let i = 0; i < n; i++) {
    const val = stepPink();
    out[i] = val;
    sum += val;
  }
  const mean = sum / n;
  let sumSq = 0;
  for (let i = 0; i < n; i++) {
    const centered = out[i] - mean;
    out[i] = centered;
    sumSq += centered * centered;
  }
  const actualRms = Math.sqrt(sumSq / n);
  if (actualRms > 1e-15) {
    const gain = targetRms / actualRms;
    for (let i = 0; i < n; i++) out[i] *= gain;
  }
  return out;
}
