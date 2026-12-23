/**
 * K23's figures as look cases (k27bCases.ts `caseOf`), for check-py.mjs, check-tex.mjs and the unit tests: an ADC's
 * transition levels with the typed limits (one number, per code range with a hole, a curve), and the ADC figures at a
 * range of codes as the page's chart shows them (chart/adcRange.ts `rangeView`), alone and stacked.
 * Test support only: never imported by the page.
 */
import { analyseHistogram } from '../adc/histogram';
import { adcLevels, sineCodes } from '../adc/synth';
import { DEFAULT_ADC_SETTINGS, type AdcResult } from '../adc/types';
import { adcChartData, type AdcChartInput, type AdcChartKind, type AdcWords } from '../chart/adc';
import { rangeView } from '../chart/adcRange';
import { LIGHT_THEME } from '../chart/theme';
import type { ExportFigure } from '../exportTab/doc';
import type { Limits } from '../limits';
import type { PanelView } from '../plot/frame';
import type { ExportPresetId } from '../../plotter/exportPresets';
import { caseOf, PLAIN, stackOf } from './k27bCases';
import { LOOK_VARIANTS, type LookCase, type LookVariant } from './lookCases';
import type { FigureInput } from './pyspec/index';
import { stackPage } from './stack';

const NO: Limits = { inl: null, dnl: null };
export const ADC_LIMITS = {
  number: { inl: 1.2, dnl: 0.5 },
  range: { ...NO, inlForm: { rows: [{ from: 1, to: 90, v: 0.8 }, { from: 120, to: 255, v: 1.6 }] }, dnlForm: { rows: [{ from: 0, to: 127, v: 0.4 }, { from: 128, to: 255, v: 0.6 }] } },
  curve: { ...NO, inlForm: { curve: true, rows: [{ from: 0, to: 0, v: 0.5 }, { from: 128, to: 128, v: 1.8 }, { from: 255, to: 255, v: 0.5 }] } },
} as unknown as Readonly<Record<'number' | 'range' | 'curve', Limits>>;

let kept: AdcResult | null = null;
export function caseAdc(): AdcResult {
  const t = adcLevels({ bits: 8, seed: 11, dnlSigma: 0.08, bowLsb: 0.6, missing: [77] });
  return (kept ??= analyseHistogram(sineCodes(t, { n: 200_000, amplitudeLsb: 130, centreLsb: 127.8, seed: 12 }), null, { ...DEFAULT_ADC_SETTINGS }));
}
const words: AdcWords = { code: 'Code', count: 'Samples per code', ideal: 'ideal density (sine)', dnl: 'DNL', inl: 'INL', missing: '1 missing', line: 'end-point line', dnlLimit: 'DNL ± per code range (LSB)', inlLimit: 'INL ± per code range (LSB)' };
export const adcCaseInput = (kind: AdcChartKind, limits?: Limits, width = 640, height = 320): AdcChartInput =>
  ({ width, height, kind, data: adcChartData(caseAdc(), 'terminal', 1.96, limits), theme: LIGHT_THEME, colour: '#0072B2', words, pick: null, hover: null });

/** The view of codes a to b, as pageCodes.ts gives it to a figure alone or to the stack of both. */
export function caseRange(kind: AdcChartKind | 'both', a: number, b: number): ExportFigure['view'] {
  const of = (k: AdcChartKind) => rangeView(k, adcCaseInput(k).data, a, b).panels;
  const t = of('trans');
  const panels: Record<string, PanelView> = kind === 'both' ? { hist: { ...of('hist').main }, 'trans-dnl': { ...t.dnl }, 'trans-inl': { ...t.inl } } : { ...of(kind) };
  return { panels } as ExportFigure['view'];
}

let cases: LookCase[] | null = null;
export function k23Cases(): LookCase[] {
  if (cases) return cases;
  const fig = (kind: AdcChartKind, l?: keyof typeof ADC_LIMITS): FigureInput => ({ family: 'adc', input: adcCaseInput(kind, l && ADC_LIMITS[l]) });
  const own = { width: 640, height: 320 };
  const one = (name: string, kind: AdcChartKind, l: keyof typeof ADC_LIMITS | undefined, v: LookVariant, preset: ExportPresetId, range?: [number, number]) =>
    caseOf(`k23-${name}`, `adc-${kind}`, fig(kind, l), own, v, preset, undefined, range && caseRange(kind, range[0], range[1]));
  const part = (kind: AdcChartKind) => ({ id: kind, letter: kind === 'hist' ? 'a' : 'b', share: kind === 'hist' ? 1 : 1.6, ...(kind === 'trans' ? { first: 'dnl' } : {}), make: (w: number, h: number): FigureInput => ({ family: 'adc', input: adcCaseInput(kind, ADC_LIMITS.number, w, h) }) });
  const both = stackOf('adc-hist-trans', [part('hist'), part('trans')]);
  const size = { width: both.input.width, height: both.input.height };
  return (cases = [
    one('limits', 'trans', 'number', PLAIN, 'ieee-single'), one('limits', 'trans', 'number', PLAIN, 'screen'),
    one('limitrange', 'trans', 'range', LOOK_VARIANTS[0], 'thesis-a4'), one('limitcurve', 'trans', 'curve', PLAIN, 'ieee-double'),
    one('codeshist', 'hist', undefined, PLAIN, 'ieee-single', [60, 90]), one('codestrans', 'trans', 'number', PLAIN, 'screen', [60, 90]),
    caseOf('k23-codesboth', 'adc-hist-trans', both, size, PLAIN, 'screen', (s) => stackPage(s, 2.6), caseRange('both', 60, 90)),
  ]);
}
