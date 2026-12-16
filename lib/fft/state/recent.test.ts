// X1a (notes-X1-research.md §3, security.md "Autosave"): the recent files that keep the file itself. The database's
// v1 → v2 upgrade, Blob records round trip (with companion and fix, read again to the same dataset), the bounds (12
// entries, 256 MiB, a file over it not kept), a full storage's one retry, hostile records skipped and named, a raw
// samples fix through the worker's `read` check, and the thumbnails.
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import type { ParsedDataset } from '../types';
import { openFile, openUnit, readProblem } from '../data/open';
import { checkReadFix } from '../data/readFix';
import { checkRequest } from '../worker/protocol';
import { THUMB_COLUMNS, spectrumThumb, thumbPath, thumbSeries } from '../recentThumb';
import { DATASETS, FILES, FFT_DB_VERSION, MemoryFftKv, RECENT, openFftKv, saveDataset } from './storage';
import {
  FILE_FORMAT,
  RECENT_LIMITS,
  checkStoredFile,
  clearRecent,
  collectStored,
  forgetRecent,
  loadRecentFile,
  loadRecentFiles,
  rememberFile,
  setRecentThumb,
  type RecentFile,
} from './recent';

const MiB = 1024 * 1024;
const csv = (rows: number) => 'time,v\n' + Array.from({ length: rows }, (_, i) => `${i * 1e-3},${Math.sin(i / 5).toFixed(6)}`).join('\n');
const file = (body: BlobPart, name: string, lastModified = 1000): File => new File([body], name, { lastModified });
/** A file of a declared size without its bytes (bounds only; never read back). */
const sized = (name: string, size: number, lastModified = 1): File => ({ name, size, lastModified }) as unknown as File;
const meta = (id: string, name = `${id}.csv`): Pick<ParsedDataset, 'id' | 'name' | 'format' | 'rows'> => ({ id, name, format: 'csv', rows: 10 });

function v1Dataset(id: string): ParsedDataset {
  const v = new Float64Array(8).map((_, i) => i);
  return {
    id,
    name: `${id}.wav`,
    format: 'wav',
    rows: 8,
    columns: [{ index: 0, name: 'v', kind: 'float', min: 0, max: 7, nonFiniteCount: 0, isMonotonic: true }],
    data: [v],
    defaultTimeCol: null,
    defaultSigACol: 0,
    defaultSigBCol: null,
    defaultKind: 'single',
    defaultFs: 1000,
    defaultFullScale: null,
    defaultBits: null,
    defaultBand: null,
  };
}

/** A tiny IDBFactory: one database that already has `existing` stores; the open succeeds or is blocked. */
function fakeFactory(existing: string[], blocked = false) {
  const created: string[] = [];
  const db = {
    closed: false,
    objectStoreNames: { contains: (n: string) => existing.includes(n) || created.includes(n) },
    createObjectStore: (n: string) => void created.push(n),
    onversionchange: null as null | (() => void),
    close() {
      this.closed = true;
    },
  };
  const opened: number[] = [];
  const factory = {
    open(_name: string, version: number) {
      opened.push(version);
      const req: Record<string, unknown> = { result: db };
      setTimeout(() => {
        if (blocked) (req.onblocked as () => void)();
        else {
          (req.onupgradeneeded as () => void)();
          (req.onsuccess as () => void)();
        }
      }, 0);
      return req;
    },
  } as unknown as IDBFactory;
  return { factory, created, db, opened };
}

/** The in-memory store with a quota on the kept files' bytes (a full IndexedDB throws QuotaExceededError). */
class QuotaKv extends MemoryFftKv {
  constructor(private readonly cap: number) {
    super();
  }
  override async put(store: 'datasets' | 'recent' | 'files', key: string, value: unknown): Promise<void> {
    if (store === FILES) {
      let used = 0;
      for (const [k, v] of this.stores.files) if (k !== key) used += (v as { size: number }).size;
      if (used + (value as { size: number }).size > this.cap) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    }
    return super.put(store, key, value);
  }
}

