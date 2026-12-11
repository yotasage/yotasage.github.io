import { useCallback, useMemo, useState, useSyncExternalStore } from 'react';
import type { PointerEventHandler, ReactNode } from 'react';
import type { SaveState } from '../../lib/fft/state/autosave';
import { FFT_SHELL } from '../../lib/fft/layout';
import { useI18n } from '../../lib/ui/i18n';
import { shownWaits, SHOW_AFTER_MS } from '../../lib/waits/registry';
import shell from '../../styles/FftShell.module.css';
import { useShellLayout, type SplitterProps } from '../Plotter/useShellLayout';
import { IconDockDown, IconDockUp, IconHelpCircle, IconPanelLeft, IconPanelRight } from '../Plotter/PlotterIcons';
import FftTitleBar from './FftTitleBar';
import { fftWaitText, useFftWaits, useWaitNow } from './FftWait';
import { ReceivedStatus, type ReceivedNote } from './FftNotes';
import { UndoRedo } from './fftStore';
import type { PlotHosts } from './PlotStage';
import { DockTabStrip, StatusDockTabs, useDockTab, type DockHost } from './dock';
import { useFftSheets } from './fftSheets';
import { KeySheet, PhoneNav, PhoneTopBar, SheetHead } from './lazy';
import { keyAttrs, useKeyActions, useMac } from './useFftKeys';
import { WorkspaceTabs, type Workspace } from './theoryTab';

/** The places the shell gives the panels' parts (U1c-1): the plot's tabs and choices, readout and exports, and the
 *  dock's chosen tab (U1c-2b: Harmonics table, Spurs, Window figures). */
/** U4c-1: `showSetup` opens the Data & Setup pane (the f₀ row's coherence line opens its home there). */
export type ShellHosts = PlotHosts & { dock: DockHost; showSetup: () => void };

type Places = { toolbar: HTMLElement | null; readout: HTMLElement | null; exports: HTMLElement | null; dock: HTMLElement | null; views: HTMLElement | null };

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
  /** U7 (D40): the Theory tab's view while it shows (TheoryView, else null): the analyzer stays laid out under it,
   *  hidden and inert; and the Analyzer · Theory tabs' choice. */
  theory: ReactNode;
  onTab: (ws: Workspace) => void;
  /** X1b-1a: the title bar's Start button shows the start screen (over the work, with Continue). */
  onStart: () => void;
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
  const now = useWaitNow(list.length > 0, list);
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
 * region beside the plot; 1024–1279 Results overlays the plot when opened; 768–1023 both panels do; below 768 (U5a,
 * design.md §5, ./FftPhone) the plot fills the screen under a top bar with More, and Data & Setup, Results and the dock
 * are bottom sheets opened from a bottom bar, one at a time.
 */
