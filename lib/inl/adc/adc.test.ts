// Step L11a of docs/inl-dnl/milestones.md: the ADC tests (lib/inl/adc/) on synthetic ADCs with a known transfer: the
// ramp and sine code density tests and the stepped test recover the truth's DNL and INL within their uncertainty, the
// missing code is found, the overdrive check fires, and the O(M) uncertainties equal the full covariance matrix's.
import assert from 'node:assert/strict';
import test from 'node:test';
import { analyseHistogram, guessInput, resolveCodes, sineLevels } from './histogram';
import { analyseStepped, stepGroups } from './stepped';
import { adcLevels, adcTruth, quantise, rampCodes, sineCodes, steppedAdc } from './synth';
import { bestFitLine, covEntry, terminalLine, type LevelCov } from './transitions';
import { DEFAULT_ADC_SETTINGS, type AdcLine, type AdcSettings } from './types';
import type { AdcTruthLine } from './synth';

const S = (o: Partial<AdcSettings> = {}): AdcSettings => ({ ...DEFAULT_ADC_SETTINGS, ...o });

/** Largest |estimate − truth|/u and the mean z² over the finite values of a line's DNL and INL. */
function zOf(est: AdcLine, truth: AdcTruthLine): { dnl: number; inl: number; meanZ2: number } {
  let dnl = 0;
  let inl = 0;
  let s = 0;
  let n = 0;
  const one = (e: number, u: number, t: number): number => {
    if (e !== e || !(u > 0)) return 0;
    const z = Math.abs(e - t) / u;
    s += z * z;
    n++;
    return z;
  };
  for (let k = 0; k < est.dnl.length; k++) {
    dnl = Math.max(dnl, one(est.dnl[k], est.dnlU[k], truth.dnl[k]));
    inl = Math.max(inl, one(est.inl[k], est.inlU[k], truth.inl[k]));
  }
  return { dnl, inl, meanZ2: s / n };
}

test('codes: bits and the lowest code from the data or typed', () => {
  assert.deepEqual(resolveCodes(0, 255, null, null), { bits: 8, codeMin: 0 });
  assert.deepEqual(resolveCodes(3, 200, null, null), { bits: 8, codeMin: 0 });
  assert.deepEqual(resolveCodes(-100, 90, null, null), { bits: 8, codeMin: -128 });
  assert.deepEqual(resolveCodes(-3, 2, null, null), { bits: 3, codeMin: -4 });
  assert.deepEqual(resolveCodes(0, 100, 10, null), { bits: 10, codeMin: 0 });
  assert.deepEqual(resolveCodes(5, 19, null, 4), { bits: 4, codeMin: 4 });
  assert.throws(() => resolveCodes(Infinity, -Infinity, null, null));
});

test('quantise: the code is the number of transitions at or below the input', () => {
  const t = Float64Array.from([NaN, 0.5, 1.5, 2.5]);
  assert.deepEqual([-1, 0.49, 0.5, 1.2, 2.5, 9].map((x) => quantise(t, x)), [0, 0, 1, 1, 3, 3]);
});

