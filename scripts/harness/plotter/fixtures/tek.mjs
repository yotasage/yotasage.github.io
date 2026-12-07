// N1b-4: synthetic Tektronix `.wfm` and `.isf` files written from the documented layouts, with the values they must
// read to. `.wfm`: Tektronix's "Reference Waveform File Format" manual as RigolWFM's Kaitai descriptions and
// libtekwfm3's wfm.h give it (notes-N1b.md "N1b-4"), written field by field with a cursor, so no offset is shared with
// the reader. `.isf`: the `WFMPre`/`WFMOutpre` preamble in long or short names and the `:CURVE #<n><count>` block (as
// RigolWFM's tests/test_isf.py builds one, BSD-3).

const FORMATS_V3 = ['int16', 'int32', 'uint32', 'uint64', 'float32', 'float64', 'uint8', 'int8'];
const BYTES = { int8: 1, uint8: 1, int16: 2, uint16: 2, int32: 4, uint32: 4, uint64: 8, float32: 4, float64: 8 };

class Writer {
  constructor(le) {
    this.le = le;
    this.parts = [];
    this.at = 0;
  }
  raw(u8) { this.parts.push(u8); this.at += u8.length; }
  num(kind, v) {
    const n = { u1: 1, u2: 2, s2: 2, u4: 4, s4: 4, f4: 4, f8: 8, u8: 8 }[kind];
    const b = new Uint8Array(n);
    const d = new DataView(b.buffer);
    if (kind === 'u1') d.setUint8(0, v);
    else if (kind === 'u2') d.setUint16(0, v, this.le);
    else if (kind === 's2') d.setInt16(0, v, this.le);
    else if (kind === 'u4') d.setUint32(0, v >>> 0, this.le);
    else if (kind === 's4') d.setInt32(0, v, this.le);
    else if (kind === 'f4') d.setFloat32(0, v, this.le);
    else if (kind === 'f8') d.setFloat64(0, v, this.le);
    else d.setBigUint64(0, BigInt(v), this.le);
    this.raw(b);
  }
  str(s, n) { const b = new Uint8Array(n); for (let i = 0; i < Math.min(n, s.length); i++) b[i] = s.charCodeAt(i); this.raw(b); }
  bytes() { const out = new Uint8Array(this.at); let o = 0; for (const p of this.parts) { out.set(p, o); o += p.length; } return out; }
}

function put(d, at, type, code, le) {
  switch (type) {
    case 'int8': d.setInt8(at, code); break;
    case 'uint8': d.setUint8(at, code); break;
    case 'int16': d.setInt16(at, code, le); break;
    case 'uint16': d.setUint16(at, code, le); break;
    case 'int32': d.setInt32(at, code, le); break;
    case 'uint32': d.setUint32(at, code, le); break;
    case 'uint64': d.setBigUint64(at, BigInt(code), le); break;
    case 'float32': d.setFloat32(at, code, le); break;
    default: d.setFloat64(at, code, le);
  }
}

/** Codes of a type (k-th sample of frame f), the decoded number they stand for (float32 rounded as stored). */
export function tekCode(type, k, f = 0) {
  const s = Math.sin(0.05 * k + f);
  switch (type) {
    case 'int8': return Math.round(100 * s);
    case 'uint8': return 128 + Math.round(100 * s);
    case 'int16': return Math.round(30000 * s);
    case 'uint16': return 32768 + Math.round(30000 * s);
    case 'int32': return Math.round(2e9 * s);
    case 'uint32': return 2147483648 + Math.round(2e9 * s);
    case 'uint64': return 1000000 + Math.round(1e6 * s);
    case 'float32': return Math.fround(0.7 * s);
    default: return 0.7 * s + 1e-9 * k;
  }
}

function tekmeta(meta, le) {
  const w = new Writer(le);
  w.str('tekmeta!', 8);
  const entries = Object.entries(meta);
  w.num('u4', entries.length);
  for (const [k, v] of entries) {
    w.num('u4', k.length);
    w.str(k, k.length);
    if (typeof v === 'string') { w.num('u1', 1); w.num('u4', v.length); w.str(v, v.length); }
    else if (Number.isInteger(v)) { w.num('u1', 2); w.num('s4', v); }
    else { w.num('u1', 3); w.num('f8', v); }
  }
  return w.bytes();
}

