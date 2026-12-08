import { useCallback, useMemo, useState, useSyncExternalStore } from 'react';
import type { PointerEventHandler, ReactNode } from 'react';
import type { FftWorkspace } from '../../lib/fft/state/doc';
import type { SaveState } from '../../lib/fft/state/autosave';
import { FFT_SHELL } from '../../lib/fft/layout';
import { useI18n } from '../../lib/ui/i18n';
import { shownWaits, SHOW_AFTER_MS } from '../../lib/waits/registry';
import shell from '../../styles/FftShell.module.css';
import { useShellLayout, type SplitterProps } from '../Plotter/useShellLayout';
import { IconDockDown, IconDockUp, IconPanelLeft, IconPanelRight } from '../Plotter/PlotterIcons';
import FftTitleBar from './FftTitleBar';
import { fftWaitText, useFftWaits, useWaitNow } from './FftWait';
import { ReceivedStatus, type ReceivedNote } from './FftNotes';
import { UndoRedo } from './fftStore';
import type { PlotHosts } from './PlotStage';
import { DockTabStrip, StatusDockTabs, useDockTab, type DockHost } from './dock';

/** The places the shell gives the panels' parts (U1c-1): the plot's tabs and choices, readout and exports, and the
 *  dock's chosen tab (U1c-2b: Harmonics table, Spurs, Window figures). */
export type ShellHosts = PlotHosts & { dock: DockHost };

type Places = { toolbar: HTMLElement | null; readout: HTMLElement | null; exports: HTMLElement | null; dock: HTMLElement | null };

/** A value the status line reads without re-rendering the page (the autosave's state). */
export interface Signal<T> {
  get: () => T;
  set: (v: T) => void;
  subscribe: (fn: () => void) => () => void;
}

export function createSignal<T>(value: T): Signal<T> {
  const fns = new Set<() => void>();
  return {
    get: () => value,
    set: (v) => {
      if (v === value) return;
      value = v;
      fns.forEach((f) => f());
    },
    subscribe: (fn) => (fns.add(fn), () => void fns.delete(fn)),
  };
}

export interface FftShellProps {
  workspace: FftWorkspace;
  onWorkspaceChange: (ws: FftWorkspace) => void;
  dataset?: string;
  /** The analysis shown as `data-*` on `fft-shell`, for the harnesses. */
  data: Record<string, string | number | undefined>;
  onPointerDownCapture?: PointerEventHandler<HTMLDivElement>;
  /** Notes over the plot's row (session, link, worker lost, storage full). */
  notes: ReactNode;
  /** Dialogs and the floating wait (Coherent setup, FftWaitBar). */
  overlays: ReactNode;
  /** The analyzer's regions, given the places for their parts once the shell has laid them out. */
  regions: (hosts: ShellHosts) => { left: ReactNode; stage: ReactNode; right: ReactNode };
  /** Compare, Examples and Theory, as pages under the title bar until U1c-3 merges them. */
  page: ReactNode;
  summary: string | null;
  received: ReceivedNote | null;
  saved: Signal<SaveState | null>;
}

function Splitter({ label, props }: { label: string; props: SplitterProps }) {
  return <div {...props} className={shell.splitter} aria-label={label} title={label} data-testid={`fft-splitter-${props['data-pane']}`} />;
}

/** The status line's wait: what runs, in words, once it has run `SHOW_AFTER_MS` (the floating pill has the rest). */
function StatusWait() {
  const { t } = useI18n();
  const list = useFftWaits();
  const now = useWaitNow(list.length > 0);
  const w = shownWaits(list, now, SHOW_AFTER_MS)[0];
  return w ? <span className={shell.statusItem} data-testid="fft-status-wait">{fftWaitText(t, w.what)}…</span> : null;
}

function SavedState({ saved }: { saved: Signal<SaveState | null> }) {
  const { t } = useI18n();
  const s = useSyncExternalStore(saved.subscribe, saved.get, () => null);
  if (!s) return null;
  return <span className={shell.statusItem} data-testid="fft-save-state" data-state={s}>{t(`fft.shell.${s}`)}</span>;
}

/**
 * The FFT studio shell (U1c-1, docs/fft/design.md §3), on the plotter's layout code: title bar, one toolbar row,
 * `<main>` with Data & Setup | splitter | the plot | splitter | Results, the dock (U1c-2b: tabs Harmonics table, Spurs,
 * Window figures, the chosen one kept in ys.fft.dock.v1; closed it takes no row and its tabs on the status line open it) and the status line (the hover readout or hint, the wait, the
 * analysis in short, the received note of P24, the saved state). Sizes and open panels are kept in
 * `ys.fft.layout.v1` (lib/fft/layout.ts), read before the first paint. Breakpoints as the plotter's: from 1280 px every
 * region beside the plot; 1024–1279 Results overlays the plot when opened; 768–1023 both panels do; below 768 the
 * regions stack and the page scrolls (U5 makes the phone layout).
 */
