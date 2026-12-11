import test from 'node:test';
import assert from 'node:assert/strict';

import { LineList } from '../find';
import { DEFAULT_SETTINGS, SettingsHub, VIEW_KEY } from '../settings';
import { COLOURS_KEY, SUGGESTIONS } from './colorRules';
import { blankMacro, MACROS_KEY } from './macros';
import { DEFAULT_SEND, parseSend, portKey, SEND_KEY } from './readingSettings';
import { RULES_CODEC } from './rulesCodec';
import { attachHub, UndoHistory } from './undo';

class MemStore {
  readonly m = new Map<string, string>();
  getItem(k: string): string | null {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.m.set(k, v);
  }
}

test('readingSettings: the send part reads each field on its own', () => {
  assert.deepEqual(parseSend(null), DEFAULT_SEND);
  assert.deepEqual(parseSend('{bad'), DEFAULT_SEND);
  assert.deepEqual(parseSend(JSON.stringify({ lineEnd: 'crlf', escapes: 'yes', echo: false, backspace: 'bs' })), { lineEnd: 'crlf', escapes: true, echo: false, backspace: 'bs' });
  assert.equal(parseSend(JSON.stringify({ lineEnd: 'CRLF' })).lineEnd, 'auto');
});

test('readingSettings: the hub keeps send, rules and macros, never filters, and a fresh hub reads them back', () => {
  const store = new MemStore();
  const hub = new SettingsHub(store, { rules: RULES_CODEC });
  assert.deepEqual(hub.get(), { ...DEFAULT_SETTINGS, view: hub.get().view });
  hub.set('send', { lineEnd: 'cr', echo: false }, 'send');
  const rule = { ...SUGGESTIONS[0], id: 'r1', on: true };
  hub.set('rules', { list: [rule] }, 'rule');
  const m = { ...blankMacro([]), name: 'ping', text: 'ping', key: 2 };
  hub.set('macros', { sets: { 'device:command-console': [m] } }, 'macro');
  hub.set('filters', { by: { 'dev-x': [{ id: 'f1', text: 'GSV', regex: false, caseSensitive: true, mode: 'hide', on: true }] } }, 'filter');
  assert.ok(store.m.has(SEND_KEY) && store.m.has(COLOURS_KEY) && store.m.has(MACROS_KEY));
  assert.equal(store.m.has(VIEW_KEY), false);
  assert.equal([...store.m.values()].some((v) => v.includes('GSV')), false);
  const again = new SettingsHub(store, { rules: RULES_CODEC }).get();
  assert.equal(again.send.lineEnd, 'cr');
  assert.equal(again.send.echo, false);
  assert.deepEqual(again.rules.list, [rule]);
  assert.deepEqual(again.macros.sets['device:command-console'], [m]);
  assert.deepEqual(again.filters, { by: {} });
});

test('readingSettings: undo through attachHub gives back each part as it was', () => {
  const hub = new SettingsHub(new MemStore());
  const h = new UndoHistory();
  attachHub(h, hub);
  hub.set('rules', { list: [{ ...SUGGESTIONS[1], id: 'r1', on: true }] }, 'add');
  h.seal();
  hub.set('send', { escapes: false }, 'escapes');
  assert.equal(h.undo(), 'escapes');
  assert.equal(hub.get().send.escapes, true);
  assert.equal(h.undo(), 'add');
  assert.deepEqual(hub.get().rules.list, []);
  assert.equal(h.redo(), 'add');
  assert.equal(hub.get().rules.list.length, 1);
});

test('readingSettings: a port key per example or USB ids', () => {
  assert.equal(portKey({ kind: 'device', device: 'command-console' }), 'device:command-console');
  assert.equal(portKey({ kind: 'port', usb: { vendorId: 0x2e8a, productId: 0x000a } }), 'usb:2e8a-000a');
  assert.equal(portKey({ kind: 'port' }), 'usb:x-x');
});

test('find: LineList.dropped is a running index that stays put as the front goes', () => {
  const l = new LineList();
  for (let i = 0; i < 5000; i += 3) l.push(i);
  const rowOf = (line: number) => l.dropped + l.lowerBound(line);
  const before = rowOf(3000);
  l.dropBefore(1500);
  assert.equal(l.dropped, 500);
  assert.equal(rowOf(3000), before);
  assert.equal(l.at(rowOf(3000) - l.dropped), 3000);
  const n = l.length;
  l.clear();
  assert.equal(l.dropped, 500 + n);
});
