import test from 'node:test';
import assert from 'node:assert/strict';

import { LiveNow } from './livenow';

const T = 1_797_792_553_145;

test('the age of a live reading does not grow as the PC clock leaves the monotonic one', () => {
  let mono = 500;
  let wall = T;
  const n = new LiveNow(() => mono, () => wall);
  assert.equal(n.now(), T, 'the PC clock before the first reading');
  const day = 86_400_000;
  for (let d = 0; d <= 9; d++) {
    mono = 500 + d * day;
    wall = T + d * day * (1 + 13.6e-6); // the owner's laptop
    const t = T + d * day - 40;
    n.take([{ t, ageMs: 40 }]);
    mono += 100;
    wall += 100;
    assert.ok(Math.abs(n.now() - t - 140) < 0.01, `day ${d}: ${n.now() - t}`);
  }
  assert.ok(wall - n.now() > 10_000, 'and the PC clock is 10 s away by then');
});

test('without a new message the age counts on, and a PC clock that is set changes nothing', () => {
  let mono = 0;
  let wall = T;
  const n = new LiveNow(() => mono, () => wall);
  n.take([{ t: T, ageMs: 0 }]);
  mono = 7000;
  wall = T - 3_600_000;
  assert.equal(n.now() - T, 7000);
});

test('the newest entry says now; one without a reading, or a message without any, changes nothing', () => {
  let mono = 0;
  const n = new LiveNow(() => mono, () => 0);
  n.take([{ t: T - 9000, ageMs: 10 }, { t: T - 20, ageMs: 20 }, { t: 0, ageMs: 0 }]);
  assert.equal(n.now(), T);
  mono = 50;
  n.take([]);
  n.take([{ t: 0, ageMs: 0 }]);
  assert.equal(n.now(), T + 50);
});
