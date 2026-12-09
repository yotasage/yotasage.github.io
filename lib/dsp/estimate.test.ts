// lib/dsp/estimate.ts: D7's coherence on a tone under the total noise (U7d, BL320/BL321). A tone 16.5 dB under the
// total noise 0.23 bin off the grid used to pass the leakage bound and be read at the integer bin; now it is not
// coherent and its f0 is the sine fit's, while the same tone on the grid stays coherent. The level and frequency
// against the truth on Welch and one DFT are the FFT harness's A-WELCH-TONE, A-WELCH-COH and A-LEVEL-LOW rows.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { estimateTone, secondToneCentre, type SpectrumFacts } from './estimate';
import { fftReal } from './fft';
import { computeWindowFacts, factsPrototype } from './windowFacts';
import { DEFAULT_WINDOW_PARAMS, generateWindow } from './windows';

function rng(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A sine of amplitude `amp` at `cycles` cycles in n samples in white Gaussian noise of standard deviation sigma. */
function record(n: number, cycles: number, amp: number, sigma: number, seed: number): Float64Array {
  const u = rng(seed);
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const g = Math.sqrt(-2 * Math.log(u() + 1e-300)) * Math.cos(2 * Math.PI * u());
    x[i] = amp * Math.sin((2 * Math.PI * cycles * i) / n + 0.3) + sigma * g;
  }
  return x;
}

/** The FFT tool's pass 1 on one DFT: Kaiser β 30, P[k] = 2|X[k]|²/(N·S2). */
function facts(x: Float64Array): SpectrumFacts {
  const n = x.length;
  const params = { ...DEFAULT_WINDOW_PARAMS, kaiserBeta: 30 };
  const w = generateWindow('kaiser', n, params);
  let s1 = 0;
  let s2 = 0;
  const xw = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    s1 += w[i];
    s2 += w[i] * w[i];
    xw[i] = x[i] * w[i];
  }
  const { re, im } = fftReal(xw);
  const power = new Float64Array(re.length);
  for (let k = 0; k < re.length; k++) power[k] = (2 * (re[k] * re[k] + im[k] * im[k])) / (n * s2);
  const f = computeWindowFacts('kaiser', params, n, w, { s1, s2 });
  return {
    power,
    window: w,
    s1,
    s2,
    enbwBins: (n * s2) / (s1 * s1),
    firstNullBins: f.firstNullBins,
    lobeFallback: 10,
    proto: factsPrototype('kaiser', params, n, w),
    nu: 2,
    band: [0, power.length - 1],
    rect: false,
  };
}

describe('lib/dsp/estimate: D7 with the one-bin loss bound (U7d)', () => {
  const n = 1 << 18;
  const sigma = 1;
  // P_s = A²/2 at −16.5 dB under the total noise σ² (bench T2: 30 µVpk in 200 nV/√Hz at 1 MS/s).
  const amp = Math.sqrt(2 * 10 ** -1.65) * sigma;

  it('a tone 16.5 dB under the noise 0.23 bin off the grid is not coherent and its f0 is the sine fit\'s', () => {
    const kc = 72059;
    const x = record(n, kc + 0.23, amp, sigma, 11);
    const est = estimateTone(facts(x), x, null);
    assert.equal(est.peakBin === kc || est.peakBin === kc + 1, true, `peak ${est.peakBin}`);
    assert.equal(est.coherent, false, `δ ${est.delta}`);
    assert.equal(est.coherentBy, null);
    assert.equal(est.estimator, 'sine-fit-4');
    assert.ok(Math.abs(est.f0Bins - (kc + 0.23)) < 0.02, `f0 ${est.f0Bins}`);
    // The tone's power within 0.2 dB of A²/2 (the leakage branch alone would have passed: P_s·leak ≤ 1 % of the noise).
    assert.ok(Math.abs(10 * Math.log10(est.signalPower / (amp * amp / 2))) < 0.2, `P_s ${est.signalPower}`);
  });

  it('the same tone on the grid stays coherent, read at its integer bin', () => {
    const kc = 72059;
    const x = record(n, kc, amp, sigma, 12);
    const est = estimateTone(facts(x), x, null);
    assert.equal(est.coherent, true, `δ ${est.delta}`);
    assert.equal(est.estimator, 'integer-bin');
    assert.equal(est.f0Bins, kc);
    assert.ok(Math.abs(est.delta) <= 0.0551);
  });
});

