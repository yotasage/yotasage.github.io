// Step N1c-2 of docs/plotter/plan.md: the NI TDMS reader. Contiguous and interleaved data in both byte orders, a
// segment without metadata, incremental metadata ("as before" indexes, an added channel), DAQmx raw data through NI's
// linear scaling, a text channel and a channel of another length named as not read, the clock time from wf_start_time,
// a cut-off last segment read to its last whole chunk, chunk boundaries anywhere; hostile metadata stops with a reason.
// The harness (scripts/harness/plotter/check-tdms.mjs) checks many more files against npTDMS.
import assert from 'node:assert/strict';
import test from 'node:test';
import { FormatError } from '../detect';
import { byteSource, streamWaveform } from './index';

type Num = 'i16' | 'i32' | 'f32' | 'f64' | 'u8';
const CODE: Record<Num | 'str' | 'ts' | 'daqmx', number> = { u8: 5, i16: 2, i32: 3, f32: 9, f64: 10, str: 0x20, ts: 0x44, daqmx: 0xffffffff };
const SIZE: Record<Num, number> = { u8: 1, i16: 2, i32: 4, f32: 4, f64: 8 };

/** Bytes in one byte order. */
class W {
  private parts: number[] = [];
  constructor(private readonly le = true) {}
  private put(n: number, f: (v: DataView) => void): this {
    const v = new DataView(new ArrayBuffer(n));
    f(v);
    for (let i = 0; i < n; i++) this.parts.push(v.getUint8(i));
    return this;
  }
  u8(x: number) { return this.put(1, (v) => v.setUint8(0, x)); }
  u32(x: number) { return this.put(4, (v) => v.setUint32(0, x, this.le)); }
  u64(x: number) { return this.put(8, (v) => v.setBigUint64(0, BigInt(x), this.le)); }
  num(t: Num, x: number) {
    return this.put(SIZE[t], (v) => {
      if (t === 'u8') v.setUint8(0, x);
      else if (t === 'i16') v.setInt16(0, x, this.le);
      else if (t === 'i32') v.setInt32(0, x, this.le);
      else if (t === 'f32') v.setFloat32(0, x, this.le);
      else v.setFloat64(0, x, this.le);
    });
  }
  str(s: string) {
    const b = new TextEncoder().encode(s);
    this.u32(b.length);
    for (const x of b) this.parts.push(x);
    return this;
  }
  /** A time stamp: seconds since 1904 and the fraction in 2^-64 units. */
  ts(s: number, frac: bigint) {
    return this.le ? this.put(8, (v) => v.setBigUint64(0, frac, true)).put(8, (v) => v.setBigInt64(0, BigInt(s), true)) : this.put(8, (v) => v.setBigInt64(0, BigInt(s), false)).put(8, (v) => v.setBigUint64(0, frac, false));
  }
  bytes(): Uint8Array {
    return Uint8Array.from(this.parts);
  }
}

type Prop = [string, 'f64' | 'str' | 'ts' | 'u32', number | string | [number, bigint]];
type Index = 'none' | 'same' | { type: Num | 'str'; n: number; bytes?: number } | { daqmx: true; n: number; off: number; width: number };
interface Obj { path: string; idx?: Index; props?: Prop[] }

function seg(o: { objects?: Obj[]; data: Uint8Array; le?: boolean; inter?: boolean; newList?: boolean; next?: 'ff' }): Uint8Array {
  const le = o.le ?? true;
  const m = new W(le);
  if (o.objects) {
    m.u32(o.objects.length);
    for (const x of o.objects) {
      m.str(x.path);
      const i = x.idx ?? 'none';
      if (i === 'none') m.u32(0xffffffff);
      else if (i === 'same') m.u32(0);
      else if ('daqmx' in i) m.u32(0x1269).u32(CODE.daqmx).u32(1).u64(i.n).u32(1).u32(3).u32(0).u32(i.off).u32(0).u32(0).u32(1).u32(i.width);
      else {
        m.u32(i.type === 'str' ? 28 : 20).u32(CODE[i.type]).u32(1).u64(i.n);
        if (i.type === 'str') m.u64(i.bytes ?? 0);
      }
      m.u32((x.props ?? []).length);
      for (const [name, t, v] of x.props ?? []) {
        m.str(name).u32(t === 'u32' ? 7 : CODE[t]);
        if (t === 'str') m.str(v as string);
        else if (t === 'ts') m.ts((v as [number, bigint])[0], (v as [number, bigint])[1]);
        else if (t === 'u32') m.u32(v as number);
        else m.num('f64', v as number);
      }
    }
  }
  const meta = m.bytes();
  const toc = (o.objects ? 0x02 : 0) | (o.objects && (o.newList ?? true) ? 0x04 : 0) | (o.data.length ? 0x08 : 0) | (o.inter ? 0x20 : 0) | (le ? 0 : 0x40);
  const lead = new Uint8Array(28);
  lead.set([0x54, 0x44, 0x53, 0x6d]);
  const v = new DataView(lead.buffer);
  v.setUint32(4, toc, true);
  v.setUint32(8, 4713, le);
  if (o.next === 'ff') lead.fill(0xff, 12, 20);
  else v.setBigUint64(12, BigInt(meta.length + o.data.length), le);
  v.setBigUint64(20, BigInt(meta.length), le);
  const out = new Uint8Array(28 + meta.length + o.data.length);
  out.set(lead);
  out.set(meta, 28);
  out.set(o.data, 28 + meta.length);
  return out;
}

