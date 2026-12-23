/**
 * E2a (D83): the input of a results chart (Transfer, INL, DNL, DNL histogram) from a source of the session, its kind,
 * its options and the words (the page's `t`), never from what the Analyser shows: the screen (ResultCharts.tsx, which adds the pick and
 * the hover), its figure and Python input, the report (`plain`) and the Export tab's figures all draw from it. Plain
 * TypeScript, no React. The parts that cost (the series, the marks, the fits, the comparison) are made once by
 * `resultsParts` and can be passed in, so the screen keeps them across redraws (the page's first load carries this
 * file: keep it small, B-JS).
 */
import { carryMarks, polyOverlays, type CarryMark, type PolyOverlay } from '../../../../lib/inl/chart/archMarks';
import { resultsSeries, type Guides, type ResultsInput, type ResultsKind, type ResultsSeries } from '../../../../lib/inl/chart/results';
import type { ChartTheme } from '../../../../lib/inl/chart/theme';
import type { ChartStyle, ChartView, TraceNames } from '../../../../lib/inl/plot/frame';
import type { ResultSource } from '../../resultSources';
import type { TFunc } from '../../../../lib/ui/i18n';
import type { ValueUnit } from '../../../../lib/inl/units';
import { compareLabel, polyLabel, resultsWords } from './words';

/** What the series and the extras depend on. */
export interface ResultsPartsOptions {
  /** The bars: the 95 % interval or the standard uncertainty. */
  interval: '95' | 'u';
  /** INL: the polynomial fits (degrees 2 and 3) drawn. */
  poly?: boolean;
  /** K7p (BL287): the weighted polynomial of the chosen order (`PolyResult.chosen`) drawn. */
  wpoly?: boolean;
  /** INL: the table before (or, with the drift model shown, after) the drift correction drawn faint. With the drift
   *  model shown the pooled table is drawn faint whatever this says. */
  beforeAfter?: boolean;
  /** The report's chart: no carry marks, fits or comparison. */
  plain?: boolean;
  /** K15 (BL264): the unit of the INL and DNL (absent: LSB). */
  unit?: ValueUnit;
}

/** The chart's own options over its parts. */
export interface ResultsOptions {
  /** The ±½ and ±1 LSB guides and the typed limits. */
  guides: Guides;
  view?: ChartView | null;
  style?: ChartStyle;
  names?: TraceNames;
}

export interface ResultsParts {
  series: ResultsSeries;
  /** The faint INL beside the source's: the other table (pooled or drift-corrected), or null. */
  compare: { series: ResultsSeries; label: string } | null;
  /** The DNL chart's major-carry and segment marks; none on the report's plain chart. */
  carries?: readonly CarryMark[];
  /** The INL chart's polynomial fits. */
  poly: readonly PolyOverlay[];
}

/** The series and the extras of `src` with `o`, or null when its table has no codes to draw. */
export function resultsParts(src: ResultSource, o: ResultsPartsOptions, t: TFunc): ResultsParts | null {
  const series = resultsSeries(src.table, o.interval, o.unit);
  // K26b (BL592): the plain chart (the report's) keeps K7p's weighted polynomial when asked.
  if (!series || o.plain) return series && { series, compare: null, poly: o.wpoly ? wpolyOverlay(src, t) : [] };
  const other = src.other && (src.driftShown || o.beforeAfter) ? resultsSeries(src.other, o.interval, o.unit) : null;
  return {
    series, compare: other && { series: other, label: compareLabel(t, src.driftShown) }, carries: carryMarks(src.arch?.carries),
    poly: [...(o.poly ? polyOverlays(src.arch?.poly, [2, 3], (n, e) => polyLabel(t, n, e)) : []), ...(o.wpoly ? wpolyOverlay(src, t) : [])],
  };
}

/** K7p (BL287): the weighted polynomial INL with its order, rule and reduced χ² as its name (none without a fit). */
function wpolyOverlay(src: ResultSource, t: TFunc): PolyOverlay[] {
  const c = src.arch?.poly.chosen;
  if (!c || !c.coef.every(Number.isFinite)) return [];
  const label = t('inl.arch.wpolyLabel', { d: c.degree, rule: c.settings.select === 'aic' ? 'AICc' : t('inl.arch.ftest'), chi: c.reducedChi2 >= 100 ? c.reducedChi2.toFixed(0) : c.reducedChi2.toPrecision(3) });
  return [{ id: 'wpoly', degree: c.degree, coef: c.coef, centre: c.centre, half: c.half, label }];
}

/** Builds the chart's input at a theme and size (no pick, no hover). */
export type ResultsBuild = (theme: ChartTheme, width: number, height: number) => ResultsInput;

/** The chart's input builder from its parts (`resultsParts`); `t` gives its words. */
export function resultsInput(src: ResultSource, kind: ResultsKind, o: ResultsOptions, t: TFunc, parts: ResultsParts): ResultsBuild {
  // Every INL series here is against the chosen line: series and the polynomial fits (polyInl) use table.chosen, the
  // faint comparison (pooled or drift-corrected) its own table's chosen line, computed with the same settings.
  return (theme, width, height) => ({
    width, height, kind, series: parts.series, theme, colour: src.colour, guides: o.guides, pick: null, hover: null, words: resultsWords(t, parts.series.line),
    carries: kind === 'dnl' ? parts.carries : undefined, poly: kind === 'inl' ? parts.poly : undefined, compare: kind === 'inl' ? parts.compare : null,
    view: o.view, style: o.style, names: o.names, ...(src.unit && { ratio: true }),
  });
}
