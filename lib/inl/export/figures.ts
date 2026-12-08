/**
 * L9a: a chart's display list as PNG, SVG or PDF in the publication look (design.md "Exports": white background, text
 * at 8 pt or more). The list is built by the chart's own builder (lib/inl/chart/*) with `printTheme`: the light
 * colours and the plotter's publication font STIX Two Text (fetched from /fonts/ once per page, lib/plotter/fonts/),
 * so the SVG carries the glyphs it uses as `@font-face` subsets and the PDF embeds them (Type 0, FontFile2/3). The
 * writers are the plotter's (scene/canvas.ts, scene/svg.ts, scene/pdf.ts with `@cantoo/pdf-lib` loaded here); this
 * module is itself loaded with `await import` on the first export, so the page's first load carries none of it.
 */

import type { DisplayList } from '../../plotter/scene/list';
import { drawDisplayList } from '../../plotter/scene/canvas';
import { displayListSvg } from '../../plotter/scene/svg';
import { PdfFonts, writeDisplayListPdf } from '../../plotter/scene/pdf';
import { loadPubFont, registerCanvasFaces, type PubFontSet } from '../../plotter/fonts/load';
import { SvgPubFonts } from '../../plotter/fonts/svg';
import { LIGHT_THEME, type ChartTheme } from '../chart/theme';

export type FigureFormat = 'png' | 'svg' | 'pdf';

/** Points per figure unit: the charts' smallest text is 10 units, so 8 pt in print. */
export const PT_PER_UNIT = 0.8;
/** PNG pixels per figure unit (a 2× pixel ratio). */
export const PNG_SCALE = 2;
const FONT = 'stix';

let fontSet: Promise<PubFontSet> | null = null;
/** The publication font, loaded once per page (the report lays out with it too). */
export const pubFont = (): Promise<PubFontSet> => {
  fontSet ??= loadPubFont(FONT);
  fontSet.catch(() => (fontSet = null));
  return fontSet;
};

/** The print look with the publication font in place of the page's faces. */
export async function printTheme(): Promise<ChartTheme> {
  const set = await pubFont();
  return { ...LIGHT_THEME, sans: set.css, mono: set.css };
}

/** A rough width of text in a CSS font (only for the SVG's `maxWidth` of text the publication font does not hold). */
export function roughMeasure(text: string, css: string): number {
  const m = /(\d+(?:\.\d+)?)px/.exec(css);
  return text.length * (m ? Number(m[1]) : 10) * 0.55;
}

async function png(list: DisplayList, set: PubFontSet): Promise<Blob> {
  await registerCanvasFaces(set);
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(list.width * PNG_SCALE));
  cv.height = Math.max(1, Math.round(list.height * PNG_SCALE));
  const ctx = cv.getContext('2d');
  if (!ctx) throw new Error('No 2D canvas');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.setTransform(PNG_SCALE, 0, 0, PNG_SCALE, 0, 0);
  drawDisplayList(ctx, list);
  return new Promise((resolve, reject) => cv.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encoding failed'))), 'image/png'));
}

function svg(list: DisplayList, set: PubFontSet): Blob {
  const text = displayListSvg(list, { measure: set.measureWith(roughMeasure), fonts: new SvgPubFonts(set), idPrefix: 'inl', sizePt: { w: list.width * PT_PER_UNIT, h: list.height * PT_PER_UNIT } });
  return new Blob([text], { type: 'image/svg+xml' });
}

async function pdf(list: DisplayList, set: PubFontSet, title: string): Promise<Blob> {
  const lib = await import('@cantoo/pdf-lib');
  const doc = await lib.PDFDocument.create();
  doc.setTitle(title.slice(0, 200));
  doc.setCreator('INL & DNL analyser, yotasage.github.io');
  doc.setProducer('pdf-lib');
  const fonts = new PdfFonts(doc, lib, set);
  writeDisplayListPdf(doc, list, fonts, PT_PER_UNIT);
  fonts.finish();
  // Without object streams: the font and page dictionaries stay plain text (a reader or a check finds /FontFile2).
  const bytes = await doc.save({ useObjectStreams: false });
  return new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' });
}

/** The figure `build` makes with the print look, as a file of `format`. */
export async function figureBlob(build: (theme: ChartTheme) => DisplayList, format: FigureFormat, title: string): Promise<Blob> {
  const set = await pubFont();
  const list = build({ ...LIGHT_THEME, sans: set.css, mono: set.css });
  if (format === 'svg') return svg(list, set);
  if (format === 'png') return png(list, set);
  return pdf(list, set, title);
}
