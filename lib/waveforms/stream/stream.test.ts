// Step P4a of docs/plotter/plan.md: the streaming readers equal the whole-file readers on every harness fixture
// (generated and real, when present) at 64-bit, 32-bit and Auto; on small and synthetic files with chunk boundaries
// everywhere (1-byte and random chunks); a cancelled load stops, frees what it read and keeps nothing; progress
// only grows; the messy CSV's broken line is reported at line 1042, column 3, and loads with the fix; a cap passed
// mid-stream gives the limit error; the pyramid built while reading equals one built after.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { fromWaveformDataset, type PlotDataset } from '../../plotter/data/dataset';
import type { PrecisionSetting } from '../../plotter/data/precision';
import { buildPyramid, cachedPyramid, getPyramid } from '../../plotter/data/pyramid';
import { loadDataset, type LoadProgress } from '../../plotter/worker/load';
import { setReaderPrecision, WaveformLimitError, withWaveformLimits } from '../limits';
import { parseNpyBuffer, parseNpzBufferAsync, parseWavBuffer, parseWaveformText } from '../loaders';
import { parseSpiceRawBuffer } from '../spiceRaw';
import type { WaveformDataset } from '../types';
import { parseVcdText } from '../vcd';
import { ColumnSink } from './columns';
import { ImportLineError, LoadCancelledError } from './index';

const OUT = join(process.cwd(), 'scripts', 'harness', 'plotter', 'fixtures', 'out');

function ab(u8: Uint8Array): ArrayBuffer {
  return u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength) as ArrayBuffer;
}

/** The data core's whole-file read before P4a (load.ts `read`), then the conversion. */
async function whole(name: string, bytes: Uint8Array, precision: PrecisionSetting, opts: { decimalComma?: boolean } = {}): Promise<PlotDataset> {
  const before = setReaderPrecision(precision);
  try {
    const data = ab(bytes);
    const lower = name.toLowerCase();
    let ds: WaveformDataset;
    if (lower.endsWith('.raw')) ds = parseSpiceRawBuffer(data, name, undefined);
    else if (lower.endsWith('.npy')) ds = parseNpyBuffer(data, name, {});
    else if (lower.endsWith('.npz')) ds = await parseNpzBufferAsync(data, name, {});
    else if (lower.endsWith('.wav')) ds = parseWavBuffer(data, name, {});
    else {
      const text = new TextDecoder().decode(data);
      ds = lower.endsWith('.vcd') ? parseVcdText(text, name, undefined) : parseWaveformText(text, name, opts);
    }
    return fromWaveformDataset(ds, { precision, filename: name, bytes: bytes.length });
  } finally {
    setReaderPrecision(before);
  }
}

/**
 * Ids end in four random characters (`makeWaveformId`): compare without them. The source record (O1c: reader and
 * header fields) is the streaming readers' own; the whole-file readers keep none, so only format, name and size count.
 */
function norm(pd: PlotDataset): PlotDataset {
  const strip = (id: string) => id.replace(/_[0-9a-z]{0,4}$/, '');
  const { format, filename, bytes } = pd.source;
  const source = { format, ...(filename !== undefined ? { filename } : {}), ...(bytes !== undefined ? { bytes } : {}) };
  return { ...pd, id: strip(pd.id), source, channels: pd.channels.map((c) => ({ ...c, id: strip(c.id) })) };
}

async function outcome<T>(f: () => Promise<T>): Promise<{ ok: T } | { err: string }> {
  try {
    return { ok: await f() };
  } catch (e) {
    return { err: `${(e as Error).name}: ${(e as Error).message}` };
  }
}

