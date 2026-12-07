// N1b-6: writes MATLAB level 5 MAT-files for the harness, element by element from MathWorks' "MAT-File Format"
// (independent of lib/waveforms/mat5.ts): either byte order, with or without miCOMPRESSED, every numeric class stored
// in its own type or a smaller one, logical, complex, char, structs, cells, and the classes the reader refuses
// (sparse, function handle, object). Hostile variants are made by `raw()` elements and by editing the bytes.
//
//   matFile([num('t', [1, n], values), chr('unit', 'V'), struct('s', [['ch1', num('', …)]])], { le, compress })

import { deflateSync } from 'node:zlib';

export const MI = { INT8: 1, UINT8: 2, INT16: 3, UINT16: 4, INT32: 5, UINT32: 6, SINGLE: 7, DOUBLE: 9, INT64: 12, UINT64: 13, MATRIX: 14, COMPRESSED: 15, UTF8: 16, UTF16: 17 };
export const CLASS = { cell: 1, struct: 2, object: 3, char: 4, sparse: 5, double: 6, single: 7, int8: 8, uint8: 9, int16: 10, uint16: 11, int32: 12, uint32: 13, int64: 14, uint64: 15, function: 16, opaque: 17 };
/** The element type each class is stored in by default. */
export const NATIVE = { double: 'DOUBLE', single: 'SINGLE', int8: 'INT8', uint8: 'UINT8', int16: 'INT16', uint16: 'UINT16', int32: 'INT32', uint32: 'UINT32', int64: 'INT64', uint64: 'UINT64' };
const BYTES = { INT8: 1, UINT8: 1, INT16: 2, UINT16: 2, INT32: 4, UINT32: 4, SINGLE: 4, DOUBLE: 8, INT64: 8, UINT64: 8 };

const pad8 = (n) => Math.ceil(n / 8) * 8;

/** One data element (tag + data, padded); a small element when it fits in 4 bytes and `small` is not false. */
export function element(le, type, data, small = true) {
  if (small && data.length <= 4 && data.length > 0) {
    const b = Buffer.alloc(8);
    const w = (data.length << 16) | type;
    le ? b.writeUInt32LE(w >>> 0, 0) : b.writeUInt32BE(w >>> 0, 0);
    data.copy(b, 4);
    return b;
  }
  const b = Buffer.alloc(8 + pad8(data.length));
  le ? (b.writeUInt32LE(type, 0), b.writeUInt32LE(data.length, 4)) : (b.writeUInt32BE(type, 0), b.writeUInt32BE(data.length, 4));
  data.copy(b, 8);
  return b;
}

/** `values` (numbers or BigInts) encoded as element type `type` (a key of MI). */
export function encode(le, type, values) {
  const n = BYTES[type];
  const b = Buffer.alloc(values.length * n);
  values.forEach((v, i) => {
    const o = i * n;
    switch (type) {
      case 'INT8': b.writeInt8(Number(v), o); break;
      case 'UINT8': b.writeUInt8(Number(v), o); break;
      case 'INT16': le ? b.writeInt16LE(Number(v), o) : b.writeInt16BE(Number(v), o); break;
      case 'UINT16': le ? b.writeUInt16LE(Number(v), o) : b.writeUInt16BE(Number(v), o); break;
      case 'INT32': le ? b.writeInt32LE(Number(v), o) : b.writeInt32BE(Number(v), o); break;
      case 'UINT32': le ? b.writeUInt32LE(Number(v), o) : b.writeUInt32BE(Number(v), o); break;
      case 'SINGLE': le ? b.writeFloatLE(Number(v), o) : b.writeFloatBE(Number(v), o); break;
      case 'INT64': le ? b.writeBigInt64LE(BigInt(v), o) : b.writeBigInt64BE(BigInt(v), o); break;
      case 'UINT64': le ? b.writeBigUInt64LE(BigInt(v), o) : b.writeBigUInt64BE(BigInt(v), o); break;
      default: le ? b.writeDoubleLE(Number(v), o) : b.writeDoubleBE(Number(v), o);
    }
  });
  return b;
}

const int32s = (le, vals) => encode(le, 'INT32', vals);

/** The array-flags, dimensions and name sub-elements of a miMATRIX. */
function head(le, cls, dims, name, { complex = false, logical = false } = {}) {
  const flags = Buffer.alloc(8);
  const w = (cls & 0xff) | (complex ? 0x800 : 0) | (logical ? 0x200 : 0);
  le ? flags.writeUInt32LE(w, 0) : flags.writeUInt32BE(w, 0);
  return Buffer.concat([element(le, MI.UINT32, flags, false), element(le, MI.INT32, int32s(le, dims)), element(le, MI.INT8, Buffer.from(name, 'latin1'))]);
}

const matrix = (le, body) => element(le, MI.MATRIX, body, false);

