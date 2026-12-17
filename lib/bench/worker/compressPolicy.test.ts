// BL558: compression set per file type (lib/bench/log/compressPolicy.ts), through the client as the page sends it
// (`compress(on, live, batchMs, policy)`), on the worker test rig (simulated instruments, a fake clock, the serial
// monitor's fake OPFS and a fake folder): the defaults are BL552's; in the browser a type set plain stays plain, one
// set "when finished" is compressed at its close, one set "while written" in batches; in the folder a type set
// "Compressed (.gz)" is copied plain while written and becomes `<name>.gz` once whole there (another name on a clash),
// another type stays plain, and a stop as a crash would at either stage leaves the plain file whole.

import test from 'node:test';
import assert from 'node:assert/strict';

import { partsDirName } from '../../serial/logger/copy';
import { MemDir, MemFile } from '../../serial/logger/fakefs';
import { DEFAULT_POLICY, policyFromOld, setMode, type CompressPolicy } from '../log/compressPolicy';
import { gunzipBlob, memberName } from '../log/gzip';
import { eventLines } from '../log/testrig';
import type { Compressor } from './compress';
import type { FileView } from './protocol';
import type { BenchTools } from './tools';
import { connected, M2, type Rig } from './testrig';

const tools = (r: Rig): BenchTools => (r.core as unknown as { tools: BenchTools }).tools;
const find = (r: Rig, id: string): FileView => r.state().files.find((f) => f.id === id) as FileView;
const dataFile = (r: Rig): FileView => r.state().files.filter((f) => f.kind === 'data' && f.current).slice(-1)[0];
const rowsOf = (text: string): string[] => text.split(/\r?\n/).filter((l) => l !== '' && !l.startsWith('#'));
const policy = (r: Rig, p: CompressPolicy, batchMs?: number): Promise<void> => r.run(r.client.compress(false, false, batchMs, p));
const plainOf = async (r: Rig, f: FileView): Promise<string> => (await r.run(r.client.download(f.session, f.id))).blob.text();

async function drain(r: Rig, c: Compressor = tools(r).compress): Promise<void> {
  for (let n = -1; n !== c.done.length; ) {
    n = c.done.length;
    c.kick();
    await c.idle();
  }
  await r.clock.advance(100);
}

/** A log of M2 for `ms`, stopped, its file released; the folder's queue done. */
async function logged(r: Rig, ms: number): Promise<FileView> {
  await r.run(r.client.startLog([M2]));
  await r.clock.advance(ms);
  const f = dataFile(r);
  await r.run(r.client.stopLog());
  for (let k = 0; k < 300; k++) await r.clock.advance(10);
  await tools(r).folder.idle();
  await r.clock.advance(100);
  return find(r, f.id);
}

test('BL558 in the browser, per type: the defaults are BL552\'s; plain stays plain, when finished at the close, while written in batches; the others as set', async () => {
  const r = await connected();
  const c = tools(r).compress;
  await r.run(r.client.compress(true));
  assert.deepEqual(c.current, DEFAULT_POLICY, 'BL552 on, no policy: the table\'s defaults');
  await r.run(r.client.compress(false, true));
  assert.deepEqual(c.current, policyFromOld(false, true), 'L3 alone');

  // Data files plain, combined files when finished.
  await policy(r, setMode(DEFAULT_POLICY, 'data', 'browser', 'plain'));
  const a = await logged(r, 60_000);
  await drain(r);
  assert.deepEqual([find(r, a.id).gz, find(r, a.id).stored], [false, a.size], 'a data file stays plain');
  const one = await r.run(r.client.combine([{ session: a.session, id: a.id }], 1000));
  for (let k = 0; k < 200; k++) await r.clock.advance(10);
  await drain(r);
  assert.equal(find(r, one.id).gz, true, 'a combined file is compressed when finished');

  // Data files when finished: plain while written, compressed at the close.
  await policy(r, DEFAULT_POLICY, 10_000);
  await r.run(r.client.startLog([M2]));
  await r.clock.advance(35_000);
  await drain(r);
  const b = dataFile(r);
  assert.deepEqual([b.state, b.gz], ['writing', false], 'when finished: plain while written');
  await r.run(r.client.stopLog());
  await r.clock.advance(1500);
  await drain(r);
  assert.equal(find(r, b.id).gz, true);

  // Data files while written, events plain: the data file gets members as it grows, the events file none.
  await policy(r, setMode(setMode(DEFAULT_POLICY, 'data', 'browser', 'live'), 'events', 'browser', 'plain'), 10_000);
  assert.deepEqual([c.liveOn, c.batchPeriod], [true, 10_000]);
  await r.run(r.client.startLog([M2]));
  await r.clock.advance(35_000);
  await drain(r);
  const w = dataFile(r);
  const dir = r.root.items.get(w.session) as MemDir;
  assert.deepEqual([w.state, w.gz], ['writing', true]);
  assert.ok(dir.items.has(memberName(w.id, 2)), dir.names().join(', '));
  const ev = r.state().files.find((x) => x.kind === 'events' && x.current && x.state === 'writing') as FileView;
  assert.equal(ev.gz, false, 'the events file, set plain, has no member');
  assert.ok(!dir.items.has(memberName(ev.id, 1)));
  await r.run(r.client.stopLog());
  await r.clock.advance(1500);
  await drain(r);
  const g = find(r, w.id);
  assert.equal(g.gz, true);
  const rows = rowsOf(await plainOf(r, g));
  assert.ok(rows.length > 10 && new Set(rows).size === rows.length, `${rows.length} rows, each once`);
  assert.equal(await (await gunzipBlob((await r.run(r.client.download(g.session, g.id, true))).blob)).text(), await plainOf(r, g));

  // Every type plain: nothing new is compressed, live is off.
  await policy(r, policyFromOld(false, false));
  assert.deepEqual([c.enabled, c.liveOn], [false, false]);
  const p = await logged(r, 20_000);
  await drain(r);
  assert.equal(find(r, p.id).gz, false);
  await r.end();
});

