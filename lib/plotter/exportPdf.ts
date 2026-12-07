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

/** Points per figure unit (a CSS pixel). */
export const PDF_PT_PER_UNIT = 0.75;

export interface PdfExportOptions {
  /** Page width in points (default 792). */
  widthPt?: number;
  isSiteDark?: SiteShade;
  /** The X unit of readouts (default the X label's `[unit]`). */
  xUnit?: string;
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

/** `exportPlotPdf` as steps (E2d): pdf-lib and the document waited for, the list, one item per step, then `save` in
 *  ticks of 20 objects (pdf-lib's own `objectsPerTick`). */
export function* plotPdfSteps(traces: ResolvedTrace[], figure: FigureConfig, cursors: CursorState, opts: PdfExportOptions = {}): Steps<Uint8Array> {
  const lib = opts.pdfLib ?? (yield* awaitStep(import('@cantoo/pdf-lib')));
  const widthPt = opts.widthPt !== undefined && Number.isFinite(opts.widthPt) && opts.widthPt > 0 ? opts.widthPt : 792;
  const doc = yield* awaitStep(lib.PDFDocument.create());
  yield* warmFonts(lib, resolvePlotTheme(figure.theme, opts.isSiteDark ?? false).fontFamily);
  const fonts = new PdfFonts(doc, lib);
  const { list } = yield* exportDisplayListSteps(traces, figure, cursors, widthPt / PDF_PT_PER_UNIT, false, opts.isSiteDark ?? false, { measure: fonts.measure, xUnit: opts.xUnit });
  yield;
  yield* writeDisplayListPdfSteps(doc, list, fonts, PDF_PT_PER_UNIT);
  return yield* awaitStep(doc.save({ objectsPerTick: 20 }));
}