test('ramp histogram: DNL and INL on both lines within their uncertainty of the truth', () => {
  const t = adcLevels({ bits: 6, seed: 1, dnlSigma: 0.1, bowLsb: 0.4 });
  const truth = adcTruth(t);
  const codes = rampCodes(t, { n: 300_000, fromLsb: -1.5, toLsb: 64.5, seed: 2 });
  const r = analyseHistogram(codes, null, S());
  assert.equal(r.mode, 'histogram');
  assert.equal(r.histogram!.input, 'ramp', `guess ${JSON.stringify(r.histogram!.inputReason)}`);
  assert.equal(r.histogram!.inputFrom, 'assumed');
  assert.equal(r.transitions.bits, 6);
  assert.deepEqual(r.histogram!.clipped, { low: true, high: true });
  assert.equal(r.transitions.missing.length, 0);
  const zt = zOf(r.transitions.terminal, truth.terminal);
  const zb = zOf(r.transitions.bestFit, truth.bestFit);
  assert.ok(zt.dnl < 4.5 && zt.inl < 4.5, `terminal z ${JSON.stringify(zt)}`);
  assert.ok(zb.dnl < 4.5 && zb.inl < 4.5, `best-fit z ${JSON.stringify(zb)}`);
  assert.ok(zt.meanZ2 > 0.4 && zt.meanZ2 < 1.8, `terminal mean z² ${zt.meanZ2}`);
  // The terminal line is T[1] = 0.5 … T[M − 1] = M − 1.5: 1 LSB, and Σ DNL = 0.
  assert.ok(Math.abs(r.transitions.terminal.lsb - 1) < 1e-12);
  // The ramp's span: −1.5 … 64.5 LSB on the truth's scale.
  assert.ok(Math.abs(r.histogram!.ramp!.fromLsb + 1.5) < 0.1 && Math.abs(r.histogram!.ramp!.toLsb - 64.5) < 0.1, JSON.stringify(r.histogram!.ramp));
  assert.ok(r.histogram!.beta99Lsb > 0 && r.histogram!.beta99Lsb < 0.1);
});

test('sine histogram: the arcsine-corrected DNL and INL, amplitude and offset within their uncertainty', () => {
  const t = adcLevels({ bits: 8, seed: 3, dnlSigma: 0.08, bowLsb: 0.6 });
  const truth = adcTruth(t);
  const codes = sineCodes(t, { n: 1_000_000, amplitudeLsb: 130, centreLsb: 127.8, seed: 4 });
  const r = analyseHistogram(codes, null, S());
  const h = r.histogram!;
  assert.equal(h.input, 'sine', JSON.stringify(h.inputReason));
  const zt = zOf(r.transitions.terminal, truth.terminal);
  const zb = zOf(r.transitions.bestFit, truth.bestFit);
  assert.ok(zt.dnl < 4.5 && zt.inl < 4.5, `terminal z ${JSON.stringify(zt)}`);
  assert.ok(zb.dnl < 4.5 && zb.inl < 4.5, `best-fit z ${JSON.stringify(zb)}`);
  assert.ok(zt.meanZ2 > 0.4 && zt.meanZ2 < 1.8, `terminal mean z² ${zt.meanZ2}`);
  const s = h.sine!;
  assert.ok(Math.abs(s.amplitudeLsb - 130) < 4 * s.amplitudeU && s.amplitudeU < 0.5, `A ${s.amplitudeLsb} ± ${s.amplitudeU}`);
  assert.ok(Math.abs(s.offsetLsb - 0.3) < 4 * s.offsetU && s.offsetU < 0.5, `offset ${s.offsetLsb} ± ${s.offsetU}`);
  assert.ok(Math.abs(s.overdriveLowLsb - 2.7) < 0.5 && Math.abs(s.overdriveHighLsb - 3.3) < 0.5, `${s.overdriveLowLsb}, ${s.overdriveHighLsb}`);
  assert.equal(r.notes.length, 0, JSON.stringify(r.notes));
  // Read as a ramp the same histogram bows: its INL is far larger.
  const g = guessInput(h.counts, 8, 0);
  assert.ok((g.reason.params.rampInlLsb as number) > 5 * (g.reason.params.sineInlLsb as number), JSON.stringify(g.reason));
  // S4 eq. 2.8: β for 1 M samples at 8 bits, 99 %: 2.576·√(π·128/1e6).
  assert.ok(Math.abs(h.beta99Lsb - 2.5758293035489004 * Math.sqrt((Math.PI * 128) / 1e6)) < 1e-12);
});

