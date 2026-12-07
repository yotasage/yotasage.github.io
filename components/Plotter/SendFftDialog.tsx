import { useRef } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import { countText, rateText, sendSummaryParams, type SendRange } from '../../lib/plotter/sendFft';
import { formatEng } from '../../lib/plotter/types';
import styles from '../../styles/Plotter.module.css';
import s from '../../styles/PlotterSend.module.css';
import PlSelect from './PlSelect';
import { IconX } from './PlotterIcons';
import { useDialogFocus } from './useDialogFocus';
import type { SendFft } from './useSendFft';
import '../../lib/ui/i18nRegister/plotterSend';

const RANGES: readonly SendRange[] = ['view', 'all', 'ab', 'typed'];
const RANGE_LABEL = {
  view: 'plotter.send.rangeView',
  all: 'plotter.send.rangeAll',
  ab: 'plotter.send.rangeAb',
  typed: 'plotter.send.rangeTyped',
} as const;
type Key = Parameters<ReturnType<typeof useI18n>['t']>[0];

/**
 * Advanced Send to FFT (O1 item 8; it replaced O1b's popover): the trace (visible analog traces), the X range (in
 * view, whole trace, between cursors A and B when both are placed, or typed start and end with SI prefixes), every
 * sample or reduced to N by decimation (the factor, count and rate shown), the rate of the uniform grid for samples
 * that are not evenly spaced (empty: their average rate), and a live summary from the core's `sendPlan`. Enter or
 * Send sends and keeps the choices for the session; Escape, Cancel or a click outside closes it.
 */
