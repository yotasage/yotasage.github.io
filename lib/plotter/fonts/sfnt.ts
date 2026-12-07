/**
 * E3a: a reader of the publication fonts' files (WOFF 1.0 or a bare sfnt, TrueType or CFF outlines) with what the
 * exporters need: the character map, advance widths, vertical metrics, the bounding box, the PostScript name and the
 * raw tables (for subset.ts). WOFF tables are zlib streams, inflated with fflate (already a dependency); WOFF2 needs
 * Brotli and a table transform, so the plotter serves the `.woff` files of the fontsource packages (notes-E3a.md).
 */

import { unzlibSync } from 'fflate';

export interface SfntFace {
  /** Raw tables by tag (`'CFF '` with its space). */
  tables: Map<string, Uint8Array>;
  /** The outlines are CFF (an `OTTO` font), not `glyf`. */
  cff: boolean;
  unitsPerEm: number;
  /** hhea ascender and descender (descender negative), font units. */
  ascent: number;
  descent: number;
  capHeight: number;
  bbox: [number, number, number, number];
  numGlyphs: number;
  /** Code point → glyph id (only code points with a glyph other than .notdef). */
  cmap: Map<number, number>;
  /** Advance width of every glyph id, font units. */
  advances: Uint16Array;
  /** PostScript name (name ID 6), letters, digits and `-` only. */
  psName: string;
  /** Italic angle from `post`, degrees. */
  italicAngle: number;
}

const tag = (b: Uint8Array, o: number) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

/** The tables of a WOFF 1.0 file or a bare sfnt (TrueType `00010000`/`true` or CFF `OTTO`). */
export function readTables(bytes: Uint8Array): { flavor: string; tables: Map<string, Uint8Array> } {
  const v = view(bytes);
  const sig = tag(bytes, 0);
  const tables = new Map<string, Uint8Array>();
  if (sig === 'wOFF') {
    const n = v.getUint16(12);
    for (let i = 0; i < n; i++) {
      const o = 44 + i * 20;
      const off = v.getUint32(o + 4);
      const comp = v.getUint32(o + 8);
      const orig = v.getUint32(o + 12);
      const raw = bytes.subarray(off, off + comp);
      tables.set(tag(bytes, o), comp < orig ? unzlibSync(raw) : raw);
    }
    return { flavor: tag(bytes, 4), tables };
  }
  if (sig === 'wOF2') throw new Error('WOFF2 is not read here; use the .woff file.');
  const n = v.getUint16(4);
  for (let i = 0; i < n; i++) {
    const o = 12 + i * 16;
    const off = v.getUint32(o + 8);
    tables.set(tag(bytes, o), bytes.subarray(off, off + v.getUint32(o + 12)));
  }
  return { flavor: sig, tables };
}

function need(tables: Map<string, Uint8Array>, t: string): Uint8Array {
  const b = tables.get(t);
  if (!b) throw new Error(`Font has no ${t} table.`);
  return b;
}

/** The best Unicode subtable of `cmap` (3/10 format 12, else 3/1 or 0/x format 4 or 12). */
export function readCmap(cmap: Uint8Array): Map<number, number> {
  const v = view(cmap);
  const n = v.getUint16(2);
  let best = -1;
  let rank = -1;
  for (let i = 0; i < n; i++) {
    const pid = v.getUint16(4 + i * 8);
    const eid = v.getUint16(6 + i * 8);
    const off = v.getUint32(8 + i * 8);
    const fmt = v.getUint16(off);
    if (fmt !== 4 && fmt !== 12) continue;
    const r = pid === 3 && eid === 10 ? 4 : pid === 0 && fmt === 12 ? 3 : pid === 3 && eid === 1 ? 2 : pid === 0 ? 1 : -1;
    if (r > rank) {
      rank = r;
      best = off;
    }
  }
  const out = new Map<number, number>();
  if (best < 0) return out;
  if (v.getUint16(best) === 4) {
    const segX2 = v.getUint16(best + 6);
    const ends = best + 14;
    const starts = ends + segX2 + 2;
    const deltas = starts + segX2;
    const ranges = deltas + segX2;
    for (let s = 0; s < segX2; s += 2) {
      const end = v.getUint16(ends + s);
      const start = v.getUint16(starts + s);
      const delta = v.getInt16(deltas + s);
      const ro = v.getUint16(ranges + s);
      for (let c = start; c <= end && c !== 0xffff; c++) {
        let g: number;
        if (ro === 0) g = (c + delta) & 0xffff;
        else {
          const at = ranges + s + ro + 2 * (c - start);
          g = v.getUint16(at);
          if (g !== 0) g = (g + delta) & 0xffff;
        }
        if (g !== 0) out.set(c, g);
      }
    }
  } else {
    const groups = v.getUint32(best + 12);
    for (let i = 0; i < groups; i++) {
      const o = best + 16 + i * 12;
      const start = v.getUint32(o);
      const end = v.getUint32(o + 4);
      const g0 = v.getUint32(o + 8);
      for (let c = start; c <= end; c++) if (g0 + c - start !== 0) out.set(c, g0 + c - start);
    }
  }
  return out;
}

function readName(name: Uint8Array, id: number): string {
  const v = view(name);
  const n = v.getUint16(2);
  const strings = v.getUint16(4);
  let mac = '';
  for (let i = 0; i < n; i++) {
    const o = 6 + i * 12;
    if (v.getUint16(o + 6) !== id) continue;
    const pid = v.getUint16(o);
    const len = v.getUint16(o + 8);
    const at = strings + v.getUint16(o + 10);
    if (pid === 3 || pid === 0) {
      let s = '';
      for (let k = 0; k + 1 < len; k += 2) s += String.fromCharCode(v.getUint16(at + k));
      return s;
    }
    if (pid === 1 && !mac) for (let k = 0; k < len; k++) mac += String.fromCharCode(name[at + k]);
  }
  return mac;
}

/** A font file (WOFF 1.0 or sfnt) read for the exporters. */
export function parseFont(bytes: Uint8Array): SfntFace {
  const { flavor, tables } = readTables(bytes);
  const head = view(need(tables, 'head'));
  const hhea = view(need(tables, 'hhea'));
  const maxp = view(need(tables, 'maxp'));
  const hmtx = view(need(tables, 'hmtx'));
  const numGlyphs = maxp.getUint16(4);
  const nh = Math.max(1, Math.min(numGlyphs, hhea.getUint16(34)));
  const advances = new Uint16Array(numGlyphs);
  for (let g = 0; g < numGlyphs; g++) advances[g] = hmtx.getUint16(4 * Math.min(g, nh - 1));
  const os2 = tables.get('OS/2');
  const ov = os2 ? view(os2) : null;
  const unitsPerEm = head.getUint16(18) || 1000;
  const post = tables.get('post');
  return {
    tables,
    cff: flavor === 'OTTO' || tables.has('CFF '),
    unitsPerEm,
    ascent: hhea.getInt16(4),
    descent: hhea.getInt16(6),
    capHeight: ov && ov.getUint16(0) >= 2 && ov.byteLength >= 90 ? ov.getInt16(88) : Math.round(0.7 * unitsPerEm),
    bbox: [head.getInt16(36), head.getInt16(38), head.getInt16(40), head.getInt16(42)],
    numGlyphs,
    cmap: readCmap(need(tables, 'cmap')),
    advances,
    psName: (readName(need(tables, 'name'), 6) || 'Font').replace(/[^A-Za-z0-9-]/g, ''),
    italicAngle: post ? view(post).getInt32(4) / 65536 : 0,
  };
}