test('missing codes: a code of zero width is found by the ramp, the sine and the stepped test', () => {
  const t = adcLevels({ bits: 6, seed: 5, dnlSigma: 0.05, missing: [20, 41] });
  assert.deepEqual(adcTruth(t).missing, [20, 41]);
  const ramp = analyseHistogram(rampCodes(t, { n: 100_000, fromLsb: -1, toLsb: 64, seed: 6 }), null, S({ input: 'ramp' }));
  assert.deepEqual(ramp.transitions.missing, [20, 41]);
  assert.equal(ramp.histogram!.counts[20], 0);
  assert.ok(ramp.notes.some((n) => n.key === 'adc-missing' && n.params.count === 2));
  const sine = analyseHistogram(sineCodes(t, { n: 200_000, amplitudeLsb: 33, centreLsb: 31.5, seed: 7 }), null, S({ input: 'sine' }));
  assert.deepEqual(sine.transitions.missing, [20, 41]);
  const st = steppedAdc(t, { fromLsb: -1, toLsb: 64, stepLsb: 0.1, perStep: 30, noiseLsb: 0.3, seed: 8, lsbV: 0.01, zeroV: 0 });
  const r = analyseStepped(st.input, (i) => st.codes[i], null, S({ mode: 'stepped' }));
  assert.deepEqual(r.transitions.missing, [20, 41]);
});

test('overdrive: a sine that does not reach the end codes is reported', () => {
  const t = adcLevels({ bits: 8, seed: 9, dnlSigma: 0.05 });
  const r = analyseHistogram(sineCodes(t, { n: 300_000, amplitudeLsb: 120, centreLsb: 127.5, seed: 10 }), null, S({ input: 'sine', bits: 8 }));
  assert.deepEqual(r.histogram!.clipped, { low: false, high: false });
  const note = r.notes.find((n) => n.key === 'adc-not-clipped');
  assert.ok(note && note.params.low === 1 && note.params.high === 1, JSON.stringify(r.notes));
  assert.ok((note.params.lowest as number) >= 7 && (note.params.highest as number) <= 248, JSON.stringify(note));
  assert.equal(r.histogram!.sine!.overdriveLowLsb, 0);
  // One end clipped, the other not.
  const one = analyseHistogram(sineCodes(t, { n: 300_000, amplitudeLsb: 126, centreLsb: 125, seed: 11 }), null, S({ input: 'sine', bits: 8 }));
  assert.deepEqual(one.histogram!.clipped, { low: true, high: false });
});

test('stepped input: transition levels, DNL and INL within their uncertainty; exact settings and a noisy meter', () => {
  const t = adcLevels({ bits: 6, seed: 12, dnlSigma: 0.1, bowLsb: 0.3 });
  for (const meterNoiseV of [0, 2e-5]) {
    const st = steppedAdc(t, { fromLsb: -1, toLsb: 64, stepLsb: 0.1, perStep: 50, noiseLsb: 0.3, seed: 13, lsbV: 0.01, zeroV: 0.1, meterNoiseV });
    const r = analyseStepped(st.input, (i) => st.codes[i], null, S({ mode: 'stepped' }));
    assert.equal(r.stepped!.steps, 651, `steps with meter noise ${meterNoiseV}: ${r.stepped!.steps}`);
    assert.equal(r.transitions.unit, 'input');
    assert.equal(r.transitions.notFound.length, 0);
    assert.deepEqual(r.transitions.nonMonotonic, []);
    let zt = 0;
    for (let k = 1; k < 64; k++) zt = Math.max(zt, Math.abs(r.transitions.t[k] - st.tV[k]) / r.transitions.tU[k]);
    assert.ok(zt < 4.5, `levels z ${zt}`);
    const truth = adcTruth(st.tV);
    const z = zOf(r.transitions.terminal, truth.terminal);
    const zb = zOf(r.transitions.bestFit, truth.bestFit);
    assert.ok(z.dnl < 4.5 && z.inl < 4.5 && zb.inl < 4.5, `z ${JSON.stringify(z)} ${JSON.stringify(zb)}`);
    assert.ok(Math.abs(r.transitions.terminal.lsb - truth.terminal.lsb) < 1e-4);
  }
});

