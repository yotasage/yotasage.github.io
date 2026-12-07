/**
 * E3a: a publication font loaded for an export. Its files (registry.ts) are fetched from `/fonts/` the first time the
 * font is chosen in a thread (the data worker, or the page without one) and kept for the thread's life; TrueType faces
 * get the superscripts the fontsource subsets lack (subset.ts `augmentFace`). The set answers, per code point and
 * weight, which face draws it (the font's own faces, then its fallback's: the canvas's family list does the same),
 * measures text by advance widths for the layout of every format, and adds its faces (without layout tables, so no
 * kerning or ligatures) to the thread's FontFaceSet under the font's canvas family name, so the canvas preview and the
 * PNG draw what the SVG and the PDF hold.
 */

import { type PubFontDef, type PubFontFile, type PubFontId, isBoldWeight, isPubFontId, pubFontChain, pubFontCss, pubFontOf } from './registry';
import { type SfntFace, parseFont } from './sfnt';
import { augmentFace, plainFont } from './subset';
import { type Steps, awaitStep } from '../scene/steps';

export interface PubFace {
  def: PubFontDef;
  file: PubFontFile;
  bold: boolean;
  face: SfntFace;
  /** Code point → glyph id of the characters this face draws in its chain (earlier faces of the family win). */
  cps: Map<number, number>;
}

type Measure = (text: string, font: string) => number;

/** Width in em of a character no face of the set has (drawn by the canvas's or the PDF's own fallback). */
export const MISSING_EM = 0.55;

export class PubFontSet {
  readonly css: string;
  private readonly chains: [PubFace[], PubFace[]];
  private readonly picks = new Map<number, PubFace | null>();

  constructor(readonly id: PubFontId, faces: PubFace[]) {
    this.css = pubFontCss(id);
    const order = pubFontChain(id);
    const chain = (bold: boolean) => order.flatMap((d) => faces.filter((f) => f.def === d && f.bold === bold));
    this.chains = [chain(false), chain(true)];
  }

  /** The faces of a weight in the order characters are looked up. */
  chain(bold: boolean): PubFace[] {
    return this.chains[bold ? 1 : 0];
  }

  /** The face that draws `cp` at a weight; null when none has it. */
  faceFor(cp: number, bold: boolean): PubFace | null {
    const key = bold ? -cp - 1 : cp;
    let f = this.picks.get(key);
    if (f === undefined) {
      f = this.chain(bold).find((x) => x.cps.has(cp)) ?? null;
      this.picks.set(key, f);
    }
    return f;
  }

  /** Width of `text` at size 1 (em) in the font's faces of a weight. */
  em(text: string, bold: boolean): number {
    let em = 0;
    for (const ch of text) {
      const cp = ch.codePointAt(0)!;
      const f = this.faceFor(cp, bold);
      em += f ? f.face.advances[f.cps.get(cp)!] / f.face.unitsPerEm : MISSING_EM;
    }
    return em;
  }

  /** The layout's measure: this font for its own family list, `other` for any other family. */
  measureWith(other: Measure): Measure {
    const parsed = new Map<string, { own: boolean; bold: boolean; size: number }>();
    const widths = new Map<string, number>();
    return (text, css) => {
      let p = parsed.get(css);
      if (!p) {
        const m = /(\d+(?:\.\d+)?)px\s*(.*)$/.exec(css);
        const head = m ? css.slice(0, m.index) : css;
        p = { own: pubFontOf(m ? m[2] : '') === this.id, bold: isBoldWeight(head.trim().split(/\s+/).pop() ?? '400'), size: m ? Number(m[1]) : 10 };
        parsed.set(css, p);
      }
      if (!p.own) return other(text, css);
      const key = `${p.bold ? 'b' : 'r'}${text}`;
      let em = widths.get(key);
      if (em === undefined) {
        em = this.em(text, p.bold);
        if (widths.size > 20000) widths.clear();
        widths.set(key, em);
      }
      return em * p.size;
    };
  }

  /** Every face once, in chain order (regular, then bold). */
  faces(): PubFace[] {
    return [...this.chains[0], ...this.chains[1]];
  }
}

/** How the bytes of a font file are got: fetched from `/fonts/` by default; the tests read the package's file. */
export type FontFileLoader = (file: PubFontFile) => Promise<Uint8Array>;

let loader: FontFileLoader = async (file) => {
  const res = await fetch(`/fonts/${file.file}`);
  if (!res.ok) throw new Error(`Font ${file.file} could not be loaded (${res.status}).`);
  return new Uint8Array(await res.arrayBuffer());
};

