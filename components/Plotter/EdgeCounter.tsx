/**
 * O2b: the edge and period counter, a section of the dock's Calculator tab (milestones-2.md O2 item 1). Any analog
 * trace (formula traces such as C3 − C4 included; the active one until another is chosen), over the view, the whole
 * trace or A–B (disabled with a hint until the cursors are on), with automatic levels, one threshold and a hysteresis
 * margin, or a high and a low level (Schmitt). The count is the data core's sliced `edges` job (edges.ts): asked again
 * as soon as a field is committed or the range settles (a job no longer wanted is cancelled), so the page never
 * computes over the samples. While it runs, the busy note says what runs, its share done and the time left. The
 * manual fields are filled from the trace's automatic levels once those are known. "Copy edge times" copies one line
 * per edge in time order (the first `cap` of each direction, said when capped). The settings live for the page's
 * session (a module variable), so switching tabs keeps them.
 */
import { useEffect, useState } from 'react';
import type { EdgeResult, EdgeThreshold } from '../../lib/plotter/edges';
import { formatEng, type CursorState, type FigureConfig } from '../../lib/plotter/types';
import { measuredLabel } from '../../lib/plotter/sweepView';
import type { PageTrace } from '../../lib/plotter/traceResolve';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Plotter.module.css';
import css from '../../styles/PlotterEdges.module.css';
import { edgesSpec, freqUnitOf } from './EdgeEstimates';
import JobBusy, { JobCancelled } from './JobBusy';
import PlSelect from './PlSelect';
import SiNumberInput from './SiNumberInput';
import { useAnalysisRange } from './useAnalysisResults';
import { useHostJobsProgress } from './useHostJob';
import type { PlotHostLink } from './usePlotHost';
import '../../lib/ui/i18nRegister/plotterEdges';

type RangeChoice = 'whole' | 'view' | 'ab';
type Mode = EdgeThreshold['kind'];

interface Settings {
  traceId: string | null;
  range: RangeChoice;
  mode: Mode;
  single: { level: number; margin: number } | null;
  schmitt: { high: number; low: number } | null;
  /** The trace the manual levels were filled for (another trace starts from its own automatic levels). */
  levelsFor: string | null;
}

let kept: Settings = { traceId: null, range: 'whole', mode: 'auto', single: null, schmitt: null, levelsFor: null };

/** The edge times as text: one line per edge in time order, `rising` or `falling`, a tab, the time. */
export function edgeTimesText(r: EdgeResult): { text: string; lines: number } {
  const a = r.risingTimes;
  const b = r.fallingTimes;
  const out: string[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (j >= b.length || (i < a.length && a[i] <= b[j])) out.push(`rising\t${a[i++]}`);
    else out.push(`falling\t${b[j++]}`);
  }
  return { text: out.length ? `${out.join('\n')}\n` : '', lines: out.length };
}

interface EdgeCounterProps {
  plotHost: PlotHostLink;
  traces: PageTrace[];
  activeTrace: PageTrace | null;
  figure: FigureConfig;
  cursors: CursorState;
  xUnit: string;
}

