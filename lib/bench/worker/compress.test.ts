// BL552: "Compress finished files" in the worker, through the client as the page uses it, on the worker test rig
// (simulated instruments, a fake clock, the serial monitor's fake OPFS): nothing while off; on, a finished file becomes
// `<id>.gz`, listed with both sizes, downloaded plain or as .gz, combined and deleted as before; a file being written
// stays plain; a found file kept compressed and a compress cut by a crash on the next load; the closed parts of a debug
// file, also while it is written.

import test from 'node:test';
import assert from 'node:assert/strict';

import { MemDir, MemFile } from '../../serial/logger/fakefs';
import { gunzipBlob } from '../log/gzip';
import { DEC, ENC } from '../log/testrig';
import type { Compressor } from './compress';
import type { FileView } from './protocol';
import type { BenchTools } from './tools';
import { connected, M2, makeRig, type Rig } from './testrig';

const tools = (r: Rig): BenchTools => (r.core as unknown as { tools: BenchTools }).tools;
const ref = (f: FileView): { session: string; id: string } => ({ session: f.session, id: f.id });
const find = (r: Rig, id: string): FileView => r.state().files.find((f) => f.id === id) as FileView;
/** This session's newest data file. */
const dataFile = (r: Rig): FileView => r.state().files.filter((f) => f.kind === 'data' && f.current).slice(-1)[0];
const rowsOf = (text: string): string[] => text.split('\n').filter((l) => l !== '' && !l.startsWith('#'));

/** Compresses whatever is due now, then lets a snapshot go out. */
async function drain(r: Rig, c: Compressor = tools(r).compress): Promise<void> {
  for (let n = -1; n !== c.done.length; ) {
    n = c.done.length;
    c.kick();
    await c.idle();
  }
  await r.clock.advance(100);
}

async function logged(r: Rig, ms = 60_000): Promise<void> {
  await r.run(r.client.startLog([M2]));
  await r.clock.advance(ms);
  await r.run(r.client.stopLog());
  await r.clock.advance(1500);
}

test('BL552 off (the worker until the page says) compresses nothing; on, a finished file becomes <id>.gz, listed with both sizes, downloaded plain or as .gz, and deleted with its .gz', async () => {
  const r = await connected();
  await logged(r);
  const f = dataFile(r);
  const text = r.text(f);
  const session = r.root.items.get(f.session) as MemDir;
  await drain(r);
  assert.equal(tools(r).compress.done.length, 0, 'off: nothing compressed');
  assert.deepEqual([f.gz, f.stored, f.compressing], [false, f.size, false]);

  await r.run(r.client.compress(true));
  await drain(r);
  const g = find(r, f.id);
  assert.deepEqual([g.name, g.size, g.gz, g.compressing], [f.name, f.size, true, false]);
  assert.ok(g.stored > 0 && g.stored < g.size / 3, `${g.stored} of ${g.size}`);
  assert.ok(session.items.has(`${f.id}.gz`) && !session.items.has(f.id), session.names().join(', '));
  // A file being written stays plain.
  await r.run(r.client.startLog([M2]));
  await r.clock.advance(5000);
  await drain(r);
  const open = dataFile(r);
  assert.deepEqual([open.state, open.gz], ['writing', false]);
  assert.ok(session.items.has(open.id) && !session.items.has(`${open.id}.gz`));
  await r.run(r.client.stopLog());
  await r.clock.advance(1500);

  const plain = await r.run(r.client.download(f.session, f.id));
  assert.deepEqual([plain.name, plain.blob.type, await plain.blob.text()], [f.name, 'text/csv;charset=utf-8', text]);
  const gz = await r.run(r.client.download(f.session, f.id, true));
  assert.deepEqual([gz.name, gz.blob.type, gz.blob.size], [`${f.name}.gz`, 'application/gzip', g.stored]);
  assert.equal(await (await gunzipBlob(gz.blob)).text(), text);

  // Off again: files stay as they are, and a new one stays plain.
  await r.run(r.client.compress(false));
  await logged(r, 20_000);
  const next = dataFile(r);
  assert.notEqual(next.id, f.id);
  await drain(r);
  assert.equal(find(r, next.id).gz, false);
  // Download compressed of a file kept plain: made then, nothing stored.
  const made = await r.run(r.client.download(next.session, next.id, true));
  assert.equal(await (await gunzipBlob(made.blob)).text(), r.text(next));
  assert.ok(!session.items.has(`${next.id}.gz`));

  await r.run(r.client.remove(f.session, f.id));
  assert.ok(!session.items.has(`${f.id}.gz`) && !session.items.has(f.id));
  assert.equal(find(r, f.id), undefined);
  await r.end();
});