const listOf = (entries: unknown[], v = 2) => ({ format: 'ys-fft-recent', v, entries });
function goodEntry(id: string, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { id, name: `${id}.csv`, format: 'csv', rows: 10, bytes: 30, openedAt: 5, size: 30, fileKey: id, lastModified: 1, ...extra };
}

describe('X1a: the database v1 → v2', () => {
  it('the upgrade adds `files` and keeps v1 stores; a blocked upgrade gives no storage instead of a hang', async () => {
    assert.equal(FFT_DB_VERSION, 2);
    const f = fakeFactory([DATASETS, RECENT]);
    const kv = await openFftKv(f.factory);
    assert.ok(kv);
    assert.deepEqual(f.created, [FILES]);
    assert.deepEqual(f.opened, [2]);
    assert.equal(typeof f.db.onversionchange, 'function');
    f.db.onversionchange!();
    assert.equal(f.db.closed, true, 'makes way for a later version');
    assert.equal(await openFftKv(fakeFactory([DATASETS, RECENT], true).factory), null);
    assert.deepEqual(fakeFactory([]).created, []);
    const fresh = fakeFactory([]);
    await openFftKv(fresh.factory);
    assert.deepEqual(fresh.created, [DATASETS, RECENT, FILES]);
  });

  it('a v1 list is read as dropped and named; v1 samples the session keeps survive the first v2 write', async () => {
    const kv = new MemoryFftKv();
    // The v1 list as U1a wrote it (X1b-1b deleted its writer): samples kept, entries with no file.
    for (const [i, id] of ['old1', 'old2'].entries()) await saveDataset(kv, v1Dataset(id), i + 1);
    const v1 = (id: string, at: number) => ({ id, name: `${id}.csv`, format: 'csv', rows: 10, bytes: 80, openedAt: at });
    await kv.put(RECENT, 'list', { format: 'ys-fft-recent', v: 1, entries: [v1('old2', 2), v1('old1', 1)] });
    const r = await loadRecentFiles(kv);
    assert.deepEqual(r.entries, []);
    assert.deepEqual(r.problems, ['recent[0]: v1, no file kept', 'recent[1]: v1, no file kept']);
    const w = await rememberFile(kv, meta('new'), file(csv(5), 'new.csv'), { keep: new Set(['old2']), now: 3 });
    assert.ok(w.ok);
    assert.deepEqual(w.ok && w.collected, { datasets: [], files: [] });
    assert.deepEqual([...kv.stores.datasets.keys()], ['old2'], 'old1 (no entry, not kept) was collected first');
    const back = await loadRecentFiles(kv);
    assert.deepEqual(back.problems, []);
    assert.deepEqual(back.entries.map((e) => e.id), ['new']);
  });
});

