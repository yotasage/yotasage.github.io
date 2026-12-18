// L3: "Compress while logging" in the store (BenchStore.batch, the journal's cut, packRest) and on the next load: every
// row exactly once whatever stage a crash stops it at; and the ratio of 5-minute batches against the whole file, with
// the lateness of a 5 ms timer while a batch is compressed (docs/bench/notes-L3.md has the numbers).

import test from 'node:test';
import assert from 'node:assert/strict';

import { MemDir } from '../../serial/logger/fakefs';
import type { LogFile } from '../../serial/logger/sink';
import { compressFile, gunzipBlob, joinPlain, memberName, packMember } from './gzip';
import { livePackable, recoveredBlob, recoveredGz, recoverFiles, removeRecovered, tidy, type BenchStore } from './store';
import { bench, DEC, ENC, hash } from './testrig';

const p2 = (n: number): string => (n < 10 ? `0${n}` : `${n}`);
const row = (i: number): string => `2026-12-17 01:${p2(Math.floor(i / 60) % 60)}:${p2(i % 60)}.000,${(1 + 1e-4 * hash(i)).toExponential(8)}\r\n`;

/** A data file opened in the store with `n` rows written (whole lines, one write each). */
function writeRows(store: BenchStore, file: LogFile, from: number, n: number): string {
  let s = '';
  for (let i = from; i < from + n; i++) {
    const r = row(i);
    file.records++;
    store.write(file, ENC.encode(r));
    s += r;
  }
  return s;
}

const HEAD = '# HMC8012 029970603 01.207\r\nTimestamp,Value[VDC]\r\n';

async function opened(): Promise<{ b: Awaited<ReturnType<typeof bench>>; file: LogFile; dir: MemDir; text: string }> {
  const b = await bench('2026-12-17T01:00:00.000+01:00');
  const file = b.store.create('HMC8012_029970603_2026-12-17_01-00-00_1.csv', 'HMC8012:029970603', 'csv', b.clock.now());
  await b.idle();
  file.records = 0;
  b.store.write(file, ENC.encode(HEAD));
  const text = HEAD + writeRows(b.store, file, 0, 300);
  b.store.flush();
  return { b, file, dir: b.root.items.get(b.store.session) as MemDir, text };
}

test('L3 batches: each compressed once into a member, the plain file moves on past it, and the whole reads as written (plain, .gz, closed and packed)', async () => {
  const { b, file, dir, text: t0 } = await opened();
  const e = b.store.entry(file);
  assert.deepEqual([livePackable(e), livePackable({ ...e, dest: 'folder' })], [true, false], 'a file whose folder copy reads its journal file stays plain');
  let text = t0;
  const p1 = await b.store.batch(e, { slice: 4096 });
  assert.ok(p1 !== null && p1.plain === ENC.encode(t0).length);
  assert.deepEqual([e.members, e.packed, e.plain], [1, p1.plain, `${e.id}.p1`]);
  assert.ok(dir.items.has(memberName(e.id, 1)) && dir.items.has(`${e.id}.p1`) && !dir.items.has(e.id), dir.names().join(', '));
  assert.equal(dir.file(`${e.id}.p1`).bytes().length, 0, 'the plain rest is empty after a cut with nothing new');
  assert.equal(await b.store.batch(e), null, 'nothing new: no batch');
  text += writeRows(b.store, file, 300, 200);
  assert.ok((await b.store.batch(e)) !== null);
  text += writeRows(b.store, file, 500, 50);
  b.store.flush();
  assert.equal(DEC.decode(dir.file(`${e.id}.p2`).bytes()), text.slice(e.packed), 'the plain file holds only the rest');
  const view = b.store.list().find((f) => f.id === e.id);
  assert.ok(view !== undefined && view.gz && view.state === 'writing' && view.size === ENC.encode(text).length && view.stored < view.size / 2, JSON.stringify(view));
  b.store.close(file);
  b.store.flush();
  await b.store.released(e);
  assert.equal(await (await b.store.blob(e)).text(), text, 'closed with members and its plain rest');
  assert.equal(await (await gunzipBlob(await b.store.gzBlob(e))).text(), text, 'the .gz is the members and the rest, one valid gzip');
  await b.store.compress(e);
  assert.deepEqual([e.members, e.plain, b.store.isPacked(e)], [3, '', true]);
  assert.ok(!dir.items.has(`${e.id}.p2`));
  assert.equal(await (await b.store.blob(e)).text(), text);
  const gz = await b.store.gzBlob(e);
  assert.equal(gz.size, b.store.list().find((f) => f.id === e.id)?.stored);
  assert.equal(await (await gunzipBlob(gz)).text(), text);
  // Readers never hand the members to one DecompressionStream (Edge reads only the first): each on its own.
  assert.equal(await (await joinPlain(dir, e.id, 3, null)).text(), text);
  await b.store.remove(e);
  assert.ok(!dir.names().some((n) => n.startsWith(e.id)), dir.names().join(', '));
  await b.end();
});

