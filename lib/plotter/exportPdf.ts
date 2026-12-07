/**
 * The vector PDF export (E2b): the export's display list (scene/export.ts, overlay included, the same items as the
 * SVG and PNG) written by scene/pdf.ts. pdf-lib (`@cantoo/pdf-lib`) is loaded with `await import` only when a PDF is
 * made. The page is `widthPt` wide (a physical size preset's width, 792 pt by default) and as high as the figure's
 * aspect ratio says; the figure is laid out at `widthPt / 0.75` figure units (a CSS pixel is 0.75 pt), measured
 * with the standard fonts the file shows, so boxes fit their text.
 */

import { type CursorState, type FigureConfig, type ResolvedTrace, type SiteShade, resolvePlotTheme } from './types';
import { exportDisplayListSteps } from './scene/export';
import { type PdfLib, PdfFonts, writeDisplayListPdfSteps } from './scene/pdf';
import { type Steps, awaitStep, runStepsAsync } from './scene/steps';
import { countItems, itemsCounted } from './scene/stepsProgress';
import { reportProgress } from './worker/sliced';
import { loadPubFontSteps } from './fonts/load';
import type { PubFontId } from './fonts/registry';

/** Points per figure unit (a CSS pixel). */
export const PDF_PT_PER_UNIT = 0.75;

export interface PdfExportOptions {
  /** Page width in points (default 792). */
  widthPt?: number;
  isSiteDark?: SiteShade;
  /** The X unit of readouts (default the X label's `[unit]`). */
  xUnit?: string;
  /** E3a: the publication font the text is set in and embedded (fonts/registry.ts); the theme's standard font when left out. */
  pubFont?: PubFontId;
  /** E3b: points per figure unit (0.75 when left out: a CSS pixel), the page height in points (from the aspect ratio
   *  when left out), and a preset's text size and widest line width in figure units (scene/export.ts). */
  ptPerUnit?: number;
  heightPt?: number;
  textSize?: number;
  lineWidth?: number;
  /** pdf-lib itself (tests, the harness); loaded on demand when left out. */
  pdfLib?: PdfLib;
}

/** The figure as a one-page vector PDF. */
export function exportPlotPdf(traces: ResolvedTrace[], figure: FigureConfig, cursors: CursorState, opts: PdfExportOptions = {}): Promise<Uint8Array> {
  return runStepsAsync(plotPdfSteps(traces, figure, cursors, opts));
}

/** Standard fonts whose metrics pdf-lib has loaded in this thread (it keeps them for the thread's life). */
const warmed = new Set<string>();

/**
 * Loads the metrics of the fonts the figure's family needs (regular, bold, Symbol) one per step, in a scratch
 * document: the first load of a standard font decompresses its metrics (tens of ms cold), which would otherwise all
 * fall in the step that lays out the list.
 */
function* warmFonts(lib: PdfLib, family: string): Steps<void> {
  if (warmed.has(`${family}|400`) && warmed.has(`${family}|bold`) && warmed.has('Symbol')) return;
  const scratch = new PdfFonts(yield* awaitStep(lib.PDFDocument.create()), lib);
  for (const weight of ['400', 'bold']) {
    const key = `${family}|${weight}`;
    if (warmed.has(key)) continue;
    scratch.font(family, weight);
    warmed.add(key);
    yield;
  }
  if (!warmed.has('Symbol')) {
    scratch.measure('α', `10px ${family}`);
    warmed.add('Symbol');
    yield;
  }
}

/** O3b: the PDF job's share after pdf-lib and the fonts, after the figure, and after its items (the save is the rest). */
const PDF_SHARE = [0.05, 0.15, 0.85] as const;

/** `exportPlotPdf` as steps (E2d): pdf-lib and the document waited for, the list, one item per step, then `save` in
 *  ticks of 20 objects (pdf-lib's own `objectsPerTick`). */
export function* plotPdfSteps(traces: ResolvedTrace[], figure: FigureConfig, cursors: CursorState, opts: PdfExportOptions = {}): Steps<Uint8Array> {
  // O3b: the job's share by its parts (stepsProgress.ts): pdf-lib and the fonts, the figure, its items, the save.
  const lib = opts.pdfLib ?? (yield* awaitStep(import('@cantoo/pdf-lib')));
  const widthPt = opts.widthPt !== undefined && Number.isFinite(opts.widthPt) && opts.widthPt > 0 ? opts.widthPt : 792;
  const doc = yield* awaitStep(lib.PDFDocument.create());
  yield* warmFonts(lib, resolvePlotTheme(figure.theme, opts.isSiteDark ?? false).fontFamily);
  const pub = opts.pubFont ? yield* loadPubFontSteps(opts.pubFont) : undefined;
  reportProgress(PDF_SHARE[0]);
  const fonts = new PdfFonts(doc, lib, pub);
  const k = opts.ptPerUnit !== undefined && Number.isFinite(opts.ptPerUnit) && opts.ptPerUnit > 0 ? opts.ptPerUnit : PDF_PT_PER_UNIT;
  const height = opts.heightPt !== undefined && Number.isFinite(opts.heightPt) && opts.heightPt > 0 ? opts.heightPt / k : undefined;
  const { list } = yield* exportDisplayListSteps(traces, figure, cursors, widthPt / k, false, opts.isSiteDark ?? false, {
    measure: fonts.measure,
    xUnit: opts.xUnit,
    fontFamily: pub?.css,
    height,
    textSize: opts.textSize,
    lineWidth: opts.lineWidth,
  });
  reportProgress(PDF_SHARE[1]);
  yield;
  yield* itemsCounted(writeDisplayListPdfSteps(doc, list, fonts, k), countItems(list.items), PDF_SHARE[1], PDF_SHARE[2]);
  fonts.finish();
  return yield* awaitStep(doc.save({ objectsPerTick: 20 }));
}
