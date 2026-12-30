// D45's batch check after BL617 (D720): one batch over the limit is a strike, not a pause; the logger is held when the
// limit is passed twice in a row (in one batch or in two that follow each other), or at once when the share check
// agrees. Every test runs on a scripted CPU clock: no wall time is measured.

import test from 'node:test';
import assert from 'node:assert/strict';

import { BASE } from '../../logging/testbase';
import { Rig } from './testkit';

/**
 * A CPU clock that goes on by the next scripted step at every reading, then by nothing. The set reads it once before
 * a batch, once after every line a logger takes, and once after the batch: `batch(a, b)` is a batch of two lines that
 * took a and b ms.
 */
function scripted(): { cpu: () => number; batch: (...lines: number[]) => void; left: () => number } {
  let c = 0;
  const steps: number[] = [];
  return {
    cpu: () => (c += steps.shift() ?? 0),
    batch: (...lines) => void steps.push(0, ...lines, 0),
    left: () => steps.length,
  };
}

const enc = new TextEncoder();

function rigWith(clock: { cpu: () => number }): Rig {
  const rig = new Rig({ cpu: clock.cpu });
  rig.now = BASE;
  return rig;
}

function lines(n: number, from = 0): Uint8Array {
  let s = '';
  for (let i = 0; i < n; i++) s += `line ${from + i}\n`;
  return enc.encode(s);
}

test('slow (BL617): one line held up for 80 ms does not pause the logger, and no line of its batch is lost', () => {
  const clock = scripted();
  const rig = rigWith(clock);
  const lg = rig.set.add({ name: 'all', format: 'text', clockLine: false });
  clock.batch(0.01, 80, 0.01, 0.01, 0.01);
  rig.push(lines(5), BASE + 1);
  assert.equal(clock.left(), 0);
  assert.equal(lg.state, 'running');
  assert.equal(lg.pause, null);
  assert.equal(lg.records, 5);
  clock.batch(0.01, 0.01);
  rig.push(lines(2, 5), BASE + 20);
  assert.equal(lg.state, 'running');
  assert.equal(lg.records, 7);
  rig.set.stopAll();
  assert.equal(rig.sink.text(rig.sink.of('all')[0]).split('\n').filter((l) => l !== '').length, 7);
});

test('slow (BL617): a rule that is slow on every line is held in its first batch, after passing the limit twice', () => {
  const clock = scripted();
  const rig = rigWith(clock);
  const lg = rig.set.add({ name: 'slow', format: 'text' });
  const fine = rig.set.add({ name: 'fine', format: 'text' });
  // 30 ms a line: over 50 ms after line 2 (a strike), over the next 50 ms after line 4 (held)
  clock.batch(30, 30, 30, 30);
  rig.push(lines(40), BASE + 1);
  assert.equal(lg.state, 'paused');
  assert.equal(lg.pause?.kind, 'batch');
  assert.ok(lg.pause?.kind === 'batch' && lg.pause.lines === 4 && lg.pause.ms === 120 && lg.pause.limit === 50, JSON.stringify(lg.pause));
  assert.equal(lg.lines, 4);
  assert.equal(fine.records, 40);
});

test('slow (BL617): two batches in a row over the limit hold the logger, the first alone does not', () => {
  const clock = scripted();
  const rig = rigWith(clock);
  const lg = rig.set.add({ name: 'slow', format: 'text' });
  clock.batch(60);
  rig.line('one', BASE + 1);
  assert.equal(lg.state, 'running');
  clock.batch(60);
  rig.line('two', BASE + 2);
  assert.equal(lg.state, 'paused');
  assert.ok(lg.pause?.kind === 'batch' && lg.pause.ms === 60 && lg.pause.lines === 1, JSON.stringify(lg.pause));
  assert.equal(lg.records, 2);
});

test('slow (BL617): a batch within the limit forgets the strike, and so does Resume', () => {
  const clock = scripted();
  const rig = rigWith(clock);
  const lg = rig.set.add({ name: 'now and then', format: 'text' });
  for (let k = 0; k < 6; k++) {
    clock.batch(k % 2 === 0 ? 60 : 1);
    // 400 ms of the line clock apart: 61 ms in 800 ms is under the share check's quarter
    rig.line(`line ${k}`, BASE + k * 400);
    assert.equal(lg.state, 'running', `after batch ${k}`);
  }
  assert.equal(lg.records, 6);
  clock.batch(60);
  rig.line('a', BASE + 3000);
  clock.batch(60);
  rig.line('b', BASE + 3001);
  assert.equal(lg.state, 'paused');
  lg.resume();
  clock.batch(60);
  rig.line('c', BASE + 3002);
  assert.equal(lg.state, 'running', 'one slow batch after Resume is a first strike again');
});

test('slow (BL617): one batch that alone uses the share of a second is held at once (the share check agrees)', () => {
  const clock = scripted();
  const rig = rigWith(clock);
  const lg = rig.set.add({ name: 'runaway', format: 'text' });
  // a quarter of a second is 250 ms: one line of 300 ms is past it
  clock.batch(300);
  rig.push(lines(3), BASE + 1);
  assert.equal(lg.state, 'paused');
  assert.ok(lg.pause?.kind === 'batch' && lg.pause.ms === 300 && lg.pause.lines === 1, JSON.stringify(lg.pause));
});

test('slow (BL617): a first batch over the limit is held at once when the logger already used its share', () => {
  const clock = scripted();
  const rig = rigWith(clock);
  const lg = rig.set.add({ name: 'busy', format: 'text' });
  // five batches of 40 ms in 50 ms of the line clock: 200 ms used, each under the batch limit
  for (let k = 0; k < 5; k++) {
    clock.batch(40);
    rig.line(`line ${k}`, BASE + k * 10);
    assert.equal(lg.state, 'running');
  }
  // 60 ms more makes 260 ms in this window: over a quarter of a second
  clock.batch(60);
  rig.line('one more', BASE + 60);
  assert.equal(lg.state, 'paused');
  assert.equal(lg.pause?.kind, 'batch');
});
