// K13b (BL446, BL447): the headline strip's roving focus and the preset name's room.
import assert from 'node:assert/strict';
import test from 'node:test';
import { presetFits, rovingIndex } from './roving';

test('arrows move one button, Home and End to the ends, no wrap-around', () => {
  assert.equal(rovingIndex(6, 2, 'ArrowRight'), 3);
  assert.equal(rovingIndex(6, 2, 'ArrowLeft'), 1);
  assert.equal(rovingIndex(6, 5, 'ArrowRight'), 5);
  assert.equal(rovingIndex(6, 0, 'ArrowLeft'), 0);
  assert.equal(rovingIndex(6, 3, 'Home'), 0);
  assert.equal(rovingIndex(6, 3, 'End'), 5);
  assert.equal(rovingIndex(6, 3, 'ArrowUp'), null);
  assert.equal(rovingIndex(6, 3, 'Tab'), null);
  assert.equal(rovingIndex(0, 0, 'Home'), null);
  assert.equal(rovingIndex(4, 9, 'ArrowLeft'), 2);
});

test('the preset name shows only when the tiles still fit with it, and stays while they fit', () => {
  // Not shown yet: it needs its extra width on top of the tiles.
  assert.equal(presetFits(800, 868, 50, false), true);
  assert.equal(presetFits(830, 868, 50, false), false);
  // Shown: the room is already less the name's width, so the tiles must fit that.
  assert.equal(presetFits(800, 818, 50, true), true);
  assert.equal(presetFits(830, 818, 50, true), false);
  // Nothing measured (hidden, meter view): not shown.
  assert.equal(presetFits(0, 868, 50, false), false);
  assert.equal(presetFits(800, 0, 50, true), false);
});
