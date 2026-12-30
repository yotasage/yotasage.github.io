import test from 'node:test';
import assert from 'node:assert/strict';

import type { StartSpec, StopSpec } from '../../logging/gate';
import { BASE } from '../../logging/testbase';
import { Rig } from './testkit';

/** Lines `line 0`…`line 99` a second apart from BASE through one text logger; which were logged, per file. */
function run(start: StartSpec, stop: StopSpec = { kind: 'manual' }, before?: (rig: Rig) => void): number[][] {
  const rig = new Rig();
  rig.now = BASE - 500;
  const lg = rig.set.add({ name: 'g', format: 'text', time: 'none', clockLine: false, start, stop });
  before?.(rig);
  for (let k = 0; k < 100; k++) {
    rig.line(`line ${k}`, BASE + k * 1000);
    if (k === 60 && start.kind === 'manual') {
      lg.startNow();
    }
  }
  rig.set.stopAll();
  return rig.sink.files.map((f) => rig.sink.text(f).split('\n').filter((l) => l !== '').map((l) => Number(l.slice(5))));
}

const range = (a: number, b: number): number[] => Array.from({ length: b - a }, (_, k) => a + k);

test('gate: start now, by hand, at a clock time, after a duration, after N lines', () => {
  assert.deepEqual(run({ kind: 'now' }), [range(0, 100)]);
  assert.deepEqual(run({ kind: 'manual' }), [range(61, 100)]);
  assert.deepEqual(run({ kind: 'at', wall: BASE + 10_500 }), [range(11, 100)]);
  assert.deepEqual(run({ kind: 'at', wall: BASE - 60_000 }), [range(0, 100)]);
  assert.deepEqual(run({ kind: 'after', seconds: 20 }), [range(20, 100)]);
  assert.deepEqual(run({ kind: 'lines', count: 5 }), [range(5, 100)]);
});

test('gate: start at a pattern, with or without its line', () => {
  assert.deepEqual(run({ kind: 'pattern', pattern: { text: 'line 7' } }), [range(7, 100)]);
  assert.deepEqual(run({ kind: 'pattern', pattern: { text: 'line 7' }, include: false }), [range(8, 100)]);
  assert.deepEqual(run({ kind: 'pattern', pattern: { text: String.raw`^line [4-6]\d$`, regex: true } }), [range(40, 100)]);
});

test('gate: stop at a clock time, after a duration, after N records, at a pattern', () => {
  assert.deepEqual(run({ kind: 'now' }, { kind: 'at', wall: BASE + 30_000 }), [range(0, 30)]);
  assert.deepEqual(run({ kind: 'now' }, { kind: 'after', seconds: 15 }), [range(0, 15)]);
  assert.deepEqual(run({ kind: 'now' }, { kind: 'lines', count: 10 }), [range(0, 10)]);
  assert.deepEqual(run({ kind: 'now' }, { kind: 'pattern', pattern: { text: 'line 42' } }), [range(0, 43)]);
  assert.deepEqual(run({ kind: 'now' }, { kind: 'pattern', pattern: { text: 'line 42' }, include: false }), [range(0, 42)]);
  assert.deepEqual(
    run({ kind: 'pattern', pattern: { text: 'line 50' } }, { kind: 'pattern', pattern: { text: 'line 55' } }),
    [range(50, 56)],
  );
});

test('gate: stop after N counts records that pass the rule and throttle; a restart opens a new file', () => {
  const rig = new Rig();
  rig.now = BASE;
  const lg = rig.set.add({
    name: 'g', format: 'text', time: 'none', clockLine: false,
    rule: { steps: [{ kind: 'include', text: String.raw`[02468]$`, regex: true }] },
    throttle: { nth: 2 },
    stop: { kind: 'lines', count: 5 },
  });
  for (let k = 0; k < 100; k++) {
    rig.line(`line ${k}`, BASE + k * 1000);
    if (k === 49) lg.startNow();
  }
  const s = rig.sink;
  const got = s.files.map((f) => s.text(f).trim().split('\n'));
  assert.deepEqual(got, [
    ['line 0', 'line 4', 'line 8', 'line 12', 'line 16'],
    ['line 50', 'line 54', 'line 58', 'line 62', 'line 66'],
  ]);
  assert.deepEqual(s.files.map((f) => f.name), ['g-2026-03-28-120000.txt', 'g-2026-03-28-120049.txt']);
});

test('gate: a stop time while paused still closes the file', () => {
  const rig = new Rig();
  rig.now = BASE;
  const lg = rig.set.add({ name: 'p', format: 'text', stop: { kind: 'after', seconds: 5 } });
  lg.hold({ kind: 'batch', ms: 99, lines: 1, limit: 50 });
  rig.line('x', BASE + 10_000);
  assert.equal(lg.state, 'stopped');
  assert.equal(rig.sink.closed.size, 1);
});
