// lib/dsp/metrics.ts and lib/dsp/noise.ts on small synthetic tones of known noise: the floor statistics, the regions
// of a coherent and a non-coherent tone, noise fill, a spur found and none on noise, overlapping harmonics left out,
// and the leakage left by a window that cannot reach the noise. The fixtures of the FFT harness are the heavy check.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { fftPlan, fftPlanKept, fftReal } from './fft';
import { keptResponseBytes, measureTone, productCoefficients, productName, responseAt, RESPONSE_KEEP_BYTES, windowResponse, type ToneMetricsInput } from './metrics';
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
  /** Mean square of everything added to the tone (the extra tones and the noise, their cross term too): the noise and
   * distortion of this record in the time domain, as IEEE 1241's sine fit leaves it. */
  nad: number;
}

/** A tone of `cycles` and amplitude amp, extra tones [cycles, dBc], Gaussian noise for `snrDb`. */
function record(n: number, cycles: number, amp: number, snrDb: number, extra: [number, number][] = [], seed = 1): Rec {
  const g = gaussian(seed);
  const sigma = amp / Math.SQRT2 / 10 ** (snrDb / 20);
  const x = new Float64Array(n);
  let pn = 0;
  let nad = 0;
  for (let i = 0; i < n; i++) {
    const tone = amp * Math.sin((2 * Math.PI * cycles * i) / n + 0.4);
    let v = tone;
    for (const [c, dbc] of extra) v += amp * 10 ** (dbc / 20) * Math.sin((2 * Math.PI * c * i) / n + 1.1);
    const e = sigma * g();
    pn += e * e;
    x[i] = v + e;
    nad += (x[i] - tone) ** 2;
  }
  return { x, ps: (amp * amp) / 2, pn: pn / n, nad: nad / n };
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

describe('lib/dsp/metrics: two tones (D45, U7h)', () => {
  const sumOf = (list: number[]) => list.reduce((a, b) => a + b, 0);
  /** Two tones at 1001 and 1203 (the second 1 dB weaker), IM3 at −80 and IM2 at −90 dBc, noise for 100 dB. */
  const im = (b1: number, b2: number): [number, number][] => [
    [b2, -1],
    [2 * b1 - b2, -80],
    [2 * b2 - b1, -80],
    [b2 - b1, -90],
    [b1 + b2, -90],
  ];
  const truthOf = (r: Rec, extra: [number, number][]) => {
    const ps = r.ps * (1 + 10 ** (extra[0][1] / 10));
    const pd = sumOf(extra.slice(1).map(([, dbc]) => r.ps * 10 ** (dbc / 10)));
    return { snr: db(ps / r.pn), sinad: db(ps / (r.pn + pd)) };
  };

  it('2k products of each order k, in the order sums then differences, named by m and n', () => {
    assert.deepEqual(productCoefficients(2), [[2, 0], [1, 1], [0, 2], [1, -1]]);
    assert.deepEqual(productCoefficients(3).slice(4), [[3, 0], [2, 1], [1, 2], [0, 3], [2, -1], [1, -2]]);
    assert.equal(productCoefficients(5).length, 28);
    assert.equal(productCoefficients(10).length, 108);
    assert.equal(productCoefficients(50).length, 2548);
    assert.deepEqual([[2, -1], [-1, 2], [-1, 1], [1, 1], [0, 3], [3, 0], [1, 0]].map(([m, n]) => productName(m, n)), ['2f1 − f2', '2f2 − f1', 'f2 − f1', 'f1 + f2', '3f2', '3f1', 'f1']);
  });

  it('the signal is both tones, the products are the distortion: SNR and SINAD within 0.1 dB of the truth', () => {
    const extra = im(1001, 1203);
    const r = record(16384, 1001, 0.9, 100, extra, 3);
    const t = measure(r, 'rectangular', 1001, true, { twoTone: true, harmonics: 5 });
    assert.ok(t.tone2 && t.tone2.peakBin === 1203, `tone 2 at ${t.tone2?.peakBin}`);
    assert.equal(t.harmonics.length, 28);
    const p = (m: number, n: number) => t.harmonics.find((h) => h.m === m && h.n === n);
    const lower = p(2, -1);
    assert.ok(lower && lower.peakBin === 799 && lower.order === 3 && lower.counted, `2f1 − f2 at ${lower?.peakBin}`);
    assert.ok(Math.abs(db(lower.power / r.ps) + 80) < 0.05, `2f1 − f2 ${db(lower.power / r.ps)} dBc`);
    assert.equal(p(-1, 2)?.peakBin, 1405);
    assert.equal(p(-1, 1)?.peakBin, 202);
    assert.ok(Math.abs(t.signalPower / (r.ps * (1 + 10 ** -0.1)) - 1) < 1e-3, `P_s ${t.signalPower}`);
    const truth = truthOf(r, extra);
    assert.ok(Math.abs(t.snrDb - truth.snr) < 0.1, `SNR ${t.snrDb} against ${truth.snr}`);
    assert.ok(Math.abs(t.sinadDb - truth.sinad) < 0.1, `SINAD ${t.sinadDb} against ${truth.sinad}`);
    // SFDR stays against the stronger tone: the IM3 product at −80 dBc of tone 1.
    assert.ok(Math.abs(t.sfdr.dbc - 80) < 0.1, `SFDR ${t.sfdr.dbc}`);
  });

  it('products past Nyquist fold with their zone', () => {
    const r = record(8192, 3001, 0.9, 100, [[3500, -1]], 4);
    const t = measure(r, 'rectangular', 3001, true, { twoTone: true, harmonics: 3 });
    const p2 = t.harmonics.find((h) => h.m === 0 && h.n === 2);
    assert.ok(p2 && p2.centreBins === 1192 && p2.zone === 2 && p2.peakBin === 1192, `2f2 at ${p2?.centreBins}, zone ${p2?.zone}`);
    const sum = t.harmonics.find((h) => h.m === 1 && h.n === 1);
    assert.ok(sum && sum.centreBins === 1691 && sum.zone === 2);
  });

  it('a product on a tone or an earlier product is left out and names it (E15)', () => {
    // f2 = 2·f1: 2f1 is tone 2, f2 − f1 the first tone, 3f1 = f1 + f2.
    const r = record(8192, 1000, 0.9, 100, [[2000, -1]], 5);
    const t = measure(r, 'rectangular', 1000, true, { twoTone: true, harmonics: 3 });
    const p = (m: number, n: number) => t.harmonics.find((h) => h.m === m && h.n === n);
    assert.equal(p(2, 0)?.overlappedWith, 'tone 2');
    assert.equal(p(-1, 1)?.overlappedWith, 'the fundamental');
    assert.equal(p(3, 0)?.overlappedWith, 'f1 + f2');
    assert.equal(p(1, 1)?.counted, true);
  });

  it('the highest order (the Harmonics count) moves SINAD by under 0.03 dB; swapping the stronger tone by under 0.01 dB', () => {
    const extra = im(1001, 1203);
    const r = record(16384, 1001, 0.9, 90, extra, 6);
    const sinads = [3, 5, 10].map((h) => measure(r, 'rectangular', 1001, true, { twoTone: true, harmonics: h }).sinadDb);
    assert.ok(Math.max(...sinads) - Math.min(...sinads) < 0.03, `SINAD ${sinads.join(', ')}`);
    // The same record with tone 2 0.01 dB stronger than tone 1: the other tone is measured first.
    const a = record(16384, 1001, 0.9, 90, [[1203, 0.01], ...extra.slice(1)], 6);
    const ta = measure(a, 'rectangular', 1203, true, { twoTone: true, harmonics: 5 });
    const tb = measure(a, 'rectangular', 1001, true, { twoTone: true, harmonics: 5 });
    assert.equal(ta.tone2?.peakBin, 1001);
    assert.ok(Math.abs(ta.snrDb - tb.snrDb) < 0.01 && Math.abs(ta.sinadDb - tb.sinadDb) < 0.01, `SNR ${ta.snrDb} / ${tb.snrDb}, SINAD ${ta.sinadDb} / ${tb.sinadDb}`);
    assert.deepEqual(ta.harmonics.map((h) => [h.m, h.n, h.peakBin]), tb.harmonics.map((h) => [h.m, h.n, h.peakBin]));
  });

  it('no noise counted twice: a non-coherent Blackman-Harris record with 108 products reads SINAD as noise + products', () => {
    // f2 − f1 = 230.71 bins puts no product of order ≤ 10 within 70 bins of a tone (in a tone's skirt a product's region
    // would also hold the tone's leakage there).
    const extra = im(1001.37, 1232.08);
    const r = record(16384, 1001.37, 0.9, 75, extra, 8);
    const t = measure(r, 'blackman-harris', 1001.37, false, { twoTone: true, harmonics: 10, refineBin: () => ({ centre: 1232.08, coherent: false }) });
    assert.equal(t.harmonics.length, 108);
    assert.equal(t.tone2?.centreBins, 1232.08);
    const truth = truthOf(r, extra);
    assert.ok(Math.abs(t.sinadDb - truth.sinad) < 0.2 && Math.abs(t.snrDb - truth.snr) < 0.2, `SNR ${t.snrDb} against ${truth.snr}, SINAD ${t.sinadDb} against ${truth.sinad}`);
    // Against the noise as this window measures it (BH4's floor estimate is off the noise added by −0.08 dB here) with
    // the products as added on top: within 0.1 dB (the noise in the products' 756 bins scatters by a few hundredths).
    const pd = sumOf(extra.slice(1).map(([, dbc]) => r.ps * 10 ** (dbc / 10)));
    const own = db(t.signalPower / (t.noisePower + pd));
    assert.ok(Math.abs(t.sinadDb - own) < 0.1, `SINAD ${t.sinadDb} against ${own}`);
    // D9's fill of every claimed bin on top of the products' own regions would read about 0.4 dB low here.
    const twice = db(t.signalPower / (t.noisePower + t.harmonicPower));
    assert.ok(truth.sinad - twice > 0.2, `SINAD counting the noise twice ${twice}`);
  });

  it('one tone has no products, and its account is the same one: the harmonics over the noise outside them', () => {
    const r = record(8192, 1001, 0.9, 90, [[2002, -70]], 9);
    const t = measure(r, 'rectangular', 1001, true);
    assert.equal(t.tone2, null);
    assert.ok(t.harmonics.every((h) => h.m === undefined && h.n === undefined));
    const bins = t.harmonics.filter((h) => h.counted).length;
    assert.equal(bins, 9);
    const nad = t.noisePower + t.harmonicPower - t.fillDensity * bins;
    assert.ok(Math.abs(t.nadPower / nad - 1) < 1e-12, `P_NAD ${t.nadPower} against ${nad}`);
    assert.equal(t.sinadDb, db(t.signalPower / t.nadPower));
  });
});

describe('lib/dsp/metrics: one tone, no noise counted twice (BL330, D48)', () => {
  // A tone at bin 401 of 4096 with H2 … H10 at −50 dBc each (9·10⁻⁵ of the tone together) in white noise 30 dB under
  // the tone (10⁻³ of it), rectangular window, every component given 17 bins (a fixed half width of 8): the nine
  // harmonics hold 153 of the 2049 bins. In closed form SINAD = −10·log10(10⁻³ + 9·10⁻⁵) = 29.626 dB. Filling the
  // harmonics' bins on top of their own power (the account before BL330) adds 153/2048 of the noise once more:
  // SINAD 0.29 dB low.
  const N = 4096;
  const F0 = 401;
  const HARMONICS: [number, number][] = [2, 3, 4, 5, 6, 7, 8, 9, 10].map((k) => [k * F0, -50]);
  const CLOSED = -10 * Math.log10(1e-3 + 9e-5);
  const SEEDS = [21, 22, 23, 24, 25, 26, 27, 28];
  const one = (seed: number, over: Partial<ToneMetricsInput> = {}) => {
    const r = record(N, F0, 0.9, 30, HARMONICS, seed);
    return { r, t: measure(r, 'rectangular', F0, true, { toneBins: 8, ...over }) };
  };

  it('SINAD equals the record\'s own noise and distortion in the time domain within 0.05 dB, record by record', () => {
    // Rectangular and coherent, the bins outside the tone's and DC's sum to the time-domain residual exactly (Parseval)
    // but for those 18 bins, which the fill replaces by the mean bin: 18 bins of χ²₂ noise scatter by √18 bins of 2230
    // (0.19 %, 0.008 dB); the noise on the tone's own bin moves P_s by √(2·P_n/(P_s·2048)) (0.1 %, 0.004 dB).
    // Together 0.0094 dB (3000 records measured the same, the largest 0.041 dB): 0.05 dB is five standard deviations.
    for (const seed of SEEDS) {
      const { r, t } = one(seed);
      assert.equal(t.harmonics.filter((h) => h.counted).length, 9, `seed ${seed}`);
      const truth = db(r.ps / r.nad);
      assert.ok(Math.abs(t.sinadDb - truth) < 0.05, `seed ${seed}: SINAD ${t.sinadDb} against ${truth}`);
      // THD+N is the same ratio: nadPower is what the FFT tool and the plotter divide by.
      assert.equal(t.sinadDb, db(t.signalPower / t.nadPower));
      // The old sum counted the fill of the harmonics' 153 bins as well: a quarter of a dB low on every record.
      const twice = db(t.signalPower / (t.noisePower + t.harmonicPower));
      assert.ok(truth - twice > 0.2, `seed ${seed}: counting the noise twice ${twice} against ${truth}`);
    }
  });

  it('the mean SINAD of eight records equals the closed form within 0.1 dB, SNR too', () => {
    // One record's noise power scatters by √(2/N) = 2.2 % (0.088 dB of SINAD) and its cross term with the harmonics
    // by 2·√(P_h·P_n/N) (0.037 dB): 0.096 dB together, 0.034 dB for the mean of eight. 0.1 dB is three of those.
    let sinad = 0;
    let snr = 0;
    for (const seed of SEEDS) {
      const { t } = one(seed);
      sinad += t.sinadDb / SEEDS.length;
      snr += t.snrDb / SEEDS.length;
    }
    assert.ok(Math.abs(sinad - CLOSED) < 0.1, `mean SINAD ${sinad} against ${CLOSED}`);
    assert.ok(Math.abs(snr - 30) < 0.1, `mean SNR ${snr} against 30`);
  });

  it('without the fill nothing is added: SINAD over the unclaimed bins and the harmonics', () => {
    const { t } = one(21, { fill: false });
    assert.ok(Math.abs(t.nadPower / (t.noisePower + t.harmonicPower) - 1) < 1e-12);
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

describe('what a measurement leaves held (F2, B-MEM)', () => {
  const kaiser = (n: number) => generateWindow('kaiser', n, { ...DEFAULT_WINDOW_PARAMS, kaiserBeta: 5.99 });
  const sums = (w: Float64Array) => {
    let s1 = 0;
    let s2 = 0;
    for (const v of w) {
      s1 += v;
      s2 += v * v;
    }
    return { s1, s2 };
  };

  it("a 307 200-point segment's off-grid and on-grid responses are not kept, nor the complex plan made for them", () => {
    const n = 307_200;
    const w = kaiser(n);
    const { s1, s2 } = sums(w);
    const t = windowResponse(w, 0.37, s1, s2, false);
    const d = windowResponse(w, 0, s1, s2, false);
    assert.ok(keptResponseBytes() <= RESPONSE_KEEP_BYTES, `kept ${keptResponseBytes()} bytes`);
    assert.equal(fftPlanKept(n), false);
    // Asked again: the same values, made again.
    const t2 = windowResponse(w, 0.37, s1, s2, false);
    assert.notEqual(t2, t);
    assert.deepEqual(t2.re, t.re);
    assert.deepEqual(t2.im, t.im);
    assert.ok(d.re && d.re.length === n);
  });

  it('the off-grid response is the same to the last bit with the kept plan as with the plan made once', () => {
    const n = 61_440;
    const w = kaiser(n);
    const { s1, s2 } = sums(w);
    const once = windowResponse(w, -0.21, s1, s2, false);
    fftPlan(n);
    assert.equal(fftPlanKept(n), true);
    const kept = windowResponse(new Float64Array(w), -0.21, s1, s2, false);
    assert.notEqual(kept, once);
    assert.deepEqual(kept.re, once.re);
    assert.deepEqual(kept.im, once.im);
  });

  it("a small window's pair is still kept for the next measurement", () => {
    const n = 4096;
    const w = kaiser(n);
    const { s1, s2 } = sums(w);
    const t = windowResponse(w, 0.25, s1, s2, false);
    const d = windowResponse(w, 0, s1, s2, false);
    assert.equal(windowResponse(w, 0.25, s1, s2, false), t);
    assert.equal(windowResponse(w, 0, s1, s2, false), d);
    assert.equal(keptResponseBytes(), 4 * 8 * n);
  });
});
