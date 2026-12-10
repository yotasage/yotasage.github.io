// Step T1a: Figure ramp against the ADC histogram test (adc/histogram.ts `analyseHistogram`) at every slider position:
// the counts of adc/synth.ts `rampCodes` with the same seed, the DNL, H_ideal and β₉₉ (Z99/√H_ideal); the truth's
// missing and wide codes.
import assert from 'node:assert/strict';
import test from 'node:test';
import { analyseHistogram, codeHistogram, sineLevels, Z99 } from '../adc/histogram';
import { stepGroups, steppedLevels } from '../adc/stepped';
import { adcTruth, rampCodes, sineCodes } from '../adc/synth';
import { idealCounts } from '../chart/adc';
import { DEFAULT_ADC_SETTINGS } from '../adc/types';
import { figProblems } from './figCheck';
import {
  normCdf, RAMP_ADC, RAMP_DEFAULT, RAMP_INPUT, RAMP_SAMPLES, rampCount, rampFig, rampReady, rampTruth, SINE_ADC, SINE_INPUT, sineData, sineFig, steppedData, steppedFig, STEPPED_SPEC,
} from './adcFig';

// T6: the page counts in slices (rampCount with a time budget); counted in the smallest slices to the end first, every
// position passed on the way is kept, and the next test checks each against the histogram test.
test('ramp: counted in slices, every position passed is kept and the count only grows', () => {
  const last = RAMP_SAMPLES.length - 1;
  let n = 0;
  let calls = 0;
  while (n < RAMP_SAMPLES[last]) {
    const m = rampCount(last, 0);
    assert.ok(m > n && m <= RAMP_SAMPLES[last], `slice ${calls}: ${n} → ${m}`);
    n = m;
    calls++;
  }
  assert.ok(calls > 100, `${calls} slices`);
  RAMP_SAMPLES.forEach((_, p) => assert.ok(rampReady(p), `position ${p} kept`));
});

test('ramp: at every slider position the counts, DNL, H_ideal and β₉₉ are the histogram test\'s', () => {
  const truth = rampTruth();
  const at = adcTruth(truth.t);
  assert.deepEqual(truth.missing, [11]);
  assert.deepEqual(at.missing, RAMP_ADC.missing);
  assert.ok(truth.wide > 2 && truth.wide < 29 && Math.abs(truth.wide - 11) > 3, 'the wide code stands apart from the missing one');
  assert.deepEqual(RAMP_SAMPLES, [1e3, 3e3, 1e4, 3e4, 1e5, 3e5, 1e6]);
  let lastErr = Infinity;
  RAMP_SAMPLES.forEach((n, p) => {
    const f = rampFig(p);
    assert.equal(rampFig(p), f, 'cached per position');
    const codes = rampCodes(truth.t, { n, fromLsb: RAMP_INPUT.fromLsb, toLsb: RAMP_INPUT.toLsb, seed: RAMP_INPUT.seed });
    const h = codeHistogram(codes, null, 0, 32).counts;
    assert.deepEqual(f.series.counts, Array.from(h), `n ${n}: counts`);
    const r = analyseHistogram(codes, null, { ...DEFAULT_ADC_SETTINGS, mode: 'histogram', input: 'ramp', bits: 5, codeMin: 0 });
    const T = r.transitions.terminal;
    for (let k = 1; k < 31; k++) assert.ok(Math.abs(f.series.dnl[k] - T.dnl[k]) <= 1e-12, `n ${n}: DNL[${k}] ${f.series.dnl[k]} against ${T.dnl[k]}`);
    assert.ok(Math.abs(f.values.hIdeal.v - r.histogram!.hIdeal) <= 1e-9, `n ${n}: H_ideal`);
    assert.ok(Math.abs(f.values.beta99.v - r.histogram!.beta99Lsb) <= 1e-12, `n ${n}: β₉₉`);
    assert.ok(Math.abs(f.values.beta99.v - Z99 / Math.sqrt(r.histogram!.hIdeal)) <= 1e-12);
    assert.deepEqual(r.transitions.missing, [11], `n ${n}: the missing code found`);
    assert.equal(f.series.counts[11], 0);
    for (let k = 1; k < 31; k++) assert.ok(Math.abs(f.series.trueDnl[k] - at.terminal.dnl[k]) <= 1e-15);
    let err = 0;
    for (let k = 1; k < 31; k++) err = Math.max(err, Math.abs(T.dnl[k] - at.terminal.dnl[k]));
    assert.ok(Math.abs(f.values.maxErr.v - err) <= 1e-12, `n ${n}: the largest DNL error`);
    if (p >= 2) assert.ok(err < lastErr * 1.2, 'the DNL error shrinks with the samples');
    lastErr = err;
    assert.ok(f.values.wideDnl.v > 0, `n ${n}: the wide code's measured DNL > 0`);
    assert.deepEqual(figProblems(f), [], `n ${n}`);
  });
  assert.ok(lastErr < 0.03, 'at 10⁶ samples the DNL is within 0.03 LSB of the truth');
  assert.equal(rampFig().values.n.v, RAMP_SAMPLES[RAMP_DEFAULT]);
});

