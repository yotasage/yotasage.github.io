// BL552: compress a finished file into `<name>.gz` and back, a crash at each stage of it, and a large file
// compressed in slices while timers go on (the worker's polls). Also measures the ratio and time on a simulated night
// (docs/bench/notes-BL552.md has the numbers).

import test from 'node:test';
import assert from 'node:assert/strict';

import { MemDir, MemFile } from '../../serial/logger/fakefs';
import { compressFile, gunzipBlob, gzipBlob, gzipPlainSize, openGz, openPlain, settlePair } from './gzip';
import { ENC, hash } from './testrig';

const p2 = (n: number): string => (n < 10 ? `0${n}` : `${n}`);

/** A data file as the meter's HMC format writes it: a head, then a stamp and a reading a row. */
function dataText(bytes: number): string {
  const rows: string[] = ['# HMC8012 029970603 01.207', '# Timestamp;Value;Unit', 'Timestamp,Value[VDC]'];
  let n = rows.join('\n').length;
  for (let i = 0; n < bytes; i++) {
    const s = i * 0.2;
    const h = Math.floor(s / 3600);
    const m = Math.floor(s / 60) % 60;
    const row = `2026-12-15 ${p2(21 + h)}:${p2(m)}:${(s % 60).toFixed(3).padStart(6, '0')},${(-5.77 + 1e-4 * hash(i)).toExponential(8).toUpperCase()}`;
    rows.push(row);
    n += row.length + 1;
  }
  return rows.join('\r\n') + '\r\n';
}

/** A debug log: stamped, tab-separated lines of the probes (SCPI sends and replies, lags, storage). */
function debugText(bytes: number): string {
  const out: string[] = [];
  let n = 0;
  const kinds = ['scpi\tsend\tHMC8012:029970603\tline=FETC?', 'scpi\treply\tHMC8012:029970603\tbytes=16; ms=', 'lag\tworker\tbeat\tlate_ms=', 'storage\tjournal\tflush\tms='];
  for (let i = 0; n < bytes; i++) {
    const t = 1_765_000_000_000 + i * 37;
    const k = kinds[i % kinds.length];
    const line = `${new Date(t).toISOString()}\t${(i * 0.037).toFixed(3)}\t${k}${k.endsWith('=') ? (hash(i) * 3).toFixed(2) : ''}`;
    out.push(line);
    n += line.length + 1;
  }
  return out.join('\n') + '\n';
}

async function dirWith(name: string, text: string): Promise<MemDir> {
  const dir = new MemDir('s-1');
  const w = await (await dir.getFileHandle(name, { create: true })).createWritable();
  await w.write(ENC.encode(text));
  await w.close();
  return dir;
}

test('BL552 compressFile: <name> becomes <name>.gz (read back and checked first), every reader gets the same bytes, and Download compressed gives the .gz', async () => {
  const text = dataText(300_000);
  const dir = await dirWith('j000003', text);
  const p = await compressFile(dir, 'j000003', { slice: 64 * 1024 });
  assert.deepEqual(dir.names(), ['j000003.gz']);
  assert.equal(p.plain, ENC.encode(text).length);
  assert.ok(p.stored > 0 && p.stored < p.plain / 4, `${p.stored} of ${p.plain}`);
  assert.equal(await settlePair(dir, 'j000003'), 'gz');
  const plain = await openPlain(dir, 'j000003', 'text/csv');
  assert.equal(plain.type, 'text/csv');
  assert.equal(await plain.text(), text);
  const gz = await openGz(dir, 'j000003');
  assert.equal(gz.size, p.stored);
  assert.equal(gz.type, 'application/gzip');
  assert.equal(await gzipPlainSize(gz), p.plain);
  assert.equal(await (await gunzipBlob(gz)).text(), text);
  // A file kept plain: Download compressed makes the gzip then.
  const dir2 = await dirWith('j000004', text);
  const made = await openGz(dir2, 'j000004');
  assert.equal(await (await gunzipBlob(made)).text(), text);
  assert.deepEqual(dir2.names(), ['j000004'], 'nothing is stored for it');
  await assert.rejects(openPlain(dir2, 'j000009'), /not there/);
  await assert.rejects(compressFile(dir2, 'j000009'), /not there/);
});

