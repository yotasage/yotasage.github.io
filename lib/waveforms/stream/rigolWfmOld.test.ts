// Step N1b-3b of docs/plotter/plan.md: the older Rigol `.wfm` families on synthetic headers, against RigolWFM's
// formulas written out here. DS1000E/D: two blocks, the roll-stop skip, the axis centred on the memory depth, CH2 on
// another axis (alternate trigger) left out, the DS1000D logic words as D channels, an A5 file of DS1000C size read as
// DS1000C after its 16-byte pad; DS1000C (A1) inverted heads and RigolWFM's linspace axis; DS1000B fixed slots, the
// 1.12·v/div offset and coupling; DS4000 /32 heads, a channel without samples; DS6000 mask, zero point and storage
// depth; DHO800 and DHO1000 calibration blocks (zlib and plain), interleaved uint16 codes, the channel count rounded,
// the model string; hostile headers of each family refused as damaged after reading only the header.
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import test from 'node:test';
import { FormatError } from '../detect';
import { byteSource, type ByteSource, streamWaveform } from './index';
import { readRigolWfmLayout } from './rigolWfm';

const f32 = (x: number) => Math.fround(x);
const codes = (n: number, seed: number) => Uint8Array.from({ length: n }, (_, i) => (i * 113 + seed * 31 + ((i * i) >> 4)) & 255);
const put = (b: Uint8Array, o: number, s: string) => b.set([...s].map((c) => c.charCodeAt(0)), o);
const withU32 = (b: Uint8Array, at: number, v: number) => (new DataView(b.buffer, b.byteOffset).setUint32(at, v, true), b);
const read = (b: Uint8Array, name: string, precision: 'f64' | 'f32' = 'f64') => streamWaveform(byteSource(b), name, { precision }, { chunkBytes: 89 });

interface EHead { pv?: number; sm: number; shift: number; inverted?: boolean }
function e1000(heads: [EHead | null, EHead | null], blocks: Uint8Array[], o: { roll?: number; depth: number; depth2?: number; alt?: boolean; ps?: number; ps2?: number; logic?: Uint16Array; mask?: number; magic?: number; pad?: number }): Uint8Array {
  const skip = o.roll ? o.roll + 2 : 0;
  const len = 276 + (o.pad ?? 0) + blocks.reduce((s, b) => s + b.length + skip, 0) + (o.logic ? 2 * o.logic.length : 0);
  const b = new Uint8Array(len);
  const v = new DataView(b.buffer);
  b.set([o.magic ?? 0xa5, 0xa5, 0, 0]);
  v.setUint32(20, o.roll ?? 0, true);
  v.setUint32(28, o.depth, true);
  heads.forEach((h, k) => {
    if (!h) return;
    const at = 34 + 24 * k;
    v.setFloat32(at + 10, h.pv ?? 1, true);
    b[at + 15] = 1;
    b[at + 16] = h.inverted ? 1 : 0;
    v.setInt32(at + 18, h.sm, true);
    v.setInt16(at + 22, h.shift, true);
  });
  v.setFloat32(100, 1e6, true);
  v.setBigInt64(112, BigInt(o.ps ?? 1_500_000), true);
  b[120] = o.logic ? 1 : 0;
  v.setUint16(122, o.mask ?? 0, true);
  b[142] = o.alt ? 4 : 0;
  v.setUint32(232, o.depth2 ?? 0, true);
  v.setBigInt64(264, BigInt(o.ps2 ?? 0), true);
  let at = 276 + (o.pad ?? 0);
  for (const x of blocks) {
    b.set(x, at);
    at += x.length + skip;
  }
  o.logic?.forEach((w, i) => v.setUint16(at + 2 * i, w, true));
  return b;
}

