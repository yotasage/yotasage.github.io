/**
 * The display list as PDF (E2b): every item of list.ts as the canvas (canvas.ts) paints it, written with PDF content
 * operators in figure units under one `cm` that turns them into points (y down, `ptPerUnit` 0.75: a CSS pixel).
 * Rectangles and paths keep their fill-then-stroke order (`B`), alpha is one ExtGState per distinct fill and stroke
 * alpha (the colour's own alpha times the item's), rounded rectangles are the quadratic corners of `roundedRectPath`
 * as cubics (control points at 2/3) with the drop shadow as three translucent offset copies, clip groups are
 * `q … re W n … Q`, markers are the shapes of `drawMarker` in one path per item (circles as four cubics), images are
 * RGB image XObjects with an SMask, and text uses the standard fonts (Helvetica, Times or Courier as the family says,
 * Symbol for Greek and maths signs), always through pdf-lib's `encodeText` hex strings (security.md X4): a Unicode
 * sub- or superscript no font has (f₁, 10⁻⁴) is its plain character drawn smaller and lowered or raised (BL707), and
 * other characters no font has become `pdfText`'s ASCII. Rich text is its parsed runs (smaller size and text rise), `rotate` turns
 * clockwise on screen, the baseline keywords come from the font's ascender and descender, and `maxWidth` squeezes with
 * `Tz` only when the text is wider. Numbers are rounded to 0.01 and never `NaN` or infinite.
 */
import type { PDFDocument, PDFFont, PDFPage } from '@cantoo/pdf-lib';
import { parseColour, pdfText, scriptChar } from '../escape';
import { parseScientificRichText } from '../richText';
import type { SceneFont } from './figure';
import type { PubFontSet } from '../fonts/load';
import { PdfPubFont } from '../fonts/pdf';
import { isBoldWeight, pubFontOf } from '../fonts/registry';
import type { DLImage, DLMarkers, DLPath, DLRoundRect, DLStroke, DLText, DisplayItem, DisplayList } from './list';
import { PIXEL_CHUNK, type Steps, runSteps, zlibSteps } from './steps';

export type PdfLib = typeof import('@cantoo/pdf-lib');

/** A coordinate: rounded to 0.01, finite, never in exponent form. */
function num(v: number): string {
  if (!Number.isFinite(v)) return '0';
  const r = Math.round(Math.max(-1e7, Math.min(1e7, v)) * 100) / 100;
  return r === 0 ? '0' : String(r);
}
/** A matrix coefficient or alpha: rounded to 0.0001. */
function num4(v: number): string {
  if (!Number.isFinite(v)) return '0';
  const r = Math.round(v * 10000) / 10000;
  return r === 0 ? '0' : String(r);
}

const FALLBACK: Colour = { rgb: '0.502 0.502 0.502', a: 1 };
const KAPPA = 0.5522847498;

interface Colour {
  rgb: string;
  a: number;
}

type Face = 'Helvetica' | 'Times' | 'Courier';

/**
 * A text run in one font: what it shows (encoded) and its width at size 1. `scale` and `rise` (em of the text's size,
 * up) are 1 and 0 but for a sub- or superscript drawn from its plain character (BL707).
 */
interface Piece {
  font: PDFFont;
  text: string;
  em: number;
  scale: number;
  rise: number;
}

// A sub- or superscript character no font has, drawn from its plain character: the size and heights `augmentFace`
// (fonts/subset.ts) gives the ones it makes inside an embedded face without a `²` to measure.
const SCRIPT_SCALE = 0.6;
const SUP_RISE = 0.33;
const SUB_RISE = -0.15;

/**
 * The standard fonts of one document, embedded on first use, with the measure the export's layout uses (so legend
 * boxes, pills and labels are sized for the glyphs the PDF shows).
 */
