/**
 * L13b: a link to the chart a line rests on: a hint's (lib/inl/hintWords.ts `HintTarget`) and, V1c, a Results rail
 * row's value (railRows.ts). The rail or the hints ask, ResultCharts listens and shows the tab (with the Bits change
 * view or the polynomial overlay when the hint is about them), AdcBox listens for its own two charts (`adc-hist`,
 * `adc-trans`); the code is picked through the page's own pick.
 */
import type { ArchKind } from '../../lib/inl/chart/arch';
import type { CompareKind } from '../../lib/inl/chart/compare';
import type { DriftKind } from '../../lib/inl/chart/driftfit';
import type { ResultsKind } from '../../lib/inl/chart/results';

export type AdcTargetKind = 'adc-hist' | 'adc-trans';
export type ChartTargetKind = ResultsKind | CompareKind | ArchKind | DriftKind | AdcTargetKind;

export interface ChartTarget {
  chart: ChartTargetKind;
  code: number | null;
  change?: boolean;
  poly?: boolean;
}

export const isAdcTarget = (g: ChartTarget): g is ChartTarget & { chart: AdcTargetKind } => g.chart === 'adc-hist' || g.chart === 'adc-trans';

const listeners = new Set<(g: ChartTarget) => void>();

export function requestChart(g: ChartTarget): void {
  for (const l of listeners) l(g);
}

export function onChartRequest(l: (g: ChartTarget) => void): () => void {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
