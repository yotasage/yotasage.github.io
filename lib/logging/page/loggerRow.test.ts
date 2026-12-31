// V4 (R29, R32, D600–D609): the logger editor's Values and row as data. A template's names put in at the caret; the
// row's chips and the spec's columns and headers both ways; "When a row is written" and the spec's `when`, throttle
// `every` and `keepLast` both ways, older specs' combinations included. The editor's preview against the engine's own
// file: lib/serial/page/loggerPreview.test.ts.
import test from 'node:test';
import assert from 'node:assert/strict';

import type { LoggerSpec } from '../logger';
import { compileSteps } from '../stepsCompile';
import type { ListCapture } from './captureList';
import { plannedSpec } from './capturePlan';
import type { LoggerEntry } from './loggers';
import { previewLogger, type PreviewLine } from './loggerPreview';
import {
  columnChoices, columnHeader, insertAtCaret, moveColumn, pickAwaited, pickValues, rowColumns, rowValues, seedTemplate, sharedHeaders,
  templateChoices, unknownNames, whenChoices, whenOf, withColumns, withHeader, withTemplate, withWhen, type WhenKind,
} from './loggerRow';

const LIST: ListCapture[] = [
  { id: 'c1', kind: 'steps', steps: [{ kind: 'between', text: 'T1 ', until: ' C' }, { kind: 'read', as: 'number' }], name: 'temp', unit: '°C' },
  { id: 'c2', kind: 'pairs', values: [{ name: 'hum', unit: '%' }, { name: 'press', unit: 'hPa' }] },
  { id: 'c3', kind: 'regex', pattern: String.raw`code (?<code>\d+)` },
];

const entry = (spec: Partial<LoggerSpec>, values?: string[], headers?: Record<string, string>): LoggerEntry => ({
  id: 'l1', port: 'device:lab-board', portName: 'Lab board', on: true, colour: '#3366cc', dest: 'browser',
  spec: { name: 'log', format: 'csv', ...spec }, ...(values ? { values } : {}), ...(headers ? { headers } : {}),
});

const LAB = Array.from({ length: 30 }, (_, i): PreviewLine => ({ text: i % 3 === 2 ? `OK, dc, code ${i}` : `T1 ${(25 + i / 8).toFixed(2)} C`, time: 1_765_440_000_000 + i * 1000, flags: 0 }));
const previewHead = (spec: LoggerSpec): string[] => previewLogger(spec, LAB, { rows: 8 }).head;

test('template: names put in at the caret, a selection replaced, the first template and its menu', () => {
  assert.deepEqual(insertAtCaret('T1 =  °C', 5, 5, 'temp'), { text: 'T1 = {temp} °C', caret: 11 });
  assert.deepEqual(insertAtCaret('', 0, 0, 'time'), { text: '{time}', caret: 6 });
  assert.deepEqual(insertAtCaret('a XX b', 2, 4, 'port'), { text: 'a {port} b', caret: 8 }, 'the selection is replaced');
  assert.deepEqual(insertAtCaret('a XX b', 4, 2, 'port'), { text: 'a {port} b', caret: 8 }, 'a backward selection too');
  assert.deepEqual(insertAtCaret('ab', 9, 12, 'line'), { text: 'ab{line}', caret: 8 }, 'past the end: at the end');
  assert.equal(seedTemplate(['temp', 'hum']), '{time}  {temp}  {hum}');
  assert.equal(seedTemplate([]), '{time}  {line}');
  assert.deepEqual(templateChoices(['temp', 'time']), ['time', 'port', 'line', 'deviceTime', 'temp']);
  assert.deepEqual(unknownNames('{time}  T1 = {temp} °C {nope} {{x}}', ['temp']), ['nope']);
  assert.deepEqual(unknownNames('{time', ['temp']), [], 'a template that does not parse names nothing (its error says why)');
  assert.deepEqual(withTemplate({ name: 'a', format: 'text', template: 'x' }, undefined), { name: 'a', format: 'text' });
});