describe('X1a: recent files keep the file as a Blob', () => {
  it('a file with its companion and fix round trips, and reads again to the same dataset', async () => {
    const kv = new MemoryFftKv();
    const text = csv(64).replace(/,/g, ';');
    const f = file(text, 'scope.csv', 12345);
    const fix = { delimiter: ';' as const, badLines: 'skip' as const };
    const first = await openFile(f, 'ds1', undefined, fix);
    const comp = file('header', 'scope.hdr');
    const w = await rememberFile(kv, first, f, { companion: comp, fix, channels: 1, fs: 1000, now: 10 });
    assert.ok(w.ok);
    const e = w.ok ? w.entries[0] : (undefined as unknown as RecentFile);
    assert.deepEqual(
      { id: e.id, name: e.name, size: e.size, bytes: e.bytes, fileKey: e.fileKey, lastModified: e.lastModified, channels: e.channels, fs: e.fs },
      { id: 'ds1', name: 'scope.csv', size: f.size, bytes: f.size + comp.size, fileKey: 'ds1', lastModified: 12345, channels: 1, fs: 1000 }
    );
    const stored = kv.stores.files.get('ds1') as { blob: unknown; format: string };
    assert.ok(stored.blob instanceof Blob, 'kept as a Blob, not as text or samples');
    assert.equal(stored.format, FILE_FORMAT);
    const back = await loadRecentFile(kv, 'ds1');
    assert.ok(back.ok);
    if (!back.ok) return;
    assert.ok(back.value.file instanceof File);
    assert.equal(back.value.file.name, 'scope.csv');
    assert.equal(back.value.file.lastModified, 12345);
    assert.equal(await back.value.file.text(), text);
    assert.equal(await back.value.companion?.text(), 'header');
    assert.deepEqual(back.value.fix, fix, 'the recent re-read keeps its fix');
    assert.equal(back.value.pasted, false);
    const again = await openUnit({ file: back.value.file }, 'ds2', undefined, back.value.fix);
    assert.equal(again.rows, first.rows);
    assert.deepEqual(Array.from(again.data[1]), Array.from(first.data[1]));
  });

  it('pasted text is kept as a text Blob and marked; the same file again replaces its entry and file', async () => {
    const kv = new MemoryFftKv();
    await rememberFile(kv, meta('p1', 'Pasted 1'), new File([csv(4)], 'pasted.txt'), { pasted: true, now: 1 });
    const p = await loadRecentFile(kv, 'p1');
    assert.ok(p.ok && p.value.pasted);
    const f = file(csv(6), 'a.csv', 7);
    await rememberFile(kv, meta('a1', 'a.csv'), f, { now: 2 });
    const w = await rememberFile(kv, meta('a2', 'a.csv'), file(csv(6), 'a.csv', 7), { now: 3 });
    assert.ok(w.ok);
    assert.deepEqual(w.ok && w.entries.map((e) => e.id), ['a2', 'p1']);
    assert.deepEqual(w.ok && w.collected, { datasets: [], files: [] });
    assert.deepEqual([...kv.stores.files.keys()].sort(), ['a2', 'p1'], "the replaced entry's file went first");
    // Another modification time is another file.
    const w2 = await rememberFile(kv, meta('a3', 'a.csv'), file(csv(6), 'a.csv', 8), { now: 4 });
    assert.deepEqual(w2.ok && w2.entries.map((e) => e.id), ['a3', 'a2', 'p1']);
  });

  it('a raw-samples fix is kept and reads the file again as raw samples', async () => {
    const kv = new MemoryFftKv();
    const samples = new Int16Array([0, 100, -100, 200, -200, 300, -300, 400]);
    const f = file(new Uint8Array(samples.buffer), 'capture.bin');
    const raw = { sampleType: 'int16' as const, byteOrder: 'le' as const, offset: 0, channels: 1, interval: 1e-6, scale: 0.5 };
    const w = await rememberFile(kv, meta('r1', 'capture.bin'), f, { fix: { raw } });
    assert.ok(w.ok);
    const back = await loadRecentFile(kv, 'r1');
    assert.ok(back.ok);
    if (!back.ok) return;
    assert.deepEqual(back.value.fix, { raw });
    const ds = await openUnit({ file: back.value.file }, 'r2', undefined, back.value.fix);
    assert.equal(ds.rows, 8);
    const y = ds.data[ds.defaultSigACol];
    assert.deepEqual(Array.from(y), Array.from(samples, (v) => v * 0.5));
    // A bad fix given to rememberFile is not kept (checked as on the way back).
    await rememberFile(kv, meta('r3', 'capture.bin'), file(new Uint8Array(4), 'other.bin'), { fix: { raw: { ...raw, offset: 99 } } });
    assert.equal((kv.stores.files.get('r3') as { fix?: unknown }).fix, undefined);
  });

  it('thumbnails are set later; forget and Clear all go over both stores and spare `keep`', async () => {
    const kv = new MemoryFftKv();
    await saveDataset(kv, v1Dataset('x'));
    await saveDataset(kv, v1Dataset('orphan'));
    await rememberFile(kv, meta('x'), file('1,2\n', 'x.csv'), { now: 1 });
    assert.deepEqual([...kv.stores.datasets.keys()], ['x'], 'samples no entry or session names are collected');
    await saveDataset(kv, v1Dataset('y'));
    await rememberFile(kv, meta('y'), file('3,4\n', 'y.csv'), { now: 2 });
    assert.deepEqual([...kv.stores.datasets.keys()].sort(), ['x', 'y'], "an entry's samples stay");
    assert.equal(await setRecentThumb(kv, 'x', new Uint8Array([1, 2, 3])), true);
    assert.equal(await setRecentThumb(kv, 'x', new Uint8Array(129)), false, 'over 128 bytes');
    assert.equal(await setRecentThumb(kv, 'gone', new Uint8Array([1])), false);
    assert.deepEqual(Array.from((await loadRecentFiles(kv)).entries.find((e) => e.id === 'x')?.thumb ?? []), [1, 2, 3]);
    const left = await forgetRecent(kv, 'y', new Set(['y']));
    assert.deepEqual(left.map((e) => e.id), ['x']);
    assert.ok(kv.stores.files.has('y') && kv.stores.datasets.has('y'), 'the session still holds y');
    assert.deepEqual(await collectStored(kv), { datasets: ['y'], files: ['y'] });
    await rememberFile(kv, meta('z'), file('5,6\n', 'z.csv'), { now: 3 });
    const gone = await clearRecent(kv, new Set(['z']));
    assert.deepEqual(gone, { datasets: ['x'], files: ['x'] });
    assert.deepEqual((await loadRecentFiles(kv)).entries, []);
    assert.deepEqual([...kv.stores.files.keys()], ['z']);
  });
});

