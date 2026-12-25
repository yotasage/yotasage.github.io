/**
 * The code exports (E2c): a standalone TikZ/pgfplots document and a matplotlib script, both written from the export's
 * semantic figure (`exportFigure`, scene/export.ts), so they carry what the plot shows: every lane with its axes,
 * series of every mode, fits with their closed form and residuals, the mini FFT lane, fills, decoder frames, cursors,
 * markers, annotations and the legend. The writers are scene/tikz.ts and scene/matplotlib.ts.
 */

import { exportFigure } from './scene/export';
import { MPL_UNITS, matplotlibScript } from './scene/matplotlib';
import { TIKZ_UNITS, tikzDocument } from './scene/tikz';
import type { CursorState, FigureConfig, ResolvedTrace, SiteShade } from './types';

const NO_CURSORS: CursorState = { enabled: false, a: 0, b: 0 };

/** What a code export may set besides the figure: the site's shade (theme `auto`) and the X unit of readouts. */
export interface CodeExportOptions {
  isSiteDark?: SiteShade;
  xUnit?: string;
  /** The data file the matplotlib script reads (the ZIP bundle's CSV); `plotter_data.csv` by default. */
  dataFile?: string;
}

/** Generate a standalone TikZ / pgfplots LaTeX (.tex) document. */
export function exportPlotTikz(traces: ResolvedTrace[], figure: FigureConfig, cursors?: CursorState, opts: CodeExportOptions = {}): string {
  const ef = exportFigure(traces, figure, cursors ?? NO_CURSORS, TIKZ_UNITS, false, opts.isSiteDark ?? false, { xUnit: opts.xUnit }, false);
  return tikzDocument(ef);
}

/** Generate a matplotlib script (.py) that draws the figure from the data file beside it. */
export function generateMatplotlibCode(traces: ResolvedTrace[], figure: FigureConfig, cursors?: CursorState, opts: CodeExportOptions = {}): string {
  const ef = exportFigure(traces, figure, cursors ?? NO_CURSORS, MPL_UNITS, false, opts.isSiteDark ?? false, { xUnit: opts.xUnit }, false);
  return matplotlibScript(ef, opts.dataFile ?? 'plotter_data.csv');
}