test('DS1000E/D: blocks, roll skip, centred axis, alternate CH2 left out, logic words, DS1000C by size', async () => {
  const n = 1000;
  const heads: [EHead, EHead] = [{ pv: 10, sm: 200_000, shift: 30 }, { sm: 500_000, shift: -12, inverted: true }];
  const blocks = [codes(n, 1), codes(n, 2)];
  const dt = 1 / f32(1e6);
  for (const precision of ['f64', 'f32'] as const) {
    const { ds } = await read(e1000(heads, blocks, { depth: n }), 'e.wfm', precision);
    assert.deepEqual(ds.channels.map((c) => c.name), ['CH1', 'CH2']);
    assert.equal(ds.x[0], 1_500_000 * 1e-12 - (n * dt) / 2);
    assert.equal(ds.x[n - 1], ds.x[0] + (n - 1) * dt);
    heads.forEach((h, k) => {
      const scale = (1e-6 * h.sm * (h.pv ?? 1)) / 25;
      for (const i of [0, 1, 499, n - 1]) {
        const want = scale * (125 - blocks[k][i]) - h.shift * scale;
        assert.equal(ds.channels[k].values[i], precision === 'f64' ? want : f32(want));
      }
    });
    assert.equal(ds.sourceInfo!.instrument!.family, 'DS1000E/D');
  }
  // Rolling: depth − (roll + 2) codes a channel, the padding after each block, the axis still centred on the depth.
  const roll = 10;
  const short = [codes(n - roll - 2, 3), codes(n - roll - 2, 4)];
  const { ds: r } = await read(e1000(heads, short, { depth: n, roll }), 'roll.wfm');
  assert.equal(r.x.length, n - roll - 2);
  assert.equal(r.x[0], 1_500_000 * 1e-12 - (n * dt) / 2);
  assert.equal(r.channels[1].values[5], ((1e-6 * 500_000) / 25) * (125 - short[1][5]) + 12 * ((1e-6 * 500_000) / 25));
  // Alternate trigger with CH2 on its own offset: CH2 is left out with a warning.
  const { ds: a } = await read(e1000(heads, blocks, { depth: n, alt: true, ps2: 9_000_000 }), 'alt.wfm');
  assert.deepEqual(a.channels.map((c) => c.name), ['CH1']);
  assert.ok(a.warnings.some((w) => /CH2 \(on another time axis/.test(w)));
  // DS1000D logic words after the blocks: the mask's bits as D channels.
  const logic = Uint16Array.from({ length: n }, (_, i) => ((i >> 3) & 1) | (((i >> 5) & 1) << 2) | (((i >> 1) & 1) << 9));
  const { ds: d } = await read(e1000([heads[0], null], [blocks[0]], { depth: n, logic, mask: 0b101 }), 'd.wfm');
  assert.deepEqual(d.channels.map((c) => c.name), ['CH1', 'D0', 'D2']);
  assert.equal(d.channels[1].values[8], 1);
  assert.equal(d.channels[2].values[31], 0);
  assert.equal(d.channels[2].values[32], 1);
  assert.ok(d.warnings.some((w) => /not confirmed/.test(w)));
  // An A5 file whose size is 272 + channels·points is a DS1000C file with its 16-byte pad (RigolWFM's test).
  const c = e1000([heads[0], null], [blocks[0]], { depth: n, pad: 16 }).subarray(0, 272 + n);
  const { ds: cc } = await read(c, 'c.wfm');
  const cs = (1e-6 * 200_000 * 10) / 25;
  assert.equal(cc.x[n - 1], (n * dt) / 2);
  assert.equal(cc.channels[0].values[0], cs * (125 - c[272]) - 30 * cs);
  assert.equal(cc.sourceInfo!.instrument!.family, 'DS1000C');
});

test('DS1000C and DS1000B: signed heads, RigolWFM linspace axis, fixed slots, 1.12·v/div and coupling', async () => {
  // DS1000C (A1): time offset at 92, rate at 100; CH1 inverted.
  const n = 777;
  const b = new Uint8Array(256 + 2 * n);
  const v = new DataView(b.buffer);
  b.set([0xa1, 0xa5, 0, 0]);
  v.setUint32(28, n, true);
  const ch = [{ pv: 10, sm: 50_000, shift: 17, inv: true }, { pv: 1, sm: 2_000_000, shift: -40, inv: false }];
  ch.forEach((h, k) => {
    const o = 36 + 24 * k;
    v.setFloat32(o + 8, h.pv, true);
    b[o + 13] = 1;
    b[o + 14] = h.inv ? 1 : 0;
    v.setInt32(o + 16, h.sm, true);
    v.setInt16(o + 20, h.shift, true);
  });
  v.setBigInt64(92, -2_000_000n, true);
  v.setFloat32(100, 2.5e6, true);
  const data = [codes(n, 5), codes(n, 6)];
  b.set(data[0], 256);
  b.set(data[1], 256 + n);
  const { ds } = await read(b, 'c.wfm');
  const dt = 1 / f32(2.5e6);
  const off = 1e-12 * -2_000_000;
  const h = (n * dt) / 2;
  const step = (h - -h) / (n - 1);
  assert.equal(ds.x[0], -h + off);
  assert.equal(ds.x[100], 100 * step + -h + off);
  assert.equal(ds.x[n - 1], h + off);
  ch.forEach((c, k) => {
    const vpd = (c.inv ? -1e-6 * c.sm : 1e-6 * c.sm) * c.pv;
    for (const i of [0, 300, n - 1]) assert.equal(ds.channels[k].values[i], (vpd / 25) * (125 - data[k][i]) - c.shift * (vpd / 25));
  });

  // DS1000B: CH1 and CH3 in their fixed slots, offset + 1.12·v/div, midpoint 127.
  const m = 300;
  const bb = new Uint8Array(420 + 4 * m);
  const w = new DataView(bb.buffer);
  bb.set([0xa5, 0xa5, 0xa4, 0x01]);
  put(bb, 4, 'DS1204B');
  w.setUint32(60, m, true);
  for (const k of [0, 2]) {
    const o = 68 + 24 * k;
    w.setFloat32(o + 8, 10, true);
    bb[o + 14] = 1;
    w.setInt32(o + 16, 100_000 * (k + 1), true);
    w.setInt16(o + 20, 5 - k, true);
  }
  w.setBigInt64(172, 0n, true);
  w.setFloat32(180, 1e7, true);
  bb[216] = 0xc0;
  const d = [codes(m, 7), codes(m, 8)];
  bb.set(d[0], 420);
  bb.set(d[1], 420 + 2 * m);
  const { ds: bds } = await read(bb, 'b.wfm');
  assert.deepEqual(bds.channels.map((c) => c.name), ['CH1', 'CH3']);
  [0, 2].forEach((k, j) => {
    const vpd = 1e-6 * 100_000 * (k + 1) * 10;
    assert.equal(bds.channels[j].values[11], (vpd / 25) * (127 - d[j][11]) - ((5 - k) * (vpd / 25) + 1.12 * vpd));
  });
  const s = bds.sourceInfo!;
  assert.deepEqual(s.instrument, { vendor: 'Rigol', family: 'DS1000B', model: 'DS1204B' });
  assert.ok(s.fields.some((f) => f.key === 'CH1 Coupling' && f.value === 'DC'));
  assert.ok(s.fields.some((f) => f.key === 'CH3 Coupling' && f.value === 'AC'));
});

interface Head28 { vpd: number; off: number; inverted?: boolean; on?: boolean }
function a538(model: string, heads: (Head28 | null)[], at: number[], blocks: (Uint8Array | null)[], o: { four: boolean; mask: number; len: number; zpt?: number; storage?: number; ps: bigint }): Uint8Array {
  const end = Math.max(600, ...blocks.map((x, k) => (x ? at[k] + (o.zpt ?? 0) + x.length : 0)));
  const b = new Uint8Array(end);
  const v = new DataView(b.buffer);
  b.set([0xa5, 0xa5, 0x38, 0x00]);
  put(b, 4, model);
  put(b, 24, '00.02.01.SP2');
  if (o.four) b[64] = o.mask;
  else v.setUint16(64, o.mask, true);
  at.forEach((x, k) => v.setUint32(68 + 4 * k, x, true));
  v.setFloat32(o.four ? 100 : 96, 4e9, true);
  heads.forEach((h, k) => {
    if (!h) return;
    const p = (o.four ? 124 : 120) + 28 * k;
    b[p] = h.on === false ? 0 : 1;
    b[p + 4] = 9;
    b[p + 7] = 1;
    v.setFloat32(p + 8, h.vpd, true);
    v.setFloat32(p + 12, h.off, true);
    b[p + 16] = h.inverted ? 1 : 0;
    b[p + 17] = 2;
  });
  if (o.four) {
    v.setUint32(268, o.len, true);
    v.setBigInt64(568, o.ps, true);
  } else {
    v.setBigInt64(112, o.ps, true);
    v.setUint32(244, o.storage ?? o.len, true);
    v.setUint32(248, o.zpt ?? 0, true);
    v.setUint32(252, o.len, true);
  }
  blocks.forEach((x, k) => x && b.set(x, at[k] + (o.zpt ?? 0)));
  return b;
}

test('DS4000 and DS6000: 28-byte heads, masks, positions, zero point and storage depth', async () => {
  const n = 640;
  const blocks = [codes(n, 9), null, codes(n, 10)];
  const heads: Head28[] = [{ vpd: 0.5, off: 0.25, inverted: true }, { vpd: 1, off: 0 }, { vpd: 2, off: -1.5 }];
  const dt = 1 / f32(4e9);
  const { ds } = await read(a538('DS4024', heads, [600, 0, 600 + n], blocks, { four: true, mask: 0b101, len: n, ps: -7_000_000n }), 'd4.wfm');
  assert.deepEqual(ds.channels.map((c) => c.name), ['CH1', 'CH3']);
  assert.ok(ds.warnings.some((w) => /CH2 \(no samples saved\)/.test(w)));
  assert.equal(ds.x[0], 1e-12 * -7_000_000 - (n * dt) / 2);
  [0, 2].forEach((k, j) => {
    const h = heads[k];
    const sc = -((h.inverted ? -f32(h.vpd) : f32(h.vpd)) / 32);
    assert.equal(ds.channels[j].values[77], sc * (127 - blocks[k]![77]) - f32(h.off));
  });
  assert.equal(ds.sourceInfo!.instrument!.family, 'DS4000/MSO4000');
  // DS6000: CH2's mask bit is set but its offset is 0 (no data); zero point 5, storage depth 2n.
  const zpt = 5;
  const { ds: s6 } = await read(a538('DS6104', heads, [512, 0, 512 + n + zpt], blocks, { four: false, mask: 0b111, len: n, zpt, storage: 2 * n, ps: 3_000_000n }), 'd6.wfm');
  assert.deepEqual(s6.channels.map((c) => c.name), ['CH1', 'CH3']);
  assert.equal(s6.x[0], 1e-12 * 3_000_000 + zpt * dt - (2 * n * dt) / 2);
  const h2 = heads[2];
  assert.equal(s6.channels[1].values[n - 1], -(f32(h2.vpd) / 25) * (127 - blocks[2]![n - 1]) - f32(h2.off));
  assert.deepEqual(s6.sourceInfo!.instrument, { vendor: 'Rigol', family: 'DS6000/MSO6000', model: 'DS6104', firmware: '00.02.01.SP2' });
});

interface DhoBlock { id: number; type: number; content: Uint8Array; zlib?: boolean }
function dho(blocks: DhoBlock[], data: Uint16Array, o: { total: number; points: number; ticks: number; zeros?: number }): Uint8Array {
  const parts: Uint8Array[] = [];
  for (const bl of blocks) {
    const body = bl.zlib === false ? bl.content : new Uint8Array(deflateSync(bl.content));
    const h = new Uint8Array(12);
    const v = new DataView(h.buffer);
    v.setUint16(0, bl.id, true);
    v.setUint16(2, bl.type, true);
    v.setUint16(4, bl.content.length, true);
    v.setUint16(6, body.length, true);
    v.setUint16(8, body.length, true);
    parts.push(h, body);
  }
  parts.push(new Uint8Array(12 + (o.zeros ?? 30)));
  const head = new Uint8Array(40);
  const hv = new DataView(head.buffer);
  hv.setBigUint64(0, BigInt(o.total), true);
  hv.setUint32(16, o.ticks, true);
  hv.setUint32(24, o.points, true);
  parts.push(head, new Uint8Array(data.buffer.slice(0)));
  const len = 24 + parts.reduce((s, p) => s + p.length, 0);
  const b = new Uint8Array(len);
  b.set([2, 0, 0, 0]);
  new DataView(b.buffer).setUint32(8, 16, true);
  let at = 24;
  for (const p of parts) {
    b.set(p, at);
    at += p.length;
  }
  return b;
}
function params(num: bigint, centre: bigint, wide: boolean): Uint8Array {
  const c = new Uint8Array(wide ? 50 : 44);
  const v = new DataView(c.buffer);
  v.setBigInt64(1, num, true);
  if (wide) v.setBigInt64(38, centre, true);
  else v.setInt32(38, Number(centre), true);
  return c;
}

test('DHO800 and DHO1000: calibration blocks, interleaved uint16 codes, rounded channel count, model', async () => {
  const n = 500;
  const data = Uint16Array.from({ length: 2 * n }, (_, i) => (i * 2654435761) >>> 16);
  const model = new TextEncoder().encode('\x01\x02DHO824 ok\x00');
  const file = dho([{ id: 296, type: 1, content: model }, { id: 2, type: 5, content: params(-40_000_000n, 1_234_567n, false) }, { id: 1, type: 5, content: params(50_000_000n, -98_765_432n, false) }], data, { total: 2 * n, points: n, ticks: 500 });
  for (const precision of ['f64', 'f32'] as const) {
    const { ds } = await read(file, 'dho.wfm', precision);
    assert.deepEqual(ds.channels.map((c) => c.name), ['CH1', 'CH2']);
    const dt = 500 * 8e-10;
    assert.equal(ds.x[0], -((n / 2) * dt));
    assert.equal(ds.x[n - 1], -((n / 2) * dt) + (n - 1) * dt);
    const cal = [[50_000_000 / 7.5e12, 98_765_432 / 1e9], [-40_000_000 / 7.5e12, -1_234_567 / 1e9]];
    cal.forEach(([sc, centre], k) => {
      for (const i of [0, 7, n - 1]) assert.equal(ds.channels[k].values[i], f32(sc * data[2 * i + k] + (centre - sc * 32768)));
    });
    assert.deepEqual(ds.sourceInfo!.instrument, { vendor: 'Rigol', family: 'DHO800', model: 'DHO824 ok' });
  }
  // DHO1000 (detect.ts wants zlib in the first block): one plain type-9 block for CH1, 3 channels (total rounded from 3n + 64), CH2/CH3 use CH1's.
  const d3 = Uint16Array.from({ length: 3 * n }, (_, i) => (i * 40503) & 0xffff);
  const f3 = dho([{ id: 296, type: 1, content: model }, { id: 1, type: 9, content: params(3_000_000_000n, -7_000_000_000n, true), zlib: false }], d3, { total: 3 * n + 64, points: n, ticks: 3 });
  const { ds } = await read(f3, 'dho1k.wfm');
  assert.equal(ds.channels.length, 3);
  assert.equal(ds.x[1], ds.x[0] + 3 * 1e-8);
  const sc = 3_000_000_000 / 7.5e11;
  const centre = -7_000_000_000 / 1e8;
  assert.equal(ds.channels[2].values[9], f32(sc * d3[3 * 9 + 2] + (-centre - sc * 32768)));
  assert.equal(ds.sourceInfo!.instrument!.family, 'DHO1000');
});

test('hostile headers of the older families are refused as damaged after reading only the header', async () => {
  let reads = 0;
  const counted = (b: Uint8Array): ByteSource => {
    const s = byteSource(b);
    return { size: s.size, read: (o, l) => ((reads += l), s.read(o, l)) };
  };
  const heads: [EHead, EHead] = [{ sm: 1_000_000, shift: 0 }, { sm: 1_000_000, shift: 0 }];
  for (const [file, re] of [
    [e1000(heads, [codes(100, 1), codes(100, 2)], { depth: 100 }).subarray(0, 400), /CH2 .*end past the end/],
    [withU32(e1000(heads, [codes(100, 1)], { depth: 100 }), 20, 0xfffffff0), /end past the end/],
    [a538('DS4022', [{ vpd: 1, off: 0 }], [600], [codes(64, 1)], { four: true, mask: 1, len: 0x7fffffff, ps: 0n }), /end past the end/],
    [a538('DS4022', [{ vpd: 1, off: 0 }], [600], [codes(64, 1)], { four: true, mask: 1, len: 64, ps: 0n }).subarray(0, 580), /header ends past the end/],
    [withU32(a538('DS6104', [{ vpd: 1, off: 0 }], [512], [codes(64, 1)], { four: false, mask: 1, len: 64, ps: 0n }), 248, 0xffffff00), /end past the end/],
  ] as const) {
    reads = 0;
    await assert.rejects(readRigolWfmLayout(counted(file), 'h.wfm'), (e: unknown) => e instanceof FormatError && e.params.problem === 'damaged' && re.test(e.message));
    assert.ok(reads <= 512 + 600, `read ${reads} bytes`);
  }
  const ok = dho([{ id: 1, type: 5, content: params(1n, 0n, false) }], new Uint16Array(200), { total: 200, points: 200, ticks: 1 });
  for (const [file, re] of [
    [ok.subarray(0, ok.length - 1), /end past the end/],
    [ok.subarray(0, 24 + 12 + 10), /metadata blocks end past the end/],
    [dho([{ id: 7, type: 5, content: params(1n, 0n, false) }], new Uint16Array(8), { total: 8, points: 8, ticks: 1 }), /no channel calibration/],
    [dho([{ id: 1, type: 5, content: params(1n, 0n, false) }], new Uint16Array(8), { total: 41, points: 8, ticks: 1 }), /does not fit/],
  ] as const) {
    await assert.rejects(read(file, 'h.wfm'), (e: unknown) => e instanceof FormatError && e.params.problem === 'damaged' && re.test(e.message));
  }
});