describe('X1a: the bounds and a full storage', () => {
  it('12 entries, 256 MiB of file bytes newest first, a single file over 256 MiB not kept', async () => {
    const kv = new MemoryFftKv();
    for (let i = 0; i < 13; i++) await rememberFile(kv, meta(`f${i}`), sized(`f${i}.csv`, 10, i), { now: i });
    const { entries } = await loadRecentFiles(kv);
    assert.equal(entries.length, RECENT_LIMITS.entries);
    assert.equal(entries[0].id, 'f12');
    assert.ok(!entries.some((e) => e.id === 'f0'));
    assert.ok(!kv.stores.files.has('f0') && kv.stores.files.size === 12, "the dropped entry's file is deleted");

    const big = new MemoryFftKv();
    await rememberFile(big, meta('a'), sized('a.wav', 100 * MiB), { now: 1 });
    await rememberFile(big, meta('b'), sized('b.wav', 100 * MiB), { now: 2 });
    const c = await rememberFile(big, meta('c'), sized('c.wav', 56 * MiB), { companion: sized('c.log', 1), now: 3 });
    assert.deepEqual(c.ok && c.entries.map((e) => e.id), ['c', 'b'], '100 + 100 + 56 MiB + 1 byte is over 256 MiB');
    const exact = await rememberFile(big, meta('d'), sized('d.wav', 256 * MiB), { now: 4 });
    assert.deepEqual(exact.ok && exact.entries.map((e) => e.id), ['d']);
    const over = await rememberFile(big, meta('e'), sized('e.wav', 256 * MiB + 1), { now: 5 });
    assert.deepEqual(over, { ok: false, reason: 'fft-not-kept', entries: exact.ok ? exact.entries : [] });
    assert.ok(!big.stores.files.has('e'));
  });

  it('a quota error drops the oldest and tries once more, then reports fft-storage-full', async () => {
    const kv = new QuotaKv(1000);
    await rememberFile(kv, meta('a'), sized('a.bin', 400), { now: 1 });
    await rememberFile(kv, meta('b'), sized('b.bin', 400), { now: 2 });
    const c = await rememberFile(kv, meta('c'), sized('c.bin', 400), { now: 3 });
    assert.deepEqual(c.ok && c.entries.map((e) => e.id), ['c', 'b']);
    assert.deepEqual([...kv.stores.files.keys()].sort(), ['b', 'c']);
    const d = await rememberFile(kv, meta('d'), sized('d.bin', 900), { now: 4 });
    assert.equal(d.ok, false);
    assert.equal(d.ok === false && d.reason, 'fft-storage-full');
    assert.deepEqual(d.entries.map((e) => e.id), ['c']);
    assert.deepEqual((await loadRecentFiles(kv)).entries.map((e) => e.id), ['c']);
    assert.ok(!kv.stores.files.has('d'));
    // With nothing older to drop, the first quota error is the answer.
    const solo = new QuotaKv(10);
    const s = await rememberFile(solo, meta('s'), sized('s.bin', 20), { now: 1 });
    assert.equal(s.ok === false && s.reason, 'fft-storage-full');
    // Other errors are not taken for a full storage.
    const broken = new MemoryFftKv();
    broken.put = async () => {
      throw new Error('disk');
    };
    await assert.rejects(rememberFile(broken, meta('x'), sized('x.bin', 1)), /disk/);
  });
});

