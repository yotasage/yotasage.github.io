/**
 * L11b, L11c (split from adcView.ts in V6d, B-JS): the file stem of an ADC chart: `<log>_code_histogram` or
 * `<log>_transition_levels`. K28: the chart as the report draws it is in adcReport.ts, the report's only.
 */
import type { AdcChartKind } from '../../lib/inl/chart/adc';
import type { AdcShown } from './adcView';

export const adcFigureName = (a: AdcShown, kind: AdcChartKind): string => `${a.name}_${kind === 'hist' ? 'code_histogram' : 'transition_levels'}`;
