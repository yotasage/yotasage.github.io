/**
 * L6a: the dock (design.md "Dock", the pattern of components/Plotter/dockTabs.tsx): tabs Codes, Visits, Runs,
 * Levels and Notes. Notes lists what the stages said (levels, pair, linearity, files not read, no worker). L7b: the
 * Visits, Runs and Levels tabs show one log (chosen above them; the picked or selected log by default) and share the
 * page's pick; the tab is the page's state so a warning can open it. The per-code table (Codes) comes with L8.
 * K8 (BL261): Notes lists the status line's warnings first (`inl-note-warns`), each a button to its place.
 */
import '../../lib/ui/i18nRegister/inlLater';
import '../../lib/ui/i18nRegister/inlLater3';
import { limitsOf, unitOf } from './stageEdit';
import { useI18n } from '../../lib/ui/i18n';
import DockCodes from './DockCodes';
import AdcCodes from './AdcCodes';
import type { AdcShown } from './adcView';
import DockVisits from './DockVisits';
import { DockLevels, DockRuns } from './DockRuns';
import { logName } from './LogsPanel';
import type { ResultSource } from './resultSources';
import type { InlSession } from './useInlSession';
import type { InlPick, InlWarning } from './warnings';
import s from '../../styles/InlPanels.module.css';
import { Pick } from './SettingFields';
import ts from '../../styles/InlTables.module.css';

import { DOCK_TABS, type DockTab } from './dockTabs';
export { DOCK_TABS, type DockTab };

export function dockNotes(x: InlSession, t: ReturnType<typeof useI18n>['t']): string[] {
  const out: string[] = [];
  if (x.host === 'page') out.push(t('inl.wait.noWorker'));
  for (const f of x.logs?.failed ?? []) out.push(t('inl.logs.failed', { name: f.name, why: f.message }));
  const logs = x.logs?.logs ?? [];
  const name = (id: string) => {
    const l = logs.find((q) => q.id === id);
    return l ? logName(x.edit, l) : id;
  };
  for (const la of x.result?.logs ?? []) {
    const lv = la.levels.value;
    // BL875/BL876: what the code axis rests on, in the page's words.
    const ax = lv?.axis;
    if (ax && ax.clusters > 0 && ax.clusters !== ax.positions) out.push(`${name(la.log)}: ${t('inl.dock.axisClusters', { clusters: ax.clusters, codes: ax.positions })}`);
    if (ax?.few) out.push(`${name(la.log)}: ${t('inl.dock.axisFew', { full: ax.full, runs: ax.runs, codes: ax.positions })}`);
    if (ax && ax.held > 0) out.push(`${name(la.log)}: ${t('inl.dock.axisHeld', { n: ax.held })}`);
    for (const n of lv?.notes ?? []) out.push(`${name(la.log)}: ${n}`);
  }
  for (const pa of x.result?.pairs ?? []) {
    for (const n of pa.pair.value?.notes ?? []) out.push(`${name(pa.p)} / ${name(pa.n)}: ${n}`);
    for (const n of pa.linearity.value?.linearity.notes ?? []) out.push(`${name(pa.p)} − ${name(pa.n)}: ${n}`);
  }
  return out;
}

export interface DockProps {
  x: InlSession;
  tab: DockTab;
  onTab(tab: DockTab): void;
  /** The log the tables show. */
  log: string | null;
  onLog(id: string): void;
  timed: boolean;
  pick: InlPick | null;
  onPick(p: Omit<InlPick, 'seq'>): void;
  /** K8 (BL261): the status line's warnings, listed first in the Notes tab, each leading to its place as its chip does. */
  warns: readonly InlWarning[];
  onWarn(w: InlWarning): void;
  /** Shows a stretch of the log in the overview (own clock). */
  onShow(log: string, fromMs: number, toMs: number): void;
  /** L8a: the result sources and the one shown (shared with the charts). */
  sources: readonly ResultSource[];
  source: ResultSource | null;
  onSource(id: string): void;
  /** L11b: the logs in an ADC mode, and the one the Codes tab shows (null: a DAC source). */
  adcAll?: readonly AdcShown[];
  adcCodes?: AdcShown | null;
}

