// Step X3a of docs/plotter/milestones-2.md: the wheel rules of D38 / ux.md §2 and the range arithmetic they use.
import assert from 'node:assert/strict';
import test from 'node:test';
import { panBy, wheelDelta, wheelRule, zoomAround, zoomFactor } from './wheel';

const m = (ctrl = false, shift = false, alt = false) => ({ ctrlKey: ctrl, shiftKey: shift, altKey: alt });

test('a plain wheel only asks for the hint, over the plot and every axis', () => {
  for (const over of ['plot', 'x', 'yLeft', 'yRight'] as const) assert.deepEqual(wheelRule(m(), over), { kind: 'hint' });
});

test('every modifier does what ux.md §2 says', () => {
  assert.deepEqual(wheelRule(m(true), 'plot'), { kind: 'zoom', axis: 'x' });
  assert.deepEqual(wheelRule({ ...m(), metaKey: true }, 'plot'), { kind: 'zoom', axis: 'x' });
  assert.deepEqual(wheelRule(m(true, true), 'plot'), { kind: 'zoom', axis: 'yLeft' });
  assert.deepEqual(wheelRule(m(true), 'x'), { kind: 'zoom', axis: 'x' });
  assert.deepEqual(wheelRule(m(true), 'yLeft'), { kind: 'zoom', axis: 'yLeft' });
  assert.deepEqual(wheelRule(m(true), 'yRight'), { kind: 'zoom', axis: 'yRight' });
  assert.deepEqual(wheelRule(m(false, true), 'plot'), { kind: 'pan', axis: 'x' });
  assert.deepEqual(wheelRule(m(false, true), 'x'), { kind: 'pan', axis: 'x' });
  assert.deepEqual(wheelRule(m(false, true), 'yRight'), { kind: 'pan', axis: 'yRight' });
  assert.deepEqual(wheelRule(m(false, false, true), 'plot'), { kind: 'pan', axis: 'yLeft' });
  assert.deepEqual(wheelRule(m(false, false, true), 'yRight'), { kind: 'pan', axis: 'yRight' });
});

test('zoom and pan keep the anchor and the span on linear and log axes', () => {
  assert.deepEqual(zoomAround(0, 10, 5, 0.5), [2.5, 7.5]);
  const [lo, hi] = zoomAround(1, 1000, 10, 0.5, true)!;
  assert.ok(Math.abs(Math.log10(lo) - 0.5) < 1e-12 && Math.abs(Math.log10(hi) - 2) < 1e-12);
  assert.deepEqual(panBy(0, 10, 0.1), [1, 11]);
  const [a, b] = panBy(1, 100, 0.5, true)!;
  assert.ok(Math.abs(Math.log10(a) - 1) < 1e-12 && Math.abs(Math.log10(b) - 3) < 1e-12);
  assert.equal(zoomAround(0, 10, 5, 0), null);
  assert.ok(zoomFactor(100) > 1.15 && zoomFactor(100) < 1.2 && zoomFactor(-100) < 1);
  assert.equal(wheelDelta({ deltaX: 0, deltaY: 3, deltaMode: 1 }), 99);
  assert.equal(wheelDelta({ deltaX: -40, deltaY: 0 }), -40);
});
