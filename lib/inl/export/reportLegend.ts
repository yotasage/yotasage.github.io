/**
 * K29 (BL728): the legend of the report's INL and DNL charts, strictly off the data, the notes and the chart's words: in
 * a free corner (frameLook.ts, `strict`); where so small a chart has none, on the line of the chart's title at its right
 * when it fits there, which costs the plot no height; else above the plot.
 */
import type { DisplayList } from '../../plotter/scene/list';
import type { ChartTheme } from '../chart/theme';
import type { ChartStyle } from '../plot/frame';
import { legendGrid, lookFigure, type Built } from '../plot/frameLook';
import { LEGEND, legendEntries, legendItems, type Measure, type MoreLabel } from '../plot/legend';

/** The height of a chart's title line over it in the report (report.ts). */
export const TITLE_LINE = 14;
/** Room kept between the title and the legend. */
const CLEAR = 12;

/** `head`: the width of the title drawn on the line above the chart; undefined: no such line. */
export function reportFigure(make: (w: number, h: number) => Built, style: ChartStyle, th: ChartTheme, w: number, h: number, head?: number, measure?: Measure, more?: MoreLabel): DisplayList {
  const f = lookFigure(make, { style }, th, w, h, measure, more, true);
  if (head === undefined || !f.legend) return f.list;
  const plain = make(w, h);
  // The legend in a corner takes nothing from the plot.
  if (!plain.panels.length || f.panels[0].h > plain.panels[0].h - 1) return f.list;
  const entries = legendEntries(plain.traces, style);
  const g = legendGrid(entries, entries.length, measure);
  if (g.w - 2 * LEGEND.pad > w - head - CLEAR) return f.list;
  // Without its box, on the title's line.
  return { ...plain.list, items: [...plain.list.items, ...legendItems(g.at(w - g.w + LEGEND.pad, -TITLE_LINE - LEGEND.pad + (TITLE_LINE - LEGEND.row) / 2, null), th).slice(1)] };
}
