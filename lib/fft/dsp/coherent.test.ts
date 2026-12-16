// node:test suite for the coherent-sampling helper (BL227): the tone fit on synthetic records built
// here, and coherent setups checked against the owner's worked example and the tool's own test.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  coherentCandidates,
  coherentSetupFor,
  coherentTargetDbc,
  coherentTolForBits,
  fitToneFrequency,
  nearestCoherent,
  stepCoherent,
  toneLeakageDbc,
  type CoherentSetup,
} from './coherent';

function approx(actual: number, expected: number, tol: number, label = ''): void {
  assert.ok(
    Number.isFinite(actual) && Math.abs(actual - expected) <= tol,
    `${label}: expected ${expected} ± ${tol}, got ${actual}`,
  );
}

/** Independent gcd for the checks. */
function gcdT(a: number, b: number): number {
  while (b) [a, b] = [b, a % b];
  return a;
}

/** The FFT tool's coherence test (checkCoherence in metrics/analyze.ts), rewritten here. */
function passesToolCoherence(s: CoherentSetup, fs: number, f0: number, tol = 1e-3): boolean {
  const bin = (s.n * f0) / fs;
  const m = Math.round(bin);
  return m === s.m && Math.abs(bin - m) <= tol && gcdT(m, s.n) === 1;
}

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

/** The failure reason, or null for a fit. */
function reasonOf(r: ReturnType<typeof fitToneFrequency>): string | null {
  return 'reason' in r ? r.reason : null;
}

const FS = 1.25e9;
const F0 = 50_000.04;

describe('fitToneFrequency', () => {
  it('fits a noisy 30 % duty square with a glitch and a missing pulse within 1e-6', () => {
    const p = 24_999.98;
    const n = 1_000_000;
    const x = square(n, p, 0.3, 20, 0.03, 1);
    // A glitch: 6 samples high in the middle of a low stretch of cycle 10.
    const g0 = Math.round((10 - 0.1 + 0.65) * p);
    for (let i = g0; i < g0 + 6; i++) x[i] = 1;
    // A missing pulse: cycle 20 stays low.
    const m0 = Math.round((20 - 0.1) * p) - 100;
    for (let i = m0; i < m0 + Math.round(0.3 * p) + 200; i++) x[i] = 0.03 * Math.sin(i);
    const r = fitToneFrequency(x, FS);
    assert.ok(r.ok, `fit failed: ${JSON.stringify(r)}`);
    const fTrue = FS / p;
    console.log(`square fit: relative f0 error ${(r.f0 / fTrue - 1).toExponential(2)}, stdErr ${(r.stdErrHz / fTrue).toExponential(2)} rel, dropped ${r.dropped}`);
    approx(r.f0 / fTrue - 1, 0, 1e-6, 'relative f0');
    approx(r.periodSamples, p, 0.025, 'period samples');
    assert.ok(r.dropped >= 2, `the glitch's two crossings are dropped (dropped ${r.dropped})`);
    assert.ok(Math.abs(r.f0 - fTrue) <= 6 * r.stdErrHz + 1e-3, `error within the stated standard error (${r.stdErrHz} Hz)`);
    assert.ok(r.rmsJitterS > 0 && r.rmsJitterS < 5 / FS, `rms jitter ${r.rmsJitterS * FS} samples`);
  });

  it('fits a noisy sine at its mean, also with NaNs and a sub-range', () => {
    const p = 1234.567;
    const n = 1_000_000;
    const g = rng(7);
    const x = new Float64Array(n);
    for (let i = 0; i < n; i++) x[i] = 0.2 + Math.sin((2 * Math.PI * i) / p + 0.3) + 0.02 * g();
    for (let i = 5000; i < n; i += 9973) x[i] = NaN;
    x[777] = Infinity;
    const r = fitToneFrequency(x, 1e6);
    assert.ok(r.ok, JSON.stringify(r));
    console.log(`sine fit: relative period error ${(r.periodSamples / p - 1).toExponential(2)}`);
    approx(r.periodSamples / p - 1, 0, 1e-6, 'sine period');
    approx(r.level, 0.2, 0.02, 'level at the mean');
    const sub = fitToneFrequency(x, 1e6, { start: 100_000, end: 300_000 });
    assert.ok(sub.ok, JSON.stringify(sub));
    approx(sub.periodSamples / p - 1, 0, 2e-5, 'sub-range period');
  });

  it('fits 10 M samples quickly', () => {
    const p = 24_999.98;
    const x = square(10_000_000, p, 0.5, 20, 0.02, 3);
    const t0 = performance.now();
    const r = fitToneFrequency(x, FS);
    const ms = performance.now() - t0;
    console.log(`fitToneFrequency on 10 M samples: ${ms.toFixed(1)} ms`);
    assert.ok(r.ok);
    approx(r.f0 / (FS / p) - 1, 0, 1e-7, '10 M relative f0');
    assert.ok(ms < 1000, `took ${ms} ms`);
  });

  it('gives the reasons: no signal, irregular, too few crossings', () => {
    const dc = new Float64Array(10_000).fill(0.5);
    const r1 = fitToneFrequency(dc, 1e6);
    assert.equal(r1.ok, false);
    assert.equal(reasonOf(r1), 'no-signal');
    const g = rng(11);
    const noise = new Float64Array(200_000);
    for (let i = 0; i < noise.length; i++) noise[i] = g();
    const r2 = fitToneFrequency(noise, 1e6);
    assert.equal(reasonOf(r2), 'irregular');
    const short = new Float64Array(2500);
    for (let i = 0; i < short.length; i++) short[i] = Math.sin((2 * Math.PI * i) / 1000);
    const r3 = fitToneFrequency(short, 1e6);
    assert.equal(reasonOf(r3), 'too-few-crossings');
    assert.equal(fitToneFrequency(new Float64Array(0), 1e6).ok, false);
  });
});