/**
 * A `.wfm`: `{ version 1|2|3, le, type, points, frames, pre, post (charge points), label, yScale, yOffset, xScale,
 * xOffset, dataType (2 vector, 6 digital), storage, meta, codes(k, f), set: overrides of header fields by name }`.
 * Returns `{ bytes, expect: { n, x0, dx, channels: [{ name, values }] } }` (analog frames; digital and IQ in `lines`/`iq`).
 */
export function tekWfmBytes(o = {}) {
  const version = o.version ?? 3;
  const le = o.le ?? true;
  const type = o.type ?? 'int16';
  const bpp = o.bpp ?? BYTES[type];
  const n = o.points ?? 500;
  const F = o.frames ?? 1;
  const pre = o.pre ?? 16;
  const post = o.post ?? 16;
  const set = o.set ?? {};
  const fmtCode = set.format ?? (version === 3 ? FORMATS_V3.indexOf(type) : FORMATS_V3.slice(0, 6).indexOf(type));
  if (fmtCode < 0 && set.format === undefined) throw new Error(`no format code for ${type} in WFM#00${version}`);
  const yScale = o.yScale ?? 1.5e-5;
  const yOffset = o.yOffset ?? 0.0125;
  const xScale = o.xScale ?? 4e-10;
  const xOffset = o.xOffset ?? -1e-7;
  const codeOf = o.codes ?? ((k, f) => tekCode(type, k, f));
  const frameBytes = (pre + n + post) * bpp;
  const curve = (w) => {
    w.num('u4', 0); // state flags
    w.num('s4', 0); // checksum type
    w.num('s2', 0);
    w.num('u4', set.preStart ?? 0);
    w.num('u4', set.dataStart ?? pre * bpp);
    w.num('u4', set.postStart ?? (pre + n) * bpp);
    w.num('u4', set.postStop ?? frameBytes);
    w.num('u4', set.end ?? frameBytes);
  };
  const updateSpec = (w, f) => { w.num('u4', 0); w.num('f8', 0.25); w.num('f8', 0.125 + f * 1e-6); w.num('s4', 1767225600 + f); };
  const userView = (w) => { w.num('f8', 1); w.str('', 20); w.num('f8', 0); if (version === 3) w.num('f8', 1); else w.num('u4', 1); w.num('f8', 50); w.num('f8', 0); };
  const expDim = (w, scale, offset, units, fmt, storage) => {
    w.num('f8', scale); w.num('f8', offset); w.num('u4', 0); w.str(units, 20);
    w.num('f8', -1); w.num('f8', 1); w.num('f8', 1); w.num('f8', 0);
    w.num('s4', fmt); w.num('s4', storage);
    for (let i = 0; i < 5; i++) w.num('u4', 0); // null value, over, under, high, low range
    userView(w);
  };
  const impDim = (w, scale, offset, size, units) => {
    w.num('f8', scale); w.num('f8', offset); w.num('u4', size); w.str(units, 20);
    w.num('f8', 0); w.num('f8', 0); w.num('f8', 0); w.num('f8', 0);
    w.num('u4', 1); // spacing
    userView(w);
  };

  const h = new Writer(le);
  // Waveform header from 78: reference file data.
  h.num('s4', set.setType ?? (F > 1 ? 1 : 0));
  h.num('u4', 1); h.num('u8', 7); h.num('u8', 9); h.num('s4', 0); h.num('s4', 0);
  h.num('u4', 1); // update spec count
  h.num('u4', set.impCount ?? 1);
  h.num('u4', set.expCount ?? 1);
  h.num('s4', o.dataType ?? 2);
  h.num('u8', 0); h.num('u4', 0); h.num('u4', 0);
  h.num('u4', set.curveRefs ?? 1);
  h.num('u4', F > 1 ? F : 0); h.num('u4', F > 1 ? F : 0);
  if (version >= 2) h.num('u2', 0); // summary frame
  h.num('s4', 0); h.num('u8', 0); // pixmap format, max value
  expDim(h, yScale, yOffset, o.yUnit ?? 'V', fmtCode, o.storage ?? 0);
  expDim(h, 0, 0, '', version === 3 ? 9 : 6, 0);
  impDim(h, xScale, xOffset, n + pre + post, o.xUnit ?? 's');
  impDim(h, 0, 0, 0, '');
  for (let t = 0; t < 2; t++) { h.num('u4', 1); h.num('s4', 1); h.num('s4', 0); }
  updateSpec(h, 0);
  curve(h);
  for (let f = 1; f < F; f++) updateSpec(h, f);
  for (let f = 1; f < F; f++) curve(h);
  const header = h.bytes();
  const curveAt = set.curveAt ?? 78 + header.length;

  const curveBytes = new Uint8Array(F * frameBytes);
  const cv = new DataView(curveBytes.buffer);
  for (let f = 0, at = 0; f < F; f++) {
    for (let k = 0; k < pre; k++, at += bpp) put(cv, at, type, codeOf(0, f), le);
    for (let k = 0; k < n; k++, at += bpp) put(cv, at, type, codeOf(k, f), le);
    for (let k = 0; k < post; k++, at += bpp) put(cv, at, type, codeOf(n - 1, f), le);
  }
  const meta = o.meta ? tekmeta(o.meta, le) : new Uint8Array(0);

  const s = new Writer(le);
  s.raw(le ? Uint8Array.of(0x0f, 0x0f) : Uint8Array.of(0xf0, 0xf0));
  s.str(`:WFM#00${version}`, 8);
  const endOfChecksum = 78 + header.length + curveBytes.length + 8;
  const toEof = endOfChecksum - 15;
  s.num('u1', String(toEof).length);
  s.num('s4', toEof);
  s.num('u1', set.bppField ?? bpp);
  s.num('s4', curveAt);
  s.num('s4', 1); s.num('f4', 0); s.num('f8', 1); s.num('f4', 0);
  s.str(o.label ?? '', 32);
  s.num('u4', set.ffm1 ?? F - 1);
  s.num('u2', 90);
  s.raw(header);
  s.raw(curveBytes);
  // The checksum: the sum of every byte before it, as an unsigned 64-bit number (the public files show it starts at 0).
  let sum = 0;
  for (const part of s.parts) for (let i = 0; i < part.length; i++) sum += part[i];
  s.num('u8', sum);
  s.raw(meta);
  let bytes = s.bytes();
  if (o.cut) bytes = bytes.subarray(0, bytes.length - o.cut - meta.length);
  const channels = [];
  for (let f = 0; f < F; f++) channels.push({ name: F > 1 ? `${o.label || 'CH1'} frame ${f + 1}` : o.label || 'CH1', codes: Array.from({ length: n }, (_, k) => codeOf(k, f)) });
  for (const ch of channels) ch.values = ch.codes.map((code) => yScale * Number(code) + yOffset);
  return { bytes, expect: { n, x0: xOffset, dx: xScale, yScale, yOffset, channels } };
}

