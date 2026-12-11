// V3a (D580–D589): the capture builder's logic: the steps' order in the menus, "Capture this value", Edit, the value on
// a line with its modifiers, the terminal's marker, the examples as captures of the list, and Apply with a rename that
// carries tiles and loggers along.
import test from 'node:test';
import assert from 'node:assert/strict';

import type { Step } from '../logger/steps';
import {
  addable, applyCapture, emptyCapture, exampleCapture, kindsAt, lineRunner, markerOf, moveStep, newStep, orderOk,
  problemStep, regexWithColumns, suggestedCapture, toRegex, checkSteps, compilePattern,
} from './captureBuild';
import { CAPTURE_EXAMPLES } from './captureExamples';
import type { ListCapture, ModelParts, StepsListCapture } from './captureList';
import { explainRegex } from './explain';

const LAB = 'Internal, 25000000 samples/s, sine 1000.000 Hz (25000 samples), clock locked, T1 31.25 C';
const T1 = 'T1 (?<temp>-?\\d+(?:\\.\\d+)?) C';
const lab = (): StepsListCapture => ({ id: 'c1', kind: 'steps', steps: [{ kind: 'between', text: 'T1 ', until: ' C' }, { kind: 'read', as: 'number' }], name: 'temp', unit: '°C' });
const parts = (captures: ListCapture[]): ModelParts => ({
  captures,
  loggers: [{ id: 'l1', port: 'device:lab-board', portName: 'Lab board', spec: { name: 'temperature', format: 'csv', columns: ['time', 'temp'] }, on: true, colour: '#4c8bf5', dest: 'browser', values: ['temp'] }],
  tiles: [{ kind: 'value', id: 't1', label: 'temp', unit: '°C', decimals: null, si: null, port: 'device:lab-board', portName: 'Lab board', value: 'temp' } as ModelParts['tiles'][number]],
});

test('captureBuild: the steps keep D520’s order in the menus', () => {
  assert.equal(orderOk(['contains', 'between', 'read']), true);
  assert.equal(orderOk(['between', 'contains']), false);
  assert.equal(orderOk(['number', 'read']), false);
  assert.equal(orderOk(['read', 'contains']), false);
  const steps: Step[] = [{ kind: 'contains', text: 'T1' }, { kind: 'between', text: 'T1 ', until: ' C' }, { kind: 'read', as: 'number' }];
  assert.deepEqual(kindsAt(steps, 0), ['contains', 'startsWith', 'notContains', 'after', 'before', 'between', 'wordAfter', 'field', 'word']);
  assert.deepEqual(kindsAt(steps, 2), ['after', 'before', 'between', 'wordAfter', 'field', 'word', 'number', 'read']);
  // after a read only narrowing steps (before it) and which-lines steps fit
  const add = addable(steps);
  assert.deepEqual(add.find((a) => a.kind === 'contains'), { kind: 'contains', at: 1 });
  assert.deepEqual(add.find((a) => a.kind === 'after'), { kind: 'after', at: 2 });
  assert.equal(add.some((a) => a.kind === 'read' || a.kind === 'number'), false);
  assert.deepEqual(addable([]).map((a) => a.kind).length, 11);
  assert.equal(moveStep(steps, 0, 1), null, 'a which-lines step cannot go after a narrowing one');
  assert.deepEqual(moveStep([{ kind: 'after', text: 'a' }, { kind: 'before', text: 'b' }], 0, 1)?.map((s) => s.kind), ['before', 'after']);
  assert.deepEqual(newStep('between', { kind: 'after', text: 'T1 ', ignoreCase: true }), { kind: 'between', text: 'T1 ', until: '', ignoreCase: true });
  assert.deepEqual(newStep('read'), { kind: 'read', as: 'number' });
  const bad = checkSteps({ steps: [{ kind: 'after', text: '' }], name: 'x' }, compilePattern);
  assert.equal(bad.problem?.key, 'serialCapture.err.text');
  assert.equal(problemStep(bad.problem!), 0);
});

