/**
 * L6a: the dock (design.md "Dock", the pattern of components/Plotter/dockTabs.tsx): tabs Codes, Visits, Runs,
 * Levels and Notes. Notes lists what the stages said (levels, pair, linearity, files not read, no worker); the tables
 * come with L7 and L8.
 */
import { useState } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import { logName } from './LogsPanel';
import type { InlSession } from './useInlSession';
import s from '../../styles/InlPanels.module.css';

export const DOCK_TABS = ['codes', 'visits', 'runs', 'levels', 'notes'] as const;
export type DockTab = (typeof DOCK_TABS)[number];

export function dockNotes(x: InlSession, t: ReturnType<typeof useI18n>['t']): string[] {
  const out: string[] = [];
  if (x.host === 'page') out.push(t('inl.wait.noWorker'));
  for (const f of x.logs?.failed ?? []) out.push(t('inl.logs.failed', { name: f.name, why: f.message }));
  const logs = x.logs?.logs ?? [];
  const name = (id: string) => {
    const l = logs.find((q) => q.id === id);
    return l ? logName(x.edit, l) : id;
  };
  for (const la of x.result?.logs ?? []) for (const n of la.levels.value?.notes ?? []) out.push(`${name(la.log)}: ${n}`);
  for (const pa of x.result?.pairs ?? []) {
    for (const n of pa.pair.value?.notes ?? []) out.push(`${name(pa.p)} / ${name(pa.n)}: ${n}`);
    for (const n of pa.linearity.value?.linearity.notes ?? []) out.push(`${name(pa.p)} − ${name(pa.n)}: ${n}`);
  }
  return out;
}

export default function InlDock({ x }: { x: InlSession }) {
  const { t } = useI18n();
  const [tab, setTab] = useState<DockTab>('notes');
  const notes = dockNotes(x, t);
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
          notes.length ? (
            <ul>{notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
          ) : (
            <p className={s.muted}>{t('inl.dock.noNotes')}</p>
          )
        ) : (
          <p className={s.muted}>{t('inl.dock.later')}</p>
        )}
      </div>
    </section>
  );
}
