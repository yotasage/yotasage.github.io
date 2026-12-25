// U2a-3b: the FFT tool's figure exports through the plotter's exporters. The figure is buildFftFigure's (through
// sceneFigure, with the marker labels placed in the export's plot area) at 960 × 720 figure units, the old exports'
// 4:3, in the chosen look ('auto', the site's theme on the page, exports as MPL Grid, as the old default did);
// the files are the plotter's `exportJob` (worker/exportRun.ts: PNG at 300 dpi, SVG, PDF, TikZ, and the matplotlib
// ZIP of script, data and SVG), run on the page in slices of about 8 ms so no task is long. Loaded with `await import`
// at the first save (P2). U3c: with the visitor's pinned markers and cursors A and B (the band shaded). E1 replaces the menu with the Export dialog (presets, preview, caption).
// E1a: at a publication preset (the plotter's lib/plotter/exportPresets.ts, shared with the plotter and the INL & DNL
// analyser): the scene is built at the setup's layout (`widthU` × `heightU` figure units; with a text size the
// figure's `fontSize` is `textSize + 0.5`, as the plotter's exporter sets it, so the plot area the callouts are
// placed in is the one drawn) and the callouts and reference-line labels are measured at the text floor (CP3: the
// exporter raises every smaller text to it), and the files get the layout's points per unit, text size, line width,
// publication font and DPI. The Default setup (960 × 720 units at 0.75 pt per unit) gives the menu's files: SVG, PDF,
// TikZ and matplotlib byte for byte; its PNG is 300 dpi at 10 in as the plotter's (3000 × 2250 px), while a call
// without a setup (today's menu) keeps the old PNG scale (dpi / 150 pixels per unit, 1920 × 1440).

import type { AnalysisResult, PlotThemeId } from '../types';
import { resolvePlotTheme, type CursorState, type FigureConfig, type PlotThemeChoice, type ResolvedTrace } from '../../plotter/types';
import type { Steps } from '../../plotter/scene/steps';
import { MPL_UNITS } from '../../plotter/scene/matplotlib';
import { TIKZ_UNITS } from '../../plotter/scene/tikz';
import { exportJob, type CodeSource, type CodeSources } from '../../plotter/worker/exportRun';
import { defaultSetup, setupLayout, type ExportSetup, type SetupLayout } from '../../plotter/exportPresets';
import { computeLegendBox } from '../../plotter/interaction';
import type { ExportFormat, ExportOpts } from '../../plotter/worker/protocol';
import { plotStyle, type FftView, type FigureWords } from './figureParts';
import { sceneFigure, type FftScene } from './scene';
import { sceneLegend } from './legend';
import { captionLayout } from '../../plotter/scene/caption';
import { captionText } from '../export/caption';
import type { Words } from '../resultsWords';
// F4: how the figure's marker labels fit (short, left out), for the Export dialog's note.
export { labelRoom } from './figureLabels';

export type FigureFormat = 'png' | 'svg' | 'pdf' | 'tikz' | 'mpl' | 'bundle';

/** The export's size in figure units (the plotter's 960 wide; the old exports' 4:3). */
export const EXPORT_W = 960;
export const EXPORT_H = 720;
/** The figure's width over height when the setup leaves the height to it (the Default: 4:3). */
export const EXPORT_ASPECT = EXPORT_W / EXPORT_H;

/** E1a: the layout of `setup` for the FFT figure (the plotter's `setupLayout` at the figure's 4:3). */
export const exportLayout = (setup: ExportSetup): SetupLayout => setupLayout(setup, EXPORT_ASPECT);

/** The look an export is drawn in: the chosen one, 'auto' as MPL Grid. */
export const exportLook = (theme: PlotThemeId): PlotThemeChoice => plotStyle(theme === 'auto' ? 'mpl-grid' : theme);