test('stepped input: steps cut where the input moves, transitions outside the input are not found', () => {
  const g = stepGroups(Float64Array.from([0, 0, 0, 1, 1, 2]), Int32Array.from([0, 0, 1, 1, 2, 3]), 'auto');
  assert.equal(g.tol, 0);
  assert.deepEqual(g.groups.map((x) => [x.x, x.n]), [[0, 3], [1, 2], [2, 1]]);
  const t = adcLevels({ bits: 4, seed: 14, dnlSigma: 0.05 });
  const st = steppedAdc(t, { fromLsb: 3, toLsb: 10, stepLsb: 0.25, perStep: 40, noiseLsb: 0.2, seed: 15, lsbV: 1, zeroV: 0 });
  const r = analyseStepped(st.input, (i) => st.codes[i], null, S({ mode: 'stepped', bits: 4 }));
  assert.ok(r.transitions.notFound.includes(1) && r.transitions.notFound.includes(15), JSON.stringify(r.transitions.notFound));
  assert.ok(r.notes.some((n) => n.key === 'adc-not-found'));
  // Readings without a code are counted, not used.
  const half = analyseStepped(st.input, (i) => (i % 2 ? NaN : st.codes[i]), null, S({ mode: 'stepped', bits: 4 }));
  assert.equal(half.stepped!.unmatched, Math.floor(st.input.length / 2));
});

test('uncertainty: the O(M) terminal and best-fit variances equal the full covariance matrix', () => {
  const t = adcLevels({ bits: 4, seed: 16, dnlSigma: 0.2 });
  const codes = sineCodes(t, { n: 5_000, amplitudeLsb: 8.4, centreLsb: 7.6, seed: 17 });
  const h = new Float64Array(16);
  for (const c of codes) h[c]++;
  const sine = sineLevels(h);
  const u = Float64Array.from({ length: 16 }, (_, k) => (k ? 0.01 + 0.003 * k : NaN));
  const tIndep = Float64Array.from(sine.t, (v, k) => (k === 6 ? NaN : v));
  for (const [tt, cov] of [[sine.t, sine.cov], [tIndep, { kind: 'independent', u } as LevelCov]] as const) {
    const idx = [...Array(16).keys()].filter((k) => k >= 1 && tt[k] === tt[k]);
    const n = idx.length;
    const sig = idx.map((i) => idx.map((j) => covEntry(cov, i, j)));
    // Residual operator R = I − H for both lines, var = (R Σ Rᵀ)_kk.
    const resVar = (R: number[][]): number[] => R.map((row) => row.reduce((acc, ri, a) => acc + ri * row.reduce((s, rj, b) => s + sig[a][b] * rj, 0), 0));
    const xs = idx.map((k) => k);
    const xm = xs.reduce((a, b) => a + b, 0) / n;
    const sxx = xs.reduce((a, x) => a + (x - xm) ** 2, 0);
    const Rb = idx.map((_, p) => idx.map((__, q) => (p === q ? 1 : 0) - 1 / n - ((xs[p] - xm) * (xs[q] - xm)) / sxx));
    const first = 0;
    const last = n - 1;
    const Rt = idx.map((k, p) => idx.map((__, q) => {
      const w = (k - idx[first]) / (idx[last] - idx[first]);
      return (p === q ? 1 : 0) - (q === first ? 1 - w : 0) - (q === last ? w : 0);
    }));
    const bf = bestFitLine(tt, cov, 0);
    const tl = terminalLine(tt, cov, 0);
    resVar(Rb).forEach((v, p) => assert.ok(Math.abs(Math.sqrt(Math.max(0, v)) / Math.abs(bf.lsb) - bf.inlU[idx[p]]) < 1e-9, `best-fit u at ${idx[p]}`));
    resVar(Rt).forEach((v, p) => assert.ok(Math.abs(Math.sqrt(Math.max(0, v)) / Math.abs(tl.lsb) - tl.inlU[idx[p]]) < 1e-9, `terminal u at ${idx[p]}`));
  }
});

test('masks: only the kept ranges are counted', () => {
  const codes = Float64Array.from([0, 1, 2, 3, 3, 3, 9.5, 1, 2]);
  const r = analyseHistogram(codes, { starts: Int32Array.from([0, 6]), ends: Int32Array.from([4, 9]) }, S({ input: 'ramp', bits: 2 }));
  assert.deepEqual(Array.from(r.histogram!.counts), [1, 2, 2, 1]);
  assert.equal(r.dropped.nonInteger, 1);
});
