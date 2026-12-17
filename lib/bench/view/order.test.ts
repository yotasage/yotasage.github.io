import test from 'node:test';
import assert from 'node:assert/strict';

import { dropKey, moveKey, ORDER_MAX, ordered, readOrder, stepKey } from './order';
import { DEFAULT_SETTINGS, dropFromOrders, parseSettings, serializeSettings, setOrder } from './settings';

const items = (...keys: string[]): { key: string }[] => keys.map((key) => ({ key }));
const keysOf = (xs: readonly { key: string }[]): string[] => xs.map((x) => x.key);

test('ordered: the order first, the rest after it in the given order (new instruments last)', () => {
  assert.deepEqual(keysOf(ordered(items('a', 'b', 'c', 'd'), [])), ['a', 'b', 'c', 'd']);
  assert.deepEqual(keysOf(ordered(items('a', 'b', 'c', 'd'), ['c', 'a'])), ['c', 'a', 'b', 'd']);
  // Keys of instruments not shown (hidden, away) are passed over.
  assert.deepEqual(keysOf(ordered(items('a', 'b', 'c'), ['x', 'c', 'y', 'b', 'a'])), ['c', 'b', 'a']);
  assert.deepEqual(keysOf(ordered(items('a', 'b', 'e', 'c'), ['c', 'b', 'a'])), ['c', 'b', 'a', 'e']);
});

test('moveKey: to the end, to the front, nowhere', () => {
  const shown = ['a', 'b', 'c', 'd'];
  assert.deepEqual(moveKey([], shown, 'b', 3), ['a', 'c', 'd', 'b']);
  assert.deepEqual(moveKey([], shown, 'd', 0), ['d', 'a', 'b', 'c']);
  assert.deepEqual(moveKey([], shown, 'b', 99), ['a', 'c', 'd', 'b']);
  assert.deepEqual(moveKey([], shown, 'b', -5), ['b', 'a', 'c', 'd']);
  const same: readonly string[] = ['a', 'b'];
  assert.equal(moveKey(same, shown, 'b', 1), same);
  assert.equal(moveKey(same, shown, 'zz', 0), same);
});

test('moveKey: a key not shown now keeps its slot of the full list', () => {
  // h (hidden) stands second; moving d first leaves h second in the full list.
  const order = ['a', 'h', 'b', 'c', 'd'];
  const shown = ['a', 'b', 'c', 'd'];
  const next = moveKey(order, shown, 'd', 0);
  assert.deepEqual(next, ['d', 'h', 'a', 'b', 'c']);
  assert.deepEqual(keysOf(ordered(items('a', 'b', 'c', 'd'), next)), ['d', 'a', 'b', 'c']);
  // Shown again, h is where it was.
  assert.deepEqual(keysOf(ordered(items('a', 'b', 'c', 'd', 'h'), next)), ['d', 'h', 'a', 'b', 'c']);
});

test('moveKey: shown keys the order lacks are taken in at their present places', () => {
  const next = moveKey(['c', 'a'], ['c', 'a', 'b', 'd'], 'd', 1);
  assert.deepEqual(next, ['c', 'd', 'a', 'b']);
});

test('stepKey: one place earlier or later, unchanged at the ends', () => {
  const shown = ['a', 'b', 'c'];
  assert.deepEqual(stepKey([], shown, 'b', -1), ['b', 'a', 'c']);
  assert.deepEqual(stepKey([], shown, 'b', 1), ['a', 'c', 'b']);
  const order: readonly string[] = [];
  assert.equal(stepKey(order, shown, 'a', -1), order);
  assert.equal(stepKey(order, shown, 'c', 1), order);
});

test('dropKey and the length limit', () => {
  const order: readonly string[] = ['a', 'b'];
  assert.deepEqual(dropKey(order, 'a'), ['b']);
  assert.equal(dropKey(order, 'x'), order);
  const many = Array.from({ length: ORDER_MAX }, (_, i) => `k${i}`);
  const next = moveKey(many, ['n1', 'n2'], 'n2', 0);
  assert.equal(next.length, ORDER_MAX);
  assert.deepEqual(next.slice(-2), ['n2', 'n1']);
  assert.equal(next[0], 'k2');
});

test('readOrder: strings only, once each, of a sane length', () => {
  assert.deepEqual(readOrder(['a', 'a', 3, '', 'x'.repeat(200), 'b', null]), ['a', 'b']);
  assert.deepEqual(readOrder('a,b'), []);
  assert.equal(readOrder(Array.from({ length: 500 }, (_, i) => `k${i}`)).length, ORDER_MAX);
});

test('settings: older settings load with no orders; the orders round-trip; Forget completely drops a key from both', () => {
  const old = JSON.stringify({ v: 1, tool: {}, levels: {}, backs: [], view: 'bench', reconnect: false });
  const s = parseSettings(old);
  assert.deepEqual(s.cardOrder, []);
  assert.deepEqual(s.frontOrder, []);
  assert.equal(s.view, 'bench');
  const t = setOrder(setOrder(DEFAULT_SETTINGS, 'cardOrder', ['A:2', 'A:1']), 'frontOrder', ['B:1', 'A:1']);
  assert.equal(setOrder(t, 'cardOrder', t.cardOrder), t);
  const back = parseSettings(serializeSettings(t));
  assert.deepEqual(back.cardOrder, ['A:2', 'A:1']);
  assert.deepEqual(back.frontOrder, ['B:1', 'A:1']);
  const d = dropFromOrders(back, 'A:1');
  assert.deepEqual(d.cardOrder, ['A:2']);
  assert.deepEqual(d.frontOrder, ['B:1']);
  assert.equal(dropFromOrders(d, 'Z:9'), d);
  assert.deepEqual(parseSettings(JSON.stringify({ v: 1, cardOrder: 'bad', frontOrder: [1, 'x'] })).frontOrder, ['x']);
});
