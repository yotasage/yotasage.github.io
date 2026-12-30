import test from 'node:test';
import assert from 'node:assert/strict';

import { suggestRule } from '../../logging/suggest';
import { SENT } from '../store';
import { euZone } from '../../logging/testbase';
import {
  cleanSpec, effectiveDest, newLoggerId, planLoggers, placedSpec, readLoggers, recordEntry, suggestedEntry, uniqueName, workerSpec, writeLoggers,
  type LoggerEntry, type Placed,
} from '../../logging/page/loggers';
import { csvSample, markLines, previewLogger, specPatterns, type PreviewLine } from './loggerPreview';

const LAB = (t: string) => `Internal, 25000000 samples/s, sine 1000.000 Hz (25000 samples), clock locked, T1 ${t} C`;
const port = { key: 'device:lab-board', name: 'Lab board' };
const BASE = Date.UTC(2026, 11, 9, 13, 0, 0);
const sugg = () => {
  const l = LAB('31.25');
  const s = suggestRule(l, l.indexOf('31.25'), l.indexOf('31.25') + 5);
  if (!s) throw new Error('no suggestion');
  return s;
};

test('loggers: "Log this value" on the lab board\'s temperature makes a CSV logger of time and temp (D46, D150)', () => {
  const line = LAB('31.25');
  const at = line.indexOf('31.25');
  const s = suggestRule(line, at, at + 5);
  assert.ok(s);
  const e = suggestedEntry([], s, port, '#0072b2');
  assert.equal(e.spec.name, 'temp');
  assert.equal(e.spec.format, 'csv');
  assert.deepEqual(e.spec.captures?.[0], { kind: 'regex', pattern: String.raw`T1 (?<temp>-?\d+(?:\.\d+)?) C`, columns: [{ name: 'temp', unit: '°C' }] });
  assert.deepEqual(e.spec.columns, ['time', 'temp']);
  assert.equal(e.on, true);
  const again = suggestedEntry([e], s, port, '#000000');
  assert.equal(again.spec.name, 'temp-2');
  assert.equal(again.id, 'l2');
});

test('loggers: Record is every line as text, history only when asked; names stay unique', () => {
  const a = recordEntry([], port, '#111111', false);
  assert.deepEqual(a.spec, { name: 'record', format: 'text' });
  assert.equal(a.history, undefined);
  const b = recordEntry([a], port, '#222222', true);
  assert.equal(b.spec.name, 'record-2');
  assert.equal(b.history, true);
  assert.equal(workerSpec(b, 'dev-lab-board', true).history, true);
  assert.deepEqual(workerSpec(b, 'dev-lab-board', false).rule, { sources: ['dev-lab-board'] });
  assert.equal(uniqueName([a, b], 'record', a.id), 'record');
  assert.equal(newLoggerId([a, { ...b, id: 'l7' }]), 'l3');
});

test('loggers: the kept list round-trips; bad entries are left out one by one; history is never kept', () => {
  const list: LoggerEntry[] = [
    { id: 'l1', port: 'device:lab-board', portName: 'Lab board', spec: { name: 'temp', format: 'csv', captures: [{ kind: 'regex', pattern: 'T1 (?<temp>\\d+) C' }], columns: ['time', 'temp'], rotate: { size: 1_048_576 } }, on: true, colour: '#0072b2', dest: 'browser' },
    { id: 'l2', port: 'usb:2e8a-000a', portName: 'Pico', spec: { name: 'all', format: 'text', rule: { steps: [{ kind: 'exclude', text: 'debug' }] } }, on: false, colour: '#d55e00', dest: 'browser', history: true },
  ];
  const back = readLoggers(writeLoggers(list));
  assert.deepEqual(back, [list[0], { ...list[1], history: undefined }].map((e) => {
    const { history: _h, ...rest } = e;
    return rest;
  }));
  const raw = JSON.parse(writeLoggers(list));
  raw.list.push({ id: 'l3', port: 'x', spec: { name: 'bad', format: 'csv', captures: [{ kind: 'regex', pattern: '(' }] }, on: true, colour: '#000000' });
  raw.list.push({ id: 'l1', port: 'x', spec: { name: 'dup', format: 'text' } });
  raw.list.push({ id: 'l4', port: 'x', spec: { name: 'temp', format: 'text' } });
  raw.list.push({ id: 'l5', port: 'x', spec: { name: 'ok', format: 'text', rule: { sources: ['dev-x'] } }, on: 'yes', colour: 'red' });
  raw.list.push('nonsense');
  const read = readLoggers(JSON.stringify(raw));
  assert.deepEqual(read.map((e) => e.id), ['l1', 'l2', 'l5']);
  assert.equal(read[2].on, false);
  assert.equal(read[2].colour, '#0072b2');
  assert.equal(read[2].spec.rule?.sources, undefined);
  assert.deepEqual(readLoggers('{'), []);
  assert.deepEqual(readLoggers(null), []);
});

