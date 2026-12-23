/**
 * Exports in the data core (P3c3b): the exporters of `lib/plotter/` run over the core's traces, so the page holds no
 * samples and, with the worker, an export never blocks the page (B-EXPORT). Since E2d each export is a sliced job
 * (`JobQueue`, as the analyses of P3b4): the figure and its display list are built in one step, then the writer
 * yields after every item, deflate and row copies yield every chunk, CSV every 2048 rows, and the waits (pdf-lib's
 * load and `save`, the canvas's PNG encoding) park the job, so frames and hover are served between the steps. O3b:
 * each reports its share and what it counted (items written, rows) for the page's wait (scene/stepsProgress.ts).
 */

import { strToU8 } from 'fflate';
import { type RasterOptions, plotCanvasSteps, plotPngSteps } from '../exporters';
import { exportPlotTikz, generateMatplotlibCode } from '../exportCode';
import { type PdfExportOptions, plotPdfSteps } from '../exportPdf';
import { type BundleFile, bundleName, delimitedCutSteps, zipBundleSteps } from '../exportSteps';
import { exportDisplayListSteps, exportMeasure } from '../scene/export';
import { exportFontSteps } from '../fonts/load';
import { SvgPubFonts } from '../fonts/svg';
import { isPubFontId } from '../fonts/registry';
import { type Steps, awaitStep } from '../scene/steps';
import { countItems, itemsCounted } from '../scene/stepsProgress';
import { reportProgress, scaledProgress } from './sliced';
import { displayListSvgSteps } from '../scene/svg';
import type { CursorState, FigureConfig, ResolvedTrace } from '../types';
import type { ExportFormat, ExportOpts } from './protocol';

export interface ExportOut {
  text?: string;
  length?: number;
  bytes?: Uint8Array;
  blob?: Blob;
  image?: ImageBitmap | OffscreenCanvas | HTMLCanvasElement;
}

const cut = (text: string, limit: number | undefined): ExportOut =>
  limit !== undefined && text.length > limit ? { text: text.slice(0, limit), length: text.length } : { text, length: text.length };

/** E3b: the drawing options of PNG and the preview from the request (a publication preset's layout). */
const rasterOf = (o: ExportOpts): RasterOptions => ({
  baseWidth: o.widthPx,
  height: o.heightPx,
  isSiteDark: o.isSiteDark,
  xUnit: o.xUnit,
  pubFont: o.pubFont,
  ptPerUnit: o.ptPerUnit,
  textSize: o.textSize,
  lineWidth: o.lineWidth,
});

/** The PDF's options: the page `widthPx` × `heightPx` figure units at `ptPerUnit` (or `widthPt` as before E3b). */
function pdfOf(o: ExportOpts): PdfExportOptions {
  const k = o.ptPerUnit ?? 0.75;
  return {
    widthPt: o.widthPt ?? (o.widthPx !== undefined ? o.widthPx * k : undefined),
    heightPt: o.heightPx !== undefined ? o.heightPx * k : undefined,
    ptPerUnit: o.ptPerUnit,
    textSize: o.textSize,
    lineWidth: o.lineWidth,
    isSiteDark: o.isSiteDark,
    xUnit: o.xUnit,
    pubFont: isPubFontId(o.pubFont) ? o.pubFont : undefined,
  };
}

/** The SVG text: the list at `widthPx` units (printed at `ptPerUnit` points per unit when given). */
function* svgSteps(traces: ResolvedTrace[], figure: FigureConfig, cursors: CursorState, o: ExportOpts): Steps<string> {
  const pub = yield* exportFontSteps(o.pubFont, exportMeasure, false);
  const { list, measure } = yield* exportDisplayListSteps(traces, figure, cursors, o.widthPx ?? 960, o.transparentBg, o.isSiteDark, {
    measure: pub.measure,
    fontFamily: pub.fontFamily,
    height: o.heightPx,
    textSize: o.textSize,
    lineWidth: o.lineWidth,
    xUnit: o.xUnit,
  });
  reportProgress(0.2);
  yield;
  const k = o.ptPerUnit;
  const svgOpts = {
    measure,
    ...(pub.set ? { fonts: new SvgPubFonts(pub.set) } : {}),
    // At 0.75 pt per unit (the Default) the size stays in CSS pixels as before: the same printed size.
    ...(k !== undefined && k !== 0.75 ? { sizePt: { w: list.width * k, h: list.height * k } } : {}),
  };
  return yield* itemsCounted(displayListSvgSteps(list, svgOpts), countItems(list.items), 0.2, 1);
}