const cat = (...a: Uint8Array[]) => {
  const out = new Uint8Array(a.reduce((s, x) => s + x.length, 0));
  let at = 0;
  for (const x of a) (out.set(x, at), (at += x.length));
  return out;
};
const vals = (t: Num, a: number[], le = true) => {
  const w = new W(le);
  for (const x of a) w.num(t, x);
  return w.bytes();
};
const range = (n: number, f: (i: number) => number) => Array.from({ length: n }, (_, i) => f(i));
const read = (b: Uint8Array, name = 'run.tdms', chunkBytes: number | (() => number) = 1 << 20) => streamWaveform(byteSource(b), name, { precision: 'f64' }, { chunkBytes });
/** TDMS seconds (since 1904) of an ISO date. */
const tdmsSeconds = (iso: string) => Date.parse(iso) / 1000 + 2082844800;

test('contiguous data in two segments (the second without metadata): X, clock time, units, a text channel not read', async () => {
  const n = 100;
  const a = range(2 * n, (i) => Math.sin(i / 7));
  const b = range(2 * n, (i) => (i * 331) % 65536 - 32768);
  const start = tdmsSeconds('2026-05-06T07:08:09Z');
  const wf: Prop[] = [['wf_increment', 'f64', 0.002], ['wf_start_offset', 'f64', -0.1], ['wf_start_time', 'ts', [start, 1n << 63n]]];
  const text = cat(vals('i32', [3]), new TextEncoder().encode('abc'));
  const chunk = (k: number) => cat(vals('f64', a.slice(k * n, k * n + n)), vals('i16', b.slice(k * n, k * n + n)), text);
  const objects: Obj[] = [
    { path: '/', props: [['title', 'str', 'bench']] },
    { path: "/'Scope'/'a'", idx: { type: 'f64', n }, props: [...wf, ['unit_string', 'str', 'Volts']] },
    { path: "/'Scope'/'b'", idx: { type: 'i16', n }, props: wf },
    { path: "/'Scope'/'note'", idx: { type: 'str', n: 1, bytes: 7 } },
  ];
  const file = cat(seg({ objects, data: chunk(0) }), seg({ data: chunk(1) }));
  for (const chunkBytes of [1 << 20, 13, () => 1 + Math.floor(Math.random() * 300)]) {
    const { ds } = await read(file, 'run.tdms', chunkBytes);
    assert.equal(ds.format, 'tdms');
    assert.deepEqual(ds.channels.map((c) => `${c.name}:${c.unit}`), ['a:V', 'b:']);
    assert.deepEqual(Array.from(ds.channels[0].values), a);
    assert.deepEqual(Array.from(ds.channels[1].values), b);
    assert.equal(ds.x.length, 2 * n);
    assert.equal(ds.x[5], -0.1 + 5 * 0.002);
    assert.equal(ds.sampleRateHz, 500);
    assert.equal(ds.timeOrigin, Date.parse('2026-05-06T07:08:09Z') / 1000 + 0.5);
    const f = Object.fromEntries(ds.sourceInfo!.fields.map((x) => [x.key, x.value]));
    assert.equal(f['@title'], 'bench');
    assert.equal(f['a@wf_start_time'], '2026-05-06T07:08:09.500000Z');
    assert.match(f['Not read'], /Scope\/note \(text\)/);
  }
});