test('loggers: the plan adds, starts, stops, edits and removes the worker\'s loggers to match the entries (D153, D154)', () => {
  const e = suggestedEntry([], sugg(), port, '#0072b2');
  const open = (k: string) => (k === port.key ? 'dev-lab-board' : null);
  const none = () => null;
  const used = new Set<string>();
  // not placed, on, port open: add
  let ops = planLoggers([e], new Map(), open, used);
  assert.deepEqual(ops.map((o) => o.op), ['add']);
  const placed = new Map<string, Placed>([[e.id, { key: 4, source: 'dev-lab-board', spec: placedSpec(e, 'dev-lab-board'), on: true }]]);
  assert.deepEqual(planLoggers([e], placed, open, used), []);
  // stopped
  assert.deepEqual(planLoggers([{ ...e, on: false }], placed, open, used), [{ op: 'stop', id: e.id, key: 4 }]);
  // started again
  const off = new Map([[e.id, { ...placed.get(e.id)!, on: false }]]);
  assert.deepEqual(planLoggers([e], off, open, used), [{ op: 'arm', id: e.id, key: 4 }]);
  // an edit: removed and added again
  const edited = { ...e, spec: { ...e.spec, throttle: { every: 5 } } };
  ops = planLoggers([edited], placed, open, used);
  assert.deepEqual(ops.map((o) => o.op), ['remove', 'add']);
  // a colour is no edit of the spec
  assert.deepEqual(planLoggers([{ ...e, colour: '#ffffff' }], placed, open, used), []);
  // deleted, or its port closed
  assert.deepEqual(planLoggers([], placed, open, used), [{ op: 'remove', id: e.id, key: 4 }]);
  assert.deepEqual(planLoggers([e], placed, none, used), [{ op: 'remove', id: e.id, key: 4 }]);
  // off and not placed: nothing; port not open: nothing
  assert.deepEqual(planLoggers([{ ...e, on: false }], new Map(), open, used), []);
  assert.deepEqual(planLoggers([e], new Map(), none, used), []);
  // history once
  const rec = recordEntry([], port, '#000000', true);
  const first = planLoggers([rec], new Map(), open, used)[0];
  assert.equal(first.op === 'add' && first.history && first.spec.history, true);
  const later = planLoggers([rec], new Map(), open, new Set([rec.id]))[0];
  assert.equal(later.op === 'add' && !later.history && !later.spec.history, true);
});

/** 200 lab board lines, one a second, with a "not ready" line and a sent line among them. */
function labLines(): PreviewLine[] {
  const out: PreviewLine[] = [];
  for (let i = 0; i < 200; i++) {
    const t = BASE + i * 1000 + (i % 7) * 0.25;
    if (i === 50) out.push({ text: 'Internal, 25000000 samples/s, sine 1000.000 Hz (25000 samples), clock locked, T1 not ready', time: t, flags: 0 });
    else if (i === 60) out.push({ text: 'status', time: t, flags: SENT });
    else out.push({ text: LAB((25 + i / 100).toFixed(2)), time: t, flags: 0 });
  }
  return out;
}

