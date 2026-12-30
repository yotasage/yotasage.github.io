// The model of loggers and captures as a second tool uses it (step L9a of docs/log-hub/engine-steps.md): keys of its own,
// no tiles and no simulated ports. Captures and loggers are made, kept, read back and planned, and what the plan gives
// writes the rows it should.
import test from 'node:test';
import assert from 'node:assert/strict';

import { ArraySource } from '../arraySource';
import { LoggerSet } from '../logger';
import '../mods';
import { MemorySink } from '../sink';
import { compilePattern, compileSteps } from '../stepsCompile';
import { BASE, euZone } from '../testbase';
import { capturesCodec, renameInLists } from './captureCheck';
import { newCaptureId, valuesOf, type ListCapture } from './captureList';
import { planEntries } from './capturePlan';
import { isWaiting, moveLogger, newEntry, planLoggers, readLoggers, recordEntry, writeLoggers, type LoggerEntry, type PortRef } from './loggers';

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
  kept.set(LOGGERS, writeLoggers(all));
  // this reader is the form from before V1b: the picked values are read by loggerValues.ts, which moves in step L9b
  assert.deepEqual(readLoggers(kept.get(LOGGERS)), all.map(({ values: _v, headers: _h, ...e }) => e));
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
