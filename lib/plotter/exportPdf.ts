/**
 * The vector PDF export (E2b): the export's display list (scene/export.ts, overlay included, the same items as the
 * SVG and PNG) written by scene/pdf.ts. pdf-lib (`@cantoo/pdf-lib`) is loaded with `await import` only when a PDF is
 * made. The page is `widthPt` wide (a physical size preset's width, 792 pt by default) and as high as the figure's
 * aspect ratio says; the figure is laid out at `widthPt / 0.75` figure units (a CSS pixel is 0.75 pt), measured
 * with the standard fonts the file shows, so boxes fit their text.
 */

import type { CursorState, FigureConfig, ResolvedTrace, SiteShade } from './types';
import { exportDisplayList } from './scene/export';
import { type PdfLib, PdfFonts, writeDisplayListPdf } from './scene/pdf';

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
export async function exportPlotPdf(traces: ResolvedTrace[], figure: FigureConfig, cursors: CursorState, opts: PdfExportOptions = {}): Promise<Uint8Array> {
  const lib = opts.pdfLib ?? (await import('@cantoo/pdf-lib'));
  const widthPt = opts.widthPt !== undefined && Number.isFinite(opts.widthPt) && opts.widthPt > 0 ? opts.widthPt : 792;
  const doc = await lib.PDFDocument.create();
  const fonts = new PdfFonts(doc, lib);
  const { list } = exportDisplayList(traces, figure, cursors, widthPt / PDF_PT_PER_UNIT, false, opts.isSiteDark ?? false, { measure: fonts.measure, xUnit: opts.xUnit });
  writeDisplayListPdf(doc, list, fonts, PDF_PT_PER_UNIT);
  return doc.save();
}