test('preview (D155): matches, value ranges, the file\'s first rows and the CSV sample agree with the lines', () => {
  const lines = labLines();
  const e = suggestedEntry([], sugg(), port, '#0072b2');
  const p = previewLogger(e.spec, lines, { zone: euZone() });
  assert.equal(p.error, undefined);
  assert.equal(p.given, 200);
  // 198 status lines with a value (the sent line is left out of CSV, the "not ready" line is unmatched)
  assert.equal(p.records, 198);
  assert.equal(p.unmatched, 1);
  assert.deepEqual(p.ranges, [{ name: 'temp', min: '25.00', max: '26.99' }]);
  assert.deepEqual(p.columns, ['time', 'temp [°C]'], 'the unit "Log this value" read from the line (S6c1, D281)');
  assert.equal(p.rows.length, 8);
  for (const [k, [time, temp]] of p.rows.entries()) {
    assert.equal(temp, (25 + k / 100).toFixed(2));
    assert.ok(Math.abs(Date.parse(time) - lines[k].time) <= 1, `${time} against ${lines[k].time}`);
  }
  assert.match(p.head[0], /^# clock pair: unix_ms=/);
  assert.equal(p.head[1], 'time,temp [°C]');
  // S6c1 (D282): the last lines with the match and the group marked
  assert.equal(p.marked.length, 6);
  const last = p.marked[5];
  assert.equal(last.text, lines[199].text);
  assert.equal(last.taken, true);
  const at = last.text.indexOf('T1 26.99 C');
  assert.deepEqual(last.match, [at, at + 'T1 26.99 C'.length]);
  assert.deepEqual(last.groups, [{ name: 'temp', start: at + 3, end: at + 8 }]);
  assert.match(p.file, /^temp-2026-12-09-\d{6}\.csv$/);
  // the text form: the head holds lines as written, the CSV sample time and line
  const text = previewLogger({ name: 'all', format: 'text' }, lines, { zone: euZone() });
  assert.equal(text.records, 200);
  assert.ok(text.head.some((l) => l.endsWith('→ status')) || text.head.length === 9);
  assert.deepEqual(text.columns, ['time', 'line']);
  // an exclude step and a start pattern
  const ex = previewLogger({ name: 'x', format: 'csv', rule: { steps: [{ kind: 'exclude', text: 'not ready' }] }, captures: [{ kind: 'regex', pattern: 'T1 (?<t>[\\d.]+)' }], start: { kind: 'lines', count: 10 } }, lines);
  assert.equal(ex.records, 198 - 10);
  // marked lines: a line the rule leaves out has no match; unnamed groups are g1…; a text logger takes every line
  const mk = markLines({ name: 'm', format: 'csv', rule: { steps: [{ kind: 'exclude', text: 'not ready' }] }, captures: [{ kind: 'regex', pattern: 'T1 ([\\d.]+) (C)' }] }, lines.slice(48, 52), 3);
  assert.deepEqual(mk.map((m) => [m.taken, m.groups.map((g) => g.name).join()]), [[true, 'g1,g2'], [false, ''], [true, 'g1,g2']]);
  assert.equal(mk[1].match, undefined);
  assert.deepEqual(markLines({ name: 'all', format: 'text' }, lines.slice(0, 2)).map((m) => [m.taken, m.match]), [[true, undefined], [true, undefined]]);
  // a bad column is named
  assert.match(previewLogger({ name: 'b', format: 'csv', columns: ['nope'] }, lines).error ?? '', /nope/);
  // no lines: nothing, no error
  assert.equal(previewLogger(e.spec, []).records, 0);
});

test('preview: the regexes the trial must try first, and the CSV reader', () => {
  const pats = specPatterns({
    name: 'x', format: 'csv',
    rule: { steps: [{ kind: 'include', text: 'a+', regex: true }, { kind: 'exclude', text: 'plain' }] },
    captures: [{ kind: 'regex', pattern: '(?<v>\\d+)', caseSensitive: false }],
    stop: { kind: 'pattern', pattern: { text: 'END', regex: true } },
  });
  assert.deepEqual(pats, [
    { pattern: 'a+', flags: '', where: 'rule.0' },
    { pattern: '(?<v>\\d+)', flags: 'i', where: 'capture' },
    { pattern: 'END', flags: '', where: 'stop' },
  ]);
  assert.deepEqual(csvSample('# c\r\na,b\r\n"x,""y""",2\r\n'), [['a', 'b'], ['x,"y"', '2']]);
});

test('loggers: a saved spec has no empty steps, patterns, throttles or rotations, and the kept form reads it back', () => {
  const spec = cleanSpec({
    name: ' t ', format: 'csv',
    rule: { steps: [{ kind: 'include', text: '' }, { kind: 'exclude', text: 'x' }] },
    captures: [{ kind: 'regex', pattern: '(?<v>\d+)' }], columns: ['time', 'v'],
    throttle: { every: undefined, onChange: undefined }, rotate: {}, start: { kind: 'pattern', pattern: { text: '' } }, stop: undefined,
  });
  assert.deepEqual(spec, { name: 't', format: 'csv', rule: { steps: [{ kind: 'exclude', text: 'x' }] }, captures: [{ kind: 'regex', pattern: '(?<v>\d+)' }], columns: ['time', 'v'] });
  assert.deepEqual(cleanSpec({ name: 'a', format: 'text', rule: { steps: [{ kind: 'include', text: '' }] }, captures: [{ kind: 'regex', pattern: '' }], columns: ['time'] }), { name: 'a', format: 'text' });
  const e: LoggerEntry = { id: 'l1', port: 'p', portName: 'P', spec, on: true, colour: '#123456', dest: 'browser' };
  assert.deepEqual(readLoggers(writeLoggers([e])), [e]);
});

test('loggers: a destination change is a dest op, never a new file; the kept form keeps it; Firefox gets downloads (S5e1)', () => {
  const e = suggestedEntry([], sugg(), port, '#0072b2');
  const open = (k: string) => (k === port.key ? 'dev-lab-board' : null);
  const used = new Set<string>();
  const add = planLoggers([{ ...e, dest: 'folder' }], new Map(), open, used)[0];
  assert.equal(add.op === 'add' && add.dest, 'folder');
  const placed = new Map<string, Placed>([[e.id, { key: 4, source: 'dev-lab-board', spec: placedSpec(e, 'dev-lab-board'), on: true, dest: 'browser' }]]);
  assert.deepEqual(planLoggers([{ ...e, dest: 'folder' }], placed, open, used), [{ op: 'dest', id: e.id, key: 4, dest: 'folder' }]);
  assert.deepEqual(planLoggers([{ ...e, dest: 'folder' }], placed, open, used, (x) => effectiveDest(x.dest, false)), [{ op: 'dest', id: e.id, key: 4, dest: 'download' }]);
  assert.deepEqual(planLoggers([e], placed, open, used), []);
  assert.equal(effectiveDest('folder', true), 'folder');
  assert.equal(effectiveDest('download', true), 'download');
  for (const dest of ['folder', 'download'] as const) assert.equal(readLoggers(writeLoggers([{ ...e, dest }]))[0].dest, dest);
  const odd = JSON.parse(writeLoggers([e]));
  odd.list[0].dest = 'cloud';
  assert.equal(readLoggers(JSON.stringify(odd))[0].dest, 'browser');
});
