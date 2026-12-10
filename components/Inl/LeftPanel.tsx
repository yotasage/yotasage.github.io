/**
 * W5a (D60, R26): the left panel "Data" (`inl-left`) as the plotter's Data & Layers: the tabs Data · Traces in the right
 * panel's tab look (InlShell `.rHead`/`.rTabs`/`.rTab`, the plotter's panel tabs), WAI-ARIA tabs with a roving tabindex
 * (← → Home End move the choice and the focus). Data holds the Logs panel (open, the pair block, the log cards with
 * their parts and remove); Traces lists the shown chart's traces (W5b, `TracesTab`: the part `traces`, TracesRows.tsx,
 * loaded while the tab shows), following the chart as the visitor switches tabs. Both panels stay mounted, the hidden
 * one `hidden`. On a phone the tabs sit in the Data sheet's head (`head`).
 * W5b: `openTracesTab()` (the toolbar's Traces button, the legend's "+ n more") sets the Traces tab, shows the panel
 * (`onShow`: a phone's Data sheet) and focuses the tab.
 */
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import { PartLoading, usePart } from './lazyPart';
import { useShownTraces } from './plotLooks';
import { useViewStrip } from './plotViews';
import { TRACES } from './tracesPart';
import s from '../../styles/InlShell.module.css';
import ps from '../../styles/InlPanels.module.css';

export type LeftTab = 'data' | 'traces';
export const LEFT_TABS: readonly LeftTab[] = ['data', 'traces'];

/** The left panel's tab (Data on every visit); W5b's toolbar button sets Traces. */
export const useLeftTab = () => useState<LeftTab>('data');

let opener: (() => void) | null = null;
/** W5b: the Traces tab shown and focused (the panel shown first). */
export const openTracesTab = (): void => opener?.();

export interface LeftPanelProps {
  tab: LeftTab;
  onTab(tab: LeftTab): void;
  phone: boolean;
  /** Shows the panel (a phone's Data sheet) if it is hidden. */
  onShow(): void;
  /** The phone's sheet head, given the tabs to show in place of its title. */
  head(tabs: ReactNode): ReactNode;
  /** The Data tab's content (the Logs panel). */
  children: ReactNode;
}

export default function LeftPanel({ tab, onTab, phone, onShow, head, children }: LeftPanelProps) {
  const { t } = useI18n();
  const live = useRef({ onTab, onShow });
  live.current = { onTab, onShow };
  useEffect(() => {
    opener = () => {
      live.current.onTab('traces');
      live.current.onShow();
      // The tab focused once it is drawn and shown (a phone's sheet opens first), tried each frame for up to 1.5 s.
      const t0 = performance.now();
      const go = () => {
        const el = document.getElementById('inl-left-tab-traces');
        if (el && el.getClientRects().length) el.focus({ preventScroll: true });
        if (document.activeElement !== el && performance.now() - t0 < 1500) requestAnimationFrame(go);
      };
      requestAnimationFrame(go);
    };
    return () => {
      opener = null;
    };
  }, []);
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const n = LEFT_TABS.length;
    const i = LEFT_TABS.indexOf(tab);
    const j = e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i + n - 1) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
    if (j < 0) return;
    e.preventDefault();
    onTab(LEFT_TABS[j]);
    e.currentTarget.querySelectorAll<HTMLElement>('[role=tab]')[j]?.focus();
  };
  const tabs = (
    <div className={s.rTabs} role="tablist" aria-label={t('inl.left.tabs')} onKeyDown={onKey} data-testid="inl-left-tabs">
      {LEFT_TABS.map((k) => (
        <button
          key={k}
          type="button"
          role="tab"
          id={`inl-left-tab-${k}`}
          aria-selected={tab === k}
          aria-controls={`inl-left-panel-${k}`}
          tabIndex={tab === k ? 0 : -1}
          className={s.rTab}
          onClick={() => onTab(k)}
          data-testid={`inl-left-tab-${k}`}
        >
          {t(`inl.left.tab.${k}`)}
        </button>
      ))}
    </div>
  );
  return (
    <>
      {phone ? head(tabs) : <div className={s.rHead}>{tabs}</div>}
      <div className={s.rPanel} role="tabpanel" id="inl-left-panel-data" aria-labelledby="inl-left-tab-data" hidden={tab !== 'data'} data-testid="inl-left-panel-data">
        <div className={s.column}>{children}</div>
      </div>
      <div className={s.rPanel} role="tabpanel" id="inl-left-panel-traces" aria-labelledby="inl-left-tab-traces" hidden={tab !== 'traces'} data-testid="inl-left-panel-traces">
        <TracesTab on={tab === 'traces'} />
      </div>
    </>
  );
}

/** W5b: the shown chart's traces (the part `traces`), or a line of words while no chart with traces shows. */
function TracesTab({ on }: { on: boolean }) {
  const { t } = useI18n();
  const { key } = useViewStrip();
  const shown = useShownTraces(key);
  const p = usePart(TRACES, on);
  if (!key || !shown) return <p className={`${ps.muted} ${s.railEmpty}`} data-testid="inl-traces-none">{t('inl.left.noTraces')}</p>;
  // The wait mounted only while the tab shows, so its 150 ms start when the tab is chosen.
  return p.mod ? <p.mod.TracesRows chartKey={key} kind={shown.kind} traces={shown.traces} /> : on ? <PartLoading name="traces" failed={p.failed} /> : null;
}
