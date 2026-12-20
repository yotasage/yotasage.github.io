// L3: "Compress while logging" in the worker, through the client as the page uses it (compress(on, live, batchMs)),
// on the worker test rig (simulated instruments, a fake clock, the serial monitor's fake OPFS): off by default; on, a
// data and the events file being written get a member every batch and stay plain in their last minutes; the debug
// log's part closes every batch and is compressed; what was written reads back whole, every row once, plain and .gz,
// also after a crash and the next load (a file going to a folder stays plain: lib/bench/log/live.test.ts).

import test from 'node:test';
import assert from 'node:assert/strict';

import { MemDir } from '../../serial/logger/fakefs';
import { gunzipBlob, memberName } from '../log/gzip';
import { LIVE_BATCH_MS, type Compressor } from './compress';
import { readDownload } from './debugdownload';
import type { FileView } from './protocol';
import type { BenchTools } from './tools';
import { connected, M2, makeRig, type Rig } from './testrig';

const tools = (r: Rig): BenchTools => (r.core as unknown as { tools: BenchTools }).tools;
const find = (r: Rig, id: string): FileView => r.state().files.find((f) => f.id === id) as FileView;
const dataFile = (r: Rig): FileView => r.state().files.filter((f) => f.kind === 'data' && f.current).slice(-1)[0];
const rowsOf = (text: string): string[] => text.split(/\r?\n/).filter((l) => l !== '' && !l.startsWith('#'));

async function drain(r: Rig, c: Compressor = tools(r).compress): Promise<void> {
  for (let n = -1; n !== c.done.length; ) {
    n = c.done.length;
    c.kick();
    await c.idle();
  }
  await r.clock.advance(100);
}

/** Every row once (each holds its own stamp). */
function once(text: string, what: string): string[] {
  const rows = rowsOf(text);
  assert.ok(rows.length > 10, `${what}: ${rows.length} rows`);
  assert.equal(new Set(rows).size, rows.length, `${what}: a row twice`);
  return rows;
}

test('L3 off by default; on, a file being written gets a member every batch, its last minutes plain, and reads back whole (every row once), plain and .gz; closed, its rest is the last member', async () => {
  const r = await connected();
  const c = tools(r).compress;
  assert.deepEqual([c.liveOn, c.batchPeriod, LIVE_BATCH_MS], [false, LIVE_BATCH_MS, 300_000]);
  await r.run(r.client.compress(false, true, 10_000));
  assert.deepEqual([c.liveOn, c.batchPeriod], [true, 10_000]);
  await r.run(r.client.startLog([M2]));
  await r.clock.advance(35_000);
  await drain(r);
  const f = dataFile(r);
  const dir = r.root.items.get(f.session) as MemDir;
  assert.deepEqual([f.state, f.gz], ['writing', true]);
  assert.ok(f.stored < f.size, `${f.stored} of ${f.size}`);
  assert.ok(dir.items.has(memberName(f.id, 3)) && !dir.items.has(memberName(f.id, 4)), dir.names().join(', '));
  assert.ok(dir.items.has(`${f.id}.p3`) && !dir.items.has(f.id), 'the plain rest is the newest plain file');
  const ev = r.state().files.find((x) => x.kind === 'events' && x.current) as FileView;
  assert.equal(ev.gz, true, 'the events file too');
  await r.clock.advance(4000);
  await r.run(r.client.stopLog());
  await r.clock.advance(1500);
  const g = find(r, f.id);
  const plain = await (await r.run(r.client.download(g.session, g.id))).blob.text();
  const rows = once(plain, 'plain');
  assert.equal(new TextEncoder().encode(plain).length, g.size, 'every byte written, once');
  assert.ok(rows.length >= g.rows, `${rows.length} lines, ${g.rows} rows`);
  assert.equal(await (await gunzipBlob((await r.run(r.client.download(g.session, g.id, true))).blob)).text(), plain, '.gz');
  // Closed: its plain rest becomes the last member (with "Compress finished files" off).
  await drain(r);
  const h = find(r, f.id);
  assert.ok(h.gz && dir.names().filter((n) => n.startsWith(`${f.id}.p`)).length === 0, dir.names().join(', '));
  assert.equal(await (await r.run(r.client.download(h.session, h.id))).blob.text(), plain);
  // Off: a new file stays plain while written.
  await r.run(r.client.compress(false, false));
  await r.run(r.client.startLog([M2]));
  await r.clock.advance(25_000);
  await drain(r);
  assert.equal(dataFile(r).gz, false);
  await r.run(r.client.stopLog());
  await r.end();
});