test('L3 a crash at each stage of a batch: on the next load every row is there exactly once, and the leftovers are deleted', async () => {
  for (const stage of ['written', 'verified', 'opened', 'committed', 'none'] as const) {
    const { b, file, dir, text: t0 } = await opened();
    const e = b.store.entry(file);
    await b.store.batch(e);
    let text = t0 + writeRows(b.store, file, 300, 120);
    const crash = new Error('crash');
    const at = (s: string): void => {
      if (s === stage) throw crash;
    };
    if (stage === 'none') assert.ok((await b.store.batch(e, { at, cutAt: at })) !== null);
    else await assert.rejects(b.store.batch(e, { at, cutAt: at }), (x) => x === crash);
    text += writeRows(b.store, file, 420, 10);
    b.store.flush();
    b.store.journal.writeManifest();
    b.store.journal.flush();
    b.root.crash();
    const found = (await recoverFiles(b.root, () => false)).find((f) => f.id === e.id);
    assert.ok(found !== undefined, stage);
    assert.deepEqual([found.state, found.gz, found.size], ['interrupted', true, ENC.encode(text).length], stage);
    assert.equal(await (await recoveredBlob(found)).text(), text, `${stage}: every row once`);
    assert.equal(await (await gunzipBlob(await recoveredGz(found))).text(), text, `${stage}: the .gz too`);
    const members = found.found.entry.members ?? 0;
    assert.ok(!dir.items.has(memberName(e.id, members + 1)), `${stage}: an unnamed member is deleted`);
    await tidy(b.root, () => false);
    const left = dir.names().filter((n) => n.startsWith(e.id)).sort();
    const want = [...Array.from({ length: members }, (_, k) => memberName(e.id, k + 1)), found.found.entry.plain as string].sort();
    assert.deepEqual(left, want, `${stage}: tidy keeps the members and the plain rest named, nothing else`);
    await removeRecovered(found);
    assert.deepEqual(dir.names().filter((n) => n.startsWith(e.id)), [], stage);
  }
});

/** The simulated files of notes-BL552.md's night. */
function dataRowsFor(seconds: number, every: number): string[] {
  const out: string[] = [];
  for (let s = 0, i = 0; s < seconds; s += every, i++) {
    const h = Math.floor(s / 3600);
    out.push(`2026-12-15 ${p2(21 + h)}:${p2(Math.floor(s / 60) % 60)}:${(s % 60).toFixed(3).padStart(6, '0')},${(-5.77 + 1e-4 * hash(i)).toExponential(8).toUpperCase()}\r\n`);
  }
  return out;
}

function debugRowsFor(seconds: number): string[] {
  const kinds = ['scpi\tsend\tHMC8012:029970603\tline=FETC?', 'scpi\treply\tHMC8012:029970603\tbytes=16; ms=', 'lag\tworker\tbeat\tlate_ms=', 'storage\tjournal\tflush\tms='];
  const out: string[] = [];
  for (let i = 0; i * 0.037 < seconds; i++) {
    const k = kinds[i % kinds.length];
    out.push(`${new Date(1_765_000_000_000 + i * 37).toISOString()}\t${(i * 0.037).toFixed(3)}\t${k}${k.endsWith('=') ? (hash(i) * 3).toFixed(2) : ''}\n`);
  }
  return out;
}

test('L3 5-minute batches against the whole file (the ratio), and a 5 ms timer while a batch is compressed', async (t) => {
  const cases: [string, string[], number][] = [
    ['HMC data, 0.2 s rows, 7 h', dataRowsFor(7 * 3600, 0.2), 1500],
    ['Debug log lines, 3 h', debugRowsFor(3 * 3600), Math.round(300 / 0.037)],
  ];
  for (const [what, rows, perBatch] of cases) {
    const whole = rows.join('');
    const dir = new MemDir('s-1');
    const w = await (await dir.getFileHandle('w', { create: true })).createWritable();
    await w.write(ENC.encode(whole));
    await w.close();
    const one = await compressFile(dir, 'w');
    let stored = 0;
    let gap = 0;
    let ms = 0;
    let k = 0;
    for (let i = 0; i < rows.length; i += perBatch) {
      const batch = new Blob([rows.slice(i, i + perBatch).join('')]);
      let last = performance.now();
      let worst = 0;
      const timer = setInterval(() => {
        const now = performance.now();
        worst = Math.max(worst, now - last);
        last = now;
      }, 5);
      const p = await packMember(dir, 'j', ++k, batch);
      clearInterval(timer);
      worst = Math.max(worst, performance.now() - last);
      gap = Math.max(gap, worst);
      stored += p.stored;
      ms += p.ms;
    }
    assert.equal(await (await joinPlain(dir, 'j', k, null)).text(), whole, what);
    const worse = (stored / one.stored - 1) * 100;
    t.diagnostic(`${what}: ${(one.plain / 1e6).toFixed(2)} MB; whole ${(one.stored / 1e3).toFixed(0)} kB (${(one.plain / one.stored).toFixed(1)}:1); ${k} batches ${(stored / 1e3).toFixed(0)} kB (${(one.plain / stored).toFixed(1)}:1, ${worse.toFixed(1)} % more), ${(ms / k).toFixed(1)} ms a batch; longest gap of a 5 ms timer ${gap.toFixed(0)} ms`);
    assert.ok(worse < 25, `${what}: batches take ${worse.toFixed(1)} % more`);
    assert.ok(gap < 250, `${what}: a timer was ${gap.toFixed(0)} ms late`);
  }
});
