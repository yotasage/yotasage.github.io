/**
 * E3a: a publication font's face in a PDF, embedded as a Type 0 font with Identity-H encoding (two-byte glyph ids) and
 * a subset font program (subset.ts, glyph ids kept): TrueType as CIDFontType2 with FontFile2, CFF as CIDFontType0 with
 * FontFile3 /OpenType (PDF 1.6; a name-keyed CFF's CIDs are its glyph ids). Widths (W) from the face's advances, a
 * ToUnicode CMap so text is searchable and copies right, and the subset tag of PDF 9.6.4 in the name.
 *
 * `PdfPubFont` offers the part of pdf-lib's `PDFFont` that scene/pdf.ts uses (name, ref, encodeText, widths, height,
 * character set), so the writer draws it like a standard font; its objects are written by `finish()` after the page.
 */

import type { PDFDocument, PDFRef } from '@cantoo/pdf-lib';
import type { PubFace } from './load';
import { subsetFont } from './subset';

type PdfLib = typeof import('@cantoo/pdf-lib');

const hex4 = (v: number) => v.toString(16).toUpperCase().padStart(4, '0');

/** UTF-16BE hex of a code point. */
function utf16(cp: number): string {
  if (cp < 0x10000) return hex4(cp);
  const v = cp - 0x10000;
  return hex4(0xd800 + (v >> 10)) + hex4(0xdc00 + (v & 0x3ff));
}

/** A ToUnicode CMap for glyph id → code point. */
export function toUnicodeCmap(map: Map<number, number>): string {
  const entries = [...map].sort((a, b) => a[0] - b[0]);
  const blocks: string[] = [];
  for (let i = 0; i < entries.length; i += 100) {
    const part = entries.slice(i, i + 100);
    blocks.push(`${part.length} beginbfchar\n${part.map(([g, cp]) => `<${hex4(g)}> <${utf16(cp)}>`).join('\n')}\nendbfchar`);
  }
  return [
    '/CIDInit /ProcSet findresource begin',
    '12 dict begin',
    'begincmap',
    '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def',
    '/CMapName /Adobe-Identity-UCS def',
    '/CMapType 2 def',
    '1 begincodespacerange',
    '<0000> <FFFF>',
    'endcodespacerange',
    ...blocks,
    'endcmap',
    'CMapName currentdict /CMap defineresource pop',
    'end',
    'end',
  ].join('\n');
}

/** Six capitals from the glyphs used (PDF 9.6.4), the same for the same subset. */
function subsetTag(gids: Iterable<number>): string {
  let h = 2166136261;
  for (const g of gids) h = Math.imul(h ^ g, 16777619) >>> 0;
  let s = '';
  for (let i = 0; i < 6; i++) {
    s += String.fromCharCode(65 + (h % 26));
    h = Math.floor(h / 26) + i * 7919;
  }
  return s;
}

export class PdfPubFont {
  readonly name: string;
  private _ref: PDFRef | null = null;
  /** Glyph id → code point of every glyph drawn. */
  private readonly used = new Map<number, number>();

  constructor(private readonly doc: PDFDocument, private readonly lib: PdfLib, readonly face: PubFace) {
    this.name = face.face.psName || 'PubFont';
  }

  get ref(): PDFRef {
    this._ref ??= this.doc.context.nextRef();
    return this._ref;
  }

  getCharacterSet(): number[] {
    return [...this.face.cps.keys()];
  }

  encodeText(text: string): { toString(): string } {
    let hex = '';
    for (const ch of text) {
      const cp = ch.codePointAt(0)!;
      const g = this.face.cps.get(cp) ?? 0;
      if (g) this.used.set(g, cp);
      hex += hex4(g);
    }
    const s = `<${hex}>`;
    return { toString: () => s };
  }

  widthOfTextAtSize(text: string, size: number): number {
    const f = this.face.face;
    let w = 0;
    for (const ch of text) w += f.advances[this.face.cps.get(ch.codePointAt(0)!) ?? 0];
    return (w / f.unitsPerEm) * size;
  }

  heightAtSize(size: number, opts?: { descender?: boolean }): number {
    const f = this.face.face;
    return (((opts?.descender ?? true) ? f.ascent - f.descent : f.ascent) / f.unitsPerEm) * size;
  }

  /** Writes the font's objects if it was drawn (its `ref` taken). */
  finish(): void {
    if (!this._ref) return;
    const { lib, doc } = this;
    const ctx = doc.context;
    const f = this.face.face;
    const k = 1000 / f.unitsPerEm;
    const gids = [...this.used.keys()].sort((a, b) => a - b);
    const base = `${subsetTag(gids)}+${this.name}`;
    const program = subsetFont(f, gids, new Map([...this.used].map(([g, cp]) => [cp, g])));
    const fileDict: Record<string, unknown> = f.cff ? { Subtype: 'OpenType' } : { Length1: program.length };
    const file = ctx.register(ctx.flateStream(program, fileDict as never));
    const N = lib.PDFNumber.of;
    const descriptor = ctx.register(
      ctx.obj({
        Type: 'FontDescriptor',
        FontName: base,
        Flags: 34,
        FontBBox: f.bbox.map((v) => Math.round(v * k)),
        ItalicAngle: f.italicAngle,
        Ascent: Math.round(f.ascent * k),
        Descent: Math.round(f.descent * k),
        CapHeight: Math.round(f.capHeight * k),
        StemV: this.face.bold ? 140 : 80,
        [f.cff ? 'FontFile3' : 'FontFile2']: file,
      })
    );
    const w = lib.PDFArray.withContext(ctx);
    for (const g of gids) {
      w.push(N(g));
      w.push(ctx.obj([Math.round(f.advances[g] * k)]));
    }
    const cidDict: Record<string, unknown> = {
      Type: 'Font',
      Subtype: f.cff ? 'CIDFontType0' : 'CIDFontType2',
      BaseFont: base,
      CIDSystemInfo: ctx.obj({ Registry: lib.PDFString.of('Adobe'), Ordering: lib.PDFString.of('Identity'), Supplement: 0 }),
      FontDescriptor: descriptor,
      W: w,
    };
    if (!f.cff) cidDict.CIDToGIDMap = 'Identity';
    const cid = ctx.register(ctx.obj(cidDict as never));
    const toUnicode = ctx.register(ctx.flateStream(toUnicodeCmap(this.used)));
    ctx.assign(this._ref, ctx.obj({ Type: 'Font', Subtype: 'Type0', BaseFont: base, Encoding: 'Identity-H', DescendantFonts: [cid], ToUnicode: toUnicode }));
  }
}
