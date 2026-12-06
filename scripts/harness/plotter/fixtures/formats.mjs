// Byte-level writers for the fixture formats (NPY, ZIP/NPZ incl. ZIP64, WAV, SPICE .raw headers). Dependency-free;
// shared by generate.mjs and check.mjs (which builds small hostile archives on the fly).

import { crc32, deflateRawSync } from 'node:zlib';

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
