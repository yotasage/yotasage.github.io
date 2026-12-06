// Step U5b of docs/plotter/milestones-2.md: the two-finger pan and pinch on the plot (lib/plotter/touch.ts).
import assert from 'node:assert/strict';
import test from 'node:test';
import { pinchDomain, pinchLock, pinchScale } from './touch';

const near = (a: number, b: number, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} ≠ ${b}`);
/** The value at pixel c of an axis (as mapPxToValue: linear or log, inverted for Y). */
const valueAt = (d: [number, number], c: number, start: number, span: number, invert: boolean, log = false) => {
  const f = invert ? 1 - (c - start) / span : (c - start) / span;
  return log ? Math.pow(10, Math.log10(d[0]) + f * (Math.log10(d[1]) - Math.log10(d[0]))) : d[0] + f * (d[1] - d[0]);
};

test('fingers within 20° of an axis zoom that axis alone', () => {
  assert.equal(pinchLock(100, 0), 'x');
  assert.equal(pinchLock(-100, 30), 'x'); // 16.7°
  assert.equal(pinchLock(100, 40), null); // 21.8°
  assert.equal(pinchLock(100, 100), null);
  assert.equal(pinchLock(30, -100), 'y');
  assert.equal(pinchLock(0, 50), 'y');
  assert.equal(pinchLock(0, 0), null);
});

test('the pinch factor is the finger distance ratio; fingers that start too close only pan', () => {
  assert.equal(pinchScale(100, 200), 2);
  assert.equal(pinchScale(200, 100), 0.5);
  assert.equal(pinchScale(10, 200), 1);
  assert.equal(pinchScale(100, 0), 1);
  assert.equal(pinchScale(100, 1e9), 1000);
});

test('a two-finger pan moves the value under the fingers with them and keeps the span', () => {
  const d = { min: 0, max: 10 };
  const next = pinchDomain(d, 50, 150, 1, 0, 500);
  near(next[1] - next[0], 10);
  near(valueAt(next, 150, 0, 500, false), valueAt([0, 10], 50, 0, 500, false));
  // Y: inverted; a drag downwards shows larger values.
  const y = pinchDomain({ min: -1, max: 1 }, 100, 200, 1, 20, 400, true);
  near(y[1] - y[0], 2);
  assert.ok(y[0] > -1);
  near(valueAt(y, 200, 20, 400, true), valueAt([-1, 1], 100, 20, 400, true));
});

test('a pinch zooms about the fingers: the value under their centre stays there', () => {
  for (const [c0, c1, s] of [[250, 250, 2], [100, 300, 0.5], [420, 60, 3.7]] as const) {
    const next = pinchDomain({ min: 2, max: 12 }, c0, c1, s, 40, 400);
    near(next[1] - next[0], 10 / s);
    near(valueAt(next, c1, 40, 400, false), valueAt([2, 12], c0, 40, 400, false));
    const y = pinchDomain({ min: 2, max: 12 }, c0, c1, s, 40, 400, true);
    near(y[1] - y[0], 10 / s);
    near(valueAt(y, c1, 40, 400, true), valueAt([2, 12], c0, 40, 400, true));
  }
});

test('a log axis pans and zooms in decades', () => {
  const next = pinchDomain({ min: 1, max: 1e6, log: true }, 200, 200, 2, 0, 600);
  near(Math.log10(next[1]) - Math.log10(next[0]), 3);
  near(valueAt(next, 200, 0, 600, false, true), valueAt([1, 1e6], 200, 0, 600, false, true), 1e-9);
  assert.ok(next[0] > 0);
});

test('a degenerate plot area or factor leaves the axis as it was', () => {
  assert.deepEqual(pinchDomain({ min: 0, max: 1 }, 10, 20, 2, 0, 0), [0, 1]);
  assert.deepEqual(pinchDomain({ min: 0, max: 1 }, 10, 20, 0, 0, 100), [0, 1]);
});
