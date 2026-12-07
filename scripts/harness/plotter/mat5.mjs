// A minimal MATLAB v5 MAT-file reader for the harness only, independent of the site's reader (lib/waveforms/mat5.ts,
// N1b-6): the top-level real numeric arrays of a `-v6` (uncompressed) or `-v7` (zlib) file, as Float64Array by name. Structs, cells, chars,
// complex and sparse arrays are skipped; `-v7.3` (HDF5) is not read. Used by check-data.mjs to run the uniform
// detection on the time vector MATLAB itself wrote.

import { inflateSync } from 'node:zlib';

const MI = { INT8: 1, UINT8: 2, INT16: 3, UINT16: 4, INT32: 5, UINT32: 6, SINGLE: 7, DOUBLE: 9, INT64: 12, UINT64: 13, MATRIX: 14, COMPRESSED: 15 };
const NUMERIC_CLASSES = new Set([6, 7, 8, 9, 10, 11, 12, 13, 14, 15]); // double, single, int8 … uint64

function tag(dv, off) {
  const w0 = dv.getUint32(off, true);
  if (w0 >>> 16) return { type: w0 & 0xffff, size: w0 >>> 16, data: off + 4, next: off + 8 };
  const size = dv.getUint32(off + 4, true);
  return { type: w0, size, data: off + 8, next: off + 8 + Math.ceil(size / 8) * 8 };
}

function numbers(dv, t) {
  const n = { [MI.DOUBLE]: 8, [MI.SINGLE]: 4, [MI.INT8]: 1, [MI.UINT8]: 1, [MI.INT16]: 2, [MI.UINT16]: 2, [MI.INT32]: 4, [MI.UINT32]: 4 }[t.type];
  if (!n) return null;
  const count = t.size / n;
  const out = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    const o = t.data + i * n;
    out[i] = t.type === MI.DOUBLE ? dv.getFloat64(o, true) : t.type === MI.SINGLE ? dv.getFloat32(o, true)
      : t.type === MI.INT8 ? dv.getInt8(o) : t.type === MI.UINT8 ? dv.getUint8(o) : t.type === MI.INT16 ? dv.getInt16(o, true)
      : t.type === MI.UINT16 ? dv.getUint16(o, true) : t.type === MI.INT32 ? dv.getInt32(o, true) : dv.getUint32(o, true);
  }
  return out;
}

function matrix(dv, t, out) {
  const flags = tag(dv, t.data);
  const cls = dv.getUint32(flags.data, true) & 0xff;
  const complex = (dv.getUint32(flags.data, true) >>> 11) & 1;
  const dims = tag(dv, flags.next);
  const name = tag(dv, dims.next);
  const label = new TextDecoder('latin1').decode(new Uint8Array(dv.buffer, dv.byteOffset + name.data, name.size));
  if (!NUMERIC_CLASSES.has(cls) || complex) return;
  const values = numbers(dv, tag(dv, name.next));
  if (values) out[label] = values;
}

/** The top-level real numeric arrays of a v5 MAT file (`-v6` or `-v7`), by name. */
export function readMat5(buf) {
  const out = {};
  const walk = (dv, start) => {
    let off = start;
    while (off + 8 <= dv.byteLength) {
      const t = tag(dv, off);
      if (t.type === MI.COMPRESSED) {
        const inner = inflateSync(new Uint8Array(dv.buffer, dv.byteOffset + t.data, t.size));
        walk(new DataView(inner.buffer, inner.byteOffset, inner.byteLength), 0);
        off = t.data + t.size;
      } else {
        if (t.type === MI.MATRIX) matrix(dv, t, out);
        off = t.next;
      }
    }
  };
  walk(new DataView(buf.buffer, buf.byteOffset, buf.byteLength), 128);
  return out;
}
