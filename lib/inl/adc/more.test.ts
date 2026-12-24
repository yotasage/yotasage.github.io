// Step K21: the ADC test's typed settings beyond mode and input in the session, the link and the kept settings: kept
// when typed, absent when not, older text read as before, bad values refused with their path, and each one accepted by
// the core's own check.
import assert from 'node:assert/strict';
import test from 'node:test';
import { adcRequestOf, type AdcEdit } from '../../../components/Inl/adcRuns';
import type { InlEditState } from '../../../components/Inl/useInlSession';
import { linkHash, logKey, parseLinkHash, parseStoredSettings, typedAdc } from '../export/session';
import { settingsText } from '../memory/prefs';
import { checkRequest } from '../worker/protocol';
import { readAdcMore, tidyAdcMore, type AdcMore } from './more';

const bad = (why: string): never => {
  throw new Error(why);
};
const FULL: Required<AdcMore> = { bits: 8, codeMin: -128, groupTol: 0.001, fullScale: 2.5, rangeLow: -1.25, sine: { amplitude: 1.3, centre: 0, u: null }, ramp: { from: -1.3, to: 1.3, u: 0.001 }, sineFit: true, level: 'half', correlated: false, columns: { input: 'Vin', codes: 'Code' }, unit: 'mA' };

test('typed settings go through the link and the kept settings, untyped ones leave no trace', () => {
  const adc: Record<string, AdcEdit> = { 'log:A': { mode: 'adc-stepped', input: null, more: FULL }, 'log:B': { mode: null, input: null, more: { bits: null } }, 'log:C': { mode: null, input: null, more: { bits: 10 } } };
  const stages = { steps: {}, levels: {}, linearity: {}, ideal: { bits: null, fullScaleV: null, zeroV: null, divisor: null }, interval: '95', limits: { inl: null, dnl: null } } as unknown as InlEditState['stages'];
  assert.deepEqual(Object.keys(typedAdc(adc)!), ['log:A', 'log:C']);
  const link = parseLinkHash(linkHash({ stages, flagsIn: false, adc })!)!;
  assert.ok(link.ok, JSON.stringify(link));
  assert.deepEqual((link as { value: { adc: Record<string, AdcEdit> } }).value.adc, { [logKey('log:A')]: { mode: 'adc-stepped', input: null, more: FULL }, [logKey('log:C')]: { mode: null, input: null, more: { bits: 10 } } });
  const kept = parseStoredSettings(settingsText(stages, false, adc))!;
  assert.ok(kept.ok, JSON.stringify(kept));
  assert.deepEqual((kept as { value: { adc: Record<string, AdcEdit> } }).value.adc['log:C'], { mode: null, input: null, more: { bits: 10 } });
  // An entry written before K21.
  assert.deepEqual(typedAdc({ a: { mode: null, input: 'ramp' } }), { a: { mode: null, input: 'ramp' } });
});

test('each typed setting reaches the request and passes the core\'s check; bad values are refused with their path', () => {
  const edit = { selections: {}, flagsIn: false, adc: { 'log:A': { mode: 'adc-stepped', input: null, more: FULL } } } as unknown as InlEditState;
  const req = adcRequestOf(edit, 'log:A')!;
  // K32: the typed input's unit is the page's label; the core never sees it.
  assert.ok(!('unit' in req));
  for (const [k, v] of Object.entries(FULL)) if (k !== 'unit') assert.deepEqual((req as Record<string, unknown>)[k], v, k);
  const c = checkRequest({ v: 1, id: 1, type: 'adc', log: 'log:A', settings: req });
  assert.ok(c.ok, JSON.stringify(c));
  assert.equal(tidyAdcMore({ bits: null, groupTol: 'auto' }), undefined);
  assert.equal(tidyAdcMore({ unit: 'V' }), undefined, 'volts leave no trace');
  assert.equal(tidyAdcMore({ correlated: true }), undefined, 'K31: shared readings counted is the default');
  assert.equal(readAdcMore(undefined, 'x', bad), undefined);
  const wrong: Record<string, unknown> = { bits: 1.5, codeMin: 0.5, groupTol: -1, fullScale: 0, rangeLow: 'x', sine: { amplitude: 0, centre: 0, u: null }, ramp: { from: 1, to: 1, u: null }, sineFit: 1, level: 'third', correlated: 'yes', columns: { input: 'a' }, unit: 'x'.repeat(17) };
  for (const [k, v] of Object.entries(wrong)) {
    assert.throws(() => readAdcMore({ [k]: v }, 'link.adc', bad), new RegExp(`link\\.adc\\.${k}`), k);
    assert.equal(checkRequest({ v: 1, id: 1, type: 'adc', log: 'x', settings: { [k]: v } }).ok, false, k);
  }
  for (const u of [3, '', ' mV', 'a\nb', 'a\u2028b']) assert.throws(() => readAdcMore({ unit: u }, 'link.adc', bad), /link\.adc\.unit/, JSON.stringify(u));
});
