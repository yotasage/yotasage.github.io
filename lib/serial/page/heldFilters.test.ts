import test from 'node:test';
import assert from 'node:assert/strict';

import { HeldFilters } from './heldFilters';
import type { FilterSpec } from './readingSettings';

const f = (id: string, text: string, o: Partial<FilterSpec> = {}): FilterSpec => ({ id, text, regex: true, caseSensitive: false, mode: 'show', on: true, ...o });
const ids = (l: readonly FilterSpec[]) => l.map((x) => x.id);
const STUCK = { line: 'x aaaa', n: 7, part: 1, ms: 1050 };

test('held filters: the one that ran away is left out until it is changed, turned off and on, or freed', () => {
  const h = new HeldFilters(), a = f('a', 'x+'), b = f('b', '(a+)+~'), c = f('c', 'y', { regex: false }), off = f('d', 'z', { on: false }), none = f('e', '');
  const list = [a, off, none, b, c];
  const ran = h.use('s', list);
  assert.deepEqual(ids(ran), ['a', 'b', 'c']);
  h.hold('s', ran, STUCK, () => true);
  assert.equal(h.why('s', b), STUCK);
  assert.deepEqual(ids(h.use('s', list)), ['a', 'c'], 'the others go on');
  assert.deepEqual(ids(h.use('other', list)), ['a', 'b', 'c'], 'another port has other lines');
  assert.deepEqual(ids(h.use('s', [a, { ...b, mode: 'hide' }, c])), ['a', 'c'], 'show or hide is no change of the pattern');
  // changed, and changed back
  assert.deepEqual(ids(h.use('s', [a, { ...b, text: '(a+)+' }, c])), ['a', 'b', 'c']);
  assert.deepEqual(ids(h.use('s', list)), ['a', 'b', 'c']);
  h.hold('s', ran, STUCK, () => true);
  h.use('s', [a, { ...b, on: false }, c]);
  assert.equal(h.why('s', b), null, 'turned off and on');
  h.hold('s', ran, STUCK, () => true);
  h.free('s', b);
  assert.deepEqual(ids(h.use('s', list)), ['a', 'b', 'c']);
});

test('held filters: after a restart that does not say which, those that could have done it', () => {
  const h = new HeldFilters(), list = [f('a', 'x+'), f('b', 'plain', { regex: false }), f('c', 'y+')];
  h.hold('s', list, { line: '', n: -1, part: -1, ms: 2000 }, (x) => x.regex);
  assert.deepEqual(ids(h.use('s', list)), ['b']);
});