/**
 * BL713: the figure the TikZ document is written from when it is not the drawn one: a tool that places its callouts
 * itself places them for the size each file is drawn at (the FFT's figureExport.ts; the TikZ is `TIKZ_UNITS` wide).
 */
export interface TikzSource {
  traces: ResolvedTrace[];
  figure: FigureConfig;
  cursors: CursorState;
}

/** One export as a job for `JobQueue`; `tikz` (called when a TikZ document is written) gives its own figure. */
export function* exportJob(traces: ResolvedTrace[], figure: FigureConfig, cursors: CursorState, format: ExportFormat, o: ExportOpts, tikz?: () => TikzSource): Steps<ExportOut> {
  const texOf = (): string => {
    const t = tikz?.() ?? { traces, figure, cursors };
    return exportPlotTikz(t.traces, t.figure, t.cursors);
  };
  switch (format) {
    case 'png':
      return { blob: yield* plotPngSteps(traces, figure, cursors, o.dpi ?? 300, o.transparentBg, rasterOf(o)) };
    case 'svg':
      return cut(yield* svgSteps(traces, figure, cursors, o), o.limit);
    case 'pdf':
      return { bytes: yield* plotPdfSteps(traces, figure, cursors, pdfOf(o)) };
    case 'tikz':
      // The figure and the writer in one step: a few ms on 10M samples (series are the lane's columns, the rest capped).
      return cut(texOf(), o.limit);
    case 'python':
      return cut(generateMatplotlibCode(traces, figure, cursors), o.limit);
    case 'zip':
      return { bytes: yield* zipBundleSteps(traces, figure, cursors, o.name) };
    case 'bundle': {
      // E3b: the preset's PDF, SVG and PNG with the TikZ and the matplotlib script and its data, in one ZIP.
      const name = bundleName(o.name ?? 'plotter');
      const dpi = o.dpi ?? 300;
      const svg = yield* scaledProgress(svgSteps(traces, figure, cursors, o), 0, 0.15);
      const pdf = yield* scaledProgress(plotPdfSteps(traces, figure, cursors, pdfOf(o)), 0.15, 0.35);
      const png = yield* scaledProgress(plotPngSteps(traces, figure, cursors, dpi, o.transparentBg, rasterOf(o)), 0.35, 0.55);
      const pngBytes = new Uint8Array(yield* awaitStep(png.arrayBuffer()));
      const tex = texOf();
      yield;
      const files: BundleFile[] = [
        { name: `${name}.pdf`, bytes: pdf, stored: true },
        { name: `${name}.svg`, bytes: strToU8(svg) },
        { name: `${name}_${Math.round(dpi)}dpi.png`, bytes: pngBytes, stored: true },
        { name: `${name}.tex`, bytes: strToU8(tex) },
      ];
      return { bytes: yield* scaledProgress(zipBundleSteps(traces, figure, cursors, name, files), 0.55, 1) };
    }
    case 'csv':
      return yield* delimitedCutSteps(traces, ',', o.limit);
    case 'tsv':
      return yield* delimitedCutSteps(traces, '	', o.limit);
    case 'preview': {
      // E3b: the PNG's own drawing (plotCanvasSteps) at `dpr` device pixels per figure unit; at the PNG's scale the
      // pixels are the PNG's.
      const canvas = yield* plotCanvasSteps(traces, figure, cursors, o.dpr ?? 1, o.transparentBg, rasterOf(o), [0.3, 1]);
      const image = 'transferToImageBitmap' in canvas ? canvas.transferToImageBitmap() : canvas;
      return { image };
    }
  }
}
