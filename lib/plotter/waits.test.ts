// O3: the page's registry of waits (waits.ts) and the one time-left estimate (timeLeft.ts).

import assert from 'node:assert/strict';
import test from 'node:test';
import { ESTIMATE_AFTER_MS, estimateTimeLeft, roundTimeLeft, secondsLeft } from './timeLeft';
import { advance, shownWaits, SHOW_AFTER_MS, WaitRegistry, type WaitProgress } from './waits';

/** A wait begun at 0 whose share grows at `rate` per ms from `t0`, reported every 100 ms up to `now`. */
function steady(rate: number, now: number, t0 = 0): WaitProgress {
  let p: WaitProgress = { done: null, startedAt: 0 };
  for (let t = t0; t <= now; t += 100) p = advance(p, Math.min(1, (t - t0) * rate), t);
  return p;
}

test('the estimate: steady rate, counted down between reports, nothing before a second or without a count', () => {
  // 10 % per second: at 2 s, 80 % is left, 8 s.
  const p = steady(1e-4, 2000);
  assert.ok(Math.abs((secondsLeft(p, 2000) ?? 0) - 8) < 0.01, `${secondsLeft(p, 2000)}`);
  assert.deepEqual(estimateTimeLeft(p, 2000), { unit: 's', n: 8 });
  // Counted down from the last report: 0.6 s later, 7.4 s.
  assert.ok(Math.abs((secondsLeft(p, 2600) ?? 0) - 7.4) < 0.01);
  // Not before ESTIMATE_AFTER_MS, however steady.
  const early = steady(1e-3, ESTIMATE_AFTER_MS - 100);
  assert.equal(estimateTimeLeft(early, ESTIMATE_AFTER_MS - 100), null);
  // Indeterminate: never.
  assert.equal(estimateTimeLeft({ done: null, startedAt: 0 }, 60_000), null);
  // Done: nothing left to say.
  assert.equal(estimateTimeLeft(advance(steady(1e-4, 2000), 1, 2100), 2100), null);
  // A first part that jumps (a kept copy) does not make the rate: it is taken from the first report on.
  let j: WaitProgress = { done: null, startedAt: 0 };
  j = advance(j, 0.5, 50);
  for (let t = 150; t <= 2050; t += 100) j = advance(j, 0.5 + (t - 50) * 2.5e-5, t);
  // 2.5 % per second after the jump: at 2.05 s, 0.55 done, 0.45 left, 18 s.
  assert.ok(Math.abs((secondsLeft(j, 2050) ?? 0) - 18) < 0.05, `${secondsLeft(j, 2050)}`);
  // A job whose share does not move yet: no estimate.
  let s: WaitProgress = { done: null, startedAt: 0 };
  s = advance(s, 0.001, 100);
  s = advance(s, 0.002, 1500);
  assert.equal(estimateTimeLeft(s, 1500), null);
});

test('the estimate is rounded: seconds, 5 s steps, under a minute, minutes', () => {
  assert.equal(roundTimeLeft(0.3), null);
  assert.deepEqual(roundTimeLeft(0.6), { unit: 's', n: 1 });
  assert.deepEqual(roundTimeLeft(4.6), { unit: 's', n: 5 });
  assert.deepEqual(roundTimeLeft(9.4), { unit: 's', n: 9 });
  assert.deepEqual(roundTimeLeft(12.4), { unit: 's', n: 10 });
  assert.deepEqual(roundTimeLeft(13), { unit: 's', n: 15 });
  assert.deepEqual(roundTimeLeft(44), { unit: 's', n: 45 });
  assert.deepEqual(roundTimeLeft(50), { unit: 'underMinute' });
  assert.deepEqual(roundTimeLeft(80), { unit: 'min', n: 1 });
  assert.deepEqual(roundTimeLeft(100), { unit: 'min', n: 2 });
  assert.deepEqual(roundTimeLeft(3600), { unit: 'min', n: 60 });
  assert.equal(roundTimeLeft(Number.NaN), null);
  assert.equal(roundTimeLeft(Infinity), null);
});

test('progress never goes back and keeps its first report', () => {
  let p: WaitProgress = { done: null, startedAt: 10 };
  p = advance(p, 0.2, 20);
  p = advance(p, 0.1, 30);
  assert.equal(p.done, 0.2);
  assert.equal(p.firstAt, 20);
  assert.equal(p.firstDone, 0.2);
  p = advance(p, 1.5, 40);
  assert.equal(p.done, 1);
  assert.equal(p.at, 40);
  assert.equal(advance(p, null, 50).done, null);
});

test('the registry: several waits, longest first, short ones hidden, cancel, end', () => {
  let clock = 0;
  const r = new WaitRegistry(() => clock);
  let changes = 0;
  const off = r.subscribe(() => changes++);
  let cancelled = 0;
  const a = r.begin({ kind: 'fit', trace: 'C3', model: 'gaussian' }, { cancel: () => cancelled++ });
  clock = 50;
  const b = r.begin({ kind: 'stats', trace: 'C4' }, { cancel: () => cancelled++ });
  clock = 100;
  const c = r.begin({ kind: 'formula', name: 'C3 − C4' });
  assert.equal(r.list().length, 3);
  // Under SHOW_AFTER_MS nothing is shown.
  assert.deepEqual(shownWaits(r.list(), 120), []);
  // Each shows once it has run SHOW_AFTER_MS, the longest-running first.
  assert.deepEqual(shownWaits(r.list(), SHOW_AFTER_MS).map((w) => w.id), [a.id]);
  assert.deepEqual(shownWaits(r.list(), 400).map((w) => w.id), [a.id, b.id, c.id]);
  // Progress reaches the list (a new snapshot) and the handle.
  const before = r.list();
  clock = 200;
  a.progress(0.42);
  assert.notEqual(r.list(), before);
  assert.equal(r.list().find((w) => w.id === a.id)?.progress.done, 0.42);
  assert.equal(a.current.done, 0.42);
  // Cancel: only a cancellable wait; it leaves the list and its cancel runs once.
  assert.equal(r.cancel(c.id), false);
  assert.equal(r.cancel(a.id), true);
  assert.equal(cancelled, 1);
  assert.equal(a.cancelled, true);
  assert.equal(r.cancel(a.id), false);
  assert.deepEqual(shownWaits(r.list(), 400).map((w) => w.id), [b.id, c.id]);
  // A report or end after a cancel changes nothing; end is safe twice.
  a.progress(0.9);
  a.end();
  b.end();
  b.end();
  c.end();
  assert.equal(r.list().length, 0);
  const n = changes;
  off();
  r.begin({ kind: 'stats' }).end();
  assert.equal(changes, n);
  assert.equal(r.list().length, 0);
});
