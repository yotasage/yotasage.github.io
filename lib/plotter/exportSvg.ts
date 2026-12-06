/**
 * The plot as SVG (E2a): the display list of the export (`scene/export.ts`: the export's own semantic figure at the
 * export width with `dpr` 1 and embedded images, plus the overlay's items: cursors as `exportShowCursors` asks,
 * markers, text boxes and arrows) written item by item (`scene/svg.ts`). So the SVG shows what the canvas and the PNG
 * export show: every plot mode, scientific fits with residuals, the mini FFT inset, fills, decoders, all cursors, the
 * eye's persistence, legends inside and outside. Document values are checked first (`cleanForExport`) and escaped
 * where written (X3).
 */

import { exportDisplayList } from './scene/export';
import { displayListSvg } from './scene/svg';
import type { CursorState, FigureConfig, ResolvedTrace, SiteShade } from './types';

export function exportPlotSvg(
  traces: ResolvedTrace[],
  figure: FigureConfig,
  cursors: CursorState,
  width = 960,
  transparentBg = false,
  isSiteDark: SiteShade = false
): string {
  const { list, measure } = exportDisplayList(traces, figure, cursors, width, transparentBg, isSiteDark);
  return displayListSvg(list, { measure });
}
