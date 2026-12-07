// Step N1d-3 of docs/plotter/plan.md: the Tektronix RSA306B IF streaming reader (`.r3f`, `.r3h` + `.r3a`; layout in
// docs/plotter/notes-N1d.md §3.3, RSA API reference Table 5). Files written here from the documented offsets read to
// IF = code × gain on X = i / rate with chunk boundaries anywhere, frames walked by the header's own descriptor; the
// frame counter's gap moves the time; detection by content; a pair in either order and either file alone refused
// naming the other; hostile headers refused before the samples are read; the data core loads a `.r3f` with a uniform
// axis and the instrument.
import assert from 'node:assert/strict';
import test from 'node:test';
import { loadDataset } from '../../plotter/worker/load';
import { detectFormat, FormatError } from '../detect';
import { byteSource, type ByteSource, streamWaveform } from './index';
import { tekPartner } from '../tekIqNames';

interface Layout {
  first: number;
  frame: number;
  so: number;
  spf: number;
  fo: number;
  fsz: number;
}
const RSA: Layout = { first: 16384, frame: 16384, so: 0, spf: 8178, fo: 16356, fsz: 28 };

function header(desc: number[], rate: number, gain: number, patch?: (v: DataView) => void): Uint8Array {
  const b = new Uint8Array(16384);
  const v = new DataView(b.buffer);
  const id = 'Tektronix RSA300 Data File';
  for (let i = 0; i < id.length; i++) b[i] = id.charCodeAt(i);
  v.setUint32(512, 0x12345678, true);
  b.set([1, 2, 0, 0], 516);
  for (const [at, s] of [[532, 'B099999'], [596, 'RSA306B']] as const) for (let i = 0; i < s.length; i++) b[at + i] = s.charCodeAt(i);
  v.setFloat64(1024, -15, true);
  v.setFloat64(1032, 1e9, true);
  v.setFloat64(1040, 38.25, true);
  v.setInt32(2048, 161, true);
  desc.forEach((x, k) => v.setInt32(2052 + 4 * k, x, true));
  v.setFloat64(2076, 28e6, true);
  v.setFloat64(2084, rate, true);
  [2026, 1, 2, 3, 4, 5, 6].forEach((x, k) => v.setInt32(2152 + 4 * k, x, true));
  v.setFloat64(3072, gain, true);
  patch?.(v);
  return b;
}

const code = (k: number) => ((k * 7919) % 60001) - 30000;

function r3f(l: Layout, frames: number, counters?: number[], patch?: (v: DataView) => void): Uint8Array {
  const b = new Uint8Array(l.first + frames * l.frame);
  b.set(header([l.first, l.frame, l.so, l.spf, l.fo, l.fsz], 112e6, 1e-4, patch));
  const v = new DataView(b.buffer);
  for (let f = 0; f < frames; f++) {
    const base = l.first + f * l.frame;
    for (let i = 0; i < l.spf; i++) v.setInt16(base + l.so + 2 * i, code(f * l.spf + i), true);
    if (l.fsz >= 28) {
      v.setUint32(base + l.fo + 8, counters?.[f] ?? f + 1, true);
      v.setUint16(base + l.fo + 12, 0xffff, true);
      v.setUint16(base + l.fo + 14, f === 1 ? 7 : 0xffff, true);
    }
  }
  return b;
}

const chunked = { chunkBytes: 37 };

test('a .r3f reads to code × gain on i / rate, frames walked by its own descriptor, with its source record', async () => {
  for (const l of [RSA, { first: 20000, frame: 1000, so: 10, spf: 450, fo: 960, fsz: 40 }]) {
    const file = r3f(l, 3);
    const d = detectFormat(file.subarray(0, 4096), file.subarray(file.length - 8), file.length, 'x.bin');
    assert.ok(d.kind === 'format' && d.format === 'tek-r3f' && d.family === 'r3f');
    const { ds } = await streamWaveform(byteSource(file), 'cap.r3f', {}, chunked);
    assert.equal(ds.format, 'tek-r3f');
    assert.equal(ds.x.length, 3 * l.spf);
    const y = ds.channels[0];
    assert.equal(y.name, 'IF');
    assert.equal(y.unit, 'V');
    for (let k = 0; k < ds.x.length; k += 97) {
      assert.equal(y.values[k], code(k) * 1e-4);
      assert.equal(ds.x[k], k / 112e6);
    }
    assert.equal(ds.sampleRateHz, 112e6);
    assert.deepEqual(ds.warnings, []);
    const s = ds.sourceInfo!;
    const f = Object.fromEntries(s.fields.map((x) => [x.key, x]));
    assert.equal(s.reader, 'tekR3f');
    assert.deepEqual([s.instrument?.vendor, s.instrument?.model, s.instrument?.serial], ['Tektronix', 'RSA306B', 'B099999']);
    assert.equal(f['IF centre frequency'].value, '28000000');
    assert.equal(f['RF centre frequency'].value, '1000000000');
    assert.equal(f['Samples per frame'].value, String(l.spf));
    assert.equal(f.Content.value, 'Real IF samples at 112 MS/s around 28 MHz (RF centre 1 GHz)');
    assert.equal(f['Trigger 1 indicators'].value, '1 of 3 frames: frame 1 sample 7');
    assert.equal(f['Start time'].value, '2026-01-02T03:04:05.000Z');
    assert.equal(ds.timeOrigin, undefined);
  }
});

