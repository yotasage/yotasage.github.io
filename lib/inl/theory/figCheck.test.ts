// K20 (BL480): the theory figures' axis words checked by machine (figCheck.ts): a Y tick word that reaches the rotated
// axis word, and a word whose box a grid line crosses, are found; the same plot with room is clean.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gridProblems, tickWordProblems } from './figCheck';
import { linAxis, PLOT, text, yScale, type Plot } from './frame';

const plotWith = (ticks: number[], d: number, key: string | null = 'axis'): Plot => {
  const sy = yScale(-0.5, 0.5);
  return { rect: PLOT, x: null, y: { ticks: ticks.map((v) => ({ v, at: sy.at(v), d })), minor: [], key: key ?? undefined, log: false } };
};

test('a Y tick word of five characters reaches the rotated axis word; four do not; no axis word, no problem', () => {
  assert.equal(tickWordProblems('f/a', plotWith([-0.25, 0, 0.25], 2)).length, 1);
  assert.deepEqual(tickWordProblems('f/a', plotWith([-0.2, 0, 0.2], 1)), []);
  assert.deepEqual(tickWordProblems('f/a', plotWith([-0.25, 0.25], 2, null)), []);
  assert.deepEqual(tickWordProblems('f/a', { rect: PLOT, x: null, y: linAxis(yScale(0, 100), true, 'k') }), []);
});

test('a word on a grid line is found, one between the lines is not; a plot with a zero line has no grid', () => {
  const pl = plotWith([-0.5, -0.25, 0, 0.25, 0.5], 2);
  const at = pl.y.ticks[2].at;
  assert.equal(gridProblems('f', pl, text(100, at + 3, 'start', 'text', { key: 'w' }), 'w').length, 1);
  assert.equal(gridProblems('f', pl, text(100, at, 'start', 'text', { key: 'w' }), 'w').length, 1);
  assert.deepEqual(gridProblems('f', pl, text(100, at - 14, 'start', 'text', { key: 'w' }), 'w'), []);
  assert.deepEqual(gridProblems('f', { ...pl, zeroAt: at }, text(100, at + 3, 'start', 'text', { key: 'w' }), 'w'), []);
  assert.deepEqual(gridProblems('f', pl, text(10, at + 3, 'start', 'text', { key: 'w' }), 'w'), [], 'outside the plot');
});
