/**
 * L9a: a chart's display list as PNG, SVG or PDF in the publication look (design.md "Exports": white background, text
 * at 8 pt or more). The list is built by the chart's own builder (lib/inl/chart/*) with `printTheme`: the light
 * colours and the plotter's publication font STIX Two Text (fetched from /fonts/ once per page, lib/plotter/fonts/),
 * so the SVG carries the glyphs it uses as `@font-face` subsets and the PDF embeds them (Type 0, FontFile2/3). The
 * writers are the plotter's (scene/canvas.ts, scene/svg.ts, scene/pdf.ts with `@cantoo/pdf-lib` loaded here); this
 * module is itself loaded with `await import` on the first export, so the page's first load carries none of it.
 *
 * P6b-2 (D54): a figure at an `ExportSetup` (lib/plotter/exportPresets.ts, imported unchanged). `figureLayout` turns a
 * setup and the figure's own size into the size the builder is called at (figure units), points per unit
 * (`textPt / 10`: the tick text is 10 units), the widest trace's width and the PNG's DPI and pixels. The Default
 * preset (or no setup) is today's export: the figure's own size at `PT_PER_UNIT` 0.8 and `PNG_SCALE` 2, the same
 * numbers through the same code, so the one-click files do not change.
 */

import type { DisplayItem, DisplayList, DLStroke } from '../../plotter/scene/list';
import { drawDisplayList } from '../../plotter/scene/canvas';
import { displayListSvg } from '../../plotter/scene/svg';
import { PdfFonts, writeDisplayListPdf } from '../../plotter/scene/pdf';
import { loadPubFont, registerCanvasFaces, type PubFontSet } from '../../plotter/fonts/load';
import type { PubFontId } from '../../plotter/fonts/registry';
import { SvgPubFonts } from '../../plotter/fonts/svg';
import { PNG_MAX_SIDE, isDefaultSetup, type ExportSetup } from '../../plotter/exportPresets';
import { LIGHT_THEME, type ChartTheme } from '../chart/theme';

export type FigureFormat = 'png' | 'svg' | 'pdf';

/** Points per figure unit: the charts' smallest text is 10 units, so 8 pt in print. */
export const PT_PER_UNIT = 0.8;
/** PNG pixels per figure unit (a 2× pixel ratio). */
export const PNG_SCALE = 2;
/** The charts' tick text in figure units: a setup's `textPt` is this many units. */
export const TICK_UNITS = 10;

/** A figure's size in figure units. */
export interface FigureSize {
  width: number;
  height: number;
}

/** What can be exported: a builder called with the print look at a size, and the figure's own size. */
export interface FigureSource {
  /** The size the page draws it at (the Default preset's). */
  size: FigureSize;
  build(theme: ChartTheme, size: FigureSize): DisplayList;
}

/** How a figure is made at a setup (see the file's header). */
export interface FigureLayout {
  /** The size the builder is called at, in figure units. */
  widthU: number;
  heightU: number;
  ptPerUnit: number;
  /** The page's size in points (SVG and PDF). */
  widthPt: number;
  heightPt: number;
  /** The widest trace's line width in figure units (undefined: the builder's own widths). */
  lineWidth?: number;
  /** The PNG's DPI (lowered so no side passes `PNG_MAX_SIDE`), pixels per unit and size. */
  dpi: number;
  pngScale: number;
  pngW: number;
  pngH: number;
  font: PubFontId;
}

/** E4b (moved here in E5c, so the preview's size line says the files' pixels): the layout at the files' DPI (null: the
 *  setup's), its pixels kept under `PNG_MAX_SIDE`. */
export function layoutAtDpi(lay: FigureLayout, dpi: number | null): FigureLayout {
  if (dpi === null || !(dpi > 0)) return lay;
  let d = dpi;
  const long = Math.max(lay.widthPt, lay.heightPt);
  if ((long * d) / 72 > PNG_MAX_SIDE) d = Math.floor((PNG_MAX_SIDE * 72) / long);
  const pngScale = (d * lay.ptPerUnit) / 72;
  return { ...lay, dpi: d, pngScale, pngW: Math.min(PNG_MAX_SIDE, Math.max(1, Math.round(lay.widthU * pngScale))), pngH: Math.min(PNG_MAX_SIDE, Math.max(1, Math.round(lay.heightU * pngScale))) };
}

const positive = (v: number, d: number): number => (Number.isFinite(v) && v > 0 ? v : d);