async function same(name: string, bytes: Uint8Array, precision: PrecisionSetting, chunkBytes?: number | (() => number)): Promise<string> {
  const a = await outcome(() => whole(name, bytes, precision));
  const b = await outcome(() => loadDataset({ name, data: ab(bytes), precision }, { chunkBytes }));
  if ('err' in a || 'err' in b) {
    assert.equal('err' in b ? b.err : 'loaded', 'err' in a ? a.err : 'loaded', `${name} ${precision}`);
    return 'error';
  }
  assert.deepStrictEqual(norm(b.ok), norm(a.ok), `${name} at ${precision}`);
  return `${a.ok.channels.length} ch × ${a.ok.time.kind === 'uniform' ? a.ok.time.n : a.ok.time.values.length}, ${a.ok.precision}`;
}

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function fixtureFiles(): string[] {
  if (!existsSync(OUT)) return [];
  const top = readdirSync(OUT).filter((n) => /^gen-.*\.(csv|raw|wav|vcd|npz|npy)$/.test(n)).map((n) => join(OUT, n));
  const realDir = join(OUT, 'real');
  const real = existsSync(realDir) ? readdirSync(realDir).filter((n) => /\.(csv|raw|wav|npy|npz|json|vcd|s\dp)$/i.test(n)).map((n) => join(realDir, n)) : [];
  return [...top, ...real];
}

test('streaming equals whole-file on every fixture at 64-bit, 32-bit and Auto', async (t) => {
  const files = fixtureFiles();
  if (files.length === 0) {
    t.skip('fixtures missing: run npm run fixtures in scripts/harness/plotter');
    return;
  }
  const r = rng(7);
  for (const path of files) {
    const name = path.split(/[\\/]/).pop() as string;
    const bytes = readFileSync(path);
    const small = statSync(path).size <= 20 << 20;
    for (const p of ['f64', 'f32', 'auto'] as PrecisionSetting[]) {
      if (p === 'auto' && !small) continue;
      const chunk = small ? () => 1 + Math.floor(r() * 9000) : undefined;
      t.diagnostic(`${name} ${p}: ${await same(name, bytes, p, chunk)}`);
    }
  }
});

function enc(s: string): Uint8Array {
  return new TextEncoder().encode(s);
}

function npy(descr: string, shape: number[], fortran: boolean, values: number[], put: (v: DataView, o: number, x: number) => void, size: number): Uint8Array {
  let h = `{'descr': '${descr}', 'fortran_order': ${fortran ? 'True' : 'False'}, 'shape': (${shape.join(', ')}${shape.length === 1 ? ',' : ''}), }`;
  while ((10 + h.length + 1) % 64 !== 0) h += ' ';
  h += '\n';
  const out = new Uint8Array(10 + h.length + values.length * size);
  out.set([0x93, 78, 85, 77, 80, 89, 1, 0, h.length & 255, h.length >> 8]);
  out.set(enc(h), 10);
  const v = new DataView(out.buffer, 10 + h.length);
  values.forEach((x, i) => put(v, i * size, x));
  return out;
}

function wav(bits: number, format: number, channels: number, frames: number, val: (f: number, c: number) => number): Uint8Array {
  const bps = bits / 8;
  const data = frames * channels * bps;
  const b = new Uint8Array(44 + 10 + data);
  const v = new DataView(b.buffer);
  b.set(enc('RIFF'), 0);
  v.setUint32(4, b.length - 8, true);
  b.set(enc('WAVEfmt '), 8);
  v.setUint32(16, 16, true);
  v.setUint16(20, format, true);
  v.setUint16(22, channels, true);
  v.setUint32(24, 48000, true);
  v.setUint32(28, 48000 * channels * bps, true);
  v.setUint16(32, channels * bps, true);
  v.setUint16(34, bits, true);
  b.set(enc('LIST'), 36);
  v.setUint32(40, 2, true);
  b.set(enc('data'), 46);
  v.setUint32(50, data, true);
  let o = 54;
  for (let f = 0; f < frames; f++) {
    for (let c = 0; c < channels; c++, o += bps) {
      const x = val(f, c);
      if (format === 3 && bits === 32) v.setFloat32(o, x, true);
      else if (format === 3) v.setFloat64(o, x, true);
      else if (bits === 8) v.setUint8(o, Math.round(x * 127) + 128);
      else if (bits === 16) v.setInt16(o, Math.round(x * 32767), true);
      else if (bits === 24) {
        const i = Math.round(x * 8388607);
        v.setUint8(o, i & 255);
        v.setUint8(o + 1, (i >> 8) & 255);
        v.setInt8(o + 2, i >> 16);
      } else v.setInt32(o, Math.round(x * 2147483647), true);
    }
  }
  return b;
}

