/**
 * L11b, L11c (split from adcView.ts in V6d, B-JS): an ADC chart's words and its figure as an export draws it. Imported
 * by AdcBox.tsx and the report (adcReport.ts), which load on first use, so the page's first load carries none of the
 * ADC charts' code (lib/inl/chart/adc.ts).
 */
import { adcChartData, adcList, type AdcChartInput, type AdcChartKind, type AdcWords } from '../../lib/inl/chart/adc';
import type { ChartTheme } from '../../lib/inl/chart/theme';
import type { ChartStyle, ChartView, TraceNames } from '../../lib/inl/plot/frame';
import { listWithLegend, type LegendPlace } from '../../lib/inl/plot/legend';
import type { DisplayList } from '../../lib/plotter/scene/list';
import type { TFunc } from '../../lib/ui/i18n';
import type { AdcShown } from './adcView';
import { legendMeasure, legendMore } from './plotLooks';

/** The chart's words (axis names, the ideal density's and missing codes' labels, the line). */
export function adcChartWords(t: TFunc, a: AdcShown): AdcWords {
  const r = a.result;
  return {
    code: t('inl.vis.col.code'), count: t('inl.adc.chart.count'), dnl: 'DNL', inl: 'INL',
    ideal: t('inl.adc.chart.ideal', { input: r?.histogram ? t(`inl.adc.input.${r.histogram.input}`) : '' }),
    missing: t('inl.adc.chart.missing', { n: r?.transitions.missing.length ?? 0 }),
    line: t(`inl.line.${a.line === 'best-fit' ? 'best' : 'terminal'}`),
  };
}

/** V4b-2: the looks an ADC figure is drawn with. */
export interface AdcLook {
  style?: ChartStyle;
  names?: TraceNames;
  place?: LegendPlace;
}

/** P6c-2: the input an ADC figure is built from (no pick, no hover), also the Python figure's (pyspec/adc.ts). */
export function adcFigureInput(a: AdcShown, kind: AdcChartKind, words: AdcWords, view?: ChartView, look?: AdcLook): ((theme: ChartTheme, width: number, height: number) => AdcChartInput) | null {
  const r = a.result;
  if (!r || (kind === 'hist' && !r.histogram)) return null;
  const data = adcChartData(r, a.line, a.k);
  return (theme, width, height) => ({ width, height, kind, data, theme, colour: a.colour, words, pick: null, hover: null, view, style: look?.style, names: look?.names });
}

/** L11c: a chart of an ADC test as an export draws it (no pick, no hover), for the figure slot and the report. */
export function adcFigureBuild(a: AdcShown, kind: AdcChartKind, words: AdcWords, view?: ChartView, look?: AdcLook): ((theme: ChartTheme, width: number, height: number) => DisplayList) | null {
  const input = adcFigureInput(a, kind, words, view, look);
  // V4b-2: with the looks and the legend (at its place on screen; the report's automatic).
  return input && ((theme, width, height) => listWithLegend(adcList(input(theme, width, height)), theme, look?.style, look?.place, legendMeasure(theme), legendMore()));
}

/** L11c: the file stem of an ADC chart: `<log>_code_histogram` or `<log>_transition_levels`. */
export const adcFigureName = (a: AdcShown, kind: AdcChartKind): string => `${a.name}_${kind === 'hist' ? 'code_histogram' : 'transition_levels'}`;