describe('X1a: hostile records are skipped and named', () => {
  it('list entries: wrong types, __proto__, size over bytes, bad thumbs, huge names, repeats', async () => {
    const kv = new MemoryFftKv();
    const proto = JSON.parse(JSON.stringify(goodEntry('p')).replace('{', '{"__proto__":{"polluted":1},'));
    await kv.put(RECENT, 'list', listOf([
      goodEntry('ok'),
      goodEntry('rows', { rows: '10' }),
      proto,
      goodEntry('size', { size: 31 }),
      goodEntry('thumb', { thumb: [1, 2] }),
      goodEntry('thumb2', { thumb: new Uint8Array(200) }),
      goodEntry('name', { name: 'x'.repeat(10_000) }),
      goodEntry('ok', { fileKey: 'other' }),
      goodEntry('dupkey', { fileKey: 'ok' }),
      goodEntry('fs', { fs: -1 }),
      goodEntry('ch', { channels: 0 }),
      goodEntry('key', { fileKey: '' }),
      'text',
      null,
    ]));
    const r = await loadRecentFiles(kv);
    assert.deepEqual(r.entries.map((e) => e.id), ['ok', 'p']);
    assert.equal(({} as Record<string, unknown>).polluted, undefined);
    assert.equal((r.entries[1] as unknown as Record<string, unknown>).polluted, undefined);
    assert.deepEqual(r.problems, ['recent[1]', 'recent[3]', 'recent[4]', 'recent[5]', 'recent[6]', 'recent[7]', 'recent[8]', 'recent[9]', 'recent[10]', 'recent[11]', 'recent[12]', 'recent[13]']);
    await kv.put(RECENT, 'list', listOf([], 3));
    assert.deepEqual((await loadRecentFiles(kv)).problems, ['recent: version']);
    await kv.put(RECENT, 'list', [goodEntry('a')]);
    assert.deepEqual((await loadRecentFiles(kv)).problems, ['recent: format']);
  });

  it('file records: non-Blob, size mismatch, huge names, bad fixes, companions, an inherited format', async () => {
    const blob = new Blob(['abc']);
    const good = { format: FILE_FORMAT, v: 1, name: 'a.csv', size: 3, lastModified: 1, blob };
    assert.ok(checkStoredFile(good).ok);
    const reason = (r: Record<string, unknown>) => {
      const c = checkStoredFile(structuredClone(r));
      return c.ok === false ? c.reason : 'ok';
    };
    assert.equal(reason({ ...good, blob: new Uint8Array(3) }), 'blob');
    assert.equal(reason({ ...good, blob: 'abc' }), 'blob');
    assert.equal(reason({ ...good, size: 4 }), 'blob');
    assert.equal(reason({ ...good, size: -1 }), 'size');
    assert.equal(reason({ ...good, name: 'n'.repeat(RECENT_LIMITS.fileName + 1) }), 'name');
    assert.equal(reason({ ...good, name: '' }), 'name');
    assert.equal(reason({ ...good, name: 7 }), 'name');
    assert.equal(reason({ ...good, v: 2 }), 'version');
    assert.equal(reason({ ...good, fix: { delimiter: '|' } }), 'fix');
    assert.equal(reason({ ...good, fix: { raw: { sampleType: 'int16', byteOrder: 'le', offset: 3, channels: 1, interval: 1, scale: 1 } } }), 'fix');
    assert.equal(reason({ ...good, fix: [] }), 'fix');
    assert.equal(reason({ ...good, companion: { name: 'b', blob: 'x' } }), 'companion');
    assert.equal(reason({ ...good, companion: { name: 'b', blob: new Blob(['x']) } }), 'ok');
    assert.equal(reason({ ...good, pasted: 'yes' }), 'pasted');
    const inherited = Object.assign(Object.create({ format: FILE_FORMAT, v: 1 }), { name: 'a.csv', size: 3, lastModified: 1, blob });
    assert.equal(reason(inherited), 'format', 'a structured clone keeps own fields only');
    const named = checkStoredFile({ ...good, name: 'a\u0000b.csv', fix: { decimalComma: true, extra: 1 } });
    assert.ok(named.ok);
    assert.deepEqual(named.ok && [named.value.name, named.value.fix], ['a b.csv', { decimalComma: true }]);
  });

  it('a recent file whose record is bad or gone is named, not opened', async () => {
    const kv = new MemoryFftKv();
    await rememberFile(kv, meta('a'), file('1,2\n', 'a.csv'), { now: 1 });
    await kv.put(FILES, 'a', { ...(kv.stores.files.get('a') as object), size: 99 });
    assert.deepEqual(await loadRecentFile(kv, 'a'), { ok: false, reason: 'blob' }, 'the record says 99 bytes, its Blob has 4');
    await kv.put(FILES, 'a', { format: FILE_FORMAT, v: 1, name: 'a.csv', size: 4, lastModified: 1, blob: new Blob(['1,2\n']) });
    const entries = (await loadRecentFiles(kv)).entries;
    await kv.put(RECENT, 'list', listOf([{ ...entries[0], size: 3, bytes: 3 }]));
    assert.deepEqual(await loadRecentFile(kv, 'a'), { ok: false, reason: 'size' }, 'the entry and its file disagree');
    await kv.delete(FILES, 'a');
    assert.deepEqual(await loadRecentFile(kv, 'a'), { ok: false, reason: 'missing' });
    assert.deepEqual(await loadRecentFile(kv, 'nope'), { ok: false, reason: 'missing' });
  });
});

