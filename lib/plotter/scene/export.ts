/**
 * The display list of an export (E2a SVG, E2b PDF and PNG): `exportDisplayList` checks the document values
 * (`cleanForExport`), builds the semantic figure at the export width with `dpr` 1 and embedded images, and returns its
 * display list with the overlay's items and the measure it was laid out with.
 *
 * A vector figure is laid out in figure units without a canvas of its own, so `exportMeasure()` measures with a 2D context of an `OffscreenCanvas` where there is one (the data worker, a
 * modern page: the same fonts as the PNG export) and otherwise from font metrics (Node: the unit tests and the
 * harness), so the layout is the same on every run. Widths are cached per export.
 */

import { cleanForExport } from '../escape';
import { type CursorState, type FigureConfig, type ResolvedTrace, type SiteShade, resolvePlotTheme } from '../types';
import { type DisplayList, toDisplayList } from './display';
import { type SceneFigure, buildFigure } from './figure';
import type { Steps } from './steps';

type Measure = (text: string, font: string) => number;

// Widths in em of a proportional sans face (close to Inter and DejaVu Sans); a monospace face is 0.6 em throughout.
const NARROW = new Set("il.,:;!|'`Ij");
const SEMI = new Set('fjrt()[]{}-/ ');
const WIDE = new Set('mwMW@%');

function approxWidth(text: string, font: string): number {
  const m = /(\d+(?:\.\d+)?)px\s*(.*)$/.exec(font);
  const size = m ? Number(m[1]) : 10;
  const family = m ? m[2] : '';
  const bold = /^\s*(?:bold|[6-9]00)\b/.test(font) ? 1.05 : 1;
  const first = family.split(',')[0] ?? '';
  if (/mono/i.test(first)) return 0.6 * size * [...text].length;
  let em = 0;
  for (const ch of text) {
    if (NARROW.has(ch)) em += 0.28;
    else if (SEMI.has(ch)) em += 0.35;
    else if (WIDE.has(ch)) em += 0.85;
    else if (ch >= 'A' && ch <= 'Z') em += 0.67;
    else if (ch >= '0' && ch <= '9') em += 0.56;
    else if (ch >= 'a' && ch <= 'z') em += 0.53;
    else em += 0.6;
  }
  return em * size * bold;
}

/** A cached text measure for one export (see the file's header). */
export function exportMeasure(): Measure {
  let ctx: OffscreenCanvasRenderingContext2D | null = null;
  if (typeof OffscreenCanvas === 'function') {
    try {
      ctx = new OffscreenCanvas(1, 1).getContext('2d');
    } catch {
      ctx = null;
    }
  }
  const widths = new Map<string, number>();
  let lastFont = '';
  return (text, font) => {
    const key = `${font}\u0000${text}`;
    let w = widths.get(key);
    if (w === undefined) {
      if (ctx) {
        if (font !== lastFont) ctx.font = lastFont = font;
        w = ctx.measureText(text).width;
      } else w = approxWidth(text, font);
      widths.set(key, w);
    }
    return w;
  };
}

/** What an export may set besides the figure: the text measure it lays out with (the PDF's own font metrics), the
 *  device pixels per unit grid lines snap to (the PNG's scale) and the X unit of readouts (the page's). */
export interface ExportListOptions {
  measure?: Measure;
  dpr?: number;
  xUnit?: string;
  /** Height in figure units instead of the one from the aspect ratio (the dialog's preview box). */
  height?: number;
  /** E3a: the CSS family list every text is set in instead of the theme's (a publication font's, fonts/registry.ts). */
  fontFamily?: string;
  /** E3b: a publication preset's text size in figure units (ticks, axis labels and legend alike; with `fontFamily`
   *  the ticks are set in it too) and the widest visible trace's line width in figure units (the others in proportion). */
  textSize?: number;
  lineWidth?: number;
}

const finitePos = (v: number | undefined): v is number => v !== undefined && Number.isFinite(v) && v > 0;

