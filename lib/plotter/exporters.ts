/**
 * Unified Plotter export coordinator:
 *   - PNG export (150/300/600 DPI + physical paper presets + transparent bg + clipboard copy)
 *   - Vector SVG (delegated to ./exportSvg)
 *   - Lazy-loaded Vector PDF (delegated to ./exportPdf)
 *   - TikZ/pgfplots & Matplotlib Python (delegated to ./exportCode)
 *   - Reproducible .zip bundle (sync for tests + async lazy-loaded fflate for UI)
 *   - Common-X aligned CSV / TSV export (linearly interpolates mismatched sample rates)
 */

import { strToU8, zipSync } from 'fflate';
import { renderPlotCanvas } from './render/full';
import { exportPlotTikz, generateMatplotlibCode } from './exportCode';
import { csvCell } from './escape';
import { exportPlotPdf } from './exportPdf';
import { exportPlotSvg } from './exportSvg';
import { alignChannelToX } from './math';
import { CursorState, FigureConfig, ResolvedTrace } from './types';

export { exportPlotPdf, exportPlotSvg, exportPlotTikz, generateMatplotlibCode };

export { PHYSICAL_SIZE_PRESETS, triggerDownload, type PhysicalSizePreset, type PhysicalSizePresetId } from './exportBasics';

/** Export high-resolution PNG Blob rendered directly through the Matplotlib Canvas engine. */
export async function exportPlotPng(
  traces: ResolvedTrace[],
  figure: FigureConfig,
  cursors: CursorState,
  dpi: 150 | 300 | 600 = 300,
  transparentBg = false,
  opts: { baseWidth?: number; isSiteDark?: boolean } = {}
): Promise<Blob> {
  const baseW = opts.baseWidth ?? 960;
  const baseH = Math.round(baseW / Math.max(0.6, figure.aspectRatio));
  const scale = dpi / 150;
  const canvas = exportCanvas(Math.round(baseW * scale), Math.round(baseH * scale));
  const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | null;
  if (!ctx) throw new Error('Canvas 2D context unavailable for PNG export.');
  ctx.scale(scale, scale);
  renderPlotCanvas(ctx, traces, figure, cursors, baseW, baseH, {
    showCursors: figure.exportShowCursors && cursors.enabled,
    transparentBg,
    isSiteDark: opts.isSiteDark,
  });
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
 * through `csvCell` (formula prefix, quoting); every other cell is a number.
 */
export function exportTracesDelimited(
  traces: ResolvedTrace[],
  delimiter: ',' | '\t' = ',',
  useScriptHeaders = false
): string {
  const visible = traces.filter((t) => t.config.visible);
  if (visible.length === 0) return '';
  const refX = visible[0].x;
  const alignedYs = visible.map((tr) => alignChannelToX(tr.x, tr.y, refX));

  const headers = [
    useScriptHeaders ? 'x' : 'X',
    ...visible.map((t, i) => (useScriptHeaders ? `y_${i + 1}` : csvCell(String(t.config.label ?? '').replace(/[\r\n]+/g, ' '), delimiter))),
  ];
  const rows: string[] = [headers.join(delimiter)];
  for (let i = 0; i < refX.length; i++) {
    const cols = [String(refX[i])];
    for (let j = 0; j < alignedYs.length; j++) {
      const yArr = alignedYs[j];
      cols.push(i < yArr.length && Number.isFinite(yArr[i]) ? String(yArr[i]) : '');
    }
    rows.push(cols.join(delimiter));
  }
  return rows.join('\n');
}

/** Synchronous ZIP bundle builder (kept for unit tests & direct callers). */
export function exportMatplotlibZipBundle(
  traces: ResolvedTrace[],
  figure: FigureConfig,
  cursors: CursorState,
  baseFilename = 'plotter'
): Uint8Array {
  const safe = baseFilename.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'plotter';
  const py = generateMatplotlibCode(traces, figure, cursors);
  const csv = exportTracesDelimited(traces, ',', true);
  const svg = exportPlotSvg(traces, figure, cursors);
  return zipSync({
    [`${safe}.py`]: strToU8(py),
    [`${safe}_data.csv`]: strToU8(csv),
    [`${safe}.svg`]: strToU8(svg),
  });
}

/** Async ZIP bundle builder using dynamic fflate import for UI download buttons. */
export async function exportMatplotlibZipBundleAsync(
  traces: ResolvedTrace[],
  figure: FigureConfig,
  cursors: CursorState,
  baseFilename = 'plotter'
): Promise<Uint8Array> {
  const { strToU8: toU8, zipSync: makeZip } = await import('fflate');
  const safe = baseFilename.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'plotter';
  const py = generateMatplotlibCode(traces, figure, cursors);
  const csv = exportTracesDelimited(traces, ',', true);
  const svg = exportPlotSvg(traces, figure, cursors);
  return makeZip({
    [`${safe}.py`]: toU8(py),
    [`${safe}_data.csv`]: toU8(csv),
    [`${safe}.svg`]: toU8(svg),
  });
}