test('a gap in the frame counter moves the time of the frames after it and is named', async () => {
  const { ds } = await streamWaveform(byteSource(r3f(RSA, 3, [5, 8, 9])), 'g.r3f');
  assert.equal(ds.x[RSA.spf], (3 * RSA.spf) / 112e6);
  assert.equal(ds.x[2 * RSA.spf], (4 * RSA.spf) / 112e6);
  assert.match(ds.warnings.join(' '), /skips 2 frame\(s\) in 1 place/);
  assert.match(ds.sourceInfo!.fields.find((f) => f.key === 'Frame 1')!.value, /^counter 5 → 8: 2 frame\(s\) missing/);
});

test('a .r3h with its .r3a in either order is one dataset; either alone names the other', async () => {
  const h = header([0, 0, 0, 0, 0, 0], 112e6, 2e-5);
  const a = new Uint8Array(2 * 500);
  const v = new DataView(a.buffer);
  for (let k = 0; k < 500; k++) v.setInt16(2 * k, code(k), true);
  const d = detectFormat(h.subarray(0, 4096), h.subarray(h.length - 8), h.length, 'r.r3h');
  assert.ok(d.kind === 'format' && d.format === 'tek-r3f' && d.family === 'r3h');
  for (const [main, mainName, other, otherName] of [[h, 'r.r3h', a, 'r.r3a'], [a, 'r.r3a', h, 'r.r3h']] as const) {
    const { ds } = await streamWaveform(byteSource(main), mainName, { companion: { name: otherName, source: byteSource(other) } }, chunked);
    assert.equal(ds.name, 'r.r3h');
    assert.equal(ds.x.length, 500);
    assert.equal(ds.channels[0].values[499], code(499) * 2e-5);
    assert.equal(ds.x[499], 499 / 112e6);
  }
  await assert.rejects(streamWaveform(byteSource(h), 'r.r3h'), (e: { code?: string; params?: Record<string, string> }) => e.code === 'rsRtb' && e.params?.problem === 'r3-missing-data' && e.params.need === 'r.r3a');
  await assert.rejects(streamWaveform(byteSource(a), 'R.R3A'), (e: { params?: Record<string, string> }) => e.params?.problem === 'r3-missing-header' && e.params.need === 'R.R3H');
  assert.equal(tekPartner('x.y.R3H'), 'x.y.R3A');
  assert.equal(tekPartner('x.siqh'), 'x.siqd');
});

test('hostile headers stop with a damaged FormatError before the samples are read', async () => {
  let reads = 0;
  const counted = (b: Uint8Array): ByteSource => {
    const s = byteSource(b);
    return { size: s.size, read: (o, l) => ((reads += l), s.read(o, l)) };
  };
  const cases: [string, Uint8Array, RegExp][] = [
    ['e.r3f', r3f(RSA, 2, undefined, (v) => v.setUint32(512, 0x12345678, false)), /endian check/],
    ['t.r3f', r3f(RSA, 2, undefined, (v) => v.setInt32(2048, 1, true)), /file data type is 1,/],
    ['z.r3f', r3f(RSA, 2, undefined, (v) => v.setInt32(2056, 0, true)), /0 bytes per frame/],
    ['p.r3f', r3f(RSA, 2, undefined, (v) => v.setInt32(2052, 1 << 30, true)), /past the end/],
    ['s.r3f', r3f(RSA, 2, undefined, (v) => v.setInt32(2064, 8200, true)), /do not fit/],
    ['r.r3f', r3f(RSA, 2, undefined, (v) => v.setFloat64(2084, -1, true)), /sample rate/],
  ];
  for (const [name, file, want] of cases) {
    reads = 0;
    await assert.rejects(streamWaveform(counted(file), name), (e: unknown) => e instanceof FormatError && e.params.problem === 'damaged' && want.test(e.message));
    assert.ok(reads <= 16384 + 8192, `${name}: ${reads} bytes read`);
  }
});

test('the data core loads a .r3f with a uniform axis at the chosen precision', async () => {
  const plot = await loadDataset({ name: 'c.r3f', data: r3f(RSA, 2).slice().buffer, precision: 'f32' });
  assert.equal(plot.time.kind, 'uniform');
  assert.equal(plot.channels.length, 1);
  assert.equal(plot.channels[0].precision, 'f32');
  assert.equal(plot.source?.instrument?.model, 'RSA306B');
});