/** A numeric array (`values` column-major); `store` the element type (key of MI), `imag` for complex. */
export function num(name, dims, values, { cls = 'double', store, imag, logical = false } = {}) {
  return (le) => {
    const st = store ?? NATIVE[cls];
    const parts = [head(le, CLASS[cls], dims, name, { complex: !!imag, logical }), element(le, MI[st], encode(le, st, values))];
    if (imag) parts.push(element(le, MI[st], encode(le, st, imag)));
    return matrix(le, Buffer.concat(parts));
  };
}

/** A char array (one row), stored as UTF-16 code units (MATLAB's default) or UTF-8. */
export function chr(name, text, { utf8 = false } = {}) {
  return (le) => {
    let data;
    if (utf8) data = Buffer.from(text, 'utf8');
    else {
      data = Buffer.alloc(text.length * 2);
      for (let i = 0; i < text.length; i++) le ? data.writeUInt16LE(text.charCodeAt(i), i * 2) : data.writeUInt16BE(text.charCodeAt(i), i * 2);
    }
    return matrix(le, Buffer.concat([head(le, CLASS.char, [1, text.length], name), element(le, utf8 ? MI.UTF8 : MI.UINT16, data)]));
  };
}

/** A struct of `elements` (each a list of [field, builder]; builders are called with an empty name). */
export function struct(name, fields, elements = [fields.map((f) => f[1])], dims = [1, elements.length]) {
  return (le) => {
    const len = Math.max(...fields.map(([f]) => f.length)) + 1;
    const names = Buffer.alloc(len * fields.length);
    fields.forEach(([f], i) => names.write(f, i * len, 'latin1'));
    const parts = [head(le, CLASS.struct, dims, name), element(le, MI.INT32, int32s(le, [len])), element(le, MI.INT8, names)];
    for (const el of elements) for (const b of el) parts.push(b(le));
    return matrix(le, Buffer.concat(parts));
  };
}

/** A cell array of `items` (builders called with an empty name). */
export function cell(name, items, dims = [1, items.length]) {
  return (le) => matrix(le, Buffer.concat([head(le, CLASS.cell, dims, name), ...items.map((b) => b(le))]));
}

/** An array of another class with no body beyond its name (sparse, function handle, opaque object). */
export function other(name, cls, dims = [1, 1]) {
  return (le) => matrix(le, Buffer.concat([head(le, CLASS[cls], dims, name), element(le, MI.DOUBLE, Buffer.alloc(0), false)]));
}

/** A sparse double matrix (`entries` [row, col, value], 0-based, sorted by column), as MATLAB writes it. */
export function sparse(name, rows, cols, entries) {
  return (le) => {
    const ir = entries.map((e) => e[0]);
    const jc = [0];
    for (let c = 0; c < cols; c++) jc.push(jc[c] + entries.filter((e) => e[1] === c).length);
    const flags = Buffer.alloc(8);
    le ? (flags.writeUInt32LE(CLASS.sparse, 0), flags.writeUInt32LE(entries.length, 4)) : (flags.writeUInt32BE(CLASS.sparse, 0), flags.writeUInt32BE(entries.length, 4));
    const body = Buffer.concat([
      element(le, MI.UINT32, flags, false), element(le, MI.INT32, int32s(le, [rows, cols])), element(le, MI.INT8, Buffer.from(name, 'latin1')),
      element(le, MI.INT32, int32s(le, ir)), element(le, MI.INT32, int32s(le, jc)), element(le, MI.DOUBLE, encode(le, 'DOUBLE', entries.map((e) => e[2]))),
    ]);
    return matrix(le, body);
  };
}

/** The 128-byte header. */
export function header(le, text = 'MATLAB 5.0 MAT-file, Platform: harness, Created on: Mon Dec  7 12:00:00 2026') {
  const b = Buffer.alloc(128, 0x20);
  b.write(text.slice(0, 116), 0, 'latin1');
  b.fill(0, 116, 124);
  le ? (b.writeUInt16LE(0x0100, 124), b.write('IM', 126, 'latin1')) : (b.writeUInt16BE(0x0100, 124), b.write('MI', 126, 'latin1'));
  return b;
}

/** A compressed element holding `inner` (one element's bytes). */
export function compressed(le, inner) {
  const z = deflateSync(inner);
  return element(le, MI.COMPRESSED, z, false).subarray(0, 8 + z.length);
}

/** A whole file of `vars` (builders, or Buffers taken as they are). */
export function matFile(vars, { le = true, compress = false, text } = {}) {
  const parts = [header(le, text)];
  for (const v of vars) {
    const b = typeof v === 'function' ? v(le) : v;
    parts.push(compress && typeof v === 'function' ? compressed(le, b) : b);
  }
  return Buffer.concat(parts);
}