describe('X1a: ReadFix.raw through the worker\'s read check', () => {
  const f = new File([new Uint8Array(64)], 'x.bin');
  const raw = { sampleType: 'float32', byteOrder: 'be', offset: 8, channels: 2, interval: 1e-3, scale: 2, offsetValue: -1 };
  const req = (fix: unknown) => checkRequest({ t: 'read', req: 1, key: 2, id: 'd', name: 'x.bin', file: f, companion: null, fix });

  it('is checked with the readers\' rawOptionsProblem against the file size, unknown fields left out', () => {
    const ok = req({ raw: { ...raw, extra: 'dropped' }, decimalComma: true });
    assert.ok(ok && ok.t === 'read');
    assert.deepEqual(ok && ok.t === 'read' && ok.fix, { decimalComma: true, raw });
    const { offsetValue: _drop, ...noOffset } = raw;
    assert.deepEqual(checkReadFix({ raw: { ...raw, offsetValue: undefined } }, 64), { raw: noOffset });
    for (const bad of [
      { offset: 64 },
      { offset: -1 },
      { offset: 1.5 },
      { channels: 0 },
      { channels: 5000 },
      { sampleType: 'int64' },
      { byteOrder: 'middle' },
      { interval: 0 },
      { scale: Number.NaN },
      { scale: '2' },
      { offsetValue: Infinity },
    ])
      assert.equal(req({ raw: { ...raw, ...bad } }), null, JSON.stringify(bad));
    assert.equal(req({ raw: [] }), null);
    assert.equal(req({ raw: 'int16' }), null);
    assert.equal(req({ delimiter: '|' }), null);
    assert.equal(req(null), null);
    assert.ok(req({}));
  });

  it('an unknown binary file offers "Read as raw samples" apart from the one-press fixes', async () => {
    const bytes = new Uint8Array(4096).map((_, i) => (i * 131 + 7) & 0xff);
    let problem: ReturnType<typeof readProblem> | null = null;
    try {
      await openFile(new File([bytes], 'mystery.xyz'), 'm'); // .bin would be taken for an R&S RTB data file
    } catch (err) {
      problem = readProblem(err, 'mystery.xyz');
    }
    assert.ok(problem, 'an unknown binary file is refused');
    assert.equal(problem?.raw, true);
    assert.deepEqual(problem?.fixes, []);
    assert.ok(problem?.params.rawType, 'with the form\'s first guess');
  });
});