test('L3 the debug log closes its part every batch (compressed as it goes); a crash and the next load read every row once', async () => {
  const root = new MemDir('bench');
  const a = await connected({ root, debug: { storage: null, serial: null } });
  await a.run(a.client.compress(true, true, 10_000));
  await a.run(a.client.debugStart(['scpi', 'lag', 'links']));
  await a.run(a.client.startLog([M2]));
  await a.clock.advance(45_000);
  await drain(a);
  // G6b: the trace file is the one that grows (the events file may not have closed a part yet).
  const d = a.state().files.find((x) => x.kind === 'debug' && x.name.endsWith('_trace.txt')) as FileView;
  const ddir = [...((root.items.get('debug') as MemDir).items.values())][0] as MemDir;
  assert.ok(ddir.names().filter((n) => n.endsWith('.txt.gz')).length >= 3, ddir.names().join(', '));
  assert.deepEqual([d.state, d.gz], ['writing', true]);
  const f = dataFile(a);
  assert.ok(f.gz);
  root.crash();

  const b = makeRig({ root, start: 2_000_000.25 });
  await b.run(b.client.start());
  await b.clock.advance(300);
  const q = b.state().files.find((x) => x.id === f.id && !x.current) as FileView;
  assert.deepEqual([q.state, q.gz], ['interrupted', true]);
  const text = await (await b.run(b.client.download(q.session, q.id))).blob.text();
  once(text, 'found');
  assert.equal(await (await gunzipBlob((await b.run(b.client.download(q.session, q.id, true))).blob)).text(), text);
  const qd = b.state().files.find((x) => x.kind === 'debug' && x.name.endsWith('_trace.txt')) as FileView;
  const dtext = await (await b.run(b.client.download(qd.session, qd.id))).blob.text();
  assert.ok(dtext.startsWith('# ') && dtext.length > 1000);
  const qe = b.state().files.find((x) => x.kind === 'debug' && x.id === qd.id.replace(/_trace$/, '')) as FileView;
  // G9a: the events file downloads inside one text with its captures.
  assert.ok(readDownload(await (await b.run(b.client.download(qe.session, qe.id))).blob.text()).events!.startsWith('# Instrument control debug log, format 2, events\n'));
  await a.end().catch(() => undefined);
  await b.end();
});

test('G5 the debug log\'s cap counts stored bytes: compressed parts free their plain size, so it keeps more than its cap of text; without compression it drops at the cap', async () => {
  const KB = 1024;
  const cap = 256 * KB;
  const debug = { capBytes: cap, partBytes: 64 * KB, storage: null, serial: null };
  const packed = await connected({ debug });
  const plain = await connected({ debug });
  await packed.run(packed.client.compress(true, true, 10_000));
  for (const r of [packed, plain]) {
    await r.run(r.client.debugStart(['scpi', 'lag', 'links']));
    await r.run(r.client.startLog([M2]));
  }
  for (let k = 0; k < 120 && plain.state().debug.files.reduce((n, x) => n + (x.which === 'trace' ? x.written : 0), 0) < 3 * cap; k++) {
    for (const r of [packed, plain]) {
      await r.clock.advance(5000);
      await drain(r);
    }
  }
  // G6b: the cap is the trace file's (the events file has a cap of its own, 1 GB, never reached here).
  const trace = (r: Rig) => r.state().debug.files.find((x) => x.which === 'trace')!;
  const p = trace(plain);
  const z = trace(packed);
  assert.ok(p.written >= 3 * cap, `wrote ${p.written}`);
  assert.ok(p.dropped > 0 && p.droppedSpan !== null && p.droppedSpan.from < p.droppedSpan.to, 'plain: the cap dropped parts, and says when they were from');
  assert.ok(p.stored <= cap && p.stored === p.bytes);
  assert.equal(z.dropped, 0, 'compressed: nothing dropped');
  assert.equal(z.droppedSpan, null);
  assert.ok(z.stored <= cap && z.bytes > cap, `compressed: ${z.bytes} bytes of text kept in ${z.stored} stored`);
  const f = packed.state().files.find((x) => x.id === z.id) as FileView;
  assert.deepEqual([f.size, f.stored, f.gz], [z.bytes, z.stored, true], 'the Files view counts as the cap does');
  for (const r of [packed, plain]) {
    const v = r.state().debug;
    const listed = r.state().files.filter((x) => x.kind === 'debug');
    assert.deepEqual([listed.reduce((n, x) => n + x.size, 0), listed.reduce((n, x) => n + x.stored, 0)], [v.bytes, v.stored], 'the view\'s sizes are its two files\'');
    assert.equal(v.dropped, trace(r).dropped, 'only the trace dropped');
  }
  for (const r of [packed, plain]) {
    await r.run(r.client.stopLog());
    await r.end();
  }
});
