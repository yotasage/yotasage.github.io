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
