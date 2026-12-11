// X2a: the FFT tool's key table (./keys.ts): no key bound twice, every key the plotter binds means the same here where
// the FFT has that action (checked against lib/plotter/keys.ts, with the exceptions named), the guard's cases, Mod on
// a Mac and on Windows, and every row's words in English and Norwegian.

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { OWN_KEYS, isMacPlatform, keyHint, keyMay, keyName, keyRows, keyText, matchKey, routeKey, typesInto, type KeyId, type KeyLike, type KeyRow } from './keys';
import { KEY_GROUPS, LISTED, NOT_LISTED, allRows, keyGroup, keyLabel, paletteRows } from './keySheet';

const KEYS = allRows();
import { KEY_TABLE, keyName as plotterKeyName, type KeyActionId } from '../plotter/keys';
import { en } from '../ui/i18n/fftKeys';
import { nb } from '../ui/i18n/fftKeysNb';

/** The FFT's rows that do what a plotter row does (the same action, maybe under another id). */
const SAME: Partial<Record<KeyId, KeyActionId>> = {
  'file.open': 'file.open',
  'file.paste': 'file.paste',
  'file.export': 'file.export',
  'edit.undo': 'edit.undo',
  'edit.redo': 'edit.redo',
  'edit.delete': 'edit.delete',
  'edit.escape': 'edit.escape',
  'tool.pointer': 'tool.cursors',
  'tool.pan': 'tool.pan',
  'tool.zoom': 'tool.zoom',
  'tool.arrow': 'tool.arrow',
  'tool.spacePan': 'tool.spacePan',
  'view.fit': 'view.fit',
  'view.back': 'view.back',
  'view.forward': 'view.forward',
  'view.fitY': 'view.fitYSel',
  'view.zoomIn': 'view.zoomIn',
  'view.zoomOut': 'view.zoomOut',
  // Shift+M: the plotter's "marker at the pointer"; the FFT pins at the active cursor or the hovered peak (owner, 2026-12-10).
  'marker.pin': 'marker.atPointer',
  'note.edit': 'canvas.inspect',
  'help.shortcuts': 'help.shortcuts',
  'help.palette': 'help.palette',
  'mouse.pan': 'mouse.pan',
  'mouse.boxZoom': 'mouse.boxZoom',
  'mouse.zoomX': 'mouse.zoomX',
  'mouse.zoomY': 'mouse.zoomY',
  'mouse.panX': 'mouse.panX',
  'mouse.panY': 'mouse.panY',
  'mouse.fit': 'mouse.fit',
};

/**
 * Keys the plotter binds that mean something else here, each with its reason (docs/fft/notes-X2a.md). The FFT has no
 * Marker, Text-by-key, Span tool, cursors toggle, grid, snap, fullscreen, save, PNG copy or send, so those keys are free.
 */
const EXCEPTIONS: Readonly<Record<string, string>> = {
  '1': 'the plotter: Pointer (an alternate of V); the FFT: the Spectrum view (ux.md §8)',
  '2': 'the plotter: Zoom tool (alternate of Z); the FFT: the Time view',
  '3': 'the plotter: Pan tool (alternate of H); the FFT: the Harmonics view',
  '4': 'the plotter: Marker tool (alternate of M); the FFT: the Window view',
  '5': 'the plotter: Text tool (alternate of T); the FFT: the Integrated noise view',
  '6': 'the plotter: Arrow tool (alternate of A); the FFT: the meter view',
  T: 'the plotter: Text tool; the FFT: Zoom to tone (its Text tool has no key, U8d-2a)',
  C: 'the plotter: cursors on or off; the FFT: cursor A (its two cursors are always there)',
  M: 'the plotter: Marker tool; the FFT: pin a marker (Shift+M does it in both)',
  Left: 'on the focused plot, the plotter: pan; the FFT: the active cursor one bin left (U3, usePlotCursors.ts)',
  Right: 'on the focused plot, the plotter: pan; the FFT: the active cursor one bin right',
};

