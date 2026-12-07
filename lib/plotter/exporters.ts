/**
 * Unified Plotter export coordinator:
 *   - PNG export (150/300/600 DPI + physical paper presets + transparent bg + clipboard copy), drawn from the same
 *     display list as the SVG and PDF (scene/export.ts, E2b)
 *   - Vector SVG (delegated to ./exportSvg)
 *   - Vector PDF (delegated to ./exportPdf; pdf-lib loaded on use)
 *   - TikZ/pgfplots & Matplotlib Python (delegated to ./exportCode)
 *   - Reproducible .zip bundle and common-X aligned CSV / TSV (linearly interpolates mismatched sample rates), both
 *     as steps in exportSteps.ts (E2d)
 * Every export is also a generator of steps (`plotPngSteps` here, `plotPdfSteps`, `displayListSvgSteps`,
 * exportSteps.ts) that the data worker runs as a sliced job (worker/exportRun.ts).
 */

import type { Ctx2D } from './render/ctx';
import { drawDisplayList, drawDisplayListSteps } from './scene/canvas';
import { exportDisplayListSteps } from './scene/export';
import type { DisplayList } from './scene/list';
import { type Steps, awaitStep, runSteps, runStepsAsync } from './scene/steps';
import { countItems, itemsCounted } from './scene/stepsProgress';
import { reportProgress } from './worker/sliced';
import { exportFontSteps } from './fonts/load';
import { exportMeasure } from './scene/export';
import { exportPlotTikz, generateMatplotlibCode } from './exportCode';
import { exportPlotPdf } from './exportPdf';
import { delimitedTextSteps, zipBundle } from './exportSteps';
import { exportPlotSvg } from './exportSvg';
import { CursorState, FigureConfig, ResolvedTrace } from './types';

export { exportPlotPdf, exportPlotSvg, exportPlotTikz, generateMatplotlibCode };

export { PHYSICAL_SIZE_PRESETS, triggerDownload, type PhysicalSizePreset, type PhysicalSizePresetId } from './exportBasics';

/** The PNG export's drawing: the export display list (overlay included, as the SVG and PDF have it) on `ctx` at
 *  `scale` device pixels per figure unit, grid lines snapped to those pixels. */
export function drawExportList(ctx: Ctx2D, list: DisplayList, scale: number): void {
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  drawDisplayList(ctx, list);
}

/** The figure as a PNG Blob: `baseWidth` figure units (960) at `dpi / 150` device pixels per unit. */
export function exportPlotPng(
  traces: ResolvedTrace[],
  figure: FigureConfig,
  cursors: CursorState,
  dpi: 150 | 300 | 600 = 300,
  transparentBg = false,
  opts: { baseWidth?: number; isSiteDark?: boolean; xUnit?: string } = {}
): Promise<Blob> {
  return runStepsAsync(plotPngSteps(traces, figure, cursors, dpi, transparentBg, opts));
}

/** `exportPlotPng` as steps (E2d): the list, then one item drawn per step, then the browser's PNG encoding (waited for). */
export function* plotPngSteps(
  traces: ResolvedTrace[],
  figure: FigureConfig,
  cursors: CursorState,
  dpi: 150 | 300 | 600 = 300,
  transparentBg = false,
  opts: { baseWidth?: number; isSiteDark?: boolean; xUnit?: string; pubFont?: string } = {}
): Steps<Blob> {
  const scale = dpi / 150;
  // E3a: a publication font is loaded into this thread's canvas fonts and lays the figure out by its own widths.
  const pub = yield* exportFontSteps(opts.pubFont, exportMeasure, true);
  const { list } = yield* exportDisplayListSteps(traces, figure, cursors, opts.baseWidth ?? 960, transparentBg, opts.isSiteDark ?? false, { dpr: scale, xUnit: opts.xUnit, measure: pub.measure, fontFamily: pub.fontFamily });
  // O3b: the figure, its items drawn, then the browser's encoding (the rest of the share).
  reportProgress(0.15);
  yield;
  const canvas = exportCanvas(Math.round(list.width * scale), Math.round(list.height * scale));
  const ctx = canvas.getContext('2d') as Ctx2D | null;
  if (!ctx) throw new Error('Canvas 2D context unavailable for PNG export.');
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  yield* itemsCounted(drawDisplayListSteps(ctx, list), countItems(list.items), 0.15, 0.7);
  return yield* awaitStep(canvasPng(canvas));
}

/** A canvas's pixels as a PNG Blob (encoded by the browser, off this thread where it can). */
function canvasPng(canvas: OffscreenCanvas | HTMLCanvasElement): Promise<Blob> {
  if (!('toBlob' in canvas)) return canvas.convertToBlob({ type: 'image/png' });
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to encode PNG image.'));
    }, 'image/png');
  });
}

/** A new canvas for an export: an `OffscreenCanvas` where there is one (the data worker), else a document canvas. */
export function exportCanvas(width: number, height: number): OffscreenCanvas | HTMLCanvasElement {
  if (typeof OffscreenCanvas === 'function') return new OffscreenCanvas(width, height);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/** Copy a rendered high-DPI PNG directly to the system clipboard (when supported by the browser). */
export async function copyPlotPngToClipboard(
  traces: ResolvedTrace[],
  figure: FigureConfig,
  cursors: CursorState,
  dpi: 150 | 300 | 600 = 300,
  transparentBg = false,
  isSiteDark = false
): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.clipboard || typeof ClipboardItem === 'undefined') {
    return false;
  }
  const blob = await exportPlotPng(traces, figure, cursors, dpi, transparentBg, { isSiteDark });
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
  return true;
}

/**
 * Export visible traces as CSV or TSV, automatically aligning & linearly interpolating
 * traces onto the primary trace's X grid when traces come from datasets with different X axes. Header cells go
 * through `csvCell` (formula prefix, quoting); every other cell is a number. Steps: `delimitedTextSteps`.
 */
export function exportTracesDelimited(
  traces: ResolvedTrace[],
  delimiter: ',' | '\t' = ',',
  useScriptHeaders = false
): string {
  return runSteps(delimitedTextSteps(traces, delimiter, useScriptHeaders));
}

/** The matplotlib ZIP bundle (`<name>.py`, `<name>_data.csv`, `<name>.svg`); steps: `zipBundleSteps`. */
export function exportMatplotlibZipBundle(
  traces: ResolvedTrace[],
  figure: FigureConfig,
  cursors: CursorState,
  baseFilename = 'plotter'
): Uint8Array {
  return zipBundle(traces, figure, cursors, baseFilename);
}
