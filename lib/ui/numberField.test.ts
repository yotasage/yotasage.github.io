import assert from 'node:assert/strict';
import test from 'node:test';

import { numberSettled, numberTyped } from './numberField';

/** What a visitor who types `keys` one by one sees taken after each key. */
const typing = (keys: string, min: number, max: number, integer: boolean) => [...keys].map((_, i) => numberTyped(keys.slice(0, i + 1), min, max, integer));

test('an emptied field takes nothing, and 101 typed into it is 101 (BL716)', () => {
  assert.equal(numberTyped('', 1, 2047, true), null);
  assert.equal(numberTyped('   ', 1, 2047, true), null);
  assert.deepEqual(typing('101', 1, 2047, true), [1, 10, 101]);
});

test('a number under the lowest allowed is not taken while it may still grow', () => {
  assert.deepEqual(typing('150', 72, 1200, true), [null, null, 150]);
  assert.deepEqual(typing('0.25', 0.05, 50, false), [null, null, 0.2, 0.25]);
  assert.deepEqual(typing('85', 10, 100, true), [null, 85]);
});

test('what is no number, outside the limits or not whole is not taken', () => {
  for (const text of ['-', '.', '1e', 'abc', '1e999', '--5', 'NaN', 'Infinity']) assert.equal(numberTyped(text, -1e9, 1e9, false), null, text);
  assert.equal(numberTyped('101', 1, 100, true), null);
  assert.equal(numberTyped('0', 1, 100, true), null);
  assert.equal(numberTyped('2.5', 1, 100, true), null);
  assert.equal(numberTyped('2.5', 1, 100, false), 2.5);
  assert.equal(numberTyped('-0.5', -Infinity, Infinity, false), -0.5);
  assert.equal(numberTyped('1e3', 0, 1e6, true), 1000);
});

test('the limits themselves are taken, at every size', () => {
  for (const [min, max] of [[1e-15, 1e-12], [1, 16], [1e9, 4e9], [-5, -1]] as const) {
    assert.equal(numberTyped(String(min), min, max, false), min);
    assert.equal(numberTyped(String(max), min, max, false), max);
    assert.equal(numberTyped(String(max * (max > 0 ? 1.001 : 0.999)), min, max, false), null);
  }
});

test('a field that is left settles: limits and whole numbers are met, and no number keeps the value in use', () => {
  assert.equal(numberSettled('', 7, 1, 100, true), 7);
  assert.equal(numberSettled('-', 7, 1, 100, true), 7);
  assert.equal(numberSettled('abc', 7, 1, 100, true), 7);
  assert.equal(numberSettled('1e999', 7, 1, 100, true), 7);
  assert.equal(numberSettled('0', 7, 1, 100, true), 1);
  assert.equal(numberSettled('5', 4096, 16, 131072, true), 16);
  assert.equal(numberSettled('500', 7, 1, 100, true), 100);
  assert.equal(numberSettled('2.4', 7, 1, 100, true), 2);
  assert.equal(numberSettled('2.4', 7, 1, 100, false), 2.4);
  assert.equal(numberSettled('42', 7, 1, 100, true), 42);
  assert.equal(numberSettled('-3', 0, -Infinity, Infinity, false), -3);
});

test('a text that is taken while typed settles to the same number', () => {
  for (const text of ['1', '16', '101', '0.25', '-0.5', '1e3', '2047']) {
    const taken = numberTyped(text, -1e6, 1e6, false);
    assert.notEqual(taken, null, text);
    assert.equal(numberSettled(text, 999, -1e6, 1e6, false), taken, text);
  }
});