/** A seed whose weak peak lands within 0.0551 bin of the grid (δ −0.045), so the old rule called it coherent. */
const SEED = 62;

describe('lib/dsp/estimate: no coherent claim without a tone above the noise (U7e, BL325)', () => {
  const n = 1 << 14;
  const kc = 3001;

  it('a peak 9 dB over the floor per bin, on the grid, is not called coherent; 30 dB over it is', () => {
    // Per-bin ratio P[k0]/floor = A²·N/(4σ²·ENBW) with Kaiser 30's ENBW ≈ 2.4 bins.
    const ampFor = (db: number) => Math.sqrt((4 * 2.4 * 10 ** (db / 10)) / n);
    const weak = record(n, kc, ampFor(9), 1, SEED);
    const w = estimateTone(facts(weak), weak, kc);
    assert.ok(Math.abs(w.delta) <= 0.0551, `δ ${w.delta}: the old rule would have called it coherent`);
    assert.equal(w.coherent, false);
    const strong = record(n, kc, ampFor(30), 1, SEED);
    const s = estimateTone(facts(strong), strong, kc);
    assert.equal(s.coherent, true, `δ ${s.delta}`);
  });

  it('σ_δ on a Welch average is one segment’s over √(ν/2)', () => {
    const x = record(n, kc + 0.3, Math.sqrt((4 * 2.4 * 1000) / n), 1, 5);
    const f = facts(x);
    const sigma = (e: ReturnType<typeof estimateTone>, half: number) =>
      Math.sqrt((3 * e.enbw) / (Math.PI * Math.PI * (e.signalPower / e.noisePower) * n * half));
    const one = estimateTone(f, x, null);
    const avg = estimateTone({ ...f, nu: 32 }, x, null);
    assert.ok(Math.abs(one.sigmaDelta / sigma(one, 1) - 1) < 1e-12, `one DFT ${one.sigmaDelta}`);
    assert.ok(Math.abs(avg.sigmaDelta / sigma(avg, 16) - 1) < 1e-12, `ν 32 ${avg.sigmaDelta}`);
  });
});

describe('lib/dsp/estimate: the second tone\'s centre by its own coherence (D45, U7h)', () => {
  /** Two tones of amplitude 0.45 at c1 and a2 at c2 cycles in 16384 samples, σ 1e-4. */
  function twoTones(c1: number, c2: number, a2 = 0.44): Float64Array {
    const n = 16384;
    const u = rng(7);
    const x = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const g = Math.sqrt(-2 * Math.log(u() + 1e-300)) * Math.cos(2 * Math.PI * u());
      x[i] = 0.45 * Math.sin((2 * Math.PI * c1 * i) / n + 0.3) + a2 * Math.sin((2 * Math.PI * c2 * i) / n + 1.2) + 1e-4 * g;
    }
    return x;
  }

  it('a coherent f1 with a non-coherent f2: f2 is read where it is, not at its peak bin', () => {
    const x = twoTones(1999, 2111.37);
    const s = facts(x);
    const est = estimateTone(s, x, null);
    assert.equal(est.coherent, true, `f1 δ ${est.delta}`);
    const t2 = secondToneCentre(s, est.floor, 2111);
    assert.equal(t2.coherent, false);
    assert.ok(Math.abs(t2.centre - 2111.37) < 0.01, `f2 ${t2.centre}`);
  });

  it('a coherent f2 sits on its integer bin', () => {
    const x = twoTones(1999.41, 2111, 0.3);
    const s = facts(x);
    const est = estimateTone(s, x, null);
    assert.equal(est.coherent, false);
    const t2 = secondToneCentre(s, est.floor, 2111);
    assert.deepEqual(t2, { centre: 2111, coherent: true });
  });
});
