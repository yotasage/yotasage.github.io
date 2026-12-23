// G7 (docs/debug-log/plan.md, "Keeping faults on long runs"): the time limit of a capture's formatting, run by
// `npm run test:timing` on a quiet PC and never by `npm test` or CI (T2, docs/testing/guide.md): a 5-minute Mark now
// of four meters polled 38 times a second is formatted in slices of 2 000 lines that take under 15 ms each on average.
// That a slice is at most 2 000 lines, one a task, is counted in captureBudget.test.ts.

import test from 'node:test';
import assert from 'node:assert/strict';

import { CaptureEngine } from './capture';
import { MemCaptureSink, drive } from './captureTestKit';
import { FakeDebugClock } from './fakes';

test('a 5-minute Mark now of four meters at 38 polls a second: a slice of 2 000 lines takes under 15 ms on average', async (t) => {
  const clock = new FakeDebugClock();
  const sink = new MemCaptureSink();
  const engine = new CaptureEngine({ clock, sink, schedule: (fn) => void clock.timer(0, fn) });
  engine.start();
  await drive(engine, clock, 5 * 60_000 + 2000, { keys: ['HMC8012:1', 'HMC8012:2', 'HMC8012:3', 'HMC8012:4'], periodMs: 26, stepMs: 100 });
  engine.mark();
  await clock.advance(2000);
  const f = sink.files.get('capture-0001-mark')!;
  assert.ok(f.ended, 'written by the scheduled slices alone');
  const st = engine.stats();
  assert.ok(st.slices >= 23, `${st.slices} slices`);
  t.diagnostic(`slices ${st.slices}, slowest ${st.sliceMsMax.toFixed(2)} ms, mean ${st.sliceMsMean.toFixed(2)} ms a slice of 2 000 lines`);
  // A few ms a slice on a laptop.
  assert.ok(st.sliceMsMean < 15, `mean ${st.sliceMsMean} ms`);
  await engine.stop();
});
