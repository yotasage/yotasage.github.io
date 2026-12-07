// Step N1b-6 of docs/plotter/plan.md: the MATLAB v5 `.mat` reader. Files written here element by element in both
// byte orders, compressed and not: a time vector, every integer class, small elements, complex values, structs and
// cells with their names, `fs` as the rate, units from text variables, scalars into the info fields, refusals of
// files with nothing to plot, and hostile sizes and decompression bombs stopping with a FormatError or a limit error.
// The harness (check-mat5.mjs) compares the synthetic set, scipy's test files and MATLAB's own files with scipy.
import assert from 'node:assert/strict';
import test from 'node:test';
import { zlibSync } from 'fflate';
import { FormatError } from '../detect';
import { WaveformLimitError } from '../limits';
import { byteSource, streamWaveform } from './index';

type Store = 'f64' | 'f32' | 'i8' | 'u8' | 'i16' | 'u16' | 'i32' | 'u32' | 'i64' | 'u64';
const MI: Record<Store, [number, number]> = { i8: [1, 1], u8: [2, 1], i16: [3, 2], u16: [4, 2], i32: [5, 4], u32: [6, 4], f32: [7, 4], f64: [9, 8], i64: [12, 8], u64: [13, 8] };
const CLS: Record<string, number> = { cell: 1, struct: 2, char: 4, sparse: 5, double: 6, single: 7, int8: 8, uint8: 9, int16: 10, uint16: 11, int32: 12, uint32: 13, int64: 14, uint64: 15 };

class W {
  constructor(readonly le: boolean) {}
  u32(v: number): Uint8Array {
    const b = new Uint8Array(4);
    new DataView(b.buffer).setUint32(0, v >>> 0, this.le);
    return b;
  }
  el(type: number, data: Uint8Array, small = true): Uint8Array {
    if (small && data.length > 0 && data.length <= 4) {
      const b = new Uint8Array(8);
      b.set(this.u32((data.length << 16) | type));
      b.set(data, 4);
      return b;
    }
    const b = new Uint8Array(8 + Math.ceil(data.length / 8) * 8);
    b.set(this.u32(type));
    b.set(this.u32(data.length), 4);
    b.set(data, 8);
    return b;
  }
  vals(store: Store, v: readonly number[]): Uint8Array {
    const [, n] = MI[store];
    const b = new Uint8Array(v.length * n);
    const d = new DataView(b.buffer);
    v.forEach((x, i) => {
      const o = i * n;
      if (store === 'f64') d.setFloat64(o, x, this.le);
      else if (store === 'f32') d.setFloat32(o, x, this.le);
      else if (store === 'i8') d.setInt8(o, x);
      else if (store === 'u8') d.setUint8(o, x);
      else if (store === 'i16') d.setInt16(o, x, this.le);
      else if (store === 'u16') d.setUint16(o, x, this.le);
      else if (store === 'i32') d.setInt32(o, x, this.le);
      else if (store === 'u32') d.setUint32(o, x, this.le);
      else if (store === 'i64') d.setBigInt64(o, BigInt(x), this.le);
      else d.setBigUint64(o, BigInt(x), this.le);
    });
    return b;
  }
  head(cls: number, dims: number[], name: string, complex = false, logical = false): Uint8Array[] {
    const flags = new Uint8Array(8);
    flags.set(this.u32(cls | (complex ? 0x800 : 0) | (logical ? 0x200 : 0)));
    return [this.el(6, flags, false), this.el(5, this.vals('i32', dims)), this.el(1, new TextEncoder().encode(name))];
  }
  matrix(parts: Uint8Array[]): Uint8Array {
    return this.el(14, cat(parts), false);
  }
  num(name: string, dims: number[], v: number[], o: { cls?: string; store?: Store; imag?: number[]; logical?: boolean } = {}): Uint8Array {
    const store = o.store ?? 'f64';
    const parts = [...this.head(CLS[o.cls ?? 'double'], dims, name, !!o.imag, o.logical), this.el(MI[store][0], this.vals(store, v))];
    if (o.imag) parts.push(this.el(MI[store][0], this.vals(store, o.imag)));
    return this.matrix(parts);
  }
  chr(name: string, s: string): Uint8Array {
    return this.matrix([...this.head(CLS.char, [1, s.length], name), this.el(4, this.vals('u16', [...s].map((c) => c.charCodeAt(0))))]);
  }
  struct(name: string, fields: [string, Uint8Array][]): Uint8Array {
    const len = Math.max(...fields.map(([f]) => f.length)) + 1;
    const names = new Uint8Array(len * fields.length);
    fields.forEach(([f], i) => names.set(new TextEncoder().encode(f), i * len));
    return this.matrix([...this.head(CLS.struct, [1, 1], name), this.el(5, this.vals('i32', [len])), this.el(1, names), ...fields.map((f) => f[1])]);
  }
  cell(name: string, items: Uint8Array[]): Uint8Array {
    return this.matrix([...this.head(CLS.cell, [1, items.length], name), ...items]);
  }
  file(elements: Uint8Array[], compress = false): Uint8Array {
    const h = new Uint8Array(128).fill(0x20);
    h.set(new TextEncoder().encode('MATLAB 5.0 MAT-file, Platform: test, Created on: Mon Dec  7 2026'));
    h.fill(0, 116, 124);
    h.set(this.le ? [0x00, 0x01, 0x49, 0x4d] : [0x01, 0x00, 0x4d, 0x49], 124);
    const els = compress
      ? elements.map((e) => {
          const z = zlibSync(e);
          return cat([this.u32(15), this.u32(z.length), z]);
        })
      : elements;
    return cat([h, ...els]);
  }
}

