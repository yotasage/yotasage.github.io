// N1c-2: synthetic NI TDMS files, written from NI's "TDMS File Format Internal Structure" (and, for the DAQmx raw data
// index and NI's scaling properties, from what npTDMS's documentation says of them), independently of
// lib/waveforms/tdms.ts. Every file comes with what it holds (`want`): the channels' values as the generator made them
// (float32 values rounded with Math.fround, 64-bit integers from their BigInt, NI's scaling applied by its formula),
// X, the clock time, units, digital channels, what is not read and fields. check-tdms.mjs compares the reader with
// `want` and with npTDMS's reading of the same bytes; tdmsHostile() makes the files that must stop with a reason.

const CODES = { i8: 1, i16: 2, i32: 3, i64: 4, u8: 5, u16: 6, u32: 7, u64: 8, f32: 9, f64: 10, str: 0x20, bool: 0x21, ts: 0x44, c64: 0x08000c, c128: 0x10000d, daqmx: 0xffffffff, ext: 11 };
const SIZES = { i8: 1, i16: 2, i32: 4, i64: 8, u8: 1, u16: 2, u32: 4, u64: 8, f32: 4, f64: 8, bool: 1, ts: 16, c64: 8, c128: 16 };
const DAQMX_CODES = { u8: 0, i8: 1, u16: 2, i16: 3, u32: 4, i32: 5, u64: 6, i64: 7, f32: 8, f64: 9 };
export const EPOCH_1970 = 2082844800n;

/** Bytes in one byte order. */
class Out {
  constructor(be) { this.be = be; this.parts = []; }
  raw(b) { this.parts.push(Buffer.from(b)); return this; }
  num(type, v) {
    const b = Buffer.alloc(SIZES[type] ?? 0);
    const be = this.be;
    switch (type) {
      case 'i8': b.writeInt8(v); break;
      case 'u8': case 'bool': b.writeUInt8(Number(v)); break;
      case 'i16': be ? b.writeInt16BE(v) : b.writeInt16LE(v); break;
      case 'u16': be ? b.writeUInt16BE(v) : b.writeUInt16LE(v); break;
      case 'i32': be ? b.writeInt32BE(v) : b.writeInt32LE(v); break;
      case 'u32': be ? b.writeUInt32BE(v) : b.writeUInt32LE(v); break;
      case 'i64': be ? b.writeBigInt64BE(BigInt(v)) : b.writeBigInt64LE(BigInt(v)); break;
      case 'u64': be ? b.writeBigUInt64BE(BigInt(v)) : b.writeBigUInt64LE(BigInt(v)); break;
      case 'f32': be ? b.writeFloatBE(v) : b.writeFloatLE(v); break;
      case 'f64': be ? b.writeDoubleBE(v) : b.writeDoubleLE(v); break;
      case 'c64': this.num('f32', v[0]); return this.num('f32', v[1]);
      case 'c128': this.num('f64', v[0]); return this.num('f64', v[1]);
      case 'ts': {
        // Little-endian: the fraction (2^-64 s) first, then the seconds since 1904; big-endian the other way round.
        if (be) { this.num('i64', v.s); return this.num('u64', v.frac); }
        this.num('u64', v.frac); return this.num('i64', v.s);
      }
      default: throw new Error(`no type ${type}`);
    }
    this.parts.push(b);
    return this;
  }
  str(s) { const b = Buffer.from(s, 'utf8'); this.num('u32', b.length); this.parts.push(b); return this; }
  buf() { return Buffer.concat(this.parts); }
}

/** A time stamp from an ISO date and extra seconds as a fraction in 2^-64 units. */
export function tdmsTime(iso, frac = 0n) {
  return { s: BigInt(Date.parse(iso) / 1000) + EPOCH_1970, frac };
}
/** Epoch seconds of a time stamp, computed as the reader is expected to (seconds, then the fraction as a double). */
export const epochOf = (t) => Number(t.s - EPOCH_1970) + Number(t.frac) / 2 ** 64;

const path = (g, c) => (g === undefined ? '/' : c === undefined ? `/'${g.replace(/'/g, "''")}'` : `/'${g.replace(/'/g, "''")}'/'${c.replace(/'/g, "''")}'`);

