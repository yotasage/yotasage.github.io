import { useEffect, useRef } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import { countText, rateText, sendSummaryParams, type SendRange } from '../../lib/plotter/sendFft';
import { formatEng } from '../../lib/plotter/types';
import { runName, shownRuns } from '../../lib/plotter/sweepView';
import styles from '../../styles/Plotter.module.css';
import s from '../../styles/PlotterSend.module.css';
import PlSelect from './PlSelect';
import { IconX } from './PlotterIcons';
import { useDialogFocus } from './useDialogFocus';
import { WaitBusy } from './JobBusy';
import type { SendFft, SendMulti } from './useSendFft';
import { guessDiffPair } from '../../lib/waveforms/diffPair';
import '../../lib/ui/i18nRegister/plotterSend';

const RANGES: readonly SendRange[] = ['view', 'all', 'ab', 'typed'];
const RANGE_LABEL = {
  view: 'plotter.send.rangeView',
  all: 'plotter.send.rangeAll',
  ab: 'plotter.send.rangeAb',
  typed: 'plotter.send.rangeTyped',
} as const;
type Key = Parameters<ReturnType<typeof useI18n>['t']>[0];
const MODES: readonly SendMulti['mode'][] = ['one', 'several', 'pair'];
const MODE_LABEL = { one: 'plotter.send.modeOne', several: 'plotter.send.modeSeveral', pair: 'plotter.send.modePair' } as const;
/** O1e: "Replace the previous" is kept for the session. */
const REPLACE_KEY = 'ys.plotter.sendFft.replace.v1';
/** Runs listed (a family of more can hide some of its runs to reach the rest). */
const MAX_RUNS = 1000;
const store = () => {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
};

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
  const { setMulti } = send;
  useEffect(() => {
    let v = false;
    try {
      v = store()?.getItem(REPLACE_KEY) === '1';
    } catch {
      v = false;
    }
    setMulti((m) => (m.replace === v ? m : { ...m, replace: v }));
  }, [setMulti]);
  if (!send.open) return null;
  const { draft, checked, plan, basePlan, xUnit, edit } = send;
  const fmt = formatEng;
  const { family } = send;
  const famRuns = family?.sweep ? shownRuns(family.sweep, family.config.sweepView) : [];
  const params = sendSummaryParams(send.trace?.config.label ?? '', plan, xUnit, fmt);
  const factor = plan && plan.reduction.kind !== 'none' ? plan.reduction.factor : 1;
  const avg = basePlan ? rateText(basePlan.avgRate, xUnit, fmt) : '–';
  const low = !!(basePlan && plan && basePlan.resampled && plan.rate * factor < basePlan.avgRate * (1 - 1e-9));
  const { multi } = send;
  const ids = send.candidates.map((tr) => tr.config.id);
  const label = (id: string) => send.candidates.find((tr) => tr.config.id === id)?.config.label ?? id;
  // A mode's starting traces: several, the trace shown and the next one; a pair, P and N guessed from the names.
  const setMode = (mode: SendMulti['mode']) => {
    const cur = send.trace?.config.id ?? ids[0];
    let next: string[] = [];
    if (mode === 'pair') {
      const g = guessDiffPair(send.candidates.map((tr) => tr.config.label));
      next = g ? [ids[g.p], ids[g.n]] : [];
    } else if (mode === 'several') next = ids.filter((id, k) => id === cur || ids[k - 1] === cur).slice(0, 2);
    setMulti({ ...multi, mode, ids: next });
  };
  const toggle = (id: string) => setMulti({ ...multi, ids: multi.ids.includes(id) ? multi.ids.filter((x) => x !== id) : ids.filter((x) => x === id || multi.ids.includes(x)) });
  const setPn = (k: 0 | 1, id: string) => setMulti({ ...multi, ids: k === 0 ? [id, multi.ids[1] ?? id] : [multi.ids[0] ?? id, id] });
  const cols = plan?.columns ?? 1;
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
            {send.candidates.length > 1 && (
              <fieldset className={s.field}>
                <legend className={s.label}>{t('plotter.send.what')}</legend>
                {MODES.map((m) => (
                  <label key={m} className={s.radio}>
                    <input type="radio" name="plotter-send-mode" value={m} checked={multi.mode === m} onChange={() => setMode(m)} data-testid={`plotter-send-mode-${m}`} />
                    {t(MODE_LABEL[m])}
                  </label>
                ))}
              </fieldset>
            )}
            {multi.mode === 'one' && (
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
            )}
            {multi.mode === 'several' && (
              <fieldset className={s.field} data-testid="plotter-send-traces">
                <legend className={s.label}>{t('plotter.send.traces')}</legend>
                {ids.map((id) => (
                  <label key={id} className={s.radio}>
                    <input type="checkbox" checked={multi.ids.includes(id)} onChange={() => toggle(id)} data-testid={`plotter-send-col-${label(id)}`} />
                    {label(id)}
                  </label>
                ))}
              </fieldset>
            )}
            {multi.mode === 'pair' && (
              <div className={s.pair}>
                {([0, 1] as const).map((k) => (
                  <label key={k} className={s.inline}>
                    <span>{t(k === 0 ? 'plotter.send.p' : 'plotter.send.n')}</span>
                    <PlSelect
                      value={multi.ids[k] ?? ''}
                      options={send.candidates.map((tr) => [tr.config.id, tr.config.label] as const)}
                      onChange={(v) => setPn(k, v)}
                      testId={k === 0 ? 'plotter-send-p' : 'plotter-send-n'}
                      ariaLabel={t(k === 0 ? 'plotter.send.p' : 'plotter.send.n')}
                    />
                  </label>
                ))}
              </div>
            )}
            {multi.mode === 'pair' && !send.multiOk && err('plotter.send.errPair')}
            {family?.sweep && send.run !== undefined && (
              <label className={s.field}>
                <span className={s.label}>{t('plotter.send.run')}</span>
                <PlSelect
                  value={send.run}
                  options={(famRuns.length > 0 ? famRuns : [send.run]).slice(0, MAX_RUNS).map((k) => [k, runName(family.sweep!, k)] as const)}
                  onChange={(k) => send.setRun(family.config.datasetId, k)}
                  testId="plotter-send-run"
                  ariaLabel={t('plotter.send.run')}
                />
                <span className={s.note}>{t('plotter.send.runNote', { n: String(family.sweep.runs.length) })}</span>
                {!send.runsAgree && err('plotter.send.errRuns')}
              </label>
            )}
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
              <div>{plan ? t('plotter.send.summary', params) : send.runsAgree ? t('plotter.send.counting') : '–'}</div>
              {plan && (
                <div className={s.note}>
                  {t('plotter.send.summaryMore', { duration: fmt(plan.to - plan.from, xUnit), size: fmt(plan.bytes, 'B') })}
                  {plan.resampled && ` · ${t('plotter.send.resampled', { n: countText(plan.inRange) })}`}
                </div>
              )}
              {plan && cols > 1 && (
                <div className={s.note} data-testid="plotter-send-columns" data-columns={cols} data-mapped={plan.mapped ?? 0}>
                  {t('plotter.send.columns', { n: String(cols), first: send.trace?.config.label ?? '' })}
                  {(plan.mapped ?? 0) > 0 && ` ${t(plan.filtered ? 'plotter.send.mappedFiltered' : 'plotter.send.mapped', { n: String(plan.mapped) })}`}
                  {multi.mode === 'pair' && ` ${t('plotter.send.pairNote', { p: label(multi.ids[0] ?? ''), n: label(multi.ids[1] ?? '') })}`}
                </div>
              )}
            </div>
            <label className={s.radio}>
              <input
                type="checkbox"
                checked={multi.replace}
                onChange={(e) => {
                  const v = e.target.checked;
                  setMulti({ ...multi, replace: v });
                  try {
                    store()?.setItem(REPLACE_KEY, v ? '1' : '0');
                  } catch {
                    /* kept for this dialog only */
                  }
                }}
                data-testid="plotter-send-replace"
              />
              {t('plotter.send.replace')}
              <span className={s.note}> ({t('plotter.send.replaceHint')})</span>
            </label>
          </div>
          {/* O3c: the send being prepared ("Preparing C3 for the FFT tool (10 M samples)", share, time left, Cancel), then
              "Sending to the open FFT tab…"; a cancelled send says so here. */}
          {send.sending && <WaitBusy kind="sendFft sendFftTab sendFftOpen" testId="plotter-send-busy" cancel />}
          {send.sendCancelled && !send.sending && (
            <div className={s.note} role="status" data-testid="plotter-send-cancelled">
              {t('plotter.send.cancelled')}
            </div>
          )}
          <div className={styles.modalFooter}>
            <button type="button" className={styles.toolBtn} onClick={send.close} data-testid="plotter-send-cancel">{t('plotter.send.cancel')}</button>
            <button type="submit" className={`${styles.toolBtn} ${styles.toolBtnPrimary}`} disabled={!send.trace || !checked.ok || !send.multiOk || !send.runsAgree || send.sending} data-autofocus data-testid="plotter-send-go">{t('plotter.send.send')}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