const isfNum = (v) => v.toExponential(6).toUpperCase().replace(/E\+?/, 'E');

/**
 * An `.isf`: `{ bytes 1|2|4|8, fmt RI|RP|FP, order MSB|LSB, points, ptFmt Y|ENV, short (short names), path (':WFMPRE:'
 * …), ymult, yoff, yzero, xincr, xzero, ptOff, channel, nrPt (override), header (extra text), count (override of the
 * block's byte count) }`. Returns `{ bytes, expect: { rows, x0, dx, channels: [{ name, values }] } }` with every value
 * worked out from the field texts as the manual writes them: y = YZERO + YMULT·(raw − YOFF), t = XZERO + XINCR·(i − PT_OFF).
 */
export function isfBytes(o = {}) {
  const nb = o.bytes ?? 2;
  const fmt = o.fmt ?? 'RI';
  const order = o.order ?? 'MSB';
  const n = o.points ?? 1000;
  const env = o.ptFmt === 'ENV';
  const type = fmt === 'FP' ? (nb === 8 ? 'float64' : 'float32') : `${fmt === 'RP' ? 'uint' : 'int'}${8 * nb}`;
  const t = {
    ymult: isfNum(o.ymult ?? (nb === 1 ? 4e-3 : 1.5625e-5)),
    yoff: isfNum(o.yoff ?? (fmt === 'RP' ? (nb === 1 ? 128 : 32768) : 0)),
    yzero: isfNum(o.yzero ?? 0.01),
    xincr: isfNum(o.xincr ?? 4e-9),
    xzero: isfNum(o.xzero ?? -2e-6),
    ptOff: String(o.ptOff ?? 0),
  };
  const ch = o.channel ?? 'Ch1';
  const wfid = `${ch}, DC coupling, 2.000V/div, 4.000us/div, ${n} points, ${env ? 'Pk Detect' : 'Sample'} mode`;
  const names = o.short
    ? ['BYT_N', 'BIT_N', 'ENC', 'BN_F', 'BYT_O', 'WFI', 'NR_P', 'PT_F', 'XUN', 'XIN', 'XZE', 'PT_O', 'YUN', 'YMU', 'YOF', 'YZE']
    : ['BYT_NR', 'BIT_NR', 'ENCDG', 'BN_FMT', 'BYT_OR', 'WFID', 'NR_PT', 'PT_FMT', 'XUNIT', 'XINCR', 'XZERO', 'PT_OFF', 'YUNIT', 'YMULT', 'YOFF', 'YZERO'];
  const values = [nb, 8 * nb, o.encoding ?? 'BIN', fmt, order, `"${wfid}"`, o.nrPt ?? n, env ? 'ENV' : 'Y', '"s"', t.xincr, t.xzero, t.ptOff, '"V"', t.ymult, t.yoff, t.yzero];
  const path = o.path ?? (o.short ? ':WFMP:' : ':WFMPRE:');
  const header = `${path}${names.map((k, i) => `${k} ${values[i]}`).join(';')};${o.header ?? ''}${o.short ? ':CURV' : ':CURVE'} `;
  const le = order === 'LSB';
  const codes = [];
  for (let k = 0; k < n; k++) {
    let c = tekCode(type, k);
    if (env) c = tekCode(type, k >> 1) + (k & 1 ? (type.startsWith('float') ? 0.25 : 5) : 0);
    codes.push(c);
  }
  // RigolWFM strips trailing CR/LF bytes off the block (isf.py), so the last sample's last byte is kept away from them.
  if (codes.length) codes[codes.length - 1] = type.startsWith('float') ? 0.5 : (fmt === 'RP' ? 100 : 33);
  const data = new Uint8Array(n * nb);
  const dv = new DataView(data.buffer);
  codes.forEach((c, k) => put(dv, k * nb, type, c, le));
  const count = String(o.count ?? data.length);
  const head = `${header}#${count.length}${count}`;
  const bytes = new Uint8Array(head.length + data.length + 1);
  for (let i = 0; i < head.length; i++) bytes[i] = head.charCodeAt(i);
  bytes.set(data, head.length);
  bytes[bytes.length - 1] = 0x0a;
  const num = (s) => Number(s);
  const y = (raw) => num(t.yzero) + num(t.ymult) * (raw - num(t.yoff));
  const name = /^ch\s*(\d+)$/i.test(ch) ? `CH${/\d+/.exec(ch)[0]}` : ch;
  const rows = env ? n >> 1 : n;
  const channels = env
    ? [{ name: `${name} min`, values: Array.from({ length: rows }, (_, i) => y(codes[2 * i])) }, { name: `${name} max`, values: Array.from({ length: rows }, (_, i) => y(codes[2 * i + 1])) }]
    : [{ name, values: codes.map(y) }];
  const dx = num(t.xincr) * (env ? 2 : 1);
  return { bytes, type, expect: { rows, x0: num(t.xzero) - num(t.ptOff) * num(t.xincr), dx, xAt: (i) => num(t.xzero) + num(t.xincr) * ((env ? 2 * i : i) - num(t.ptOff)), channels } };
}