test('BL558 the folder, per type: data set .gz is copied plain while written and becomes <name>.gz once joined, a combined file stays plain; another name on a clash; a crash at either stage keeps the plain file whole', async () => {
  const r = await connected();
  const folder = new MemDir('Bench logs');
  // (The events file plain, so the rig's `events()` reads it.)
  await policy(r, setMode(setMode(DEFAULT_POLICY, 'data', 'folder', 'gz'), 'events', 'browser', 'plain'));
  await r.run(r.client.folder(folder as unknown as FileSystemDirectoryHandle));
  await r.run(r.client.startLog([M2]));
  await r.clock.advance(30_000);
  const w = dataFile(r);
  assert.ok(folder.items.has(partsDirName(w.name)), `plain parts while written: ${folder.names().join(', ')}`);
  await r.run(r.client.stopLog());
  for (let k = 0; k < 300; k++) await r.clock.advance(10);
  await tools(r).folder.idle();
  await r.clock.advance(100);
  const a = find(r, w.id);
  const text = await plainOf(r, a);
  assert.deepEqual([a.saved, a.target], [true, `${a.name}.gz`]);
  assert.ok(!folder.items.has(a.name) && !folder.items.has(partsDirName(a.name)), folder.names().join(', '));
  const gz = folder.items.get(`${a.name}.gz`);
  assert.ok(gz instanceof MemFile);
  const first = gz.bytes();
  assert.equal(await (await gunzipBlob(new Blob([first]))).text(), text, 'the folder\'s .gz holds the file byte for byte');
  assert.ok(first.length < text.length / 3, `${first.length} of ${text.length}`);

  // A combined file (folder: plain) goes there plain.
  const one = await r.run(r.client.combine([{ session: a.session, id: a.id }], 1000));
  for (let k = 0; k < 200; k++) await r.clock.advance(10);
  await tools(r).folder.idle();
  const comb = find(r, one.id);
  assert.ok(comb.saved && folder.items.has(comb.target) && !comb.target.endsWith('.gz'), `${comb.target}: ${folder.names().join(', ')}`);

  // Saved again: the plain name is free, its .gz is not: another name, the first .gz untouched.
  await r.run(r.client.folderSave(a.session, a.id));
  await tools(r).folder.idle();
  const again = find(r, a.id).target;
  assert.equal(again, a.name.replace(/\.CSV$/, '-2.CSV.gz'));
  assert.ok(Buffer.from((folder.items.get(`${a.name}.gz`) as MemFile).bytes()).equals(Buffer.from(first)), 'the first .gz untouched');
  assert.equal(await (await gunzipBlob(new Blob([(folder.items.get(again) as MemFile).bytes()]))).text(), text);

  // A stop as a crash would after the .gz is written, then after it is checked: the plain file stays whole each time.
  for (const stage of ['written', 'verified'] as const) {
    tools(r).folder.packOptions = { at: (s) => { if (s === stage) throw new Error(`stopped at ${stage}`); } };
    const before = r.state().problems.length;
    const f = await logged(r, 20_000);
    const plain = folder.items.get(f.name);
    assert.ok(plain instanceof MemFile, `${stage}: the plain file is there (${folder.names().join(', ')})`);
    assert.equal(new TextDecoder().decode(plain.bytes()), await plainOf(r, f), `${stage}: whole, every row`);
    assert.deepEqual([f.saved, f.target], [true, f.name], `${stage}: the journal names the plain file`);
    assert.ok(r.state().problems.slice(before).some((x) => x.includes(`${f.name} could not be compressed in the folder`)), r.state().problems.join(' | '));
  }
  tools(r).folder.packOptions = {};
  // The folder's lines (kept until the next run's events file opens, BL525) say what was compressed.
  await r.clock.advance(1500);
  const lines = r.files('events').filter((f) => f.current).flatMap((f) => eventLines(r.text(f))).filter((l) => l[2] === 'folder').map((l) => l[3]);
  assert.ok(lines.some((l) => l.startsWith(`action=compress; file=${a.name}; target=${a.name}.gz; plain=`)), lines.join(' | '));
  await r.end();
});
