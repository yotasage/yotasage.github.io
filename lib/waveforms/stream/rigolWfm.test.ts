// Step N1b-3a of docs/plotter/plan.md: the Rigol DS1000Z and DS2000 `.wfm` reader on synthetic headers. DS1000Z codes
// interleaved over 1, 2, 3 (stride 4) and 4 channels land in their channels (lanes CH4 CH3 CH2 CH1; the first enabled
// of two on the odd bytes) as RigolWFM's volts (−v/20·(127 − code) − (shift − v), inverted, the 00.04.04.SP3 bias)
// with chunk boundaries anywhere and at both precisions; the axis offset − points·dt/2 + i·dt; MSO1000Z logic lanes as
// D channels (mirrored lanes once); DS2000 per-channel blocks, interwoven blocks, the legacy channel head and the
// zero-point offset; the source record; hostile sizes refused after reading only the header; `loadDataset`.
import assert from 'node:assert/strict';
import test from 'node:test';
import { loadDataset } from '../../plotter/worker/load';
import { FormatError } from '../detect';
import { byteSource, type ByteSource, streamWaveform } from './index';
import { readRigolWfmLayout } from './rigolWfm';

const put = (b: Uint8Array, o: number, s: string) => b.set([...s].map((c) => c.charCodeAt(0)), o);

interface ZHead { scale?: number; shift?: number; inverted?: boolean; on?: boolean }
function z(channels: number[], data: Uint8Array, o: { heads?: ZHead[]; firmware?: string; ghz?: number; ps?: number; depth?: number } = {}): Uint8Array {
  const b = new Uint8Array(300 + data.length);
  const v = new DataView(b.buffer);
  b.set([0x01, 0xff, 0xff, 0xff]);
  v.setUint16(6, 0x38, true);
  put(b, 8, 'MSO1104Z');
  put(b, 28, o.firmware ?? '00.04.04.SP4');
  b[48] = 1;
  v.setBigInt64(72, BigInt(o.ps ?? -500_000), true);
  b[88] = channels.reduce((m, c) => m | (1 << (c - 1)), 0);
  v.setUint32(116, o.depth ?? data.length, true);
  v.setFloat32(120, o.ghz ?? 0.25, true);
  for (let k = 0; k < 4; k++) {
    const h = o.heads?.[k] ?? {};
    const at = 124 + 28 * k;
    b[at] = (h.on ?? channels.includes(k + 1)) ? 1 : 0;
    b[at + 1] = 1;
    b[at + 4] = 9;
    v.setFloat32(at + 8, h.scale ?? 0.5 * (k + 1), true);
    v.setFloat32(at + 12, h.shift ?? 0.25 - k, true);
    b[at + 16] = h.inverted ? 1 : 0;
    b[at + 17] = 2;
  }
  v.setUint32(256, 20, true);
  v.setUint32(260, 280, true);
  b.set(data, 300);
  return b;
}

interface DHead { vpd?: number; offset?: number; legacy?: boolean; inverted?: boolean }
function d2(heads: (DHead | null)[], blocks: (Uint8Array | null)[], o: { interwoven?: boolean; serial?: string; firmware?: string; zpt?: number; storage?: number; ps?: number } = {}): Uint8Array {
  const zpt = o.zpt ?? 0;
  let at = 512;
  const offs = blocks.map((x) => (x ? ((at += x.length + zpt), at - x.length - zpt) : 0));
  const b = new Uint8Array(at);
  const v = new DataView(b.buffer);
  b.set([0xa5, 0xa5, 0x38, 0x00]);
  put(b, 4, o.serial ?? 'DS2D162450999');
  put(b, 24, o.firmware ?? '00.03.05.03.03');
  b[65] = o.interwoven ? 1 : 0;
  offs.forEach((x, k) => v.setUint32(68 + 4 * k, x, true));
  v.setFloat32(96, 2e9, true);
  v.setBigInt64(112, BigInt(o.ps ?? 4_480_000), true);
  heads.forEach((h, k) => {
    if (!h) return;
    const p = 120 + 28 * k;
    b[p] = h.legacy ? 1 : 8;
    b[p + 4] = 6;
    b[p + 7] = 1;
    v.setFloat32(p + 8, h.vpd ?? 0.2, true);
    v.setFloat32(p + 12, h.offset ?? -0.171, true);
    b[p + (h.legacy ? 16 : 17)] = h.inverted ? 1 : 0;
    b[p + (h.legacy ? 17 : 16)] = 2;
  });
  const len = (blocks.find(Boolean)?.length ?? 0) * (o.interwoven ? 2 : 1);
  v.setUint32(244, o.storage ?? len, true);
  v.setUint32(248, zpt, true);
  v.setUint32(252, len, true);
  blocks.forEach((x, k) => x && b.set(x, offs[k] + zpt));
  return b;
}

