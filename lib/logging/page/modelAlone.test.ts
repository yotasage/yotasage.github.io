// The model of loggers and captures as a second tool uses it (steps L9a and L9b of docs/log-hub/engine-steps.md): keys of
// its own, no tiles and no simulated ports. Captures are built from a clicked value, explained and applied; loggers are
// made, kept, read back with the values they pick, previewed and planned, and what the plan gives writes the rows it should.
import test from 'node:test';
import assert from 'node:assert/strict';

import { ArraySource } from '../arraySource';
import { LoggerSet } from '../logger';
import '../mods';
import { MemorySink } from '../sink';
import { compilePattern, compileSteps } from '../stepsCompile';
import { BASE, euZone } from '../testbase';
import { applyInLists, lineRunner, suggestedCapture, toRegex } from './captureBuild';
import { capturesCodec, renameInLists } from './captureCheck';
import { newCaptureId, valuesOf, type ListCapture, type StepsListCapture } from './captureList';
import { planEntries, plannedSpec } from './capturePlan';
import { explainRegex } from './explain';
import { previewLogger, type PreviewLine } from './loggerPreview';
import { pickValues, withHeader, withWhen } from './loggerRow';
import { isWaiting, moveLogger, newEntry, planLoggers, readLoggers, recordEntry, type LoggerEntry, type PortRef } from './loggers';
import { readEntries, writeLoggerEntries } from './loggerValues';

const CAPTURES = capturesCodec('second.captures', compilePattern);
const LOGGERS = 'second.loggers';
const BOARD: PortRef = { key: 'link:board', name: 'Board' };
const METER: PortRef = { key: 'link:meter', name: 'Meter' };
const sourceOf = (port: string): string | null => (port === BOARD.key ? 'src-1' : null);

function captures(): ListCapture[] {
  const list: ListCapture[] = [];
  list.push({ id: newCaptureId(list), kind: 'steps', name: 'temp', unit: '°C', steps: [{ kind: 'between', text: 'T1 ', until: ' C' }, { kind: 'read', as: 'number' }] });
  list.push({ id: newCaptureId(list), kind: 'pairs', values: [{ name: 'volt', label: 'U', unit: 'V' }, { name: 'amp', label: 'I', unit: 'A' }] });
  return list;
}

/** A log of picked values, a recording of every line, and a logger for a port that is not open. */
function loggers(): LoggerEntry[] {
  const list: LoggerEntry[] = [];
  list.push({ ...newEntry(list, BOARD, { name: 'values', format: 'csv', columns: ['time', 'temp', 'volt'], time: 'since', clockLine: false }, '#0072b2'), values: ['temp', 'volt'], headers: { volt: 'Supply' } });
  list.push(recordEntry(list, BOARD, '#d55e00', false));
  list.push({ ...newEntry(list, METER, { name: 'values', format: 'csv' }, '#009e73'), values: ['amp'] });
  return list;
}

test('a second tool: captures and loggers are kept under its own keys and read back', () => {
  const kept = new Map<string, string>();
  const list = captures();
  kept.set(CAPTURES.key, CAPTURES.write({ list }));
  assert.deepEqual(CAPTURES.read(kept.get('second.captures') ?? null), { list });
  const all = loggers();
  assert.deepEqual(all.map((e) => [e.id, e.spec.name]), [['l1', 'values'], ['l2', 'record'], ['l3', 'values-2']]);
  kept.set(LOGGERS, writeLoggerEntries(all));
  const names = new Set(valuesOf(list).map((v) => v.name));
  assert.deepEqual(readEntries(kept.get(LOGGERS), names), all, 'whole, with the values they pick and their headers');
  // the reader of the form from before V1b takes the same text, without the picked values
  assert.deepEqual(readLoggers(kept.get(LOGGERS)), all.map(({ values: _v, headers: _h, ...e }) => e));
  // a logger whose value is gone from the list is left out; one with a name the tool keeps for itself too, when it says so
  assert.deepEqual(readEntries(kept.get(LOGGERS), new Set(['temp', 'volt'])).map((e) => e.id), ['l1', 'l2']);
  assert.deepEqual(readEntries(kept.get(LOGGERS), names, (n) => (n === 'record' ? 'kept' : null)).map((e) => e.id), ['l1', 'l3']);
  assert.deepEqual([...kept.keys()], ['second.captures', 'second.loggers']);
});

