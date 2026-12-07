// Step N1b-1 of docs/plotter/plan.md: "Read as raw samples". Every sample type in both byte orders reads to the values
// written (times scale plus the value offset), with a header skipped, interleaved channels, chunk boundaries anywhere
// and every precision; the time axis is i·interval; a partial last frame is left out with a warning; bad settings and
// hostile sizes stop with a FormatError or the limit error before anything is read or allocated; the data core's
// request check accepts the settings and refuses bad ones; a load through the core with them gives the dataset.
import assert from 'node:assert/strict';
import test from 'node:test';
import { checkRequest } from '../../plotter/worker/checkRequest';
import { PROTOCOL_VERSION } from '../../plotter/worker/protocol';
import { loadDataset } from '../../plotter/worker/load';
import { FormatError, RAW_SAMPLE_TYPES, type RawSampleType } from '../detect';
import { WaveformLimitError, withWaveformLimits, type StoragePrecision } from '../limits';
import { byteSource, type ByteSource, streamWaveform } from './index';
import { RAW_SAMPLE_BYTES, rawFrames, type RawSampleOptions, streamRawSamples } from './raw';

const RANGE: Record<RawSampleType, [number, number]> = {
  int8: [-128, 127],
  uint8: [0, 255],
  int16: [-32768, 32767],
  uint16: [0, 65535],
  int32: [-2147483648, 2147483647],
  uint32: [0, 4294967295],
  float32: [-1e30, 1e30],
  float64: [-1e300, 1e300],
};

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Values of a type (its extremes first), and the file holding them after `header` bytes, `extra` bytes after. */
function make(type: RawSampleType, le: boolean, frames: number, channels: number, header: number, extra: number, seed: number) {
  const r = rng(seed);
  const [lo, hi] = RANGE[type];
  const size = RAW_SAMPLE_BYTES[type];
  const vals: number[] = [];
  for (let i = 0; i < frames * channels; i++) {
    let v = i === 0 ? lo : i === 1 ? hi : lo + r() * (hi - lo);
    if (!type.startsWith('float')) v = Math.round(v);
    if (type === 'float32') v = Math.fround(v);
    vals.push(v);
  }
  const b = new Uint8Array(header + vals.length * size + extra).fill(0xab);
  const dv = new DataView(b.buffer);
  vals.forEach((v, k) => {
    const o = header + k * size;
    switch (type) {
      case 'int8': dv.setInt8(o, v); break;
      case 'uint8': dv.setUint8(o, v); break;
      case 'int16': dv.setInt16(o, v, le); break;
      case 'uint16': dv.setUint16(o, v, le); break;
      case 'int32': dv.setInt32(o, v, le); break;
      case 'uint32': dv.setUint32(o, v, le); break;
      case 'float32': dv.setFloat32(o, v, le); break;
      case 'float64': dv.setFloat64(o, v, le); break;
    }
  });
  return { b, vals };
}

test('every sample type in both byte orders, with a header, interleaved channels and random chunks, at every precision', async () => {
  let seed = 1;
  for (const type of RAW_SAMPLE_TYPES) {
    for (const order of ['le', 'be'] as const) {
      for (const [channels, header] of [[1, 0], [3, 17]] as const) {
        const frames = 257;
        const { b, vals } = make(type, order === 'le', frames, channels, header, 0, seed++);
        const scale = 0.5;
        const add = -3;
        const o: RawSampleOptions = { sampleType: type, byteOrder: order, offset: header, channels, interval: 1e-6, scale, offsetValue: add };
        for (const precision of ['f64', 'f32'] as StoragePrecision[]) {
          const r = rng(seed++);
          const { ds } = await streamRawSamples(byteSource(b), 'x.bin', o, { precision }, { chunkBytes: () => 1 + Math.floor(r() * 97) });
          assert.equal(ds.format, 'raw-samples');
          assert.equal(ds.channels.length, channels);
          assert.equal(ds.x.length, frames);
          assert.equal(ds.x[10], 10 * 1e-6);
          assert.equal(ds.sampleRateHz, 1e6);
          for (let c = 0; c < channels; c++) {
            const y = ds.channels[c].values;
            assert.equal(y.length, frames);
            assert.equal(y instanceof Float32Array, precision === 'f32', `${type} ${precision}`);
            for (let i = 0; i < frames; i++) {
              const want = vals[i * channels + c] * scale + add;
              const exp = precision === 'f32' ? Math.fround(want) : want;
              if (y[i] !== exp) assert.fail(`${type} ${order} ch${c} frame ${i}: ${y[i]} ≠ ${exp}`);
            }
          }
          assert.deepEqual(ds.warnings, []);
        }
      }
    }
  }
});