test('BL552 a combined file of compressed inputs equals one of the same inputs plain; a file waiting for its folder copy stays plain until it is joined', async () => {
  const r = await connected();
  await logged(r, 120_000);
  const f = dataFile(r);
  const one = await r.run(r.client.combine([ref(f)], 1000));
  for (let k = 0; k < 200; k++) await r.clock.advance(10);
  const plainRows = rowsOf(r.text(find(r, one.id)));
  assert.ok(plainRows.length > 100);
  await r.run(r.client.compress(true));
  await drain(r);
  assert.equal(find(r, f.id).gz, true);
  assert.equal(find(r, one.id).gz, true, 'the combined file is compressed too');
  const two = await r.run(r.client.combine([ref(f)], 1000));
  for (let k = 0; k < 200; k++) await r.clock.advance(10);
  await drain(r);
  const got = await r.run(r.client.download(two.session, two.id));
  assert.deepEqual(rowsOf(await got.blob.text()), plainRows);

  // With a folder: the file goes to it in parts while written and is compressed only once joined there.
  const folder = new MemDir('Bench logs');
  await r.run(r.client.folder(folder as unknown as FileSystemDirectoryHandle));
  await r.run(r.client.startLog([M2]));
  await r.clock.advance(30_000);
  const w = dataFile(r);
  await drain(r);
  assert.equal(find(r, w.id).gz, false);
  await r.run(r.client.stopLog());
  for (let k = 0; k < 300; k++) await r.clock.advance(10);
  await drain(r);
  const done = find(r, w.id);
  assert.deepEqual([done.saved, done.gz], [true, true]);
  const there = folder.items.get(done.target);
  assert.ok(there instanceof MemFile);
  assert.equal(DEC.decode(there.bytes()), await (await r.run(r.client.download(done.session, done.id))).blob.text(), 'the folder has the plain file');
  await r.end();
});

test('BL552 the next load: a file kept compressed is found, read and deleted; a compress cut by a crash leaves the plain file, its .gz deleted; tidy keeps the .gz', async () => {
  const root = new MemDir('bench');
  const a = await connected({ root });
  await logged(a);
  await a.run(a.client.compress(true));
  await drain(a);
  const f = dataFile(a);
  const text = (await (await a.run(a.client.download(f.session, f.id))).blob).text();
  // A second file, plain, with a half-made .gz beside it (the tab died while it was compressed).
  await a.run(a.client.compress(false));
  await logged(a, 20_000);
  const p = dataFile(a);
  const ptext = a.text(p);
  const dir = root.items.get(p.session) as MemDir;
  const half = (await dir.getFileHandle(`${p.id}.gz`, { create: true })) as MemFile;
  const w = await half.createWritable();
  await w.write(ENC.encode('\x1f\x8b\x08\x00 cut'));
  await w.close();
  root.crash();

  const b = makeRig({ root, start: 2_000_000.25 });
  await b.run(b.client.start());
  await b.clock.advance(300);
  const found = b.state().files.filter((x) => !x.current && x.kind === 'data');
  const c = found.find((x) => x.id === f.id) as FileView;
  const q = found.find((x) => x.id === p.id) as FileView;
  assert.deepEqual([c.gz, c.size, c.stored, c.state], [true, f.size, f.stored, 'ready']);
  assert.deepEqual([q.gz, q.stored], [false, q.size]);
  assert.ok(!dir.items.has(`${p.id}.gz`), 'the half-made .gz is deleted');
  assert.ok(dir.items.has(`${f.id}.gz`), 'tidy keeps a .gz');
  assert.equal(await (await b.run(b.client.download(c.session, c.id))).blob.text(), await text);
  assert.equal(await (await b.run(b.client.download(q.session, q.id))).blob.text(), ptext);
  // On in the new worker: the found plain file is compressed too, and reads the same.
  await b.run(b.client.compress(true));
  await drain(b);
  const q2 = find(b, q.id);
  assert.equal(q2.gz, true);
  assert.equal(await (await b.run(b.client.download(q2.session, q2.id))).blob.text(), ptext);
  await b.run(b.client.remove(c.session, c.id));
  assert.ok(!dir.items.has(`${f.id}.gz`) && !dir.items.has(f.id));
  await b.end();
});