test('a second tool: the plan without tiles gives the worker its loggers and nothing else, and they write their rows', () => {
  const list = captures();
  const all = loggers();
  const plan = planEntries(list, [...all, { ...all[0], id: 'l9', values: ['gone'] }], compileSteps);
  assert.deepEqual(plan.entries.map((e) => e.id), ['l1', 'l2', 'l3'], 'no hidden watch');
  assert.deepEqual(plan.blocked, [{ id: 'l9', missing: ['gone', 'temp', 'volt'] }]);
  assert.deepEqual(all.map((e) => isWaiting(e, sourceOf)), [false, false, true]);
  const ops = planLoggers(plan.entries, new Map(), sourceOf, new Set());
  assert.deepEqual(ops.map((o) => `${o.op}:${o.id}`), ['add:l1', 'add:l2'], 'the third waits for its port');

  const sink = new MemorySink();
  const source = new ArraySource();
  let now = BASE;
  const set = new LoggerSet({ sink, zone: euZone(), clock: () => ({ stamp: now, wall: now }), cpu: () => 0 });
  for (const o of ops) if (o.op === 'add') set.add(o.spec);
  for (const l of ['T1 20.5 C', 'U=3.3 I=0.1', 'ready']) {
    source.add(l, now, 0);
    set.lines(source, source.end - 1, source.end, 'src-1');
    now += 1000;
  }
  set.stopAll();
  const csv = sink.files.find((f) => f.logger === 'values');
  assert.ok(csv);
  assert.equal(new TextDecoder().decode(sink.bytes(csv)), 'time,temp [°C],Supply [V]\r\n0.000,20.5,\r\n1.000,,3.3\r\n');
  assert.equal(sink.files.find((f) => f.logger === 'record')?.records, 3);
});

test('a second tool: a value renamed takes the loggers that pick it along; a logger moves to a port that is open', () => {
  const parts = { captures: captures(), loggers: loggers() };
  const r = renameInLists(parts, 'volt', 'supply');
  assert.ok(r.value);
  assert.deepEqual(valuesOf(r.value.captures).map((v) => v.name), ['temp', 'supply', 'amp']);
  assert.deepEqual(r.value.captures[1], { id: 'c2', kind: 'pairs', values: [{ name: 'supply', label: 'U', unit: 'V' }, { name: 'amp', label: 'I', unit: 'A' }] });
  assert.deepEqual([r.value.loggers[0].values, r.value.loggers[0].spec.columns, r.value.loggers[0].headers], [['temp', 'supply'], ['time', 'temp', 'supply'], { supply: 'Supply' }]);
  assert.equal(r.value.loggers[2], parts.loggers[2], 'the others are left as they are');
  assert.equal(renameInLists(parts, 'volt', 'amp').problem?.code, 'duplicate');
  const moved = moveLogger(parts.loggers, 'l3', BOARD);
  assert.ok(moved && !isWaiting(moved[2], sourceOf));
  assert.deepEqual([moved[2].port, moved[2].portName], ['link:board', 'Board']);
});

test('a second tool: a capture is built from a clicked value, explained, applied and changed, and a logger that picks it is previewed', () => {
  const line = 'P1 rail: U=3.312 V, ok';
  const at = line.indexOf('3.312');
  const made = suggestedCapture([], line, at, at + 5);
  assert.ok(made?.isNew);
  const cap = { ...(made.capture as StepsListCapture), name: 'rail' };
  assert.equal(cap.kind, 'steps');
  assert.deepEqual(lineRunner(cap)?.run(line).values.map((v) => [v.name, v.text, v.num, v.unit]), [['rail', '3.312', 3.312, 'V']]);
  assert.ok(explainRegex(compilePattern(cap)).some((x) => x.key === 'serialCapture.x.value' && x.params.name === 'rail'));

  // Apply puts it in the list; the logger picks it, with a header of its own and only when it changed
  const first = applyInLists({ captures: [], loggers: [] }, cap);
  assert.ok('added' in first && first.added);
  assert.deepEqual([first.value.captures, first.renames], [[cap], []]);
  const picked = pickValues(newEntry([], BOARD, { name: 'rail', format: 'csv', time: 'since', clockLine: false }, '#0072b2'), ['rail']);
  const e = { ...withHeader(picked, 'rail', 'P1'), spec: withWhen(picked.spec, { kind: 'latest', every: 2 }) };

  // Apply again under another name, as a regex: the logger follows, and what else the tool shows can follow the rename
  const again = applyInLists({ captures: first.value.captures, loggers: [e] }, { ...toRegex({ ...cap, name: 'supply' }) });
  assert.ok('added' in again && !again.added);
  assert.deepEqual(again.renames, [['rail', 'supply']]);
  assert.deepEqual([again.value.loggers[0].values, again.value.loggers[0].headers], [['supply'], { supply: 'P1' }]);
  assert.equal(applyInLists(again.value, { ...cap, id: 'c2', name: 'supply' }).problem?.key, 'serialCapture.b.err.taken');

  // the preview of the planned spec: what it matched, the file's rows, the range, the marks
  const lines = [3.312, 3.318, 3.301, 3.305, 3.309].map((v, i): PreviewLine => ({ text: i === 1 ? 'boot' : line.replace('3.312', String(v)), time: BASE + i * 1000, flags: 0 }));
  const pv = previewLogger(plannedSpec(again.value.loggers[0], again.value.captures, compileSteps).spec, lines, { zone: euZone() });
  assert.equal(pv.error, undefined);
  assert.deepEqual([pv.given, pv.records, pv.head], [5, 3, ['time,P1 [V]', '0.000,3.312', '2.000,3.301', '4.000,3.309']]);
  assert.deepEqual(pv.ranges, [{ name: 'P1', min: '3.301', max: '3.312' }]);
  assert.deepEqual(pv.marked.map((m) => m.groups.map((g) => m.text.slice(g.start, g.end))), [['3.312'], [], ['3.301'], ['3.305'], ['3.309']]);
});