const codes = (n: number, seed: number) => Uint8Array.from({ length: n }, (_, i) => (i * 131 + seed * 17 + ((i * i) >> 3)) & 255);
const f32 = (x: number) => Math.fround(x);

test('DS1000Z: interleaved lanes, RigolWFM volts and axis, at any chunking and both precisions', async () => {
  const n = 1001;
  for (const [chs, stride, lanes] of [[[3], 1, [0]], [[2, 3], 2, [1, 0]], [[1, 2, 4], 4, [3, 2, 0]], [[1, 2, 3, 4], 4, [3, 2, 1, 0]]] as const) {
    const data = codes(n * stride, chs.length);
    const heads: ZHead[] = [{}, { inverted: true }, {}, {}];
    const file = z([...chs], data, { heads });
    for (const precision of ['f64', 'f32'] as const) {
      const { ds } = await streamWaveform(byteSource(file), 'z.wfm', { precision }, { chunkBytes: 97 + chs.length });
      assert.equal(ds.format, 'rigol-wfm');
      assert.deepEqual(ds.channels.map((c) => c.name), chs.map((c) => `CH${c}`));
      assert.equal(ds.x.length, n);
      const dt = 1 / (0.25 * 1e9);
      assert.equal(ds.x[0], -500_000 * 1e-12 - (n * dt) / 2);
      assert.equal(ds.x[7], ds.x[0] + 7 * dt);
      chs.forEach((c, k) => {
        const vpd = (heads[c - 1].inverted ? -1 : 1) * f32(0.5 * c);
        const shift = f32(0.25 - (c - 1));
        for (const i of [0, 1, 500, n - 1]) {
          const want = (-vpd / 20) * (127 - data[i * stride + lanes[k]]) - (shift - vpd);
          assert.equal(ds.channels[k].values[i], precision === 'f64' ? want : f32(want), `${chs} CH${c}[${i}]`);
        }
      });
    }
  }
  // Firmware 00.04.04.SP3 with two channels: the offset is shift − (shift < 0 ? v/5 : 0).
  const data = codes(200, 9);
  const { ds } = await streamWaveform(byteSource(z([1, 2], data, { firmware: '00.04.04.SP3', heads: [{ shift: -1.5 }, { shift: 2 }] })), 'sp3.wfm');
  assert.equal(ds.channels[0].values[3], (-0.5 / 20) * (127 - data[7]) - (-1.5 - 0.1));
  assert.equal(ds.channels[1].values[3], (-1 / 20) * (127 - data[6]) - 2);
  const s = ds.sourceInfo!;
  assert.equal(s.reader, 'rigolWfm');
  assert.deepEqual(s.instrument, { vendor: 'Rigol', family: 'MSO1000Z', model: 'MSO1104Z', firmware: '00.04.04.SP3' });
  assert.ok(s.fields.some((f) => f.key === 'CH1 Probe' && f.value === '10×'));
});

test('MSO1000Z logic lanes (RigolWFM heuristic): D channels beside one analog channel, mirrored lanes once', async () => {
  const n = 400;
  const bit = (i: number, p: number) => ((i >> p) & 1);
  const one = new Uint8Array(4 * n);
  // Lane 0 holds one bit at a time (0, D0, D3), lane 2 D9; RigolWFM's test wants single bits only.
  const l0 = (i: number) => [0, 1, 8, 0][(i >> 2) & 3];
  for (let i = 0; i < n; i++) one.set([l0(i), (i * 7) & 255, bit(i, 5) << 1, 0], 4 * i);
  const { ds } = await streamWaveform(byteSource(z([1], one)), 'mso.wfm', {}, { chunkBytes: 61 });
  assert.equal(ds.x.length, n);
  assert.deepEqual(ds.channels.map((c) => c.name), ['CH1', 'D0', 'D3', 'D9']);
  assert.equal(ds.channels[0].values[5], (-0.5 / 20) * (127 - ((5 * 7) & 255)) - (0.25 - 0.5));
  for (const i of [0, 4, 17, 99]) {
    assert.equal(ds.channels[1].values[i], l0(i) & 1);
    assert.equal(ds.channels[2].values[i], l0(i) >> 3);
    assert.equal(ds.channels[3].values[i], bit(i, 5));
  }
  assert.equal(ds.channels[1].digital?.times.length, 1 + 2 * (n / 16));
  assert.ok(ds.warnings.some((w) => /not confirmed/.test(w)));
  // No analog channel and two equal lanes: D7–D0 once.
  const two = new Uint8Array(2 * n);
  for (let i = 0; i < n; i++) two.set([bit(i, 3) << 6, bit(i, 3) << 6], 2 * i);
  const { ds: l } = await streamWaveform(byteSource(z([], two)), 'logic.wfm');
  assert.deepEqual(l.channels.map((c) => c.name), ['D6']);
  // An analog-looking single channel is read whole (stride 1).
  const { ds: a } = await streamWaveform(byteSource(z([2], codes(n, 3))), 'a.wfm');
  assert.equal(a.x.length, n);
  assert.deepEqual(a.channels.map((c) => c.name), ['CH2']);
});