test('chips ↔ spec: the default row, moved, added, removed, headers, picks', () => {
  // the values in the engine's column order: captures by their first pick, each capture's picks in pick order
  assert.deepEqual(rowValues(['hum', 'temp', 'press'], LIST), ['hum', 'press', 'temp']);
  assert.deepEqual(rowValues(['gone', 'temp'], LIST), ['temp', 'gone'], 'a value the list lacks stays named');
  assert.deepEqual(rowValues(undefined, LIST, ['t', 'h']), ['t', 'h'], 'an inline logger: its capture columns');
  // the default row is the engine's: time, the port with several sources, the values or the line
  const e = entry({}, ['temp', 'hum']);
  const names = rowValues(e.values, LIST);
  assert.deepEqual(rowColumns(e.spec, names), ['time', 'temp', 'hum']);
  assert.deepEqual(rowColumns({ name: 'x', format: 'csv' }, []), ['time', 'line']);
  assert.deepEqual(rowColumns({ name: 'x', format: 'csv', rule: { sources: ['a', 'b'] } }, ['temp']), ['time', 'source', 'temp']);
  // the planned spec of the default row and of the same row written out make the same engine columns
  const planned = (x: LoggerEntry) => plannedSpec(x, LIST, compileSteps).spec;
  const cols = rowColumns(e.spec, names);
  assert.deepEqual(previewHead(planned({ ...e, spec: withColumns(e.spec, cols) })), previewHead(planned(e)), 'written out = default');
  // moved, added, removed
  assert.deepEqual(moveColumn(cols, 1, 1), ['time', 'hum', 'temp']);
  assert.deepEqual(moveColumn(cols, 0, -1), cols, 'kept inside');
  assert.deepEqual(columnChoices(cols, names), ['deviceTime', 'source', 'line']);
  assert.deepEqual(columnChoices(['time'], names), ['deviceTime', 'source', 'line', 'temp', 'hum']);
  // headers: a field's fixed one, a value's own (D547) or its name; its own name again removes it
  const h = withHeader(e, 'temp', 'T1');
  assert.deepEqual(h.headers, { temp: 'T1' });
  assert.equal(columnHeader(h, 'temp'), 'T1');
  assert.equal(columnHeader(h, 'deviceTime'), 'device_time');
  assert.equal(columnHeader(h, 'source'), 'source');
  assert.equal(withHeader(h, 'temp', 'temp').headers, undefined);
  assert.deepEqual(sharedHeaders(withHeader(e, 'hum', 'temp'), ['time', 'temp', 'hum']), ['temp']);
  // a tick adds a value at the end of the logger's own columns; untick removes it, its header and its "on change"
  const own = { ...withHeader(entry({ columns: ['time', 'temp'], throttle: { onChange: ['temp'] } }, ['temp']), 'temp', 'T1') };
  const two = pickValues(own, ['code']);
  assert.deepEqual([two.values, two.spec.columns], [['temp', 'code'], ['time', 'temp', 'code']]);
  const one = pickValues(two, ['temp'], false);
  assert.deepEqual([one.values, one.spec.columns, one.headers, one.spec.throttle?.onChange], [['code'], ['time', 'code'], undefined, undefined]);
  assert.equal(pickValues(entry({}, ['temp']), ['temp']).values?.length, 1, 'picked once');
  assert.equal(pickValues(entry({}, ['temp']), ['hum']).spec.columns, undefined, 'the default row follows the picks');
});

test('a draft that waits for a capture picks the values of the first the list gains', () => {
  const pairs = (id: string, ...names: string[]): ListCapture => ({ id, kind: 'pairs', values: names.map((name) => ({ name })) });
  const draft = { entry: entry({}, ['temp']), isNew: true, base: '', waitFor: ['c1'] };
  assert.equal(pickAwaited(draft, [pairs('c1', 'temp')]), draft, 'the list as it was, or one gone from it: still waiting');
  assert.equal(pickAwaited(draft, []), draft);
  const got = pickAwaited(draft, [pairs('c1', 'temp'), pairs('c2', 'hum', 'temp2')]);
  assert.deepEqual([got.entry.values, 'waitFor' in got, got.isNew], [['temp', 'hum', 'temp2'], false, true]);
  assert.equal(pickAwaited(got, [pairs('c3', 'x')]), got, 'picked once');
});

test('when ↔ spec both ways, older specs included', () => {
  const base: LoggerSpec = { name: 'w', format: 'csv', throttle: { onChange: true } };
  const kinds: WhenKind[] = ['any', 'keep', 'all', 'latest'];
  for (const k of kinds) {
    const s = withWhen(base, { kind: k, every: 5 });
    assert.deepEqual(whenOf(s, true), k === 'latest' ? { kind: k, every: 5 } : { kind: k }, k);
    assert.equal(s.throttle?.onChange, true, `${k} keeps "only when changed"`);
  }
  assert.deepEqual(withWhen(base, { kind: 'latest' }), { ...base, keepLast: true, throttle: { onChange: true, every: 5 } }, 'a timed choice starts at 5 s');
  assert.deepEqual(withWhen({ ...base, throttle: { every: 2 } }, { kind: 'latest' }).throttle, { every: 2 }, 'or keeps the spec’s seconds');
  assert.deepEqual(withWhen({ name: 'w', format: 'csv', when: 'all', keepLast: true, throttle: { every: 3 } }, { kind: 'any' }), { name: 'w', format: 'csv' }, 'any: nothing left');
  assert.deepEqual(withWhen(base, { kind: 'all' }), { ...base, when: 'all' });
  // older specs: "Keep the last value" alone, a throttle alone, "all" with a throttle: shown and kept as they are
  assert.deepEqual(whenOf({ name: 'o', format: 'csv', keepLast: true }, true), { kind: 'keep' });
  const every: LoggerSpec = { name: 'o', format: 'csv', throttle: { every: 3 } };
  assert.deepEqual(whenOf(every, true), { kind: 'every', every: 3 });
  assert.deepEqual(withWhen(every, whenOf(every, true)), every, 'chosen again: the same spec');
  assert.deepEqual(whenChoices('every', true), ['any', 'keep', 'all', 'latest', 'every']);
  assert.deepEqual(whenChoices('any', true), ['any', 'keep', 'all', 'latest'], 'the older choices only while the spec has them');
  const allEvery: LoggerSpec = { name: 'o', format: 'csv', when: 'all', throttle: { every: 4 } };
  assert.deepEqual(whenOf(allEvery, true), { kind: 'allEvery', every: 4 });
  assert.deepEqual(withWhen(allEvery, { kind: 'allEvery', every: 4 }), allEvery);
  // a logger of whole lines: each line, or at most one every N s (keepLast means nothing there)
  assert.deepEqual(whenOf(every, false), { kind: 'latest', every: 3 });
  assert.deepEqual(whenOf({ name: 'o', format: 'json', keepLast: true }, false), { kind: 'any' });
  assert.deepEqual(whenChoices('latest', false), ['any', 'latest']);
  assert.deepEqual(withWhen({ name: 'o', format: 'json' }, { kind: 'any' }), { name: 'o', format: 'json' }, 'a spec without a choice is unchanged');
});