function rawIndex(o, idx) {
  if (idx === 'none' || idx === undefined) return o.num('u32', 0xffffffff);
  if (idx === 'same') return o.num('u32', 0);
  if (idx.daqmx) {
    o.num('u32', idx.daqmx === 'digital' ? 0x126a : 0x1269).num('u32', CODES[idx.type] ?? idx.type).num('u32', 1).num('u64', idx.n).num('u32', idx.scalers.length);
    for (const s of idx.scalers) {
      o.num('u32', DAQMX_CODES[s.type]).num('u32', s.buffer ?? 0).num('u32', idx.daqmx === 'digital' ? s.bit : s.off);
      if (idx.daqmx === 'digital') o.num('u8', 0); else o.num('u32', 0);
      o.num('u32', s.id);
    }
    o.num('u32', idx.widths.length);
    for (const w of idx.widths) o.num('u32', w);
    return o;
  }
  o.num('u32', idx.type === 'str' ? 28 : 20).num('u32', CODES[idx.type] ?? idx.type).num('u32', idx.dim ?? 1).num('u64', idx.n);
  if (idx.type === 'str') o.num('u64', idx.bytes);
  return o;
}

/**
 * One segment: `objects` [{ g, c, idx, props: [[name, type, value]] }] (none: no metadata), `data` its raw bytes.
 * `next` overrides the next-segment offset (`'ff'` for a writer that stopped).
 */
export function segment({ objects, newList = true, inter = false, be = false, data = Buffer.alloc(0), next, version = 4713, metaOverride }) {
  const o = new Out(be);
  if (objects) {
    o.num('u32', objects.length);
    for (const x of objects) {
      o.str(x.path ?? path(x.g, x.c));
      rawIndex(o, x.idx);
      o.num('u32', (x.props ?? []).length);
      for (const [name, type, v] of x.props ?? []) {
        o.str(name).num('u32', CODES[type] ?? type);
        if (type === 'str') o.str(v); else o.num(type, v);
      }
    }
  }
  const meta = metaOverride ?? o.buf();
  const daq = (objects ?? []).some((x) => x.idx && x.idx.daqmx);
  const hasMeta = objects || metaOverride;
  const toc = (hasMeta ? 0x02 : 0) | (hasMeta && newList ? 0x04 : 0) | (data.length ? 0x08 : 0) | (inter ? 0x20 : 0) | (be ? 0x40 : 0) | (daq ? 0x80 : 0);
  const lead = Buffer.alloc(28);
  lead.write('TDSm', 0, 'latin1');
  lead.writeUInt32LE(toc, 4);
  const w32 = (v, at) => (be ? lead.writeUInt32BE(v, at) : lead.writeUInt32LE(v, at));
  const w64 = (v, at) => (be ? lead.writeBigUInt64BE(BigInt(v), at) : lead.writeBigUInt64LE(BigInt(v), at));
  w32(version, 8);
  if (next === 'ff') lead.fill(0xff, 12, 20);
  else w64(next ?? meta.length + data.length, 12);
  w64(meta.length, 20);
  return Buffer.concat([lead, meta, data]);
}

/** Values of one type, one after another. */
export function values(type, arr, be = false) {
  const o = new Out(be);
  for (const v of arr) o.num(type, v);
  return o.buf();
}

/** Rows of one value of each column in turn. */
export function interleave(cols, be = false) {
  const o = new Out(be);
  const n = cols[0][1].length;
  for (let i = 0; i < n; i++) for (const [type, arr] of cols) o.num(type, arr[i]);
  return o.buf();
}

/** What the reader should give for a value as written. */
function asRead(type, v) {
  if (type === 'f32') return Math.fround(v);
  if (type === 'i64' || type === 'u64') return Number(BigInt(v));
  if (type === 'bool') return v ? 1 : 0;
  return v;
}

const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const sine = (n, k, a = 1, ph = 0) => range(n, (i) => a * Math.sin((2 * Math.PI * k * i) / n + ph));
const int = (n, lo, hi, seed) => range(n, (i) => lo + ((i * 7919 + seed * 104729) % (hi - lo + 1)));

/** A column: its type and values, and the values the reader should give. */
function column(type, arr) {
  return { type, arr, want: type === 'c64' || type === 'c128' ? null : arr.map((v) => asRead(type, v)) };
}