export default function EdgeCounter({ plotHost, traces, activeTrace, figure, cursors, xUnit }: EdgeCounterProps) {
  const { t } = useI18n();
  const [s, setS] = useState<Settings>(kept);
  const update = (patch: Partial<Settings>) =>
    setS((was) => {
      kept = { ...was, ...patch };
      return kept;
    });
  const [copied, setCopied] = useState<string | null>(null);

  const analog = traces.filter((tr) => tr.kind === 'analog');
  const trace =
    analog.find((tr) => tr.config.id === s.traceId) ?? (activeTrace && activeTrace.kind === 'analog' ? activeTrace : null) ?? analog[0] ?? null;
  const traceId = trace?.config.id ?? null;
  const viewRange = useAnalysisRange(figure, cursors, 'visible');
  const abRange = useAnalysisRange(figure, cursors, 'cursors');
  const abOff = !cursors.enabled;
  const range = s.range === 'view' ? viewRange : s.range === 'ab' ? abRange : null;
  const canCount = !!trace && !(s.range === 'ab' && abOff);

  // Manual levels belong to one trace: another trace starts from its own automatic levels.
  const single = s.levelsFor === traceId ? s.single : null;
  const schmitt = s.levelsFor === traceId ? s.schmitt : null;
  const manual: EdgeThreshold | null =
    s.mode === 'single' && single ? { kind: 'single', ...single } : s.mode === 'schmitt' && schmitt ? { kind: 'schmitt', ...schmitt } : null;
  // The automatic levels are asked for in Auto and while a manual mode's fields wait for them.
  const needAuto = s.mode === 'auto' || !manual;
  const specs = [
    canCount && needAuto ? edgesSpec(plotHost, trace, range, { kind: 'auto' }) : null,
    canCount && manual ? edgesSpec(plotHost, trace, range, manual) : null,
  ];
  const { values, progress, states, retry } = useHostJobsProgress<EdgeResult>(plotHost, specs);
  const [autoRes, manualRes] = values;

  // Fill the manual fields from the automatic levels once they are known.
  const autoLevels = autoRes?.levels ?? null;
  useEffect(() => {
    if (!autoLevels || !traceId || (s.levelsFor === traceId && s.single && s.schmitt)) return;
    const same = s.levelsFor === traceId;
    update({
      levelsFor: traceId,
      single: (same && s.single) || { level: autoLevels.mid, margin: autoLevels.high - autoLevels.low },
      schmitt: (same && s.schmitt) || { high: autoLevels.high, low: autoLevels.low },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoLevels, traceId]);

  const setLevels = (mode: 'single' | 'schmitt', patch: Record<string, number>) => {
    if (!traceId) return;
    if (mode === 'single') update({ levelsFor: traceId, schmitt, single: { ...(single ?? { level: 0, margin: 0 }), ...patch } });
    else update({ levelsFor: traceId, single, schmitt: { ...(schmitt ?? { high: 0, low: 0 }), ...patch } });
  };

  const r = s.mode === 'auto' || !manual ? autoRes : manualRes;
  const at = s.mode === 'auto' || !manual ? 0 : 1;
  const p = progress[at];
  const cancelled = states[at] === 'cancelled';
  const busy = canCount && r === undefined;
  const yUnit = trace?.config.unit ?? '';
  const freqUnit = freqUnitOf(xUnit);
  const fmt = (v: number | null | undefined, u: string) => (v === null || v === undefined || !Number.isFinite(v) ? '—' : formatEng(v, u));
  const tile = (key: string, label: string, val: string) => (
    <div className={`${styles.metricTile} ${val === '—' ? styles.metricTileDim : ''}`} key={key} data-edge={key}>
      <div className={styles.metricLabel}>{label}</div>
      <div className={styles.metricValue}>{val}</div>
    </div>
  );

  const copy = async () => {
    if (!r) return;
    const { text, lines } = edgeTimesText(r);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(t('plotter.edges.copied', { n: lines }));
    } catch {
      setCopied(t('plotter.edges.copyFailed'));
    }
  };
  useEffect(() => setCopied(null), [r]);

  const rangeLabel = (c: RangeChoice) => t(c === 'whole' ? 'plotter.edges.rangeWhole' : c === 'view' ? 'plotter.edges.rangeView' : 'plotter.edges.rangeAB');
  const lv = r?.levels ?? null;

  return (
    <section className={css.section} data-testid="plotter-edges" aria-labelledby="plotter-edges-title">
      <div className={css.head}>
        <h3 className={css.title} id="plotter-edges-title">{t('plotter.edges.title')}</h3>
        <span className={css.intro}>{t('plotter.edges.intro')}</span>
      </div>
      {!trace ? (
        <div className={css.note}>{t('plotter.edges.noTrace')}</div>
      ) : (
        <>
          <div className={styles.controlRow}>
            <div className={styles.field}>
              <label className={styles.fieldLabel}>{t('plotter.edges.trace')}</label>
              <PlSelect
                testId="plotter-edges-trace"
                ariaLabel={t('plotter.edges.trace')}
                value={trace.config.id}
                onChange={(id) => update({ traceId: id })}
                options={analog.map((tr) => [tr.config.id, measuredLabel(tr)] as const)}
              />
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel}>{t('plotter.edges.range')}</label>
              <div className={styles.toolbarGroup} role="group" aria-label={t('plotter.edges.range')}>
                {(['view', 'whole', 'ab'] as RangeChoice[]).map((c) => (
                  <button
                    key={c}
                    type="button"
                    data-testid={`plotter-edges-range-${c}`}
                    aria-pressed={s.range === c}
                    disabled={c === 'ab' && abOff}
                    title={c === 'ab' && abOff ? t('plotter.edges.rangeABHint') : undefined}
                    className={`${styles.toolBtn} ${s.range === c ? styles.toolBtnActive : ''}`}
                    onClick={() => update({ range: c })}
                  >
                    {rangeLabel(c)}
                  </button>
                ))}
              </div>
            </div>
            <div className={styles.field}>
              <label className={styles.fieldLabel}>{t('plotter.edges.mode')}</label>
              <PlSelect
                testId="plotter-edges-mode"
                ariaLabel={t('plotter.edges.mode')}
                value={s.mode}
                onChange={(mode) => update({ mode })}
                options={[
                  ['auto', t('plotter.edges.modeAuto')],
                  ['single', t('plotter.edges.modeSingle')],
                  ['schmitt', t('plotter.edges.modeSchmitt')],
                ] as const}
              />
            </div>
            {s.mode === 'single' && (
              <>
                <div className={`${styles.field} ${css.fieldNum}`}>
                  <label className={styles.fieldLabel}>{t('plotter.edges.level')}</label>
                  <SiNumberInput testId="plotter-edges-level" ariaLabel={t('plotter.edges.level')} value={single?.level ?? null} unit={yUnit} onCommit={(v) => v !== null && setLevels('single', { level: v })} />
                </div>
                <div className={`${styles.field} ${css.fieldNum}`}>
                  <label className={styles.fieldLabel} title={t('plotter.edges.marginTip')}>{t('plotter.edges.margin')}</label>
                  <SiNumberInput testId="plotter-edges-margin" ariaLabel={t('plotter.edges.margin')} title={t('plotter.edges.marginTip')} value={single?.margin ?? null} unit={yUnit} min={0} onCommit={(v) => v !== null && setLevels('single', { margin: Math.abs(v) })} />
                </div>
              </>
            )}
            {s.mode === 'schmitt' && (
              <>
                <div className={`${styles.field} ${css.fieldNum}`}>
                  <label className={styles.fieldLabel}>{t('plotter.edges.high')}</label>
                  <SiNumberInput testId="plotter-edges-high" ariaLabel={t('plotter.edges.high')} value={schmitt?.high ?? null} unit={yUnit} onCommit={(v) => v !== null && setLevels('schmitt', { high: v })} />
                </div>
                <div className={`${styles.field} ${css.fieldNum}`}>
                  <label className={styles.fieldLabel}>{t('plotter.edges.low')}</label>
                  <SiNumberInput testId="plotter-edges-low" ariaLabel={t('plotter.edges.low')} value={schmitt?.low ?? null} unit={yUnit} onCommit={(v) => v !== null && setLevels('schmitt', { low: v })} />
                </div>
              </>
            )}
            {s.mode === 'auto' && <span className={css.note}>{t('plotter.edges.autoTip')}</span>}
            {abOff && <span className={css.hint} data-testid="plotter-edges-ab-hint">{t('plotter.edges.rangeABHint')}</span>}
          </div>

          <div
            className={css.results}
            data-testid="plotter-edges-result"
            aria-busy={busy}
            data-state={!canCount ? 'off' : busy ? 'busy' : r ? 'done' : cancelled ? 'cancelled' : 'failed'}
            data-mode={s.mode}
            data-rising={r?.rising ?? ''}
            data-falling={r?.falling ?? ''}
            data-periods={r?.periods ?? ''}
            data-low={lv?.low ?? ''}
            data-high={lv?.high ?? ''}
          >
            {!canCount ? null : busy ? (
              <JobBusy what={t('plotter.edges.busy', { trace: trace.config.label })} progress={p} testId="plotter-edges-busy" />
            ) : !r && cancelled ? (
              <JobCancelled what={t('plotter.edges.busy', { trace: trace.config.label })} onRetry={() => retry(specs[at])} testId="plotter-edges-busy-cancelled" />
            ) : !r ? (
              <div className={css.note}>{t('plotter.edges.failed')}</div>
            ) : !lv ? (
              <div className={css.note}>{t('plotter.edges.noSamples')}</div>
            ) : (
              <>
                <div className={styles.metricsGrid}>
                  {tile('rising', t('plotter.edges.rising'), String(r.rising))}
                  {tile('falling', t('plotter.edges.falling'), String(r.falling))}
                  {tile('periods', t('plotter.edges.periods'), String(r.periods))}
                  {tile('mean', t('plotter.edges.periodMean'), fmt(r.period?.mean, xUnit))}
                  {tile('median', t('plotter.edges.periodMedian'), fmt(r.period?.median, xUnit))}
                  {tile('min', t('plotter.edges.periodMin'), fmt(r.period?.min, xUnit))}
                  {tile('max', t('plotter.edges.periodMax'), fmt(r.period?.max, xUnit))}
                  {tile('sd', t('plotter.edges.periodSd'), fmt(r.period?.sd, xUnit))}
                  {tile('freq', t('plotter.edges.frequency'), fmt(r.frequency, freqUnit))}
                  {tile('duty', t('plotter.edges.duty'), r.dutyCyclePct === null ? '—' : `${r.dutyCyclePct.toFixed(2)} %`)}
                  {tile('levels', t('plotter.edges.levels'), `${formatEng(lv.low, yUnit)} / ${formatEng(lv.mid, yUnit)} / ${formatEng(lv.high, yUnit)}`)}
                </div>
                <div className={css.copyRow}>
                  <button
                    type="button"
                    className={styles.toolBtn}
                    data-testid="plotter-edges-copy"
                    title={t('plotter.edges.copyTip', { unit: xUnit || '—' })}
                    disabled={r.rising + r.falling === 0}
                    onClick={() => void copy()}
                  >
                    {t('plotter.edges.copy')}
                  </button>
                  {r.timesCapped && <span className={css.note} data-testid="plotter-edges-capped">{t('plotter.edges.capped', { cap: r.cap.toLocaleString() })}</span>}
                  {copied && <span className={css.note} role="status" data-testid="plotter-edges-copied">{copied}</span>}
                </div>
              </>
            )}
          </div>
        </>
      )}
    </section>
  );
}
