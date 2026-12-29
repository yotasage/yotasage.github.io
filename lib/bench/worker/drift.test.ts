// The PC's clock leaves the worker's monotonic one by about a second a day (the owner's nine-day run of 2026-12-20:
// 10.6 s, after which every live reading said "not updating"). What the page shows and the times the tool acts at
// follow the PC's clock; the data files keep the one scale they started with, with a clock pair every hour.

import test from 'node:test';
import assert from 'node:assert/strict';

import { LiveNow } from '../view/livenow';
import { connected, M1, M2 } from './testrig';

const PPM = 5000; // 18 s an hour, so an hour stands for two weeks
const ISO = '2026-12-15T09:30:00.000+01:00';
const pc = (r: { clock: { now(): number } }, start: number): number => Date.parse(ISO) + 0.37 + (r.clock.now() - start) * (1 + PPM / 1e6);
const START = 1_000_000.25;

test('after the PC clock has left the worker clock, live readings are fresh and what the page is told is PC time', async () => {
  const r = await connected({ ppm: PPM, iso: ISO, start: START });
  await r.clock.advance(3_600_000);
  const off = pc(r, START) - (Date.parse(ISO) + r.clock.now() - START);
  assert.ok(off > 17_000, `the clocks are ${off} ms apart`);
  // As the page does it: the bus's clock, fed by the message, against the reading's time.
  const n = new LiveNow(() => r.clock.now(), () => pc(r, START));
  n.take(r.client.view.live.values());
  const l = r.client.view.live.get(M1)!;
  assert.ok(l.ageMs < 1000 && n.now() - l.t < 1000, `age ${n.now() - l.t}`);
  assert.ok(pc(r, START) - l.t > 17_000, 'against the PC clock it would look 18 s old');
  assert.ok(Math.abs(r.core.snapshot().t - pc(r, START)) <= 1);
  await r.run(r.client.startLog());
  await r.clock.advance(200);
  assert.ok(Math.abs((r.state().logSince as number) - pc(r, START)) < 1000, 'the elapsed time starts at 0');
  await r.end();
});

test('a stop time days away comes at its time on the PC clock', async () => {
  const r = await connected({ ppm: PPM, iso: ISO, start: START });
  await r.run(r.client.startLog());
  const at = Math.round(pc(r, START)) + 3 * 3_600_000;
  await r.run(r.client.stopAfter(at));
  // The PC's clock runs fast here: its three hours are over 54 s before the worker's. The last look is within the hour
  // before, so it is at most 18 s late (at a real PC's 14 ppm: 0.05 s).
  await r.clock.advance((3 * 3_600_000) / (1 + PPM / 1e6) - 1000);
  assert.equal(r.state().logging, true);
  await r.clock.advance(20_000);
  assert.equal(r.state().logging, false);
  await r.end();
});

test('an instrument clock is measured against the PC clock as it is now', async () => {
  const r = await connected({ ppm: PPM, iso: ISO, start: START });
  await r.clock.advance(5000);
  const before = r.inst(M2).clock!.offsetS;
  await r.clock.advance(3_600_000);
  await r.run(r.client.measureClocks());
  await r.clock.advance(200);
  const moved = r.inst(M2).clock!.offsetS - before;
  // The simulated instrument keeps the worker's rate (its own few ppm aside), so it has fallen 18 s behind the PC.
  assert.ok(Math.abs(moved + 18) < 0.5, `moved ${moved} s`);
  await r.end();
});

test('the rows of every instrument and the events stay on the PC clock through the run, and the events file says so', async () => {
  // At 300 ppm, twenty times the owner's laptop: 2.2 s in two hours without following.
  const r = await connected({ ppm: 300, iso: ISO, start: START });
  await r.run(r.client.startLog());
  await r.clock.advance(2 * 3_600_000);
  const now = Date.parse(ISO) + 0.37 + (r.clock.now() - START) * (1 + 300 / 1e6);
  assert.ok(now - (Date.parse(ISO) + r.clock.now() - START) > 2000);
  await r.run(r.client.stopLog());
  await r.clock.advance(200);
  for (const f of r.files('data')) {
    const last = r.text(f).trimEnd().split('\r\n').pop() as string;
    const m = /(\d\d):(\d\d):(\d\d):(\d\d\d)$/.exec(last)!;
    const tod = ((Number(m[1]) * 60 + Number(m[2])) * 60 + Number(m[3])) * 1000 + Number(m[4]);
    const late = ((now + 3_600_000) % 86_400_000) - tod;
    // The newest reading is up to a second old (a supply's), never on the old scale 2 s back.
    assert.ok(late > -5 && late < 1100, `${f.name}: ${late} ms`);
  }
  const pairs = [...r.text(r.files('events')[0]).matchAll(/^# clock pair: .* rows_off_ms=(-?[\d.]+)$/gm)].map((x) => Number(x[1]));
  assert.ok(pairs.length >= 4, `${pairs.length} pairs`);
  assert.ok(pairs.every((x) => Math.abs(x) <= 7), pairs.join(', '));
  await r.end();
});
