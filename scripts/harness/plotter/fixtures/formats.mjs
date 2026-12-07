// Byte-level writers for the fixture formats (NPY, ZIP/NPZ incl. ZIP64, WAV, SPICE .raw headers). Dependency-free;
// shared by generate.mjs and check.mjs (which builds small hostile archives on the fly).

import { crc32, deflateRawSync, deflateSync } from 'node:zlib';

/** A NumPy .npy v1.0 file: header padded so the data starts on a 64-byte boundary. */
export function npyHeader(descr, shape) {
  const shapeText = shape.length === 1 ? `(${shape[0]},)` : `(${shape.join(', ')})`;
  let dict = `{'descr': '${descr}', 'fortran_order': False, 'shape': ${shapeText}, }`;
  const total = 10 + dict.length + 1;
  dict += ' '.repeat((64 - (total % 64)) % 64) + '\n';
  const out = Buffer.alloc(10 + dict.length);
  out[0] = 0x93;
  out.write('NUMPY', 1, 'latin1');
  out[6] = 1;
  out[7] = 0;
  out.writeUInt16LE(dict.length, 8);
  out.write(dict, 10, 'latin1');
  return out;
}

export function npyBytes(arr, shape = [arr.length]) {
  const descr = arr instanceof Float32Array ? '<f4' : '<f8';
  return Buffer.concat([npyHeader(descr, shape), Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength)]);
}

/**
 * A ZIP archive in memory. Each entry: { name, data, method: 0 | 8, claimSize?: number } where claimSize, when set,
 * is written as the uncompressed size (through a ZIP64 extra field and ZIP64 end records), whatever the data is.
 */
