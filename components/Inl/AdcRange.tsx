/**
 * K22 (BL406): the codes an ADC chart shows, typed: a menu in the chart's strip whose button names the codes in view
 * ("Codes 60–90" while zoomed), with the first and last code, Show and All codes. Setting it is one step of the chart's
 * zoom (Back, Forward, Fit, the session), as dragging on the chart is; the value axes fit the codes shown.
 */
import { useId, useState } from 'react';
import { codesOfView, goodRange, rangeView } from '../../lib/inl/chart/adcRange';
import type { AdcChartData, AdcChartKind } from '../../lib/inl/chart/adc';
import type { ChartView } from '../../lib/inl/plot/frame';
import { useI18n } from '../../lib/ui/i18n';
import ToolbarMenu, { useCloseMenu } from '../Plotter/ToolbarMenu';
import { changeView } from './plotViews';
import rs from '../../styles/InlResults.module.css';
import s from '../../styles/InlSettings.module.css';

interface Props {
  /** The chart's view key. */
  chart: string;
  kind: AdcChartKind;
  data: AdcChartData;
  view: ChartView;
}

function Form({ chart, kind, data, shown }: Omit<Props, 'view'> & { shown: [number, number] }) {
  const { t } = useI18n();
  const close = useCloseMenu();
  const id = useId();
  const [text, setText] = useState([String(shown[0]), String(shown[1])]);
  const [bad, setBad] = useState(false);
  const lo = data.codeMin;
  const hi = data.codeMin + data.m - 1;
  const go = (a: number, b: number) => {
    changeView(chart, rangeView(kind, data, a, b));
    close();
  };
  const set = () => {
    const [a, b] = text.map((q) => (q.trim() ? Number(q.trim().replace(/−/g, '-')) : NaN));
    if (goodRange(data, a, b)) go(a, b);
    else setBad(true);
  };
  return (
    <form
      className={`${rs.showPop} ${rs.rangeForm}`}
      onSubmit={(e) => {
        e.preventDefault();
        set();
      }}
    >
      {(['from', 'to'] as const).map((k, i) => (
        <label key={k} className={rs.chartField}>
          <span>{t(`inl.adc.range.${k}`)}</span>
          <input className={s.input} inputMode="numeric" value={text[i]} aria-invalid={bad || undefined} aria-describedby={bad ? id : undefined} data-testid={`inl-adc-range-${k}`} onFocus={(e) => e.target.select()}
            onChange={(e) => {
              setText(text.map((q, j) => (j === i ? e.target.value : q)));
              setBad(false);
            }} />
        </label>
      ))}
      {bad && <p className={s.bad} id={id} role="alert" data-testid="inl-adc-range-bad">{t('inl.adc.range.bad', { a: lo, b: hi })}</p>}
      <span className={rs.rangeFoot}>
        <button type="submit" className={s.back} data-testid="inl-adc-range-set">{t('inl.adc.range.set')}</button>
        <button type="button" className={s.back} onClick={() => go(lo, hi)} data-testid="inl-adc-range-all">{t('inl.adc.range.all')}</button>
      </span>
    </form>
  );
}

export default function AdcRange({ chart, kind, data, view }: Props) {
  const { t } = useI18n();
  const all: [number, number] = [data.codeMin, data.codeMin + data.m - 1];
  const shown = codesOfView(kind, data, view);
  const cut = !shown || shown[0] !== all[0] || shown[1] !== all[1];
  return (
    <span className={rs.stripItem}>
      <ToolbarMenu label={t('inl.adc.range.tip')} text={cut && shown ? t('inl.adc.range.of', { a: shown[0], b: shown[1] }) : t('inl.adc.range.btn')} testId="inl-adc-range" kind="dialog" value={(shown ?? all).join('-')} active={cut} className={cut ? rs.menuOn : undefined}>
        <Form chart={chart} kind={kind} data={data} shown={shown ?? all} />
      </ToolbarMenu>
    </span>
  );
}