function cat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let k = 0;
  for (const p of parts) {
    out.set(p, k);
    k += p.length;
  }
  return out;
}

const read = (b: Uint8Array, name = 'run.mat', precision: 'f64' | 'f32' = 'f64') => streamWaveform(byteSource(b), name, { precision }, { chunkBytes: 333 });
const N = 40;
const T = Array.from({ length: N }, (_, i) => i * 0.5e-3);
const V = Array.from({ length: N }, (_, i) => (i % 9) - 4);

test('vectors of every class in both byte orders, compressed and not, with t as X and units from text variables', async () => {
  for (const le of [true, false]) {
    for (const compress of [false, true]) {
      const w = new W(le);
      const big = [2 ** 53 - 1, -(2 ** 40) - 7, 0, 1].concat(V.slice(4));
      const els = [
        w.num('t', [N, 1], T),
        w.num('a8', [1, N], V, { cls: 'int8', store: 'i8' }),
        w.num('a16', [1, N], V.map((v) => v * 1000), { cls: 'int16', store: 'i16' }),
        w.num('au32', [1, N], V.map((v) => (v + 4) * 5e8), { cls: 'uint32', store: 'u32' }),
        w.num('a64', [1, N], big, { cls: 'int64', store: 'i64' }),
        w.num('asmall', [1, N], V, { store: 'i8' }),
        w.num('as', [1, N], V.map((v) => v / 3), { cls: 'single', store: 'f32' }),
        w.chr('a16_unit', 'mV'),
        w.num('gain', [1, 1], [0.125]),
      ];
      const { ds } = await read(w.file(els, compress));
      const tag = `${le ? 'le' : 'be'}${compress ? ' z' : ''}`;
      assert.deepEqual(Array.from(ds.x), T, tag);
      assert.equal(ds.xName, 'Time');
      assert.equal(ds.xUnit, 's');
      assert.deepEqual(ds.channels.map((c) => c.name), ['a8', 'a16', 'au32', 'a64', 'asmall', 'as'], tag);
      assert.deepEqual(Array.from(ds.channels[0].values), V);
      assert.deepEqual(Array.from(ds.channels[2].values), V.map((v) => (v + 4) * 5e8));
      assert.deepEqual(Array.from(ds.channels[3].values), big);
      assert.deepEqual(Array.from(ds.channels[5].values), V.map((v) => Math.fround(v / 3)));
      assert.equal(ds.channels[1].unit, 'mV');
      assert.equal(ds.format, 'mat5');
      const fields = Object.fromEntries(ds.sourceInfo!.fields.map((f) => [f.key, f.value]));
      assert.equal(fields.gain, '0.125');
      assert.equal(fields.a16_unit, 'mV');
      assert.match(fields.Header, /^MATLAB 5\.0 MAT-file, Platform: test/);
      assert.equal(ds.sourceInfo!.byteOrder, le ? 'little' : 'big');
    }
  }
});

