// Step N1b-4 of docs/plotter/plan.md: the Tektronix `.wfm` and `.isf` readers. A WFM#003 file in both byte orders
// with pre- and post-charge, a FastFrame file as one channel per frame, digital lines named by `tekmeta!`, IQ pairs;
// an `.isf` in long and short names, RI and RP, both byte orders, and an envelope; chunk boundaries anywhere and both
// precisions; hostile headers stop with a FormatError before anything is allocated. The harness (check-tek.mjs)
// compares every version and format with RigolWFM and the public files.
import assert from 'node:assert/strict';
import test from 'node:test';
import { FormatError } from '../detect';
import { byteSource, streamWaveform } from './index';
import { isfFields } from './tekIsf';
import { parseTekMeta } from './tekWfm';

interface Wfm { le?: boolean; n: number; frames?: number; pre?: number; post?: number; dataType?: number; meta?: Uint8Array; scale?: number; offset?: number; codes?: (k: number, f: number) => number; ffm1?: number; end?: number }

/** A WFM#003 file with int16 samples (or uint8 for digital): the header fields at the offsets of notes-N1b "N1b-4". */
function wfm3(o: Wfm): Uint8Array {
  const le = o.le ?? true;
  const bpp = o.dataType === 6 ? 1 : 2;
  const pre = o.pre ?? 4;
  const post = o.post ?? 4;
  const F = o.frames ?? 1;
  const frame = (pre + o.n + post) * bpp;
  const curveAt = 838 + 54 * (F - 1);
  const size = curveAt + F * frame + 8 + (o.meta?.length ?? 0);
  const b = new Uint8Array(size);
  const v = new DataView(b.buffer);
  b.set(le ? [0x0f, 0x0f] : [0xf0, 0xf0], 0);
  b.set([...':WFM#003'].map((c) => c.charCodeAt(0)), 2);
  v.setInt32(11, curveAt + F * frame + 8 - 15, le);
  b[15] = bpp;
  v.setInt32(16, curveAt, le);
  v.setUint32(72, o.ffm1 ?? F - 1, le);
  v.setInt32(78, F > 1 ? 1 : 0, le);
  v.setUint32(114, 1, le);
  v.setUint32(118, 1, le);
  v.setInt32(122, o.dataType ?? 2, le);
  v.setUint32(142, 1, le);
  v.setFloat64(168, o.scale ?? 0.001, le);
  v.setFloat64(176, o.offset ?? 0.5, le);
  b.set([0x56], 188); // "V"
  v.setInt32(240, bpp === 1 ? 6 : 0, le);
  const i1 = 168 + 320;
  v.setFloat64(i1, 1e-9, le);
  v.setFloat64(i1 + 8, -5e-7, le);
  b.set([0x73], i1 + 20); // "s"
  const curve = (at: number) => {
    v.setUint32(at + 10, 0, le);
    v.setUint32(at + 14, pre * bpp, le);
    v.setUint32(at + 18, (pre + o.n) * bpp, le);
    v.setUint32(at + 22, frame, le);
    v.setUint32(at + 26, o.end ?? frame, le);
  };
  curve(808);
  for (let f = 1; f < F; f++) curve(838 + 24 * (F - 1) + 30 * (f - 1));
  const code = o.codes ?? ((k: number, f: number) => ((k * 13 + f * 101) % 2000) - 1000);
  for (let f = 0; f < F; f++)
    for (let k = -pre; k < o.n + post; k++) {
      const at = curveAt + f * frame + (k + pre) * bpp;
      const c = k < 0 || k >= o.n ? 32000 : code(k, f);
      if (bpp === 1) b[at] = c;
      else v.setInt16(at, c, le);
    }
  if (o.meta) b.set(o.meta, curveAt + F * frame + 8);
  return b;
}

