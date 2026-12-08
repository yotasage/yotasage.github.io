// lib/dsp/metrics.ts and lib/dsp/noise.ts on small synthetic tones of known noise: the floor statistics, the regions
// of a coherent and a non-coherent tone, noise fill, a spur found and none on noise, overlapping harmonics left out,
// and the leakage left by a window that cannot reach the noise. The fixtures of the FFT harness are the heavy check.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { fftReal } from './fft';
import { measureTone, responseAt, windowResponse, type ToneMetricsInput } from './metrics';
import { chi2InverseSurvival, chi2SurvivalEven, medianFactor, medianInPlace, spurThreshold, welchDof } from './noise';
import { computeWindowFacts } from './windowFacts';
import { cosineSumTerms, DEFAULT_WINDOW_PARAMS, generateWindow, type WindowKind } from './windows';

function gaussian(seed: number): () => number {
  let s = seed | 0;
  const u = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return () => Math.sqrt(-2 * Math.log(u() + 1e-300)) * Math.cos(2 * Math.PI * u());
}

interface Rec {
  x: Float64Array;
  /** Power of the tone (A²/2) and the noise's mean square (its power). */
  ps: number;
  pn: number;
}

/** A tone of `cycles` and amplitude amp, extra tones [cycles, dBc], Gaussian noise for `snrDb`. */
function record(n: number, cycles: number, amp: number, snrDb: number, extra: [number, number][] = [], seed = 1): Rec {
  const g = gaussian(seed);
  const sigma = amp / Math.SQRT2 / 10 ** (snrDb / 20);
  const x = new Float64Array(n);
  let pn = 0;
  for (let i = 0; i < n; i++) {
    let v = amp * Math.sin((2 * Math.PI * cycles * i) / n + 0.4);
    for (const [c, dbc] of extra) v += amp * 10 ** (dbc / 20) * Math.sin((2 * Math.PI * c * i) / n + 1.1);
    const e = sigma * g();
    pn += e * e;
    x[i] = v + e;
  }
  return { x, ps: (amp * amp) / 2, pn: pn / n };
}

/** The noise-correct one-sided spectrum and measureTone with the window `kind`. */
function measure(r: Rec, kind: WindowKind, f0Bins: number, coherent: boolean, over: Partial<ToneMetricsInput> = {}) {
  const n = r.x.length;
  const params = { ...DEFAULT_WINDOW_PARAMS, kaiserBeta: 20 };
  const w = generateWindow(kind, n, params);
  let s1 = 0;
  let s2 = 0;
  const xw = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    s1 += w[i];
    s2 += w[i] * w[i];
    xw[i] = r.x[i] * w[i];
  }
  const f = fftReal(xw);
  const m = f.re.length;
  const p = new Float64Array(m);
  for (let k = 0; k < m; k++) p[k] = ((k === 0 || k === m - 1 ? 1 : 2) * (f.re[k] ** 2 + f.im[k] ** 2)) / (n * s2);
  const facts = computeWindowFacts(kind, params, n, w, { s1, s2 });
  const frac = coherent ? 0 : f0Bins - Math.round(f0Bins);
  const rect = kind === 'rectangular';
  const tr = windowResponse(w, frac, s1, s2, rect);
  const dr = frac === 0 ? tr : windowResponse(w, 0, s1, s2, rect);
  const enbw = (n * s2) / (s1 * s1);
  return measureTone(
    {
      power: p,
      window: w,
      s1,
      s2,
      enbwBins: enbw,
      firstNullBins: facts.firstNullBins,
      nu: 2,
      band: [0, m - 1],
      f0Bins: coherent ? Math.round(f0Bins) : f0Bins,
      coherent,
      rect,
      harmonics: 10,
      regionFloor: (r.pn / (n / 2)) * 1,
      fill: true,
      ...over,
    },
    tr,
    dr,
  );
}

const db = (x: number) => 10 * Math.log10(x);

describe('lib/dsp/noise: floor statistics', () => {
  it('the median factor, selection medians and the χ² survival', () => {
    assert.equal(medianFactor(2), Math.LN2);
    assert.ok(Math.abs(medianFactor(64) - (1 - 2 / 576) ** 3) < 1e-15);
    assert.equal(medianInPlace(Float64Array.from([5, 1, 4, 2, 3]), 5), 3);
    assert.equal(medianInPlace(Float64Array.from([4, 1, 3, 2]), 4), 2.5);
    assert.ok(Math.abs(chi2InverseSurvival(1e-6, 2) + 2 * Math.log(1e-6)) < 1e-12);
    for (const nu of [4, 16, 128]) {
      const x = chi2InverseSurvival(1e-7, nu);
      assert.ok(Math.abs(chi2SurvivalEven(x, nu) / 1e-7 - 1) < 1e-6, `ν ${nu}`);
    }
    // Rectangular segments that do not overlap are independent: ν = 2K.
    assert.ok(Math.abs(welchDof(new Float64Array(64).fill(1), 8, 64) - 16) < 1e-12);
    // ν = 2: q = −ln(0.001/M) (1 + 3·1.44·√(ENBW/513)).
    assert.ok(Math.abs(spurThreshold(2, 1000, 1) - -Math.log(1e-6) * (1 + (3 * 1.44) / Math.sqrt(513))) < 1e-12);
  });
});

