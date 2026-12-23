/**
 * K22 (BL406), K28 (BL715): the codes a chart shows, typed: a menu in the chart's strip whose button names the codes in
 * view ("Codes 60–90" while zoomed), with the first and last code, Show and All codes. Setting it is one step of the
 * chart's zoom (Back, Forward, Fit, the session), as dragging on the chart is. The ADC charts' is AdcRange.tsx, the DAC
 * charts' DacRange.tsx; they know the codes and make the view.
 */
import { useId, useState } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import ToolbarMenu, { useCloseMenu } from '../Plotter/ToolbarMenu';
import rs from '../../styles/InlResults.module.css';
import s from '../../styles/InlSettings.module.css';

interface Props {
  /** Every code the chart has: the first and the last. */
  all: readonly [number, number];
  /** Those in view (null: none). */
  shown: readonly [number, number] | null;
  /** Shows codes a to b (whole codes of `all`, a below b). */
  onCodes(a: number, b: number): void;
  testId: string;
}

function Form({ all, shown, onCodes, testId }: Omit<Props, 'shown'> & { shown: readonly [number, number] }) {
  const { t } = useI18n();
  const close = useCloseMenu();
  const id = useId();
  const [text, setText] = useState([String(shown[0]), String(shown[1])]);
  const [bad, setBad] = useState(false);
  const go = (a: number, b: number) => {
    onCodes(a, b);
    close();
  };
  const set = () => {
    const [a, b] = text.map((q) => (q.trim() ? Number(q.trim().replace(/−/g, '-')) : NaN));
    if (Number.isInteger(a) && Number.isInteger(b) && a >= all[0] && b <= all[1] && a < b) go(a, b);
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
          <input className={s.input} inputMode="numeric" value={text[i]} aria-invalid={bad || undefined} aria-describedby={bad ? id : undefined} data-testid={`${testId}-${k}`} onFocus={(e) => e.target.select()}
            onChange={(e) => {
              setText(text.map((q, j) => (j === i ? e.target.value : q)));
              setBad(false);
            }} />
        </label>
      ))}
      {bad && <p className={s.bad} id={id} role="alert" data-testid={`${testId}-bad`}>{t('inl.adc.range.bad', { a: all[0], b: all[1] })}</p>}
      <span className={rs.rangeFoot}>
        <button type="submit" className={s.back} data-testid={`${testId}-set`}>{t('inl.adc.range.set')}</button>
        <button type="button" className={s.back} onClick={() => go(all[0], all[1])} data-testid={`${testId}-all`}>{t('inl.adc.range.all')}</button>
      </span>
    </form>
  );
}

export default function CodeRange({ all, shown, onCodes, testId }: Props) {
  const { t } = useI18n();
  const cut = !shown || shown[0] !== all[0] || shown[1] !== all[1];
  return (
    <span className={rs.stripItem}>
      <ToolbarMenu label={t('inl.adc.range.tip')} text={cut && shown ? t('inl.adc.range.of', { a: shown[0], b: shown[1] }) : t('inl.adc.range.btn')} testId={testId} kind="dialog" value={(shown ?? all).join('-')} active={cut} className={cut ? rs.menuOn : undefined}>
        <Form all={all} shown={shown ?? all} onCodes={onCodes} testId={testId} />
      </ToolbarMenu>
    </span>
  );
}
