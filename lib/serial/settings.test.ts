import test from 'node:test';
import assert from 'node:assert/strict';

import { DEFAULT_VIEW, FONT_SIZES, parseView, serializeView, SettingsHub, stepFont, VIEW_KEY, wrapsAt, type SettingsCommit } from './settings';

class MemoryStorage {
  readonly map = new Map<string, string>();
  getItem(k: string): string | null {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.map.set(k, v);
  }
}

test('settings: view settings round trip and each field checked on its own', () => {
  const v = { ...DEFAULT_VIEW, fontSize: 16, time: 'delta' as const, decimals: 6, clearSeparator: true, scrollback: 100_000, wrap: 'off' as const };
  assert.deepEqual(parseView(serializeView(v)), v);
  assert.deepEqual(parseView(null), DEFAULT_VIEW);
  assert.deepEqual(parseView('{'), DEFAULT_VIEW);
  assert.deepEqual(parseView('[1]'), DEFAULT_VIEW);
  const mixed = parseView(JSON.stringify({ fontSize: 99, time: 'device', decimals: 7, date: 'yes', scrollback: 5, clearSeparator: true, wrap: 'sometimes' }));
  assert.deepEqual(mixed, { ...DEFAULT_VIEW, time: 'device', clearSeparator: true });
});

test('settings: font steps stop at the ends and snap sizes between steps', () => {
  assert.equal(stepFont(13, 1), 14);
  assert.equal(stepFont(13, -1), 12);
  assert.equal(stepFont(FONT_SIZES[0], -1), FONT_SIZES[0]);
  const last = FONT_SIZES[FONT_SIZES.length - 1];
  assert.equal(stepFont(last, 1), last);
  assert.equal(stepFont(17, 1), 18);
  assert.equal(stepFont(17, -1), 16);
});

test('settings: the hub keeps, notifies and reports commits; restore does not commit', () => {
  const store = new MemoryStorage();
  const hub = new SettingsHub(store);
  const commits: SettingsCommit[] = [];
  let calls = 0;
  hub.onCommit = (c) => commits.push(c);
  const off = hub.subscribe(() => calls++);
  const first = hub.get();
  assert.equal(hub.set('view', { fontSize: 14 }, 'Font size 14 px'), true);
  assert.notEqual(hub.get(), first);
  assert.equal(hub.set('view', { fontSize: 14 }, 'again'), false);
  assert.equal(commits.length, 1);
  assert.equal(commits[0].label, 'Font size 14 px');
  assert.equal((commits[0].before as typeof DEFAULT_VIEW).fontSize, 13);
  assert.equal(parseView(store.getItem(VIEW_KEY)).fontSize, 14);
  hub.restore('view', commits[0].before as typeof DEFAULT_VIEW);
  assert.equal(hub.get().view.fontSize, 13);
  assert.equal(commits.length, 1);
  assert.equal(calls, 2);
  off();
  // a new hub reads what was kept
  hub.set('view', { time: 'relative' }, 'Time relative');
  assert.equal(new SettingsHub(store).get().view.time, 'relative');
  // no storage at all
  assert.deepEqual(new SettingsHub(null).get().view, DEFAULT_VIEW);
});

test('wrap: on by default in the phone layout only, and a choice holds at any width (D310)', () => {
  assert.equal(DEFAULT_VIEW.wrap, 'auto');
  assert.equal(wrapsAt('auto', true), true);
  assert.equal(wrapsAt('auto', false), false);
  assert.equal(wrapsAt('on', false), true);
  assert.equal(wrapsAt('off', true), false);
  assert.equal(parseView(JSON.stringify({ wrap: 'on' })).wrap, 'on');
});