test('captureBuild: Capture this value on the lab board, its value, Edit and Explain (the owner’s F5)', () => {
  const s = suggestedCapture([], LAB, LAB.indexOf('31.25'), LAB.indexOf('31.25') + 5);
  assert.ok(s && s.isNew && s.capture.kind === 'steps');
  const c = s.capture as StepsListCapture;
  assert.deepEqual([c.steps, c.name, c.unit], [lab().steps, 'temp', '°C']);
  const r = lineRunner(c)!.run(LAB);
  assert.deepEqual([r.ok, r.values[0].text, r.values[0].num, r.spans], [true, '31.25', 31.25, [{ name: 'temp', start: LAB.indexOf('31.25'), end: LAB.indexOf('31.25') + 5 }]]);
  // a modifier (× 1000) runs as the worker runs it
  const scaled = lineRunner({ ...c, mods: [{ kind: 'scale', factor: 1000 }] })!.run(LAB);
  assert.deepEqual([scaled.values[0].text, scaled.values[0].num], ['31250', 31250]);
  // the list's own capture with the same steps is opened, and a taken name gets a free one
  const again = suggestedCapture([{ ...lab(), id: 'c4' }], LAB, LAB.indexOf('31.25'), LAB.indexOf('31.25') + 5);
  assert.deepEqual([again?.isNew, again?.capture.id], [false, 'c4']);
  const other = suggestedCapture([{ id: 'c1', kind: 'regex', pattern: T1 }], LAB, LAB.indexOf('31.25'), LAB.indexOf('31.25') + 5);
  assert.deepEqual([other?.capture.id, (other?.capture as StepsListCapture).name], ['c2', 'temp_2']);
  assert.equal(suggestedCapture([], LAB, 9, 10), null);
  // Edit: the regex the steps compile to, the owner's own, with its unit
  const rx = toRegex(c);
  assert.deepEqual([rx.kind, rx.pattern, rx.columns?.[0].name, rx.columns?.[0].unit], ['regex', T1, 'temp', '°C']);
  assert.equal(lineRunner(rx)!.run(LAB).values[0].text, '31.25');
  const keys = explainRegex(rx.pattern).map((p) => p.key.replace('serialCapture.x.', ''));
  assert.deepEqual(keys, ['text', 'value', 'optionalMinus', 'digits', 'decimalPart', 'text']);
  // the terminal's marker
  const mark = markerOf(c)!;
  assert.deepEqual(mark(LAB), [LAB.indexOf('31.25'), LAB.indexOf('31.25') + 5]);
  assert.equal(mark('T1 -- C'), null);
  assert.deepEqual(regexWithColumns({ id: 'c9', kind: 'regex', pattern: '(?<a>\\d+) (?<b>\\d+)', columns: [{ name: 'x', group: 'b', unit: 'V' }] }).columns,
    [{ name: 'a', group: 'a' }, { name: 'x', group: 'b', unit: 'V' }]);
});

test('captureBuild: every example as a capture of the list gives its stated values on its sample', () => {
  const list: ListCapture[] = [];
  for (const ex of CAPTURE_EXAMPLES) {
    const c = exampleCapture(list, ex, `c${list.length + 1}`);
    const r = lineRunner(c)!.run(ex.sample);
    assert.ok(r.ok, ex.id);
    assert.deepEqual(r.values.map((v) => v.text), ex.values.map((v) => v.text), ex.id);
    assert.deepEqual(r.values.map((v) => (Number.isNaN(v.num) ? 'NaN' : v.num)), ex.values.map((v) => (Number.isNaN(v.num) ? 'NaN' : v.num)), ex.id);
    assert.ok(markerOf(c)!(ex.sample), `${ex.id} marks its sample`);
    const a = applyCapture({ captures: list, loggers: [], tiles: [] }, c);
    assert.ok(a.value, `${ex.id}: ${JSON.stringify(a.problem)}`);
    list.splice(0, list.length, ...a.value!.captures);
  }
  assert.equal(list.length, CAPTURE_EXAMPLES.length);
  // a second time every name is taken: the example gets free names
  const twice = exampleCapture(list, CAPTURE_EXAMPLES[0], 'c99') as StepsListCapture;
  assert.equal(twice.name, 't1_2');
});

test('captureBuild: Apply adds, changes in place and carries a rename to tiles and loggers', () => {
  const add = applyCapture(parts([]), lab());
  assert.equal(add.value?.captures.length, 1);
  assert.equal('added' in add && add.added, true);
  const empty = applyCapture(parts([]), emptyCapture([]));
  assert.equal(empty.problem?.key, 'serialCapture.err.name');
  const renamed = applyCapture(parts([lab()]), { ...lab(), name: 'board_temp' });
  assert.ok(renamed.value);
  assert.deepEqual(renamed.value!.loggers[0].values, ['board_temp']);
  assert.deepEqual(renamed.value!.loggers[0].spec.columns, ['time', 'board_temp']);
  assert.equal((renamed.value!.tiles[0] as { value: string }).value, 'board_temp');
  assert.equal((renamed.value!.captures[0] as StepsListCapture).name, 'board_temp');
  const clash = applyCapture(parts([lab(), { id: 'c2', kind: 'regex', pattern: '(?<hum>\\d+)' }]), { ...lab(), name: 'hum' });
  assert.deepEqual(clash.problem, { key: 'serialCapture.b.err.taken', params: { name: 'hum' } });
  // Edit applied: the steps become a regex in place, the value keeps its name
  const ed = applyCapture(parts([lab()]), toRegex(lab()));
  assert.deepEqual([ed.value?.captures[0].kind, ed.value?.captures[0].id, ed.value?.loggers[0].values], ['regex', 'c1', ['temp']]);
});
