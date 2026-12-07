// N1c-1: HDF5 and MATLAB v7.3 files through stream/hdf5.ts, with h5wasm's Node build (h5node.ts) both writing the
// files and reading them: datasets in groups, chunked and compressed, 2-D both ways, units and the time axis from
// attributes, a v7.3 layout (MATLAB_class, the 512-byte text block), and files that must be refused.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import type { FormatError } from './detect';
import { nodeH5Runtime } from './h5node';
import { setH5Runtime } from './h5runtime';
import { byteSource, streamWaveform } from './stream';

interface WDataset {
  create_attribute(name: string, data: unknown, shape?: number[] | null, dtype?: string | null): void;
  resize(shape: number[]): number;
}
interface WGroup {
  create_group(name: string): WGroup;
  create_dataset(args: { name: string; data: unknown; shape?: number[]; dtype?: string; chunks?: number[]; compression?: number; maxshape?: (number | null)[] }): WDataset;
  create_attribute(name: string, data: unknown, shape?: number[] | null, dtype?: string | null): void;
}
interface WFile extends WGroup {
  close(): void;
}
type H5W = { ready: Promise<unknown>; File: new (path: string, mode: 'w') => WFile };

const dir = mkdtempSync(join(tmpdir(), 'hdf5-test-'));
test.after(() => rmSync(dir, { recursive: true, force: true }));

async function write(name: string, build: (f: WFile) => void): Promise<Uint8Array> {
  const h5 = (await import('h5wasm/node')) as unknown as H5W;
  await h5.ready;
  const path = join(dir, name);
  const f = new h5.File(path, 'w');
  build(f);
  f.close();
  return new Uint8Array(readFileSync(path));
}

const read = (bytes: Uint8Array, name: string) => streamWaveform(byteSource(bytes), name, { precision: 'f64' });
const N = 1000;
const t = Float64Array.from({ length: N }, (_, i) => i * 1e-6);
const v = Float32Array.from({ length: N }, (_, i) => Math.sin(i / 9));
const i16 = Int16Array.from({ length: N }, (_, i) => ((i * 977) % 65536) - 32768);
const m = Float64Array.from({ length: N * 3 }, (_, k) => k / 7);

test('HDF5: groups, chunked gzip data, 2-D by columns, units and X from datasets and attributes', async () => {
  setH5Runtime(nodeH5Runtime);
  const bytes = await write('a.h5', (f) => {
    const g = f.create_group('run1');
    g.create_dataset({ name: 't', data: t }).create_attribute('units', 's');
    g.create_dataset({ name: 'v', data: v, chunks: [128], compression: 4 }).create_attribute('unit', 'V');
    g.create_dataset({ name: 'i', data: i16 });
    g.create_dataset({ name: 'M', data: m, shape: [N, 3] });
    f.create_dataset({ name: 'note', data: 'bench run' });
    f.create_attribute('gain', 3);
  });
  const { ds } = await read(bytes, 'a.h5');
  assert.equal(ds.format, 'hdf5');
  assert.deepEqual([ds.xName, ds.xUnit], ['Time', 's']);
  assert.deepEqual(Array.from(ds.x), Array.from(t));
  assert.deepEqual(ds.channels.map((c) => c.name), ['run1/M[:, 0]', 'run1/M[:, 1]', 'run1/M[:, 2]', 'run1/i', 'run1/v']);
  const byName = new Map(ds.channels.map((c) => [c.name, c]));
  assert.deepEqual(Array.from(byName.get('run1/v')!.values), Array.from(v));
  assert.equal(byName.get('run1/v')!.unit, 'V');
  assert.deepEqual(Array.from(byName.get('run1/i')!.values), Array.from(i16));
  for (let k = 0; k < 3; k++) assert.deepEqual(Array.from(byName.get(`run1/M[:, ${k}]`)!.values), Array.from({ length: N }, (_, i) => m[i * 3 + k]));
  const fields = Object.fromEntries((ds.sourceInfo?.fields ?? []).map((x) => [x.key, x.value]));
  assert.equal(fields.note, 'bench run');
  assert.equal(fields['@gain'], '3');
  assert.equal(fields['run1/v@unit'], 'V');
});