export class PdfFonts {
  private fonts = new Map<string, PDFFont>();
  private sets = new Map<PDFFont, Set<number>>();
  private asc = new Map<PDFFont, number>();
  private cache = new Map<string, Piece[]>();
  private parsed = new Map<string, { font: PDFFont; size: number }>();
  /** E3a: the publication font's faces, each embedded once, and the lookup order behind each weight's first face. */
  private pubFonts = new Map<unknown, PdfPubFont>();
  private chains = new Map<PDFFont, PdfPubFont[]>();
  private sym: Set<number> | null = null;
  /** The layout's measure: the standard fonts' widths, or the publication font's (fonts/load.ts) for its family. */
  readonly measure: (text: string, css: string) => number;

  constructor(private doc: PDFDocument, private lib: PdfLib, private pub?: PubFontSet) {
    this.measure = pub ? pub.measureWith(this.stdMeasure) : this.stdMeasure;
  }

  /** The publication font's faces of a weight as PDF fonts, in lookup order (the first stands for the family). */
  private pubChain(bold: boolean): PdfPubFont[] {
    const chain = this.pub!.chain(bold).map((f) => {
      let pf = this.pubFonts.get(f);
      if (!pf) {
        pf = new PdfPubFont(this.doc, this.lib, f);
        this.pubFonts.set(f, pf);
      }
      return pf;
    });
    this.chains.set(chain[0] as unknown as PDFFont, chain);
    return chain;
  }

  /** Writes the embedded publication fonts' objects (after the page, before `save`). */
  finish(): void {
    for (const f of this.pubFonts.values()) f.finish();
  }

  private embed(name: string): PDFFont {
    let f = this.fonts.get(name);
    if (!f) {
      f = this.doc.embedStandardFont(name as never);
      this.fonts.set(name, f);
    }
    return f;
  }