export interface ExportFigure {
  traces: ResolvedTrace[];
  figure: FigureConfig;
  cursors: CursorState;
  /** E1a: the layout the figure was built at (its size in units, text size, points per unit). */
  layout: SetupLayout;
  /**
   * BL713, BL742: the same figure laid out for the TikZ document and for the matplotlib script (with the SVG in its
   * ZIP), which the plotter's writers draw `TIKZ_UNITS` and `MPL_UNITS` wide at the figure's own text sizes, whatever
   * the setup: the callouts, short names and legend are placed in that plot area (each built at its first call, then
   * kept). Without it the files are written from `figure`.
   */
  code?: CodeSources;
}

/** E1b: what the figure carries besides the view. */
export interface FigureExtras {
  /**
   * The conditions caption under the figure (lib/fft/export/caption.ts `captionText` in these words, which must hold
   * the `fft.cond.*` and `fft.cap.*` words); no caption when absent. The Export dialog's switch (E1d-2) sets it.
   */
  caption?: Words;
}

/**
 * The figure of `result` as `view` shows it, at `layout`'s size (E1a; the Default setup's 960 × 720 units when not
 * given) and in `theme`'s export look; E1b: with the conditions caption when `extras.caption` gives its words.
 */
export function exportFigureOf(result: AnalysisResult, view: FftView, words: FigureWords, theme: PlotThemeId, layout: SetupLayout = exportLayout(defaultSetup()), extras: FigureExtras = {}): ExportFigure {
  const fig = figureAt(result, view, words, theme, layout, extras);
  const at = (units: number) => {
    let made: CodeSource | undefined;
    return (): CodeSource => {
      if (made) return made;
      // The writer's size: `units` wide, the height from the figure's aspect ratio, no text floor.
      const heightU = Math.round((units * layout.heightU) / layout.widthU);
      const same = layout.widthU === units && layout.heightU === heightU && layout.textSize === undefined;
      const { traces, figure, cursors } = same ? fig : figureAt(result, view, words, theme, { ...layout, widthU: units, heightU, textSize: undefined }, extras);
      return (made = { traces, figure, cursors });
    };
  };
  fig.code = { tikz: at(TIKZ_UNITS), python: at(MPL_UNITS) };
  return fig;
}

function figureAt(result: AnalysisResult, view: FftView, words: FigureWords, theme: PlotThemeId, layout: SetupLayout, extras: FigureExtras): ExportFigure {
  const look = exportLook(theme);
  // U3c: the pinned markers come with the view; cursors A and B too, in the look's cursor colours.
  if (view.cursors) {
    const th = resolvePlotTheme(look, false);
    view = { ...view, cursors: { ...view.cursors, colours: { a: th.cursorA, b: th.cursorB } } };
  }
  const { widthU, heightU, textSize } = layout;
  // E1b: the plotter's layout puts the caption under the X label and takes its room from the plot (scene/caption.ts),
  // so the scene, which places the callouts and the legend in the plot, is laid out that much lower: without a
  // caption and `room` units less high its plot area is the one drawn with the caption at the full height.
  const caption = extras.caption ? captionText(result, view, extras.caption) : undefined;
  const room = captionLayout(caption, textSize !== undefined ? textSize + 0.5 : undefined, widthU, heightU)?.room ?? 0;
  // E1c-2 (E50): with the caption the spectrum's Y label leaves out its parenthetical (the calibration and window, or
  // the ENBW), which the caption says; without it the label stays whole and the plotter fits it on two lines.
  const s = sceneFigure(result, view, caption ? captionedWords(words) : words, widthU, heightU - room, look, null, textSize !== undefined ? { textSize } : undefined);
  const legendOffset = legendClearOfNotes(s);
  return { traces: s.traces, figure: { ...s.figure, aspectRatio: widthU / heightU, ...(legendOffset ? { legendOffset } : {}), ...(caption ? { caption } : {}) }, cursors: s.cursors, layout };
}