function meta(entries: [string, string | number][], le = true): Uint8Array {
  const parts: number[] = [...'tekmeta!'].map((c) => c.charCodeAt(0));
  const u32 = (x: number) => { const t = new Uint8Array(4); new DataView(t.buffer).setUint32(0, x, le); parts.push(...t); };
  u32(entries.length);
  for (const [k, x] of entries) {
    u32(k.length);
    parts.push(...[...k].map((c) => c.charCodeAt(0)));
    if (typeof x === 'string') { parts.push(1); u32(x.length); parts.push(...[...x].map((c) => c.charCodeAt(0))); }
    else { parts.push(3); const t = new Uint8Array(8); new DataView(t.buffer).setFloat64(0, x, le); parts.push(...t); }
  }
  return Uint8Array.from(parts);
}

const read = (b: Uint8Array, name: string, precision: 'f64' | 'f32' = 'f64') => streamWaveform(byteSource(b), name, { precision }, { chunkBytes: 37 });

test('WFM#003 in both byte orders: pre- and post-charge left out, scale·raw + offset, x from the implicit dimension', async () => {
  for (const le of [true, false]) {
    const { ds } = await read(wfm3({ le, n: 300 }), 'a.wfm');
    assert.equal(ds.format, 'tek-wfm');
    assert.deepEqual(ds.channels.map((c) => c.name), ['CH1']);
    assert.equal(ds.x.length, 300);
    assert.equal(ds.x[0], -5e-7);
    assert.equal(ds.x[10], -5e-7 + 10 * 1e-9);
    for (const k of [0, 1, 150, 299]) assert.equal(ds.channels[0].values[k], 0.001 * (((k * 13) % 2000) - 1000) + 0.5);
    assert.equal(ds.channels[0].unit, 'V');
    assert.equal(ds.sourceInfo?.instrument?.vendor, 'Tektronix');
    assert.equal(ds.sourceInfo?.byteOrder, le ? 'little' : 'big');
  }
  const { ds } = await read(wfm3({ n: 100 }), 'a.wfm', 'f32');
  assert.ok(ds.channels[0].values instanceof Float32Array);
  assert.equal(ds.channels[0].values[7], Math.fround(0.001 * (7 * 13 - 1000) + 0.5));
});

test('FastFrame: one channel per frame on the shared axis; digital lines named by tekmeta!; IQ as I and Q', async () => {
  const ff = await read(wfm3({ n: 50, frames: 4 }), 'ff.wfm');
  assert.deepEqual(ff.ds.channels.map((c) => c.name), ['CH1 frame 1', 'CH1 frame 2', 'CH1 frame 3', 'CH1 frame 4']);
  for (let f = 0; f < 4; f++) assert.equal(ff.ds.channels[f].values[9], 0.001 * (((9 * 13 + f * 101) % 2000) - 1000) + 0.5);
  const dig = await read(wfm3({ n: 64, dataType: 6, codes: (k) => k & 0xff, meta: meta([['d0', 'CLK'], ['d1', ''], ['d3', '']]) }), 'd.wfm');
  assert.deepEqual(dig.ds.channels.map((c) => `${c.name}:${c.kind}`), ['CLK:digital', 'D1:digital', 'D3:digital']);
  assert.equal(dig.ds.channels[2].values[8], 1);
  assert.equal(dig.ds.channels[2].values[7], 0);
  const iq = await read(wfm3({ n: 40, meta: meta([['IQ_span', 1e6]]) }), 'iq.wfm');
  assert.deepEqual(iq.ds.channels.map((c) => c.name), ['I', 'Q']);
  assert.equal(iq.ds.x.length, 20);
  assert.equal(iq.ds.x[1], -5e-7 + 2e-9);
  assert.equal(iq.ds.channels[1].values[0], 0.001 * (13 - 1000) + 0.5);
  assert.deepEqual([...parseTekMeta(meta([['a', 'x'], ['b', 2.5]]), true)], [['a', 'x'], ['b', 2.5]]);
});

