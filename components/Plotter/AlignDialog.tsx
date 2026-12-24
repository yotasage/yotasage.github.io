/**
 * N4b, ux.md §8: "Align to…". The trace to move and the reference, the method (an edge: rising or falling, automatic
 * levels or a level with a band, every edge in the range (the median over the pairs, N4c) or the n-th edge or the first
 * after cursor A, the same or the nearest edge of the other trace, paired with the same or the opposite slope (chosen
 * by the engine while the visitor has not: opposite when the traces look inverted); or the cross-correlation over the view, A–B or the whole trace with a max lag), and a live
 * preview of the shift from the data core's `alignEdge` / `alignXcorr` job ("Moves C4 by −10.008 µs; ρ = 0.998"),
 * busy with progress, time left and Cancel while it runs. Apply sets the trace's X offset (one undo entry); a doubtful
 * result (low ρ, the peak at the lag limit) says why and asks "Apply anyway"; a failed one (no edge, too short) says
 * why and cannot be applied. After Apply: "Add difference" and "Reset alignment".
 */
import { besideLabel, measuredLabel } from '../../lib/plotter/sweepView';
import { useRef, useState } from 'react';
import type { AlignEdgeParams, AlignEdgeResult, AlignPairing } from '../../lib/plotter/alignEdge';
import type { EdgeThreshold } from '../../lib/plotter/edges';
import { formatEng } from '../../lib/plotter/types';
import type { AlignXcorrResult } from '../../lib/plotter/xcorr';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Plotter.module.css';
import s from '../../styles/PlotterSend.module.css';
import { JobCancelled, WaitBusy } from './JobBusy';
import PlSelect from './PlSelect';
import { IconX } from './PlotterIcons';
import SiNumberInput from './SiNumberInput';
import { useAnalysisRange } from './useAnalysisResults';
import { useDialogFocus } from './useDialogFocus';
import { jobSpec, useHostJobsProgress } from './useHostJob';
import type { PlotterController } from './usePlotterController';
import { waitWhatText } from './waitWords';
import '../../lib/ui/i18nRegister/plotterAlign';

type Method = 'edge' | 'xcorr';
type Range = 'view' | 'ab' | 'all';
interface Settings {
  refId: string | null;
  method: Method;
  edge: 'rising' | 'falling';
  level: 'auto' | 'set';
  levelV: number | null;
  band: number | null;
  pick: 'all' | 'nth' | 'after';
  nth: number;
  /** The slope pairing the visitor chose, for the pair `pairingKey` (trace|reference); another pair starts on auto. */
  pairing: AlignPairing;
  pairingKey: string | null;
  nearest: boolean;
  range: Range;
  maxLag: number | null;
}

/** The choices are kept for the session (module state, as the edge counter's). */
let kept: Settings = { refId: null, method: 'edge', edge: 'rising', level: 'auto', levelV: null, band: null, pick: 'all', nth: 1, pairing: 'same', pairingKey: null, nearest: false, range: 'view', maxLag: null };

/** Below this coefficient the shapes match poorly (xcorr.ts): the result is shown, but Apply asks again. */
const RHO_DOUBT = 0.5;

type Result = (AlignEdgeResult | AlignXcorrResult) & { xOffset?: number; sameAxis?: boolean; oneCapture?: boolean };

