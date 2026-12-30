// V1b (D500, D540, D548, D552): a captures list's values, its checks from outside, its limits, its kept form and the
// names of values. What a rename and the plan do with loggers and tiles: lib/serial/page/captureModel.test.ts; without
// tiles: modelAlone.test.ts.
import test from 'node:test';
import assert from 'node:assert/strict';

import type { StepCapture } from '../steps';
import { compilePattern } from '../stepsCompile';
import { checkCaptureList, checkListCapture, readCaptures, uniqueValueName, writeCaptures } from './captureCheck';
import { MAX_LIST_CAPTURES, MAX_LIST_VALUES, newCaptureId, regexColumns, valueMap, valuesOf, type ListCapture } from './captureList';

const NUM = String.raw`-?\d+(?:\.\d+)?`;
const LAB: StepCapture = { steps: [{ kind: 'between', text: 'T1 ', until: ' C' }, { kind: 'read', as: 'number' }], name: 'temp', unit: '°C' };
const WEATHER = `temp=(?<wtemp>${NUM}),hum=(?<hum>${NUM}),press=(?<press>${NUM})`;
const LIST: ListCapture[] = [
  { id: 'c1', kind: 'steps', ...LAB },
  { id: 'c2', kind: 'regex', pattern: WEATHER, columns: [{ name: 'wtemp', unit: '°C' }, { name: 'hum', unit: '%' }, { name: 'press', unit: 'hPa' }] },
  { id: 'c3', kind: 'pairs', values: [{ name: 'a' }, { name: 'b', label: 'B', unit: 'V' }] },
];

test('captures list: the values, their units, a regex’s columns as the engine names them, ids', () => {
  assert.deepEqual(valuesOf(LIST).map((v) => `${v.name}:${v.unit}:${v.captureId}:${v.index}`), ['temp:°C:c1:0', 'wtemp:°C:c2:0', 'hum:%:c2:1', 'press:hPa:c2:2', 'a::c3:0', 'b:V:c3:1']);
  assert.equal(valueMap(LIST).get('hum')?.kind, 'regex');
  assert.deepEqual(regexColumns(String.raw`(?<a>\d) (?<devtime>\d+)`), [{ name: 'a', group: 1 }]);
  assert.deepEqual(regexColumns(String.raw`(\d) (\d)`), [{ name: 'g1', group: 1 }, { name: 'g2', group: 2 }]);
  assert.deepEqual(regexColumns('abc'), [{ name: 'match', group: 0 }]);
  assert.deepEqual(regexColumns('(', undefined), []);
  assert.deepEqual(regexColumns('(?<x>a)', [{ name: 'y', group: 'x' }, { name: 'x' }]), [{ name: 'y', group: 'x' }, { name: 'x', group: 'x' }]);
  assert.equal(newCaptureId(LIST), 'c4');
});