const toCtrl = (k: string) => k.replace('Mod+', 'Ctrl+');
const ev = (key: string, mods: Partial<KeyLike> = {}): KeyLike => ({ key, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...mods });

describe('FFT key table (X2a)', () => {
  it('binds no key twice in one scope', () => {
    const scopes = new Map<string, Map<string, KeyId>>();
    for (const r of KEYS) {
      // Matched rows share the window's one listener; listed rows are each their own place (the plot, the mouse, a list).
      const scope = r.match === false ? keyGroup(r.id) + ':' + r.id.split('.')[0] : 'window';
      const keys = scopes.get(scope) ?? new Map<string, KeyId>();
      scopes.set(scope, keys);
      for (const k of r.keys) {
        assert.equal(keys.get(k), undefined, `${k} is bound to ${keys.get(k)} and ${r.id}`);
        keys.set(k, r.id);
      }
    }
    assert.equal(new Set(KEYS.map((r) => r.id)).size, KEYS.length, 'ids are unique');
    assert.ok(keyRows().every((r) => r.match === undefined && r.keys.length > 0) && LISTED.every((r) => r.match === false));
  });

  it('gives every key the plotter binds the plotter\'s meaning where the FFT has that action', () => {
    const plotterByKey = new Map<string, KeyActionId[]>();
    for (const p of KEY_TABLE) for (const k of p.keys) plotterByKey.set(k, [...(plotterByKey.get(k) ?? []), p.id]);
    const used = new Set<string>();
    for (const r of KEYS)
      for (const k of r.keys) {
        const theirs = plotterByKey.get(toCtrl(k));
        if (!theirs) continue;
        if (SAME[r.id] && theirs.includes(SAME[r.id]!)) continue;
        assert.ok(EXCEPTIONS[k], `${k}: the plotter's ${theirs.join(', ')}, the FFT's ${r.id}, and no exception says why`);
        used.add(k);
      }
    // And an action both have keeps every key the plotter gives it, unless that key is an exception here.
    const byId = new Map(KEY_TABLE.map((p) => [p.id, p]));
    for (const [id, pid] of Object.entries(SAME) as [KeyId, KeyActionId][]) {
      const mine = KEYS.find((r) => r.id === id);
      assert.ok(mine, id);
      assert.ok(byId.get(pid), pid);
      for (const k of byId.get(pid)!.keys) assert.ok(mine.keys.map(toCtrl).includes(k) || EXCEPTIONS[k], `${id} lacks the plotter's ${k} (${pid})`);
    }
    for (const k of Object.keys(EXCEPTIONS)) assert.ok(used.has(k), `the exception ${k} is not needed: remove it`);
  });

  it('names a key as the plotter does, with Mod for its Ctrl', () => {
    const cases: KeyLike[] = [
      ev('z'), ev('Z', { shiftKey: true }), ev('z', { ctrlKey: true }), ev('Z', { ctrlKey: true, shiftKey: true }), ev('y', { metaKey: true }),
      ev('?', { shiftKey: true }), ev('+', { shiftKey: true }), ev('='), ev('−'), ev('-'), ev('1'), ev('6'), ev('Delete'), ev('Backspace'),
      ev('Escape'), ev(' '), ev('ArrowLeft', { shiftKey: true }), ev('¥', { altKey: true, code: 'KeyY' }), ev('m', { shiftKey: true }), ev('F2'),
      ev('Enter', { shiftKey: true }), ev('o', { ctrlKey: true, altKey: true }), ev('e', { metaKey: true }),
    ];
    for (const e of cases) assert.equal(toCtrl(keyName(e)), plotterKeyName(e), JSON.stringify(e));
  });

  it('matches Mod on a Mac (Cmd) and on Windows (Ctrl), and writes it for each', () => {
    assert.equal(matchKey(ev('z', { metaKey: true }))?.id, 'edit.undo');
    assert.equal(matchKey(ev('z', { ctrlKey: true }))?.id, 'edit.undo');
    assert.equal(matchKey(ev('Z', { metaKey: true, shiftKey: true }))?.id, 'edit.redo');
    assert.equal(matchKey(ev('y', { ctrlKey: true }))?.id, 'edit.redo');
    assert.equal(matchKey(ev('e', { metaKey: true }))?.id, 'file.export');
    assert.equal(matchKey(ev('o', { ctrlKey: true }))?.id, 'file.open');
    assert.equal(matchKey(ev('v', { ctrlKey: true })), null, 'the paste event, not the key');
    assert.equal(matchKey(ev('k', { metaKey: true })), null, 'the site palette');
    assert.equal(keyText('Mod+Shift+Z', false), 'Ctrl+Shift+Z');
    assert.equal(keyText('Mod+Shift+Z', true), '⇧⌘Z');
    assert.equal(keyText('Mod+E', true), '⌘E');
    assert.equal(keyText('Shift+B', true), '⇧B');
    assert.equal(keyText('?', true), '?');
    assert.equal(keyHint('edit.redo'), 'Ctrl+Shift+Z / Ctrl+Y');
    assert.equal(keyHint('edit.redo', true), '⇧⌘Z / ⌘Y');
    assert.equal(keyHint('marker.pin'), 'M / Shift+M / Alt+M');
    assert.ok(isMacPlatform('MacIntel') && isMacPlatform('iPhone') && !isMacPlatform('Win32') && !isMacPlatform(undefined));
  });

  it('matches the owner\'s defaults: digits for the views, 6 the meter, V H Z A, T, C, M and Shift+M', () => {
    const id = (e: KeyLike) => matchKey(e)?.id;
    assert.deepEqual(['1', '2', '3', '4', '5', '6'].map((k) => id(ev(k))), ['tab.spectrum', 'tab.time', 'tab.harmonics', 'tab.window', 'tab.intnoise', 'strip.meter']);
    assert.deepEqual(['v', 'h', 'z', 'a'].map((k) => id(ev(k))), ['tool.pointer', 'tool.pan', 'tool.zoom', 'tool.arrow']);
    assert.equal(id(ev('t')), 'view.tone');
    assert.equal(id(ev('T', { shiftKey: true })), 'view.band');
    assert.equal(id(ev('c')), 'cursor.a');
    assert.equal(id(ev('C', { shiftKey: true })), 'cursor.b');
    assert.equal(id(ev('m')), 'marker.pin');
    assert.equal(id(ev('M', { shiftKey: true })), 'marker.pin');
    // X2b-1a: Alt held places and pins at the exact bin under the pointer (U3b, U3c), also on a Mac (by the key's place).
    assert.equal(id(ev('c', { altKey: true, code: 'KeyC' })), 'cursor.a');
    assert.equal(id(ev('ç', { altKey: true, code: 'KeyC' })), 'cursor.a');
    assert.equal(id(ev('C', { altKey: true, shiftKey: true, code: 'KeyC' })), 'cursor.b');
    assert.equal(id(ev('µ', { altKey: true, code: 'KeyM' })), 'marker.pin');
    assert.equal(id(ev('?', { shiftKey: true })), 'help.shortcuts');
    assert.equal(id(ev('=')), 'view.zoomIn');
    assert.equal(id(ev('Backspace')), 'edit.delete');
    assert.equal(id(ev('f')), undefined, 'F stays free (no fullscreen)');
    assert.equal(id(ev(' ')), undefined, 'Space is held, not matched');
  });

  it('guards: fields, editable content, menus, dialogs and sheets, the Theory tab, the meter view, repeats', () => {
    const page = { away: false, meter: false };
    const el = (tagName: string, extra: Partial<{ type: string; isContentEditable: boolean; inside: string }> = {}) => ({
      tagName,
      type: extra.type,
      isContentEditable: extra.isContentEditable ?? false,
      closest: (sel: string) => (extra.inside && sel === OWN_KEYS ? {} : null),
    });
    const row = (id: KeyId): KeyRow => keyRows().find((r) => r.id === id)!;
    const fit = row('view.fit');
    // Fields and editable content take every key, Mod keys too (a field keeps its own undo).
    for (const t of [el('INPUT', { type: 'text' }), el('INPUT', { type: 'number' }), el('INPUT', {}), el('TEXTAREA'), el('SELECT'), el('DIV', { isContentEditable: true })]) {
      assert.equal(keyMay({ ...ev('r'), target: t }, fit, page), false, `${t.tagName} ${t.type ?? ''}`);
      assert.equal(keyMay({ ...ev('z', { ctrlKey: true }), target: t }, row('edit.undo'), page), false);
      assert.ok(typesInto(t));
    }
    // A checkbox, a range or a button leaves keys to the page.
    for (const t of [el('INPUT', { type: 'checkbox' }), el('INPUT', { type: 'range' }), el('BUTTON'), el('CANVAS')]) assert.equal(keyMay({ ...ev('r'), target: t }, fit, page), true, `${t.tagName} ${t.type ?? ''}`);
    // A menu, list, dialog or sheet keeps its plain keys; Mod keys still act.
    const menu = el('BUTTON', { inside: 'menu' });
    assert.equal(keyMay({ ...ev('r'), target: menu }, fit, page), false);
    assert.equal(keyMay({ ...ev('1'), target: menu }, row('tab.spectrum'), page), false);
    assert.equal(keyMay({ ...ev('z', { ctrlKey: true }), target: menu }, row('edit.undo'), page), true);
    // The Theory tab: nothing; the meter view: no plot keys, the rest (6 to leave it, the views, undo) still act.
    assert.equal(keyMay(ev('z', { ctrlKey: true }), row('edit.undo'), { away: true, meter: false }), false);
    assert.equal(keyMay(ev('6'), row('strip.meter'), { away: true, meter: false }), false);
    const meter = { away: false, meter: true };
    assert.equal(keyMay(ev('r'), fit, meter), false);
    assert.equal(keyMay(ev('c'), row('cursor.a'), meter), false);
    assert.equal(keyMay(ev('6'), row('strip.meter'), meter), true);
    assert.equal(keyMay(ev('2'), row('tab.time'), meter), true);
    assert.equal(keyMay(ev('z', { ctrlKey: true }), row('edit.undo'), meter), true);
    // A handled key and held keys.
    assert.equal(keyMay({ ...ev('r'), defaultPrevented: true }, fit, page), false);
    assert.equal(keyMay({ ...ev('r'), repeat: true }, fit, page), false);
    assert.equal(keyMay({ ...ev('+'), repeat: true }, row('view.zoomIn'), page), true);
    assert.equal(keyMay({ ...ev('n'), repeat: true }, row('peak.lower'), page), true);
    assert.equal(keyMay({ ...ev('z', { ctrlKey: true }), repeat: true }, row('edit.undo'), page), true);
    // The router: match, then guard.
    assert.equal(routeKey(ev('r'), page)?.id, 'view.fit');
    assert.equal(routeKey({ ...ev('r'), target: el('INPUT', { type: 'search' }) }, page), null);
    assert.equal(routeKey(ev('q'), page), null);
    assert.equal(routeKey({ ...ev('r'), target: null }, page)?.id, 'view.fit');
  });

  it('gives every row and group its words in English and Norwegian, and the sheet and palette every row', () => {
    const enW = en as Record<string, string>;
    const nbW = nb as Record<string, string>;
    for (const r of KEYS) {
      assert.ok(enW[keyLabel(r.id)], `en ${r.id}`);
      assert.ok(nbW[keyLabel(r.id)], `nb ${r.id}`);
      assert.ok(KEY_GROUPS.some(([g]) => g === keyGroup(r.id)), `group of ${r.id}`);
    }
    for (const [, title] of KEY_GROUPS) assert.ok(enW[title] && nbW[title], title);
    assert.deepEqual(Object.keys(en).sort(), Object.keys(nb).sort());
    const listed = paletteRows().map((r) => r.id);
    assert.ok(listed.includes('view.fit') && listed.includes('tab.harmonics') && listed.includes('edit.undo'));
    for (const id of NOT_LISTED) assert.ok(!listed.includes(id), id);
    assert.ok(!listed.some((id) => id.startsWith('mouse.') || id.startsWith('canvas.')));
  });
});