test('hostile .wfm headers are refused before allocating', async () => {
  const cut = wfm3({ n: 100 }).subarray(0, 900);
  await assert.rejects(read(cut, 'cut.wfm'), (e: FormatError) => e.params.problem === 'damaged' && /ends past the end/.test(e.message));
  await assert.rejects(read(wfm3({ n: 10, ffm1: 0xfffffff0 }), 'ff.wfm'), (e: FormatError) => /FastFrame count/.test(e.message));
  await assert.rejects(read(wfm3({ n: 10, end: 0xfffffff0 }), 'end.wfm'), (e: FormatError) => /ends past the end/.test(e.message));
  const pix = wfm3({ n: 10 });
  new DataView(pix.buffer).setInt32(122, 3, true);
  await assert.rejects(read(pix, 'pix.wfm'), (e: FormatError) => e.params.problem === 'not-read' && /pixel map/.test(e.message));
});

function isf(header: string, codes: number[], bytes: number, le: boolean, signed = true): Uint8Array {
  const data = new Uint8Array(codes.length * bytes);
  const v = new DataView(data.buffer);
  codes.forEach((c, i) => (bytes === 1 ? (signed ? v.setInt8(i, c) : v.setUint8(i, c)) : signed ? v.setInt16(2 * i, c, le) : v.setUint16(2 * i, c, le)));
  const count = String(data.length);
  const head = new TextEncoder().encode(`${header}#${count.length}${count}`);
  const out = new Uint8Array(head.length + data.length + 1);
  out.set(head);
  out.set(data, head.length);
  out[out.length - 1] = 10;
  return out;
}

test('.isf: long and short names, RI and RP, both byte orders, YZERO + YMULT·(raw − YOFF), XZERO + XINCR·(i − PT_OFF), WFID', async () => {
  const codes = Array.from({ length: 500 }, (_, i) => (i * 7) % 200 - 100);
  const long = ':WFMPRE:BYT_NR 2;BIT_NR 16;ENCDG BIN;BN_FMT RI;BYT_OR MSB;WFID "Ch2, DC coupling, 1.0E0 V/div";NR_PT 500;PT_FMT Y;XUNIT "s";XINCR 2.0E-9;XZERO -1.0E-6;PT_OFF 10;YUNIT "V";YMULT 1.5625E-4;YOFF 3.0E0;YZERO 1.0E-2;:CURVE ';
  const a = await read(isf(long, codes, 2, false), 'a.isf');
  assert.equal(a.ds.format, 'tek-isf');
  assert.deepEqual(a.ds.channels.map((c) => c.name), ['CH2']);
  assert.equal(a.ds.channels[0].values[5], 1e-2 + 1.5625e-4 * (codes[5] - 3));
  assert.equal(a.ds.x[0], -1e-6 - 10 * 2e-9);
  const short = ':WFMP:BYT_N 1;BIT_N 8;ENC BIN;BN_F RP;BYT_O LSB;WFI "Ch1, AC";NR_P 500;PT_F ENV;XUN "s";XIN 1.0E-8;XZE 0.0E0;PT_O 0;YUN "V";YMU 4.0E-2;YOF 1.28E2;YZE 0.0E0;:CURV ';
  const b = await read(isf(short, codes.map((c) => c + 128), 1, true, false), 'b.isf');
  assert.deepEqual(b.ds.channels.map((c) => c.name), ['CH1 min', 'CH1 max']);
  assert.equal(b.ds.x.length, 250);
  assert.equal(b.ds.x[1], 0 + 2e-8);
  assert.equal(b.ds.channels[1].values[3], 0 + 4e-2 * (codes[7] + 128 - 128));
  assert.deepEqual(isfFields(':WFMOUTPRE:BYT_NR 2;WFID "a; #b";:CURVE '), [['BYT_NR', '2'], ['WFID', 'a; #b'], ['CURVE', '']]);
  const bad = long.replace('BYT_NR 2', 'BYT_NR 3');
  await assert.rejects(read(isf(bad, codes, 2, false), 'c.isf'), (e: FormatError) => e.params.problem === 'not-read');
});
