/**
 * Exports in the data core (P3c3b): the exporters of `lib/plotter/` run over the core's traces, so the page holds no
 * samples and, with the worker, an export never blocks the page (B-EXPORT). Since E2d each export is a sliced job
 * (`JobQueue`, as the analyses of P3b4): the figure and its display list are built in one step, then the writer
 * yields after every item, deflate and row copies yield every chunk, CSV every 2048 rows, and the waits (pdf-lib's
 * load and `save`, the canvas's PNG encoding) park the job, so frames and hover are served between the steps. O3b:
 * each reports its share and what it counted (items written, rows) for the page's wait (scene/stepsProgress.ts).
 */

import { exportCanvas, plotPngSteps } from '../exporters';
import { exportPlotTikz, generateMatplotlibCode } from '../exportCode';
import { plotPdfSteps } from '../exportPdf';
import { delimitedCutSteps, zipBundleSteps } from '../exportSteps';
import { drawDisplayListSteps } from '../scene/canvas';
import { exportDisplayListSteps, exportMeasure } from '../scene/export';
import { exportFontSteps } from '../fonts/load';
import { SvgPubFonts } from '../fonts/svg';
import { isPubFontId } from '../fonts/registry';
import type { Ctx2D } from '../render/ctx';
import type { Steps } from '../scene/steps';
import { countItems, itemsCounted } from '../scene/stepsProgress';
import { reportProgress } from './sliced';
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

/** One export as a job for `JobQueue`. */
export function* exportJob(traces: ResolvedTrace[], figure: FigureConfig, cursors: CursorState, format: ExportFormat, o: ExportOpts): Steps<ExportOut> {
  switch (format) {
    case 'png': {
      const dpi = o.dpi === 150 || o.dpi === 600 ? o.dpi : 300;
      return { blob: yield* plotPngSteps(traces, figure, cursors, dpi, o.transparentBg, { baseWidth: o.widthPx, isSiteDark: o.isSiteDark, xUnit: o.xUnit, pubFont: o.pubFont }) };
    }
    case 'svg': {
      const pub = yield* exportFontSteps(o.pubFont, exportMeasure, false);
      const { list, measure } = yield* exportDisplayListSteps(traces, figure, cursors, o.widthPx ?? 960, o.transparentBg, o.isSiteDark, { measure: pub.measure, fontFamily: pub.fontFamily });
      reportProgress(0.2);
      yield;
      const svgOpts = pub.set ? { measure, fonts: new SvgPubFonts(pub.set) } : { measure };
      return cut(yield* itemsCounted(displayListSvgSteps(list, svgOpts), countItems(list.items), 0.2, 1), o.limit);
    }
    case 'pdf':
      return { bytes: yield* plotPdfSteps(traces, figure, cursors, { widthPt: o.widthPt, isSiteDark: o.isSiteDark, xUnit: o.xUnit, pubFont: isPubFontId(o.pubFont) ? o.pubFont : undefined }) };
    case 'tikz':
      // The figure and the writer in one step: a few ms on 10M samples (series are the lane's columns, the rest capped).
      return cut(exportPlotTikz(traces, figure, cursors), o.limit);
    case 'python':
      return cut(generateMatplotlibCode(traces, figure, cursors), o.limit);
    case 'zip':
      return { bytes: yield* zipBundleSteps(traces, figure, cursors, o.name) };
    case 'csv':
      return yield* delimitedCutSteps(traces, ',', o.limit);
    case 'tsv':
      return yield* delimitedCutSteps(traces, '\t', o.limit);
    case 'preview': {
      const { w, h } = o.size ?? { w: 540, h: 300 };
      const dpr = o.dpr ?? 1;
      const canvas = exportCanvas(Math.round(w * dpr), Math.round(h * dpr));
      const ctx = canvas.getContext('2d') as Ctx2D | null;
      if (!ctx) throw new Error('Canvas 2D context unavailable for the preview.');
      const pub = yield* exportFontSteps(o.pubFont, exportMeasure, true);
      const { list } = yield* exportDisplayListSteps(traces, figure, cursors, w, o.transparentBg, o.isSiteDark ?? false, { dpr, xUnit: o.xUnit, height: h, measure: pub.measure, fontFamily: pub.fontFamily });
      reportProgress(0.3);
      yield;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      yield* itemsCounted(drawDisplayListSteps(ctx, list), countItems(list.items), 0.3, 1);
      const image = 'transferToImageBitmap' in canvas ? canvas.transferToImageBitmap() : canvas;
      return { image };
    }
  }
}