/** The layout of a figure of size `own` at `setup` (null or the Default preset: today's export). */
export function figureLayout(setup: ExportSetup | null | undefined, own: FigureSize): FigureLayout {
  const ow = positive(own.width, 1);
  const oh = positive(own.height, 1);
  if (!setup || isDefaultSetup(setup)) {
    return {
      widthU: ow, heightU: oh, ptPerUnit: PT_PER_UNIT, widthPt: ow * PT_PER_UNIT, heightPt: oh * PT_PER_UNIT,
      dpi: (PNG_SCALE * 72) / PT_PER_UNIT, pngScale: PNG_SCALE, pngW: Math.max(1, Math.round(ow * PNG_SCALE)), pngH: Math.max(1, Math.round(oh * PNG_SCALE)), font: 'stix',
    };
  }
  const widthPt = positive(setup.widthPt, ow * PT_PER_UNIT);
  // Without a text size the chart is scaled to the setup's width (its text with it).
  const k = setup.textPt !== null && setup.textPt > 0 ? setup.textPt / TICK_UNITS : widthPt / ow;
  const heightPt = setup.heightPt !== null && setup.heightPt > 0 ? setup.heightPt : (widthPt * oh) / ow;
  const widthU = widthPt / k;
  const heightU = heightPt / k;
  let dpi = positive(setup.dpi, 300);
  const long = Math.max(widthPt, heightPt);
  if ((long * dpi) / 72 > PNG_MAX_SIDE) dpi = Math.floor((PNG_MAX_SIDE * 72) / long);
  const pngScale = (dpi * k) / 72;
  return {
    widthU, heightU, ptPerUnit: k, widthPt, heightPt,
    ...(setup.lineWidthPt !== null && setup.lineWidthPt > 0 ? { lineWidth: setup.lineWidthPt / k } : {}),
    dpi, pngScale,
    pngW: Math.min(PNG_MAX_SIDE, Math.max(1, Math.round(widthU * pngScale))),
    pngH: Math.min(PNG_MAX_SIDE, Math.max(1, Math.round(heightU * pngScale))),
    font: setup.pubFont === 'cmu' ? 'cmu' : 'stix',
  };
}

/**
 * E7a: the page a figure's Python script and TikZ file are written at, so that every format of one figure has the same
 * size, text, line width, font and DPI: the drawn files' layout of `own` at `setup` (the Default preset's too: its
 * 608 × 352 pt chart at 180 DPI, where the plotter's own Default page is 10 in at 300) as a Custom setup, at the files'
 * `dpi` (null: the setup's). `tickSize` is the spec's tick text in figure units: python.ts and tikz.ts scale the figure
 * by `textPt / tickSize`, which this makes the drawn layout's points per unit.
 */
export function codeSetup(setup: ExportSetup, own: FigureSize, dpi: number | null, tickSize: number): ExportSetup {
  const lay = layoutAtDpi(figureLayout(setup, own), dpi);
  const k = lay.ptPerUnit;
  return { ...setup, preset: 'custom', widthPt: lay.widthPt, heightPt: lay.heightPt, textPt: tickSize * k, lineWidthPt: lay.lineWidth !== undefined ? lay.lineWidth * k : null, pubFont: lay.font, dpi: lay.dpi };
}

/** The widest stroke of a path drawn in a plot area (inside a clip): the traces', not the frame's or the legend's. */
export function widestTrace(items: readonly DisplayItem[], inClip = false): number {
  let w = 0;
  for (const it of items) {
    if (it.k === 'clip') w = Math.max(w, widestTrace(it.items, true));
    else if (inClip && it.k === 'path' && it.stroke && Number.isFinite(it.stroke.width)) w = Math.max(w, it.stroke.width);
  }
  return w;
}

const scaled = (s: DLStroke, f: number): DLStroke => ({ ...s, width: s.width * f });

/** `items` with every stroke's width times `f` (frame, grid and legend in proportion to the traces). */
export function scaleLines(items: readonly DisplayItem[], f: number): DisplayItem[] {
  return items.map((it): DisplayItem => {
    if (it.k === 'clip') return { ...it, items: scaleLines(it.items, f) };
    if ((it.k === 'path' || it.k === 'rect' || it.k === 'rrect') && it.stroke) return { ...it, stroke: scaled(it.stroke, f) };
    return it;
  });
}

/** The list `src` makes at `lay` with `theme`: built at the layout's size, its lines scaled to the setup's. */
export function figureList(src: FigureSource, theme: ChartTheme, lay: FigureLayout): DisplayList {
  const list = src.build(theme, { width: lay.widthU, height: lay.heightU });
  if (lay.lineWidth === undefined) return list;
  const widest = widestTrace(list.items);
  if (!(widest > 0)) return list;
  return { ...list, items: scaleLines(list.items, lay.lineWidth / widest) };
}

const fontSets = new Map<PubFontId, Promise<PubFontSet>>();
/** A publication font, loaded once per page (the report lays out with STIX too). */
export const pubFont = (id: PubFontId = 'stix'): Promise<PubFontSet> => {
  let p = fontSets.get(id);
  if (!p) {
    p = loadPubFont(id);
    fontSets.set(id, p);
    p.catch(() => fontSets.delete(id));
  }
  return p;
};

/** The print look with the publication font in place of the page's faces. */
export async function printTheme(id: PubFontId = 'stix'): Promise<ChartTheme> {
  const set = await pubFont(id);
  return { ...LIGHT_THEME, sans: set.css, mono: set.css };
}

