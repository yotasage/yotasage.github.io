import test from 'node:test';
import assert from 'node:assert/strict';

import { createCapture, createCaptures, type ValueMod } from './capture';
import { hasMods, modValue, readNumber } from './mods';
import { cleanMods } from './modsCheck';

const mod = (text: string, ...mods: ValueMod[]): [string, number] => {
  const r = modValue(text, undefined, mods);
  return [r.text, r.num];
};

test('mods: each modifier on a value, text and number (D521)', () => {
  assert.deepEqual(mod('OK'), ['OK', NaN]);
  assert.deepEqual(mod('31.20'), ['31.20', 31.2], 'no modifier: the text as sent');
  assert.deepEqual(mod('Warn', { kind: 'lower' }), ['warn', NaN]);
  assert.deepEqual(mod('0x1f', { kind: 'upper' }), ['0X1F', 31]);
  assert.deepEqual(mod('  12.5 ', { kind: 'trim' }), ['12.5', 12.5]);
  assert.deepEqual(mod('3,14', { kind: 'replace', find: ',', with: '.' }), ['3.14', 3.14]);
  assert.deepEqual(mod('a-b-c', { kind: 'replace', find: '-', with: '' }), ['abc', NaN]);
  assert.deepEqual(mod('2048', { kind: 'scale', factor: 3.3, div: 4096 }), ['1.65', 1.65]);
  assert.deepEqual(mod('20', { kind: 'scale', factor: 1.8, offset: 32 }), ['68', 68]);
  assert.deepEqual(mod('0.1', { kind: 'scale', factor: 3 }), ['0.30000000000000004', 0.30000000000000004], 'shortest text that reads back');
  assert.deepEqual(mod('n/a', { kind: 'scale', factor: 2 }), ['n/a', NaN], 'not a number: left as it is');
  const onOff: ValueMod = { kind: 'words', words: [{ text: 'ON', value: 1 }, { text: 'off', value: 0 }] };
  assert.deepEqual(mod('on', onOff), ['1', 1]);
  assert.deepEqual(mod(' OFF', onOff), ['0', 0]);
  assert.deepEqual(mod('maybe', onOff), ['maybe', NaN]);
  assert.deepEqual(mod('0.1', { kind: 'scale', factor: 3 }, { kind: 'decimals', places: 2 }), ['0.30', 0.3]);
  assert.deepEqual(mod('-0.001', { kind: 'decimals', places: 2 }), ['0.00', 0]);
  assert.deepEqual(mod('7', { kind: 'decimals', places: 0 }), ['7', 7]);
  assert.deepEqual(mod('x', { kind: 'decimals', places: 1 }), ['x', NaN]);
  assert.deepEqual(['1A3F', '0x1a3f', '0b101', '101', '4:56:40', 'zz'].map((t, k) => readNumber(t, (['hex', 'hex', 'binary', 'binary', 'hms', 'hex'] as const)[k])), [0x1a3f, 0x1a3f, 5, 5, 17800, NaN]);
});

test('mods: in a regex capture and a values capture; kept values are not changed again (D521)', () => {
  const c = createCapture({ kind: 'regex', pattern: String.raw`adc=(?<adc>\d+)(?: (?<s>\w+))?`, columns: [{ name: 'adc', mods: [{ kind: 'scale', factor: 2 }] }, { name: 's', type: 'text', mods: [{ kind: 'upper' }] }] }, true);
  assert.ok(c.exec('adc=10 on'));
  assert.deepEqual([c.texts, [...c.nums]], [['20', 'ON'], [20, NaN]]);
  assert.ok(c.exec('adc=11'));
  assert.deepEqual([c.texts, [...c.nums]], [['22', 'ON'], [22, NaN]], 'the kept ON is not upper-cased again, 22 is 11 × 2 once');
  const v = createCapture({ kind: 'values', names: ['temp', 'hum'], mods: [{ name: 'hum', mods: [{ kind: 'decimals', places: 0 }] }] });
  assert.ok(v.exec('temp=21.4,hum=48.6'));
  assert.deepEqual([v.texts, [...v.nums]], [['21.4', '49'], [21.4, 49]]);
  const plain = createCaptures([{ kind: 'regex', pattern: String.raw`T1 (?<temp>-?\d+(?:\.\d+)?) C` }, { kind: 'values', names: ['x'] }]) as NonNullable<ReturnType<typeof createCaptures>>;
  assert.ok(plain.exec('T1 31.20 C'));
  assert.deepEqual(plain.texts, ['31.20', '']);
});

test('mods: modifiers from outside are rebuilt from known parts, or refused (D529)', () => {
  assert.deepEqual(cleanMods([{ kind: 'scale', factor: 2, offset: 1, x: 3 }, { kind: 'words', words: [{ text: 'on', value: 1, y: 2 }] }, { kind: 'trim', z: 1 }]), [{ kind: 'scale', factor: 2, offset: 1 }, { kind: 'words', words: [{ text: 'on', value: 1 }] }, { kind: 'trim' }]);
  for (const bad of [null, {}, [{ kind: 'eval' }], [{ kind: 'scale', factor: '2' }], [{ kind: 'scale', factor: 2, div: 0 }], [{ kind: 'replace', find: '', with: 'x' }], [{ kind: 'replace', find: 'x'.repeat(65), with: '' }], [{ kind: 'words', words: [] }], [{ kind: 'decimals', places: 1.5 }], Array.from({ length: 9 }, () => ({ kind: 'trim' }))]) {
    assert.equal(cleanMods(bad), null, JSON.stringify(bad));
  }
  assert.equal(hasMods({ kind: 'regex', pattern: 'x', columns: [{ name: 'x' }] }), false);
  assert.equal(hasMods({ kind: 'regex', pattern: 'x', columns: [{ name: 'x', read: 'hex' }] }), true);
  assert.equal(hasMods({ kind: 'values', mods: [{ name: 'a', mods: [] }] }), false);
  const c = createCapture({ kind: 'regex', pattern: String.raw`(?<x>\d+)`, columns: [{ name: 'x' }] });
  assert.equal(c.constructor.name, 'RegexCapture', 'a capture without modifiers is not wrapped');
});
