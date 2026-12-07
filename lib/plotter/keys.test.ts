// Step U3a of docs/plotter/milestones-2.md: the key table (lib/plotter/keys.ts) that the handlers, tooltips and the
// shortcut sheet read.
import assert from 'node:assert/strict';
import test from 'node:test';
import { en as toolbarEn } from '../ui/i18n/plotterToolbar';
import { nb as toolbarNb } from '../ui/i18n/plotterToolbarNb';
import * as fitWords from '../ui/i18n/plotterFit';
import * as sendWords from '../ui/i18n/plotterSend';
import { KEY_GROUPS, KEY_TABLE, TOOL_HINTS, keyAction, keyHint, keyName, toolHint, withKeys } from './keys';

const en: Record<string, string> = { ...toolbarEn, ...fitWords.en, ...sendWords.en };
const nb: Record<string, string> = { ...toolbarNb, ...fitWords.nb, ...sendWords.nb };

const ev = (key: string, mods: { ctrl?: boolean; shift?: boolean; alt?: boolean; meta?: boolean } = {}) => ({
  key,
  ctrlKey: Boolean(mods.ctrl),
  metaKey: Boolean(mods.meta),
  shiftKey: Boolean(mods.shift),
  altKey: Boolean(mods.alt),
});

test('no key is bound to two matched actions, and ids are unique', () => {
  const seen = new Map<string, string>();
  for (const e of KEY_TABLE) {
    if (e.match === false) continue;
    for (const k of e.keys) {
      assert.equal(seen.get(k), undefined, `${k} is bound to ${seen.get(k)} and ${e.id}`);
      seen.set(k, e.id);
    }
  }
  assert.equal(new Set(KEY_TABLE.map((e) => e.id)).size, KEY_TABLE.length);
});

test('every label and group title is translated in English and Norwegian, every group is listed', () => {
  const keys = [...KEY_TABLE.map((e) => e.label), ...KEY_GROUPS.map(([, t]) => t)];
  for (const k of keys) {
    assert.ok(k in en, `${k} missing in English`);
    assert.ok(k in nb, `${k} missing in Norwegian`);
  }
  const groups = new Set(KEY_GROUPS.map(([g]) => g));
  for (const e of KEY_TABLE) assert.ok(groups.has(e.group), `${e.id}: group ${e.group} not listed`);
});