describe('lib/dsp/metrics: tone metrics', () => {
  it('a coherent tone, rectangular: one bin each, SNR with fill within 0.1 dB of the noise added', () => {
    const r = record(8192, 1001, 0.9, 80);
    const t = measure(r, 'rectangular', 1001, true);
    assert.equal(t.tone.start, 1001);
    assert.equal(t.tone.end, 1001);
    assert.equal(t.dc.end, 0);
    const truth = db(r.ps / r.pn);
    assert.ok(Math.abs(t.snrDb - truth) < 0.1, `SNR ${t.snrDb} against ${truth}`);
    assert.equal(t.spurs.length, 0);
    assert.ok(t.harmonics.every((h) => h.underNoise || !h.counted));
    assert.equal(t.leakage.power, 0);
  });

  it('a non-coherent tone, Kaiser β 20 at 110 dB: the region grows to the floor and SNR holds within 0.2 dB', () => {
    const r = record(8192, 1001.37, 0.9, 110);
    const t = measure(r, 'kaiser', 1001.37, false);
    assert.ok(t.tone.end - t.tone.start + 1 >= 13, `${t.tone.end - t.tone.start + 1} bins`);
    const truth = db(r.ps / r.pn);
    assert.ok(Math.abs(t.snrDb - truth) < 0.2, `SNR ${t.snrDb} against ${truth}`);
    assert.ok(!t.leakage.fires);
  });

  it('a −90 dBc spur is found at its bin and its level; noise alone gives none', () => {
    const r = record(16384, 1001, 0.9, 100, [[3000, -90]], 5);
    const t = measure(r, 'rectangular', 1001, true);
    const s = t.spurs.find((x) => x.peakBin === 3000);
    assert.ok(s, `spurs at ${t.spurs.map((x) => x.peakBin)}`);
    assert.ok(Math.abs(db(s.power / t.signalPower) + 90) < 0.1, `${db(s.power / t.signalPower)} dBc`);
    assert.ok(!t.sfdr.bound && Math.abs(t.sfdr.dbc - 90) < 0.1);
    for (const seed of [11, 12, 13, 14]) {
      const q = measure(record(16384, 1001, 0.9, 90, [], seed), 'rectangular', 1001, true);
      assert.equal(q.spurs.length, 0, `seed ${seed}: spurs at ${q.spurs.map((x) => x.peakBin)}`);
    }
  });

  it('harmonics on the fundamental, on DC and at Nyquist are left out of THD (E15)', () => {
    // 6·f0 = N: H5 folds onto the fundamental, H3 onto Nyquist, H4 onto H2, H6 onto DC.
    const r = record(6000, 1000, 0.9, 120, [[2000, -70], [5000, -50]], 2);
    const t = measure(r, 'rectangular', 1000, true, { harmonics: 6 });
    const by = (o: number) => t.harmonics.find((h) => h.order === o);
    assert.equal(by(5)?.overlappedWith, 'the fundamental');
    assert.equal(by(4)?.overlappedWith, 'H2');
    assert.equal(by(3)?.leftOut, 'nyquist');
    assert.equal(by(6)?.leftOut, 'dc');
    assert.ok(Math.abs(t.thdDb + 70) < 0.05, `THD ${t.thdDb}`);
  });

  it('the rectangular window on a tone half a bin off at 140 dB: the leakage-limited rule fires and names its limit', () => {
    const r = record(8192, 1001.5, 0.9, 140);
    const fit = { a: 0.9 * Math.sin(0.4), b: 0.9 * Math.cos(0.4) };
    const t = measure(r, 'rectangular', 1001.5, false, { fit });
    assert.ok(t.leakage.fires);
    const truth = db(r.ps / r.pn);
    const combined = -10 * Math.log10(10 ** (-truth / 10) + 10 ** (-t.leakage.limitDb / 10));
    assert.ok(Math.abs(t.snrDb - combined) < 0.2, `SNR ${t.snrDb}, limit ${t.leakage.limitDb}, combined ${combined}`);
  });
});

describe('cosine-sum windows in closed form (P1b)', () => {
  const kinds = [
    ['hann', [0.5, 0.5]],
    ['blackman', [0.42, 0.5, 0.08]],
    ['blackman-harris', [0.35875, 0.48829, 0.14128, 0.01168]],
    ['flattop', [0.21557895, 0.41663158, 0.277263158, 0.083578947, 0.006947368]],
  ] as const;
  it('the window by the recurrence and symmetry equals the direct sum, and its response the FFT', () => {
    for (const [kind, a] of kinds) {
      for (const n of [1024, 1000, 4097]) {
        const w = generateWindow(kind, n);
        let worst = 0;
        for (let i = 0; i < n; i++) {
          let v = a[0];
          for (let k = 1; k < a.length; k++) v += (k & 1 ? -1 : 1) * a[k] * Math.cos((2 * Math.PI * k * i) / n);
          worst = Math.max(worst, Math.abs(w[i] - v));
        }
        assert.ok(worst < 1e-14, `${kind} ${n}: ${worst}`);
        assert.ok(cosineSumTerms(w), kind);
        let s1 = 0;
        let s2 = 0;
        for (const v of w) {
          s1 += v;
          s2 += v * v;
        }
        const r = windowResponse(w, 0, s1, s2, false);
        const f = fftReal(w);
        for (let j = 0; j < f.re.length; j++) {
          const fft = (f.re[j] * f.re[j] + f.im[j] * f.im[j]) / (n * s2);
          assert.ok(Math.abs(responseAt(r, j) - fft) <= 1e-12 * responseAt(r, 0), `${kind} ${n} bin ${j}`);
          assert.equal(responseAt(r, -j), responseAt(r, j));
        }
      }
    }
    assert.equal(cosineSumTerms(generateWindow('kaiser', 1024)), null);
  });
});