describe('X1a: thumbnails', () => {
  it('peak-hold columns in at most 128 bytes, deterministic, NaN and ±∞ handled', () => {
    const n = 4097;
    const s = new Float64Array(n).map((_, i) => -120 + ((i * 7919) % 13) * 0.5);
    s[1234] = -3; // a tone one bin wide
    s[10] = Number.NaN;
    s[11] = Infinity;
    s[12] = -Infinity;
    const t = spectrumThumb(s);
    assert.equal(t.length, THUMB_COLUMNS);
    assert.deepEqual(spectrumThumb(s), t);
    const col = Math.floor((1234 * THUMB_COLUMNS) / n);
    assert.equal(t[col], 255);
    assert.equal(Math.max(...Array.from(t).filter((_, i) => i !== col)) < 80, true, 'the floor sits low');
    assert.equal(spectrumThumb(new Float64Array(5).fill(-50)).length, 5, 'fewer bins than columns');
    assert.deepEqual(Array.from(spectrumThumb([Number.NaN, -Infinity])), []);
    assert.deepEqual(Array.from(spectrumThumb([])), []);
    const flat = spectrumThumb(new Float64Array(300).fill(-40));
    assert.ok(flat.every((v) => v === 255), 'a flat spectrum is all top (floor 20 dB below)');
    const wide = new Float64Array(256).fill(-300);
    wide[0] = 0;
    assert.equal(spectrumThumb(wide)[1], 0, 'more than 160 dB below the top is the bottom');
    assert.equal(thumbSeries({ dbfs: s, dbv: wide, pfs: 1 }), s);
    assert.equal(thumbSeries({ dbfs: s, dbv: wide, pfs: null }), wide);
  });

  it('thumbPath draws the columns in the box', () => {
    assert.equal(thumbPath(new Uint8Array([0, 255, 51]), 30, 10), 'M5 10L15 0L25 8');
    assert.equal(thumbPath(new Uint8Array([255]), 20, 4), 'M0 0L20 0');
    assert.equal(thumbPath(new Uint8Array(0), 20, 4), '');
    assert.equal(thumbPath(new Uint8Array([1]), 0, 4), '');
    const d = thumbPath(spectrumThumb(new Float64Array(1000).map((_, i) => -i / 10)), 128, 32);
    assert.equal(d.split('L').length, THUMB_COLUMNS);
    assert.ok(d.length < 2000);
  });
});
