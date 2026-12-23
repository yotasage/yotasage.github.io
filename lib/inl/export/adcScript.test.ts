// K23 (BL407): the readings a stepped ADC test keeps, their CSV, and the numpy script's text. The script's numbers are
// checked by running it: scripts/harness/inl/py-adc.mjs.
import assert from 'node:assert/strict';
import test from 'node:test';
import { analyseHistogram } from '../adc/histogram';
import { analyseStepped } from '../adc/stepped';
import { adcLevels, sineCodes, steppedAdc } from '../adc/synth';
import { DEFAULT_ADC_SETTINGS, type AdcResult, type AdcSettings } from '../adc/types';
import { adcScriptText, type AdcScriptInput } from './adcScript';
import { adcStepsText } from './adcTables';

const S = (o: Partial<AdcSettings>): AdcSettings => ({ ...DEFAULT_ADC_SETTINGS, ...o });
const levels = adcLevels({ bits: 6, seed: 61, dnlSigma: 0.1, bowLsb: 0.3, missing: [33] });
const q = steppedAdc(levels, { fromLsb: -1, toLsb: 64, stepLsb: 0.25, perStep: 10, noiseLsb: 0.3, seed: 62, lsbV: 0.01, zeroV: 0.005 });
const stepped = (o: Partial<AdcSettings> = {}) => analyseStepped(q.input, (i) => q.codes[i] + (o.codeMin ?? 0), null, S({ mode: 'stepped', ...o }));
const text = (result: AdcResult, o: Partial<AdcScriptInput> = {}) =>
  adcScriptText({ name: 'log', unit: 'V', result, line: 'terminal', k: 1.96, file: 'log.csv', written: '2026-12-23T00:00:00Z', commit: 'abc1234', url: 'http://localhost/', ...o });

test('a stepped test keeps its readings by step and code, in real codes, and none is lost', () => {
  const r = stepped({ codeMin: -32 });
  const d = r.stepped!.readings;
  assert.equal(d.x.length, r.stepped!.steps);
  assert.equal(d.start.length, d.x.length + 1);
  assert.equal(d.start[d.x.length], d.code.length);
  assert.equal(Array.from(d.n).reduce((a, b) => a + b, 0), q.codes.length);
  assert.ok(Array.from(d.code).every((c) => c >= -32 && c <= 31));
  const csv = adcStepsText(r, 'V', ',').trimEnd().split('\r\n');
  assert.equal(csv[0], 'Step,Input (V),Code,Readings');
  assert.equal(csv.length, d.code.length + 1);
  assert.deepEqual(csv[1].split(',').map(Number), [1, d.x[0], d.code[0], d.n[0]]);
  assert.equal(adcStepsText(r, '', '\t').split('\r\n')[0], 'Step\tInput\tCode\tReadings');
});

test('the script has only the parts its test uses, and is the same text each time', () => {
  const sine = analyseHistogram(sineCodes(levels, { n: 20_000, amplitudeLsb: 34, centreLsb: 31.6, seed: 12 }), null, S({}));
  const h = text(sine);
  assert.equal(h, text(sine));
  assert.ok(h.includes('SINE =') && !h.includes('def half') && !h.includes('CORRELATED'));
  const m = text(stepped());
  assert.ok(m.includes('CORRELATED =') && !m.includes('SINE =') && !m.includes('RAMP ='));
  assert.ok(text(stepped({ level: 'half' })) !== m);
});

test('a name, unit or file name cannot leave its Python string', () => {
  const evil = 'a"""\nimport os\r\n\\" # \u2028';
  const t = text(stepped(), { name: evil, unit: evil, file: evil });
  assert.ok(!t.split(/\r?\n/).some((l) => l.startsWith('import os')));
  assert.ok(!t.includes('\u2028'));
});
