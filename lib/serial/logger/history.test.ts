import test from 'node:test';
import assert from 'node:assert/strict';

import { SENT } from '../store';
import { HISTORY_SHARE, HISTORY_SLICE } from '../../logging/logger';
import { BASE, csvRows } from '../../logging/testbase';
import { Rig } from './testkit';

/** Lines of a text log without its clock line: [time, text]. */
function body(text: string): string[] {
  return text.split('\n').filter((l) => l !== '' && !l.startsWith('# clock pair')).map((l) => l.slice(l.indexOf(' ') + 1));
}

test('history (D28, D152): a Record with "include the lines already shown" logs the store first, then live lines, each once', () => {
  // A CPU clock that stands still: these tests check what is logged, not D45's time checks (D265; on a loaded
  // machine the real clock ended a slice early and the five new lines did not finish the catch-up).
  const rig = new Rig({ cpu: () => 0 });
  const n0 = HISTORY_SLICE * 2 + 123; // three slices before it has caught up
  for (let i = 0; i < n0; i++) rig.store.appendText(`old ${i}`, BASE + i, i % 1000 === 7 ? SENT : 0);
  rig.now = BASE + n0;
  const all = rig.set.add({ name: 'all', format: 'text', history: true });
  const live = rig.set.add({ name: 'live', format: 'text' });
  for (let i = 0; i < 5; i++) rig.line(`new ${i}`, BASE + n0 + i * 10);
  rig.set.stopAll();
  const want = [...Array.from({ length: n0 }, (_, i) => `${i % 1000 === 7 ? '→ ' : ''}old ${i}`), ...Array.from({ length: 5 }, (_, i) => `new ${i}`)];
  const got = body(rig.sink.text(rig.sink.of('all')[0]));
  assert.equal(got.length, want.length);
  assert.deepEqual(got, want);
  assert.deepEqual(body(rig.sink.text(rig.sink.of('live')[0])), Array.from({ length: 5 }, (_, i) => `new ${i}`));
  assert.equal(all.backlog, -1);
  assert.equal(all.records, n0 + 5);
  assert.equal(live.records, 5);
});

test('history: the old lines keep their own times; lines the store dropped meanwhile are skipped; CSV captures work', () => {
  // Before D265 a slice over 50 ms of real CPU time paused the logger as too slow (6699 rows instead of 50 000 once).
  const rig = new Rig({ cpu: () => 0 });
  rig.store.setLimits({ lines: 20_000 });
  for (let i = 0; i < 20_000; i++) rig.store.appendText(`T1 ${(20 + i / 1000).toFixed(3)} C`, BASE + i * 1000);
  rig.now = BASE + 20_000_000;
  const csv = rig.set.add({ name: 'temp', format: 'csv', capture: { kind: 'regex', pattern: String.raw`T1 (?<temp>-?\d+(?:\.\d+)?) C` }, columns: ['time', 'temp'], history: true });
  // 30 000 more lines arrive in batches of 100 while it catches up: the store keeps 20 000 lines, so some old lines go
  for (let k = 0; k < 300; k++) {
    const from = rig.store.end;
    for (let j = 0; j < 100; j++) {
      const i = 20_000 + k * 100 + j;
      rig.store.appendText(`T1 ${(20 + i / 1000).toFixed(3)} C`, BASE + i * 1000);
    }
    rig.set.lines(rig.store, from, rig.store.end);
  }
  rig.set.stopAll();
  const rows = csvRows(rig.sink.text(rig.sink.of('temp')[0])).slice(1);
  // each row's time and value belong together, rows strictly in order, none twice, and the newest line is last
  let prev = -1;
  for (const [time, temp] of rows) {
    const i = (Date.parse(time) - BASE) / 1000;
    assert.equal(temp, (20 + i / 1000).toFixed(3));
    assert.ok(i > prev, `row ${i} after ${prev}`);
    prev = i;
  }
  assert.equal(prev, 49_999);
  assert.equal(csv.records, rows.length);
  assert.ok(rows.length >= 20_000, `${rows.length} rows`);
});

test('history: a raw logger ignores it; a logger without it starts with the new lines', () => {
  const rig = new Rig();
  for (let i = 0; i < 10; i++) rig.store.appendText(`x ${i}`, BASE + i);
  const raw = rig.set.add({ name: 'raw', format: 'raw', history: true });
  assert.equal(raw.backlog, -1);
  rig.set.add({ name: 'plain', format: 'text' });
  rig.line('y', BASE + 100);
  rig.set.stopAll();
  assert.deepEqual(body(rig.sink.text(rig.sink.of('plain')[0])), ['y']);
});

test('history (D265): a slice ends early, without a pause, after half of the batch limit; the catch-up goes on at the next batch', () => {
  let c = 0;
  // every reading of the CPU clock costs 1 ms: process reads it once a line, so a slice takes about 25 lines
  const rig = new Rig({ cpu: () => ++c });
  const n0 = 300;
  for (let i = 0; i < n0; i++) rig.store.appendText(`old ${i}`, BASE + i);
  rig.now = BASE + n0;
  const lg = rig.set.add({ name: 'all', format: 'text', history: true });
  rig.line('new 0', BASE + n0);
  const first = lg.backlog;
  assert.ok(first > 0 && first <= 50 * HISTORY_SHARE + 1, `first slice ended at ${first}`);
  assert.equal(lg.state, 'running');
  let k = 1;
  while (lg.backlog >= 0 && k < 100) rig.line(`new ${k}`, BASE + n0 + k++);
  assert.ok(lg.backlog === -1, 'caught up');
  assert.equal(lg.state, 'running');
  assert.equal(lg.pause, null);
  rig.line(`new ${k}`, BASE + n0 + k++);
  rig.set.stopAll();
  const want = [...Array.from({ length: n0 }, (_, i) => `old ${i}`), ...Array.from({ length: k }, (_, i) => `new ${i}`)];
  assert.deepEqual(body(rig.sink.text(rig.sink.of('all')[0])), want);
});

test('history (D265): lines that alone take longer than the batch limit still pause the logger, at the second slice in a row (D45, D720)', () => {
  let c = 0;
  const rig = new Rig({ cpu: () => (c += 60) });
  for (let i = 0; i < 100; i++) rig.store.appendText(`old ${i}`, BASE + i);
  rig.now = BASE + 100;
  const lg = rig.set.add({ name: 'all', format: 'text', history: true });
  rig.line('new 0', BASE + 100);
  assert.equal(lg.state, 'running');
  assert.equal(lg.backlog, 1, 'the slice ended after its one slow line');
  rig.line('new 1', BASE + 101);
  assert.equal(lg.state, 'paused');
  assert.equal(lg.pause?.kind, 'batch');
});
