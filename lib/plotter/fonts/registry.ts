/**
 * E3a: the publication fonts of D40 (SIL OFL 1.1, listed on /licenses), framework-free and without the font code, so
 * the export dialog can name them without loading anything. A font has two faces, regular (CSS weights up to 600: the
 * plot's 500 and 600 labels are set in the regular face, as LaTeX sets figure text) and bold (above 600); each face is
 * one or more `.woff` files of the fontsource package, served from `/fonts/` (scripts/copy-fonts.mjs) and fetched only
 * when the font is chosen (load.ts). A character the font lacks comes from its fallback font (per glyph, the same in
 * the canvas, the SVG and the PDF). Coverage of the plotter's label characters is checked by fonts.test.ts and the
 * harness's check-fonts.mjs against `missing` below (notes-E3a.md).
 */

export type PubFontId = 'stix' | 'cmu';

export interface PubFontFile {
  /** File name under `/fonts/` and in the package's `files/`. */
  file: string;
  /** The fontsource package it is copied from. */
  pkg: string;
  /** The package's unicode-range for the file. */
  unicodeRange: string;
}

export interface PubFontDef {
  id: PubFontId;
  /** The font's own family name, written in SVG files. */
  family: string;
  /** The family name of the faces this page loads (its own, so a font of the same name used earlier cannot stand in). */
  canvasFamily: string;
  /** The look it gives, for the dialog. */
  look: string;
  /** Files of the regular and the bold face, in fallback order within the face. */
  regular: readonly PubFontFile[];
  bold: readonly PubFontFile[];
  /** Weight of the files' own regular and bold (CMU Serif's regular is published as 500). */
  weights: readonly [number, number];
  /** Characters its own files have that it leaves to its fallback (so a run of them is set in one font). */
  exclude: string;
  /** The font characters it lacks come from (null: none). */
  fallback: PubFontId | null;
  /** The plotter's label characters (LABEL_CHARS) that neither its files nor its fallback's draw, as checked (fonts.test.ts). */
  missing: string;
  /** Licence, as listed on /licenses. */
  licence: string;
}

const LATIN =
  'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';
const GREEK = 'U+0370-0377,U+037A-037F,U+0384-038A,U+038C,U+038E-03A1,U+03A3-03FF';

const stix = (sub: string, w: number, range: string): PubFontFile => ({ file: `stix-two-text-${sub}-${w}-normal.woff`, pkg: '@fontsource/stix-two-text', unicodeRange: range });
const cmu = (w: number): PubFontFile => ({ file: `cmu-serif-latin-${w}-normal.woff`, pkg: '@fontsource/cmu-serif', unicodeRange: LATIN });

export const PUB_FONTS: Readonly<Record<PubFontId, PubFontDef>> = {
  stix: {
    id: 'stix',
    family: 'STIX Two Text',
    canvasFamily: 'Plotter STIX Two Text',
    look: 'Times (IEEE papers)',
    regular: [stix('latin', 400, LATIN), stix('greek', 400, GREEK)],
    bold: [stix('latin', 700, LATIN), stix('greek', 700, GREEK)],
    weights: [400, 700],
    exclude: '',
    fallback: null,
    missing: '†‡‰←→≤≥≠≈∞√∑∫∂∠',
    licence: 'OFL-1.1',
  },
  cmu: {
    id: 'cmu',
    family: 'CMU Serif',
    canvasFamily: 'Plotter CMU Serif',
    look: 'Computer Modern (LaTeX)',
    regular: [cmu(500)],
    bold: [cmu(700)],
    weights: [500, 700],
    // Its own ¹ ² ³ beside STIX Two's other superscripts would mix two designs in one exponent.
    exclude: '¹²³',
    fallback: 'stix',
    missing: '≤≥≠≈∞∑∫∂∠',
    licence: 'OFL-1.1',
  },
};

export const PUB_FONT_IDS: readonly PubFontId[] = ['stix', 'cmu'];

export const isPubFontId = (v: unknown): v is PubFontId => v === 'stix' || v === 'cmu';

/** The face a CSS weight uses: bold above 600 (`bold`, 700–900), else regular. */
export function isBoldWeight(weight: string | number): boolean {
  const w = typeof weight === 'number' ? weight : /bold/i.test(weight) ? 700 : Number.parseInt(weight, 10);
  return Number.isFinite(w) && w > 600;
}

/** The fonts a font's text is set in, itself first, then its fallbacks. */
export function pubFontChain(id: PubFontId): PubFontDef[] {
  const out: PubFontDef[] = [];
  for (let d: PubFontDef | null = PUB_FONTS[id]; d && !out.includes(d); d = d.fallback ? PUB_FONTS[d.fallback] : null) out.push(d);
  return out;
}

/** The CSS family list the export's text items carry (canvas names, then a generic serif). */
export function pubFontCss(id: PubFontId): string {
  return [...pubFontChain(id).map((d) => `"${d.canvasFamily}"`), 'serif'].join(', ');
}

/** The font a family list starts with when it is a publication font's canvas list, else null. */
export function pubFontOf(family: string): PubFontId | null {
  const first = (family.split(',')[0] ?? '').replace(/["']/g, '').trim();
  for (const id of PUB_FONT_IDS) if (PUB_FONTS[id].canvasFamily === first) return id;
  return null;
}

/** Every file of a font and its fallbacks, each once. */
export function pubFontFiles(id: PubFontId): PubFontFile[] {
  const out: PubFontFile[] = [];
  for (const d of pubFontChain(id)) for (const f of [...d.regular, ...d.bold]) if (!out.some((g) => g.file === f.file)) out.push(f);
  return out;
}

/**
 * The characters the plotter's labels use besides printable ASCII and Latin-1: unit symbols and prefixes (µ, Ω, °),
 * Greek letters of the rich-text names, signs (− ± × · … – —), the tick exponents' superscripts and the math signs of
 * escape.ts's tables. The coverage check and the tests read it.
 */
export const LABEL_CHARS: string = (() => {
  let s = '';
  for (let c = 0x20; c < 0x7f; c++) s += String.fromCharCode(c);
  for (let c = 0xa0; c <= 0xff; c++) s += String.fromCharCode(c);
  for (let c = 0x391; c <= 0x3a9; c++) if (c !== 0x3a2) s += String.fromCharCode(c);
  for (let c = 0x3b1; c <= 0x3c9; c++) s += String.fromCharCode(c);
  return s + 'Ω−–—‐…·•′″‘’‚“”„†‡‰€™←→⁰¹²³⁴⁵⁶⁷⁸⁹⁻₀±×≤≥≠≈∞√∑∫∂∠ ';
})();
