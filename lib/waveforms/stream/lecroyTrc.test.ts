// Step N1b-5 of docs/plotter/plan.md: the LeCroy `.trc` reader. A LECROY_2_3 file in both byte orders, int8 and
// int16, with and without the `#9` SCPI prefix; sequence segments as one channel each; extrema as max and min; the
// trigger time as the clock origin of a long single record only; chunk boundaries anywhere and both precisions;
// complex results, truncated arrays and hostile counts stop with a FormatError before anything is allocated. The
// harness (check-lecroy.mjs) compares the public files with RigolWFM and a plain DataView decode.
import assert from 'node:assert/strict';
import test from 'node:test';
import { FormatError } from '../detect';
import { WaveformLimitError } from '../limits';
import { byteSource, streamWaveform } from './index';

interface Trc { le?: boolean; int8?: boolean; n: number; segments?: number; dual?: boolean; recordType?: number; prefix?: boolean; interval?: number; source?: number; array1?: number; subarray?: number; commType?: number }

const GAIN = Math.fround(0.0005);
const OFFSET = Math.fround(-0.25);
const code = (k: number, int8: boolean) => (int8 ? (((k * 37 + 5) & 0xff) << 24) >> 24 : (((k * 2731 + 13) & 0xffff) << 16) >> 16);

/** A LECROY_2_3 file: the WAVEDESC fields at the template's offsets (notes-N1b "N1b-5"), then the arrays. */
function trc(o: Trc): Uint8Array {
  const le = o.le ?? true;
  const bps = o.int8 ? 1 : 2;
  const segs = o.segments ?? 1;
  const total = o.n * segs;
  const arrays = o.dual ? 2 : 1;
  const tt = segs > 1 ? 16 * segs : 0;
  const pre = o.prefix ? 11 : 0;
  const size = pre + 346 + tt + arrays * total * bps;
  const b = new Uint8Array(size);
  const v = new DataView(b.buffer, pre);
  const put = (at: number, s: string) => b.set([...s].map((c) => c.charCodeAt(0)), pre + at);
  if (o.prefix) b.set([...`#9${String(size - 11).padStart(9, '0')}`].map((c) => c.charCodeAt(0)), 0);
  put(0, 'WAVEDESC');
  put(16, 'LECROY_2_3');
  v.setUint16(32, o.commType ?? (o.int8 ? 0 : 1), le);
  v.setUint16(34, le ? 1 : 0, le);
  v.setInt32(36, 346, le);
  v.setInt32(48, tt, le);
  v.setInt32(60, o.array1 ?? total * bps, le);
  v.setInt32(64, arrays === 2 ? total * bps : 0, le);
  put(76, 'LECROYHDO4104A');
  v.setInt32(92, 1234, le);
  v.setInt32(116, total, le);
  v.setInt32(144, o.subarray ?? segs, le);
  v.setFloat32(156, GAIN, le);
  v.setFloat32(160, OFFSET, le);
  v.setFloat32(176, o.interval ?? 1e-9, le);
  v.setFloat64(180, -2e-7, le);
  put(196, 'V');
  put(244, 'S');
  v.setFloat64(296, 19.5, le);
  b.set([51, 18, 16, 5], pre + 304);
  v.setInt16(308, 2023, le);
  v.setUint16(316, o.recordType ?? (o.dual ? 6 : 0), le);
  v.setUint16(344, o.source ?? 2, le);
  for (let s = 0; s < (tt ? segs : 0); s++) {
    v.setFloat64(346 + 16 * s, s * 1e-3, le);
    v.setFloat64(346 + 16 * s + 8, -2e-7 + s * 1e-11, le);
  }
  for (let a = 0; a < arrays; a++) {
    for (let k = 0; k < total; k++) {
      const at = 346 + tt + (a * total + k) * bps;
      if (o.int8) v.setInt8(at, code(k + a * 7, true));
      else v.setInt16(at, code(k + a * 7, false), le);
    }
  }
  return b;
}

const want = (k: number, int8 = false) => GAIN * code(k, int8) - OFFSET;