export default function SendFftDialog({ send }: { send: SendFft }) {
  const { t } = useI18n();
  const ref = useRef<HTMLDivElement>(null);
  useDialogFocus(send.open, ref, send.close);
  if (!send.open) return null;
  const { draft, checked, plan, basePlan, xUnit, edit } = send;
  const fmt = formatEng;
  const params = sendSummaryParams(send.trace?.config.label ?? '', plan, xUnit, fmt);
  const factor = plan && plan.reduction.kind !== 'none' ? plan.reduction.factor : 1;
  const avg = basePlan ? rateText(basePlan.avgRate, xUnit, fmt) : '–';
  const low = !!(basePlan && plan && basePlan.resampled && plan.rate * factor < basePlan.avgRate * (1 - 1e-9));
  const err = (k?: string) => (k ? <div className={s.error} role="alert">{t(k as Key)}</div> : null);
  return (
    <div
      className={styles.modalBackdrop}
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) send.close();
      }}
    >
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby="plotter-send-title" tabIndex={-1} className={`${styles.modalDialog} ${s.dialog}`} data-testid="plotter-send-modal">
        <div className={styles.modalHeader}>
          <div>
            <h2 className={styles.modalTitle} id="plotter-send-title">{t('plotter.send.title')}</h2>
            <p className={styles.modalSubtitle}>{t('plotter.send.subtitle')}</p>
          </div>
          <button type="button" className={styles.iconBtn} aria-label={t('plotter.sheet.close')} onClick={send.close}>
            <IconX size={16} />
          </button>
        </div>
        <form
          className={s.form}
          onSubmit={(e) => {
            e.preventDefault();
            send.confirm();
          }}
        >
          <div className={s.body}>
            <label className={s.field}>
              <span className={s.label}>{t('plotter.send.trace')}</span>
              <PlSelect
                value={send.trace?.config.id ?? ''}
                options={send.candidates.map((tr) => [tr.config.id, tr.config.label] as const)}
                onChange={(v) => send.setTraceId(v)}
                testId="plotter-send-trace"
                ariaLabel={t('plotter.send.trace')}
              />
            </label>
            <fieldset className={s.field}>
              <legend className={s.label}>{t('plotter.send.range')}</legend>
              {RANGES.map((r) => (
                <label key={r} className={s.radio} data-disabled={r === 'ab' && !send.hasAb ? '' : undefined}>
                  <input type="radio" name="plotter-send-range" value={r} checked={draft.range === r} disabled={r === 'ab' && !send.hasAb} onChange={() => edit({ range: r })} data-testid={`plotter-send-range-${r}`} />
                  {t(RANGE_LABEL[r])}
                  {r === 'ab' && !send.hasAb && <span className={s.note}> ({t('plotter.send.abNone')})</span>}
                </label>
              ))}
              {draft.range === 'typed' && (
                <div className={s.pair}>
                  <label className={s.inline}>
                    <span>{t('plotter.send.from')}</span>
                    <input type="text" className={`${styles.input} ${styles.inputMono}`} value={draft.from} onChange={(e) => edit({ from: e.target.value })} placeholder={xUnit} spellCheck={false} autoComplete="off" data-testid="plotter-send-from" />
                  </label>
                  <label className={s.inline}>
                    <span>{t('plotter.send.to')}</span>
                    <input type="text" className={`${styles.input} ${styles.inputMono}`} value={draft.to} onChange={(e) => edit({ to: e.target.value })} placeholder={xUnit} spellCheck={false} autoComplete="off" data-testid="plotter-send-to" />
                  </label>
                </div>
              )}
              {draft.range === 'typed' || draft.range === 'ab' ? err(checked.errors.range) : null}
            </fieldset>
            <fieldset className={s.field}>
              <legend className={s.label}>{t('plotter.send.samples')}</legend>
              <label className={s.radio}>
                <input type="radio" name="plotter-send-reduce" checked={!draft.reduce} onChange={() => edit({ reduce: false })} data-testid="plotter-send-keep" />
                {t('plotter.send.keepAll')}
              </label>
              <label className={s.radio}>
                <input type="radio" name="plotter-send-reduce" checked={draft.reduce} onChange={() => edit({ reduce: true })} data-testid="plotter-send-reduce" />
                {t('plotter.send.reduce')}
              </label>
              {draft.reduce && (
                <>
                  <div className={s.pair}>
                    <input type="text" inputMode="numeric" className={`${styles.input} ${styles.inputMono} ${s.count}`} value={draft.reduceTo} onChange={(e) => edit({ reduceTo: e.target.value })} aria-label={t('plotter.send.reduce')} spellCheck={false} autoComplete="off" data-testid="plotter-send-reduce-n" />
                    <span className={s.note}>{t('plotter.send.reduceHow')}</span>
                  </div>
                  {err(checked.errors.reduce)}
                  {plan && factor > 1 && (
                    <div className={s.note} data-testid="plotter-send-factor">
                      {t('plotter.send.factor', { factor: String(factor), n: countText(basePlan?.sent ?? plan.inRange) })}
                    </div>
                  )}
                </>
              )}
            </fieldset>
            {basePlan?.resampled && (
              <label className={s.field}>
                <span className={s.label}>{t('plotter.send.rate')}</span>
                <input type="text" className={`${styles.input} ${styles.inputMono}`} value={draft.rate} onChange={(e) => edit({ rate: e.target.value })} placeholder={avg} spellCheck={false} autoComplete="off" data-testid="plotter-send-rate" />
                <span className={s.note}>{t('plotter.send.rateHint', { rate: avg })}</span>
                {low && <span className={s.warn}>{t('plotter.send.rateLow')}</span>}
                {err(checked.errors.rate)}
              </label>
            )}
            <div
              className={s.summary}
              data-testid="plotter-send-summary"
              data-ready={send.planReady && plan ? '1' : '0'}
              data-sent={plan?.sent ?? ''}
              data-factor={factor}
              data-rate={plan ? plan.rate : ''}
              aria-live="polite"
            >
              <div>{plan ? t('plotter.send.summary', params) : t('plotter.send.counting')}</div>
              {plan && (
                <div className={s.note}>
                  {t('plotter.send.summaryMore', { duration: fmt(plan.to - plan.from, xUnit), size: fmt(plan.bytes, 'B') })}
                  {plan.resampled && ` · ${t('plotter.send.resampled', { n: countText(plan.inRange) })}`}
                </div>
              )}
            </div>
          </div>
          <div className={styles.modalFooter}>
            <button type="button" className={styles.toolBtn} onClick={send.close} data-testid="plotter-send-cancel">{t('plotter.send.cancel')}</button>
            <button type="submit" className={`${styles.toolBtn} ${styles.toolBtnPrimary}`} disabled={!send.trace || !checked.ok} data-autofocus data-testid="plotter-send-go">{t('plotter.send.send')}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
