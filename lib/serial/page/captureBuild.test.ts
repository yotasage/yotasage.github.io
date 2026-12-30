// V3a (D580–D589): the capture builder's logic: the steps' order in the menus, "Capture this value", Edit, the value on
// a line with its modifiers, the terminal's marker, the examples as captures of the list, and Apply with a rename that
// carries tiles and loggers along.
import test from 'node:test';
import assert from 'node:assert/strict';

import { readValues } from '../../logging/capture';
import type { Step } from '../../logging/steps';
import { readValueSpans } from '../../logging/valueSpans';
import {
  addable, applyCapture, emptyCapture, exampleCapture, kindsAt, lineRunner, markerOf, moveStep, newStep, orderOk,
  problemStep, regexWithColumns, suggestedCapture, toRegex, checkSteps, compilePattern,
} from './captureBuild';
import { checkListCapture } from '../../logging/page/captureCheck';
import type { ListCapture, StepsListCapture } from '../../logging/page/captureList';
import { CAPTURE_EXAMPLES } from './captureExamples';
import type { ModelParts } from './modelParts';
import { explainRegex } from './explain';
import { markLines } from './loggerPreview';
import { offerParts } from './model';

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

/** Lines of labels, numbers, separators and words in a seeded random order (BL628). */
function valueLines(seed: number, count: number): string[] {
  let s = seed >>> 0;
  const rnd = (n: number): number => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % n;
  };
  const labels = ['temp', 'hum', 'v1', 'v2', 'x', 'T1'];
  const joins = ['=', ':', '= ', ': ', ' ', '=', ':'];
  const numbers = ['21.4', '-3', '0x1F', '1e3', '.5', '40', '7'];
  const noise = ['ok', '7C', '=', ':', '+', 'temp', 'hum:', 'x=', 'a=b=3'];
  const between = [' ', ' ', ',', ', ', '\t', ';', '\u00a0', ' \u2003', ',,', '\r'];
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    let line = '';
    for (let k = rnd(5); k >= 0; k--) {
      const kind = rnd(20);
      line += kind < 13 ? labels[rnd(labels.length)] + joins[rnd(joins.length)] + numbers[rnd(numbers.length)] : kind < 17 ? numbers[rnd(numbers.length)] : noise[rnd(noise.length)];
      if (k > 0) line += between[rnd(between.length)];
    }
    out.push(line);
  }
  return out;
}

test('captureBuild (BL628): a pairs capture marks in the terminal exactly the values the engine captures', () => {
  const c: ListCapture = { id: 'p1', kind: 'pairs', values: [{ name: 'temp' }, { name: 'humidity', label: 'hum' }, { name: 'first', label: 'v1' }, { name: 'x' }] };
  const run = lineRunner(c)!;
  const mark = markerOf(c)!;
  const marked = (text: string): string[] => {
    const m = mark(text) ?? [];
    const out: string[] = [];
    for (let i = 0; i < m.length; i += 2) out.push(text.slice(m[i], m[i + 1]));
    return out.sort();
  };
  const captured = (text: string): string[] => run.run(text).values.map((v) => v.text).filter((t) => t !== '').sort();
  // written as two tokens, without a label, twice on a line, beside a word, split by a semicolon
  assert.deepEqual(marked('temp: 21.4 hum=40'), ['21.4', '40']);
  assert.deepEqual(marked('1.5, 2.5'), ['1.5'], 'the first value without a label is v1');
  assert.deepEqual(marked('temp=1 temp=2'), ['2'], 'the engine keeps the last');
  assert.deepEqual(marked('temp=21.4 ok'), [], 'a line with a word in it is not a line of values');
  assert.deepEqual(marked('temp=21.4C'), []);
  assert.deepEqual(marked('temp=1;hum=2'), []);
  // the spans the builder shows on its sample are the same, by name
  assert.deepEqual(run.run('hum=40, temp=3').spans.map((s) => [s.name, 'hum=40, temp=3'.slice(s.start, s.end)]), [['humidity', '40'], ['temp', '3']]);
  let some = 0;
  for (const [i, line] of valueLines(628, 4000).entries()) {
    const want = captured(line);
    assert.deepEqual(marked(line), want, `seed 628, line ${i}: ${JSON.stringify(line)}`);
    if (want.length > 0) some++;
  }
  assert.ok(some > 300, `${some} lines with a captured value`);
});