test('a partial last frame is left out with a warning; the frame count; the plotter core loads it', async () => {
  const { b } = make('int16', true, 100, 2, 4, 3, 9);
  const o: RawSampleOptions = { sampleType: 'int16', byteOrder: 'le', offset: 4, channels: 2, interval: 2, scale: 1 };
  assert.equal(rawFrames(o, b.length), 100);
  const { ds } = await streamWaveform(byteSource(b), 'odd.dat', { raw: o });
  assert.equal(ds.x.length, 100);
  assert.equal(ds.x[99], 198);
  assert.equal(ds.channels[1].name, 'ch2');
  assert.match(ds.warnings[0], /3 byte\(s\) at the end/);
  const plot = await loadDataset({ name: 'odd.dat', data: b.slice().buffer, precision: 'auto', raw: o });
  assert.equal(plot.channels.length, 2);
});

test('bad settings and hostile sizes stop before anything is read or allocated', async () => {
  const base: RawSampleOptions = { sampleType: 'float32', byteOrder: 'le', offset: 0, channels: 1, interval: 1, scale: 1 };
  const small = byteSource(new Uint8Array(64));
  const problem = async (o: Partial<RawSampleOptions>, want: string) =>
    assert.rejects(streamRawSamples(small, 's.bin', { ...base, ...o }), (e: FormatError) => e instanceof FormatError && e.params.problem === want && e.params.fixes === 'raw-samples');
  await problem({ offset: 64 }, 'raw-options');
  await problem({ offset: -1 }, 'raw-options');
  await problem({ offset: 1.5 }, 'raw-options');
  await problem({ channels: 0 }, 'raw-options');
  await problem({ interval: 0 }, 'raw-options');
  await problem({ interval: NaN }, 'raw-options');
  await problem({ scale: Infinity }, 'raw-options');
  await problem({ sampleType: 'int64' as RawSampleType }, 'raw-options');
  await problem({ offset: 60, channels: 2 }, 'raw-empty');

  // A file claiming 1 TiB: the caps stop it before a read or an allocation.
  let reads = 0;
  const huge: ByteSource = { size: 2 ** 40, read: async () => (reads++, new Uint8Array(0)) };
  await assert.rejects(streamRawSamples(huge, 'huge.bin', { ...base, sampleType: 'uint8' }), (e: unknown) => e instanceof WaveformLimitError);
  await assert.rejects(streamRawSamples(huge, 'huge.bin', { ...base, sampleType: 'float64', channels: 4096 }), (e: unknown) => e instanceof WaveformLimitError);
  await withWaveformLimits({ maxChannels: 4 }, () =>
    assert.rejects(streamRawSamples(huge, 'huge.bin', { ...base, channels: 5 }), (e: unknown) => e instanceof WaveformLimitError && e.code === 'channels'),
  );
  await withWaveformLimits({ maxArrayBytes: 1 << 20 }, () =>
    assert.rejects(streamRawSamples(byteSource(new Uint8Array(1 << 20)), 'b.bin', { ...base, sampleType: 'uint8' }), (e: unknown) => e instanceof WaveformLimitError && e.code === 'values'),
  );
  assert.equal(reads, 0);
});

test("the data core's request check takes the raw settings and refuses bad ones", () => {
  const v = PROTOCOL_VERSION;
  const raw = { sampleType: 'int16', byteOrder: 'be', offset: 128, channels: 2, interval: 1e-9, scale: 0.001, offsetValue: -1 };
  const ok = checkRequest({ v, type: 'load', job: 1, name: 'a.bin', data: new ArrayBuffer(8), precision: 'auto', raw });
  assert.ok(ok.ok, ok.why);
  assert.deepEqual((ok.msg as { raw?: unknown }).raw, raw);
  const bad = (patch: object) => !checkRequest({ v, type: 'load', job: 1, name: 'a.bin', data: new ArrayBuffer(8), precision: 'auto', raw: { ...raw, ...patch } }).ok;
  assert.ok(bad({ sampleType: 'int64' }));
  assert.ok(bad({ byteOrder: 'middle' }));
  assert.ok(bad({ offset: -1 }));
  assert.ok(bad({ channels: 0 }));
  assert.ok(bad({ channels: 5000 }));
  assert.ok(bad({ interval: 0 }));
  assert.ok(bad({ interval: 'fast' }));
  assert.ok(bad({ scale: Infinity }));
  assert.ok(!checkRequest({ v, type: 'load', job: 1, name: 'a.bin', data: new ArrayBuffer(8), precision: 'auto', raw: 'yes' }).ok);
});