test('HDF5: rows of a (3, n) dataset, the time axis from a dt attribute', async () => {
  setH5Runtime(nodeH5Runtime);
  const bytes = await write('b.h5', (f) => {
    const d = f.create_dataset({ name: 'scope', data: m, shape: [3, N], chunks: [1, 256], compression: 1 });
    d.create_attribute('dt', 2e-9);
    d.create_attribute('t0', -1e-6);
  });
  const { ds } = await read(bytes, 'b.h5');
  assert.deepEqual(ds.channels.map((c) => c.name), ['scope[0, :]', 'scope[1, :]', 'scope[2, :]']);
  for (let k = 0; k < 3; k++) assert.deepEqual(Array.from(ds.channels[k].values), Array.from(m.subarray(k * N, (k + 1) * N)));
  assert.equal(ds.sampleRateHz, 1 / 2e-9);
  assert.equal(ds.x[0], -1e-6);
  assert.equal(ds.x[10], -1e-6 + 10 * 2e-9);
});

test('MATLAB v7.3: MATLAB_class datasets behind the 512-byte text block read as MATLAB names them', async () => {
  setH5Runtime(nodeH5Runtime);
  const h5 = await write('c.h5', (f) => {
    f.create_dataset({ name: 't', data: t, shape: [1, N] }).create_attribute('MATLAB_class', 'double');
    f.create_dataset({ name: 'v', data: v, shape: [1, N] }).create_attribute('MATLAB_class', 'single');
    f.create_dataset({ name: 'M', data: m, shape: [3, N] }).create_attribute('MATLAB_class', 'double');
    const s = f.create_group('s');
    s.create_attribute('MATLAB_class', 'struct');
    s.create_dataset({ name: 'i', data: i16, shape: [1, N] }).create_attribute('MATLAB_class', 'int16');
    s.create_dataset({ name: 'unit', data: Uint16Array.from('mV', (c) => c.charCodeAt(0)), shape: [2, 1] }).create_attribute('MATLAB_class', 'char');
  });
  const head = new Uint8Array(512).fill(0x20);
  head.set(new TextEncoder().encode('MATLAB 7.3 MAT-file, Platform: GLNXA64, Created on: Mon Dec  7 12:00:00 2026 HDF5 schema 1.00 .'));
  const bytes = new Uint8Array(512 + h5.length);
  bytes.set(head);
  bytes.set(h5, 512);
  const { ds } = await read(bytes, 'c.mat');
  assert.equal(ds.format, 'mat73');
  assert.deepEqual(Array.from(ds.x), Array.from(t));
  // MATLAB's M is N×3 (the HDF5 shape reversed): its columns.
  assert.deepEqual(ds.channels.map((c) => `${c.name}:${c.unit}`), ['M(:,1):', 'M(:,2):', 'M(:,3):', 's.i:mV', 'v:']);
  assert.deepEqual(Array.from(ds.channels[1].values), Array.from(m.subarray(N, 2 * N)));
  assert.deepEqual(Array.from(ds.channels[3].values), Array.from(i16));
  const fields = Object.fromEntries((ds.sourceInfo?.fields ?? []).map((x) => [x.key, x.value]));
  assert.match(fields.Header, /^MATLAB 7\.3 MAT-file/);
  assert.equal(fields['s.unit'], 'mV');
});

test('HDF5: truncated files are damaged; a dataset claiming far more than the file holds is not read', async () => {
  setH5Runtime(nodeH5Runtime);
  const good = await write('d.h5', (f) => {
    f.create_dataset({ name: 'v', data: new Float64Array(20000).map((_, i) => i) });
  });
  await assert.rejects(read(good.subarray(0, 3000), 'd.h5'), (e: FormatError) => e.code === 'format' && e.params.problem === 'damaged');
  const bomb = await write('e.h5', (f) => {
    f.create_dataset({ name: 'huge', data: new Float64Array(16), chunks: [16], maxshape: [null] }).resize([2 ** 33]);
  });
  await assert.rejects(read(bomb, 'e.h5'), (e: FormatError) => e.code === 'format' && e.params.problem === 'not-read' && /more than a file of/.test(e.message));
});
