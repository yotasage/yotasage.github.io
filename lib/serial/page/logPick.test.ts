import test from 'node:test';
import assert from 'node:assert/strict';

import type { JournalEntry } from '../../logging/journal';
import { afterRemoveAll, groupFiles, groupState, pickGroup, pickKeep, pickPlan, pickRange, pickToggle, shownFiles } from './logPick';
import { dayOf, logTree, visibleItems } from '../../logging/page/logTree';
import { logRows } from '../../logging/page/logs';

// local times, so the days are the same whatever the machine's time zone
const TODAY = new Date(2026, 11, 10, 14, 0, 0).getTime();
const YESTERDAY = new Date(2026, 11, 9, 9, 30, 0).getTime();
const H = 3_600_000;
const entry = (id: string, logger: string, wall: number, o: Partial<JournalEntry> = {}): JournalEntry => ({
  id, name: `${logger}-${id}.csv`, logger, loggerId: logger === 'temp' ? 1 : 2, format: 'csv', index: 0, pair: { stamp: 0, wall },
  stamp: 0, wall, state: 'closed', reason: 'stop', bytes: 100, records: 4, dest: 'browser', target: '', copied: 0, parts: 0,
  done: false, updated: wall + 1000, ended: wall + 1000, error: null, ...o,
});

// tree order: today temp j5 j3, today volts j4, yesterday volts j2, yesterday temp j1
const five = () => logRows([
  entry('j1', 'temp', YESTERDAY),
  entry('j2', 'volts', YESTERDAY + H, { done: true, target: 'volts.csv', dest: 'folder' }),
  entry('j3', 'temp', TODAY),
  entry('j4', 'volts', TODAY + H, { state: 'open', bytes: 70 }),
  entry('j5', 'temp', TODAY + 2 * H, { bytes: 50 }),
], 's', []);
const k = (id: string) => `s/${id}`;
const ids = (keys: Iterable<string>) => [...keys].map((x) => x.slice(2));

test('pickRange: Shift selects the shown files between the anchor and the key, either way (W3, R43)', () => {
  const items = visibleItems(logTree(five()), new Set());
  assert.deepEqual(ids(shownFiles(items)), ['j5', 'j3', 'j4', 'j2', 'j1']);
  assert.deepEqual(ids(pickRange(items, k('j3'), k('j2'))), ['j3', 'j4', 'j2']);
  assert.deepEqual(ids(pickRange(items, k('j2'), k('j3'))), ['j3', 'j4', 'j2']);
  assert.deepEqual(ids(pickRange(items, k('j4'), k('j4'))), ['j4']);
  assert.deepEqual(ids(pickRange(items, null, k('j1'))), ['j1']);
  assert.deepEqual(ids(pickRange(items, k('gone'), k('j1'))), ['j1']);
  // a folded group's files are not shown, so a range passes over them
  const days = logTree(five());
  const folded = visibleItems(days, new Set([`g:${dayOf(TODAY)}/volts`]));
  assert.deepEqual(ids(pickRange(folded, k('j5'), k('j2'))), ['j5', 'j3', 'j2']);
  assert.deepEqual(pickRange(folded, k('j5'), k('j4')), []);
});

test('pickToggle: Ctrl-click or a checkbox adds one or takes it away', () => {
  const a = pickToggle(new Set([k('j1')]), k('j3'));
  assert.deepEqual(ids(a).sort(), ['j1', 'j3']);
  assert.deepEqual(ids(pickToggle(a, k('j1'))), ['j3']);
  assert.equal(pickToggle(new Set([k('j1')]), k('j1')).size, 0);
});

test('Ctrl+A selects every shown file; a group checkbox its files, folded or not, and takes them away when all were in', () => {
  const days = logTree(five());
  const today = `d:${dayOf(TODAY)}`;
  const folded = visibleItems(days, new Set([today]));
  assert.deepEqual(ids(shownFiles(folded)), ['j2', 'j1']);
  assert.deepEqual(ids(groupFiles(days, today)), ['j5', 'j3', 'j4']);
  assert.deepEqual(ids(groupFiles(days, `g:${dayOf(YESTERDAY)}/temp`)), ['j1']);
  assert.deepEqual(groupFiles(days, 'd:1999-01-01'), []);
  const files = groupFiles(days, today);
  assert.equal(groupState(new Set(), files), 'none');
  assert.equal(groupState(new Set([k('j3')]), files), 'some');
  const all = pickGroup(new Set([k('j3'), k('j1')]), files);
  assert.deepEqual(ids(all).sort(), ['j1', 'j3', 'j4', 'j5']);
  assert.equal(groupState(all, files), 'all');
  assert.deepEqual(ids(pickGroup(all, files)), ['j1']);
});

test('pickPlan: a log being written is left out of Delete; bytes and the logs kept only in this browser are counted', () => {
  const rows = five();
  const p = pickPlan(rows, new Set([k('j1'), k('j2'), k('j4'), k('j5'), k('gone')]));
  assert.deepEqual(p.rows.map((r) => r.entry.id).sort(), ['j1', 'j2', 'j4', 'j5']);
  assert.deepEqual(p.writing.map((r) => r.entry.id), ['j4']);
  assert.deepEqual(p.go.map((r) => r.entry.id).sort(), ['j1', 'j2', 'j5']);
  assert.equal(p.bytes, 100 + 100 + 70 + 50);
  assert.equal(p.goBytes, 250);
  assert.equal(p.only, 2); // j2 is saved to the folder
  const w = pickPlan(rows, new Set([k('j4')]));
  assert.equal(w.go.length, 0);
  assert.equal(w.writing.length, 1);
  assert.equal(pickPlan(rows, new Set()).rows.length, 0);
});

test('pickKeep: keys no longer listed go; the same set when none did', () => {
  const rows = five();
  const sel = new Set([k('j1'), k('j3')]);
  assert.equal(pickKeep(sel, rows), sel);
  assert.deepEqual(ids(pickKeep(new Set([k('j1'), k('x')]), rows)), ['j1']);
});

test('afterRemoveAll: the first file left after the first deleted, else the last before it, else none (D424)', () => {
  const days = logTree(five());
  assert.equal(afterRemoveAll(days, new Set([k('j3'), k('j2')])), k('j4'));
  assert.equal(afterRemoveAll(days, new Set([k('j5'), k('j3'), k('j4')])), k('j2'));
  assert.equal(afterRemoveAll(days, new Set([k('j2'), k('j1')])), k('j4'));
  assert.equal(afterRemoveAll(days, new Set([k('j1')])), k('j2'));
  assert.equal(afterRemoveAll(days, new Set(['s/j5', 's/j3', 's/j4', 's/j2', 's/j1'])), null);
  assert.equal(afterRemoveAll(days, new Set(['x'])), null);
});