export default function AlignDialog({ c }: { c: PlotterController }) {
  const { t } = useI18n();
  const al = c.align;
  const ref = useRef<HTMLDivElement>(null);
  useDialogFocus(al.open, ref, al.close);
  const [st, setSt] = useState<Settings>(kept);
  const set = (patch: Partial<Settings>) => setSt((was) => (kept = { ...was, ...patch }));
  const { figure, cursors } = c.sess;
  const viewRange = useAnalysisRange(figure, cursors, 'visible');
  const abRange = useAnalysisRange(figure, cursors, 'cursors');
  const xUnit = c.primaryXUnit;

  const trace = al.candidates.find((x) => x.config.id === al.traceId) ?? null;
  const others = al.candidates.filter((x) => x !== trace);
  // The reference: the one chosen before, else one from another file, else any other trace.
  const refTrace = others.find((x) => x.config.id === st.refId) ?? others.find((x) => x.config.datasetId !== trace?.config.datasetId) ?? others[0] ?? null;
  const range = st.range === 'view' ? viewRange : st.range === 'ab' && cursors.enabled ? abRange : null;
  const abOff = st.range === 'ab' && !cursors.enabled;
  const afterOff = st.pick === 'after' && !cursors.enabled;
  const threshold: EdgeThreshold = st.level === 'set' && st.levelV !== null ? { kind: 'single', level: st.levelV, margin: Math.max(0, st.band ?? 0) } : { kind: 'auto' };
  const pairKey = `${trace?.config.id ?? ''}|${refTrace?.config.id ?? ''}`;
  const pairing: AlignPairing | 'auto' = st.pairingKey === pairKey ? st.pairing : 'auto';
  const edgeParams: AlignEdgeParams = {
    edge: st.edge,
    threshold,
    ...(st.pick === 'all' ? { all: true } : st.pick === 'after' ? { after: cursors.a } : { nth: Math.max(0, st.nth - 1) }),
    pairing,
    ...(st.nearest ? { match: 'nearest' as const } : {}),
  };
  const done = al.applied && trace && al.applied.traceId === trace.config.id && (trace.config.xOffset ?? 0) === al.applied.xOffset ? al.applied : null;
  const ready = !!trace && !!refTrace && !abOff && !(st.method === 'edge' && afterOff) && !done;
  const spec = ready
    ? jobSpec(c.plotHost, st.method === 'edge' ? 'alignEdge' : 'alignXcorr', trace, range, { ref: refTrace, params: st.method === 'edge' ? { align: edgeParams } : { xcorr: { maxLag: st.maxLag } } })
    : null;
  const job = useHostJobsProgress<Result>(c.plotHost, [spec]);
  if (!al.open) return null;

  const r = job.values[0];
  const state = job.states[0];
  const fmtX = (v: number | null | undefined) => (v === null || v === undefined || !Number.isFinite(v) ? '—' : formatEng(v, xUnit, 5));
  const name = trace ? measuredLabel(trace) : '';
  const refName = refTrace ? besideLabel(trace, refTrace) : '';
  const xc = r && 'coefficient' in r ? r : null;
  const ed = r && 'refTime' in r ? r : null;
  const shift = r?.shift ?? null;
  const reason = r?.reason ?? null;
  const warn =
    shift === null ? null
    : xc ? (xc.coefficient !== null && xc.coefficient < RHO_DOUBT ? 'lowRho' : xc.atLimit ? 'atLimit' : null)
    : ed && ed.pairing === 'same' && ed.inverted === true ? 'halfPeriod'
    : null;
  // The pairing shown: the visitor's, else the one the engine chose (opposite when the traces look inverted).
  const pairingShown = pairing !== 'auto' ? pairing : ed?.pairing ?? null;
  const fmtSpread = (v: number | null) => (v === null || !Number.isFinite(v) ? '—' : formatEng(v, xUnit, 2));
  const fmtDuty = (v: number | null) => (v === null || !Number.isFinite(v) ? '—' : `${v.toFixed(2)} %`);
  const canApply = !!r && shift !== null && Number.isFinite(shift) && r.xOffset !== undefined && !!trace && !!refTrace;
  const apply = () => {
    if (!canApply || !trace || !refTrace || r?.xOffset === undefined || shift === null) return;
    al.apply(trace.config.id, refTrace.config.id, r.xOffset, shift);
  };
  const radio = (group: string, value: string, checked: boolean, label: string, onChange: () => void, disabled = false, hint?: string) => (
    <label key={value} className={s.radio} data-disabled={disabled ? '' : undefined}>
      <input type="radio" name={`plotter-align-${group}`} checked={checked} disabled={disabled} onChange={onChange} data-testid={`plotter-align-${group}-${value}`} />
      {label}
      {hint && <span className={s.note}> ({hint})</span>}
    </label>
  );
  const traceOptions = (list: typeof others) => list.map((x) => [x.config.id, measuredLabel(x)] as const);
  const busyWhat = spec ? waitWhatText(t, spec.what) : '';

  return (
    <div className={styles.modalBackdrop} role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) al.close(); }}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby="plotter-align-title" tabIndex={-1} className={`${styles.modalDialog} ${s.dialog}`} data-testid="plotter-align-modal">
        <div className={styles.modalHeader}>
          <div>
            <h2 className={styles.modalTitle} id="plotter-align-title">{t('plotter.align.title')}</h2>
            <p className={styles.modalSubtitle}>{t('plotter.align.subtitle')}</p>
          </div>
          <button type="button" className={styles.iconBtn} aria-label={t('plotter.sheet.close')} onClick={al.close}>
            <IconX size={16} />
          </button>
        </div>
        <form className={s.form} onSubmit={(e) => { e.preventDefault(); if (!done && !warn) apply(); }}>
          <div className={s.body}>
            {al.candidates.length < 2 ? (
              <div className={s.note} data-testid="plotter-align-none">{t('plotter.align.needTwo')}</div>
            ) : (
              <>
                <div className={s.pair} style={{ paddingLeft: 0 }}>
                  <label className={s.inline}>
                    <span className={s.label}>{t('plotter.align.move')}</span>
                    <PlSelect value={trace?.config.id ?? ''} options={traceOptions(al.candidates)} onChange={(v) => al.setTraceId(v)} testId="plotter-align-trace" ariaLabel={t('plotter.align.move')} />
                  </label>
                  <label className={s.inline}>
                    <span className={s.label}>{t('plotter.align.onto')}</span>
                    <PlSelect value={refTrace?.config.id ?? ''} options={traceOptions(others)} onChange={(v) => set({ refId: v })} testId="plotter-align-ref" ariaLabel={t('plotter.align.onto')} />
                  </label>
                </div>
                <fieldset className={s.field}>
                  <legend className={s.label}>{t('plotter.align.method')}</legend>
                  {radio('method', 'edge', st.method === 'edge', t('plotter.align.byEdge'), () => set({ method: 'edge' }))}
                  {radio('method', 'xcorr', st.method === 'xcorr', t('plotter.align.byXcorr'), () => set({ method: 'xcorr' }))}
                </fieldset>
                {st.method === 'edge' ? (
                  <fieldset className={s.field} data-testid="plotter-align-edge-fields">
                    <legend className={s.label}>{t('plotter.align.edge')}</legend>
                    <div className={s.pair}>
                      <PlSelect value={st.edge} options={[['rising', t('plotter.align.rising')], ['falling', t('plotter.align.falling')]] as const} onChange={(v) => set({ edge: v })} testId="plotter-align-edge" ariaLabel={t('plotter.align.edge')} />
                    </div>
                    {radio('level', 'auto', st.level === 'auto', t('plotter.align.levelAuto'), () => set({ level: 'auto' }))}
                    {radio('level', 'set', st.level === 'set', t('plotter.align.levelSet'), () => set({ level: 'set', levelV: st.levelV ?? ed?.refLevels?.mid ?? null, band: st.band ?? (ed?.refLevels ? ed.refLevels.high - ed.refLevels.low : null) }))}
                    {st.level === 'set' && (
                      <div className={s.pair}>
                        <label className={s.inline}>
                          {t('plotter.align.level')}
                          <SiNumberInput value={st.levelV} unit={refTrace?.config.unit} testId="plotter-align-level" ariaLabel={t('plotter.align.level')} allowEmpty onCommit={(v) => set({ levelV: v })} />
                        </label>
                        <label className={s.inline}>
                          {t('plotter.align.band')}
                          <SiNumberInput value={st.band} unit={refTrace?.config.unit} min={0} testId="plotter-align-band" ariaLabel={t('plotter.align.band')} allowEmpty onCommit={(v) => set({ band: v })} />
                        </label>
                      </div>
                    )}
                    {radio('pick', 'all', st.pick === 'all', t('plotter.align.pickAll'), () => set({ pick: 'all' }))}
                    {radio('pick', 'nth', st.pick === 'nth', t('plotter.align.pickNth'), () => set({ pick: 'nth' }))}
                    {st.pick === 'nth' && (
                      <div className={s.pair}>
                        <input type="number" min={1} step={1} className={`${styles.input} ${styles.inputMono} ${s.count}`} value={st.nth} aria-label={t('plotter.align.nth')} data-testid="plotter-align-nth" onChange={(e) => set({ nth: Math.max(1, Math.floor(Number(e.target.value) || 1)) })} />
                      </div>
                    )}
                    {radio('pick', 'after', st.pick === 'after', t('plotter.align.pickAfter'), () => set({ pick: 'after' }), !cursors.enabled, !cursors.enabled ? t('plotter.align.abNone') : undefined)}
                    <label className={s.radio}>
                      <input type="checkbox" checked={st.nearest} onChange={(e) => set({ nearest: e.target.checked })} data-testid="plotter-align-nearest" />
                      {t('plotter.align.nearest')}
                    </label>
                    <div className={s.label}>{t('plotter.align.pairWith', { trace: name })}</div>
                    {radio('pairing', 'same', pairingShown === 'same', t('plotter.align.pairSame'), () => set({ pairing: 'same', pairingKey: pairKey }), false, pairing === 'auto' && ed?.pairing === 'same' && ed.inverted === false ? t('plotter.align.pairNotInverted') : undefined)}
                    {radio('pairing', 'opposite', pairingShown === 'opposite', t('plotter.align.pairOpposite'), () => set({ pairing: 'opposite', pairingKey: pairKey }), false, pairing === 'auto' && ed?.pairing === 'opposite' ? t('plotter.align.pairInverted') : undefined)}
                  </fieldset>
                ) : (
                  <fieldset className={s.field} data-testid="plotter-align-xcorr-fields">
                    <legend className={s.label}>{t('plotter.align.maxLag')}</legend>
                    <div className={s.pair} style={{ paddingLeft: 0 }}>
                      <SiNumberInput value={st.maxLag} unit={xUnit} min={0} placeholder={t('plotter.align.maxLagAuto')} testId="plotter-align-maxlag" ariaLabel={t('plotter.align.maxLag')} allowEmpty onCommit={(v) => set({ maxLag: v !== null && v > 0 ? v : null })} />
                    </div>
                  </fieldset>
                )}
                <fieldset className={s.field}>
                  <legend className={s.label}>{t('plotter.align.range')}</legend>
                  {radio('range', 'view', st.range === 'view', t('plotter.align.rangeView'), () => set({ range: 'view' }))}
                  {radio('range', 'ab', st.range === 'ab', t('plotter.align.rangeAb'), () => set({ range: 'ab' }), !cursors.enabled, !cursors.enabled ? t('plotter.align.abNone') : undefined)}
                  {radio('range', 'all', st.range === 'all', t('plotter.align.rangeAll'), () => set({ range: 'all' }))}
                </fieldset>
                {done ? (
                  <div className={s.summary} data-testid="plotter-align-applied" data-shift={done.shift} aria-live="polite">
                    <div>{t('plotter.align.moved', { trace: trace?.config.label ?? '', shift: fmtX(done.shift) })}</div>
                    <div className={s.note}>{t('plotter.align.offsetNow', { offset: fmtX(done.xOffset) })}</div>
                  </div>
                ) : (
                  <div
                    className={s.summary}
                    data-testid="plotter-align-preview"
                    data-state={!spec ? 'off' : state === 'busy' ? 'busy' : state === 'cancelled' ? 'cancelled' : r ? (shift !== null ? 'done' : 'failed') : 'failed'}
                    data-shift={shift ?? ''}
                    data-offset={r?.xOffset ?? ''}
                    data-rho={xc?.coefficient ?? ''}
                    data-reason={reason ?? ''}
                    data-pairs={ed?.pairs ?? ''}
                    data-spread={ed?.spread ?? ''}
                    data-stderr={ed?.stdErr ?? ''}
                    data-period={ed?.period ?? ''}
                    data-pairing={ed?.pairing ?? ''}
                    data-inverted={ed?.inverted ?? ''}
                    data-ref-duty={ed?.refDuty ?? ''}
                    data-duty={ed?.duty ?? ''}
                    data-same-axis={r?.sameAxis === undefined ? '' : String(r.sameAxis)}
                    data-one-capture={r?.oneCapture === undefined ? '' : String(r.oneCapture)}
                    data-warn={warn ?? ''}
                    aria-live="polite"
                    aria-busy={state === 'busy'}
                  >
                    {!spec ? (
                      <div className={s.note}>{abOff || afterOff ? t('plotter.align.abNone') : t('plotter.align.choose')}</div>
                    ) : state === 'busy' ? (
                      <WaitBusy kind="alignEdge alignXcorr" testId="plotter-align-busy" cancel />
                    ) : state === 'cancelled' ? (
                      <JobCancelled what={busyWhat} onRetry={() => job.retry(spec)} testId="plotter-align-busy-cancelled" />
                    ) : r && shift !== null ? (
                      <>
                        <div>
                          {t('plotter.align.preview', { trace: name, shift: fmtX(shift) })}
                          {xc?.coefficient !== null && xc?.coefficient !== undefined && `; ρ = ${xc.coefficient.toFixed(3)}`}
                          {ed && ed.pairs > 1 && ` ${t('plotter.align.pairs', { n: ed.pairs, spread: fmtSpread(ed.spread) })}`}
                        </div>
                        {r?.sameAxis && <div className={s.note} data-testid="plotter-align-same-axis">{t(r.oneCapture ? 'plotter.align.sameAxis' : 'plotter.align.sameAxisApart', { ref: refName, trace: name })}</div>}
                        {ed && ed.pairs > 1 && <div className={s.note}>{t('plotter.align.pairsDetail', { se: fmtSpread(ed.stdErr), ref: refName, refDuty: fmtDuty(ed.refDuty), trace: name, duty: fmtDuty(ed.duty) })}</div>}
                        {ed && <div className={s.note}>{t(ed.pairs > 1 ? 'plotter.align.firstEdgesAt' : 'plotter.align.edgesAt', { ref: refName, at: fmtX(ed.refTime), trace: name, at2: fmtX(ed.edgeTime) })}</div>}
                        {warn && <div className={s.warn} role="alert" data-testid="plotter-align-warn">{t(warn === 'lowRho' ? 'plotter.align.warnRho' : warn === 'halfPeriod' ? 'plotter.align.warnHalf' : 'plotter.align.warnLimit', { ref: refName, trace: name })}</div>}
                      </>
                    ) : (
                      <div className={s.error} role="alert" data-testid="plotter-align-reason">
                        {t(`plotter.align.reason.${reason ?? 'none'}` as Parameters<typeof t>[0], { ref: refName, trace: name })}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
          <div className={styles.modalFooter}>
            {trace && al.isAligned(trace.config.id) && (
              <button type="button" className={styles.toolBtn} onClick={() => al.reset(trace.config.id)} data-testid="plotter-align-reset" title={t('plotter.align.resetTip')}>
                {t('plotter.align.reset')}
              </button>
            )}
            {done && refTrace && trace ? (
              <>
                <button type="button" className={styles.toolBtn} onClick={() => al.addDifference(done.refId, done.traceId)} data-testid="plotter-align-diff">
                  {t('plotter.align.addDiff', { a: al.candidates.find((x) => x.config.id === done.refId)?.config.label ?? refName, b: trace?.config.label ?? '' })}
                </button>
                <button type="button" className={`${styles.toolBtn} ${styles.toolBtnPrimary}`} onClick={al.close} data-autofocus data-testid="plotter-align-close">{t('plotter.align.close')}</button>
              </>
            ) : (
              <>
                <button type="button" className={styles.toolBtn} onClick={al.close} data-testid="plotter-align-cancel">{t('plotter.align.cancel')}</button>
                <button type="button" className={`${styles.toolBtn} ${styles.toolBtnPrimary}`} disabled={!canApply} onClick={apply} data-autofocus data-testid="plotter-align-apply">
                  {t(warn ? 'plotter.align.applyAnyway' : 'plotter.align.apply')}
                </button>
              </>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