test('structs, cells, complex values, logical, matrices and fs', async () => {
  const w = new W(true);
  const m = [...T, ...V];
  const { ds } = await read(
    w.file([
      w.struct('scope', [['ch1', w.num('', [1, N], V)], ['ch2', w.num('', [N, 1], V.map((v) => -v))], ['unit', w.chr('', 'A')], ['label', w.chr('', 'probe 2')]]),
      w.cell('c', [w.num('', [1, N], V), w.num('', [1, 3], [1, 2, 3])]),
      w.num('z', [1, N], V, { imag: T }),
      w.num('flag', [1, N], V.map((v) => (v > 0 ? 1 : 0)), { cls: 'uint8', store: 'u8', logical: true }),
      w.num('M', [N, 3], [...m, ...V]),
      w.num('fs', [1, 1], [1000]),
    ], true)
  );
  assert.equal(ds.xName, 'Time');
  assert.equal(ds.sampleRateHz, 1000);
  assert.equal(ds.x[3], 0.003);
  assert.deepEqual(ds.channels.map((c) => c.name), ['scope.ch1', 'scope.ch2', 'c{1}', 'real(z)', 'imag(z)', 'flag', 'M(:,1)', 'M(:,2)', 'M(:,3)']);
  assert.equal(ds.channels[0].unit, 'A');
  assert.deepEqual(Array.from(ds.channels[4].values), T);
  assert.equal(ds.channels[5].kind, 'digital');
  assert.equal(ds.channels[5].digital!.values.length > 1, true);
  assert.deepEqual(Array.from(ds.channels[7].values), V);
  assert.ok(ds.warnings.some((s) => /left out: c\{2\}/.test(s)));
  assert.equal(ds.sourceInfo!.fields.find((f) => f.key === 'scope.label')?.value, 'probe 2');
});

test('a two-column [t y] matrix gives X; rows are channels when a matrix is wider than tall; float32 precision', async () => {
  const w = new W(false);
  const { ds } = await read(w.file([w.num('d', [N, 2], [...T, ...V]), w.num('r', [2, N], V.flatMap((v) => [v, 2 * v]))]), 'r.mat', 'f32');
  assert.equal(ds.xName, 'd(:,1)');
  assert.deepEqual(Array.from(ds.x), T);
  assert.deepEqual(ds.channels.map((c) => c.name), ['d(:,2)', 'r(1,:)', 'r(2,:)']);
  assert.ok(ds.channels[0].values instanceof Float32Array);
  assert.deepEqual(Array.from(ds.channels[2].values), V.map((v) => 2 * v));
});

test('files with nothing to plot are refused naming what they hold', async () => {
  const w = new W(true);
  const sparse = w.matrix([...w.head(CLS.sparse, [3, 3], 'S'), w.el(5, w.vals('i32', [0])), w.el(5, w.vals('i32', [0, 1, 1, 1])), w.el(9, w.vals('f64', [1]))]);
  await assert.rejects(read(w.file([sparse])), (e: FormatError) => e.params.problem === 'not-read' && /a sparse matrix \(S\)/.test(e.message));
  await assert.rejects(read(w.file([w.num('a', [1, 1], [3]), w.chr('s', 'hi')])), (e: FormatError) => e.params.problem === 'not-read' && /only scalars and text/.test(e.message));
});

test('hostile files stop with a reason', async () => {
  const w = new W(true);
  const ok = w.file([w.num('v', [1, N], V)]);
  const past = ok.slice();
  new DataView(past.buffer).setUint32(132, 1e9, true);
  await assert.rejects(read(past), (e: FormatError) => e.params.problem === 'damaged' && /past the end/.test(e.message));
  await assert.rejects(read(w.file([w.num('v', [100000, 100000, 100000], [1])])), (e: FormatError) => e.params.problem === 'damaged');
  await assert.rejects(read(w.file([w.num('v', [1, 3], [1, 2])])), (e: FormatError) => /holds 16 bytes of double for 3 values/.test(e.message));
  await assert.rejects(read(ok.subarray(0, 200)), (e: FormatError) => e.params.problem === 'damaged');
  // A bomb: 8 MB of zeros behind a tag that declares 16 bytes, and a tag that declares 4 GiB.
  const bomb = (declared: number, zeros: number) => {
    const z = zlibSync(cat([w.u32(14), w.u32(declared), new Uint8Array(zeros)]));
    return cat([w.file([]), w.u32(15), w.u32(z.length), z]);
  };
  await assert.rejects(read(bomb(16, 8 << 20)), (e: FormatError) => e.params.problem === 'damaged' && /unpacks to more than/.test(e.message));
  await assert.rejects(read(bomb(0xfffffff0, 1 << 16)), (e: WaveformLimitError) => e.code === 'unpacked');
  const bad = w.file([w.num('v', [1, N], V)], true);
  bad[bad.length - 2] ^= 0xff;
  await assert.rejects(read(bad), (e: FormatError) => e.params.problem === 'damaged');
});
