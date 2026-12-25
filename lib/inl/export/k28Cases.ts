/**
 * K28's figures as look cases (k27bCases.ts `caseOf`), for check-py.mjs, check-tex.mjs and the unit tests: BL820, the
 * ADC's transition levels in narrow figures with the limits where the line's name would stand (a corner left free, and
 * none), alone, under a title and in a stack. BL821: the two ADC charts combined by hand at the page's codes (figCodes.ts),
 * each with its own on an axis of its own and both on one. BL810: notes lying on data marks.
 * Test support only: never imported by the page.
 */
import type { AdcChartKind } from '../chart/adc';
import { newFigure, type ExportFigure, type SourceRef } from '../exportTab/doc';
import { combineFigures } from '../exportTab/parts';
import { rangeView } from '../chart/adcRange';
import { chartKey, pushView, type Views } from '../plot/view';
import type { ExportPresetId } from '../../plotter/exportPresets';
import { caseOf, PLAIN, stackOf } from './k27bCases';
import { followCodes, type CodesAdc } from './figCodes';
import type { InlNote } from '../plot/annotate';
import { ADC_LIMITS, adcCaseInput, caseAdc, caseRange } from './k23Cases';
import type { LookCase, LookVariant } from './lookCases';
import type { FigureInput } from './pyspec/index';
import { stackPage } from './stack';

/** DNL ranges: the limit through both top corners with the lower ones free or not, and room for the name as fitted. */
export const DNL_VIEWS = { low: [-1.4, 0.58], none: [-0.58, 0.58] } as const;
const viewOf = (id: string, y: readonly [number, number]): ExportFigure['view'] => ({ panels: { [id]: { y } } }) as unknown as ExportFigure['view'];
const TITLED: LookVariant = { ...PLAIN, title: 'A title over the chart' };

/** The page's ADC log `A` for figCodes.ts, and its charts' views at codes (null: all). */
export const caseLogs = (): CodesAdc[] => [{ id: 'A', result: caseAdc(), line: 'terminal', k: 1.96, limits: ADC_LIMITS.number }];
export function casePage(hist: readonly [number, number] | null, trans: readonly [number, number] | null): Views {
  let v: Views = {};
  for (const [k, c] of [['hist', hist], ['trans', trans]] as const) if (c) v = pushView(v, chartKey(`adc-${k}`, 'A'), rangeView(k, adcCaseInput(k).data, c[0], c[1]));
  return v;
}
const A: SourceRef = { kind: 'adc', id: 'A', name: 'A', sha256: null } as SourceRef;
/** The code histogram over the transition levels, combined by hand (`shared`: on one x axis). */
export const caseCombined = (shared: boolean, a: Partial<ExportFigure> = {}, b: Partial<ExportFigure> = {}): ExportFigure =>
  newFigure('f3', 'combined', A, 'x', combineFigures(newFigure('f1', 'adc-hist', A, 'h', a), newFigure('f2', 'adc-trans', A, 't', b), 'x', shared));

/** BL810: a text box and a code marker's label on the INL's marks, an arrow's tip among them. */
const NOTES: readonly InlNote[] = [
  { id: 'n1', kind: 'textbox', subplot: 'inl', x: 63, y: 0.12, text: 'a note on\nthe marks' },
  { id: 'n2', kind: 'marker', subplot: 'inl', trace: 'inl', code: 80 },
  { id: 'n3', kind: 'arrow', subplot: 'inl', x: 72, y: 0, x2: 74, y2: 0.4, text: 'tip' },
] as unknown as InlNote[];
const noted = (c: LookCase): LookCase => ({ ...c, extra: { ...c.extra, notes: NOTES, label: (code) => `Code ${code}` } });

let cases: LookCase[] | null = null;
export function k28Cases(): LookCase[] {
  if (cases) return cases;
  const fi: FigureInput = { family: 'adc', input: adcCaseInput('trans', ADC_LIMITS.number) };
  const own = { width: 640, height: 320 };
  const one = (name: string, y: readonly [number, number], v: LookVariant, preset: ExportPresetId) => caseOf(`k28-${name}`, 'adc-trans', fi, own, v, preset, undefined, viewOf('dnl', y));
  const part = (kind: AdcChartKind) => ({ id: kind, letter: kind === 'hist' ? 'a' : 'b', share: kind === 'hist' ? 1 : 1.6, ...(kind === 'trans' ? { first: 'dnl' } : {}), make: (w: number, h: number): FigureInput => ({ family: 'adc', input: adcCaseInput(kind, ADC_LIMITS.number, w, h) }) });
  const both = stackOf('adc-hist-trans', [part('hist'), part('trans')]);
  const size = { width: both.input.width, height: both.input.height };
  const marks = (preset: ExportPresetId) => noted(caseOf('k28-note', 'adc-trans', fi, own, PLAIN, preset, undefined, caseRange('trans', 60, 90)));
  const hand = (shared: boolean) => stackOf('combined', [{ ...part('hist'), id: 'a' }, { ...part('trans'), id: 'b' }], shared, true);
  const follow = (shared: boolean) => followCodes(caseCombined(shared), caseLogs(), casePage([60, 90], [120, 160])).view;
  return (cases = [
    marks('screen'), marks('ieee-single'),
    caseOf('k28-hand-apart', 'combined', hand(false), size, PLAIN, 'screen', (s) => stackPage(s, 2.6), follow(false)),
    caseOf('k28-hand-shared', 'combined', hand(true), size, PLAIN, 'ieee-single', (s) => stackPage(s, 2.6), follow(true)),
    one('low', DNL_VIEWS.low, PLAIN, 'ieee-single'), one('over', DNL_VIEWS.none, PLAIN, 'ieee-single'), one('over', DNL_VIEWS.none, PLAIN, 'screen'),
    one('over-title', DNL_VIEWS.none, TITLED, 'ieee-single'),
    caseOf('k28-over-stack', 'adc-hist-trans', both, size, PLAIN, 'ieee-single', (s) => stackPage(s, 2.6), viewOf('trans-dnl', DNL_VIEWS.none)),
  ]);
}