export function zipBytes(entries) {
  const parts = [];
  const central = [];
  let offset = 0;
  let zip64 = false;
  for (const e of entries) {
    const name = Buffer.from(e.name, 'utf8');
    const raw = Buffer.from(e.data);
    const body = e.method === 8 ? deflateRawSync(raw) : raw;
    const crc = crc32(raw) >>> 0;
    const big = e.claimSize !== undefined;
    if (big) zip64 = true;
    const usize = big ? e.claimSize : raw.length;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(big ? 45 : 20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(e.method, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(big ? 0xffffffff : usize, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    parts.push(local, name, body);
    const extra = big ? Buffer.alloc(12) : Buffer.alloc(0);
    if (big) {
      extra.writeUInt16LE(1, 0);
      extra.writeUInt16LE(8, 2);
      extra.writeBigUInt64LE(BigInt(usize), 4);
    }
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(big ? 45 : 20, 4);
    cd.writeUInt16LE(big ? 45 : 20, 6);
    cd.writeUInt16LE(0x0800, 8);
    cd.writeUInt16LE(e.method, 10);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(body.length, 20);
    cd.writeUInt32LE(big ? 0xffffffff : usize, 24);
    cd.writeUInt16LE(name.length, 28);
    cd.writeUInt16LE(extra.length, 30);
    cd.writeUInt32LE(offset, 42);
    central.push(cd, name, extra);
    offset += 30 + name.length + body.length;
  }
  const cdBuf = Buffer.concat(central);
  const tail = [];
  if (zip64) {
    const e64 = Buffer.alloc(56);
    e64.writeUInt32LE(0x06064b50, 0);
    e64.writeBigUInt64LE(44n, 4);
    e64.writeUInt16LE(45, 12);
    e64.writeUInt16LE(45, 14);
    e64.writeBigUInt64LE(BigInt(entries.length), 24);
    e64.writeBigUInt64LE(BigInt(entries.length), 32);
    e64.writeBigUInt64LE(BigInt(cdBuf.length), 40);
    e64.writeBigUInt64LE(BigInt(offset), 48);
    const loc = Buffer.alloc(20);
    loc.writeUInt32LE(0x07064b50, 0);
    loc.writeBigUInt64LE(BigInt(offset + cdBuf.length), 8);
    loc.writeUInt32LE(1, 16);
    tail.push(e64, loc);
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cdBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, cdBuf, ...tail, end]);
}

/** RIFF WAVE header for IEEE float32 samples (format 3), `channels` interleaved, `frames` frames. */
export function wavFloat32Header(channels, sampleRate, frames) {
  const dataBytes = frames * channels * 4;
  const h = Buffer.alloc(44);
  h.write('RIFF', 0, 'latin1');
  h.writeUInt32LE(36 + dataBytes, 4);
  h.write('WAVE', 8, 'latin1');
  h.write('fmt ', 12, 'latin1');
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(3, 20);
  h.writeUInt16LE(channels, 22);
  h.writeUInt32LE(sampleRate, 24);
  h.writeUInt32LE(sampleRate * channels * 4, 28);
  h.writeUInt16LE(channels * 4, 32);
  h.writeUInt16LE(32, 34);
  h.write('data', 36, 'latin1');
  h.writeUInt32LE(dataBytes, 40);
  return h;
}

/** ngspice-style binary .raw header (ASCII, LF), every value float64. `vars`: [[name, type], ...]. */
export function ngspiceRawHeader(title, vars, points) {
  const lines = [
    `Title: ${title}`,
    'Date: Fri Dec  4 12:00:00  2026',
    'Command: ngspice-47 (imitated by the plotter harness)',
    'Plotname: Transient Analysis',
    'Flags: real',
    `No. Variables: ${vars.length}`,
    `No. Points: ${String(points).padEnd(8)}`,
    'Variables:',
    ...vars.map(([n, t], i) => `\t${i}\t${n}\t${t}`),
    'Binary:',
    '',
  ];
  return Buffer.from(lines.join('\n'), 'latin1');
}

/** LTspice-style binary .raw header: UTF-16LE text, time float64 and the other variables float32 on disk. */
export function ltspiceRawHeader(title, vars, points) {
  const lines = [
    `Title: ${title}`,
    'Date: Fri Dec  4 12:00:00 2026',
    'Plotname: Transient Analysis',
    'Flags: real forward',
    `No. Variables: ${vars.length}`,
    `No. Points: ${String(points).padStart(12)}`,
    'Offset:   0.0000000000000000e+000',
    'Command: Linear Technology Corporation LTspice (imitated by the plotter harness)',
    'Variables:',
    ...vars.map(([n, t], i) => `\t${i}\t${n}\t${t}`),
    'Binary:',
    '',
  ];
  return Buffer.from(lines.join('\n'), 'utf16le');
}

/**
 * Rohde & Schwarz RTB2000 header (`.BXM`/`.FXM`, N1r) as the scope writes it (firmware 02.202): XML declaration, one
 * `ReferenceCurveAttributes` group of ten `Prop`s. `dataFormat` 'UINT16' or 'REAL32'; `msbFirst` 1 for big-endian.
 * Numbers are written as given (strings pass through, numbers with `toExponential(7)`).
 */
export function rtbHeaderXml({ source = 'C1', xStart, xStop, yStart = -5, yStop = 5, recordLength, dataFormat = 'REAL32', msbFirst = 0, interleaved = 1, multi = 1, xUnit = 's', yUnit = 'V', fw = '02.202' }) {
  const n = (v) => (typeof v === 'number' ? v.toExponential(7) : v);
  const u = (unit) => (unit ? ` Unit="${unit}"` : '');
  return [
    '<?xml version="1.0" standalone="no"?>',
    '',
    `<Database FWVersion="${fw}" SaveItemType="Data">`,
    '\t<Group Name="ReferenceCurveAttributes" NofSubGroups="0" NofProperties="10">',
    `\t\t<Prop Name="Source" Value="${source}"/>`,
    `\t\t<Prop Name="XStart" Value="${n(xStart)}"${u(xUnit)}/>`,
    `\t\t<Prop Name="XStop" Value="${n(xStop)}"${u(xUnit)}/>`,
    `\t\t<Prop Name="BaseYStart" Value="${n(yStart)}"${u(yUnit)}/>`,
    `\t\t<Prop Name="BaseYStop" Value="${n(yStop)}"${u(yUnit)}/>`,
    `\t\t<Prop Name="RecordLength" Value="${recordLength}"/>`,
    `\t\t<Prop Name="InterleavedTraceCount" Value="${interleaved}"/>`,
    `\t\t<Prop Name="MultiChannelExport" Value="${multi}"/>`,
    `\t\t<Prop Name="DataFormat" Value="${dataFormat}"/>`,
    `\t\t<Prop Name="MSBFirst" Value="${msbFirst}"/>`,
    '\t</Group>',
    '</Database>',
    '',
  ].join('\n');
}

/** RTB2000 data bytes: `values` are codes (UINT16) or volts (REAL32), from index `from` for `count` samples. */
export function rtbDataBytes(values, dataFormat = 'REAL32', msbFirst = 0, from = 0, count = values.length - from) {
  const size = dataFormat === 'UINT16' ? 2 : 4;
  const b = Buffer.alloc(count * size);
  for (let i = 0; i < count; i++) {
    const v = typeof values === 'function' ? values(from + i) : values[from + i];
    if (size === 2) msbFirst ? b.writeUInt16BE(v, 2 * i) : b.writeUInt16LE(v, 2 * i);
    else msbFirst ? b.writeFloatBE(v, 4 * i) : b.writeFloatLE(v, 4 * i);
  }
  return b;
}

/** A number as the RTB2000 CSV prints it: `digits` after the point, upper-case `E`, two-digit exponent (`8.48633E-01`). */
export function rtbNumber(v, digits) {
  const [m, e] = v.toExponential(digits).split('e');
  const ex = Number(e);
  return `${m}E${ex < 0 ? '-' : '+'}${String(Math.abs(ex)).padStart(2, '0')}`;
}

/** The scope's CSV: `in s,<source> in V`, CRLF, time with 3 decimals of mantissa and volts with 5. */
export function rtbCsv(t, v, source = 'C1') {
  const lines = [`in s,${source} in V`];
  for (let i = 0; i < t.length; i++) lines.push(`${rtbNumber(t[i], 3)},${rtbNumber(v[i], 5)}`);
  return `${lines.join('\r\n')}\r\n`;
}

/**
 * N1b-2: a Keysight/Agilent (`AG`) or Rigol (`RG`) `.bin` from a description (layout in docs/plotter/notes-N1a.md
 * §2.1). `waveforms[]`: `type` (1 normal, 2 peak detect, 6 logic), `label`, `xIncrement`, `xOrigin`, `points` (the
 * header's count; the buffer's own by default), `segment`, `headerSize` (140), `buffers[]` of `{ type, bpp, bytes }`
 * (`bytes` the samples; `size` overrides the declared size, for hostile files). `fileSize` overrides the header's.
 */
export function keysightBinBytes({ cookie = 'AG', version = '10', fileSize, waveforms, trailing = null }) {
  const wide = version === '03';
  const parts = [];
  const fh = new Uint8Array(wide ? 16 : 12);
  const fv = new DataView(fh.buffer);
  fh.set([cookie.charCodeAt(0), cookie.charCodeAt(1), version.charCodeAt(0), version.charCodeAt(1)]);
  fv.setUint32(wide ? 12 : 8, waveforms.length, true);
  parts.push(fh);
  const text = (b, at, n, s) => { for (let i = 0; i < Math.min(n - 1, s.length); i++) b[at + i] = s.charCodeAt(i); };
  for (const w of waveforms) {
    const hs = w.headerSize ?? 140;
    const h = new Uint8Array(hs);
    const v = new DataView(h.buffer);
    const first = w.buffers[0];
    v.setUint32(0, hs, true);
    v.setUint32(4, w.type ?? 1, true);
    v.setUint32(8, w.buffers.length, true);
    v.setUint32(12, w.points ?? (first ? first.bytes.length / first.bpp : 0), true);
    v.setUint32(16, 1, true);
    v.setFloat32(20, (w.xIncrement ?? 1e-6) * 1000, true);
    v.setFloat64(24, w.xOrigin ?? 0, true);
    v.setFloat64(32, w.xIncrement ?? 1e-6, true);
    v.setFloat64(40, w.xOrigin ?? 0, true);
    v.setUint32(48, w.xUnits ?? 2, true);
    v.setUint32(52, w.yUnits ?? 1, true);
    text(h, 56, 16, '7 DEC 2026');
    text(h, 72, 16, '12:00:00');
    text(h, 88, 24, w.frame ?? 'DSOX1204G:SYNTH0001');
    text(h, 112, 16, w.label ?? '');
    v.setUint32(136, w.segment ?? 0, true);
    parts.push(h);
    for (const b of w.buffers) {
      const dh = new Uint8Array(wide ? 16 : 12);
      const dv = new DataView(dh.buffer);
      dv.setUint32(0, dh.length, true);
      dv.setUint16(4, b.type ?? 1, true);
      dv.setUint16(6, b.bpp, true);
      const size = b.size ?? b.bytes.length;
      if (wide) { dv.setUint32(8, size % 2 ** 32, true); dv.setUint32(12, Math.floor(size / 2 ** 32), true); } else dv.setUint32(8, size, true);
      parts.push(dh, b.bytes);
    }
  }
  if (trailing) parts.push(trailing);
  const total = parts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  const size = fileSize ?? total;
  const ov = new DataView(out.buffer);
  if (wide) { ov.setUint32(4, size % 2 ** 32, true); ov.setUint32(8, Math.floor(size / 2 ** 32), true); } else ov.setUint32(4, size, true);
  return out;
}

/** Float32 samples as little-endian bytes. */
export function f32Bytes(values) {
  return new Uint8Array(Float32Array.from(values).buffer);
}

/**
 * The synthetic `.bin` set of N1b-2: what the public files lack (64-bit sizes, several waveforms and one on another
 * time axis, peak detect, logic pods and an EXT buffer, segments, Rigol codes) and hostile headers. `expect` is what
 * the reader must give: channel names and points, or `damaged`.
 */
export function keysightBinSet() {
  const n = 1000;
  const sine = (k, ph = 0) => Array.from({ length: n }, (_, i) => Math.fround(k * Math.sin(2 * Math.PI * i / 250 + ph)));
  const byte = (f) => Uint8Array.from({ length: n }, (_, i) => f(i));
  const fw = (label, values, extra = {}) => ({ label, xIncrement: 2e-9, xOrigin: -1e-6, buffers: [{ type: 1, bpp: 4, bytes: f32Bytes(values) }], ...extra });
  return [
    { name: 'ag03-two.bin', spec: { version: '03', waveforms: [fw('1', sine(1)), fw('2', sine(2, 1))] }, expect: { names: ['CH1', 'CH2'], n, t0: -1e-6, dt: 2e-9 } },
    {
      name: 'ag10-axes.bin',
      spec: { waveforms: [fw('1', sine(1)), fw('2', sine(0.5)), fw('3', sine(3)), fw('4', sine(1), { xIncrement: 4e-9 })] },
      expect: { names: ['CH1', 'CH2', 'CH3'], n, t0: -1e-6, dt: 2e-9, warn: /another time axis/ },
    },
    {
      name: 'ag01-peak.bin',
      spec: { version: '01', waveforms: [{ type: 2, label: '1', xIncrement: 1e-6, xOrigin: 0, buffers: [{ type: 2, bpp: 4, bytes: f32Bytes(sine(1).map((v) => v + 0.1)) }, { type: 3, bpp: 4, bytes: f32Bytes(sine(1).map((v) => v - 0.1)) }] }] },
      expect: { names: ['CH1 max', 'CH1 min'], n, t0: 0, dt: 1e-6 },
    },
    {
      name: 'ag10-logic.bin',
      spec: {
        waveforms: [
          fw('1', sine(1)),
          { type: 6, label: 'POD1', xIncrement: 2e-9, xOrigin: -1e-6, yUnits: 0, buffers: [{ type: 6, bpp: 1, bytes: byte((i) => i & 0xff) }] },
          { type: 1, label: 'EXT', xIncrement: 2e-9, xOrigin: -1e-6, yUnits: 0, buffers: [{ type: 6, bpp: 1, bytes: byte((i) => (i >> 4) & 1) }] },
        ],
      },
      expect: { names: ['CH1', 'D0', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'EXT'], n, t0: -1e-6, dt: 2e-9, digital: { D0: (i) => i & 1, D7: (i) => (i >> 7) & 1, EXT: (i) => (i >> 4) & 1 } },
    },
    {
      name: 'ag10-segments.bin',
      spec: { waveforms: [fw('1', sine(1), { segment: 1 }), fw('1', sine(-1), { segment: 2 })] },
      expect: { names: ['CH1 seg 1', 'CH1 seg 2'], n, t0: -1e-6, dt: 2e-9 },
    },
    {
      name: 'rg01-codes.bin',
      spec: {
        cookie: 'RG',
        version: '01',
        fileSize: 4168,
        waveforms: [
          { label: '', headerSize: 144, xIncrement: 1e-6, xOrigin: 5e-4, buffers: [{ type: 1, bpp: 1, bytes: byte((i) => (i * 7) & 0xff) }] },
          { label: '', headerSize: 144, xIncrement: 1e-6, xOrigin: 5e-4, buffers: [{ type: 1, bpp: 2, bytes: new Uint8Array(Int16Array.from({ length: n }, (_, i) => i * 31 - 15000).buffer) }] },
        ],
      },
      expect: { names: ['CH1', 'CH2'], n, t0: -5e-4, dt: 1e-6, codes: { CH1: (i) => (i * 7) & 0xff, CH2: (i) => i * 31 - 15000 } },
    },
    { name: 'hostile-past-end.bin', spec: { waveforms: [{ label: '1', buffers: [{ type: 1, bpp: 4, bytes: f32Bytes(sine(1)), size: 1 << 30 }] }] }, expect: { damaged: /needs 1073741824 bytes/ } },
    { name: 'hostile-wide.bin', spec: { version: '03', waveforms: [{ label: '1', buffers: [{ type: 1, bpp: 4, bytes: f32Bytes(sine(1)), size: 2 ** 40 }] }] }, expect: { damaged: /needs 1099511627776 bytes/ } },
    { name: 'hostile-header.bin', spec: { waveforms: [{ label: '1', headerSize: 140, buffers: [{ type: 1, bpp: 4, bytes: f32Bytes(sine(1)) }] }], trailing: null, patchHeaderSize: 100000 }, expect: { damaged: /has the size 100000/ } },
    {
      name: 'hostile-joined.bin',
      spec: { cookie: 'RG', version: '01', waveforms: [{ label: '', headerSize: 144, buffers: [{ type: 1, bpp: 4, bytes: f32Bytes(sine(1)) }] }], trailing: new Uint8Array([0x52, 0x47, 0x30, 0x31, 0, 0, 0, 0]) },
      expect: { damaged: /several \.bin files/ },
    },
  ];
}

/** The bytes of one entry of `keysightBinSet` (with its header patches). */
export function keysightBinFile(e) {
  const b = keysightBinBytes(e.spec);
  if (e.spec.patchHeaderSize) new DataView(b.buffer).setUint32(e.spec.version === '03' ? 16 : 12, e.spec.patchHeaderSize, true);
  return b;
}

/**
 * N1b-3a: a Rigol `.wfm` from its header fields (layouts in lib/waveforms/stream/rigolWfm.ts). `ds1000z`: `channels`
 * (1-based numbers), `depth`, `ghz`, `psOffset`, `heads` ([{ scale, shift, inverted, enabled }] per channel 1–4),
 * `data` (the interleaved codes) placed after a horizontal block at 280 of `hSize` bytes. `ds2000`: `heads`
 * ([{ on, vpd, offset }]), `blocks` (codes per channel, null for none), `interwoven`, `rate`, `storage`, `zpt`, `len`.
 * `pad` adds bytes, `cut` drops the last bytes (hostile sizes).
 */
export function rigolWfmBytes(s) {
  const put = (b, o, str) => { for (let i = 0; i < str.length; i++) b[o + i] = str.charCodeAt(i); };
  if (s.family === 'ds1000z') {
    const hSize = s.hSize ?? 16;
    const data = s.data ?? new Uint8Array(0);
    const b = new Uint8Array(280 + hSize + data.length + (s.pad ?? 0));
    const v = new DataView(b.buffer);
    b.set([0x01, 0xff, 0xff, 0xff]);
    v.setUint16(6, 0x38, true);
    put(b, 8, s.model ?? 'DS1054Z');
    put(b, 28, s.firmware ?? '00.04.04.SP4');
    b[48] = 1;
    v.setUint32(64, 1e9, true);
    v.setInt32(72, s.psOffset ?? 0, true);
    v.setInt32(76, (s.psOffset ?? 0) < 0 ? -1 : 0, true);
    v.setUint16(84, 0xd8, true);
    b[88] = (s.channels ?? []).reduce((m, c) => m | (1 << (c - 1)), 0);
    v.setUint32(116, s.depth ?? data.length, true);
    v.setFloat32(120, s.ghz ?? 0.25, true);
    for (let k = 0; k < 4; k++) {
      const h = s.heads?.[k] ?? {};
      const o = 124 + 28 * k;
      b[o] = h.enabled ?? ((s.channels ?? []).includes(k + 1) ? 1 : 0);
      b[o + 4] = 6;
      v.setFloat32(o + 8, h.scale ?? 1, true);
      v.setFloat32(o + 12, h.shift ?? 0, true);
      b[o + 16] = h.inverted ? 1 : 0;
      b[o + 17] = 2;
    }
    v.setUint32(256, hSize, true);
    v.setUint32(260, 280, true);
    b.set(data, 280 + hSize);
    return s.cut ? b.subarray(0, b.length - s.cut) : b;
  }
  const blocks = s.blocks ?? [];
  let at = 512;
  const offs = blocks.map((x) => (x ? ((at += x.length), at - x.length) : 0));
  const b = new Uint8Array(at + (s.pad ?? 0));
  const v = new DataView(b.buffer);
  b.set([0xa5, 0xa5, 0x38, 0x00]);
  put(b, 4, s.serial ?? 'DS2A000000001');
  put(b, 24, s.firmware ?? '00.03.05.03.03');
  b[64] = (s.heads ?? []).reduce((m, h, k) => m | (h?.on ? 1 << k : 0), 0);
  b[65] = s.interwoven ? 1 : 0;
  offs.forEach((o, k) => v.setUint32(68 + 4 * k, o, true));
  v.setFloat32(96, s.rate ?? 1e9, true);
  v.setInt32(112, s.psOffset ?? 0, true);
  v.setInt32(116, (s.psOffset ?? 0) < 0 ? -1 : 0, true);
  (s.heads ?? []).forEach((h, k) => {
    if (!h) return;
    const o = 120 + 28 * k;
    b[o] = h.on ? 8 : 0;
    b[o + 4] = 6;
    b[o + 7] = 1;
    v.setFloat32(o + 8, h.vpd ?? 1, true);
    v.setFloat32(o + 12, h.offset ?? 0, true);
    b[o + 16] = 2;
    b[o + 17] = h.inverted ? 1 : 0;
  });
  const len = s.len ?? (blocks.find(Boolean)?.length ?? 0) * (s.interwoven ? 2 : 1);
  v.setUint32(244, s.storage ?? len, true);
  v.setUint32(248, s.zpt ?? 0, true);
  v.setUint32(252, len, true);
  blocks.forEach((x, k) => x && b.set(x, offs[k]));
  return s.cut ? b.subarray(0, b.length - s.cut) : b;
}

/**
 * N1b-3b: a synthetic Rigol `.wfm` of an older family (`s.old`: ds1000e, ds1000c, ds1000b, ds4000, ds6000, dho) with
 * CH1 (and CH2 with `two`, DS1000E/C) enabled and `s.points` codes, for the hostile-header checks: `cut` bytes cut off the end, `header` bytes kept,
 * `roll` (DS1000E roll stop), `setPoints` (DS1000B point count), `noEnd` (DHO without the end block), `total` (DHO
 * sample count).
 */
export function rigolOldBytes(s) {
  const n = s.points ?? 100;
  const codes = Uint8Array.from({ length: n }, (_, i) => (i * 29) & 255);
  const put = (b, o, str) => { for (let i = 0; i < str.length; i++) b[o + i] = str.charCodeAt(i); };
  let b;
  let v;
  const make = (len) => { b = new Uint8Array(len); v = new DataView(b.buffer); };
  if (s.old === 'ds1000e' || s.old === 'ds1000c') {
    const e = s.old === 'ds1000e';
    const at = e ? 276 : 256;
    make(at + (s.two ? 2 : 1) * n);
    b.set(e ? [0xa5, 0xa5, 0, 0] : [0xa1, 0xa5, 0, 0]);
    if (e) v.setUint32(20, s.roll ?? 0, true);
    v.setUint32(28, n, true);
    b[49] = 1;
    v.setFloat32(44, 1, true);
    v.setInt32(52, 1_000_000, true);
    v.setFloat32(100, 1e6, true);
    b.set(codes, at);
    if (s.two) {
      b[73] = 1;
      v.setFloat32(68, 1, true);
      v.setInt32(76, 1_000_000, true);
      b.set(codes, at + n);
    }
  } else if (s.old === 'ds1000b') {
    make(420 + n);
    b.set([0xa5, 0xa5, 0xa4, 0x01]);
    put(b, 4, 'DS1204B');
    v.setUint32(60, s.setPoints ?? n, true);
    b[68 + 14] = 1;
    v.setFloat32(68 + 8, 1, true);
    v.setInt32(68 + 16, 1_000_000, true);
    v.setFloat32(180, 1e6, true);
    b.set(codes, 420);
  } else if (s.old === 'ds4000' || s.old === 'ds6000') {
    const four = s.old === 'ds4000';
    const at = four ? 600 : 512;
    make(at + n);
    b.set([0xa5, 0xa5, 0x38, 0x00]);
    put(b, 4, four ? 'DS4022' : 'DS6104');
    put(b, 24, '00.01.02');
    b[64] = 1;
    v.setUint32(68, at, true);
    v.setFloat32(four ? 100 : 96, 1e9, true);
    if (four) v.setUint32(268, n, true);
    else {
      v.setUint32(244, n, true);
      v.setUint32(252, n, true);
    }
    const o = four ? 124 : 120;
    b[o] = 1;
    b[o + 4] = 6;
    v.setFloat32(o + 8, 1, true);
    b.set(codes, at);
  } else {
    const params = new Uint8Array(48);
    new DataView(params.buffer).setBigInt64(1, 50_000_000n, true);
    const z = deflateSync(params);
    const blockEnd = 24 + 12 + z.length;
    const dataAt = blockEnd + (s.noEnd ? 0 : 12 + 20);
    make(s.noEnd ? blockEnd : dataAt + 40 + 2 * n);
    b.set([0x02, 0, 0, 0]);
    v.setUint32(8, 16, true);
    v.setUint16(24, 1, true);
    v.setUint16(26, 5, true);
    v.setUint16(28, params.length, true);
    v.setUint16(30, z.length, true);
    v.setUint16(32, z.length, true);
    b.set(z, 36);
    if (!s.noEnd) {
      v.setBigUint64(dataAt, BigInt(s.total ?? n), true);
      v.setUint32(dataAt + 16, 500, true);
      v.setUint32(dataAt + 24, n, true);
      for (let i = 0; i < n; i++) v.setUint16(dataAt + 40 + 2 * i, 30000 + i, true);
    }
  }
  if (s.header) return b.subarray(0, s.header);
  return s.cut ? b.subarray(0, b.length - s.cut) : b;
}