test('LECROY_2_3 in both byte orders, int8 and int16, with the #9 prefix: values, axis, name and instrument', async () => {
  for (const [le, int8, prefix] of [[true, false, false], [false, false, true], [true, true, true], [false, true, false]] as const) {
    const label = `${le ? 'le' : 'be'} ${int8 ? 'int8' : 'int16'}${prefix ? ' #9' : ''}`;
    const { ds } = await streamWaveform(byteSource(trc({ le, int8, prefix, n: 777 })), 'scope.trc', {}, { chunkBytes: 333 });
    assert.equal(ds.format, 'lecroy-trc');
    assert.deepEqual(ds.channels.map((c) => c.name), ['C3'], label);
    assert.equal(ds.channels[0].unit, 'V');
    assert.equal(ds.xUnit, 's');
    assert.equal(ds.x.length, 777);
    assert.equal(ds.x[0], -2e-7);
    assert.equal(ds.x[5], -2e-7 + 5 * Math.fround(1e-9));
    for (let k = 0; k < 777; k++) assert.equal(ds.channels[0].values[k], want(k, int8), `${label} at ${k}`);
    assert.deepEqual(ds.sourceInfo?.instrument, { vendor: 'Teledyne LeCroy', family: 'HDO', model: 'HDO4104A', serial: '1234' });
    assert.equal(ds.sourceInfo?.byteOrder, le ? 'little' : 'big');
    assert.ok(ds.sourceInfo?.fields.some((f) => f.key === 'Trigger time (scope clock)' && f.value === '2023-05-16 18:51:19.500000000'));
    assert.equal(ds.timeOrigin, undefined, 'a 0.8 µs record keeps seconds from its trigger');
  }
  const f32 = await streamWaveform(byteSource(trc({ n: 100 })), 'f32.trc', { precision: 'f32' });
  for (let k = 0; k < 100; k++) assert.equal(f32.ds.channels[0].values[k], Math.fround(want(k)));
});

test('a single record of 0.1 s or more gets the trigger time as its clock origin; sequence segments do not', async () => {
  const long = await streamWaveform(byteSource(trc({ n: 200, interval: 1e-3 })), 'long.trc');
  assert.equal(long.ds.timeOrigin, new Date(2023, 4, 16, 18, 51, 19).getTime() / 1000 + 0.5);
  const seq = await streamWaveform(byteSource(trc({ n: 200, interval: 1e-3, segments: 3 })), 'seq.trc');
  assert.equal(seq.ds.timeOrigin, undefined);
});

test('sequence mode: one channel per segment on the shared axis; extrema as max and min', async () => {
  const { ds } = await streamWaveform(byteSource(trc({ n: 50, segments: 4, le: false })), 'seq.trc', {}, { chunkBytes: 7 });
  assert.deepEqual(ds.channels.map((c) => c.name), ['C3 segment 1', 'C3 segment 2', 'C3 segment 3', 'C3 segment 4']);
  assert.equal(ds.x.length, 50);
  for (let s = 0; s < 4; s++) for (let k = 0; k < 50; k++) assert.equal(ds.channels[s].values[k], want(s * 50 + k));
  assert.ok(ds.sourceInfo?.fields.some((f) => f.key === 'Segment 4 trigger after segment 1' && f.value === '0.003'));
  const ex = await streamWaveform(byteSource(trc({ n: 64, dual: true })), 'ex.trc');
  assert.deepEqual(ex.ds.channels.map((c) => c.name), ['C3 max', 'C3 min']);
  for (let k = 0; k < 64; k++) assert.equal(ex.ds.channels[1].values[k], want(k + 7));
  assert.ok(ex.ds.warnings.some((w) => /roof/.test(w)));
});

test('complex results, truncated arrays, odd sizes and hostile counts are refused before anything is allocated', async () => {
  const refused = async (b: Uint8Array, problem: string, re: RegExp) =>
    assert.rejects(streamWaveform(byteSource(b), 'bad.trc'), (e: FormatError) => e.code === 'format' && e.params.problem === problem && re.test(e.message));
  await refused(trc({ n: 10, recordType: 5, dual: true }), 'not-read', /complex/);
  await refused(trc({ n: 10, recordType: 2 }), 'not-read', /histogram/);
  await refused(trc({ n: 10, array1: 0x7ffffff0 }), 'damaged', /ends past the end/);
  await refused(trc({ n: 10, array1: 19 }), 'damaged', /inside a sample/);
  await refused(trc({ n: 10, commType: 3 }), 'damaged', /COMM_TYPE 3/);
  await refused(trc({ n: 10, subarray: 3 }), 'damaged', /equal segments/);
  await refused(trc({ n: 10, subarray: 0x7fffffff }), 'damaged', /do not split/);
  await assert.rejects(streamWaveform(byteSource(trc({ n: 1, segments: 5000 })), 'many.trc'), (e: unknown) => e instanceof WaveformLimitError);
});