function Tables({ x, tab, log, onLog, timed, pick, onPick, onShow }: DockProps) {
  const { t } = useI18n();
  const logs = x.logs?.logs ?? [];
  const la = x.result?.logs.find((l) => l.log === log) ?? x.result?.logs[0];
  const steps = la?.steps.value;
  const levels = la?.levels.value;
  if (!la || !steps || !levels) return <p className={s.muted}>{t('inl.sum.working')}</p>;
  const info = logs.find((l) => l.id === la.log);
  const name = info ? logName(x.edit, info) : la.name;
  const choose = (x.result?.logs.length ?? 0) > 1 && (
    <label className={ts.check}>
      {t('inl.dock.log')}
      <span className={ts.barPick}>
        <Pick
          id="inl-dock-log"
          label={t('inl.dock.log')}
          value={la.log}
          options={x.result!.logs.map((q): readonly [string, string] => {
            const li = logs.find((l) => l.id === q.log);
            return [q.log, li ? logName(x.edit, li) : q.name];
          })}
          onChange={onLog}
        />
      </span>
    </label>
  );
  const common = { log: la.log, name, steps, levels, pick, onPick };
  return (
    <div className={ts.tab}>
      {choose && <div className={ts.bar}>{choose}</div>}
      {tab === 'visits' && <DockVisits x={x} timed={timed} {...common} onShow={(a, b) => onShow(la.log, a, b)} />}
      {tab === 'runs' && <DockRuns x={x} timed={timed} lin={la.linearity.value?.linearity ?? null} {...common} />}
      {tab === 'levels' && <DockLevels {...common} unit={la.linearity.value?.linearity.unit} />}
    </div>
  );
}

export default function InlDock(props: DockProps) {
  const { x, tab, onTab: setTab } = props;
  const { t } = useI18n();
  const notes = dockNotes(x, t);
  const warns = props.warns;
  return (
    <section className={s.panel} data-testid="inl-dock-body" aria-label={t('inl.dock.title')}>
      <div className={s.dockTabs} role="tablist" aria-label={t('inl.dock.title')}>
        {DOCK_TABS.map((id) => (
          <button key={id} type="button" role="tab" className={s.dockTab} aria-selected={tab === id} onClick={() => setTab(id)} data-testid={`inl-dock-tab-${id}`}>
            {t(`inl.dock.${id}`)}
          </button>
        ))}
      </div>
      <div className={s.dockBody} role="tabpanel">
        {tab === 'notes' ? (
          <>
            {warns.length > 0 && (
              <ul className={ts.noteWarns} aria-label={t('inl.warn.title')} data-testid="inl-note-warns">
                {warns.map((w) => (
                  <li key={w.key}>
                    <button type="button" className={ts.warn} data-testid="inl-note-warn" data-kind={w.kind} data-note={w.note} title={t('inl.warn.go')} onClick={() => props.onWarn(w)}>
                      {w.full ?? w.text}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {notes.length ? (
              <ul>{notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
            ) : warns.length ? null : (
              <p className={s.muted}>{t('inl.dock.noNotes')}</p>
            )}
          </>
        ) : tab === 'codes' ? (
          props.adcCodes ? (
            <AdcCodes shown={props.adcCodes} adcAll={props.adcAll ?? []} sources={props.sources} onSource={props.onSource} pick={props.pick} onPick={props.onPick} />
          ) : (
            <DockCodes sources={props.sources} source={props.source} onSource={props.onSource} interval={x.edit.stages.interval} pick={props.pick} onPick={props.onPick} limits={limitsOf(x.edit.stages)} unit={unitOf(x.edit.stages)}
              more={(props.adcAll ?? []).map((a) => ({ id: a.id, label: t('inl.adc.source', { name: a.name }) }))} />
          )
        ) : (
          <Tables {...props} />
        )}
      </div>
    </section>
  );
}
