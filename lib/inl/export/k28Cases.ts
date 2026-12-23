/**
 * K28's figures as look cases (k27bCases.ts `caseOf`), for check-py.mjs, check-tex.mjs and the unit tests: BL720, the
 * ADC's transition levels in narrow figures with the limits where the line's name would stand (a corner left free, and
 * none), alone, under a title and in a stack.
 * Test support only: never imported by the page.
 */
import type { AdcChartKind } from '../chart/adc';
import type { ExportFigure } from '../exportTab/doc';
import type { ExportPresetId } from '../../plotter/exportPresets';
import { caseOf, PLAIN, stackOf } from './k27bCases';
import { ADC_LIMITS, adcCaseInput } from './k23Cases';
import type { LookCase, LookVariant } from './lookCases';
import type { FigureInput } from './pyspec/index';
import { stackPage } from './stack';

/** DNL ranges: the limit through both top corners with the lower ones free or not, and room for the name as fitted. */
export const DNL_VIEWS = { low: [-1.4, 0.58], none: [-0.58, 0.58] } as const;
const viewOf = (id: string, y: readonly [number, number]): ExportFigure['view'] => ({ panels: { [id]: { y } } }) as unknown as ExportFigure['view'];
const TITLED: LookVariant = { ...PLAIN, title: 'A title over the chart' };

let cases: LookCase[] | null = null;
export function k28Cases(): LookCase[] {
  if (cases) return cases;
  const fi: FigureInput = { family: 'adc', input: adcCaseInput('trans', ADC_LIMITS.number) };
  const own = { width: 640, height: 320 };
  const one = (name: string, y: readonly [number, number], v: LookVariant, preset: ExportPresetId) => caseOf(`k28-${name}`, 'adc-trans', fi, own, v, preset, undefined, viewOf('dnl', y));
  const part = (kind: AdcChartKind) => ({ id: kind, letter: kind === 'hist' ? 'a' : 'b', share: kind === 'hist' ? 1 : 1.6, ...(kind === 'trans' ? { first: 'dnl' } : {}), make: (w: number, h: number): FigureInput => ({ family: 'adc', input: adcCaseInput(kind, ADC_LIMITS.number, w, h) }) });
  const both = stackOf('adc-hist-trans', [part('hist'), part('trans')]);
  const size = { width: both.input.width, height: both.input.height };
  return (cases = [
    one('low', DNL_VIEWS.low, PLAIN, 'ieee-single'), one('over', DNL_VIEWS.none, PLAIN, 'ieee-single'), one('over', DNL_VIEWS.none, PLAIN, 'screen'),
    one('over-title', DNL_VIEWS.none, TITLED, 'ieee-single'),
    caseOf('k28-over-stack', 'adc-hist-trans', both, size, PLAIN, 'ieee-single', (s) => stackPage(s, 2.6), viewOf('trans-dnl', DNL_VIEWS.none)),
  ]);
}