// Step T1b: Figures sine and stepped.
test('sine: the counts of sineCodes, the levels and sine of sineLevels, the ideal counts of idealCounts and analyseHistogram\'s sine test', () => {
  const f = sineFig();
  const sd = sineData();
  const m = 2 ** SINE_ADC.bits;
  const codes = sineCodes(sd.t, SINE_INPUT);
  const h = codeHistogram(codes, null, 0, m).counts;
  assert.deepEqual(f.series.counts, Array.from(h));
  const lv = sineLevels(h);
  for (let k = 1; k < m; k++) assert.ok(Math.abs(sd.levels[k] - lv.t[k]) <= 1e-12, `T[${k}]`);
  const r = analyseHistogram(codes, null, { ...DEFAULT_ADC_SETTINGS, mode: 'histogram', input: 'sine', bits: SINE_ADC.bits, codeMin: 0 });
  const hist = r.histogram!;
  assert.ok(Math.abs(sd.amplitude - hist.sine!.amplitudeLsb) <= 1e-9 && Math.abs(sd.centre - hist.sine!.centreLsb) <= 1e-9, 'the sine found');
  const ideal = idealCounts(hist, m);
  for (let k = 0; k < m; k++) assert.ok(Math.abs(f.series.ideal[k] - ideal[k]) <= 1e-9 * Math.max(1, ideal[k]), `ideal count ${k}`);
  // Overdriven at both ends: the end codes hold far more than any inner code, as IEEE 1241 6.4 asks.
  assert.ok(hist.clipped.low && hist.clipped.high);
  let inner = 0;
  for (let k = 1; k < m - 1; k++) inner = Math.max(inner, h[k]);
  assert.ok(h[0] > 2 * inner && h[m - 1] > 2 * inner, 'tall end codes');
  // The bathtub: the middle code holds fewer than the codes near the ends.
  assert.ok(h[m >> 1] < h[3] && h[m >> 1] < h[m - 4]);
  assert.ok(Math.abs(f.values.over.v - Math.max(hist.sine!.overdriveLowLsb, hist.sine!.overdriveHighLsb)) <= 1e-9, 'overdrive');
  assert.deepEqual(figProblems(f), []);
});

test('stepped: T[k] is steppedLevels\'s on the same readings, near the truth; the noise curve crosses ½ at the true T', () => {
  const f = steppedFig();
  const sd = steppedData();
  const { groups } = stepGroups(sd.input, Int32Array.from(sd.codes), 'auto');
  assert.equal(groups.length, sd.x.length, 'one group per step');
  const lv = steppedLevels(groups, 16);
  const k = STEPPED_SPEC.k;
  assert.ok(Math.abs(sd.tk - lv.t[k]) <= 1e-12, `T[${k}] ${sd.tk} against ${lv.t[k]}`);
  assert.ok(Math.abs(sd.tk - sd.t[k]) <= 3 * lv.u[k] + 0.02, 'within its uncertainty of the truth');
  near01(normCdf(0), 0.5, 2e-7);
  near01(normCdf(1), 0.8413447460685429, 2e-7);
  near01(normCdf(-1.96), 0.024997895148220435, 2e-7);
  sd.p.forEach((p, j) => assert.ok(p >= 0 && p <= 1 && Number.isFinite(sd.x[j])));
  assert.equal(sd.p[0], 0);
  assert.equal(sd.p[sd.p.length - 1], 1);
  assert.deepEqual(figProblems(f), []);
});

function near01(a: number, b: number, tol = 1e-15): void {
  assert.ok(Math.abs(a - b) <= tol, `${a} against ${b}`);
}
