/**
 * P6b-1 (D55): one door to every chart family's figure spec, for the export dialog (P6c) and the checks: a chart's
 * input tagged with its family (`FigureInput`), `figureSpec` building its `PyFigure` and `figureField` reading back
 * an input array a series' `src` names.
 */
import type { AdcChartInput } from '../../chart/adc';
import type { AllanInput, BitsInput } from '../../chart/arch';
import type { CompareInput } from '../../chart/compare';
import type { AuxInput, DriftModelInput } from '../../chart/driftfit';
import type { OverviewInput } from '../../chart/overview';
import type { ResultsInput } from '../../chart/results';
import { adcField, adcSpec } from './adc';
import { ratioFigure } from './ratio';
import { withLook, withSpot, type PyExtras } from './common';
import { compareField, compareSpec } from './compare';
import { allanField, allanSpec, auxField, auxSpec, bitsField, bitsSpec, driftModelField, driftModelSpec } from './more';
import { resultsField, resultsSpec } from './results';
import { settlingField, settlingSpec, type SettlingFigureInput } from './settling';
import { sweepField, sweepSpec } from './sweep';
import { stackField, stackSpec, type StackInput } from '../stack';
import type { PyFigure } from './types';

/** A chart's input with its family. */
export type FigureInput =
  | { family: 'results'; input: ResultsInput }
  | { family: 'adc'; input: AdcChartInput }
  | { family: 'compare'; input: CompareInput }
  | { family: 'bits'; input: BitsInput }
  | { family: 'allan'; input: AllanInput }
  | { family: 'drift-model'; input: DriftModelInput }
  | { family: 'aux'; input: AuxInput }
  | { family: 'sweep'; input: OverviewInput }
  | { family: 'settling'; input: SettlingFigureInput }
  /** K19a (BL488): charts stacked as (a), (b), … (stack.ts). */
  | { family: 'stack'; input: StackInput };

export type FigureFamily = FigureInput['family'];

/** The figure of a chart, with the Export tab's look of its input (E3, common.ts `withLook`). */
export function figureSpec(k: FigureInput, extra: PyExtras = {}): PyFigure {
  const own = familySpec(k, extra);
  return withSpot(withLook('ratio' in k.input && k.input.ratio ? ratioFigure(own) : own, k.input), extra.spot);
}

function familySpec(k: FigureInput, extra: PyExtras): PyFigure {
  switch (k.family) {
    case 'results':
      return resultsSpec(k.input, extra);
    case 'adc':
      return adcSpec(k.input, extra);
    case 'compare':
      return compareSpec(k.input, extra);
    case 'bits':
      return bitsSpec(k.input, extra);
    case 'allan':
      return allanSpec(k.input, extra);
    case 'drift-model':
      return driftModelSpec(k.input, extra);
    case 'aux':
      return auxSpec(k.input, extra);
    case 'sweep':
      return sweepSpec(k.input, extra);
    case 'settling':
      return settlingSpec(k.input, extra);
    case 'stack':
      return stackSpec(k.input, extra, (fi) => figureSpec(fi, { noLegend: true }));
  }
}

/** The input array a series' `src` field names. */
export function figureField(k: FigureInput, name: string): ArrayLike<number> {
  switch (k.family) {
    case 'results':
      return resultsField(k.input, name);
    case 'adc':
      return adcField(k.input, name);
    case 'compare':
      return compareField(k.input, name);
    case 'bits':
      return bitsField(k.input, name);
    case 'allan':
      return allanField(k.input, name);
    case 'drift-model':
      return driftModelField(k.input, name);
    case 'aux':
      return auxField(k.input, name);
    case 'sweep':
      return sweepField(k.input, name);
    case 'settling':
      return settlingField(k.input, name);
    case 'stack':
      return stackField(k.input, name, figureField);
  }
}