describe('coherentSetupFor', () => {
  it("reproduces the owner's worked example", () => {
    const expected: Record<number, number> = { 41: 1_024_999, 37: 924_999, 31: 774_999, 23: 574_999, 13: 324_999, 5: 124_999 };
    const period = FS / F0; // 24 999.98 samples
    for (const [mStr, nExp] of Object.entries(expected)) {
      const m = Number(mStr);
      const s = coherentSetupFor(m, FS, F0);
      assert.ok(s, `M = ${m}`);
      assert.equal(s.n, nExp, `N for M = ${m}`);
      approx(s.errorCycles, (nExp - m * period) / period, 1e-12, `error M = ${m}`);
      assert.ok(passesToolCoherence(s, FS, F0), `coherent M = ${m}`);
      approx(s.binWidthHz, FS / nExp, 1e-9, 'bin width');
      approx(s.spanS, nExp / FS, 1e-18, 'span');
    }
    const s41 = coherentSetupFor(41, FS, F0)!;
    approx(s41.errorCycles, -7.1e-6, 0.2e-6, 'M = 41 error ≈ −7.1e-6');
    approx(s41.leakageDbc, 10 * Math.log10((Math.PI * s41.errorCycles) ** 2 / 3), 1e-6, 'M = 41 leakage');
    assert.equal(coherentSetupFor(42, FS, F0), null, 'N over 2^20');
    assert.equal(coherentSetupFor(1, 1000, 100, {}), null, 'N under 16');
  });

  it('nudges N off a common factor when f0 is exactly 50 kHz', () => {
    for (const m of [5, 13, 23, 31, 37, 41, 10, 12]) {
      const s = coherentSetupFor(m, FS, 50_000);
      assert.ok(s, `M = ${m}`);
      assert.notEqual(s.n, 25_000 * m);
      assert.equal(gcdT(m, s.n), 1);
      assert.ok(Math.abs(s.errorCycles) <= 2 * 4e-5 + 1e-15, `error ${s.errorCycles}`);
      assert.ok(passesToolCoherence(s, FS, 50_000));
    }
  });

  it('skips M whose nearest coprime N misses the tolerance', () => {
    // f0/fs = 0.3: a one-sample nudge moves the error by 0.3 cycles.
    assert.equal(coherentSetupFor(1, 1, 0.3), null);
    assert.ok(coherentSetupFor(3, 1, 0.3, { minN: 1 }));
  });
});

describe('leakage', () => {
  it('matches (πδ)²/3 for small δ and the closed form for large δ', () => {
    const d = 7.1e-6;
    const small = 10 * Math.log10((Math.PI * d) ** 2 / 3);
    approx(toneLeakageDbc(d), small, 1e-6, 'δ = 7.1e-6');
    approx(toneLeakageDbc(d), -97.8, 0.1, 'about −98 dBc');
    const sinc = (x: number) => Math.sin(Math.PI * x) / (Math.PI * x);
    approx(toneLeakageDbc(0.5), 10 * Math.log10(1 - sinc(0.5) ** 2), 1e-12, 'δ = 0.5');
    approx(toneLeakageDbc(-0.05), 10 * Math.log10(1 - sinc(0.05) ** 2), 1e-8, 'δ = 0.05 (series)');
    approx(toneLeakageDbc(0.2), 10 * Math.log10(1 - sinc(0.2) ** 2), 1e-12, 'δ = 0.2');
    assert.equal(toneLeakageDbc(0), -Infinity);
  });
});

