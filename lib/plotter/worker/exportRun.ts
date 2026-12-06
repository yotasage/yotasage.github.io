/**
 * Exports in the data core (P3c3b): the exporters of `lib/plotter/` run unchanged over the core's traces, so the
 * page holds no samples and, with the worker, an export no longer blocks the page (B-EXPORT). One step each: an
 * export of a 10M-sample file keeps the worker busy for its length (hover and frames wait; notes-P3c.md P3c3b).
 */

import { renderPlotCanvas } from '../render/full';
import { exportCanvas, exportMatplotlibZipBundleAsync, exportPlotPdf, exportPlotPng, exportPlotSvg, exportPlotTikz, exportTracesDelimited, generateMatplotlibCode } from '../exporters';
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

export async function runExport(traces: ResolvedTrace[], figure: FigureConfig, cursors: CursorState, format: ExportFormat, o: ExportOpts): Promise<ExportOut> {
  switch (format) {
    case 'png': {
      const dpi = o.dpi === 150 || o.dpi === 600 ? o.dpi : 300;
      return { blob: await exportPlotPng(traces, figure, cursors, dpi, o.transparentBg, { baseWidth: o.widthPx, isSiteDark: o.isSiteDark }) };
    }
    case 'svg':
      return cut(exportPlotSvg(traces, figure, cursors, o.widthPx, o.transparentBg, o.isSiteDark), o.limit);
    case 'pdf':
      return { bytes: await exportPlotPdf(traces, figure, cursors, { widthPt: o.widthPt, isSiteDark: o.isSiteDark }) };
    case 'tikz':
      return cut(exportPlotTikz(traces, figure, cursors), o.limit);
    case 'python':
      return cut(generateMatplotlibCode(traces, figure, cursors), o.limit);
    case 'zip':
      return { bytes: await exportMatplotlibZipBundleAsync(traces, figure, cursors, o.name) };
    case 'csv':
      return cut(exportTracesDelimited(traces, ',', false), o.limit);
    case 'tsv':
      return cut(exportTracesDelimited(traces, '\t', false), o.limit);
    case 'preview': {
      const { w, h } = o.size ?? { w: 540, h: 300 };
      const dpr = o.dpr ?? 1;
      const canvas = exportCanvas(Math.round(w * dpr), Math.round(h * dpr));
      const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | null;
      if (!ctx) throw new Error('Canvas 2D context unavailable for the preview.');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderPlotCanvas(ctx, traces, figure, cursors, w, h, {
        showCursors: figure.exportShowCursors && cursors.enabled,
        transparentBg: o.transparentBg,
        isSiteDark: o.isSiteDark,
        xUnit: o.xUnit ?? '',
      });
      const image = 'transferToImageBitmap' in canvas ? canvas.transferToImageBitmap() : canvas;
      return { image };
    }
  }
}
