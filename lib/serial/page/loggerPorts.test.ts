// U2a (R14, R15, D364–D366): loggers made for a port that is not open wait and start when it opens; a logger moved to
// another port is one change of the list, and the plan closes its file as `move` and opens a new one on the new port.
// The plan's ops are applied to an engine LoggerSet as the page applies them to the worker (useLoggers' reconcile).
import test from 'node:test';
import assert from 'node:assert/strict';

import type { CaptureSpec } from '../../logging/capture';
import type { Logger } from '../../logging/logger';
import { csvRows } from '../../logging/testbase';
import { Rig } from '../logger/testkit';
import { cleanSpec, moveLogger, newEntry, planLoggers, placedSpec, type LoggerEntry, type Placed } from '../../logging/page/loggers';
import { checkLoggerSpec } from '../../logging/page/loggerCheck';
import { waitingFor } from './modelPlan';

const LAB = { key: 'device:lab-board', name: 'Lab board' };
const WX = { key: 'device:weather-station', name: 'Weather station' };
const TEMP: CaptureSpec = { kind: 'regex', pattern: String.raw`T1 (?<temp>-?\d+(?:\.\d+)?) C` };
const HUM: CaptureSpec = { kind: 'regex', pattern: String.raw`hum=(?<hum>-?\d+(?:\.\d+)?)` };
const labLine = (t: string) => `Internal, 25000000 samples/s, sine 1000.000 Hz (25000 samples), clock locked, T1 ${t} C`;
const wxLine = (h: string) => `temp=21.4,hum=${h},press=1013.2`;

/** The page's side: entries, what it placed in the worker (here a LoggerSet) and the open ports' sources. */
function page() {
  const rig = new Rig();
  rig.now = 1000;
  const placed = new Map<string, Placed>();
  const loggers = new Map<number, Logger>();
  const open = new Map<string, string>();
  let next = 1;
  const sourceOf = (k: string) => open.get(k) ?? null;
  const reconcile = (entries: readonly LoggerEntry[]) => {
    const ops = planLoggers(entries, placed, sourceOf, new Set());
    for (const op of ops) {
      if (op.op === 'remove') {
        placed.delete(op.id);
        rig.set.remove(loggers.get(op.key)!, op.reason);
        loggers.delete(op.key);
      } else if (op.op === 'add') {
        const e = entries.find((x) => x.id === op.id)!;
        const key = next++;
        loggers.set(key, rig.set.add(op.spec));
        placed.set(op.id, { key, source: op.source, spec: placedSpec(e, op.source), on: true, dest: op.dest, port: e.port });
      }
    }
    return ops;
  };
  return { rig, placed, open, sourceOf, reconcile };
}

test('loggers without a port: made for a closed port it waits; it starts with a new file when the port opens (R14)', () => {
  const p = page();
  const spec = cleanSpec(checkLoggerSpec({ name: 'both', format: 'csv', captures: [TEMP, HUM], columns: ['temp', 'hum'] }).value!);
  let list = [newEntry([], WX, spec, '#0072b2')];
  assert.equal(list[0].port, WX.key);
  assert.equal(waitingFor(list[0], p.sourceOf), 'SCOM2', 'a simulated port waits by its port name (W2, R37)');
  assert.deepEqual(p.reconcile(list), [], 'nothing is placed while its port is closed');
  assert.equal(p.rig.sink.files.length, 0);
  // another logger of the same name made for the lab board (closed too) gets a unique name
  list = [...list, newEntry(list, LAB, spec, '#d55e00', false)];
  assert.deepEqual(list.map((e) => [e.id, e.spec.name, e.on]), [['l1', 'both', true], ['l2', 'both-2', false]]);
  assert.equal(waitingFor(list[1], p.sourceOf), null, 'an off logger does not wait');
  p.open.set(WX.key, 'wx');
  const ops = p.reconcile(list);
  assert.deepEqual(ops.map((o) => [o.op, o.id]), [['add', 'l1']]);
  assert.equal(waitingFor(list[0], p.sourceOf), null);
  assert.equal(p.rig.sink.files.length, 1, 'a new file');
  p.rig.line(wxLine('48.2'), 2000, 0, 'wx');
  p.rig.line(labLine('31.25'), 2100, 0, 'lab');
  p.rig.set.stopAll();
  assert.deepEqual(csvRows(p.rig.sink.text(p.rig.sink.files[0])), [['temp', 'hum'], ['', '48.2']], 'its own port only');
});

