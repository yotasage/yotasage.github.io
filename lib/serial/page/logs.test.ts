import test from 'node:test';
import assert from 'node:assert/strict';

import type { JournalEntry } from '../../logging/journal';
import { liveStatus, logRows, rowActions, unsavedLines, type PastLog } from './logs';

const T = Date.UTC(2026, 11, 9, 13, 0, 0);
const entry = (id: string, o: Partial<JournalEntry> = {}): JournalEntry => ({
  id, name: `temp-2026-12-09-14000${id.slice(-1)}.csv`, logger: 'temp', loggerId: 1, format: 'csv', index: 0, pair: { stamp: 0, wall: T },
  stamp: 0, wall: T, state: 'closed', reason: 'stop', bytes: 100, records: 3, dest: 'browser', target: '', copied: 0, parts: 0,
  done: false, updated: T + 1000, ended: T + 1000, error: null, ...o,
});

test('logs: the status of each file and what can be done with it (S5e1)', () => {
  assert.equal(liveStatus(entry('j1', { state: 'open', ended: 0 })), 'writing');
  assert.equal(liveStatus(entry('j1')), 'browser');
  assert.equal(liveStatus(entry('j1', { dest: 'folder' })), 'waiting');
  assert.equal(liveStatus(entry('j1', { dest: 'folder', done: true, target: 'temp.csv' })), 'folder');
  assert.equal(liveStatus(entry('j1', { dest: 'download', done: true })), 'downloaded');
  assert.equal(liveStatus(entry('j1', { dest: 'browser', done: true, target: 'temp.csv' })), 'folder', 'saved from Logs');

  const live = [entry('j1', { wall: T + 5000 }), entry('j2', { state: 'open', ended: 0, wall: T + 9000 })];
  const past: PastLog[] = [
    { session: 's-old', entry: entry('j1', { wall: T - 9000 }), status: 'interrupted', keep: 90 },
    { session: 's-old', entry: entry('j2', { wall: T - 5000, dest: 'download', done: true }), status: 'saved', keep: 40 },
    { session: 's-now', entry: entry('j1'), status: 'browser', keep: 10 },
  ];
  const rows = logRows(live, 's-now', past);
  assert.deepEqual(rows.map((r) => r.key), ['s-now/j2', 's-now/j1', 's-old/j2', 's-old/j1'], 'newest first, a live file once');
  assert.deepEqual(rows.map((r) => r.status), ['writing', 'browser', 'downloaded', 'interrupted']);
  assert.equal(rows[0].end, 0);
  assert.equal(rows[1].end, T + 1000);
  assert.equal(rows[3].size, 90, 'a past file: what was kept');

  assert.deepEqual(rowActions(rows[0], true), { download: false, save: false, remove: false });
  assert.deepEqual(rowActions(rows[1], true), { download: true, save: true, remove: true });
  assert.deepEqual(rowActions(rows[1], false), { download: true, save: false, remove: true });
  const waiting = logRows([entry('j3', { dest: 'folder' })], 's-now', [])[0];
  assert.equal(rowActions(waiting, true).save, false, 'the copy joins it when the folder is back');
  assert.equal(rowActions({ ...waiting, live: false }, true).save, true, 'a past one is saved by hand');

  assert.equal(unsavedLines('browser', 1234), 1234);
  assert.equal(unsavedLines('browser', 0), 0);
  assert.equal(unsavedLines('folder', 1234), 0);
  assert.equal(unsavedLines('download', 1234), 0);
});
