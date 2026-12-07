/**
 * E3a: font programs made from a parsed face (sfnt.ts), all keeping the face's glyph ids, so one id means the same
 * glyph in the canvas's font, the SVG's and the PDF's:
 * - `plainFont`: the face without layout tables (no kerning, no ligatures, no GSUB/GPOS), the font the canvas loads, so
 *   the canvas sets text by advance widths alone, exactly as the layout's measure and the PDF do;
 * - `augmentFace`: a TrueType face with the superscript digits, superscript minus and subscript zero it lacks (the
 *   fontsource subsets leave out U+2070–209F, which the log axis's `10⁻³` uses) made as composite glyphs of its own
 *   digits and minus, scaled and raised like its own `²`;
 * - `subsetFont`: a font with only the given glyphs' outlines (the others empty), for the PDF's FontFile2/FontFile3
 *   and the SVG's `@font-face`. TrueType: `glyf` rebuilt with composite parts kept; CFF: the CharStrings INDEX rebuilt
 *   with `endchar` for the others and the Top DICT's offsets moved (a CID-keyed CFF is kept whole).
 */

import type { SfntFace } from './sfnt';

const u16 = (b: Uint8Array, o: number) => (b[o] << 8) | b[o + 1];
const i16 = (b: Uint8Array, o: number) => ((u16(b, o) << 16) >> 16);
const u32 = (b: Uint8Array, o: number) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
function put16(b: Uint8Array, o: number, v: number): void {
  b[o] = (v >> 8) & 255;
  b[o + 1] = v & 255;
}
function put32(b: Uint8Array, o: number, v: number): void {
  b[o] = (v >>> 24) & 255;
  b[o + 1] = (v >>> 16) & 255;
  b[o + 2] = (v >>> 8) & 255;
  b[o + 3] = v & 255;
}
function concat(parts: Uint8Array[]): Uint8Array {
  let n = 0;
  for (const p of parts) n += p.length;
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/** Tables a font keeps in every program made here (layout tables and the rest are left out). */
const KEEP = new Set(['head', 'hhea', 'maxp', 'hmtx', 'cmap', 'name', 'OS/2', 'post', 'glyf', 'loca', 'CFF ', 'cvt ', 'fpgm', 'prep', 'gasp']);

function checksum(b: Uint8Array): number {
  let s = 0;
  for (let i = 0; i < b.length; i += 4) s = (s + (((b[i] << 24) | ((b[i + 1] ?? 0) << 16) | ((b[i + 2] ?? 0) << 8) | (b[i + 3] ?? 0)) >>> 0)) >>> 0;
  return s;
}

/** An sfnt (`OTTO` for CFF, else TrueType) of `tables`, sorted, padded, with checksums and head's adjustment. */
export function writeSfnt(cff: boolean, tables: Map<string, Uint8Array>): Uint8Array {
  const tags = [...tables.keys()].filter((t) => KEEP.has(t)).sort();
  const n = tags.length;
  let es = 0;
  while (1 << (es + 1) <= n) es++;
  const head = new Uint8Array(12 + 16 * n);
  put32(head, 0, cff ? 0x4f54544f : 0x00010000);
  put16(head, 4, n);
  put16(head, 6, 16 << es);
  put16(head, 8, es);
  put16(head, 10, n * 16 - (16 << es));
  const parts: Uint8Array[] = [head];
  let off = head.length;
  let headAt = -1;
  tags.forEach((t, i) => {
    let data = tables.get(t)!;
    if (t === 'head') {
      data = data.slice();
      put32(data, 8, 0);
      headAt = off;
    }
    const r = 12 + 16 * i;
    for (let k = 0; k < 4; k++) head[r + k] = t.charCodeAt(k);
    put32(head, r + 4, checksum(data));
    put32(head, r + 8, off);
    put32(head, r + 12, data.length);
    const padded = new Uint8Array((data.length + 3) & ~3);
    padded.set(data);
    parts.push(padded);
    off += padded.length;
  });
  const out = concat(parts);
  if (headAt >= 0) put32(out, headAt + 8, (0xb1b0afba - checksum(out)) >>> 0);
  return out;
}

/** A cmap table (3/1 and 0/3, format 4) of code point → glyph id (BMP only). */
export function writeCmap(map: Map<number, number>): Uint8Array {
  const cps = [...map.keys()].filter((c) => c > 0 && c < 0xffff).sort((a, b) => a - b);
  const segs: Array<[number, number, number]> = [];
  for (const c of cps) {
    const g = map.get(c)!;
    const last = segs[segs.length - 1];
    if (last && c === last[1] + 1 && g - c === last[2]) last[1] = c;
    else segs.push([c, c, g - c]);
  }
  segs.push([0xffff, 0xffff, 1]);
  const n = segs.length;
  const sub = new Uint8Array(16 + 8 * n);
  put16(sub, 0, 4);
  put16(sub, 2, sub.length);
  put16(sub, 6, 2 * n);
  let es = 0;
  while (1 << (es + 1) <= n) es++;
  put16(sub, 8, 2 << es);
  put16(sub, 10, es);
  put16(sub, 12, 2 * n - (2 << es));
  segs.forEach(([s, e, d], i) => {
    put16(sub, 14 + 2 * i, e);
    put16(sub, 16 + 2 * n + 2 * i, s);
    put16(sub, 16 + 4 * n + 2 * i, d & 0xffff);
  });
  const head = new Uint8Array(4 + 16);
  put16(head, 2, 2);
  put16(head, 4, 0);
  put16(head, 6, 3);
  put32(head, 8, 20);
  put16(head, 12, 3);
  put16(head, 14, 1);
  put32(head, 16, 20);
  return concat([head, sub]);
}

/** post as format 3 (no glyph names). */
function post3(post: Uint8Array | undefined): Uint8Array {
  const out = new Uint8Array(32);
  if (post) out.set(post.subarray(0, 32));
  put32(out, 0, 0x00030000);
  return out;
}

/** Each glyph's bytes in `glyf` (TrueType). */
function glyphs(face: SfntFace): Uint8Array[] {
  const loca = face.tables.get('loca')!;
  const glyf = face.tables.get('glyf')!;
  const long = i16(face.tables.get('head')!, 50) === 1;
  const at = (g: number) => (long ? u32(loca, 4 * g) : 2 * u16(loca, 2 * g));
  const out: Uint8Array[] = [];
  for (let g = 0; g < face.numGlyphs; g++) out.push(glyf.subarray(at(g), at(g + 1)));
  return out;
}

/** The glyph ids a composite glyph's parts use. */
function parts(g: Uint8Array): number[] {
  if (g.length < 10 || i16(g, 0) >= 0) return [];
  const out: number[] = [];
  let o = 10;
  for (;;) {
    const flags = u16(g, o);
    out.push(u16(g, o + 2));
    o += 4 + (flags & 1 ? 4 : 2) + (flags & 8 ? 2 : flags & 0x40 ? 4 : flags & 0x80 ? 8 : 0);
    if (!(flags & 0x20) || o + 4 > g.length) return out;
  }
}

/** glyf and long loca of `list`, and head with loca format 1. */
function glyfTables(face: SfntFace, list: Uint8Array[]): Map<string, Uint8Array> {
  const loca = new Uint8Array(4 * (list.length + 1));
  const chunks: Uint8Array[] = [];
  let off = 0;
  list.forEach((g, i) => {
    put32(loca, 4 * i, off);
    const p = new Uint8Array((g.length + 3) & ~3);
    p.set(g);
    chunks.push(p);
    off += p.length;
  });
  put32(loca, 4 * list.length, off);
  const head = face.tables.get('head')!.slice();
  put16(head, 50, 1);
  return new Map([['glyf', concat(chunks)], ['loca', loca], ['head', head]]);
}

const SUPER = '⁰¹²³⁴⁵⁶⁷⁸⁹';
/** Superscript and subscript characters `augmentFace` makes, with the character each is drawn from. */
export const SYNTH: ReadonlyMap<number, { base: number; sub: boolean }> = new Map<number, { base: number; sub: boolean }>([
  ...[...SUPER].map((c, i): [number, { base: number; sub: boolean }] => [c.codePointAt(0)!, { base: 0x30 + i, sub: false }]),
  [0x207b, { base: 0x2212, sub: false }],
  [0x2080, { base: 0x30, sub: true }],
]);

/** Characters a face lacks that are drawn with another character's glyph (Ohm sign as capital omega, hyphen U+2010). */
export const ALIASES: ReadonlyMap<number, number> = new Map([
  [0x2126, 0x3a9],
  [0x2010, 0x2d],
]);

/**
 * A TrueType face with the ALIASES and the superscripts of SYNTH it lacks (composite glyphs of its digits and minus at the scale and
 * height of its own `²`, or 0.6 em raised 0.33 em without one); the face itself when it has them all or is CFF.
 */
export function augmentFace(face: SfntFace): SfntFace {
  if (face.cff || !face.tables.has('glyf')) return face;
  const todo = [...SYNTH].filter(([cp, s]) => !face.cmap.has(cp) && face.cmap.has(s.base));
  const alias = [...ALIASES].filter(([cp, to]) => !face.cmap.has(cp) && face.cmap.has(to));
  if (todo.length === 0 && alias.length === 0) return face;
  const list = glyphs(face);
  const box = (g: number) => (list[g].length >= 10 ? [i16(list[g], 2), i16(list[g], 4), i16(list[g], 6), i16(list[g], 8)] : [0, 0, 0, 0]);
  const two = face.cmap.get(0x32);
  const sup2 = face.cmap.get(0xb2);
  let scale = 0.6;
  let rise = Math.round(0.33 * face.unitsPerEm);
  let adv = 0;
  if (two !== undefined && sup2 !== undefined) {
    const a = box(two);
    const b = box(sup2);
    if (a[3] > a[1] && b[3] > b[1]) {
      scale = (b[3] - b[1]) / (a[3] - a[1]);
      rise = Math.round(b[1] - a[1] * scale);
    }
    adv = face.advances[sup2];
  }
  const drop = -Math.round(0.15 * face.unitsPerEm);
  const cmap = new Map(face.cmap);
  for (const [cp, to] of alias) cmap.set(cp, face.cmap.get(to)!);
  const advances = Array.from(face.advances);
  for (const [cp, s] of todo) {
    const base = face.cmap.get(s.base)!;
    const w = adv > 0 && s.base !== 0x2212 ? adv : Math.round(face.advances[base] * scale);
    const dx = Math.round((w - face.advances[base] * scale) / 2);
    const dy = s.sub ? drop : rise;
    const [x0, y0, x1, y1] = box(base);
    const g = new Uint8Array(18);
    put16(g, 0, 0xffff);
    put16(g, 2, Math.round(x0 * scale + dx) & 0xffff);
    put16(g, 4, Math.round(y0 * scale + dy) & 0xffff);
    put16(g, 6, Math.round(x1 * scale + dx) & 0xffff);
    put16(g, 8, Math.round(y1 * scale + dy) & 0xffff);
    put16(g, 10, 0x1 | 0x2 | 0x8);
    put16(g, 12, base);
    put16(g, 14, dx & 0xffff);
    put16(g, 16, dy & 0xffff);
    const g2 = new Uint8Array(20);
    g2.set(g);
    put16(g2, 18, Math.round(scale * 16384));
    cmap.set(cp, list.length);
    list.push(g2);
    advances.push(w);
  }
  const numGlyphs = list.length;
  const tables = new Map(face.tables);
  for (const [k, v] of glyfTables(face, list)) tables.set(k, v);
  const lsbOld = face.tables.get('hmtx')!;
  const nh = u16(face.tables.get('hhea')!, 34);
  const hmtx = new Uint8Array(4 * numGlyphs);
  for (let g = 0; g < numGlyphs; g++) {
    put16(hmtx, 4 * g, advances[g]);
    const lsb = g < face.numGlyphs ? (g < nh ? u16(lsbOld, 4 * g + 2) : u16(lsbOld, 4 * nh + 2 * (g - nh))) : u16(list[g], 2);
    put16(hmtx, 4 * g + 2, lsb);
  }
  const hhea = face.tables.get('hhea')!.slice();
  put16(hhea, 34, numGlyphs);
  const maxp = face.tables.get('maxp')!.slice();
  put16(maxp, 4, numGlyphs);
  if (maxp.length >= 32) {
    put16(maxp, 28, Math.max(1, u16(maxp, 28)));
    put16(maxp, 30, Math.max(1, u16(maxp, 30)));
  }
  tables.set('hmtx', hmtx);
  tables.set('hhea', hhea);
  tables.set('maxp', maxp);
  tables.set('cmap', writeCmap(cmap));
  return { ...face, tables, numGlyphs, cmap, advances: Uint16Array.from(advances) };
}

/** The face without layout tables (see the file's header), as an sfnt the canvas can load. */
export function plainFont(face: SfntFace): Uint8Array {
  const tables = new Map(face.tables);
  tables.set('post', post3(face.tables.get('post')));
  return writeSfnt(face.cff, tables);
}

/** A font with the outlines of `keep` only (glyph 0 always kept), and a cmap of `cps` (code point → glyph id). */
export function subsetFont(face: SfntFace, keep: Iterable<number>, cps: Map<number, number>): Uint8Array {
  const used = new Set<number>([0, ...keep]);
  const tables = new Map(face.tables);
  tables.set('post', post3(face.tables.get('post')));
  tables.set('cmap', writeCmap(cps));
  if (face.cff) {
    const cff = subsetCff(face.tables.get('CFF ')!, used, face.numGlyphs);
    if (cff) tables.set('CFF ', cff);
  } else {
    const list = glyphs(face);
    const todo = [...used];
    while (todo.length) for (const p of parts(list[todo.pop()!] ?? new Uint8Array(0))) if (!used.has(p) && p < list.length) used.add(p), todo.push(p);
    for (const [k, v] of glyfTables(face, list.map((g, i) => (used.has(i) ? g : new Uint8Array(0))))) tables.set(k, v);
  }
  return writeSfnt(face.cff, tables);
}

interface Index {
  start: number;
  end: number;
  items: Array<[number, number]>;
}

function readIndex(b: Uint8Array, at: number): Index {
  const count = u16(b, at);
  if (count === 0) return { start: at, end: at + 2, items: [] };
  const os = b[at + 2];
  const off = (i: number) => {
    let v = 0;
    for (let k = 0; k < os; k++) v = v * 256 + b[at + 3 + i * os + k];
    return v;
  };
  const base = at + 2 + (count + 1) * os;
  const items: Array<[number, number]> = [];
  for (let i = 0; i < count; i++) items.push([base + off(i), base + off(i + 1)]);
  return { start: at, end: base + off(count), items };
}

function writeIndex(items: Uint8Array[]): Uint8Array {
  if (items.length === 0) return new Uint8Array(2);
  let total = 1;
  for (const it of items) total += it.length;
  const os = total < 0x100 ? 1 : total < 0x10000 ? 2 : total < 0x1000000 ? 3 : 4;
  const head = new Uint8Array(3 + (items.length + 1) * os);
  put16(head, 0, items.length);
  head[2] = os;
  let v = 1;
  for (let i = 0; i <= items.length; i++) {
    for (let k = 0; k < os; k++) head[3 + i * os + k] = (v >>> (8 * (os - 1 - k))) & 255;
    if (i < items.length) v += items[i].length;
  }
  return concat([head, ...items]);
}

/** A DICT's entries: operator (12 x as 1200 + x) with its operands' bytes and integer values. */
function readDict(b: Uint8Array, s: number, e: number): Array<{ op: number; raw: Uint8Array; nums: number[] }> {
  const out: Array<{ op: number; raw: Uint8Array; nums: number[] }> = [];
  let o = s;
  let from = s;
  let nums: number[] = [];
  while (o < e) {
    const c = b[o];
    if (c <= 21) {
      const op = c === 12 ? 1200 + b[o + 1] : c;
      out.push({ op, raw: b.subarray(from, o), nums });
      o += c === 12 ? 2 : 1;
      from = o;
      nums = [];
    } else if (c === 28) {
      nums.push(i16(b, o + 1));
      o += 3;
    } else if (c === 29) {
      nums.push(u32(b, o + 1) | 0);
      o += 5;
    } else if (c === 30) {
      o++;
      while (o < e && (b[o] & 15) !== 15 && b[o] >> 4 !== 15) o++;
      o++;
      nums.push(NaN);
    } else if (c >= 32 && c <= 246) {
      nums.push(c - 139);
      o++;
    } else if (c >= 247 && c <= 250) {
      nums.push((c - 247) * 256 + b[o + 1] + 108);
      o += 2;
    } else if (c >= 251 && c <= 254) {
      nums.push(-(c - 251) * 256 - b[o + 1] - 108);
      o += 2;
    } else o++;
  }
  return out;
}

const int5 = (v: number) => {
  const b = new Uint8Array(5);
  b[0] = 29;
  put32(b, 1, v);
  return b;
};

/** The CFF table with the CharStrings of glyphs outside `used` emptied; null when it cannot be done safely. */
function subsetCff(b: Uint8Array, used: Set<number>, numGlyphs: number): Uint8Array | null {
  const names = readIndex(b, b[2]);
  const top = readIndex(b, names.end);
  const strs = readIndex(b, top.end);
  const gsubr = readIndex(b, strs.end);
  if (top.items.length !== 1) return null;
  const dict = readDict(b, top.items[0][0], top.items[0][1]);
  const find = (op: number) => dict.find((d) => d.op === op);
  if (find(1230) || find(1236)) return null;
  const csOp = find(17);
  if (!csOp) return null;
  const cs = readIndex(b, csOp.nums[0]);
  if (cs.items.length !== numGlyphs && cs.items.length < used.size) return null;
  const rest0 = gsubr.end;
  const cut = cs.end - cs.start;
  const priv = find(18);
  if (priv && priv.nums[1] < cs.start && priv.nums[1] + priv.nums[0] > cs.start) return null;
  for (const op of [15, 16, 18]) {
    const d = find(op);
    const o = d ? d.nums[op === 18 ? 1 : 0] : undefined;
    if (o !== undefined && (op === 18 || o > 2) && (o < rest0 || (o >= cs.start && o < cs.end))) return null;
  }
  const items = cs.items.map(([s, e], g) => (used.has(g) ? b.subarray(s, e) : Uint8Array.of(14)));
  const newCs = writeIndex(items);
  const rest = concat([b.subarray(rest0, cs.start), b.subarray(cs.end)]);
  const encode = (base: number): Uint8Array => {
    const move = (o: number) => base + (o - rest0) - (o >= cs.end ? cut : 0);
    const out: Uint8Array[] = [];
    for (const d of dict) {
      if (d.op === 17) out.push(int5(base + rest.length));
      else if ((d.op === 15 || d.op === 16) && d.nums[0] > 2) out.push(int5(move(d.nums[0])));
      else if (d.op === 18) out.push(int5(d.nums[0]), int5(move(d.nums[1])));
      else out.push(d.raw);
      out.push(d.op >= 1200 ? Uint8Array.of(12, d.op - 1200) : Uint8Array.of(d.op));
    }
    return concat(out);
  };
  const head = b.subarray(0, names.end);
  const mid = b.subarray(top.end, gsubr.end);
  const probe = writeIndex([encode(0)]);
  const base = head.length + probe.length + mid.length;
  return concat([head, writeIndex([encode(base)]), mid, rest, newCs]);
}