test('BL552 a crash at each stage of a compress: recovery keeps the plain file and deletes the .gz until the plain one is gone; a damaged .gz is never kept', async () => {
  const text = debugText(200_000);
  const bytes = ENC.encode(text);
  // 1. Cut while the .gz was written: half of it beside the plain file.
  const dir = await dirWith('p_part-2.txt', text);
  const whole = new Uint8Array(await (await gzipBlob(new Blob([bytes]))).arrayBuffer());
  // BL558: the streamed unpack of a cut file fails as the gathered one did, and a whole one gives the bytes back.
  await assert.rejects(gunzipBlob(new Blob([whole.slice(0, whole.length >> 1)])));
  assert.equal(await (await gunzipBlob(new Blob([whole]), 'text/plain')).text(), text);
  const half = (await dir.getFileHandle('p_part-2.txt.gz', { create: true })) as MemFile;
  const w = await half.createWritable();
  await w.write(whole.slice(0, whole.length >> 1));
  await w.close();
  assert.equal(await settlePair(dir, 'p_part-2.txt'), 'plain');
  assert.deepEqual(dir.names(), ['p_part-2.txt']);
  assert.equal(await (await openPlain(dir, 'p_part-2.txt')).text(), text);
  // 2. and 3. Cut after the .gz was written, and after it was read back: both there, the plain one counts.
  for (const stage of ['written', 'verified'] as const) {
    await assert.rejects(compressFile(dir, 'p_part-2.txt', { at: (s) => { if (s === stage) throw new Error(`crash after ${s}`); } }), /crash after/);
    assert.deepEqual(dir.names(), ['p_part-2.txt', 'p_part-2.txt.gz'], stage);
    assert.equal(await (await openPlain(dir, 'p_part-2.txt')).text(), text, 'a reader takes the plain file while both are there');
    assert.equal(await settlePair(dir, 'p_part-2.txt'), 'plain');
    assert.deepEqual(dir.names(), ['p_part-2.txt']);
  }
  // 4. Not cut: the next compress ends with the .gz only.
  await compressFile(dir, 'p_part-2.txt');
  assert.equal(await settlePair(dir, 'p_part-2.txt'), 'gz');
  assert.equal(await (await openPlain(dir, 'p_part-2.txt')).text(), text);
  // A .gz that reads back cut or damaged (a disk that returns other bytes) is deleted and the plain file stays.
  for (const damage of [(b: Uint8Array) => b.slice(0, b.length - 9), (b: Uint8Array) => { const c = b.slice(); c[c.length >> 1] ^= 0x55; return c; }]) {
    const bad = await dirWith('j000001', text);
    const get = bad.getFileHandle.bind(bad);
    bad.getFileHandle = async (name, o) => {
      const h = await get(name, o);
      if (name !== 'j000001.gz' || o?.create) return h;
      return Object.assign(Object.create(h) as MemFile, { getFile: async () => new Blob([damage(h.bytes())]) });
    };
    await assert.rejects(compressFile(bad, 'j000001'), /did not read back the same/);
    assert.deepEqual(bad.names(), ['j000001']);
  }
  const bad = await dirWith('j000001', text);
  assert.deepEqual(bad.names(), ['j000001']);
  assert.equal(await settlePair(bad, 'j000001'), 'plain');
  assert.equal(await settlePair(new MemDir('x'), 'j000001'), 'none');
});

test(`BL552 a simulated night: a 4 MB data file and a 20 MB debug file compressed in slices while a 5 ms timer goes on (the worker's polls)`, async (t) => {
  const files = [
    { name: 'HMC8012_029970603_1.CSV', text: dataText(4 * 1024 * 1024) },
    { name: 'InstrumentControl_debug_2026-12-15_213000.txt', text: debugText(20 * 1024 * 1024) },
  ];
  for (const f of files) {
    const dir = await dirWith('j', f.text);
    const ticks: number[] = [];
    let on = true;
    const tick = (): void => {
      ticks.push(performance.now());
      if (on) setTimeout(tick, 5);
    };
    tick();
    const t0 = performance.now();
    const p = await compressFile(dir, 'j');
    const ms = performance.now() - t0;
    on = false;
    let gap = 0;
    for (let i = 1; i < ticks.length; i++) gap = Math.max(gap, ticks[i] - ticks[i - 1]);
    t.diagnostic(`${f.name}: ${(p.plain / 1e6).toFixed(2)} MB -> ${(p.stored / 1e3).toFixed(0)} kB (${(p.plain / p.stored).toFixed(1)}:1) in ${ms.toFixed(0)} ms with the check; ${ticks.length} timer runs, longest gap ${gap.toFixed(1)} ms`);
    assert.ok(p.stored < p.plain / 4, `${f.name} compresses at least 4:1`);
    assert.ok(ticks.length >= ms / 50, `the timer ran ${ticks.length} times in ${ms.toFixed(0)} ms`);
    assert.ok(gap < 250, `the longest gap between two timer runs was ${gap.toFixed(1)} ms`);
    assert.equal(await (await openPlain(dir, 'j')).text(), f.text);
  }
});