describe('candidates', () => {
  const base = { fs: FS, f0: F0, maxN: 1 << 20 };

  it('lists coherent setups ordered by M within maxN', () => {
    const list = coherentCandidates({ ...base, count: 10 });
    assert.equal(list.length, 10);
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      if (i > 0) assert.ok(s.m > list[i - 1].m, 'ascending M');
      assert.ok(s.n <= 1 << 20);
      assert.ok(passesToolCoherence(s, FS, F0), `coherent M = ${s.m}`);
    }
    assert.equal(list[list.length - 1].m, 41, 'ends at the longest record');
    const around = coherentCandidates({ ...base, count: 5, around: { m: 20 } });
    assert.deepEqual(around.map((s) => s.m), [18, 19, 20, 21, 22]);
    const low = coherentCandidates({ ...base, count: 5, around: { m: 1 } });
    assert.deepEqual(low.map((s) => s.m), [1, 2, 3, 4, 5]);
  });

  it('keeps prime M only when asked', () => {
    const list = coherentCandidates({ ...base, primeOnly: true, count: 6 });
    assert.deepEqual(list.map((s) => s.m), [19, 23, 29, 31, 37, 41]);
  });

  it('steps to the previous and next setup and stops at the ends', () => {
    assert.equal(stepCoherent(41, 1, base), null);
    assert.equal(stepCoherent(1, -1, base), null);
    assert.equal(stepCoherent(37, 1, { ...base, primeOnly: true })?.m, 41);
    assert.equal(stepCoherent(41, -1, { ...base, primeOnly: true })?.m, 37);
    assert.equal(stepCoherent(20, -1, base)?.m, 19);
  });

  it('finds the setup nearest an N or M target', () => {
    const s = nearestCoherent({ n: 1 << 20 }, base);
    assert.equal(s?.m, 41);
    assert.equal(s?.n, 1_024_999);
    // Bin width 100 kHz → N = fs/Δf = 12 500 → M ≈ 0.5: one period.
    assert.equal(nearestCoherent({ n: 12_500 }, base)?.m, 1);
    // Time span 200 µs → N = 250 000 → M = 10.
    assert.equal(nearestCoherent({ n: 200e-6 * FS }, base)?.m, 10);
    assert.equal(nearestCoherent({ m: 30 }, { ...base, primeOnly: true })?.m, 29);
    assert.equal(nearestCoherent({ m: 500 }, base)?.m, 41);
  });
});

describe('Coherent setup search target from the ADC bits (E18, notes-A2a §3)', () => {
  it('keeps the leakage 20 dB under the ideal quantiser SNR', () => {
    for (const [bits, tol] of [[8, 1.8e-4], [12, 1.1e-5], [14, 2.8e-6], [16, 6.9e-7], [24, 2.7e-9]] as const) {
      const t = coherentTolForBits(bits);
      assert.ok(Math.abs(t / tol - 1) < 0.05, `${bits} bits: ${t}`);
      assert.ok(toneLeakageDbc(t) <= coherentTargetDbc(bits) + 1e-9, `${bits} bits under the target`);
      assert.ok(toneLeakageDbc(t * 1.01) > coherentTargetDbc(bits), `${bits} bits: the largest such offset`);
    }
    assert.ok(Math.abs(coherentTargetDbc(16) - (-(6.02 * 16 + 1.76) - 20)) < 0.02);
    for (const bad of [null, undefined, 0, -3, NaN, Infinity]) assert.ok(Number.isNaN(coherentTolForBits(bad)));
  });

  it('proposes only setups under the target when bits are given', () => {
    const opts = { fs: 1e6, f0: 1e6 / Math.PI, maxN: 1 << 20, tol: 1e-3 };
    const loose = coherentCandidates({ ...opts, count: 9 });
    const tight = coherentCandidates({ ...opts, bits: 12, count: 9 });
    assert.ok(loose.some((s) => s.leakageDbc > coherentTargetDbc(12)), 'the 1e-3 tolerance lets leaky setups through');
    assert.ok(tight.length > 0);
    for (const s of tight) assert.ok(s.leakageDbc <= coherentTargetDbc(12), `M ${s.m}: ${s.leakageDbc} dBc`);
    // bits never loosen a typed tolerance
    const typed = coherentCandidates({ ...opts, tol: 1e-9, bits: 8, count: 3 });
    for (const s of typed) assert.ok(Math.abs(s.errorCycles) <= 1e-9);
  });
});
