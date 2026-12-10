// Step T1a: Figure ramp against the ADC histogram test (adc/histogram.ts `analyseHistogram`) at every slider position:
// the counts of adc/synth.ts `rampCodes` with the same seed, the DNL, H_ideal and β₉₉ (Z99/√H_ideal); the truth's
// missing and wide codes.
import assert from 'node:assert/strict';
import test from 'node:test';
import { analyseHistogram, codeHistogram, Z99 } from '../adc/histogram';
import { adcTruth, rampCodes } from '../adc/synth';
import { DEFAULT_ADC_SETTINGS } from '../adc/types';
import { figProblems } from './figCheck';
import { RAMP_ADC, RAMP_DEFAULT, RAMP_INPUT, RAMP_SAMPLES, rampFig, rampTruth } from './adcFig';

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