/** The synthetic files and what each holds. */
export function tdmsSet() {
  const files = [];

  // 1. Every numeric type, booleans and complex numbers, contiguous, little-endian: two segments of two chunks each
  //    (the second without metadata), a text channel between them, properties of every type, and the waveform
  //    properties giving X and the clock time.
  {
    const n = 50;
    const start = tdmsTime('2026-01-02T03:04:05.000Z', 1n << 62n);
    const kinds = ['i8', 'i16', 'i32', 'i64', 'u8', 'u16', 'u32', 'u64', 'f32', 'f64', 'bool'];
    const gen = (t, chunk) => {
      const s = chunk * 1000;
      switch (t) {
        case 'i8': return int(n, -128, 127, s);
        case 'i16': return int(n, -32768, 32767, s + 1);
        case 'i32': return int(n, -2147483648, 2147483647, s + 2);
        case 'i64': return range(n, (i) => BigInt(i * 1234567 + s) * 1000003n * 10007n * (i % 2 ? -1n : 1n));
        case 'u8': return int(n, 0, 255, s + 3);
        case 'u16': return int(n, 0, 65535, s + 4);
        case 'u32': return int(n, 0, 4294967295, s + 5);
        case 'u64': return range(n, (i) => 18446744073709551615n - BigInt(i * 7777 + s) * 99991n * 99991n);
        case 'f32': return sine(n, 3, 2.5, chunk);
        case 'f64': return sine(n, 5, 1e-3, chunk).map((v, i) => v + i * 1e-9);
        case 'bool': return range(n, (i) => ((i + chunk) >> 2) % 2 === 1);
        case 'c64': return range(n, (i) => [Math.cos(i + chunk), -Math.sin(i * 0.5)]);
        default: return range(n, (i) => [i * 0.25 + chunk, Math.exp(-i / 10)]);
      }
    };
    const want = Object.fromEntries(kinds.map((k) => [k, []]));
    const chunks = [];
    for (let ch = 0; ch < 4; ch++) {
      const parts = [];
      for (const k of kinds) {
        const v = gen(k, ch);
        parts.push(values(k, v));
        if (k === 'c64' || k === 'c128') {
          (want[`real(${k})`] ??= []).push(...v.map((x) => (k === 'c64' ? Math.fround(x[0]) : x[0])));
          (want[`imag(${k})`] ??= []).push(...v.map((x) => (k === 'c64' ? Math.fround(x[1]) : x[1])));
        } else want[k].push(...v.map((x) => asRead(k, x)));
        // The text channel after f64: two strings, their end offsets (u32) then their characters, 16 bytes.
        if (k === 'f64') parts.push(values('u32', [4, 8]), Buffer.from('abcdefgh', 'latin1'));
      }
      chunks.push(Buffer.concat(parts));
    }
    const wf = [['wf_increment', 'f64', 1e-3], ['wf_start_offset', 'f64', 0.5], ['wf_start_time', 'ts', start], ['wf_samples', 'i32', n]];
    const objects = [
      { props: [['p_i8', 'i8', -5], ['p_i16', 'i16', -300], ['p_i32', 'i32', -70000], ['p_i64', 'i64', -5000000000n], ['p_u8', 'u8', 200], ['p_u16', 'u16', 60000], ['p_u32', 'u32', 4000000000], ['p_u64', 'u64', 9007199254740993n], ['p_f32', 'f32', 0.1], ['p_f64', 'f64', 2.5e-7], ['p_str', 'str', 'Ström ✓'], ['p_bool', 'bool', true], ['p_ts', 'ts', start]] },
      { g: 'Types', props: [['description', 'str', 'every type']] },
      ...kinds.flatMap((k) => {
        const x = { g: 'Types', c: k, idx: { type: k, n }, props: [...wf, ...(k === 'f64' ? [['unit_string', 'str', 'Volts']] : [])] };
        return k === 'f64' ? [x, { g: 'Types', c: 'text', idx: { type: 'str', n: 2, bytes: 16 }, props: [] }] : [x];
      }),
    ];
    const seg1 = segment({ objects, data: Buffer.concat([chunks[0], chunks[1]]) });
    const seg2 = segment({ data: Buffer.concat([chunks[2], chunks[3]]) });
    files.push({
      name: 'types.tdms',
      bytes: Buffer.concat([seg1, seg2]),
      want: {
        channels: want,
        x: { t0: 0.5, dt: 1e-3, n: 4 * n },
        xName: 'Time', xUnit: 's',
        timeOrigin: epochOf(start),
        units: { f64: 'V' },
        digital: ['bool'],
        notRead: ['Types/text'],
        fields: { '@p_i8': '-5', '@p_u64': '9007199254740992', '@p_str': 'Ström ✓', '@p_bool': 'true', '@p_ts': '2026-01-02T03:04:05.250000Z', 'Types@description': 'every type', 'Segments': '2', 'Layout': 'contiguous' },
      },
    });
  }

  // 1b. Complex channels (npTDMS 1.14 does not read complex raw data: compared with what was written only).
  {
    const n = 64;
    const a = range(n, (i) => [Math.cos(i / 3), -Math.sin(i / 5)]);
    const b = range(n, (i) => [i * 0.25, Math.exp(-i / 10)]);
    const objects = [{ props: [['p_c128', 'c128', [1.5, -2]], ['p_c64', 'c64', [0.5, 0.25]]] }, { g: 'Z', c: 'c64', idx: { type: 'c64', n }, props: [['unit_string', 'str', 'Volts']] }, { g: 'Z', c: 'c128', idx: { type: 'c128', n } }];
    const want = { 'real(c64)': a.map((x) => Math.fround(x[0])), 'imag(c64)': a.map((x) => Math.fround(x[1])), 'real(c128)': b.map((x) => x[0]), 'imag(c128)': b.map((x) => x[1]) };
    files.push({ name: 'complex.tdms', bytes: segment({ objects, data: Buffer.concat([values('c64', a), values('c128', b)]) }), want: { channels: want, x: { index: n }, xName: 'Sample', xUnit: '', units: { 'real(c64)': 'V' }, fields: { '@p_c128': '1.5-2j', '@p_c64': '0.5+0.25j' }, npTdmsRefuses: /Complex/ } });
  }

  // 2. Big-endian, interleaved: a time channel (seconds, rising) gives X; three segments, the second with metadata
  //    whose indexes are all "as before", the third without metadata.
  {
    const n = 40;
    const cols = (k) => [['f64', range(n, (i) => (k * n + i) * 2e-6)], ['i16', int(n, -32768, 32767, k)], ['u32', int(n, 0, 4294967295, k + 9)], ['f32', sine(n, 2, 7, k)]];
    const names = ['Time', 'b', 'c', 'd'];
    const want = { b: [], c: [], d: [] };
    const xs = [];
    const segs = [];
    for (let k = 0; k < 3; k++) {
      const cs = cols(k);
      xs.push(...cs[0][1]);
      cs.slice(1).forEach(([t, v], j) => want[names[j + 1]].push(...v.map((x) => asRead(t, x))));
      const data = interleave(cs, true);
      if (k === 0) segs.push(segment({ be: true, inter: true, data, objects: [{ g: 'Scope', idx: 'none', props: [['name', 'str', 'scope']] }, ...cs.map(([t], j) => ({ g: 'Scope', c: names[j], idx: { type: t, n }, props: j === 0 ? [['unit_string', 'str', 's']] : [['unit_string', 'str', j === 1 ? 'Amps' : 'Volts']] }))] }));
      else if (k === 1) segs.push(segment({ be: true, inter: true, data, newList: false, objects: names.map((c) => ({ g: 'Scope', c, idx: 'same' })) }));
      else segs.push(segment({ be: true, inter: true, data }));
    }
    files.push({ name: 'inter-be.tdms', bytes: Buffer.concat(segs), want: { channels: want, x: { values: xs }, xName: 'Time', xUnit: 's', units: { b: 'A', c: 'V', d: 'V' }, fields: { Layout: 'interleaved', Segments: '3' } } });
  }

  // 3. Incremental metadata: a list, a segment without metadata, one adding a channel of another group and changing a
  //    property, one reordering the list ("as before" indexes), one where a channel has no data.
  {
    const n = 100;
    const v = (k, s) => sine(n, k + 1, 1, s);
    const a = [];
    const b = [];
    const c = [];
    const segs = [];
    const add = (arr, type, vals) => { arr.push(...vals.map((x) => asRead(type, x))); return values(type, vals); };
    segs.push(segment({ objects: [{ g: 'G1', c: 'a', idx: { type: 'f64', n }, props: [['wf_increment', 'f64', 1e-4], ['unit_string', 'str', 'mV']] }, { g: 'G1', c: 'b', idx: { type: 'i32', n }, props: [['wf_increment', 'f64', 1e-4]] }], data: Buffer.concat([add(a, 'f64', v(0, 0)), add(b, 'i32', int(n, -1e6, 1e6, 1))]) }));
    segs.push(segment({ data: Buffer.concat([add(a, 'f64', v(0, 1)), add(b, 'i32', int(n, -1e6, 1e6, 2))]) }));
    segs.push(segment({ newList: false, objects: [{ g: 'G2', c: 'c', idx: { type: 'f64', n }, props: [] }, { g: 'G1', c: 'a', idx: 'same', props: [['unit_string', 'str', 'Volts']] }], data: Buffer.concat([add(a, 'f64', v(0, 2)), add(b, 'i32', int(n, -1e6, 1e6, 3)), add(c, 'f64', v(2, 0))]) }));
    segs.push(segment({ objects: [{ g: 'G2', c: 'c', idx: 'same' }, { g: 'G1', c: 'b', idx: 'same' }, { g: 'G1', c: 'a', idx: 'same' }], data: Buffer.concat([add(c, 'f64', v(2, 1)), add(b, 'i32', int(n, -1e6, 1e6, 4)), add(a, 'f64', v(0, 3))]) }));
    segs.push(segment({ newList: false, objects: [{ g: 'G2', c: 'c', idx: 'none' }], data: Buffer.concat([add(b, 'i32', int(n, -1e6, 1e6, 5)), add(a, 'f64', v(0, 4))]) }));
    files.push({ name: 'incremental.tdms', bytes: Buffer.concat(segs), want: { channels: { a, b }, x: { t0: 0, dt: 1e-4, n: 5 * n }, xName: 'Time', xUnit: 's', units: { a: 'V' }, notRead: ['G2/c'], fields: { Segments: '5' } } });
  }

  // 4. A time stamp channel as X (big-endian), units in DAQmx's words.
  {
    const n = 30;
    const t0 = tdmsTime('2025-06-01T12:00:00.000Z');
    const segs = [];
    const T = [];
    const t1 = [];
    const p = [];
    for (let k = 0; k < 2; k++) {
      const ts = range(n, (i) => { const j = k * n + i; return { s: t0.s + BigInt(j >> 1), frac: (j % 2 ? 1n << 63n : 0n) + BigInt(j * 12345) * 1000003n }; });
      T.push(...ts);
      const a = sine(n, 1, 20, k).map((x) => x + 25);
      const b = sine(n, 2, 1000, k).map((x) => x + 101325);
      t1.push(...a);
      p.push(...b.map(Math.fround));
      const data = Buffer.concat([values('ts', ts, true), values('f64', a, true), values('f32', b, true)]);
      segs.push(k === 0 ? segment({ be: true, data, objects: [{ g: 'Log', c: 'Time', idx: { type: 'ts', n } }, { g: 'Log', c: 'T1', idx: { type: 'f64', n }, props: [['unit_string', 'str', 'Deg C']] }, { g: 'Log', c: 'P', idx: { type: 'f32', n }, props: [['unit_string', 'str', 'Pascals']] }] }) : segment({ be: true, data }));
    }
    const rel = T.map((t) => Number(t.s - T[0].s) + Number(t.frac) / 2 ** 64 - Number(T[0].frac) / 2 ** 64);
    files.push({ name: 'timestamps.tdms', bytes: Buffer.concat(segs), want: { channels: { T1: t1, P: p }, x: { values: rel }, xName: 'Time', xUnit: 's', timeOrigin: epochOf(T[0]), units: { T1: '°C', P: 'Pa' } } });
  }

  // 5. A writer that stopped: the last segment's next offset is all ones and the file ends inside its second chunk
  //    (contiguous, two channels: whole chunks are read).
  {
    const n = 64;
    const A = [];
    const B = [];
    const chunk = (k) => {
      const a = sine(n, 1, 1, k);
      const b = sine(n, 3, 2, k);
      return [a, b, Buffer.concat([values('f64', a), values('f64', b)])];
    };
    const c = [0, 1, 2, 3].map(chunk);
    for (const [a, b] of c.slice(0, 3)) { A.push(...a); B.push(...b); }
    const objs = [{ g: 'Run', c: 'A', idx: { type: 'f64', n }, props: [['wf_increment', 'f64', 0.01]] }, { g: 'Run', c: 'B', idx: { type: 'f64', n }, props: [['wf_increment', 'f64', 0.01]] }];
    const s1 = segment({ objects: objs, data: Buffer.concat([c[0][2], c[1][2]]) });
    const s2 = segment({ data: Buffer.concat([c[2][2], c[3][2]]), next: 'ff' });
    files.push({ name: 'truncated.tdms', bytes: Buffer.concat([s1, s2.subarray(0, s2.length - 64 * 8 - 100)]), want: { channels: { A, B }, x: { t0: 0, dt: 0.01, n: 3 * n }, xName: 'Time', xUnit: 's', warn: /cut off/, prefix: true } });
  }

  // 6. Interleaved, the last segment's next offset past the end of the file, cut inside a row: whole rows are read.
  {
    const n = 100;
    const cols = (k) => [0, 1, 2].map((j) => ['i16', int(n, -32768, 32767, k * 3 + j)]);
    const s1c = cols(0);
    const s2c = cols(1);
    const s1 = segment({ inter: true, data: interleave(s1c), objects: ['x', 'y', 'z'].map((c) => ({ g: 'I', c, idx: { type: 'i16', n } })) });
    const s2 = segment({ inter: true, data: interleave(s2c) });
    const cut = s2.length - 6 * 37 - 4;
    const rows2 = Math.floor((cut - 28) / 6);
    const want = Object.fromEntries(['x', 'y', 'z'].map((c, j) => [c, [...s1c[j][1], ...s2c[j][1].slice(0, rows2)]]));
    files.push({ name: 'truncated-interleaved.tdms', bytes: Buffer.concat([s1, s2.subarray(0, cut)]), want: { channels: want, x: { index: n + rows2 }, xName: 'Sample', xUnit: '', warn: /cut off/ } });
  }

  // 7. DAQmx raw data (format-changing scalers, one raw buffer of 8-byte rows): a linear scale, a polynomial on a
  //    linear one, a plain-typed channel read from its scaler as it is; three segments, the second with "as before"
  //    indexes, the third without metadata.
  {
    const n = 100;
    const lin = [3.0517578125e-4, 0.01];
    const poly = [0.5, 2, -0.25, 0.125];
    const wantA = [];
    const wantB = [];
    const wantC = [];
    const segs = [];
    const daq = (type, off, id) => ({ daqmx: 'format', type, n, scalers: [{ type: type === 'daqmx' ? 'i16' : 'i32', off, id }], widths: [8] });
    for (let k = 0; k < 3; k++) {
      const a = int(n, -32768, 32767, k);
      const b = int(n, -32768, 32767, k + 7);
      const c = int(n, -2147483648, 2147483647, k + 11);
      const rows = new Out(false);
      for (let i = 0; i < n; i++) rows.num('i16', a[i]).num('i16', b[i]).num('i32', c[i]);
      wantA.push(...a.map((x) => x * lin[0] + lin[1]));
      wantB.push(...b.map((x) => { const y = x * lin[0] + lin[1]; let r = poly[3]; for (let j = 2; j >= 0; j--) r = poly[j] + r * y; return r; }));
      wantC.push(...c);
      const data = rows.buf();
      const wf = [['wf_increment', 'f64', 1e-5], ['wf_start_time', 'ts', tdmsTime('2026-03-04T05:06:07.000Z')]];
      if (k === 0) {
        segs.push(segment({ data, objects: [
          { g: 'Dev', c: 'ai0', idx: daq('daqmx', 0, 0), props: [...wf, ['NI_Scaling_Status', 'str', 'unscaled'], ['NI_Number_Of_Scales', 'u32', 2], ['NI_Scale[1]_Scale_Type', 'str', 'Linear'], ['NI_Scale[1]_Linear_Slope', 'f64', lin[0]], ['NI_Scale[1]_Linear_Y_Intercept', 'f64', lin[1]], ['NI_Scale[1]_Linear_Input_Source', 'u32', 0], ['unit_string', 'str', 'Volts']] },
          { g: 'Dev', c: 'ai1', idx: daq('daqmx', 2, 0), props: [...wf, ['NI_Scaling_Status', 'str', 'unscaled'], ['NI_Number_Of_Scales', 'u32', 3], ['NI_Scale[1]_Scale_Type', 'str', 'Linear'], ['NI_Scale[1]_Linear_Slope', 'f64', lin[0]], ['NI_Scale[1]_Linear_Y_Intercept', 'f64', lin[1]], ['NI_Scale[1]_Linear_Input_Source', 'u32', 0], ['NI_Scale[2]_Scale_Type', 'str', 'Polynomial'], ['NI_Scale[2]_Polynomial_Coefficients_Size', 'u32', 4], ...poly.map((p, j) => [`NI_Scale[2]_Polynomial_Coefficients[${j}]`, 'f64', p]), ['NI_Scale[2]_Polynomial_Input_Source', 'u32', 1], ['unit_string', 'str', 'Newtons']] },
          { g: 'Dev', c: 'ctr', idx: daq('i32', 4, 0), props: wf },
        ] }));
      } else if (k === 1) segs.push(segment({ data, newList: false, objects: ['ai0', 'ai1', 'ctr'].map((c) => ({ g: 'Dev', c, idx: 'same' })) }));
      else segs.push(segment({ data }));
    }
    files.push({ name: 'daqmx.tdms', bytes: Buffer.concat(segs), want: { channels: { ai0: wantA, ai1: wantB, ctr: wantC }, x: { t0: 0, dt: 1e-5, n: 3 * n }, xName: 'Time', xUnit: 's', timeOrigin: null, units: { ai0: 'V', ai1: 'N', ctr: '' }, fields: { Layout: 'DAQmx raw' } } });
  }

  // 8. DAQmx digital line scalers: three lines of a 2-byte row (bits 0 and 1 of byte 0, bit 1 of byte 1).
  {
    const n = 200;
    const raw = int(n, 0, 65535, 3);
    const line = (bit) => raw.map((v) => (v >> bit) & 1);
    const data = values('u16', raw);
    const dig = (bit, id) => ({ daqmx: 'digital', type: 'u8', n, scalers: [{ type: 'u8', bit, id }], widths: [2] });
    const objects = [[0, 'line0'], [1, 'line1'], [9, 'line9']].map(([bit, c]) => ({ g: 'DI', c, idx: dig(bit, 0), props: [['wf_increment', 'f64', 1e-6]] }));
    files.push({ name: 'daqmx-digital.tdms', bytes: segment({ objects, data }), want: { channels: { line0: line(0), line1: line(1), line9: line(9) }, x: { t0: 0, dt: 1e-6, n }, xName: 'Time', xUnit: 's', digital: ['line0', 'line1', 'line9'] } });
  }

  // 9. NI scaling on plain data: a channel's own linear scale, a group's, one already scaled, one of a type the reader
  //    does not apply (read unscaled).
  {
    const n = 80;
    const a = int(n, -32768, 32767, 1);
    const g = sine(n, 2, 3);
    const d = sine(n, 1, 4);
    const m = int(n, -32768, 32767, 2);
    const objects = [
      { g: 'T', props: [['NI_Number_Of_Scales', 'u32', 1], ['NI_Scale[0]_Scale_Type', 'str', 'Linear'], ['NI_Scale[0]_Linear_Slope', 'f64', -2], ['NI_Scale[0]_Linear_Y_Intercept', 'f64', 0.5]] },
      { g: 'S', c: 'own', idx: { type: 'i16', n }, props: [['NI_Scaling_Status', 'str', 'unscaled'], ['NI_Number_Of_Scales', 'u32', 1], ['NI_Scale[0]_Scale_Type', 'str', 'Linear'], ['NI_Scale[0]_Linear_Slope', 'f64', 0.001], ['NI_Scale[0]_Linear_Y_Intercept', 'f64', -1.5], ['unit_string', 'str', 'Volts']] },
      { g: 'T', c: 'group', idx: { type: 'f64', n } },
      { g: 'S', c: 'done', idx: { type: 'f64', n }, props: [['NI_Scaling_Status', 'str', 'scaled'], ['NI_Number_Of_Scales', 'u32', 1], ['NI_Scale[0]_Scale_Type', 'str', 'Linear'], ['NI_Scale[0]_Linear_Slope', 'f64', 10], ['NI_Scale[0]_Linear_Y_Intercept', 'f64', 1]] },
      { g: 'S', c: 'odd', idx: { type: 'i16', n }, props: [['NI_Number_Of_Scales', 'u32', 1], ['NI_Scale[0]_Scale_Type', 'str', 'Mystery'], ['unit_string', 'str', 'Volts']] },
    ];
    const data = Buffer.concat([values('i16', a), values('f64', g), values('f64', d), values('i16', m)]);
    files.push({ name: 'scaled.tdms', bytes: segment({ objects, data }), want: { channels: { 'S/own': a.map((x) => x * 0.001 + -1.5), 'T/group': g.map((x) => x * -2 + 0.5), 'S/done': d, 'S/odd': m }, x: { index: n }, xName: 'Sample', xUnit: '', units: { 'S/own': 'V', 'S/odd': '' }, warn: /S\/odd uses Mystery scaling/ } });
  }

  files.push(clockFile());
  return files;
}