test('DS2000: per-channel blocks, interwoven blocks, legacy heads, zero point and the DS2A time offset', async () => {
  const n = 777;
  const a = codes(n, 1);
  const b = codes(n, 2);
  const file = d2([{}, { legacy: true, inverted: true, vpd: 5, offset: 1.5 }], [a, b], { zpt: 3 });
  const { ds } = await streamWaveform(byteSource(file), 'd.wfm', {}, { chunkBytes: 101 });
  assert.deepEqual(ds.channels.map((c) => c.name), ['CH1', 'CH2']);
  const dt = 1 / f32(2e9);
  assert.equal(ds.x[0], 1e-12 * 4_480_000 + 3 * dt - (n * dt) / 2);
  for (const i of [0, 9, n - 1]) {
    assert.equal(ds.channels[0].values[i], -(f32(0.2) / 25) * (127 - a[i]) - f32(-0.171));
    assert.equal(ds.channels[1].values[i], -(-5 / 25) * (127 - b[i]) - 1.5);
  }
  assert.deepEqual(ds.sourceInfo!.instrument, { vendor: 'Rigol', family: 'DS2000/MSO2000', serial: 'DS2D162450999', firmware: '00.03.05.03.03' });
  // Interwoven: CH1's and CH2's blocks are the even and odd samples of the one channel shown; the DS2A firmware
  // 00.03.00.01.03 keeps its time offset at 0 as RigolWFM does.
  const w = d2([null, {}], [a, b], { interwoven: true, serial: 'DS2A152801714', firmware: '00.03.00.01.03', storage: 1000 });
  const { ds: iw } = await streamWaveform(byteSource(w), 'iw.wfm', { precision: 'f32' }, { chunkBytes: 64 });
  assert.equal(iw.x.length, 2 * n);
  assert.equal(iw.x[0], 0 - (1000 * dt) / 2);
  assert.deepEqual(iw.channels.map((c) => c.name), ['CH2']);
  for (const i of [0, 1, 300, 2 * n - 1]) assert.equal(iw.channels[0].values[i], f32(-(f32(0.2) / 25) * (127 - (i & 1 ? b : a)[i >> 1]) - f32(-0.171)));
  // A channel without saved samples is left out with a warning.
  const { ds: lo } = await streamWaveform(byteSource(d2([{}, {}], [a, null])), 'lo.wfm');
  assert.deepEqual(lo.channels.map((c) => c.name), ['CH1']);
  assert.ok(lo.warnings.some((x) => /CH2 \(no samples saved\)/.test(x)));
  // The data core.
  const plot = await loadDataset({ name: 'd.wfm', data: file.slice().buffer, precision: 'f32' });
  assert.equal(plot.channels.length, 2);
  assert.equal(plot.time.kind, 'uniform');
});

test('hostile sizes are refused after reading only the header', async () => {
  let reads = 0;
  const counted = (b: Uint8Array): ByteSource => {
    const s = byteSource(b);
    return { size: s.size, read: (o, l) => ((reads += l), s.read(o, l)) };
  };
  for (const [file, re] of [
    [z([1, 2], codes(64, 1), { depth: 0xfffffff0 }), /end past the end/],
    [z([1], codes(64, 1)).subarray(0, 200), /header ends past the end/],
    [d2([{}], [codes(64, 1)]).subarray(0, 560), /CH1 .* end past the end/],
  ] as const) {
    reads = 0;
    await assert.rejects(readRigolWfmLayout(counted(file), 'h.wfm'), (e: unknown) => e instanceof FormatError && e.params.problem === 'damaged' && re.test(e.message));
    assert.ok(reads <= 512, `read ${reads} bytes`);
  }
  await assert.rejects(streamWaveform(byteSource(z([], new Uint8Array(0))), 'none.wfm'), (e: unknown) => e instanceof FormatError && /no channel is enabled/.test(e.message));
});
