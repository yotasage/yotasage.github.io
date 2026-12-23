/** K22 (BL406): the codes an ADC chart shows, typed (CodeRange.tsx); the value axes fit the codes shown. */
import { codesOfView, rangeView } from '../../lib/inl/chart/adcRange';
import type { AdcChartData, AdcChartKind } from '../../lib/inl/chart/adc';
import type { ChartView } from '../../lib/inl/plot/frame';
import CodeRange from './CodeRange';
import { changeView } from './plotViews';

interface Props {
  /** The chart's view key. */
  chart: string;
  kind: AdcChartKind;
  data: AdcChartData;
  view: ChartView;
}

export default function AdcRange({ chart, kind, data, view }: Props) {
  return <CodeRange all={[data.codeMin, data.codeMin + data.m - 1]} shown={codesOfView(kind, data, view)} onCodes={(a, b) => changeView(chart, rangeView(kind, data, a, b))} testId="inl-adc-range" />;
}