/** The file of the ui areas: two channels in volts over 1 s with a start time, so X shows clock time. */
export function clockFile() {
  const n = 1000;
  const start = tdmsTime('2026-12-07T09:30:00.000Z');
  const a = sine(n, 5, 1.2);
  const b = sine(n, 5, 0.8, 1);
  const wf = [['wf_increment', 'f64', 1e-3], ['wf_start_offset', 'f64', 0], ['wf_start_time', 'ts', start], ['unit_string', 'str', 'Volts']];
  const objects = [
    { props: [['name', 'str', 'bench run'], ['Author', 'str', 'harness']] },
    { g: 'Measured', props: [['Operator', 'str', 'N1c-2']] },
    { g: 'Measured', c: 'Ch1', idx: { type: 'f64', n }, props: wf },
    { g: 'Measured', c: 'Ch2', idx: { type: 'f64', n }, props: wf },
  ];
  return { name: 'clock.tdms', bytes: segment({ objects, data: Buffer.concat([values('f64', a), values('f64', b)]) }), want: { channels: { Ch1: a, Ch2: b }, x: { t0: 0, dt: 1e-3, n }, xName: 'Time', xUnit: 's', timeOrigin: epochOf(start), units: { Ch1: 'V', Ch2: 'V' }, fields: { '@Author': 'harness', 'Measured@Operator': 'N1c-2' } } };
}

