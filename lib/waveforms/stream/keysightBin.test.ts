// Step N1b-2 of docs/plotter/plan.md: the Keysight/Agilent and Rigol `.bin` reader. Several waveforms with float32
// samples read to the values written, with chunk boundaries anywhere and at every precision, the axis x_origin + i·dx
// (Rigol: −x_origin); 64-bit sizes; peak detect as max and min traces; a logic pod as D0–D7 and an EXT buffer as one
// digital channel; a waveform on another axis is left out with a warning; Rigol codes and its untrusted file size;
// hostile sizes stop with a FormatError before anything is allocated; the data core loads one through `loadDataset`.
import assert from 'node:assert/strict';
import test from 'node:test';
import { loadDataset } from '../../plotter/worker/load';
import { FormatError } from '../detect';
import { byteSource, type ByteSource, streamWaveform } from './index';
import { readBinLayout } from './keysightBin';

interface Buf { type?: number; bpp: number; bytes: Uint8Array; size?: number }
interface Wave { type?: number; label?: string; dx?: number; x0?: number; header?: number; segment?: number; buffers: Buf[] }

/** A `.bin` from a description (the layout of notes-N1a §2.1). */
function bin(cookie: string, version: string, waves: Wave[], fileSize?: number): Uint8Array {
  const wide = version === '03';
  const parts: Uint8Array[] = [];
  const fh = new Uint8Array(wide ? 16 : 12);
  fh.set([...cookie, ...version].map((c) => c.charCodeAt(0)));
  new DataView(fh.buffer).setUint32(wide ? 12 : 8, waves.length, true);
  parts.push(fh);
  for (const w of waves) {
    const hs = w.header ?? 140;
    const h = new Uint8Array(hs);
    const v = new DataView(h.buffer);
    v.setUint32(0, hs, true);
    v.setUint32(4, w.type ?? 1, true);
    v.setUint32(8, w.buffers.length, true);
    v.setUint32(12, w.buffers[0] ? w.buffers[0].bytes.length / w.buffers[0].bpp : 0, true);
    v.setFloat64(32, w.dx ?? 1e-6, true);
    v.setFloat64(40, w.x0 ?? 0, true);
    v.setUint32(48, 2, true);
    v.setUint32(52, 1, true);
    [...(w.label ?? '')].forEach((c, i) => (h[112 + i] = c.charCodeAt(0)));
    v.setUint32(136, w.segment ?? 0, true);
    parts.push(h);
    for (const b of w.buffers) {
      const d = new Uint8Array(wide ? 16 : 12);
      const dv = new DataView(d.buffer);
      dv.setUint32(0, d.length, true);
      dv.setUint16(4, b.type ?? 1, true);
      dv.setUint16(6, b.bpp, true);
      const size = b.size ?? b.bytes.length;
      dv.setUint32(8, size % 2 ** 32, true);
      if (wide) dv.setUint32(12, Math.floor(size / 2 ** 32), true);
      parts.push(d, b.bytes);
    }
  }
  const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  const v = new DataView(out.buffer);
  const size = fileSize ?? out.length;
  v.setUint32(4, size % 2 ** 32, true);
  if (wide) v.setUint32(8, Math.floor(size / 2 ** 32), true);
  return out;
}

const f32 = (n: number, f: (i: number) => number) => new Uint8Array(Float32Array.from({ length: n }, (_, i) => f(i)).buffer);
const u8 = (n: number, f: (i: number) => number) => Uint8Array.from({ length: n }, (_, i) => f(i));

function chunked(seed: number) {
  let s = seed;
  return () => (s = (s * 1103515245 + 12345) % 2147483648) % 997 + 1;
}

test('several waveforms read to the values written at any chunking and precision; AG03 and Rigol axes', async () => {
  const n = 3001;
  const a = (i: number) => Math.fround(Math.sin(i / 17) * 3.3);
  const b = (i: number) => Math.fround(i * 1e-3 - 1);
  for (const [cookie, version] of [['AG', '10'], ['AG', '01'], ['AG', '03'], ['RG', '01'], ['RG', '03']]) {
    const file = bin(cookie, version, [
      { label: cookie === 'AG' ? '1' : '', dx: 2.5e-9, x0: 1e-6, buffers: [{ bpp: 4, bytes: f32(n, a) }] },
      { label: cookie === 'AG' ? '2' : '', dx: 2.5e-9, x0: 1e-6, buffers: [{ bpp: 4, bytes: f32(n, b) }] },
    ], cookie === 'RG' ? 12345 : undefined);
    for (const precision of ['f64', 'f32', 'auto'] as const) {
      const { ds } = await streamWaveform(byteSource(file), `s.bin`, { precision }, { chunkBytes: chunked(n + precision.length) });
      assert.equal(ds.format, 'keysight-bin');
      assert.deepEqual(ds.channels.map((c) => c.name), ['CH1', 'CH2'], `${cookie}${version}`);
      assert.equal(ds.x.length, n);
      const t0 = cookie === 'RG' ? -1e-6 : 1e-6;
      assert.equal(ds.x[0], t0);
      assert.equal(ds.x[n - 1], t0 + (n - 1) * 2.5e-9);
      assert.equal(ds.xUnit, 's');
      for (let i = 0; i < n; i++) {
        if (ds.channels[0].values[i] !== a(i) || ds.channels[1].values[i] !== b(i)) assert.fail(`${cookie}${version} ${precision} sample ${i}`);
      }
      assert.equal(ds.channels[0].unit, 'V');
    }
  }
});

