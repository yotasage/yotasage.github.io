import test from 'node:test';
import assert from 'node:assert/strict';

import type { JournalEntry } from '../../logging/journal';
import type { LoggerInfo } from '../worker/protocol';
import { afterRemove, dayOf, fileKey, logTree, openCounts, treeMove, visibleItems } from './logTree';
import { logRows } from './logs';

// local times, so the days are the same whatever the machine's time zone
const TODAY = new Date(2026, 11, 10, 14, 0, 0).getTime();
const YESTERDAY = new Date(2026, 11, 9, 9, 30, 0).getTime();
const H = 3_600_000;
const entry = (id: string, logger: string, wall: number, o: Partial<JournalEntry> = {}): JournalEntry => ({
  id, name: `${logger}-${id}.csv`, logger, loggerId: logger === 'temp' ? 1 : 2, format: 'csv', index: 0, pair: { stamp: 0, wall },
  stamp: 0, wall, state: 'closed', reason: 'stop', bytes: 100, records: 4, dest: 'browser', target: '', copied: 0, parts: 0,
  done: false, updated: wall + 1000, ended: wall + 1000, error: null, ...o,
});

const five = () => logRows([
  entry('j1', 'temp', YESTERDAY),
  entry('j2', 'volts', YESTERDAY + H),
  entry('j3', 'temp', TODAY),
  entry('j4', 'volts', TODAY + H),
  entry('j5', 'temp', TODAY + 2 * H, { bytes: 50 }),
], 's-now', []);

test('logTree: days newest first, loggers by their newest file, files newest first (U3a, D420)', () => {
  const days = logTree(five());
  assert.deepEqual(days.map((d) => d.day), [dayOf(TODAY), dayOf(YESTERDAY)]);
  assert.deepEqual(days[0].groups.map((g) => g.logger), ['temp', 'volts']);
  assert.deepEqual(days[0].groups[0].rows.map((r) => r.entry.id), ['j5', 'j3']);
  assert.deepEqual(days[1].groups.map((g) => g.logger), ['volts', 'temp']);
  assert.equal(days[0].files, 3);
  assert.equal(days[0].bytes, 250);
  assert.equal(days[1].key, `d:${dayOf(YESTERDAY)}`);
  assert.equal(days[1].groups[0].key, `g:${dayOf(YESTERDAY)}/volts`);
  assert.deepEqual(logTree([]), []);
});

test('visibleItems: folded groups hide what is under them, with levels and parents', () => {
  const days = logTree(five());
  const all = visibleItems(days, new Set());
  assert.equal(all.length, 2 + 4 + 5);
  assert.deepEqual(all.slice(0, 4).map((x) => `${x.kind}:${x.level}`), ['day:1', 'logger:2', 'file:3', 'file:3']);
  assert.equal(all[2].parent, all[1].key);
  assert.equal(all[1].parent, all[0].key);
  const folded = visibleItems(days, new Set([days[0].key, days[1].groups[1].key]));
  assert.deepEqual(folded.map((x) => x.kind), ['day', 'day', 'logger', 'file', 'logger']);
});

test('treeMove: the WAI-ARIA tree keys (D423)', () => {
  const days = logTree(five());
  const none = new Set<string>();
  const items = visibleItems(days, none);
  const [d0, g0, f0] = items;
  assert.deepEqual(treeMove(items, null, 'ArrowDown', none), { do: 'focus', key: d0.key }, 'no focus yet: the first item');
  assert.deepEqual(treeMove(items, d0.key, 'ArrowDown', none), { do: 'focus', key: g0.key });
  assert.equal(treeMove(items, d0.key, 'ArrowUp', none), null);
  assert.deepEqual(treeMove(items, f0.key, 'End', none), { do: 'focus', key: items[items.length - 1].key });
  assert.deepEqual(treeMove(items, f0.key, 'Home', none), { do: 'focus', key: d0.key });
  assert.deepEqual(treeMove(items, d0.key, 'ArrowRight', none), { do: 'focus', key: g0.key }, 'open: to the first child');
  assert.deepEqual(treeMove(items, d0.key, 'ArrowLeft', none), { do: 'fold', key: d0.key, fold: true });
  assert.deepEqual(treeMove(items, f0.key, 'ArrowLeft', none), { do: 'focus', key: g0.key }, 'a file: to its logger');
  assert.equal(treeMove(items, f0.key, 'ArrowRight', none), null);
  assert.deepEqual(treeMove(items, f0.key, 'Enter', none), { do: 'select', key: f0.key });
  assert.deepEqual(treeMove(items, g0.key, 'Enter', none), { do: 'toggle', key: g0.key });
  assert.deepEqual(treeMove(items, f0.key, 'Delete', none), { do: 'delete', key: f0.key });
  assert.equal(treeMove(items, g0.key, 'Delete', none), null);
  const folded = new Set([d0.key]);
  const fi = visibleItems(days, folded);
  assert.deepEqual(treeMove(fi, d0.key, 'ArrowRight', folded), { do: 'fold', key: d0.key, fold: false });
  assert.deepEqual(treeMove(fi, d0.key, 'ArrowLeft', folded), null, 'a folded day has no parent');
  assert.equal(treeMove([], null, 'ArrowDown', none), null);
});

test('afterRemove: the next file, else the one before (D424)', () => {
  const days = logTree(five());
  const keys = days.flatMap((d) => d.groups.flatMap((g) => g.rows.map((r) => r.key)));
  assert.equal(afterRemove(days, keys[0]), keys[1]);
  assert.equal(afterRemove(days, keys[keys.length - 1]), keys[keys.length - 2]);
  assert.equal(afterRemove(logTree(logRows([entry('j1', 'temp', TODAY)], 's-now', [])), 's-now/j1'), null);
  assert.equal(afterRemove(days, 'nope'), null);
  assert.equal(fileKey({ key: 's-now/j1' }), 'f:s-now/j1');
});

test('openCounts: a written file grows with its logger, less the files it closed before (D422)', () => {
  const open = entry('j9', 'temp', TODAY, { state: 'open', ended: 0, bytes: 0, records: 0 });
  const info = (o: Partial<LoggerInfo>): LoggerInfo => ({ key: 1, name: 'temp', state: 'running', pause: null, lines: 0, records: 30, unmatched: 0, bytes: 1500, files: 2, file: open.name, columns: [], ...o });
  const closed = [entry('j3', 'temp', TODAY - H, { bytes: 1000, records: 20 }), entry('j4', 'volts', TODAY, { bytes: 7 }), open];
  assert.deepEqual(openCounts(open, [info({})], closed), { bytes: 500, records: 10 });
  assert.deepEqual(openCounts(open, [info({ file: 'other.csv' })], closed), { bytes: 0, records: 0 }, 'not its logger\'s file: the entry');
  assert.deepEqual(openCounts({ ...open, bytes: 900 }, [info({})], closed), { bytes: 900, records: 10 }, 'never less than the entry');
  assert.deepEqual(openCounts(open, [info({ bytes: 200, records: 5 })], closed), { bytes: 0, records: 0 }, 'a logger made again: not below the entry');
});
