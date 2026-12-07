import { useRef } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import { countText } from '../../lib/plotter/sendFft';
import styles from '../../styles/Plotter.module.css';
import s from '../../styles/PlotterSend.module.css';
import PlSelect from './PlSelect';
import { useDialogFocus } from './useDialogFocus';
import type { SendFft } from './useSendFft';
import '../../lib/ui/i18nRegister/plotterSend';

/**
 * Send to FFT's small popover (O1 item 5): shown when the choice is not obvious (several traces shown, or a zoomed
 * view). The visitor picks the trace (the active one first) and the X range (in view or the whole trace, the last
 * pick kept for the session) and sees what is sent: samples, rate and the range's ends, as the core plans it.
 */
export default function SendFftPopover({ send }: { send: SendFft }) {
  const { t } = useI18n();
  const ref = useRef<HTMLDivElement>(null);
  useDialogFocus(send.open, ref, send.close);
  if (!send.open) return null;
  const { plan, params } = send;
  return (
    <div ref={ref} className={s.pop} role="dialog" aria-modal="false" aria-labelledby="plotter-send-title" data-testid="plotter-send-pop">
      <div id="plotter-send-title" className={s.title}>{t('plotter.send.title')}</div>
      <label className={s.field}>
        <span className={s.label}>{t('plotter.send.trace')}</span>
        <PlSelect
          value={send.trace?.config.id ?? ''}
          options={send.candidates.map((tr) => [tr.config.id, tr.config.label] as const)}
          onChange={(v) => send.setPickTrace(v)}
          testId="plotter-send-trace"
          ariaLabel={t('plotter.send.trace')}
        />
      </label>
      {send.zoomed && (
        <div className={s.field} role="radiogroup" aria-label={t('plotter.send.range')}>
          <span className={s.label}>{t('plotter.send.range')}</span>
          {(['view', 'all'] as const).map((r) => (
            <label key={r} className={s.radio}>
              <input type="radio" name="plotter-send-range" value={r} checked={send.range === r} onChange={() => send.setPickRange(r)} data-testid={`plotter-send-range-${r}`} />
              {t(r === 'view' ? 'plotter.send.rangeView' : 'plotter.send.rangeAll')}
            </label>
          ))}
        </div>
      )}
      <div className={s.summary} data-testid="plotter-send-summary" data-ready={send.planReady ? '1' : '0'}>
        {plan ? t('plotter.send.summary', params) : t('plotter.send.counting')}
        {plan?.resampled && <span className={s.note}> {t('plotter.send.resampled', { n: countText(plan.inRange) })}</span>}
      </div>
      <div className={s.actions}>
        <button type="button" className={styles.toolBtn} onClick={send.close} data-testid="plotter-send-cancel">{t('plotter.send.cancel')}</button>
        <button type="button" className={`${styles.toolBtn} ${styles.toolBtnPrimary}`} onClick={send.confirm} disabled={!send.trace} data-autofocus data-testid="plotter-send-go">{t('plotter.send.send')}</button>
      </div>
    </div>
  );
}
