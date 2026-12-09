import test from 'node:test';
import assert from 'node:assert/strict';

import { en } from '../../ui/i18n/serialKeys';
import { nb } from '../../ui/i18n/serialKeysNb';
import { KEY_GROUPS, KEY_TABLE, keyName, opensKeyMap } from './keyMap';

test('key map: every entry has words in English and Norwegian, a known group and unique id', () => {
  const groups = new Set(KEY_GROUPS.map(([g]) => g));
  const ids = new Set<string>();
  for (const e of KEY_TABLE) {
    assert.ok(groups.has(e.group), `${e.id}: group ${e.group}`);
    assert.ok(!ids.has(e.id), `${e.id} twice`);
    ids.add(e.id);
    assert.ok(e.label in en && e.label in nb, `${e.id}: words ${e.label}`);
    assert.ok(e.keys.length > 0, `${e.id}: keys`);
    for (const k of e.keys) if (k.startsWith('serialKeys.')) assert.ok(k in en && k in nb, `${e.id}: key name ${k}`);
  }
  for (const [g, title] of KEY_GROUPS) {
    assert.ok(title in en && title in nb, `group ${g}: title`);
    assert.ok(KEY_TABLE.some((e) => e.group === g), `group ${g}: empty`);
  }
});

test('key map: lists the keys the handlers have', () => {
  const all = KEY_TABLE.flatMap((e) => e.keys);
  // useReading.ts, SerialTool.tsx, terminalView.ts, Terminal.tsx, SendBar.tsx, MacroRow.tsx (the S6r review's list)
  for (const k of ['?', 'Ctrl+F', 'Ctrl+Shift+F', 'Ctrl+B', 'Alt+↓', 'Alt+↑', 'F1–F12', 'Ctrl+Z', 'Ctrl+Y', 'Ctrl+=', 'Ctrl+−', 'Ctrl+0',
    'End', 'Home', 'PgUp', 'PgDn', 'serialKeys.space', 'Shift+F10', 'Ctrl+A', 'Ctrl+C', 'Ctrl+Enter', 'Ctrl+R', 'Ctrl+]', 'Shift+Enter', 'serialKeys.rightClick']) {
    assert.ok(all.includes(k), `missing ${k}`);
  }
});

test('key names: the few written as words follow the language', () => {
  assert.equal(keyName('Ctrl+F', (k) => en[k as keyof typeof en]), 'Ctrl+F');
  assert.equal(keyName('serialKeys.space', (k) => en[k as keyof typeof en]), 'Space');
  assert.equal(keyName('serialKeys.space', (k) => nb[k as keyof typeof nb]), 'Mellomrom');
});

test('? opens the key map only outside text fields and Type in terminal', () => {
  const q = { key: '?', ctrlKey: false, metaKey: false, altKey: false };
  const free = { field: false, typingTerminal: false };
  assert.equal(opensKeyMap(q, free), true);
  assert.equal(opensKeyMap(q, { field: true, typingTerminal: false }), false);
  assert.equal(opensKeyMap(q, { field: false, typingTerminal: true }), false);
  assert.equal(opensKeyMap({ ...q, ctrlKey: true }, free), false);
  assert.equal(opensKeyMap({ ...q, altKey: true }, free), false);
  assert.equal(opensKeyMap({ ...q, isComposing: true }, free), false);
  assert.equal(opensKeyMap({ ...q, key: '/' }, free), false);
});
