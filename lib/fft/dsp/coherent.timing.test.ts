// The time limit of the FFT tool's tone fit (BL227), run by `npm run test:timing` on a quiet PC and never by
// `npm test` or CI (T2, docs/testing/guide.md): `fitToneFrequency` on a 10 M sample square wave within 1 s. How well
// it fits the same record is in coherent.test.ts.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { fitToneFrequency } from './coherent';

/** mulberry32 + Box–Muller. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  const u = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return () => Math.sqrt(-2 * Math.log(u() + 1e-300)) * Math.cos(2 * Math.PI * u());
}

/** A 0..1 square of period p samples, duty `duty`, linear edges `rise` samples wide, Gaussian noise. */
function square(n: number, p: number, duty: number, rise: number, sigma: number, seed: number, phase0 = 0.1): Float32Array {
  const out = new Float32Array(n);
  const g = rng(seed);
  const w = rise / p;
  for (let i = 0; i < n; i++) {
    let ph = i / p + phase0;
    ph -= Math.floor(ph);
    const d = ph < duty ? Math.min(ph, duty - ph) : -Math.min(ph - duty, 1 - ph);
    const v = 0.5 + d / w;
    out[i] = (v < 0 ? 0 : v > 1 ? 1 : v) + sigma * g();
  }
  return out;
}

describe('fitToneFrequency: time', () => {
  it('fits 10 M samples within 1 s', () => {
    const x = square(10_000_000, 24_999.98, 0.5, 20, 0.02, 3);
    const t0 = performance.now();
    const r = fitToneFrequency(x, 1.25e9);
    const ms = performance.now() - t0;
    console.log(`fitToneFrequency on 10 M samples: ${ms.toFixed(1)} ms`);
    assert.ok(r.ok);
    assert.ok(ms < 1000, `took ${ms} ms`);
  });
});