/** Files that must stop with a reason (a FormatError or a limit), never hang or allocate what they claim. */
export function tdmsHostile() {
  const one = (objects, data, more = {}) => segment({ objects, data, ...more });
  const ch = (c, idx, props = []) => ({ g: 'G', c, idx, props });
  const f64 = (n) => values('f64', range(n, (i) => i));
  const meta = (fn) => { const o = new Out(false); fn(o); return o.buf(); };
  return [
    { name: 'objects-2^31.tdms', bytes: one(null, Buffer.alloc(0), { metaOverride: meta((o) => o.num('u32', 0x7fffffff)) }), why: /objects/ },
    { name: 'properties-2^31.tdms', bytes: one(null, Buffer.alloc(0), { metaOverride: meta((o) => o.num('u32', 1).str("/'G'").num('u32', 0xffffffff).num('u32', 0x7fffffff)) }), why: /properties/ },
    { name: 'path-4GiB.tdms', bytes: one(null, Buffer.alloc(0), { metaOverride: meta((o) => o.num('u32', 1).num('u32', 0xfffffff0).raw(Buffer.alloc(12))) }), why: /metadata ends/ },
    { name: 'same-unseen.tdms', bytes: one([ch('a', 'same')], f64(4)), why: /never had/ },
    { name: 'dims-2.tdms', bytes: one([ch('a', { type: 'f64', n: 4, dim: 2 })], f64(8)), why: /dimensions/ },
    { name: 'extended.tdms', bytes: one([ch('a', { type: 'ext', n: 4 })], Buffer.alloc(64)), why: /extended/ },
    { name: 'interleaved-unequal.tdms', bytes: one([ch('a', { type: 'f64', n: 4 }), ch('b', { type: 'f64', n: 5 })], f64(9), { inter: true }), why: /different numbers/ },
    { name: 'daqmx-past-row.tdms', bytes: one([ch('a', { daqmx: 'format', type: 'daqmx', n: 4, scalers: [{ type: 'i32', off: 6, id: 0 }], widths: [8] })], Buffer.alloc(32)), why: /past its/ },
    { name: 'daqmx-width-0.tdms', bytes: one([ch('a', { daqmx: 'format', type: 'daqmx', n: 4, scalers: [{ type: 'u8', off: 0, id: 0 }], widths: [0] })], Buffer.alloc(32)), why: /past its|bytes per row/ },
    { name: 'meta-past-end.tdms', bytes: (() => { const b = one([ch('a', { type: 'f64', n: 4 })], f64(4)); b.writeBigUInt64LE(1n << 40n, 20); b.writeBigUInt64LE(1n << 41n, 12); return b; })(), why: /ends inside its first segment/ },
    { name: 'meta-over-next.tdms', bytes: (() => { const b = one([ch('a', { type: 'f64', n: 4 })], f64(4)); b.writeBigUInt64LE(10n, 12); return b; })(), why: /more metadata/ },
    { name: 'values-2^50.tdms', bytes: one([ch('a', { type: 'f64', n: 2 ** 50 }), ch('b', { type: 'f64', n: 2 ** 50 })], f64(4)), why: /no channel with values/ },
    { name: 'strings-only.tdms', bytes: one([ch('s', { type: 'str', n: 1, bytes: 8 })], Buffer.from([4, 0, 0, 0, 0x61, 0x62, 0x63, 0x64])), why: /text/ },
    { name: 'lead-in-cut.tdms', bytes: (() => { const b = Buffer.alloc(20); b.write('TDSm'); b.writeUInt32LE(0x0e, 4); b.writeUInt32LE(4713, 8); return b; })(), why: /shorter than a segment/ },
  ];
}