test('big-endian interleaved data with incremental metadata: "as before" indexes, an added channel of another length', async () => {
  const n = 30;
  const i32 = range(3 * n, (i) => i * 1000003 - 40000000);
  const f32 = range(3 * n, (i) => Math.fround(Math.cos(i)));
  const rows = (k: number) => {
    const w = new W(false);
    for (let i = k * n; i < k * n + n; i++) w.num('i32', i32[i]).num('f32', f32[i]);
    return w.bytes();
  };
  const s1 = seg({ le: false, inter: true, data: rows(0), objects: [{ path: "/'g'/'p'", idx: { type: 'i32', n } }, { path: "/'g'/'q'", idx: { type: 'f32', n } }] });
  const s2 = seg({ le: false, inter: true, newList: false, data: rows(1), objects: [{ path: "/'g'/'q'", idx: 'same', props: [['unit_string', 'str', 'Amps']] }] });
  // The third adds a channel r (contiguous now: interleaved needs equal counts), so r has fewer values than X.
  const s3 = seg({ le: false, newList: false, data: cat(vals('i32', i32.slice(2 * n), false), vals('f32', f32.slice(2 * n), false), vals('f64', [1, 2, 3], false)), objects: [{ path: "/'h'/'r'", idx: { type: 'f64', n: 3 } }] });
  const { ds } = await read(cat(s1, s2, s3), 'run.tdms', 7);
  assert.deepEqual(ds.channels.map((c) => `${c.name}:${c.unit}`), ['p:', 'q:A']);
  assert.deepEqual(Array.from(ds.channels[0].values), i32);
  assert.deepEqual(Array.from(ds.channels[1].values), f32);
  assert.equal(ds.xName, 'Sample');
  assert.equal(ds.sourceInfo!.byteOrder, 'big');
  assert.match(ds.sourceInfo!.fields.find((x) => x.key === 'Not read')!.value, /h\/r \(3 values, not as X\)/);
});

test('DAQmx raw data through NI linear scaling; a cut-off last segment gives its whole chunks', async () => {
  const n = 50;
  const raw = range(4 * n, (i) => ((i * 977) % 65536) - 32768);
  const scaled = raw.map((x) => x * 0.0003051850947599719 + 0.25);
  const daq = (k: number) => vals('i16', raw.slice(k * n, k * n + n));
  const props: Prop[] = [['NI_Number_Of_Scales', 'u32', 2], ['NI_Scale[1]_Scale_Type', 'str', 'Linear'], ['NI_Scale[1]_Linear_Slope', 'f64', 0.0003051850947599719], ['NI_Scale[1]_Linear_Y_Intercept', 'f64', 0.25], ['NI_Scale[1]_Linear_Input_Source', 'u32', 0], ['unit_string', 'str', 'Volts']];
  const s1 = seg({ data: cat(daq(0), daq(1)), objects: [{ path: "/'Dev'/'ai0'", idx: { daqmx: true, n, off: 0, width: 2 }, props }] });
  const s2 = seg({ data: cat(daq(2), daq(3)), next: 'ff' });
  const { ds } = await read(cat(s1, s2.subarray(0, s2.length - 31)));
  // A DAQmx channel is one block of rows: the cut chunk still gives its whole rows (31 bytes = 15.5 samples short).
  assert.equal(ds.x.length, 4 * n - 16);
  assert.deepEqual(Array.from(ds.channels[0].values), scaled.slice(0, 4 * n - 16));
  assert.equal(ds.channels[0].unit, 'V');
  assert.ok(ds.warnings.some((w) => /cut off/.test(w)));

  // Two contiguous channels: only whole chunks of a cut segment.
  const a = range(3 * n, (i) => i);
  const c1 = (k: number) => cat(vals('f64', a.slice(k * n, k * n + n)), vals('f64', a.slice(k * n, k * n + n)));
  const t = cat(seg({ data: cat(c1(0), c1(1)), objects: [{ path: "/'g'/'a'", idx: { type: 'f64', n } }, { path: "/'g'/'b'", idx: { type: 'f64', n } }] }), seg({ data: c1(2), next: 'ff' }));
  const r2 = await read(t.subarray(0, t.length - 8));
  assert.equal(r2.ds.x.length, 2 * n);
  assert.ok(r2.ds.warnings.some((w) => /cut off.*bytes after its last whole chunk/.test(w)));
});

test('hostile metadata stops with a reason before anything large is allocated', async () => {
  const bad = async (b: Uint8Array, re: RegExp) =>
    assert.rejects(read(b), (e: FormatError) => e instanceof FormatError && re.test(e.message));
  await bad(seg({ data: vals('f64', [1]), objects: [{ path: "/'g'/'a'", idx: 'same' }] }), /never had/);
  const huge = seg({ data: new Uint8Array(0), objects: [] });
  new DataView(huge.buffer).setUint32(28, 0x7fffffff, true);
  await bad(huge, /names 2147483647 objects/);
  const ext = seg({ data: new Uint8Array(32), objects: [{ path: "/'g'/'a'", idx: { type: 'f64', n: 2 } }] });
  new DataView(ext.buffer).setUint32(28 + 4 + 4 + 8 + 4, 11, true);
  await bad(ext, /extended floats/);
  const over = seg({ data: vals('f64', [1, 2]), objects: [{ path: "/'g'/'a'", idx: { type: 'f64', n: 2 } }] });
  new DataView(over.buffer).setBigUint64(12, 3n, true);
  await bad(over, /more metadata/);
});