test('peak detect, logic pods, EXT, segments, codes and a waveform on another axis', async () => {
  const n = 512;
  const file = bin('AG', '10', [
    { type: 2, label: '1', buffers: [{ type: 2, bpp: 4, bytes: f32(n, (i) => i) }, { type: 3, bpp: 4, bytes: f32(n, (i) => -i) }] },
    { type: 6, label: 'POD2', buffers: [{ type: 6, bpp: 1, bytes: u8(n, (i) => i & 255) }] },
    { label: 'EXT', buffers: [{ type: 6, bpp: 1, bytes: u8(n, (i) => (i >> 3) & 1) }] },
    { label: '3', segment: 1, buffers: [{ bpp: 2, bytes: new Uint8Array(Int16Array.from({ length: n }, (_, i) => i * 50 - 9000).buffer) }] },
    { label: '3', segment: 2, buffers: [{ bpp: 1, bytes: u8(n, (i) => 255 - (i & 255)) }] },
    { label: '4', dx: 2e-6, buffers: [{ bpp: 4, bytes: f32(n, () => 1) }] },
  ]);
  const { ds } = await streamWaveform(byteSource(file), 'mix.bin', { precision: 'f64' }, { chunkBytes: 333 });
  const names = ds.channels.map((c) => c.name);
  assert.deepEqual(names, ['CH1 max', 'CH1 min', 'CH3 seg 1', 'CH3 seg 2', 'D8', 'D9', 'D10', 'D11', 'D12', 'D13', 'D14', 'D15', 'EXT']);
  const ch = (name: string) => ds.channels[names.indexOf(name)];
  assert.equal(ch('CH1 min').values[9], -9);
  assert.equal(ch('CH3 seg 1').values[100], 100 * 50 - 9000);
  assert.equal(ch('CH3 seg 2').values[3], 252);
  const d9 = ch('D9');
  assert.equal(d9.kind, 'digital');
  for (let i = 0; i < n; i++) assert.equal(d9.values[i], (i >> 1) & 1);
  assert.equal(d9.digital?.times.length, n / 2);
  assert.equal(d9.digital?.times[1], ds.x[2]);
  assert.equal(ch('EXT').digital?.times.length, n / 8);
  assert.ok(ds.warnings.some((w) => /another time axis/.test(w)));
  assert.ok(ds.warnings.some((w) => /not confirmed/.test(w)));

  // The data core: the dataset, uniform time, digital channels at 64-bit.
  const plot = await loadDataset({ name: 'mix.bin', data: file.slice().buffer, precision: 'f32' });
  assert.equal(plot.channels.length, 13);
  assert.equal(plot.time.kind, 'uniform');
  assert.equal(plot.channels[4].precision, 'f64');
  assert.equal(plot.channels[0].precision, 'f32');
});

test('hostile sizes stop with a FormatError before anything is allocated', async () => {
  const one = (size: number, version = '10') => bin('AG', version, [{ label: '1', buffers: [{ bpp: 4, bytes: f32(16, (i) => i), size }] }]);
  let reads = 0;
  const counted = (b: Uint8Array): ByteSource => {
    const s = byteSource(b);
    return { size: s.size, read: (o, l) => ((reads += l), s.read(o, l)) };
  };
  for (const [file, re] of [
    [one(1 << 30), /needs 1073741824 bytes/],
    [one(2 ** 40, '03'), /needs 1099511627776 bytes/],
    [bin('RG', '01', [{ header: 144, buffers: [{ bpp: 4, bytes: f32(16, (i) => i) }] }, { header: 144, buffers: [{ bpp: 4, bytes: f32(16, (i) => i) }] }]).subarray(0, 300), /ends past the end/],
  ] as const) {
    reads = 0;
    await assert.rejects(readBinLayout(counted(file), 'h.bin'), (e: unknown) => e instanceof FormatError && e.params.problem === 'damaged' && re.test(e.message));
    assert.ok(reads < 400, `read ${reads} bytes`);
  }
  // The MSO5074's joined files: a 144-byte header whose samples do not end the file.
  const joined = bin('RG', '01', [{ header: 144, buffers: [{ bpp: 4, bytes: f32(16, (i) => i) }] }]);
  const two = new Uint8Array(joined.length + 100);
  two.set(joined);
  await assert.rejects(streamWaveform(byteSource(two), 'MSO5074.bin'), (e: unknown) => e instanceof FormatError && /several \.bin files/.test(e.message));
  // A histogram alone has nothing to show.
  const hist = bin('AG', '10', [{ type: 4, label: '1', buffers: [{ bpp: 4, bytes: f32(8, () => 0) }] }]);
  await assert.rejects(streamWaveform(byteSource(hist), 'hist.bin'), (e: unknown) => e instanceof FormatError && e.params.problem === 'damaged');
});
