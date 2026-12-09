/**
 * V5b: what a marker can be pinned to on each chart, from the data the chart draws (so a marker follows its code when
 * the values change): the results charts' traces by id (lib/inl/chart/results.ts) and the unit their labels show. Used
 * by ResultCharts.tsx on screen and in its figure, and by reportInput.ts for the report's charts.
 */
import type { ResultsKind, ResultsSeries } from '../../lib/inl/chart/results';
import type { ChartStyle } from '../../lib/inl/plot/frame';
import { seriesSource, type MarkerSource } from '../../lib/inl/plot/annotate';

/** Whether a results chart has codes to pin markers to (the DNL histogram has none). */
export const resultsMarkers = (kind: ResultsKind): boolean => kind !== 'hist';

/** The unit of a results chart's marker labels. */
export const resultsUnit = (kind: ResultsKind): string => (kind === 'transfer' ? 'V' : kind === 'hist' ? '' : 'LSB');

/** The marker source of a results chart: INL (and the faint comparison), DNL by step, the transfer's levels. */
export function resultsSource(kind: ResultsKind, s: ResultsSeries, colour: string, style?: ChartStyle | null, compare?: { series: ResultsSeries } | null): MarkerSource | null {
  const col = (id: string) => style?.traces[id]?.colour ?? colour;
  if (kind === 'inl') return seriesSource({ inl: { codes: s.codes, y: s.inl, colour: col('inl') }, compare: compare ? { codes: compare.series.codes, y: compare.series.inl, colour: style?.traces.compare?.colour } : null });
  if (kind === 'dnl') return seriesSource({ dnl: { codes: s.stepCode, y: s.dnl, colour: col('dnl') } });
  if (kind === 'transfer') return seriesSource({ level: { codes: s.codes, y: s.levels, colour: col('level') } });
  return null;
}
