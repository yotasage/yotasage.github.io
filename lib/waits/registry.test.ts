// O3c: the waits' registry and estimate moved to lib/waits/ so the FFT tool has its own registry without the
// plotter's code; the plotter's modules still import them from lib/plotter/ (re-exports of the same code).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as shared from './registry';
import * as sharedLeft from './timeLeft';
import * as plotter from '../plotter/waits';
import * as plotterLeft from '../plotter/timeLeft';
import { fftWaits } from '../fft/waits';

test('the plotter re-exports the shared registry and estimate (one implementation)', () => {
  assert.equal(plotter.WaitRegistry, shared.WaitRegistry);
  assert.equal(plotter.shownWaits, shared.shownWaits);
  assert.equal(plotter.SHOW_AFTER_MS, 150);
  assert.equal(plotterLeft.estimateTimeLeft, sharedLeft.estimateTimeLeft);
  assert.ok(plotter.waits instanceof shared.WaitRegistry);
});

test("the FFT tool's registry is its own: the plotter's waits never show there and back", () => {
  const a = plotter.waits.begin({ kind: 'sendFft', trace: 'C3', samples: 10_000_000 });
  const b = fftWaits.begin({ kind: 'analysis', name: 'C3', model: 'welch' });
  assert.deepEqual(plotter.waits.list().map((w) => w.what.kind), ['sendFft']);
  assert.deepEqual(fftWaits.list().map((w) => w.what.kind), ['analysis']);
  a.end();
  b.end();
  assert.equal(fftWaits.list().length, 0);
});

test('the estimate of a steady FFT wait (segments counted) and its rounding', () => {
  let now = 0;
  const reg = new shared.WaitRegistry(() => now);
  const w = reg.begin({ kind: 'analysis', name: 'x', model: 'welch' });
  // 73 segments at 25 ms each after a 100 ms start: at 1.2 s, 44 done; 29 left take 0.725 s.
  for (let k = 1; k <= 44; k++) {
    now = 100 + 25 * k;
    w.progress(k / 73, { n: k, of: 73, unit: 'segments' });
  }
  now = 1200;
  const s = sharedLeft.secondsLeft(w.current, now);
  assert.ok(s !== null && Math.abs(s - 0.725) < 0.03, `secondsLeft ${s}`);
  assert.deepEqual(sharedLeft.estimateTimeLeft(w.current, now), { unit: 's', n: 1 });
  assert.equal(w.current.count?.unit, 'segments');
  w.end();
});
