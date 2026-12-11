// FFT U1c-2b: the dock's tabs (Harmonics table, Spurs, Window figures, U1c-3a's Compare, U3b's Cursors and U3c's Markers; design.md §3), after the plotter's dockTabs.tsx:
// the open dock's tab strip and the closed dock's tab buttons on the status line read one list, the chosen tab is kept
// in ys.fft.dock.v1 (lib/fft/layout.ts) and read before the first paint.
import { useCallback, useEffect, useLayoutEffect, useState, type KeyboardEvent, type ReactNode } from 'react';
import { FFT_DOCK_KEY, parseDockTab, serializeDockTab, type FftDockTab } from '../../lib/fft/layout';
import { useI18n } from '../../lib/ui/i18n';
import { IconActivity, IconGrid, IconCursorsAB, IconLayers, IconPin, IconTable } from '../Plotter/PlotterIcons';
import r from '../../styles/FftPanels.module.css';
import shell from '../../styles/FftShell.module.css';

/** Where a panel shows its part of the dock: the chosen tab's panel element, whether it is seen, and a way to open a tab. */
export interface DockHost {
  el: HTMLElement | null;
  tab: FftDockTab;
  /** The dock is open (or stacked under the plot on a phone), so the chosen tab's content is seen. */
  shown: boolean;
  show: (tab: FftDockTab) => void;
}

export const DOCK_TABS: readonly { id: FftDockTab; label: 'fft.dock.harmonics' | 'fft.dock.spurs' | 'fft.dock.window' | 'fft.dock.compare' | 'fft.dock.cursors' | 'fft.dock.markers'; icon: ReactNode }[] = [
  { id: 'harmonics', label: 'fft.dock.harmonics', icon: <IconTable size={13} /> },
  { id: 'spurs', label: 'fft.dock.spurs', icon: <IconActivity size={13} /> },
  { id: 'window', label: 'fft.dock.window', icon: <IconGrid size={13} /> },
  { id: 'compare', label: 'fft.dock.compare', icon: <IconLayers size={13} /> },
  { id: 'cursors', label: 'fft.dock.cursors', icon: <IconCursorsAB size={13} /> },
  { id: 'markers', label: 'fft.dock.markers', icon: <IconPin size={13} /> },
];

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** The chosen dock tab, read from ys.fft.dock.v1 before the first paint and kept there on every change. */
export function useDockTab(): [FftDockTab, (tab: FftDockTab) => void] {
  const [tab, setTab] = useState<FftDockTab>('harmonics');
  useIsoLayoutEffect(() => {
    try {
      setTab(parseDockTab(window.localStorage.getItem(FFT_DOCK_KEY)));
    } catch {
      /* storage blocked: Harmonics */
    }
  }, []);
  const choose = useCallback((next: FftDockTab) => {
    setTab(next);
    try {
      window.localStorage.setItem(FFT_DOCK_KEY, serializeDockTab(next));
    } catch {
      /* private mode or full: the tab is only not kept */
    }
  }, []);
  return [tab, choose];
}

/** The open dock's tab strip (WAI-ARIA tabs: arrows, Home and End move and choose). */
export function DockTabStrip({ tab, onTab }: { tab: FftDockTab; onTab: (tab: FftDockTab) => void }) {
  const { t } = useI18n();
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = DOCK_TABS.findIndex((d) => d.id === tab);
    const n = DOCK_TABS.length;
    const j = e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
    if (j < 0) return;
    e.preventDefault();
    onTab(DOCK_TABS[j].id);
    (e.currentTarget.querySelector(`#fft-dock-tab-${DOCK_TABS[j].id}`) as HTMLElement | null)?.focus();
  };
  return (
    <div className={r.dockBar} role="tablist" aria-label={t('fft.dock.tabs')} onKeyDown={onKeyDown}>
      {DOCK_TABS.map((d) => (
        <button
          key={d.id}
          id={`fft-dock-tab-${d.id}`}
          type="button"
          role="tab"
          aria-selected={tab === d.id}
          aria-controls="fft-dock-panel"
          tabIndex={tab === d.id ? 0 : -1}
          className={r.dockTab}
          data-testid={`fft-dock-tab-${d.id}`}
          onClick={() => onTab(d.id)}
        >
          {d.icon}
          {t(d.label)}
        </button>
      ))}
    </div>
  );
}

/** The closed dock's tabs on the status line: each opens the dock at its tab. */
export function StatusDockTabs({ onOpen }: { onOpen: (tab: FftDockTab) => void }) {
  const { t } = useI18n();
  return (
    <span role="group" aria-label={t('fft.dock.tabs')} className={r.statusTabs}>
      {DOCK_TABS.map((d) => {
        const name = t('fft.dock.open', { tab: t(d.label) });
        return (
          <button
            key={d.id}
            type="button"
            aria-controls="fft-dock"
            aria-label={name}
            title={name}
            data-testid={`fft-status-tab-${d.id}`}
            className={shell.toolBtn}
            onClick={() => onOpen(d.id)}
          >
            {d.icon}
          </button>
        );
      })}
    </span>
  );
}
