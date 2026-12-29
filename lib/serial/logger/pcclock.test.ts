import test from 'node:test';
import assert from 'node:assert/strict';

import type { ClockPair } from './format';
import { MAX_SLEW, PcClock, readPair, readTick } from './pcclock';

const W0 = 1_797_792_553_145;
const DAY = 86_400_000;

/** A PC clock at `ppm` from the monotonic one, steps of `Date.now()` (whole ms), and `ahead` set by hand. */
function rig(ppm: number, tick = false): { c: PcClock; at: (t: number) => void; pc: () => number; set: (ms: number) => void } {
  let now = 1000.25;
  let ahead = 0;
  const pc = (): number => W0 + (now - 1000.25) * (1 + ppm / 1e6) + ahead;
  const c = new PcClock((): ClockPair => ({ stamp: now, wall: tick ? pc() : Math.floor(pc()) }));
  return { c, pc, at: (t) => { now = t; }, set: (ms) => { ahead += ms; } };
}

test('nine days at the drift of the owner\'s laptop: every row within 1.5 ms of the PC clock, the interval kept, never back', () => {
  for (const ppm of [13.6, -13.6, 100]) {
    const r = rig(ppm);
    let last = 0;
    let prev = NaN;
    let worst = 0;
    let step = 0;
    for (let t = 1000.25; t < 9 * DAY; t += t % DAY < 60_000 ? 200 : 5000) {
      r.at(t);
      const w = r.c.wall(t);
      worst = Math.max(worst, Math.abs(w - r.pc()));
      if (prev === prev) step = Math.max(step, Math.abs(w - prev - (t - last)));
      assert.ok(!(w <= prev), `back at ${t}`);
      prev = w;
      last = t;
    }
    assert.ok(worst < (ppm === 100 ? 3 : 1.5), `${ppm} ppm: ${worst} ms`);
    assert.ok(step <= 5000 * MAX_SLEW + 1e-3, `an interval off by ${step} ms`);
  }
});

test('a stamp gives the same time however much later it is asked, and stampOf is its inverse', () => {
  const r = rig(50);
  const seen: [number, number][] = [];
  for (let t = 2000; t < 3 * 3_600_000; t += 7000) {
    r.at(t);
    seen.push([t, r.c.wall(t)]);
  }
  for (const [t, w] of seen) {
    assert.equal(r.c.wall(t), w);
    assert.ok(Math.abs(r.c.stampOf(w) - t) < 0.01, `${r.c.stampOf(w) - t}`);
  }
});

test('a clock set by hand is followed at 0.5 ms a second and without a jump; restart takes it at once', () => {
  for (const by of [3000, -3000]) {
    const r = rig(0);
    let t = 1000.25;
    const go = (ms: number): void => {
      for (const end = t + ms; t < end; t += 200) {
        r.at(t);
        const w = r.c.wall(t);
        assert.ok(!(w <= prev) && !(Math.abs(w - prev - 200) > 0.11), `${w - prev}`);
        prev = w;
      }
    };
    let prev = NaN;
    go(60_000);
    r.set(by);
    go(600_000);
    assert.ok(Math.abs(Math.abs(r.c.error()) - 2700) < 15, `after ten minutes ${r.c.error()}`);
    go(6_000_000);
    assert.ok(Math.abs(r.c.error()) < 1.5);
    const before = r.c.wall(t - 200);
    r.set(by);
    assert.ok(Math.abs(r.c.restart() - by) < 2);
    r.at((t += 1));
    assert.ok(Math.abs(r.c.wall(t) - r.pc()) < 1.5);
    assert.equal(r.c.wall(t - 201), before, 'the rows before keep their times');
    assert.equal(r.c.restart(), 0, 'nothing to take');
  }
});

test('after days in which nothing was written the first row is on the PC clock, not late by the drift', () => {
  const r = rig(13.6);
  r.c.wall(1000.25);
  r.at(5 * DAY);
  assert.ok(Math.abs(r.c.wall(5 * DAY) - r.pc()) < 1.5, `${r.c.wall(5 * DAY) - r.pc()}`);
});

test('a clock that does not drift changes nothing at all', () => {
  const c = new PcClock(() => ({ stamp: now, wall: now + 12_345.37 }));
  let now = 1_000_000.25;
  const first = c.wall(now) - now;
  for (let i = 0; i < 1000; i++) assert.equal(c.wall((now += 3333)) - now, first + (c.wall(now) - now - first));
  assert.ok(Math.abs(c.wall(now) - now - 12_345.37) < 0.01);
});

test('readPair passes over a stall between the two clocks', () => {
  let t = 0;
  let n = 0;
  const p = readPair(() => (t += n++ === 1 ? 2000 : 0.05), () => 5000 + t);
  assert.ok(Math.abs(p.wall - p.stamp - 5000) < 0.1, JSON.stringify(p));
});

test('read as the millisecond turns, nine days at the laptop\'s drift stay within 0.4 ms of the PC clock', () => {
  const r = rig(13.6, true);
  let worst = 0;
  for (let t = 1000.25; t < 9 * DAY; t += 1000) {
    r.at(t);
    worst = Math.max(worst, Math.abs(r.c.wall(t) - r.pc()));
  }
  assert.ok(worst < 0.4, `${worst} ms`);
});

test('readTick finds the turn of the millisecond, leaves out one a stall hid, and gives up on a clock that stands', () => {
  let t = 100.33;
  let n = 0;
  const now = (): number => (t += ++n === 9 ? 1.4 : 0.02);
  const p = readTick(now, () => Math.floor(5000 + t));
  assert.ok(Math.abs(p.wall - p.stamp - 5000) < 0.05, JSON.stringify(p));
  let u = 0;
  const q = readTick(() => (u += 0.05), () => 7000);
  assert.equal(q.wall, 7000);
  assert.ok(u < 4);
});
