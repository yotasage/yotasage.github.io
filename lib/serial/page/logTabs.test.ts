import test from 'node:test';
import assert from 'node:assert/strict';

import { closeTab, keepTab, MAX_BYTES, MAX_TABS, NO_TABS, openTab, showTab, sizeTab, tabMove, type TabList } from './logTabs';

const keys = (l: TabList) => l.tabs.map((t) => `${t.key}${t.preview ? '*' : ''}`).join(' ');

test('a press previews in one reused tab; keep and a double-click keep it', () => {
  let l = openTab(NO_TABS, 'a', false).list;
  assert.equal(keys(l), 'a*');
  const b = openTab(l, 'b', false);
  assert.equal(keys(b.list), 'b*');
  assert.deepEqual(b.closed.map((t) => t.key), ['a']);
  assert.equal(b.fresh, true);
  l = keepTab(b.list, 'b');
  assert.equal(keys(l), 'b');
  l = openTab(l, 'c', false).list;
  assert.equal(keys(l), 'b c*');
  l = openTab(l, 'd', true).list;
  assert.equal(keys(l), 'b c* d', 'a kept open goes after the shown tab and leaves the preview');
  assert.equal(l.active, 'd');
  const again = openTab(l, 'c', true);
  assert.equal(again.fresh, false);
  assert.equal(keys(again.list), 'b c d');
  assert.equal(again.list.active, 'c');
});

test('an open log is brought forward, not opened twice', () => {
  let l = openTab(NO_TABS, 'a', true).list;
  l = openTab(l, 'b', true).list;
  const o = openTab(l, 'a', false);
  assert.equal(o.fresh, false);
  assert.equal(keys(o.list), 'a b');
  assert.equal(o.list.active, 'a');
});

test('closing shows the next tab, else the one before', () => {
  let l = NO_TABS;
  for (const k of ['a', 'b', 'c']) l = openTab(l, k, true).list;
  l = showTab(l, 'b');
  l = closeTab(l, 'b');
  assert.equal(keys(l), 'a c');
  assert.equal(l.active, 'c');
  l = closeTab(l, 'c');
  assert.equal(l.active, 'a');
  l = closeTab(l, 'a');
  assert.equal(l.active, null);
  assert.equal(l.tabs.length, 0);
  assert.equal(closeTab(l, 'x'), l);
});

test('past MAX_TABS the tab shown longest ago closes, the preview first', () => {
  let l = NO_TABS;
  for (let i = 0; i < MAX_TABS; i++) l = openTab(l, `k${i}`, true).list;
  l = showTab(l, 'k0');
  const o = openTab(l, 'new', true);
  assert.equal(o.list.tabs.length, MAX_TABS);
  assert.deepEqual(o.closed.map((t) => t.key), ['k1'], 'k0 was shown again, so k1 is the oldest');
  let p = openTab(o.list, 'pv', false);
  assert.equal(p.list.tabs.length, MAX_TABS);
  p = openTab(keepTab(p.list, 'pv'), 'pv2', false);
  assert.ok(!p.list.tabs.some((t) => t.key === 'k2'), 'the oldest kept goes when no preview is there to go');
});

test('past MAX_BYTES the oldest tabs close, never the one just read', () => {
  let l = openTab(NO_TABS, 'a', true).list;
  l = sizeTab(l, 'a', MAX_BYTES * 0.6).list;
  l = openTab(l, 'b', true).list;
  const s = sizeTab(l, 'b', MAX_BYTES * 0.6);
  assert.deepEqual(s.closed.map((t) => t.key), ['a']);
  assert.equal(keys(s.list), 'b');
  assert.equal(s.list.active, 'b');
  const alone = sizeTab(s.list, 'b', MAX_BYTES * 2);
  assert.equal(alone.closed.length, 0, 'one tab stays whatever its size');
});

test('the tab keys move along the list and wrap', () => {
  let l = NO_TABS;
  for (const k of ['a', 'b', 'c']) l = openTab(l, k, true).list;
  assert.equal(tabMove(l, 'a', 'ArrowRight'), 'b');
  assert.equal(tabMove(l, 'c', 'ArrowRight'), 'a');
  assert.equal(tabMove(l, 'a', 'ArrowLeft'), 'c');
  assert.equal(tabMove(l, 'b', 'Home'), 'a');
  assert.equal(tabMove(l, 'b', 'End'), 'c');
  assert.equal(tabMove(l, 'b', 'Enter'), null);
  assert.equal(tabMove(NO_TABS, null, 'Home'), null);
});