test('BL552 a debug file: its closed parts are compressed while it is written, the last one stays plain; read back whole, plain and as .gz', async () => {
  const root = new MemDir('bench');
  const r = await connected({ root, debug: { partBytes: 64 * 1024, storage: null, serial: null } });
  await r.run(r.client.compress(true));
  await r.run(r.client.debugStart(['scpi', 'lag', 'links']));
  await r.run(r.client.startLog([M2]));
  await r.clock.advance(240_000);
  await drain(r);
  const dir = [...((r.root.items.get('debug') as MemDir).items.values())][0] as MemDir;
  const names = dir.names();
  assert.ok(names.filter((n) => n.endsWith('.txt.gz')).length >= 1, names.join(', '));
  // G6b: two files (events and trace), each with the part being written plain.
  assert.equal(names.filter((n) => n.endsWith('.txt')).length, 2, `the part being written stays plain: ${names.join(', ')}`);
  const d = r.state().files.find((x) => x.kind === 'debug' && x.name.endsWith('_trace.txt')) as FileView;
  assert.deepEqual([d.state, d.gz], ['writing', true]);
  assert.ok(d.stored < d.size);
  await r.run(r.client.debugStop());
  await r.run(r.client.stopLog());
  await r.clock.advance(1500);
  await drain(r);
  assert.ok(dir.names().every((n) => n.endsWith('.txt.gz') || n.endsWith('_index.json')), dir.names().join(', '));
  const e = find(r, d.id);
  const got = await r.run(r.client.download(e.session, e.id));
  const text = await got.blob.text();
  assert.equal(ENC.encode(text).length, e.size);
  assert.ok(text.startsWith('# Instrument control debug log, format 2, trace\n') && text.includes('\n# trace end: '));
  const ev = r.state().files.find((x) => x.kind === 'debug' && x.id === d.id.replace(/_trace$/, '')) as FileView;
  assert.ok((await (await r.run(r.client.download(ev.session, ev.id))).blob.text()).includes('\tdebuglog\tstop\t'), 'the events file has the stop line');
  const gz = await r.run(r.client.download(e.session, e.id, true));
  assert.equal(gz.name, `${e.name}.gz`);
  assert.equal(await (await gunzipBlob(gz.blob)).text(), text, 'one gzip member per part reads as the whole file');
  await r.end();
  // The next load finds it with its parts compressed (a half-made .gz beside a plain part is deleted, the part kept).
  const first = dir.names().filter((n) => n.endsWith('.txt.gz'))[0];
  const plain = (await dir.getFileHandle(first.slice(0, -3), { create: true })) as MemFile;
  const pw = await plain.createWritable();
  await pw.write(await (await gunzipBlob(await (await dir.getFileHandle(first)).getFile())).arrayBuffer().then((b) => new Uint8Array(b)));
  await pw.close();
  const b = makeRig({ root, start: 2_000_000.25 });
  await b.run(b.client.start());
  await b.clock.advance(300);
  // Reading the parts back takes real time (decompression in slices), not the fake clock's.
  for (let k = 0; k < 200 && !b.state().files.some((x) => x.id === e.id); k++) {
    await new Promise((done) => setTimeout(done, 5));
    await b.clock.advance(100);
  }
  const again = b.state().files.find((x) => x.id === e.id) as FileView;
  assert.deepEqual([again.name, again.state, again.size, again.gz, again.stored < again.size], [e.name, 'ready', e.size, true, true]);
  assert.ok(!dir.items.has(first) && dir.items.has(first.slice(0, -3)), 'the plain part counts');
  assert.equal(await (await b.run(b.client.download(again.session, again.id))).blob.text(), text);
  await b.end();
});