test('captureBuild (BL628): readValueSpans reads a line as the engine\'s readValues does and says where each value stands', () => {
  const labels: string[] = [], values: string[] = [], labels2: string[] = [], at: number[] = [];
  const fixed = ['temp: 21.4', 'temp=21.4,hum=40', '1.5, 2.5 ,3', 'temp=21.4 ok', 'a=1;b=2', 'temp= 5', 'temp : 5', '', '  ', 'x=0x1F y:-3e2', 'temp=1 temp=2', '=5', 'a=b=3', 'a:', 'a: ,5', ' ,temp=1, ', 'temp=\u00a05', '\ufeff7', 'a:\u30005'];
  let good = 0;
  for (const text of [...fixed, ...valueLines(6280, 4000)]) {
    const n = readValues(text, labels, values);
    const m = readValueSpans(text, labels2, at);
    assert.equal(m, n, JSON.stringify(text));
    if (n < 0) continue;
    assert.deepEqual(labels2.slice(0, n), labels, JSON.stringify(text));
    assert.deepEqual(values.map((_, k) => text.slice(at[2 * k], at[2 * k + 1])), values, JSON.stringify(text));
    if (n > 1) good++;
  }
  assert.ok(good > 200, `${good} lines of two or more values`);
});

test('captureBuild (BL666): a capture with lines of its own reads, marks and is kept with only those lines', () => {
  const lines = [{ kind: 'include' as const, text: 'locked', caseSensitive: false }, { kind: 'exclude' as const, text: 'not (ready|on)$', regex: true }];
  const cases: ListCapture[] = [
    { id: 'c1', kind: 'pairs', values: [{ name: 'temp' }, { name: 'Locked', unit: 'V' }], lines },
    { id: 'c1', kind: 'regex', pattern: 'temp=(?<temp>\\d+)', lines },
  ];
  const all = ['temp=1 Locked=2', 'temp=3', 'temp=4 Locked=5 not ready', 'locked temp=6', 'locked temp=7 not on'];
  const want = [['temp=1 Locked=2'], ['temp=1 Locked=2', 'locked temp=6']];
  cases.forEach((c, k) => {
    const mark = markerOf(c)!;
    const run = lineRunner(c)!;
    assert.deepEqual(all.filter((x) => run.run(x).ok), want[k]);
    assert.deepEqual(all.filter((x) => mark(x) !== null), want[k], 'marked exactly where it is read');
    // kept, sent in a session and applied as it is; its lines taken away it reads every line
    assert.deepEqual(checkListCapture(JSON.parse(JSON.stringify(c)), compilePattern).value, c);
    assert.deepEqual(applyCapture(parts([]), c).value?.captures, [c]);
    const { lines: _l, ...free } = c as Exclude<ListCapture, { kind: 'steps' }>;
    assert.ok(all.filter((x) => lineRunner(free as ListCapture)!.run(x).ok).length > want[k].length);
  });
  // the check from outside: an unknown kind of step, a regex that does not compile, too many
  for (const bad of [[{ kind: 'maybe', text: 'x' }], [{ kind: 'include', text: '(', regex: true }], [{ kind: 'include', text: '' }], Array.from({ length: 33 }, () => ({ kind: 'include', text: 'x' })), 'x']) {
    assert.ok(checkListCapture({ ...cases[0], lines: bad }, compilePattern).problem, JSON.stringify(bad).slice(0, 60));
  }
  assert.equal('lines' in checkListCapture({ ...cases[0], lines: [] }, compilePattern).value!, false);
});

test('captureBuild (BL666): the strip’s offer makes its own pairs capture beside one that reads only some lines, and the preview marks only those', () => {
  const lines = [{ kind: 'include' as const, text: 'locked' }];
  const some: ListCapture = { id: 'c1', kind: 'pairs', values: [{ name: 'temp' }], lines };
  const s = { captures: { list: [some] }, loggers: { list: [] }, tiles: { list: [] } } as unknown as Parameters<typeof offerParts>[0];
  const made = offerParts(s, { key: 'p1', name: 'P1' }, ['temp']);
  assert.equal(made.captures.list.length, 2);
  assert.equal((made.captures.list[1] as { lines?: unknown }).lines, undefined);
  assert.equal(offerParts(made, { key: 'p2', name: 'P2' }, ['temp']).captures.list.length, 2, 'the one that reads every line is taken again');
  const marked = markLines({ name: 'x', format: 'csv', captures: [{ kind: 'regex', pattern: 'T(?<t>\\d)', lines }] }, [{ text: 'T1 locked', time: 0 }, { text: 'T2', time: 1 }] as never);
  assert.deepEqual(marked.map((m) => m.groups.length), [1, 0]);
});