const SYNTHETIC: [string, Uint8Array][] = [
  ['bom-crlf-quotes.csv', enc('﻿# a comment\r\n"Time [µs]","V(Ω) [V]",I [mA]\r\n\r\n0,"1.5",2\r\n1e-3,2.5,3\r\n// note\r\n2e-3,x,4\r\n3e-3,7\r\nabc,def,ghi\r\n4e-3,1u,2meg\r\n5e-3,"6",7')],
  ['semicolon-comma.csv', enc('t;a;b\n0,1;1,5;2,25\n0,2;1.000,5;-3,5e-3\n0,3;;4\n0,4;5;6\n')],
  ['ws-noheader.txt', enc('0 1 2\n1   2\t3\n2 3 4\n\n3 4 5\n4 5\n5 6 7')],
  ['single.csv', enc('v\n1\n2\n3\n4\n5\n')],
  ['tab.tsv', enc('freq [Hz]\tmag [dB]\n1\t-3\n10\t-6\n100\t-9\n1000\t-12\n')],
  ['empty.csv', enc('')],
  ['one-line.csv', enc('a,b\n')],
  ['small.vcd', enc('$timescale 1 ns $end\n$scope module tb $end\n$var wire 1 ! clk $end\n$var wire 4 " bus [3:0] $end\n$upscope $end\n$enddefinitions $end\n#0\n$dumpvars\n0!\nb0000 "\n$end\n#5\n1!\n#10 0! b1010 "\n#15\n1!\nr1.5 "\n#20\n0!\n')],
  ['noend.vcd', enc('$timescale 1 ns $end\n$var wire 1 ! clk $end\n#0\n1!\n')],
  ['s16.wav', wav(16, 1, 2, 300, (f, c) => Math.sin(f / (7 + c)) * 0.9)],
  ['s24.wav', wav(24, 1, 1, 257, (f) => Math.cos(f / 5) * 0.8)],
  ['u8.wav', wav(8, 1, 3, 101, (f, c) => ((f * (c + 1)) % 50) / 60)],
  ['f64.wav', wav(64, 3, 1, 99, (f) => Math.sin(f) * 1e-3)],
  ['s32.wav', wav(32, 1, 2, 64, (f, c) => (f - 32) / (40 + c))],
  ['c-f4.npy', npy('<f4', [50, 3], false, Array.from({ length: 150 }, (_, i) => Math.sin(i) * 3), (v, o, x) => v.setFloat32(o, x, true), 4)],
  ['f-i2.npy', npy('<i2', [40, 2], true, Array.from({ length: 80 }, (_, i) => (i * 37) % 2000 - 1000), (v, o, x) => v.setInt16(o, x, true), 2)],
  ['be-f8.npy', npy('>f8', [33], false, Array.from({ length: 33 }, (_, i) => i / 3), (v, o, x) => v.setFloat64(o, x, false), 8)],
];

test('chunk boundaries everywhere: 1-byte and random chunks on small files', async (t) => {
  const r = rng(11);
  const small = fixtureFiles().filter((p) => statSync(p).size <= 300 << 10);
  const cases: [string, Uint8Array][] = [...SYNTHETIC, ...small.map((p) => [p.split(/[\\/]/).pop() as string, readFileSync(p)] as [string, Uint8Array])];
  for (const [name, bytes] of cases) {
    const runs: (number | (() => number))[] = [() => 1 + Math.floor(r() * 64), () => 1 + Math.floor(r() * 3000)];
    if (bytes.length <= 64 << 10) runs.unshift(1);
    for (const chunk of runs) for (const p of ['f64', 'f32'] as PrecisionSetting[]) await same(name, bytes, p, chunk);
    t.diagnostic(`${name}: ${await same(name, bytes, 'auto', 5)}`);
  }
});

/** A large CSV made here, so cancel and caps do not need the fixtures. */
function bigCsv(rows: number): Uint8Array {
  const lines = ['t,a,b'];
  for (let i = 0; i < rows; i++) lines.push(`${i * 1e-6},${Math.sin(i / 100).toFixed(6)},${(i % 1000) / 7}`);
  return enc(`${lines.join('\n')}\n`);
}

