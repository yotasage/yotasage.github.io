// The serial monitor's loggers against the real clock, run by `npm run test:timing` on a quiet PC and never by
// `npm test` or CI (T2, docs/testing/guide.md): the lab board's 24 hours through four loggers within 5 s, and a regex
// that really stalls (exponential backtracking, over 50 ms of real work a line) paused with its time while the stream
// and the other loggers go on. What the loggers write is in logger.test.ts (its rigs' CPU clock stands still), and the
// time checks' arithmetic on scripted clocks in slow.test.ts.
import test from 'node:test';
import assert from 'node:assert/strict';

import { deviceById } from '../devices/index';
import { recordingLabBoard } from '../devices/labBoard';
import { simulate } from '../devices/simulate';
import { fromPreset } from './preset';
import { BASE } from '../../logging/testbase';
import { Rig } from './testkit';

const enc = new TextEncoder();
const lab = deviceById('lab-board') as NonNullable<ReturnType<typeof deviceById>>;

test('logger: the lab board\'s 24 h through four loggers within 5 s', async (t) => {
  const sim = await simulate(recordingLabBoard(() => {}), { seconds: 86_400, seed: 1, lineEnd: '\r\n' });
  // The time checks' clock stands still (the rig's default): a pause would cut the work this test times.
  const rig = new Rig();
  rig.now = BASE;
  rig.set.add({ name: 'raw', format: 'raw' });
  const text = rig.set.add({ name: 'text', format: 'text', rotate: { midnight: true } });
  rig.set.add(fromPreset(lab.loggers[0]));
  rig.set.add({
    name: 'filtered', format: 'json',
    rule: { steps: [{ kind: 'include', text: 'clock locked' }, { kind: 'exclude', text: 'not ready' }] },
    capture: { kind: 'regex', pattern: String.raw`T1 (?<temp>-?\d+(?:\.\d+)?) C` },
    columns: ['time', 'temp', 'line'],
    throttle: { every: 60 },
  });
  const t0 = performance.now();
  rig.feed(sim, BASE);
  rig.set.stopAll();
  const ms = performance.now() - t0;
  assert.equal(text.records, rig.store.end, 'every line recorded');
  assert.ok(rig.store.end > 85_000, `${rig.store.end} lines`);
  t.diagnostic(`four loggers over the day's ${rig.store.end} lines: ${ms.toFixed(0)} ms`);
  assert.ok(ms < 5000, `four loggers over the day took ${ms.toFixed(0)} ms`);
});

test('logger: the stalling regex is paused with its time, the stream and the other loggers go on', () => {
  const evil = String.raw`^(?<x>(a+)+)$`;
  // grow the line until one exec takes at least 60 ms (exponential backtracking)
  let n = 12;
  for (; n < 34; n++) {
    const t0 = performance.now();
    new RegExp(evil).exec(`${'a'.repeat(n)}!`);
    if (performance.now() - t0 >= 60) break;
  }
  // The real clock for the time checks: this test is about real work.
  const rig = new Rig({ cpu: () => performance.now() });
  rig.now = BASE;
  const slow = rig.set.add({ name: 'slow', format: 'csv', capture: { kind: 'regex', pattern: evil } });
  const fine = rig.set.add({ name: 'fine', format: 'text' });
  const text = `${'a'.repeat(n)}!\n`.repeat(40);
  const t0 = performance.now();
  rig.push(enc.encode(text), BASE + 1);
  rig.push(enc.encode('more\n'), BASE + 2);
  const ms = performance.now() - t0;
  assert.equal(slow.state, 'paused');
  assert.equal(slow.pause?.kind, 'batch');
  assert.ok(slow.pause && slow.pause.ms >= 50 && slow.lines < 10, JSON.stringify(slow.pause));
  assert.equal(fine.records, 41);
  assert.ok(ms < 1000, `${ms.toFixed(0)} ms for 40 lines`);
  slow.resume();
  assert.equal(slow.state, 'running');
});
