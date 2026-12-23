/**
 * L11b, L11c (split from adcView.ts in V6d, B-JS): an ADC chart's figure as an export draws it. Imported by AdcBox.tsx
 * and the report (adcReport.ts), which load on first use, so the page's first load carries none of the ADC charts' code
 * (lib/inl/chart/adc.ts). E2a: the words and the input are export/inputs/adc.ts' (`adcChartWords`, `adcInput`).
 */
import { adcList, type AdcChartKind, type AdcWords } from '../../lib/inl/chart/adc';
import type { ChartTheme } from '../../lib/inl/chart/theme';
import type { ChartView } from '../../lib/inl/plot/frame';
import { listWithLegend } from '../../lib/inl/plot/legend';
import type { DisplayList } from '../../lib/plotter/scene/list';
import type { AdcShown } from './adcView';
import { adcInput, type AdcLook } from './export/inputs/adc';
import { legendMeasure, legendMore } from './plotLooks';

/** L11c: a chart of an ADC test as an export draws it (no pick, no hover), for the figure slot and the report. */
export function adcFigureBuild(a: AdcShown, kind: AdcChartKind, words: AdcWords, view?: ChartView, look?: AdcLook): ((theme: ChartTheme, width: number, height: number) => DisplayList) | null {
  const input = adcInput(a, kind, words, view, look);
  // V4b-2: with the looks and the legend (at its place on screen; the report's automatic). K23: without the chart's own
  // corner words, which the legend says again and covered.
  return input && ((theme, width, height) => listWithLegend(adcList({ ...input(theme, width, height), ownLegend: false }), theme, look?.style, look?.place, legendMeasure(theme), legendMore()));
}

/** L11c: the file stem of an ADC chart: `<log>_code_histogram` or `<log>_transition_levels`. */
export const adcFigureName = (a: AdcShown, kind: AdcChartKind): string => `${a.name}_${kind === 'hist' ? 'code_histogram' : 'transition_levels'}`;