/** E3b: the traces with their line widths scaled so the widest visible one is `width` units. */
function scaleLineWidths(traces: ResolvedTrace[], width: number): ResolvedTrace[] {
  let widest = 0;
  for (const t of traces) if (t.config.visible && t.config.lineWidth > widest) widest = t.config.lineWidth;
  if (!(widest > 0)) return traces;
  const k = width / widest;
  return traces.map((t) => ({ ...t, config: { ...t.config, lineWidth: t.config.lineWidth * k } }));
}

/** What an export builds on: the semantic figure and the checked traces and figure settings it was built from. */
export interface ExportFigure {
  scene: SceneFigure;
  traces: ResolvedTrace[];
  figure: FigureConfig;
  measure: Measure;
}

/** The export's display list (overlay included) at `width` figure units, its height from the aspect ratio. */
export function exportDisplayList(
  traces: ResolvedTrace[],
  figure: FigureConfig,
  cursors: CursorState,
  width = 960,
  transparentBg = false,
  isSiteDark: SiteShade = false,
  opts: ExportListOptions = {}
): { list: DisplayList; measure: Measure } {
  const { scene, measure } = exportFigure(traces, figure, cursors, width, transparentBg, isSiteDark, opts);
  return { list: toDisplayList(scene, { overlay: true }), measure };
}

/** `exportDisplayList` as two steps (E2d): the semantic figure, then its list. */
export function* exportDisplayListSteps(
  traces: ResolvedTrace[],
  figure: FigureConfig,
  cursors: CursorState,
  width = 960,
  transparentBg = false,
  isSiteDark: SiteShade = false,
  opts: ExportListOptions = {}
): Steps<{ list: DisplayList; measure: Measure }> {
  const { scene, measure } = exportFigure(traces, figure, cursors, width, transparentBg, isSiteDark, opts);
  yield;
  return { list: toDisplayList(scene, { overlay: true }), measure };
}

/** The export's semantic figure at `width` figure units, its height from the aspect ratio (or `opts.height`); with
 *  `images` false the eye's persistence raster is left out (the code exports draw it themselves). */
export function exportFigure(
  traces: ResolvedTrace[],
  figure: FigureConfig,
  cursors: CursorState,
  width = 960,
  transparentBg = false,
  isSiteDark: SiteShade = false,
  opts: ExportListOptions = {},
  images = true
): ExportFigure {
  ({ traces, figure } = cleanForExport(traces, figure));
  if (finitePos(opts.lineWidth)) traces = scaleLineWidths(traces, opts.lineWidth);
  // E3b: the layout's tick spacing reads the figure's font size (ticks are half a unit below it).
  if (finitePos(opts.textSize)) figure = { ...figure, fontSize: opts.textSize + 0.5 };
  const w = Number.isFinite(width) && width > 0 ? width : 960;
  const height = opts.height !== undefined && Number.isFinite(opts.height) && opts.height > 0 ? opts.height : Math.round(w / Math.max(0.6, figure.aspectRatio || 1));
  const measure = opts.measure ?? exportMeasure();
  const resolved = resolvePlotTheme(figure.theme, isSiteDark);
  const theme = opts.fontFamily ? { ...resolved, fontFamily: opts.fontFamily } : resolved;
  const dpr = opts.dpr !== undefined && Number.isFinite(opts.dpr) && opts.dpr > 0 ? opts.dpr : 1;
  const view = opts.xUnit !== undefined ? { transparentBg, xUnit: opts.xUnit } : { transparentBg };
  // E3b: with a publication font the tick labels are set in it too (a paper's numbers are in its text font).
  const text = finitePos(opts.textSize) || opts.fontFamily ? { text: { ...(finitePos(opts.textSize) ? { size: opts.textSize } : {}), ...(opts.fontFamily ? { tickFamily: opts.fontFamily } : {}) } } : {};
  const scene = buildFigure({ figure, cursors }, view, traces, { width: w, height, dpr, images, measure, ...text }, theme);
  return { scene, traces, figure, measure };
}