export function setFontFileLoader(l: FontFileLoader): void {
  loader = l;
  sets.clear();
}

const sets = new Map<PubFontId, Promise<PubFontSet>>();
const parsed = new Map<string, Promise<SfntFace>>();

function face(file: PubFontFile): Promise<SfntFace> {
  let p = parsed.get(file.file);
  if (!p) {
    p = loader(file).then((b) => augmentFace(parseFont(b)));
    p.catch(() => parsed.delete(file.file));
    parsed.set(file.file, p);
  }
  return p;
}

const excluded = (d: PubFontDef) => new Set([...d.exclude].map((c) => c.codePointAt(0)!));

/** The font's set (its files and its fallback's, fetched and read once per thread). */
export function loadPubFont(id: PubFontId): Promise<PubFontSet> {
  let p = sets.get(id);
  if (!p) {
    p = (async () => {
      const faces: PubFace[] = [];
      for (const d of pubFontChain(id)) {
        const ex = excluded(d);
        for (const bold of [false, true]) {
          const seen = new Set<number>();
          for (const file of bold ? d.bold : d.regular) {
            const f = await face(file);
            const cps = new Map<number, number>();
            for (const [cp, g] of f.cmap) if (!ex.has(cp) && !seen.has(cp)) cps.set(cp, g), seen.add(cp);
            faces.push({ def: d, file, bold, face: f, cps });
          }
        }
      }
      return new PubFontSet(id, faces);
    })();
    p.catch(() => sets.delete(id));
    sets.set(id, p);
  }
  return p;
}

/** `loadPubFont` as a step of an export job. */
export function* loadPubFontSteps(id: PubFontId): Steps<PubFontSet> {
  return yield* awaitStep(loadPubFont(id));
}

/** A CSS unicode-range of code points. */
export function unicodeRange(cps: Iterable<number>): string {
  const s = [...cps].sort((a, b) => a - b);
  const out: string[] = [];
  const hex = (v: number) => v.toString(16).toUpperCase();
  for (let i = 0; i < s.length; ) {
    let j = i;
    while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++;
    out.push(j > i ? `U+${hex(s[i])}-${hex(s[j])}` : `U+${hex(s[i])}`);
    i = j + 1;
  }
  return out.join(',');
}

/** The CSS weight range a face stands for (registry.ts: regular up to 600, bold above). */
export const faceWeights = (bold: boolean): string => (bold ? '601 1000' : '1 600');

interface FaceSet {
  add(face: FontFace): unknown;
}
type FontFaceCtor = new (family: string, source: BufferSource, descriptors?: FontFaceDescriptors) => FontFace;

const registered = new Map<PubFontId, Promise<boolean>>();

/**
 * Adds the set's faces to this thread's FontFaceSet (the worker's `self.fonts` or the page's `document.fonts`) and
 * waits for them; once per thread. False where there is no FontFace (Node), where the canvas cannot use the font.
 */
export function registerCanvasFaces(set: PubFontSet): Promise<boolean> {
  let p = registered.get(set.id);
  if (!p) {
    const g = globalThis as unknown as { fonts?: FaceSet; document?: { fonts?: FaceSet }; FontFace?: FontFaceCtor };
    const target = g.fonts ?? g.document?.fonts;
    const Ctor = g.FontFace;
    if (!target || !Ctor) return Promise.resolve(false);
    p = Promise.all(
      set.faces().map(async (f) => {
        if (f.cps.size === 0) return;
        const ff = new Ctor(f.def.canvasFamily, plainFont(f.face) as Uint8Array<ArrayBuffer>, { weight: faceWeights(f.bold), unicodeRange: unicodeRange(f.cps.keys()) });
        target.add(ff);
        await ff.load();
      })
    ).then(() => true);
    p.catch(() => registered.delete(set.id));
    registered.set(set.id, p);
  }
  return p;
}

/** What an export lays out with for a publication font: its measure (`base` for other families) and family list. */
export interface ExportFontOptions {
  set?: PubFontSet;
  measure?: Measure;
  fontFamily?: string;
}

/**
 * The publication font of an export as a step (nothing when `id` is not one): loaded, its faces added to this
 * thread's canvas fonts when `canvas` (PNG, preview), and its measure over `base`.
 */
export function* exportFontSteps(id: unknown, base: () => Measure, canvas: boolean): Steps<ExportFontOptions> {
  if (!isPubFontId(id)) return {};
  const set = yield* loadPubFontSteps(id);
  if (canvas) yield* awaitStep(registerCanvasFaces(set));
  return { set, measure: set.measureWith(base()), fontFamily: set.css };
}
