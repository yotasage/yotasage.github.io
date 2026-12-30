// A logger's times follow the PC's clock (pcclock.ts), as Instrument control's files do, so the two tools' logs of one
// run stay on one time.

import test from 'node:test';
import assert from 'node:assert/strict';

import { BASE } from '../../logging/testbase';
import { Rig } from './testkit';

test('a logger that runs for days beside a drifting line clock: lines on the PC clock, midnight files at midnight, a stop at its time', () => {
  const DAY = 86_400_000;
  const ppm = 200; // 17 s a day
  const pc = (t: number): number => BASE + t * (1 + ppm / 1e6);
  const r: Rig = new Rig({ clock: () => ({ stamp: r.now, wall: Math.floor(pc(r.now)) }) });
  const stopAt = BASE + 4 * DAY;
  r.set.add({ name: 'T', format: 'csv', time: 'unix', columns: ['time', 'line'], stop: { kind: 'at', wall: stopAt }, rotate: { midnight: true } });
  let n = 0;
  for (let t = 0; pc(t) < stopAt + 30_000; t += 1000) r.line(`x${n++}`, t);
  const files = r.sink.files.map((f) => ({ wall: f.wall, rows: r.sink.text(f).split('\r\n').filter((l) => /,x\d+$/.test(l)).map((l) => l.split(',')) }));
  assert.equal(files.length, 5, 'four midnights');
  let worst = 0;
  let prev = 0;
  let last = 0;
  for (const f of files) {
    for (const [time, text] of f.rows) {
      const w = Number(time) * 1000;
      worst = Math.max(worst, Math.abs(w - pc(Number(text.slice(1)) * 1000)));
      assert.ok(w > prev);
      prev = w;
    }
    last = Number(f.rows[f.rows.length - 1][0]) * 1000;
  }
  assert.ok(worst < 6, `${worst} ms`);
  assert.ok(Math.abs(last - stopAt) <= 1010, `the last line ${last - stopAt} ms from the stop`);
  for (const f of files.slice(1)) {
    const first = Number(f.rows[0][0]) * 1000;
    const midnight = new Date(first + 3_600_000 + (first >= Date.UTC(2026, 2, 29, 1) ? 3_600_000 : 0));
    assert.ok(midnight.getUTCHours() === 0 && midnight.getUTCMinutes() === 0 && midnight.getUTCSeconds() <= 1, midnight.toISOString());
  }
});