test('captures check: good captures are rebuilt, bad ones refused with a message', () => {
  for (const c of LIST) assert.deepEqual(checkListCapture(c, compilePattern).value, c, c.id);
  // unknown fields dropped, defaults left out
  const r = checkListCapture({ id: 'c9', kind: 'regex', pattern: WEATHER, caseSensitive: true, extra: 1, columns: [{ name: 'wtemp', type: 'auto', foo: 2, read: 'hex', mods: [] }] }, compilePattern);
  assert.deepEqual(r.value, { id: 'c9', kind: 'regex', pattern: WEATHER, columns: [{ name: 'wtemp', read: 'hex' }] });
  const bad: [unknown, RegExp][] = [
    [null, /not one/],
    [{ id: 'x1', kind: 'regex', pattern: 'a' }, /no id/],
    [{ id: 'c1', kind: 'magic' }, /unknown/],
    [{ id: 'c1', kind: 'regex', pattern: '(' }, /./],
    [{ id: 'c1', kind: 'regex', pattern: '' }, /empty/],
    [{ id: 'c1', kind: 'regex', pattern: String.raw`(?<time>\d+)` }, /value name “time”/],
    [{ id: 'c1', kind: 'regex', pattern: String.raw`(?<a>\d+)`, columns: [{ name: '1x', group: 'a' }] }, /value name “1x”/],
    [{ id: 'c1', kind: 'regex', pattern: String.raw`(?<a>\d+)`, columns: [{ name: 'a', group: 'b' }] }, /no group/],
    [{ id: 'c1', kind: 'regex', pattern: String.raw`(?<a>\d+)`, columns: [{ name: 'a' }, { name: 'a' }] }, /twice/],
    [{ id: 'c1', kind: 'regex', pattern: String.raw`(?<a>\d+)`, columns: [{ name: 'a', unit: 'x'.repeat(17) }] }, /unit/],
    [{ id: 'c1', kind: 'regex', pattern: String.raw`(?<a>\d+)`, columns: [{ name: 'a', mods: [{ kind: 'scale' }] }] }, /modifier/],
    [{ id: 'c1', kind: 'pairs', values: [] }, /1 to 64/],
    [{ id: 'c1', kind: 'pairs', values: [{ name: 'a' }, { name: 'b', label: 'a' }] }, /listed twice/],
    [{ id: 'c1', kind: 'steps', steps: [{ kind: 'zzz' }], name: 'x' }, /steps are refused/],
    [{ id: 'c1', kind: 'steps', steps: LAB.steps, name: 'line' }, /steps are refused/],
  ];
  for (const [x, re] of bad) {
    const c = checkListCapture(x, compilePattern);
    assert.ok(c.problem, JSON.stringify(x));
    assert.match(c.problem.detail, re, JSON.stringify(x));
  }
  assert.ok(checkListCapture({ id: 'c1', kind: 'steps', steps: [{ kind: 'zzz' }], name: 'x' }, compilePattern).problem?.key?.startsWith('serialCapture.err.'), 'a word key for the page');
});

test('captures list check: ids and value names unique, limits of 64 captures and 128 values; the hub codec', () => {
  const r = checkCaptureList([...LIST, { id: 'c1', kind: 'pairs', values: [{ name: 'z' }] }, { id: 'c5', kind: 'pairs', values: [{ name: 'hum' }] }, 7], compilePattern);
  assert.deepEqual(r.list, LIST);
  assert.deepEqual(r.problems.map((p) => [p.index, p.code]), [[3, 'duplicate'], [4, 'duplicate'], [5, 'shape']]);
  assert.match(r.problems[1].detail, /“hum” is taken/);
  const many = Array.from({ length: 70 }, (_, i): ListCapture => ({ id: `c${i + 1}`, kind: 'pairs', values: [{ name: `v${i}` }] }));
  const m = checkCaptureList(many, compilePattern);
  assert.equal(m.list.length, MAX_LIST_CAPTURES);
  assert.equal(m.problems.filter((p) => p.code === 'limit').length, 6);
  const wide = Array.from({ length: 3 }, (_, i): ListCapture => ({ id: `c${i + 1}`, kind: 'pairs', values: Array.from({ length: 50 }, (_, k) => ({ name: `v${i}_${k}` })) }));
  const w = checkCaptureList({ list: wide }, compilePattern);
  assert.equal(w.list.length, 2, `at most ${MAX_LIST_VALUES} values`);
  assert.equal(checkCaptureList('nope', compilePattern).problems[0].code, 'shape');
  assert.deepEqual(readCaptures(writeCaptures({ list: LIST }), compilePattern), { list: LIST });
  assert.deepEqual(readCaptures('{bad', compilePattern), { list: [] });
  assert.deepEqual(readCaptures(null, compilePattern), { list: [] });
});

test('value names: made valid and unique (D552)', () => {
  const none = new Set<string>();
  assert.equal(uniqueValueName('temperature temp', none), 'temperature_temp');
  assert.equal(uniqueValueName('Temp (C)', none), 'Temp_C');
  assert.equal(uniqueValueName('time', none), 'v_time');
  assert.equal(uniqueValueName('1x', none), 'v_1x');
  assert.equal(uniqueValueName('températur', none), 'temp_ratur');
  assert.equal(uniqueValueName('', none), 'value');
  assert.equal(uniqueValueName('temp', new Set(['temp', 'temp_2'])), 'temp_3');
  const long = uniqueValueName('x'.repeat(40), new Set(['x'.repeat(32)]));
  assert.equal(long.length, 32);
  assert.ok(long.endsWith('_2'));
});
