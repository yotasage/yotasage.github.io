// Step K21 (BL443): the typed INL and DNL limits checked on ADC results: LSB, % FS and volts, rows, the value alone, what
// the data do not give and a histogram without a typed input.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { Limits } from '../limits';
import { analyseHistogram } from './histogram';
import { checkAdcLimits, limitScale } from './limits';
import { analyseStepped } from './stepped';
import { adcLevels, rampCodes, steppedAdc } from './synth';
import { DEFAULT_ADC_SETTINGS, type AdcSettings } from './types';

const S = (o: Partial<AdcSettings>): AdcSettings => ({ ...DEFAULT_ADC_SETTINGS, ...o });
const L = (o: Partial<Limits>): Limits => ({ inl: null, dnl: null, ...o });
const t = adcLevels({ bits: 6, seed: 5, dnlSigma: 0.12, bowLsb: 0.5, missing: [20] });
const swept = (toLsb: number) => steppedAdc(t, { fromLsb: -1, toLsb, stepLsb: 0.1, perStep: 20, noiseLsb: 0.3, seed: 6, lsbV: 0.01, zeroV: 0 });
const stepped = (toLsb = 64, o: Partial<AdcSettings> = {}) => {
  const st = swept(toLsb);
  return analyseStepped(st.input, (i) => st.codes[i], null, S({ mode: 'stepped', bits: 6, ...o }));
};
const codes = rampCodes(t, { n: 60_000, fromLsb: -2, toLsb: 66, seed: 7 });
const ramp = (o: Partial<AdcSettings> = {}) => analyseHistogram(codes, null, S({ mode: 'histogram', input: 'ramp', bits: 6, ...o }));

test('no limit: no verdict; LSB limits: |value| + 1.96·u per code on either line, codes from codeMin', () => {
  const r = stepped(64, {});
  assert.equal(checkAdcLimits(r, 'terminal', L({})), null);
  for (const line of ['terminal', 'bestFit'] as const) for (const check of [undefined, 'value'] as const) {
    const v = checkAdcLimits(r, line, L({ inl: 0.4, dnl: 0.3, check }))!;
    const l = r.transitions[line];
    const k95 = check ? 0 : 1.96;
    assert.equal(v.inl[0], null);
    assert.equal(v.dnl[63], null);
    for (let k = 1; k < 64; k++) assert.equal(v.inl[k], Math.abs(l.inl[k]) + k95 * l.inlU[k] <= 0.4 ? 'pass' : 'fail');
    for (let k = 1; k < 63; k++) assert.equal(v.dnl[k], Math.abs(l.dnl[k]) + k95 * l.dnlU[k] <= 0.3 ? 'pass' : 'fail');
    assert.ok(v.failCodes.includes(20) && v.pass === false && v.checked === 63);
  }
  const strict = checkAdcLimits(r, 'bestFit', L({ dnl: 0.3 }))!;
  const loose = checkAdcLimits(r, 'bestFit', L({ dnl: 0.3, check: 'value' }))!;
  assert.ok(strict.dnlFails > loose.dnlFails, `${strict.dnlFails} against ${loose.dnlFails}`);
  assert.equal(checkAdcLimits(r, 'terminal', L({ inl: 5, dnl: 5 }))!.pass, true);
});

test('% FS and volts: the typed full scale, the assumed one, else M code widths; rows leave codes unchecked', () => {
  const r = stepped(64, { fullScale: 0.8 });
  const same = (a: Limits, b: Limits) => assert.deepEqual(checkAdcLimits(r, 'terminal', a), checkAdcLimits(r, 'terminal', b));
  const lsb = r.transitions.terminal.lsb;
  same(L({ inl: 0.5, inlForm: { unit: 'pctfs' } }), L({ inl: (0.005 * 0.8) / lsb }));
  same(L({ dnl: 0.004, dnlForm: { unit: 'v' } }), L({ dnl: 0.004 / lsb }));
  assert.equal(limitScale(stepped(64), 'terminal').fs, 0.64);
  const v = checkAdcLimits(r, 'terminal', L({ inlForm: { rows: [{ from: 10, to: 19, v: 0.0001 }] } }))!;
  assert.deepEqual([v.checked, v.inlFails, v.failCodes[0]], [10, 10, 10]);
});

test('transitions not found: no pass over what is missing, a fail still is one', () => {
  const r = stepped(40);
  assert.ok(r.transitions.notFound.length > 20);
  const v = checkAdcLimits(r, 'terminal', L({ inl: 9, dnl: 9 }))!;
  assert.equal(v.pass, null);
  assert.equal(v.noValue.inl, r.transitions.notFound.length);
  assert.equal(checkAdcLimits(r, 'terminal', L({ dnl: 0.5 }))!.pass, false);
});

test('a histogram: LSB and % FS as they are; volts only with a typed input, and then the same codes', () => {
  const plain = ramp();
  const v = checkAdcLimits(plain, 'terminal', L({ inl: 0.4, inlForm: { unit: 'v' }, dnl: 9 }))!;
  assert.deepEqual([v.why?.key, v.pass, v.inlFails, v.dnlFails], ['limit-volts', null, 0, 0]);
  const pct = checkAdcLimits(plain, 'terminal', L({ inl: 100 / 64, inlForm: { unit: 'pctfs' } }))!;
  assert.deepEqual(pct, checkAdcLimits(plain, 'terminal', L({ inl: 1 })));
  const typed = ramp({ ramp: { from: -0.02, to: 0.66, u: null } });
  assert.ok(Math.abs(limitScale(typed, 'terminal').q - 0.01) < 1e-4);
  const inV = checkAdcLimits(typed, 'terminal', L({ inl: 0.005, inlForm: { unit: 'v' } }))!;
  const q = limitScale(typed, 'terminal').q;
  assert.deepEqual(inV, checkAdcLimits(typed, 'terminal', L({ inl: 0.005 / q })));
  assert.equal(inV.why, null);
});