function gc(): () => void {
  setFlagsFromString('--expose-gc');
  return runInNewContext('gc') as () => void;
}

test('cancel mid-load stops at once and keeps nothing', async () => {
  const collect = gc();
  const data = ab(bigCsv(400_000));
  collect();
  const base = process.memoryUsage().arrayBuffers;
  const signal = { aborted: false };
  const refs: WeakRef<object>[] = [];
  let progresses = 0;
  let after = 0;
  const pause = () => new Promise<void>((res) => setImmediate(res));
  const err = await outcome(() =>
    loadDataset(
      { name: 'big.csv', data, precision: 'f64' },
      {
        signal,
        pause,
        chunkBytes: 64 << 10,
        budgetMs: 1,
        onRows: (cols, pyr) => {
          for (const c of cols.channels) refs.push(new WeakRef(c));
          for (const b of pyr) if (b) refs.push(new WeakRef(b.pyramid));
        },
        onProgress: () => {
          if (signal.aborted) after++;
          if (++progresses === 3) signal.aborted = true;
        },
      }
    )
  );
  assert.ok('err' in err && err.err.startsWith('LoadCancelledError'), JSON.stringify(err));
  assert.ok(after <= 1, `progress after the cancel: ${after}`);
  assert.ok(refs.length > 0);
  for (let k = 0; k < 5; k++) {
    await new Promise((res) => setImmediate(res));
    collect();
  }
  assert.equal(refs.filter((w) => w.deref() !== undefined).length, 0, 'arrays or pyramids still referenced after cancel');
  const grown = process.memoryUsage().arrayBuffers - base;
  assert.ok(grown < 4 << 20, `array buffers grew by ${grown} bytes`);
  assert.ok(new LoadCancelledError() instanceof Error);
});

test('progress only grows; the pyramid built while reading equals one built after', async () => {
  const data = ab(bigCsv(300_000));
  const seen: LoadProgress[] = [];
  const pd = await loadDataset({ name: 'big.csv', data, precision: 'auto' }, { chunkBytes: 32 << 10, budgetMs: 0.5, onProgress: (p) => seen.push(p) });
  assert.ok(seen.length > 10);
  for (let i = 1; i < seen.length; i++) {
    assert.ok(seen[i].bytes >= seen[i - 1].bytes && seen[i].rows >= seen[i - 1].rows, `step ${i}`);
    assert.ok(seen[i].built >= 0 && seen[i].built <= 1);
  }
  assert.equal(seen[seen.length - 1].bytes, data.byteLength);
  assert.ok(seen.some((p) => p.built > 0.5 && p.rows < 300_000), 'the pyramid advances while the file arrives');
  for (const c of pd.channels) {
    const p = cachedPyramid(c.values);
    assert.ok(p && p.built > 0 && p.n === c.values.length, 'the pyramid is handed on');
    assert.deepStrictEqual(getPyramid(c.values).levels, buildPyramid(c.values).levels);
  }
  // 32-bit columns built while reading go through the same rebase.
  const pd32 = await loadDataset({ name: 'big.csv', data, precision: 'f32' }, { chunkBytes: 32 << 10, budgetMs: 0.5 });
  for (const c of pd32.channels) {
    assert.ok(c.values instanceof Float32Array);
    assert.deepStrictEqual(getPyramid(c.values).levels, buildPyramid(c.values).levels);
  }
});

