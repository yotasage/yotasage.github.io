/**
 * V5b: what a marker can be pinned to on each chart, from the data the chart draws (so a marker follows its code when
 * the values change): the results charts' traces by id (lib/inl/chart/results.ts). Used by ChartNotes.tsx (the part
 * `notes`, P2) for ResultCharts.tsx's `NoteDraw.results` on screen and in its figure, and by reportInput.ts for the
 * report's charts. Whether a chart takes markers and their unit (`resultsMarkers`, `resultsUnit`) are in the first load,
 * in useChartNotes.tsx.
 */
import type { ResultsKind, ResultsSeries } from '../../lib/inl/chart/results';
import type { ChartStyle } from '../../lib/inl/plot/frame';
import { seriesSource, type MarkerSource } from '../../lib/inl/plot/annotate';

/** The marker source of a results chart: INL (and the faint comparison), DNL by step, the transfer's levels. */
export function resultsSource(kind: ResultsKind, s: ResultsSeries, colour: string, style?: ChartStyle | null, compare?: { series: ResultsSeries } | null): MarkerSource | null {
  const col = (id: string) => style?.traces[id]?.colour ?? colour;
  if (kind === 'inl') return seriesSource({ inl: { codes: s.codes, y: s.inl, colour: col('inl') }, compare: compare ? { codes: compare.series.codes, y: compare.series.inl, colour: style?.traces.compare?.colour } : null });
  if (kind === 'dnl') return seriesSource({ dnl: { codes: s.stepCode, y: s.dnl, colour: col('dnl') } });
  if (kind === 'transfer') return seriesSource({ level: { codes: s.codes, y: s.levels, colour: col('level') } });
  return null;
}
