// U2a-3b: the FFT tool's figure exports through the plotter's exporters. The figure is buildFftFigure's (through
// sceneFigure, with the marker labels placed in the export's plot area) at 960 × 720 figure units, the old exports'
// 4:3, in the chosen look ('auto', the site's theme on the page, exports as MPL Grid, as the old default did);
// the files are the plotter's `exportJob` (worker/exportRun.ts: PNG at 300 dpi, SVG, PDF, TikZ, and the matplotlib
// ZIP of script, data and SVG), run on the page in slices of about 8 ms so no task is long. Loaded with `await import`
// at the first save (P2). U3c: with the visitor's pinned markers and cursors A and B (the band shaded). E1 replaces the menu with the Export dialog (presets, preview, caption).

import type { AnalysisResult, PlotThemeId } from '../types';
import { resolvePlotTheme, type CursorState, type FigureConfig, type PlotThemeChoice, type ResolvedTrace } from '../../plotter/types';
import type { Steps } from '../../plotter/scene/steps';
import { exportJob } from '../../plotter/worker/exportRun';
import { computeLegendBox } from '../../plotter/interaction';
import type { ExportFormat } from '../../plotter/worker/protocol';
import { plotStyle, type FftView, type FigureWords } from './figureParts';
import { sceneFigure, type FftScene } from './scene';
import { sceneLegend } from './legend';

export type FigureFormat = 'png' | 'svg' | 'pdf' | 'tikz' | 'mpl';

/** The export's size in figure units (the plotter's 960 wide; the old exports' 4:3). */
export const EXPORT_W = 960;
export const EXPORT_H = 720;

/** The look an export is drawn in: the chosen one, 'auto' as MPL Grid. */
export const exportLook = (theme: PlotThemeId): PlotThemeChoice => plotStyle(theme === 'auto' ? 'mpl-grid' : theme);

export interface ExportFigure {
  traces: ResolvedTrace[];
  figure: FigureConfig;
  cursors: CursorState;
}

/** The figure of `result` as `view` shows it, at the export's size and in `theme`'s export look. */
export function exportFigureOf(result: AnalysisResult, view: FftView, words: FigureWords, theme: PlotThemeId): ExportFigure {
  const look = exportLook(theme);
  // U3c: the pinned markers come with the view; cursors A and B too, in the look's cursor colours.
  if (view.cursors) {
    const th = resolvePlotTheme(look, false);
    view = { ...view, cursors: { ...view.cursors, colours: { a: th.cursorA, b: th.cursorB } } };
  }
  const s = sceneFigure(result, view, words, EXPORT_W, EXPORT_H, look, null);
  const legendOffset = legendClearOfNotes(s);
  return { traces: s.traces, figure: { ...s.figure, aspectRatio: EXPORT_W / EXPORT_H, ...(legendOffset ? { legendOffset } : {}) }, cursors: s.cursors };
}

/**
 * U7g (BL327): the exported legend's place by the page's rule (U7b, BL313; components/Fft/PlotLegend.tsx `home`): in
 * its corner when it ends 4 px above the reference lines' labels or misses them, else 4 px under them when it fits
 * above the plot's bottom margin, else the corner. Both are in the export's figure units at its size (the scene the
 * exporters draw is built at the same size, so the labels' band, sceneLegend's `notes`, is where they are drawn); the
 * box's height needs no text measure. Undefined when the legend stays where it is (every figure without such labels).
 */
export function legendClearOfNotes(s: FftScene): { x: number; y: number } | undefined {
  const box = computeLegendBox(s.layout, s.figure);
  const notes = sceneLegend(s, false).notes;
  if (!box || box.outsideTop || !notes) return undefined;
  if (box.y + box.height + 4 <= notes.top || box.y >= notes.bottom + 4) return undefined;
  const y = notes.bottom + 4;
  if (y + box.height + 10 > s.sub.y + s.sub.height) return undefined;
  const o = s.figure.legendOffset;
  return { x: o?.x ?? 0, y: (o?.y ?? 0) + y - box.y };
}

export interface FigureFile {
  blob: Blob;
  filename: string;
}

const JOB: Record<FigureFormat, ExportFormat> = { png: 'png', svg: 'svg', pdf: 'pdf', tikz: 'tikz', mpl: 'zip' };

/** The file of one format as steps (the plotter's export job; `base` names the file and the ZIP's members). */
export function* figureFileSteps(fig: ExportFigure, fmt: FigureFormat, base: string): Steps<FigureFile> {
  const out = yield* exportJob(fig.traces, fig.figure, fig.cursors, JOB[fmt], {
    isSiteDark: false,
    transparentBg: false,
    dpi: 300,
    widthPx: EXPORT_W,
    heightPx: EXPORT_H,
    name: base,
  });
  const bytes = (b: Uint8Array | undefined) => (b ? (b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer) : new ArrayBuffer(0));
  switch (fmt) {
    case 'png':
      return { blob: out.blob ?? new Blob([], { type: 'image/png' }), filename: `${base}.png` };
    case 'svg':
      return { blob: new Blob([out.text ?? ''], { type: 'image/svg+xml;charset=utf-8' }), filename: `${base}.svg` };
    case 'pdf':
      return { blob: new Blob([bytes(out.bytes)], { type: 'application/pdf' }), filename: `${base}.pdf` };
    case 'tikz':
      return { blob: new Blob([out.text ?? ''], { type: 'text/x-tex;charset=utf-8' }), filename: `${base}.tex` };
    case 'mpl':
      return { blob: new Blob([bytes(out.bytes)], { type: 'application/zip' }), filename: `${base}_matplotlib.zip` };
  }
}

/** A turn of the event loop (a message, not a 4 ms clamped timer). */
function turn(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof MessageChannel === 'undefined') {
      setTimeout(resolve, 0);
      return;
    }
    const ch = new MessageChannel();
    ch.port1.onmessage = () => {
      ch.port1.close();
      resolve();
    };
    ch.port2.postMessage(0);
  });
}

/** Runs `g` on the page, giving the page a turn whenever a slice has run `sliceMs`; parked steps wait for their promise. */
export async function runSliced<T>(g: Steps<T>, sliceMs = 8): Promise<T> {
  let t0 = performance.now();
  for (;;) {
    const s = g.next();
    if (s.done) return s.value;
    if (s.value) {
      await s.value;
      t0 = performance.now();
    } else if (performance.now() - t0 >= sliceMs) {
      await turn();
      t0 = performance.now();
    }
  }
}

/** The figure file of `fmt`: built and written in slices on the page. */
export async function exportFigureFile(result: AnalysisResult, view: FftView, words: FigureWords, theme: PlotThemeId, fmt: FigureFormat, base: string): Promise<FigureFile> {
  const fig = exportFigureOf(result, view, words, theme);
  await turn();
  return runSliced(figureFileSteps(fig, fmt, base));
}