test('gen-csv-messy: line 1042, column 3, and loads with the fixes', async (t) => {
  const path = join(OUT, 'gen-csv-messy.csv');
  if (!existsSync(path)) {
    t.skip('fixture missing');
    return;
  }
  const bytes = readFileSync(path);
  const e = await outcome(() => loadDataset({ name: 'gen-csv-messy.csv', data: ab(bytes), precision: 'auto', badLines: 'error' }, { chunkBytes: 4096 }));
  assert.ok('err' in e);
  let issue: ImportLineError | null = null;
  try {
    await loadDataset({ name: 'gen-csv-messy.csv', data: ab(bytes), precision: 'auto', badLines: 'error' });
  } catch (err) {
    issue = err as ImportLineError;
  }
  assert.ok(issue instanceof ImportLineError);
  assert.equal(issue.code, 'importLine');
  assert.equal(issue.issue.line, 1042);
  assert.equal(issue.issue.column, 3);
  assert.equal(issue.issue.excerpt, '#REF!');
  assert.equal(issue.issue.problem, 'columns');
  assert.ok(issue.issue.fixes.includes('skip-bad-lines'));
  assert.equal(issue.params.line, '1042');
  t.diagnostic(issue.message);
  // Without decimal commas every value is unreadable: the first data line says so and offers the fix.
  let dc: ImportLineError | null = null;
  try {
    await loadDataset({ name: 'gen-csv-messy.csv', data: ab(bytes), precision: 'auto', badLines: 'error', decimalComma: false });
  } catch (err) {
    dc = err as ImportLineError;
  }
  assert.ok(dc instanceof ImportLineError);
  assert.equal(dc.issue.line, 2);
  assert.equal(dc.issue.column, 2);
  assert.ok(dc.issue.decimalComma && dc.issue.fixes[0] === 'decimal-comma', JSON.stringify(dc.issue));
  t.diagnostic(dc.message);
  // With the fixes (decimal commas, semicolons, skip the bad line) it loads, equal to the whole-file reader.
  const skipped: number[] = [];
  const pd = await loadDataset(
    { name: 'gen-csv-messy.csv', data: ab(bytes), precision: 'auto', badLines: 'skip', decimalComma: true, delimiter: ';' },
    { onSkipped: (s) => skipped.push(s.malformed, s.first?.line ?? 0) }
  );
  assert.deepStrictEqual(skipped, [1, 1042]);
  assert.deepStrictEqual(norm(pd), norm(await whole('gen-csv-messy.csv', bytes, 'auto', { decimalComma: true })));
  assert.equal(pd.channels[0].values.length, 4999);
});

test('caps passed mid-stream give the limit error', async () => {
  const data = ab(bigCsv(200_000));
  for (const [patch, code] of [
    [{ maxRows: 100_000 }, 'rows'],
    [{ maxArrayBytes: 2_000_000 }, 'values'],
    [{ maxChannels: 2 }, 'channels'],
  ] as const) {
    let rows = 0;
    const r = await withWaveformLimits(patch, () =>
      outcome(() => loadDataset({ name: 'big.csv', data, precision: 'f64' }, { chunkBytes: 64 << 10, onProgress: (p) => (rows = p.rows) }))
    );
    assert.ok('err' in r && r.err.startsWith('WaveformLimitError'), `${code}: ${JSON.stringify(r)}`);
    if (code !== 'channels') assert.ok(rows > 0, `${code}: refused only after rows arrived`);
  }
  // Binary formats check before they allocate.
  const w = wav(16, 1, 2, 5000, (f) => Math.sin(f));
  const r = await withWaveformLimits({ maxRows: 4000 }, () => outcome(() => loadDataset({ name: 'a.wav', data: ab(w), precision: 'f64' })));
  assert.ok('err' in r && r.err.includes(new WaveformLimitError('rows', { limit: '4,000' }).message), JSON.stringify(r));
});

test('Auto turns 32-bit at the growth past 20M rows, keeping what was read', () => {
  const s = new ColumnSink(1, 'auto', 100_000_000);
  assert.equal(s.f32, false);
  assert.equal(s.capacity, 20_000_000, 'an estimate past 20M rows starts 64-bit at 20M');
  s.x[5] = 5;
  s.channels[0][5] = 0.1;
  s.channels[0][19_999_999] = 1 / 3;
  s.rows = 20_000_000;
  s.reserve(20_000_000);
  assert.equal(s.f32, false, 'still 64-bit at 20M rows exactly');
  s.reserve(20_000_001);
  assert.ok(s.f32 && s.channels[0] instanceof Float32Array && s.capacity > 20_000_000);
  assert.equal(s.x[5], 5);
  assert.equal(s.channels[0][5], Math.fround(0.1));
  assert.equal(s.channels[0][19_999_999], Math.fround(1 / 3));
});