test('key presses map to their actions', () => {
  assert.equal(keyAction(ev('z')), 'tool.zoom');
  assert.equal(keyAction(ev('2')), 'tool.zoom');
  assert.equal(keyAction(ev('x')), 'tool.span');
  assert.equal(keyAction(ev('q')), 'send.quick');
  assert.equal(keyAction(ev('Q', { shift: true })), 'send.advanced');
  assert.equal(keyAction(ev('z', { ctrl: true })), 'edit.undo');
  assert.equal(keyAction(ev('z', { meta: true })), 'edit.undo');
  assert.equal(keyAction(ev('Z', { ctrl: true, shift: true })), 'edit.redo');
  assert.equal(keyAction(ev('y', { ctrl: true })), 'edit.redo');
  assert.equal(keyAction(ev('C', { ctrl: true, shift: true })), 'file.copyPng');
  // ux.md §3's map (X3a): a key does the same wherever the pointer is.
  assert.equal(keyAction(ev('v')), 'tool.cursors');
  assert.equal(keyAction(ev('h')), 'tool.pan');
  assert.equal(keyAction(ev('m')), 'tool.marker');
  assert.equal(keyAction(ev('V', { shift: true })), 'cursor.vAtPointer');
  assert.equal(keyAction(ev('H', { shift: true })), 'cursor.hAtPointer');
  assert.equal(keyAction(ev('M', { shift: true })), 'marker.atPointer');
  assert.equal(keyAction(ev('b')), 'view.back');
  assert.equal(keyAction(ev('B', { shift: true })), 'view.forward');
  assert.equal(keyAction(ev('ArrowLeft', { alt: true })), null);
  assert.equal(keyAction(ev('+')), 'view.zoomIn');
  assert.equal(keyAction(ev('=')), 'view.zoomIn');
  assert.equal(keyAction(ev('-')), 'view.zoomOut');
  assert.equal(keyAction(ev('o', { ctrl: true })), 'file.open');
  assert.equal(keyAction(ev('s', { ctrl: true })), 'file.save');
  assert.equal(keyAction(ev('e', { ctrl: true })), 'file.export');
  assert.equal(keyAction({ ...ev('å'), code: 'BracketLeft' }), 'marker.peak');
  assert.equal(keyAction({ ...ev('{', { shift: true }), code: 'BracketLeft' }), 'marker.pit');
  assert.equal(keyAction(ev('?', { shift: true })), 'help.shortcuts');
  assert.equal(keyAction(ev('Escape')), 'edit.escape');
  assert.equal(keyAction(ev('Backspace')), 'edit.delete');
  assert.equal(keyAction(ev('r')), 'view.fit');
  assert.equal(keyAction(ev('r', { ctrl: true })), null);
  // O1a: Fit Y; Alt+letter is read by its place when Alt types another character (macOS: Option+Y is ¥).
  assert.equal(keyAction(ev('y')), 'view.fitYSel');
  assert.equal(keyAction(ev('Y', { shift: true })), 'view.fitYAll');
  assert.equal(keyAction(ev('y', { alt: true })), 'view.fitYSelFull');
  assert.equal(keyAction({ ...ev('¥', { alt: true }), code: 'KeyY' }), 'view.fitYSelFull');
  assert.equal(keyAction({ ...ev('Á', { alt: true, shift: true }), code: 'KeyY' }), 'view.fitYAllFull');
  assert.equal(keyAction(ev('y', { ctrl: true })), 'edit.redo');
  // Ctrl+K is the site palette's (D27, F21) and Space is held (usePlotKeys.ts): listed, not matched.
  assert.equal(keyAction(ev('k', { ctrl: true })), null);
  assert.equal(keyAction(ev(' ')), null);
  assert.equal(keyName(ev('ArrowLeft', { shift: true })), 'Shift+Left');
});

test('tooltips show every key of an action', () => {
  assert.equal(keyHint('tool.zoom'), 'Z / 2');
  assert.equal(withKeys('Box zoom', 'tool.zoom'), 'Box zoom (Z / 2)');
  assert.equal(withKeys('Fit view', 'view.fit'), 'Fit view (R)');
});

test('the status line names every tool with its keys and the gestures from the table, in English and Norwegian (U3b)', () => {
  const ids = new Set(KEY_TABLE.map((e) => e.id));
  for (const [tool, h] of Object.entries(TOOL_HINTS)) {
    assert.ok(ids.has(h.tool), `${tool}: ${h.tool} not in the table`);
    for (const id of h.also) assert.ok(ids.has(id), `${tool}: ${id} not in the table`);
    for (const dict of [en, nb] as Record<string, string>[]) {
      assert.ok(h.does in dict, `${h.does} missing`);
      const text = toolHint(tool as keyof typeof TOOL_HINTS, (k) => dict[k] ?? `!${k}`);
      assert.ok(!text.includes('!'), `${tool}: an untranslated part in "${text}"`);
      assert.ok(text.startsWith(withKeys(dict[KEY_TABLE.find((e) => e.id === h.tool)!.label], h.tool)), `${tool}: "${text}"`);
      for (const id of h.also) assert.ok(text.includes(`${keyHint(id)}: `), `${tool}: ${id}'s keys missing in "${text}"`);
    }
  }
  assert.deepEqual(Object.keys(TOOL_HINTS).sort(), ['arrow', 'cursors', 'marker', 'pan', 'span', 'textbox', 'zoom']);
});
