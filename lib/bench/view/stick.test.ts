// Step M6b: the page's words and memory for the files on a meter (view/stick.ts).

import test from 'node:test';
import assert from 'node:assert/strict';

import type { BusyView } from '../worker/protocol';
import { fileWords, MeterFilesMemory, NO_FILES, stickWait, timeWords, waitRate } from './stick';

test('M6b a listed file says only what the meter said: rows, then the estimates from them', () => {
  const b = (n: number): string => `${n} B`;
  const c = (n: number): string => String(n);
  assert.deepEqual(fileWords({ name: 'A.CSV', rows: null, bytes: null, seconds: null }, b, c), [{ key: 'bench.stick.noRows' }]);
  assert.deepEqual(fileWords({ name: 'A.CSV', rows: 4200, bytes: 101_220, seconds: 6.4 }, b, c), [
    { key: 'bench.stick.rows', vars: { n: '4200' } },
    { key: 'bench.stick.size', vars: { size: '101220 B' } },
    { key: 'bench.stick.secs', vars: { n: 6 } },
  ]);
  assert.deepEqual(timeWords(0.2), { key: 'bench.stick.secs', vars: { n: 1 } });
  assert.deepEqual(timeWords(103), { key: 'bench.stick.mins', vars: { n: 2 } });
  assert.deepEqual(timeWords(7200), { key: 'bench.stick.hours', vars: { n: '2.0' } });
});

test('M6b the memory keeps each meter apart and tells its listeners; waits and their rate', () => {
  const m = new MeterFilesMemory();
  let n = 0;
  const off = m.subscribe(() => n++);
  assert.equal(m.get('a'), NO_FILES);
  m.set('a', { listing: 'EXT' });
  m.set('a', { where: 'EXT', files: [], listing: null });
  assert.deepEqual([m.get('a').where, m.get('a').listing, m.get('b')], ['EXT', null, NO_FILES]);
  assert.equal(n, 2);
  off();
  m.set('b', { cancelled: true });
  assert.equal(n, 2);
  const w = (what: BusyView['what'], key: string | null): BusyView => ({ id: 1, what, key, done: 30_000, total: 100_000, since: 1000 });
  assert.equal(stickWait([w('clocks', null), w('stick', 'b')], 'a'), undefined);
  assert.equal(stickWait([w('stick-list', 'a')], 'a')?.what, 'stick-list');
  assert.equal(waitRate(w('stick', 'a'), 1500), 0);
  assert.equal(waitRate(w('stick', 'a'), 2000), 30_000);
});