/** A rough width of text in a CSS font (only for the SVG's `maxWidth` of text the publication font does not hold). */
export function roughMeasure(text: string, css: string): number {
  const m = /(\d+(?:\.\d+)?)px/.exec(css);
  return text.length * (m ? Number(m[1]) : 10) * 0.55;
}

/**
 * The figure as a PNG at `scale` pixels per unit (no DPI chunk: the canvas encoder writes none); E4b: `type`
 * `image/jpeg` with `quality` 0–1 for the JPG (white background either way; jpgDpi.ts writes its density).
 */
export async function figurePng(list: DisplayList, set: PubFontSet, scale: number, type: 'image/png' | 'image/jpeg' = 'image/png', quality?: number, white = true): Promise<Blob> {
  await registerCanvasFaces(set);
  const cv = document.createElement('canvas');
  cv.width = Math.min(PNG_MAX_SIDE, Math.max(1, Math.round(list.width * scale)));
  cv.height = Math.min(PNG_MAX_SIDE, Math.max(1, Math.round(list.height * scale)));
  const ctx = cv.getContext('2d');
  if (!ctx) throw new Error('No 2D canvas');
  // E5c: `white` false leaves a PNG of a clear look (background none) transparent; a JPG is always on white.
  if (white || type === 'image/jpeg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, cv.width, cv.height);
  }
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  drawDisplayList(ctx, list);
  return new Promise((resolve, reject) => cv.toBlob((b) => (b ? resolve(b) : reject(new Error(`${type} encoding failed`))), type, quality));
}

/** The figure as SVG text, `k` points per unit. */
export function figureSvg(list: DisplayList, set: PubFontSet, k: number): string {
  return displayListSvg(list, { measure: set.measureWith(roughMeasure), fonts: new SvgPubFonts(set), idPrefix: 'inl', sizePt: { w: list.width * k, h: list.height * k } });
}

const ARROW = /\s*\u2192\s*/g;
const ROOT = /\u221a(\(?[\p{L}\p{N}]+\)?)/gu;

/**
 * K17 (BL279): the list's text written with glyphs the publication font has, for a PDF: a step's arrow (`31 → 32`, the
 * carry marks and the Bits chart's notes) as an en dash (`31–32`) and a square root (`σ/√m`, the averaging chart's
 * white-noise line) as a power (`σ/m^½`), each only when no face of `set` draws it (STIX Two Text's files have
 * neither; CMU Serif has the arrow). So a PDF embeds every glyph it shows instead of leaving them to the reader's
 * Symbol font. Other text is unchanged.
 */
export function pdfGlyphs(items: readonly DisplayItem[], set: Pick<PubFontSet, 'faceFor'>): DisplayItem[] {
  const lacks = (cp: number) => !set.faceFor(cp, false) || !set.faceFor(cp, true);
  const arrow = lacks(0x2192);
  const root = lacks(0x221a);
  if (!arrow && !root) return items as DisplayItem[];
  const fix = (t: string): string => {
    let out = t;
    if (arrow && out.includes('\u2192')) out = out.replace(ARROW, '\u2013');
    if (root && out.includes('\u221a')) out = out.replace(ROOT, '$1^\u00bd');
    return out;
  };
  const walk = (list: readonly DisplayItem[]): DisplayItem[] =>
    list.map((it): DisplayItem => {
      if (it.k === 'clip') return { ...it, items: walk(it.items) };
      if (it.k === 'text') {
        const text = fix(it.text);
        return text === it.text ? it : { ...it, text };
      }
      return it;
    });
  return walk(items);
}

/** The figure as PDF bytes, `k` points per unit. */
export async function figurePdf(list: DisplayList, set: PubFontSet, title: string, k: number): Promise<Uint8Array> {
  const lib = await import('@cantoo/pdf-lib');
  const doc = await lib.PDFDocument.create();
  doc.setTitle(title.slice(0, 200));
  doc.setCreator('INL & DNL analyser, yotasage.github.io');
  doc.setProducer('pdf-lib');
  const fonts = new PdfFonts(doc, lib, set);
  writeDisplayListPdf(doc, { ...list, items: pdfGlyphs(list.items, set) }, fonts, k);
  fonts.finish();
  // Without object streams: the font and page dictionaries stay plain text (a reader or a check finds /FontFile2).
  return doc.save({ useObjectStreams: false });
}

/**
 * The figure `src` makes with the print look at `setup` (null or absent: the Default preset, today's file), as a
 * file of `format`.
 */
export async function figureBlob(src: FigureSource, format: FigureFormat, title: string, setup?: ExportSetup | null): Promise<Blob> {
  const lay = figureLayout(setup, src.size);
  const set = await pubFont(lay.font);
  const list = figureList(src, { ...LIGHT_THEME, sans: set.css, mono: set.css }, lay);
  if (format === 'svg') return new Blob([figureSvg(list, set, lay.ptPerUnit)], { type: 'image/svg+xml' });
  if (format === 'png') return figurePng(list, set, lay.pngScale);
  const bytes = await figurePdf(list, set, title, lay.ptPerUnit);
  return new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' });
}