export default function FftShell(p: FftShellProps) {
  const { t } = useI18n();
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const panels = useMemo(() => ({ leftCollapsed, rightCollapsed, setLeftCollapsed, setRightCollapsed }), [leftCollapsed, rightCollapsed]);
  const L = useShellLayout(panels, FFT_SHELL);
  const [places, setPlaces] = useState<Places>({ toolbar: null, readout: null, exports: null, dock: null, views: null });
  const host = useCallback((k: keyof Places) => (el: HTMLElement | null) => setPlaces((h) => (h[k] === el ? h : { ...h, [k]: el })), []);
  // One ref callback per place, made once, so React does not call them again on every render.
  const refs = useMemo(() => ({ toolbar: host('toolbar'), readout: host('readout'), exports: host('exports'), dock: host('dock'), views: host('views') }), [host]);
  const [dockTab, setDockTab] = useDockTab();
  const { setOpen } = L;
  const showDock = useCallback((tab: Parameters<typeof setDockTab>[0]) => {
    setDockTab(tab);
    setOpen('dock', true);
  }, [setDockTab, setOpen]);
  const phone = L.mode === 'phone';
  // U5a: on a phone the panes and the dock are sheets; their open state is the panes' own.
  const sheets = useFftSheets({ phone, leftOpen: !leftCollapsed, rightOpen: !rightCollapsed, dockOpen: L.dockOpen, setOpen });
  const dockShown = L.dockOpen;
  // The same object while nothing in it changes, so the memoised plot does not re-render for a shell render.
  const showResults = useCallback(() => setOpen('right', true), [setOpen]);
  const showSetup = useCallback(() => setOpen('left', true), [setOpen]);
  const hosts = useMemo<ShellHosts>(
    () => ({ toolbar: places.toolbar, readout: places.readout, exports: places.exports, views: phone ? places.views : null, dock: { el: places.dock, tab: dockTab, shown: dockShown, show: showDock }, showResults, showSetup }),
    [places, phone, dockTab, dockShown, showDock, showResults, showSetup],
  );
  const r = p.regions(hosts);
  // U7 (D40): while Theory shows, the analyzer's parts under it are hidden and inert (still laid out at their size);
  // on a phone the top bar stays above the view with its tabs (PhoneTopBar hides the rest), and so do the notes.
  const away = p.theory != null;
  const off = away ? { inert: true, 'data-away': '' } : {};
  const deskOff = phone ? {} : off;
  const tabs = <WorkspaceTabs theory={away} onTab={p.onTab} />;
  // X2b-2: the shortcut sheet (a chunk of its own), opened by `?` (registered here, so the key works before the chunk
  // is there), the toolbar's button and the palette's row.
  const [keysShown, setKeysShown] = useState(false);
  useKeyActions({ 'help.shortcuts': () => setKeysShown(true) });
  const mac = useMac();
  const helpKeys = keyAttrs('help.shortcuts', mac);
  const helpWord = t('fft.shell.shortcuts');
  // The shortcuts button: at the toolbar row's end, on a phone in More's panel (./FftPhone.tsx).
  const helpBtn = (
    <button
      type="button"
      className={`${shell.toolBtn} ${shell.helpBtn}`}
      data-testid="fft-open-shortcuts"
      aria-haspopup="dialog"
      aria-label={helpWord}
      aria-keyshortcuts={helpKeys.aria}
      title={`${helpWord} (${helpKeys.hint})`}
      onClick={() => setKeysShown(true)}
    >
      <IconHelpCircle />
    </button>
  );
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
      data-left-open={leftCollapsed ? undefined : ''}
      data-right-open={rightCollapsed ? undefined : ''}
      data-dock-open={L.dockOpen ? '' : undefined}
      data-sheet={sheets.open ?? undefined}
      data-sheet-size={sheets.open ? sheets.size : undefined}
      data-theory={away ? '' : undefined}
      onPointerDownCapture={p.onPointerDownCapture}
      {...dataAttrs}
    >
      <FftTitleBar dataset={p.dataset} tabs={phone ? null : tabs} onStart={p.onStart} />
      {/* The Analyzer tab's panel: no box of its own (display: contents), its parts are the shell's grid rows. U7c
          (BL319): no name, as the Theory's panel, since axe's region rule counts a named element as content outside a
          landmark; its parts are named landmarks themselves. */}
      <div id="fft-ws-panel-analyzer" role="tabpanel" className={shell.contents}>
      {/* R1a: below 1360 px the title bar's status note (./FftNote.tsx) lies in this row's top, which keeps its height
          free (styles/FftShell.module.css `.noteRow`); from 1360 px it is in the title bar's own row. */}
      <div className={shell.noteRow} {...deskOff}>
        <div className={shell.notes}>{p.notes}</div>
      </div>
      <div className={shell.toolbarRow} data-testid="fft-toolbar-row" data-phone={phone ? '' : undefined} role="region" aria-label={t('fft.shell.toolbar')} {...deskOff}>
        {phone ? (
          <PhoneTopBar views={refs.views} toolbar={refs.toolbar} exports={refs.exports} tabs={tabs} away={away} help={helpBtn} />
        ) : (
          <>
            {toggle('left', !leftCollapsed, t('fft.shell.showLeft'), t('fft.shell.hideLeft'), <IconPanelLeft />)}
            <div ref={refs.toolbar} className={shell.toolbarPlot} />
            <div ref={refs.exports} className={shell.toolbarExports} role="group" aria-label={t('fft.shell.exports')} />
            {/* X2b-2: Undo, Redo and Keyboard shortcuts close together, as the plotter's end group, so the row keeps one line at 1280 px. */}
            <div className={shell.endGroup}>
            <UndoRedo />
            {helpBtn}
            </div>
            {toggle('right', !rightCollapsed, t('fft.shell.showRight'), t('fft.shell.hideRight'), <IconPanelRight />)}
          </>
        )}
      </div>
      <main id="main-content" ref={L.bodyRef} className={shell.body} {...off}>
        <div className={shell.mainRow} data-testid="fft-stage-row">
          <div id={FFT_SHELL.ids.left} className={shell.left} role="region" aria-label={t('fft.shell.left')} data-testid="fft-left-pane">
            {phone && <SheetHead id="left" title={t('fft.shell.left')} sheets={sheets} />}
            <div className={shell.paneBody}>{r.left}</div>
          </div>
          <Splitter label={t('fft.shell.splitLeft')} props={L.splitter('left')} />
          <div className={shell.stage} data-testid="fft-stage">{r.stage}</div>
          <Splitter label={t('fft.shell.splitRight')} props={L.splitter('right')} />
          <div id={FFT_SHELL.ids.right} className={shell.right} role="region" aria-label={t('fft.shell.right')} data-testid="fft-right-pane">
            {phone && <SheetHead id="right" title={t('fft.shell.right')} sheets={sheets} />}
            <div className={shell.paneBody} data-testid="fft-results-pane">{r.right}</div>
          </div>
        </div>
        <Splitter label={t('fft.shell.splitDock')} props={L.splitter('dock')} />
        <div id={FFT_SHELL.ids.dock} className={shell.dock} data-testid="fft-dock" data-tab={dockTab} role="region" aria-label={t('fft.shell.dock')}>
          {phone && <SheetHead id="dock" title={t('fft.sheet.dock')} sheets={sheets} />}
          <DockTabStrip tab={dockTab} onTab={setDockTab} />
          <div
            id="fft-dock-panel"
            ref={refs.dock}
            className={shell.dockPanel}
            role="tabpanel"
            aria-labelledby={`fft-dock-tab-${dockTab}`}
            // U6b-1 (axe scrollable-region-focusable): a tab that holds only a table scrolls by keys from here.
            tabIndex={0}
            data-testid="fft-dock-panel"
            data-tab={dockTab}
          />
        </div>
      </main>
      <div className={shell.status} data-testid="fft-status-line" role="region" aria-label={t('fft.shell.status')} {...off}>
        <span ref={refs.readout} className={shell.statusHint} data-testid="fft-status-hint" />
        <StatusWait />
        {p.received && <ReceivedStatus note={p.received} />}
        {p.summary && (
          <span className={shell.statusSummary} data-testid="fft-status-summary" title={p.summary}>
            {p.summary}
          </span>
        )}
        <SavedState saved={p.saved} />
        {!L.dockOpen && !phone && <StatusDockTabs onOpen={showDock} />}
        {!phone && toggle('dock', L.dockOpen, t('fft.shell.showDock'), t('fft.shell.hideDock'), L.dockOpen ? <IconDockDown /> : <IconDockUp />)}
      </div>
      <div className={shell.contents} {...off}>
        {phone && <PhoneNav sheets={sheets} />}
        {p.overlays}
      </div>
      </div>
      {p.theory}
      {keysShown && <KeySheet mac={mac} onClose={() => setKeysShown(false)} />}
    </div>
  );
}
