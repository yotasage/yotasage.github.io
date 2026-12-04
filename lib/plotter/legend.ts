/**
 * Legend positions: the one list the page offers (F1), and the reading of positions saved by older versions of the
 * page, which wrote `top-right`, `top-left`, `bottom-right`, `bottom-left` and `hidden`.
 */
import type { FigureConfig, LegendPosition } from './types';

export interface LegendPositionOption {
  value: LegendPosition;
  /** Translation key of the option's label (lib/ui/i18n/plotterShell.ts). */
  labelKey: string;
}

export const LEGEND_POSITION_OPTIONS: readonly LegendPositionOption[] = [
  { value: 'upper-right', labelKey: 'plotter.legend.upperRight' },
  { value: 'upper-left', labelKey: 'plotter.legend.upperLeft' },
  { value: 'lower-right', labelKey: 'plotter.legend.lowerRight' },
  { value: 'lower-left', labelKey: 'plotter.legend.lowerLeft' },
  { value: 'outside-top', labelKey: 'plotter.legend.outsideTop' },
  { value: 'none', labelKey: 'plotter.legend.hidden' },
];

const LEGEND_POSITIONS = new Set<string>(LEGEND_POSITION_OPTIONS.map((o) => o.value));

const LEGACY_LEGEND_POSITIONS: Readonly<Record<string, LegendPosition>> = {
  'top-right': 'upper-right',
  'top-left': 'upper-left',
  'bottom-right': 'lower-right',
  'bottom-left': 'lower-left',
  hidden: 'none',
};

export const DEFAULT_LEGEND_POSITION: LegendPosition = 'upper-right';

/** A saved legend position as today's `LegendPosition`; old names map to their new ones, anything else to the default. */
export function normalizeLegendPosition(value: unknown): LegendPosition {
  if (typeof value !== 'string') return DEFAULT_LEGEND_POSITION;
  if (LEGEND_POSITIONS.has(value)) return value as LegendPosition;
  return Object.prototype.hasOwnProperty.call(LEGACY_LEGEND_POSITIONS, value)
    ? LEGACY_LEGEND_POSITIONS[value]
    : DEFAULT_LEGEND_POSITION;
}

/**
 * A loaded figure with its legend fields read as today's names: `legendPos` normalised, and a saved `none` (or the
 * old `hidden`) read as a hidden legend. Returns the same object when nothing changes.
 */
export function normalizeFigureLegend<T extends Pick<FigureConfig, 'legendPos' | 'showLegend'>>(figure: T): T {
  if (figure === null || typeof figure !== 'object' || Array.isArray(figure)) return figure;
  const legendPos = normalizeLegendPosition(figure.legendPos);
  const showLegend = legendPos === 'none' ? false : figure.showLegend;
  if (legendPos === figure.legendPos && showLegend === figure.showLegend) return figure;
  return { ...figure, legendPos, showLegend };
}

/** The value the legend list shows for a figure: its position, or `none` when the legend is hidden. */
export function legendPositionShown(figure: Pick<FigureConfig, 'legendPos' | 'showLegend'>): LegendPosition {
  return figure.showLegend ? normalizeLegendPosition(figure.legendPos) : 'none';
}

/**
 * The figure patch for choosing a position in the legend list. Hidden keeps the last position, so showing the legend
 * again (also by other controls that only set `showLegend`) puts it back where it was.
 */
export function legendPositionPatch(value: LegendPosition): Partial<Pick<FigureConfig, 'legendPos' | 'showLegend' | 'legendOffset'>> {
  return value === 'none' ? { showLegend: false } : { legendPos: value, showLegend: true, legendOffset: null };
}
