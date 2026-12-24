/**
 * E2a (D83; moved from adcFigure.ts): an ADC chart's words and its input from an ADC log of the session (AdcShown), its
 * kind, the view and the looks, never from what the Analyser shows: AdcBox (its figure and Python input), the report
 * (adcReport.ts `adcFigureBuild`) and the Export tab's figures draw from it. Plain TypeScript, no
 * React; loaded with the ADC charts, so the page's first load carries none of it (B-JS).
 */
import '../../../../lib/ui/i18nRegister/inlAdc2';
import { adcChartData, type AdcChartData, type AdcChartInput, type AdcChartKind, type AdcWords } from '../../../../lib/inl/chart/adc';
import type { ChartTheme } from '../../../../lib/inl/chart/theme';
import type { ChartStyle, ChartView, TraceNames } from '../../../../lib/inl/plot/frame';
import type { LegendPlace } from '../../../../lib/inl/plot/legend';
import type { TFunc } from '../../../../lib/ui/i18n';
import { limitHasRows } from '../../../../lib/inl/limits';
import { limitText } from '../../limitWords';
import { inputUnitOf } from '../../adcTiles';
import type { AdcShown } from '../../adcView';

/** The chart's words (axis names, the ideal density's and missing codes' labels, the line). */
export function adcChartWords(t: TFunc, a: AdcShown): AdcWords {
  const r = a.result;
  // K23: a limit per code range or a curve by its form, as the DAC's charts name it.
  const rows = (k: 'dnl' | 'inl') => (a.limits && limitHasRows(a.limits, k) ? `${k.toUpperCase()} ± ${limitText(t, a.limits, k)}` : undefined);
  return {
    ...(rows('dnl') ? { dnlLimit: rows('dnl') } : {}), ...(rows('inl') ? { inlLimit: rows('inl') } : {}),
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

/** Builds the chart's input at a theme and size. */
export type AdcBuild = (theme: ChartTheme, width: number, height: number) => AdcChartInput;

/** P6c-2: the input an ADC figure is built from (no pick, no hover), also the Python figure's (pyspec/adc.ts); null
 *  without a result, or for the histogram of a test that has none (a stepped test). `data` is the result's
 *  `adcChartData` on its line and bar factor when the caller keeps it (the screen, across redraws). */
export function adcInput(a: AdcShown, kind: AdcChartKind, words: AdcWords, view?: ChartView | null, look?: AdcLook, data?: AdcChartData | null): AdcBuild | null {
  const r = a.result;
  if (!r || (kind === 'hist' && !r.histogram)) return null;
  const d = data ?? adcChartData(r, a.line, a.k, a.limits, inputUnitOf(a));
  return (theme, width, height) => ({ width, height, kind, data: d, theme, colour: a.colour, words, pick: null, hover: null, view, style: look?.style, names: look?.names });
}