  /** The standard font of a CSS family list and weight (italic from `style`). */
  font(family: string, weight: string, italic = false): PDFFont {
    if (this.pub && pubFontOf(family) === this.pub.id) {
      const chain = this.pubChain(isBoldWeight(weight));
      if (chain.length) return chain[0] as unknown as PDFFont;
    }
    const first = (family.split(',')[0] ?? '').replace(/["']/g, '').trim();
    const face: Face = /mono|courier|consol/i.test(first) ? 'Courier' : /sans/i.test(first) ? 'Helvetica' : /times|stix|georgia|serif|garamond|cambria/i.test(first) ? 'Times' : 'Helvetica';
    const bold = /bold|[6-9]00/.test(weight);
    const S = this.lib.StandardFonts;
    let name: string;
    if (face === 'Courier') name = bold ? (italic ? S.CourierBoldOblique : S.CourierBold) : italic ? S.CourierOblique : S.Courier;
    else if (face === 'Times') name = bold ? (italic ? S.TimesRomanBoldItalic : S.TimesRomanBold) : italic ? S.TimesRomanItalic : S.TimesRoman;
    else name = bold ? (italic ? S.HelveticaBoldOblique : S.HelveticaBold) : italic ? S.HelveticaOblique : S.Helvetica;
    return this.embed(name);
  }

  sceneFont(f: SceneFont): PDFFont {
    return this.font(f.family, f.weight);
  }

  private charset(font: PDFFont): Set<number> {
    let s = this.sets.get(font);
    if (!s) {
      s = new Set(font.getCharacterSet());
      this.sets.set(font, s);
    }
    return s;
  }

  /** The baseline's depth under the em box's top, in em (the font's ascender over ascender plus descender). */
  ascent(font: PDFFont): number {
    let a = this.asc.get(font);
    if (a === undefined) {
      const full = font.heightAtSize(1000);
      a = full > 0 ? font.heightAtSize(1000, { descender: false }) / full : 0.8;
      if (!(a > 0.5 && a < 1)) a = 0.8;
      this.asc.set(font, a);
    }
    return a;
  }

  /** The font that draws `cp` for text in `font`: the font itself, a face of its chain, Symbol, or for a publication
   *  font the standard Times; null when none has it. */
  private fontOf(cp: number, font: PDFFont, main: Set<number>, chain: PdfPubFont[] | undefined): PDFFont | null {
    if (main.has(cp)) return font;
    let alt: PdfPubFont | undefined;
    if (chain && (alt = chain.find((c) => c.face.cps.has(cp)))) return alt as unknown as PDFFont;
    this.sym ??= this.charset(this.embed(this.lib.StandardFonts.Symbol));
    if (this.sym.has(cp)) return this.embed(this.lib.StandardFonts.Symbol);
    if (chain) {
      // What a publication font and Symbol both lack († ‡ ‰) from the standard Times of its weight.
      const S = this.lib.StandardFonts;
      const std = this.embed(chain[0].face.bold ? S.TimesRomanBold : S.TimesRoman);
      if (this.charset(std).has(cp)) return std;
    }
    return null;
  }

  /**
   * `text` split into runs the main font or Symbol can show. A sub- or superscript character none of them has is its
   * plain character, smaller and lowered or raised (BL707); any other such character becomes `pdfText`'s ASCII.
   */
  pieces(text: string, font: PDFFont): Piece[] {
    const key = `${font.name}\u0000${text}`;
    let out = this.cache.get(key);
    if (out) return out;
    out = [];
    const main = this.charset(font);
    const chain = this.chains.get(font);
    let cur: PDFFont | null = null;
    let curScale = 1;
    let curRise = 0;
    let buf = '';
    const flush = () => {
      if (cur && buf) out!.push({ font: cur, text: buf, em: curScale === 1 ? cur.widthOfTextAtSize(buf, 1) : cur.widthOfTextAtSize(buf, 1) * curScale, scale: curScale, rise: curRise });
      buf = '';
    };
    for (let ch of text) {
      if (ch === 'μ' && !chain) ch = 'µ';
      let scale = 1;
      let rise = 0;
      let f = this.fontOf(ch.codePointAt(0)!, font, main, chain);
      if (!f) {
        const sc = scriptChar(ch);
        const g = sc ? this.fontOf(sc.base.codePointAt(0)!, font, main, chain) : null;
        if (g) {
          f = g;
          ch = sc!.base;
          scale = SCRIPT_SCALE;
          rise = sc!.sub ? SUB_RISE : SUP_RISE;
        } else {
          f = font;
          ch = [...pdfText(ch)].filter((c) => main.has(c.codePointAt(0)!)).join('') || '?';
        }
      }
      if (f !== cur || scale !== curScale || rise !== curRise) {
        flush();
        cur = f;
        curScale = scale;
        curRise = rise;
      }
      buf += ch;
    }
    flush();
    if (this.cache.size > 20000) this.cache.clear();
    this.cache.set(key, out);
    return out;
  }

  /** Width of `text` at `size` in `font` (with Symbol where it is used). */
  width(text: string, font: PDFFont, size: number): number {
    let em = 0;
    for (const p of this.pieces(text, font)) em += p.em;
    return em * size;
  }

  /** Width of `text` in a CSS `font` (`[style] weight size px family`) in the standard fonts. */
  private stdMeasure = (text: string, css: string): number => {
    let p = this.parsed.get(css);
    if (!p) {
      const m = /(\d+(?:\.\d+)?)px\s*(.*)$/.exec(css);
      const head = m ? css.slice(0, m.index) : css;
      p = { font: this.font(m ? m[2] : '', head, /italic|oblique/.test(head)), size: m ? Number(m[1]) : 10 };
      this.parsed.set(css, p);
    }
    return this.width(text, p.font, p.size);
  };
}

interface Known {
  fill: string;
  stroke: string;
  lw: number;
  dash: string;
  ca: number;
  CA: number;
  tf: string;
  tz: number;
  ts: number;
}

const alphaOf = (a: number | undefined) => (a === undefined || !(a < 1) ? 1 : a > 0 ? a : 0);
const round3 = (v: number) => Math.round(v * 1000) / 1000;

class PdfWriter {
  out: string[] = [];
  private known: Known = { fill: '0 0 0', stroke: '0 0 0', lw: 1, dash: '', ca: 1, CA: 1, tf: '', tz: 100, ts: 0 };
  private stack: Known[] = [];
  private gs = new Map<string, string>();
  private fontNames = new Map<PDFFont, string>();
  private colours = new Map<string, Colour>();

  constructor(private doc: PDFDocument, private page: PDFPage, private fonts: PdfFonts) {}

  colour(c: string): Colour {
    let v = this.colours.get(c);
    if (v === undefined) {
      const p = parseColour(c);
      v = p ? { rgb: `${num4(p.r / 255)} ${num4(p.g / 255)} ${num4(p.b / 255)}`, a: p.a } : FALLBACK;
      this.colours.set(c, v);
    }
    return v;
  }

  save(): void {
    this.out.push('q');
    this.stack.push({ ...this.known });
  }
  restore(): void {
    this.out.push('Q');
    this.known = this.stack.pop() ?? this.known;
  }

  /** The fill and stroke alpha (undefined: as it is). */
  alpha(ca: number | undefined, CA: number | undefined): void {
    const f = ca === undefined ? this.known.ca : round3(ca);
    const s = CA === undefined ? this.known.CA : round3(CA);
    if (f === this.known.ca && s === this.known.CA) return;
    const key = `${f}|${s}`;
    let name = this.gs.get(key);
    if (!name) {
      name = this.page.node.newExtGState('GS', this.doc.context.obj({ Type: 'ExtGState', ca: f, CA: s })).toString();
      this.gs.set(key, name);
    }
    this.out.push(`${name} gs`);
    this.known.ca = f;
    this.known.CA = s;
  }

  fillColour(rgb: string): void {
    if (this.known.fill !== rgb) {
      this.out.push(`${rgb} rg`);
      this.known.fill = rgb;
    }
  }

  strokeState(rgb: string, s: DLStroke): void {
    if (this.known.stroke !== rgb) {
      this.out.push(`${rgb} RG`);
      this.known.stroke = rgb;
    }
    if (this.known.lw !== s.width) {
      this.out.push(`${num(s.width)} w`);
      this.known.lw = s.width;
    }
    const d = s.dash;
    const dash = d && d.length > 0 && d.every((v) => Number.isFinite(v) && v >= 0) && d.some((v) => v > 0) ? d.map(num).join(' ') : '';
    if (this.known.dash !== dash) {
      this.out.push(`[${dash}] 0 d`);
      this.known.dash = dash;
    }
  }

  /** Sets the paint's state and returns its painting operator, or '' when nothing shows. Call before the path. */
  paint(fill: string | undefined, stroke: DLStroke | undefined, alpha: number): string {
    const f = fill ? this.colour(fill) : null;
    const fa = f ? f.a * alpha : 0;
    const s = stroke && stroke.width > 0 && Number.isFinite(stroke.width) ? this.colour(stroke.color) : null;
    const sa = s ? s.a * alpha : 0;
    const doFill = fa > 0;
    const doStroke = sa > 0;
    if (!doFill && !doStroke) return '';
    this.alpha(doFill ? fa : undefined, doStroke ? sa : undefined);
    if (doFill) this.fillColour(f!.rgb);
    if (doStroke) this.strokeState(s!.rgb, stroke!);
    return doFill && doStroke ? 'B' : doFill ? 'f' : 'S';
  }

  rect(x: number, y: number, w: number, h: number): string {
    return `${num(w < 0 ? x + w : x)} ${num(h < 0 ? y + h : y)} ${num(Math.abs(w))} ${num(Math.abs(h))} re`;
  }

  path(it: DLPath, op: string): void {
    const xy = it.xy;
    const count = xy.length >> 1;
    const out = this.out;
    const start = out.length;
    if (it.segments) {
      for (let i = 0; i + 1 < count; i += 2) {
        const x0 = xy[2 * i];
        const y0 = xy[2 * i + 1];
        const x1 = xy[2 * i + 2];
        const y1 = xy[2 * i + 3];
        if (Number.isFinite(x0) && Number.isFinite(y0) && Number.isFinite(x1) && Number.isFinite(y1)) out.push(`${num(x0)} ${num(y0)} m ${num(x1)} ${num(y1)} l`);
      }
    } else {
      const starts = it.starts;
      let next = 1;
      let pen = false;
      for (let i = 0; i < count; i++) {
        if (i > 0 && starts && next < starts.length && starts[next] === i) {
          next++;
          pen = false;
        }
        const x = xy[2 * i];
        const y = xy[2 * i + 1];
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        out.push(`${num(x)} ${num(y)} ${pen ? 'l' : 'm'}`);
        pen = true;
      }
      if (it.close && out.length > start) out.push('h');
    }
    if (out.length > start) out.push(op);
  }

  roundRect(x: number, y: number, w: number, h: number, r: number): void {
    if (w < 0) {
      x += w;
      w = -w;
    }
    if (h < 0) {
      y += h;
      h = -h;
    }
    const q = Math.max(0, Math.min(r, w / 2, h / 2));
    if (q <= 0) {
      this.out.push(this.rect(x, y, w, h));
      return;
    }
    const k = q / 3; // a quadratic corner as a cubic: control points 2/3 of the way to the corner, 1/3 from it
    const c = (ax: number, ay: number, bx: number, by: number, ex: number, ey: number) => `${num(ax)} ${num(ay)} ${num(bx)} ${num(by)} ${num(ex)} ${num(ey)} c`;
    this.out.push(
      `${num(x + q)} ${num(y)} m ${num(x + w - q)} ${num(y)} l`,
      c(x + w - k, y, x + w, y + k, x + w, y + q),
      `${num(x + w)} ${num(y + h - q)} l`,
      c(x + w, y + h - k, x + w - k, y + h, x + w - q, y + h),
      `${num(x + q)} ${num(y + h)} l`,
      c(x + k, y + h, x, y + h - k, x, y + h - q),
      `${num(x)} ${num(y + q)} l`,
      c(x, y + k, x + k, y, x + q, y),
      'h'
    );
  }

  rrect(it: DLRoundRect): void {
    const a = alphaOf(it.alpha);
    if (a <= 0) return;
    if (it.shadow && it.fill) {
      // The canvas's blurred shadow as three translucent copies, each a third of its alpha, grown by a third of the
      // blur more than the last and moved down by its offset: dark under the card, fading out at the edges.
      const sc = this.colour(it.shadow.color);
      const sa = (sc.a * a) / 3;
      if (sa > 0) {
        this.alpha(sa, undefined);
        this.fillColour(sc.rgb);
        const blur = Math.max(0, it.shadow.blur);
        for (let i = 0; i < 3; i++) {
          const g = (blur * i) / 6;
          this.roundRect(it.x - g, it.y + it.shadow.offsetY - g, it.w + 2 * g, it.h + 2 * g, it.r + g);
          this.out.push('f');
        }
      }
    }
    const op = this.paint(it.fill, it.stroke, a);
    if (!op) return;
    this.roundRect(it.x, it.y, it.w, it.h, it.r);
    this.out.push(op);
  }

  fontName(font: PDFFont): string {
    let n = this.fontNames.get(font);
    if (!n) {
      n = this.page.node.newFontDictionary(font.name, font.ref).toString();
      this.fontNames.set(font, n);
    }
    return n;
  }

  /** Shows `pieces` at `size` with the text rise `ts` (a raised or lowered piece adds its own, at its own size). */
  show(pieces: Piece[], size: number, ts: number): void {
    for (const p of pieces) {
      const rise = p.rise === 0 ? ts : Math.round((ts + p.rise * size) * 100) / 100;
      if (this.known.ts !== rise) {
        this.out.push(`${num(rise)} Ts`);
        this.known.ts = rise;
      }
      const tf = `${this.fontName(p.font)} ${num(p.scale === 1 ? size : size * p.scale)}`;
      if (this.known.tf !== tf) {
        this.out.push(`${tf} Tf`);
        this.known.tf = tf;
      }
      this.out.push(`${p.font.encodeText(p.text).toString()} Tj`);
    }
  }

  text(it: DLText): void {
    if (!it.text) return;
    const col = this.colour(it.color);
    const a = col.a * alphaOf(it.alpha);
    if (a <= 0) return;
    const fonts = this.fonts;
    const font = fonts.sceneFont(it.font);
    const base = it.font.size;
    const asc = fonts.ascent(font);
    // Depth of the baseline under the anchor (y down) for a run of `size`, as the canvas's textBaseline puts it.
    const drop = (size: number) => (it.baseline === 'top' ? asc * size : it.baseline === 'middle' ? (asc - 0.5) * size : -(1 - asc) * size);
    type Run = { pieces: Piece[]; size: number; dy: number };
    const runs: Run[] = [];
    let width = 0;
    if (it.rich) {
      for (const run of parseScientificRichText(it.text)) {
        if (!run.text) continue;
        const size = run.script === 'normal' ? base : Math.max(7.5, base * 0.72);
        const dy = run.script === 'sub' ? base * 0.24 : run.script === 'sup' ? -base * 0.34 : 0;
        const pieces = fonts.pieces(run.text, font);
        for (const p of pieces) width += p.em * size;
        runs.push({ pieces, size, dy: drop(size) + dy });
      }
    } else {
      const pieces = fonts.pieces(it.text, font);
      for (const p of pieces) width += p.em * base;
      runs.push({ pieces, size: base, dy: drop(base) });
    }
    if (runs.length === 0) return;
    const squeeze = !it.rich && it.maxWidth !== undefined && it.maxWidth > 0 && width > it.maxWidth ? it.maxWidth / width : 1;
    const w = width * squeeze;
    const u0 = it.align === 'center' ? -w / 2 : it.align === 'right' ? -w : 0;
    const ly0 = runs[0].dy;
    const rot = it.rotate && Number.isFinite(it.rotate) ? it.rotate : 0;
    const c = rot ? Math.cos(rot) : 1;
    const s = rot ? Math.sin(rot) : 0;
    const e = it.x + u0 * c - ly0 * s;
    const f = it.y + u0 * s + ly0 * c;
    this.alpha(a, undefined);
    this.fillColour(col.rgb);
    const tz = Math.round(squeeze * 10000) / 100;
    if (this.known.tz !== tz) {
      this.out.push(`${num(tz)} Tz`);
      this.known.tz = tz;
    }
    // Glyph space (y up) to figure units (y down), turned clockwise on screen by `rot`.
    this.out.push(`BT ${num4(c)} ${num4(s)} ${num4(s)} ${num4(-c)} ${num(e)} ${num(f)} Tm`);
    for (const run of runs) {
      this.show(run.pieces, run.size, Math.round((ly0 - run.dy) * 100) / 100);
    }
    this.out.push('ET');
  }

  markers(it: DLMarkers): void {
    const a = alphaOf(it.alpha);
    if (a <= 0 || it.shape === 'none' || it.xy.length < 2) return;
    const cross = it.shape === 'cross';
    const op = cross ? this.paint(undefined, { color: it.color, width: 1.4, dash: it.dash }, a) : this.paint(it.color, undefined, a);
    if (!op) return;
    const r = Math.max(2, it.size);
    const xy = it.xy;
    const out = this.out;
    const start = out.length;
    const k = r * KAPPA;
    for (let i = 0; i + 1 < xy.length; i += 2) {
      const cx = xy[i];
      const cy = xy[i + 1];
      if (!Number.isFinite(cx) || !Number.isFinite(cy)) continue;
      switch (it.shape) {
        case 'circle':
          out.push(
            `${num(cx + r)} ${num(cy)} m ${num(cx + r)} ${num(cy + k)} ${num(cx + k)} ${num(cy + r)} ${num(cx)} ${num(cy + r)} c ` +
              `${num(cx - k)} ${num(cy + r)} ${num(cx - r)} ${num(cy + k)} ${num(cx - r)} ${num(cy)} c ` +
              `${num(cx - r)} ${num(cy - k)} ${num(cx - k)} ${num(cy - r)} ${num(cx)} ${num(cy - r)} c ` +
              `${num(cx + k)} ${num(cy - r)} ${num(cx + r)} ${num(cy - k)} ${num(cx + r)} ${num(cy)} c h`
          );
          break;
        case 'square':
          out.push(`${num(cx - r)} ${num(cy - r)} ${num(2 * r)} ${num(2 * r)} re`);
          break;
        case 'triangle':
          out.push(`${num(cx)} ${num(cy - r * 1.15)} m ${num(cx + r)} ${num(cy + r * 0.9)} l ${num(cx - r)} ${num(cy + r * 0.9)} l h`);
          break;
        case 'diamond':
          out.push(`${num(cx)} ${num(cy - r * 1.15)} m ${num(cx + r * 1.15)} ${num(cy)} l ${num(cx)} ${num(cy + r * 1.15)} l ${num(cx - r * 1.15)} ${num(cy)} l h`);
          break;
        case 'cross':
          out.push(`${num(cx - r)} ${num(cy - r)} m ${num(cx + r)} ${num(cy + r)} l ${num(cx + r)} ${num(cy - r)} m ${num(cx - r)} ${num(cy + r)} l`);
          break;
      }
    }
    if (out.length > start) out.push(op);
  }

  /** The image as an RGB XObject with an SMask: planes split and deflated in steps (E2d; `flateStream` did it in one). */
  *image(it: DLImage): Steps<void> {
    const a = alphaOf(it.alpha);
    const n = it.width * it.height;
    if (a <= 0 || it.width <= 0 || it.height <= 0 || it.pixels.length < n * 4) return;
    const px = it.pixels;
    const rgb = new Uint8Array(n * 3);
    const alpha = new Uint8Array(n);
    let opaque = true;
    for (let s = 0; s < n; s += PIXEL_CHUNK) {
      const e = Math.min(n, s + PIXEL_CHUNK);
      for (let i = s, j = s * 3; i < e; i++, j += 3) {
        const p = i * 4;
        rgb[j] = px[p];
        rgb[j + 1] = px[p + 1];
        rgb[j + 2] = px[p + 2];
        alpha[i] = px[p + 3];
        if (px[p + 3] !== 255) opaque = false;
      }
      if (e < n) yield;
    }
    const ctx = this.doc.context;
    const dict: Record<string, unknown> = { Type: 'XObject', Subtype: 'Image', Width: it.width, Height: it.height, ColorSpace: 'DeviceRGB', BitsPerComponent: 8, Interpolate: true, Filter: 'FlateDecode' };
    if (!opaque) {
      const mask = yield* zlibSteps(alpha);
      dict.SMask = ctx.register(ctx.stream(mask, { Type: 'XObject', Subtype: 'Image', Width: it.width, Height: it.height, ColorSpace: 'DeviceGray', BitsPerComponent: 8, Interpolate: true, Filter: 'FlateDecode' }));
    }
    const ref = ctx.register(ctx.stream(yield* zlibSteps(rgb), dict as never));
    const name = this.page.node.newXObject('Im', ref).toString();
    this.alpha(a, undefined);
    const x = it.w < 0 ? it.x + it.w : it.x;
    const y = it.h < 0 ? it.y + it.h : it.y;
    const h = Math.abs(it.h);
    // The unit square, its first row at the top: y down, so the image space's v = 1 lands on `y`.
    this.out.push(`q ${num(Math.abs(it.w))} 0 0 ${num(-h)} ${num(x)} ${num(y + h)} cm ${name} Do Q`);
  }

  /** The items in paint order, one step each (E2d: the job yields between them). */
  *items(list: readonly DisplayItem[]): Steps<void> {
    for (const it of list) {
      switch (it.k) {
        case 'rect': {
          // A clear is the transparent figure's background: the page is transparent where nothing is drawn.
          if (it.clear) break;
          const op = this.paint(it.fill, it.stroke, alphaOf(it.alpha));
          if (op) this.out.push(this.rect(it.x, it.y, it.w, it.h), op);
          break;
        }
        case 'path': {
          const op = this.paint(it.fill, it.stroke, alphaOf(it.alpha));
          if (op) this.path(it, op);
          break;
        }
        case 'rrect':
          this.rrect(it);
          break;
        case 'text':
          this.text(it);
          break;
        case 'markers':
          this.markers(it);
          break;
        case 'image':
          yield* this.image(it);
          break;
        case 'clip':
          if (it.items.length === 0) break;
          this.save();
          this.out.push(`${this.rect(it.x, it.y, it.w, it.h)} W n`);
          yield* this.items(it.items);
          this.restore();
          break;
      }
      yield;
    }
  }
}

/**
 * Writes `list` on a new page of `doc`, `ptPerUnit` points per figure unit, with `fonts` (the measure the list was
 * laid out with). Returns the page and its content stream as written (before compression).
 */
export function writeDisplayListPdf(doc: PDFDocument, list: DisplayList, fonts: PdfFonts, ptPerUnit = 0.75): { page: PDFPage; content: string } {
  return runSteps(writeDisplayListPdfSteps(doc, list, fonts, ptPerUnit));
}

/** `writeDisplayListPdf` as steps (E2d): one item per step, the image planes and the content stream deflated in chunks. */
export function* writeDisplayListPdfSteps(doc: PDFDocument, list: DisplayList, fonts: PdfFonts, ptPerUnit = 0.75): Steps<{ page: PDFPage; content: string }> {
  const k = Number.isFinite(ptPerUnit) && ptPerUnit > 0 ? ptPerUnit : 0.75;
  const wPt = Math.max(1, list.width * k);
  const hPt = Math.max(1, list.height * k);
  const page = doc.addPage([wPt, hPt]);
  const w = new PdfWriter(doc, page, fonts);
  w.out.push(`q ${num4(k)} 0 0 ${num4(-k)} 0 ${num(hPt)} cm`);
  yield* w.items(list.items);
  w.out.push('Q');
  // The pieces joined by newlines straight into bytes, in steps (a join flattens every piece at once). ASCII only
  // (text is hex strings, X4): one byte per character, as `flateStream` makes them.
  const out = w.out;
  let size = out.length - 1;
  for (const piece of out) size += piece.length;
  const bytes = new Uint8Array(size);
  let o = 0;
  let mark = 0;
  for (let p = 0; p < out.length; p++) {
    if (p > 0) bytes[o++] = 10;
    const piece = out[p];
    for (let i = 0; i < piece.length; i++) bytes[o++] = piece.charCodeAt(i);
    if (o - mark > 1 << 14) {
      mark = o;
      yield;
    }
  }
  page.node.addContentStream(doc.context.register(doc.context.stream(yield* zlibSteps(bytes), { Filter: 'FlateDecode' })));
  return {
    page,
    get content(): string {
      return out.join('\n');
    },
  };
}
