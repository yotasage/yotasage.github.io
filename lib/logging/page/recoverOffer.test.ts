import test from 'node:test';
import assert from 'node:assert/strict';

import type { JournalEntry } from '../journal';
import type { LoggerEntry } from './loggers';
import type { LogRow } from './logs';
import { lateRows, offerKind, offerRows, readSeen, writeSeen, MAX_SEEN } from './recoverOffer';

const entry = (id: string, dest: LoggerEntry['dest']): JournalEntry => ({ id, name: id, dest } as unknown as JournalEntry);
const row = (key: string, status: LogRow['status'], dest: LoggerEntry['dest'], live = false): LogRow =>
  ({ key, session: 's', live, entry: entry(key, dest), status, size: 1, start: 0, end: 0 });

test('recovery offers each earlier interrupted or unsaved log once, resumed into a ready folder', () => {
  const rows = [row('s/3', 'interrupted', 'folder'), row('s/2', 'unsaved', 'browser'), row('s/1', 'browser', 'browser'), row('n/1', 'writing', 'browser', true)];
  assert.deepEqual(offerRows(rows, new Set()).map((r) => r.key), ['s/2', 's/3']);
  assert.deepEqual(offerRows(rows, new Set(['s/3'])).map((r) => r.key), ['s/2']);
  assert.equal(offerKind(rows[0], 'ready', true), 'resume');
  assert.equal(offerKind(rows[0], 'ask', true), 'wait');
  assert.equal(offerKind(rows[0], 'none', true), 'kept');
  assert.equal(offerKind(rows[1], 'ready', true), 'kept');
  assert.equal(offerKind(rows[1], 'ready', false), 'download');
  assert.equal(offerKind(row('x', 'interrupted', 'download'), 'ready', true), 'download');
  const many = Array.from({ length: MAX_SEEN + 10 }, (_, i) => `k${i}`);
  assert.deepEqual(readSeen(writeSeen(many)), many.slice(-MAX_SEEN));
  assert.deepEqual(readSeen('{"x":1}'), []);
  assert.deepEqual(readSeen('not json'), []);
});

test('BL841: a further look offers the logs of sessions that were held at the look before and are free now, and no others', () => {
  const at = (session: string, id: string, status: Parameters<typeof row>[1]) => ({ ...row(`${session}/${id}`, status, 'browser'), session });
  const rows = [at('dead', '2', 'interrupted'), at('dead', '1', 'unsaved'), at('dead', '3', 'browser'), at('live', '1', 'interrupted'), at('old', '1', 'interrupted')];
  const keys = (was: string[], held: string[], seen: string[] = []) => lateRows(rows, was, held, new Set(seen)).map((r) => r.key);
  assert.deepEqual(keys(['dead', 'live'], ['live']), ['dead/1', 'dead/2'], 'not the live tab, and not a log the first look had');
  assert.deepEqual(keys(['dead', 'live'], ['dead', 'live']), []);
  assert.deepEqual(keys(['dead'], [], ['dead/1']), ['dead/2'], 'each once');
  assert.deepEqual(keys([], []), []);
});