export default function FftShell(p: FftShellProps) {
  const { t } = useI18n();
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const panels = useMemo(() => ({ leftCollapsed, rightCollapsed, setLeftCollapsed, setRightCollapsed }), [leftCollapsed, rightCollapsed]);
  const L = useShellLayout(panels, FFT_SHELL);
  const [places, setPlaces] = useState<Places>({ toolbar: null, readout: null, exports: null, dock: null });
  const host = useCallback((k: keyof Places) => (el: HTMLElement | null) => setPlaces((h) => (h[k] === el ? h : { ...h, [k]: el })), []);
  // One ref callback per place, made once, so React does not call them again on every render.
  const refs = useMemo(() => ({ toolbar: host('toolbar'), readout: host('readout'), exports: host('exports'), dock: host('dock') }), [host]);
  const [dockTab, setDockTab] = useDockTab();
  const { setOpen } = L;
  const showDock = useCallback((tab: Parameters<typeof setDockTab>[0]) => {
    setDockTab(tab);
    setOpen('dock', true);
  }, [setDockTab, setOpen]);
  // On a phone the dock is stacked under the plot, so its tab is seen whether or not it was opened.
  const dockShown = L.dockOpen || L.mode === 'phone';
  // The same object while nothing in it changes, so the memoised plot does not re-render for a shell render.
  const hosts = useMemo<ShellHosts>(
    () => ({ toolbar: places.toolbar, readout: places.readout, exports: places.exports, dock: { el: places.dock, tab: dockTab, shown: dockShown, show: showDock } }),
    [places, dockTab, dockShown, showDock],
  );
  const analyzer = p.workspace === 'analyzer';
  const r = analyzer ? p.regions(hosts) : null;
  const dataAttrs = Object.fromEntries(Object.entries(p.data).map(([k, v]) => [`data-${k}`, v]));

  const toggle = (pane: 'left' | 'right' | 'dock', open: boolean, show: string, hide: string, icon: ReactNode) => (
    <button
      type="button"
      className={shell.toolBtn}
      data-testid={`fft-toggle-${pane}`}
      aria-expanded={open}
      aria-controls={FFT_SHELL.ids[pane]}
      aria-label={open ? hide : show}
      title={open ? hide : show}
      onClick={() => L.setOpen(pane, !open)}
    >
      {icon}
    </button>
  );

  return (
    <div
      ref={L.shellRef}
      className={shell.shell}
      style={L.style}
      data-testid="fft-shell"
      data-mode={L.mode}
      data-workspace={p.workspace}
      data-left-open={leftCollapsed ? undefined : ''}
      data-right-open={rightCollapsed ? undefined : ''}
      data-dock-open={L.dockOpen ? '' : undefined}
      onPointerDownCapture={p.onPointerDownCapture}
      {...dataAttrs}
    >
      <FftTitleBar workspace={p.workspace} onWorkspaceChange={p.onWorkspaceChange} dataset={p.dataset} />
      <div className={shell.notes}>{p.notes}</div>
      {analyzer ? (
        <>
          <div className={shell.toolbarRow} data-testid="fft-toolbar-row" role="region" aria-label={t('fft.shell.toolbar')}>
            {toggle('left', !leftCollapsed, t('fft.shell.showLeft'), t('fft.shell.hideLeft'), <IconPanelLeft />)}
            <div ref={refs.toolbar} className={shell.toolbarPlot} />
            <div ref={refs.exports} className={shell.toolbarExports} role="group" aria-label={t('fft.shell.exports')} />
            <UndoRedo />
            {toggle('right', !rightCollapsed, t('fft.shell.showRight'), t('fft.shell.hideRight'), <IconPanelRight />)}
          </div>
          <main id="main-content" ref={L.bodyRef} className={shell.body}>
            <div className={shell.mainRow} data-testid="fft-stage-row">
              <div id={FFT_SHELL.ids.left} className={shell.left} role="region" aria-label={t('fft.shell.left')} data-testid="fft-left-pane">
                <div className={shell.paneBody}>{r?.left}</div>
              </div>
              <Splitter label={t('fft.shell.splitLeft')} props={L.splitter('left')} />
              <div className={shell.stage} data-testid="fft-stage">{r?.stage}</div>
              <Splitter label={t('fft.shell.splitRight')} props={L.splitter('right')} />
              <div id={FFT_SHELL.ids.right} className={shell.right} role="region" aria-label={t('fft.shell.right')} data-testid="fft-right-pane">
                <div className={shell.paneBody} data-testid="fft-results-pane">{r?.right}</div>
              </div>
            </div>
            <Splitter label={t('fft.shell.splitDock')} props={L.splitter('dock')} />
            <div id={FFT_SHELL.ids.dock} className={shell.dock} data-testid="fft-dock" data-tab={dockTab} role="region" aria-label={t('fft.shell.dock')}>
              <DockTabStrip tab={dockTab} onTab={setDockTab} />
              <div
                id="fft-dock-panel"
                ref={refs.dock}
                className={shell.dockPanel}
                role="tabpanel"
                aria-labelledby={`fft-dock-tab-${dockTab}`}
                data-testid="fft-dock-panel"
                data-tab={dockTab}
              />
            </div>
          </main>
          <div className={shell.status} data-testid="fft-status-line" role="region" aria-label={t('fft.shell.status')}>
            <span ref={refs.readout} className={shell.statusHint} data-testid="fft-status-hint" />
            <StatusWait />
            {p.received && <ReceivedStatus note={p.received} />}
            {p.summary && (
              <span className={shell.statusSummary} data-testid="fft-status-summary" title={p.summary}>
                {p.summary}
              </span>
            )}
            <SavedState saved={p.saved} />
            {!L.dockOpen && L.mode !== 'phone' && <StatusDockTabs onOpen={showDock} />}
            {toggle('dock', L.dockOpen, t('fft.shell.showDock'), t('fft.shell.hideDock'), L.dockOpen ? <IconDockDown /> : <IconDockUp />)}
          </div>
        </>
      ) : (
        <main id="main-content" className={shell.pageMain}>
          {p.page}
        </main>
      )}
      {p.overlays}
    </div>
  );
}