test('moving a logger (R15): one change of the list; a running logger\'s file closes as `move` and a new one opens', () => {
  const p = page();
  p.open.set(LAB.key, 'lab');
  p.open.set(WX.key, 'wx');
  const spec = cleanSpec({ name: 'both', format: 'csv', captures: [TEMP, HUM], columns: ['temp', 'hum'] });
  const first = newEntry([], LAB, spec, '#0072b2');
  const list = [first, newEntry([first], WX, { name: 'other', format: 'text' }, '#d55e00')];
  assert.deepEqual(list.map((e) => e.id), ['l1', 'l2']);
  p.reconcile(list);
  p.rig.line(labLine('31.25'), 2000, 0, 'lab');
  p.rig.line(wxLine('48.2'), 2100, 0, 'wx');
  assert.equal(moveLogger(list, 'l1', LAB), null, 'already there');
  assert.equal(moveLogger(list, 'l9', WX), null, 'no such logger');
  const moved = moveLogger(list, 'l1', WX)!;
  assert.deepEqual(list[0].port, LAB.key, 'the list before is unchanged (the undo entry)');
  assert.deepEqual([moved[0].port, moved[0].portName, moved[0].spec, moved[1]], [WX.key, WX.name, list[0].spec, list[1]]);
  const ops = p.reconcile(moved);
  assert.deepEqual(ops.map((o) => [o.op, o.id, o.op === 'remove' ? o.reason : o.op === 'add' ? o.source : '']), [['remove', 'l1', 'move'], ['add', 'l1', 'wx']]);
  const files = p.rig.sink.of('both');
  assert.equal(files.length, 2);
  assert.equal(p.rig.sink.closed.get(files[0]), 'move', 'the close reason is recorded');
  assert.ok(!p.rig.sink.closed.has(files[1]));
  p.rig.line(labLine('31.30'), 3000, 0, 'lab');
  p.rig.line(wxLine('48.3'), 3100, 0, 'wx');
  // undo: the list before; the logger moves back the same way
  const back = p.reconcile(list);
  assert.deepEqual(back.map((o) => [o.op, o.op === 'remove' ? o.reason : '']), [['remove', 'move'], ['add', '']]);
  p.rig.set.stopAll();
  const rows = p.rig.sink.of('both').map((f) => csvRows(p.rig.sink.text(f)).slice(1));
  assert.deepEqual(rows, [[['31.25', '']], [['', '48.3']], []]);
  // an edit is not a move; a moved logger whose new port is closed closes as moved and waits there
  const edited = p.reconcile([{ ...list[0], spec: { ...list[0].spec, columns: ['hum'] } }, list[1]]);
  assert.deepEqual(edited.map((o) => [o.op, o.op === 'remove' ? o.reason : '']), [['remove', undefined], ['add', '']]);
  p.open.delete(WX.key);
  const away = moveLogger(list, 'l1', WX)!;
  const waits = p.reconcile(away);
  assert.deepEqual(waits.map((o) => [o.op, o.op === 'remove' ? o.reason : '']), [['remove', 'move'], ['remove', undefined]]);
  assert.equal(waitingFor(away[0], p.sourceOf), 'SCOM2');
});

test('moving drops Record\'s "include the lines already shown"', () => {
  const e: LoggerEntry = { ...newEntry([], LAB, { name: 'record', format: 'text' }, '#0072b2'), history: true };
  assert.equal(moveLogger([e], e.id, WX)![0].history, undefined);
});
