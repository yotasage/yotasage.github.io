import test from 'node:test';
import assert from 'node:assert/strict';

import { SENT } from '../store';
import { HISTORY_SLICE } from './logger';
import { BASE, csvRows, Rig } from './testkit';

/** Lines of a text log without its clock line: [time, text]. */
function body(text: string): string[] {
  return text.split('\n').filter((l) => l !== '' && !l.startsWith('# clock pair')).map((l) => l.slice(l.indexOf(' ') + 1));
}

test('history (D28, D152): a Record with "include the lines already shown" logs the store first, then live lines, each once', () => {
  const rig = new Rig();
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
  const rig = new Rig();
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