/** E1c-2: the spectrum's Y label words without their parenthetical, for a figure drawn with the caption. */
const CAPTIONED: Partial<Record<Parameters<FigureWords>[0], Parameters<FigureWords>[0]>> = {
  'fft.plot.yTone': 'fft.plot.yToneShort',
  'fft.plot.yBin': 'fft.plot.yBinShort',
  'fft.plot.yDensity': 'fft.plot.yDensityShort',
};

/** `words` with the spectrum's Y labels short (E1c-2, E50: the caption carries what they leave out). */
export const captionedWords = (words: FigureWords): FigureWords => (key, params) => words(CAPTIONED[key] ?? key, params);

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

const JOB: Record<FigureFormat, ExportFormat> = { png: 'png', svg: 'svg', pdf: 'pdf', tikz: 'tikz', mpl: 'zip', bundle: 'bundle' };

/**
 * E1a: the export job's options for `fig` (built at `fig.layout`) with `setup`'s publication font: the layout's size
 * in units, points per unit, text size, line width and DPI, the X unit of the figure's label (as the plotter's scene
 * reads it without one, so the readouts do not change). Without `setup`, today's menu's options (the PNG at dpi / 150
 * pixels per unit), until the Export dialog (E1d-1) replaces it.
 */
export function figureExportOpts(fig: ExportFigure, setup?: ExportSetup): ExportOpts {
  const L = fig.layout;
  const xUnit = /\[([^\]]+)\]/.exec(fig.figure.xLabel)?.[1] ?? '';
  const base: ExportOpts = { isSiteDark: false, transparentBg: false, dpi: L.dpi, widthPx: L.widthU, heightPx: L.heightU, xUnit };
  if (!setup) return base;
  return {
    ...base,
    ptPerUnit: L.ptPerUnit,
    ...(L.textSize !== undefined ? { textSize: L.textSize } : {}),
    ...(L.lineWidth !== undefined ? { lineWidth: L.lineWidth } : {}),
    ...(setup.pubFont ? { pubFont: setup.pubFont } : {}),
  };
}

/**
 * The file of one format as steps (the plotter's export job; `base` names the file and the ZIP's members). E1a: at
 * `setup` (its layout must be `fig.layout`: build `fig` with `exportLayout(setup)`); the publication bundle (the
 * setup's PDF, SVG, PNG, TikZ and the matplotlib script with its data in one ZIP).
 */
export function* figureFileSteps(fig: ExportFigure, fmt: FigureFormat, base: string, setup?: ExportSetup): Steps<FigureFile> {
  const out = yield* exportJob(fig.traces, fig.figure, fig.cursors, JOB[fmt], { ...figureExportOpts(fig, setup), name: base }, fig.code);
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
    case 'bundle':
      return { blob: new Blob([bytes(out.bytes)], { type: 'application/zip' }), filename: `${base}_bundle.zip` };
  }
}

/**
 * E1a: the preview as steps: the PNG's own drawing at `scale` device pixels per figure unit (the plotter's dialog
 * shows it at 96 DPI times the device pixel ratio: `96 * dpr * layout.ptPerUnit / 72`), so the preview is the file.
 */
export function* figurePreviewSteps(fig: ExportFigure, setup: ExportSetup, scale: number): Steps<ImageBitmap | OffscreenCanvas | HTMLCanvasElement | null> {
  const out = yield* exportJob(fig.traces, fig.figure, fig.cursors, 'preview', { ...figureExportOpts(fig, setup), dpr: scale });
  return out.image ?? null;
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

/** The figure file of `fmt`: built and written in slices on the page (E1a: at `setup` when given). */
export async function exportFigureFile(result: AnalysisResult, view: FftView, words: FigureWords, theme: PlotThemeId, fmt: FigureFormat, base: string, setup?: ExportSetup, extras?: FigureExtras): Promise<FigureFile> {
  const fig = exportFigureOf(result, view, words, theme, setup ? exportLayout(setup) : undefined, extras);
  await turn();
  return runSliced(figureFileSteps(fig, fmt, base, setup));
}
