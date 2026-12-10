/**
 * L6a: the INL & DNL analyser's studio shell (D14, design.md "The shell"; the pattern of
 * components/Plotter/PlotterShell.tsx): title bar, the status note, toolbar row, Logs | canvas | Inspector with
 * splitters, the dock and the status line with the waits, filling the window (100dvh) above the site footer. Files
 * open from the picker, a drop anywhere on the page or a paste (Ctrl+V); Ctrl+Z / Ctrl+Shift+Z undo and redo the
 * hand edits. Below 768 px the Logs panel, the Inspector and the dock are bottom sheets opened from a bottom bar.
 * L7b: the pick (a code, visit or run, BL252) shared by the overview, the dock's tables and the summary (Escape
 * clears it), the dock's tab and log, and the warnings on the status line, each leading to its place.
 * V1a (D27–D30): Logs & Setup on the left (the Logs panel, then the Inspector's sections, one scrolling column), the
 * stage with one chart at full height and the overview as its Sweep tab, the Results rail on the right (the summary
 * tiles and the ADC tiles); F (or the Sweep tab's fullscreen button) is the stage's fullscreen for every chart.
 * V1c (D32): the rail is ResultsRail (a group per source, the shown one open) with the warnings count in its head,
 * which opens the dock's Notes.
 * V1d (D28): on a phone the bottom bar has Setup, Results and Dock. P3 (D49): the title bar's tabs "Analyser · Theory"
 * (useTheoryTab.ts; E5a: · Export, ExportTab.tsx, the same way); the Theory tab (TheoryTab.tsx) covers the analyser's place, which stays laid out under it, hidden
 * and inert (`.work[data-off]`), its key handlers off. H2a (D40): the headline strip (HeadlineSlot.tsx) is the stage's first row on every tab and width, its
 * toggle in the toolbar.
 * W4b-1 (D61, D62): the right panel has the tabs Results · Inspector (the tab kept in `inl.layout.v3`); the Inspector
 * (InlInspector.tsx in the plotter's InspectorFrame) moved there from the left panel, which holds Logs alone; a row's or
 * the pair's press and every trace opening show the Inspector tab, a headline tile's press Results; closed at wide or
 * medium width the right panel is the frame's narrow rail; the phone bar has Data, Results, Inspector and Tables.
 * W4b-2 (D64): the Inspector is the part `inspector` (inspectorPart.tsx), asked for by the tab and at once by an opening.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { InspectorFrame } from '../Plotter/inspector/Frame';
import { useI18n } from '../../lib/ui/i18n';
import ToolbarMenu, { MenuItem, MenuSeparator } from '../Plotter/ToolbarMenu';
import { IconDownload, IconFolderOpen, IconHelpCircle, IconPanelLeft, IconPanelRight, IconRedo, IconUndo, IconX } from './InlIcons';
import tb from '../../styles/PlotterToolbar.module.css';
import s from '../../styles/InlShell.module.css';
import type InlDockComponent from './InlDock';
import type { DockProps } from './InlDock';
import { DOCK_TABS, type DockTab } from './dockTabs';
import { INSPECTOR, InspectorPart } from './inspectorPart';
import { LOOK } from './lookPart';
import InlTitleBar from './InlTitleBar';
import InlWait from './InlWait';
import { SessionBits, SessionItems } from './FileSession';
import type KeyMapComponent from './KeyMap';
import FigureButton from './FigureButton';
import { part, PartLoading, prefetchParts, usePart } from './lazyPart';
import ViewTools, { ViewHint } from './ViewTools';
import { SweepShow } from './ChartStrip';
import { installViewKeys } from './plotViews';
import { openTrace, setTraceOpener, syncLooks, type LookCommit } from './plotLooks';
import { installNoteKeys, syncNotes, type NoteCommit } from './plotNotes';
import { NOTES } from './notesPart';
import { EMPTY_PLOTS, plotUndoLabel, type KindLook, type PlotNote, type PlotWords } from '../../lib/inl/plot/plotState';
import { useSessionFile } from './useSessionFile';
import LogsPanel, { logName, shownPair } from './LogsPanel';
import LeftPanel, { useLeftTab } from './LeftPanel';
import { RemoveNote } from './LogRemove';
import Overview, { SWEEP_KEY } from './Overview';
import ResultCharts from './ResultCharts';
import SourceSwitch from './SourceSwitch';
import ResultsRail, { RailWarnings } from './ResultsRail';
import HeadlineSlot, { HeadToggle, prefetchHead, useHeadDoc } from './HeadlineSlot';
import TheoryTab from './TheoryTab';
import { analyserOff, sessionTopic, useTheoryTab } from './useTheoryTab';
import ExportTab, { useExportHold } from './ExportTab';
import type { BibEntry } from '../../lib/bibtex';
import type AdcBoxComponent from './AdcBox';
import { adcShownAll, adcShownOf } from './adcView';
import { resultSources, shownSource } from './resultSources';
import StartArea from './StartArea';
import RecentLogs from './RecentLogs';
import { useInlMemory } from './useInlMemory';
import { pickPref, setViewPref, viewPrefs } from '../../lib/inl/memory/prefs';
import { aheadWords } from './ClockChip';
import { RIGHT_TABS, useInlLayout, type InlPane, type RightTab, type SplitterProps } from './useInlLayout';
import { useInlSession, type InlSession, type OpenedListener } from './useInlSession';
import { laneMetas } from './overviewLanes';
import { inlWarnings, type InlPick, type InlWarning, type OverviewFocus } from './warnings';
import ts from '../../styles/InlTables.module.css';
import rs from '../../styles/InlResults.module.css';
import ps from '../../styles/InlPanels.module.css';

const NO_LOOKS: Readonly<Record<string, KindLook>> = Object.freeze({});
const NO_NOTES: Readonly<Record<string, readonly PlotNote[]>> = Object.freeze({});

function Splitter({ label, props, hidden }: { label: string; props: SplitterProps; hidden?: boolean }) {
  return <div {...props} className={s.splitter} aria-label={label} title={label} data-hidden={hidden ? '' : undefined} data-testid={`inl-splitter-${props['data-pane']}`} />;
}

function SheetHead({ title, tabs, onClose, onSwipe }: { title: string; tabs?: ReactNode; onClose(): void; onSwipe(dy: number): void }) {
  const { t } = useI18n();
  const start = useRef<number | null>(null);
  return (
    <div
      className={s.sheetHead}
      onPointerDown={(e: ReactPointerEvent<HTMLDivElement>) => {
        start.current = e.clientY;
      }}
      onPointerUp={(e) => {
        if (start.current !== null && Math.abs(e.clientY - start.current) > 8) onSwipe(e.clientY - start.current);
        start.current = null;
      }}
    >
      <span className={s.sheetGrip} aria-hidden="true" />
      {tabs ?? <h2 className={s.sheetTitle}>{title}</h2>}
      <button type="button" className={s.sheetBtn} onClick={onClose} aria-label={t('inl.shell.close', { what: title })}>
        <IconX />
      </button>
    </div>
  );
}

// V6d (B-JS): the key map loads on its first opening; its wait is on the status line (lazyPart.tsx).
// @ts-expect-error TS2835: TypeScript wants a file extension in import(), which Turbopack does not resolve (CLAUDE.md).
const KEYS = part('keys', () => import('./KeyMap') as Promise<{ default: typeof KeyMapComponent }>);

function KeyMapPart({ open, onClose }: { open: boolean; onClose(): void }) {
  const k = usePart(KEYS, open);
  return open && k.mod ? <k.mod.default open onClose={onClose} /> : null;
}

// V6d: the dock's tables load on its first opening, the wait shown in the dock and on the status line.
// @ts-expect-error TS2835, as KEYS.
const DOCK = part('dock', () => import('./InlDock') as Promise<{ default: typeof InlDockComponent }>);

function DockPart(props: DockProps) {
  const d = usePart(DOCK);
  return d.mod ? <d.mod.default {...props} /> : <PartLoading name="dock" failed={d.failed} />;
}

// V6d: the ADC charts load with the first ADC log shown (fetched while the files are read), the wait in their place.
// @ts-expect-error TS2835, as KEYS.
const ADC = part('adc', () => import('./AdcBox') as Promise<{ default: typeof AdcBoxComponent }>);

function AdcPart(props: Parameters<typeof AdcBoxComponent>[0]) {
  const a = usePart(ADC);
  return a.mod ? <a.mod.default {...props} /> : <PartLoading name="adc" failed={a.failed} />;
}

function sessionName(x: InlSession): string | null {
  const logs = x.logs?.logs ?? [];
  if (!logs.length) return null;
  const sp = x.candidate ? null : shownPair(x);
  if (sp) return `${logName(x.edit, sp.p)} − ${logName(x.edit, sp.n)}`;
  return logs.map((l) => logName(x.edit, l)).join(', ');
}

function chips(x: InlSession, t: ReturnType<typeof useI18n>['t']): string[] {
  const out: string[] = [];
  const r = x.result;
  if (!r) return out;
  const levels = r.logs[0]?.levels.value?.levels.length;
  if (levels) out.push(t('inl.chip.levels', { n: levels }));
  const sp = shownPair(x);
  if (sp) {
    const pr = sp.pa.pair.value!;
    out.push(aheadWords(t, logName(x.edit, sp.p), logName(x.edit, sp.n), -pr.clock.offsetMs));
    if (!x.candidate) out.push(t('inl.chip.pair', { p: logName(x.edit, sp.p), n: logName(x.edit, sp.n) }));
  }
  const line = r.logs[0]?.linearity.value?.linearity.table.chosen?.kind;
  if (line) out.push(t(`inl.line.${line}`));
  return out;
}

export default function InlTool({ references }: { references: BibEntry[] }) {
  const { t } = useI18n();
  // P3 (D49): the workspace (Analyser · Theory), switched by the title bar's tabs, every "i" and TermLink and the hash.
  const theory = useTheoryTab();
  const onTheory = theory.ws === 'theory';
  // E5a (D80): the Export tab's doc, kept here so it lives across tab switches.
  const exportHold = useExportHold();
  const openedRef = useRef<OpenedListener | null>(null);
  const x = useInlSession((f, p) => openedRef.current?.(f, p));
  // V4b-2: the charts' looks (plotLooks.ts) from the page state, and each change back into it as one undo entry.
  const looksRef = useRef({ x, t });
  looksRef.current = { x, t };
  const commitLooks = useRef<LookCommit>((c, next) => {
    const { x: cur, t: tr } = looksRef.current;
    cur.commitWith(plotUndoLabel(c, tr as PlotWords), (e) => ({ ...e, plots: next(e.plots ?? EMPTY_PLOTS) }));
  }).current;
  const shownLooks = x.edit.plots?.looks ?? NO_LOOKS;
  useEffect(() => syncLooks(shownLooks, commitLooks), [shownLooks, commitLooks]);
  // V5b: the charts' notes (plotNotes.ts) the same way, each add, move, edit and delete one undo entry.
  const commitNotes = useRef<NoteCommit>((label, next) => {
    const { x: cur, t: tr } = looksRef.current;
    cur.commitWith(label(tr as PlotWords), (e) => ({ ...e, plots: next(e.plots ?? EMPTY_PLOTS) }));
  }).current;
  const shownNotes = x.edit.plots?.notes ?? NO_NOTES;
  useEffect(() => syncNotes(shownNotes, commitNotes), [shownNotes, commitNotes]);
  // P2 (D56): the notes' code (the part `notes`) as soon as the page holds a note (a session file, an undo), with its wait.
  usePart(NOTES, Object.keys(shownNotes).length > 0);
  const L = useInlLayout();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [ltab, setLtab] = useLeftTab();
  // W2: a section the Inspector opens on a press in Logs (the pair's box opens Pair).
  const [reveal, setReveal] = useState<{ id: 'pair' | null; seq: number }>({ id: null, seq: 0 });
  // P5b (D52): a trace opened in the Inspector's section Trace: its log selected; W4b-1 (D61): the right panel (a
  // phone's right sheet) shown at the Inspector tab. The pair's box marks its opening (`pairSeq`) for the head "Pair · …".
  const LRef = useRef(L);
  LRef.current = L;
  const pairNext = useRef(false);
  const [pairSeq, setPairSeq] = useState<number | null>(null);
  useEffect(() => {
    setTraceOpener((tg) => {
      if (tg.id.startsWith('log:')) setSelected(tg.id.slice(4));
      if (pairNext.current) setPairSeq(tg.seq);
      pairNext.current = false;
      // W4b-2: the Inspector's part and the Trace section's at once, side by side.
      for (const p of [INSPECTOR, LOOK]) p.load().catch(() => {});
      LRef.current.showRight('inspector');
    });
    return () => setTraceOpener(null);
  }, []);
  const [noteOpen, setNoteOpen] = useState(true);
  // L8b: the note is two lines at most; what works in detail opens on demand.
  const [noteMore, setNoteMore] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [keysOpen, setKeysOpen] = useState(false);
  const [dockTab, setDockTab] = useState<DockTab>('notes');
  const [pick, setPick] = useState<InlPick | null>(null);
  const [focus, setFocus] = useState<OverviewFocus | null>(null);
  const [tableLog, setTableLog] = useState<string | null>(null);
  const [sourceId, setSourceId] = useState<string | null>(null);
  // V1a (D29, D30): the stage shows the Sweep tab (the overview) or the chart chosen in the tabs; INL opens first and
  // the kept tab wins on reload.
  const [sweep, setSweep] = useState(false);
  const showSweep = (on: boolean) => {
    setSweep(on);
    if (on) setViewPref('chart', 'sweep');
  };
  useEffect(() => {
    if (viewPrefs().chart === 'sweep') setSweep(true);
  }, []);
  const seq = useRef(0);
  const fullRef = useRef(false);
  fullRef.current = fullscreen;
  const onPick = (p: Omit<InlPick, 'seq'>) => {
    setPick({ ...p, seq: ++seq.current });
    setTableLog(p.log);
  };
  const phone = L.mode === 'phone';
  const xRef = useRef(x);
  xRef.current = x;

  const openPicker = () => fileRef.current?.click();

  // Drop anywhere on the page; Ctrl+V pastes files or text; Ctrl+Z / Ctrl+Shift+Z (Ctrl+Y) undo and redo.
  useEffect(() => {
    const hasFiles = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files');
    const over = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      setDragging(true);
    };
    const leave = (e: DragEvent) => {
      if (!e.relatedTarget) setDragging(false);
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      setDragging(false);
      const files = [...(e.dataTransfer?.files ?? [])];
      if (files.length) xRef.current.openFiles(files);
    };
    const inField = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
    const paste = (e: ClipboardEvent) => {
      if (inField(e.target) || !e.clipboardData || analyserOff()) return;
      const files = [...e.clipboardData.files];
      const text = e.clipboardData.getData('text/plain');
      if (files.length) xRef.current.openFiles(files);
      else if (text && text.includes('\n')) xRef.current.openText(text);
      else return;
      e.preventDefault();
    };
    // L7a: a field that keeps its own text history keeps Ctrl+Z; a choice or a check box hands it to the page's undo.
    const textField = (el: EventTarget | null) =>
      inField(el) && !(el instanceof HTMLSelectElement) && !(el instanceof HTMLInputElement && /^(checkbox|radio|button)$/.test(el.type));
    const key = (e: KeyboardEvent) => {
      // P3 (D49): the analyser's keys do nothing while the Theory tab shows (useTheoryTab.ts handles its Escape).
      if (analyserOff()) return;
      // L14b: `?` opens the key map (not while typing; the dialog's own Esc is handled before this one).
      if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey && !inField(e.target)) {
        e.preventDefault();
        setKeysOpen(true);
        return;
      }
      // V1a (D29): F is the stage's fullscreen for every chart (not while typing, nor with nothing open).
      if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey && !e.altKey && !inField(e.target) && xRef.current.phase === 'ready') {
        e.preventDefault();
        setFullscreen((v) => !v);
        return;
      }
      if (e.key === 'Escape' && !inField(e.target) && !e.defaultPrevented) {
        if (fullRef.current) setFullscreen(false);
        else setPick(null);
      }
      if (!(e.ctrlKey || e.metaKey) || e.altKey || textField(e.target)) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) xRef.current.undo();
      else if ((k === 'z' && e.shiftKey) || k === 'y') xRef.current.redo();
      else if (k === 'o') fileRef.current?.click();
      else return;
      e.preventDefault();
    };
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    document.addEventListener('paste', paste);
    window.addEventListener('keydown', key);
    // V4b-1: the view keys (V, H, Z, R, Y, B, Shift+B, +, -, Space held) on the chart shown.
    const offView = installViewKeys(() => xRef.current.phase === 'ready' && !analyserOff());
    // V5b: Delete or Backspace deletes the selected note, Escape lets it go.
    const offNotes = installNoteKeys();
    return () => {
      offView();
      offNotes();
      window.removeEventListener('dragover', over);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
      document.removeEventListener('paste', paste);
      window.removeEventListener('keydown', key);
    };
  }, []);

  const pasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text.trim()) x.openText(text);
    } catch {
      window.alert(t('inl.open.pasteKeys'));
    }
  };

  const empty = x.phase !== 'ready';
  // W5d (D60): one copy of the recent logs: in the Data tab while it is on screen, else in the start area.
  const memInData = L.leftShown && ltab === 'data';
  // V6d: the parts loaded on first use are fetched while the first files are read, when the page is idle.
  const opened = x.phase !== 'empty';
  useEffect(() => (opened ? prefetchParts() : undefined), [opened]);
  // H2a (D46): the headline strip's chunk at page start; its config kept (collapse is a view, D43).
  useEffect(prefetchHead, []);
  const paneTitle: Record<InlPane, string> = { left: t('inl.shell.left'), right: t('inl.shell.right'), dock: t('inl.dock.title') };
  // W4b-1 (D61): the right panel's tabs (WAI-ARIA, arrows, Home and End), in its head or a phone's sheet head.
  const rtab = L.layout.rightTab;
  const tabName = (k: RightTab) => t(k === 'results' ? 'inl.shell.results' : 'inl.insp.title');
  const onTabKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const n = RIGHT_TABS.length;
    const i = RIGHT_TABS.indexOf(rtab);
    const j = e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i + n - 1) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
    if (j < 0) return;
    e.preventDefault();
    L.setRightTab(RIGHT_TABS[j]);
    e.currentTarget.querySelectorAll<HTMLElement>('[role=tab]')[j]?.focus();
  };
  const rightTabs = (
    <div className={s.rTabs} role="tablist" aria-label={t('inl.shell.right')} onKeyDown={onTabKey} data-testid="inl-right-tabs">
      {RIGHT_TABS.map((k) => (
        <button key={k} type="button" role="tab" id={`inl-right-tab-${k}`} aria-selected={rtab === k} aria-controls={`inl-right-panel-${k}`} tabIndex={rtab === k ? 0 : -1} className={s.rTab} onClick={() => L.setRightTab(k)} data-testid={`inl-right-tab-${k}`}>
          {tabName(k)}
        </button>
      ))}
    </div>
  );
  const head = (pane: InlPane, tabs?: ReactNode) => (phone ? <SheetHead title={paneTitle[pane]} tabs={pane === 'right' ? rightTabs : tabs} onClose={() => L.close(pane)} onSwipe={L.swipe} /> : null);
  const statusChips = chips(x, t);
  const warns = inlWarnings(x, t);
  const metas = laneMetas(x);
  // L8a: the result sources (the pair's differential first, then each log), shared by the charts, tiles and Codes tab.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const sources = useMemo(() => resultSources(x), [x.result, x.logs, x.edit, x.candidate, x.pairKey]);
  const source = shownSource(sources, sourceId);
  // L11b: the logs in an ADC mode; the shared choice names the one shown (else the first), and the Codes tab shows it
  // when it is chosen or no DAC source is left.
  const adcAll = useMemo(() => adcShownAll(x), [x.adc, x.logs, x.edit]);
  const adcShown = adcShownOf(adcAll, sourceId);
  const adcCodes = adcAll.find((a) => a.id === sourceId) ?? (sources.length === 0 ? adcShown : null);
  // L9a: the session file and the settings link; a session's view picks its source and code.
  const ses = useSessionFile(x, (v, file) => {
    // P3 (D49): a session saved on the Theory tab opens it (at its topic); older files leave the workspace as it is.
    if (file.workspace === 'theory') theory.restore(sessionTopic(file.theoryTopic));
    else if (file.workspace === 'export') theory.showExport();
    if (v.source) setSourceId(v.source);
    // L11c: a session's source may be an ADC log; its pick is then on that log.
    const log = sources.find((q) => q.id === v.source)?.log ?? (v.source && x.adc.ids.includes(v.source) ? v.source : sources[0]?.log);
    if (v.pick !== null && log) onPick({ log, code: v.pick, visitMs: null, run: null });
  });
  // V1b (D31): the toolbar's source switch names what the stage and the rail show: an ADC log when it is chosen (or
  // no DAC source is left), else the DAC source.
  const adcOn = !!adcShown && (x.noDac || adcAll.some((a) => a.id === sourceId));
  const viewSource = adcOn && adcShown ? adcShown.id : source?.id ?? null;
  // L10: kept between visits (settings, recent logs, the dock's tab).
  const mem = useInlMemory(x, ses, { source: viewSource, pick: pick?.code ?? null }, onTheory ? theory.at.topic ?? '' : null, theory.ws === 'export');
  // H2a, H2b (D43): the headline's config (tiles in the edit, for undo; collapse and the meter view are views).
  const headNote = (text: string) => ses.setMsg({ kind: 'info', text });
  const headline = useHeadDoc(x, headNote);
  openedRef.current = mem.onOpened;
  const dockLoaded = useRef(false);
  useEffect(() => {
    const tab = pickPref(viewPrefs().dock, DOCK_TABS);
    if (tab) setDockTab(tab);
  }, []);
  useEffect(() => {
    if (dockLoaded.current) setViewPref('dock', dockTab);
    dockLoaded.current = true;
  }, [dockTab]);
  const dockLog = tableLog && x.result?.logs.some((l) => l.log === tableLog) ? tableLog : selected && x.result?.logs.some((l) => l.log === selected) ? selected : x.result?.logs[0]?.log ?? null;
  const openDock = (tab: DockTab) => {
    setDockTab(tab);
    if (!L.dockShown) L.toggle('dock');
  };
  const go = (w: InlWarning) => {
    if (w.pick) onPick({ log: w.log, ...w.pick });
    else setTableLog(w.log);
    if (w.tab) openDock(w.tab);
    if (w.zoom) {
      setFocus({ log: w.log, fromMs: w.zoom[0], toMs: w.zoom[1], seq: ++seq.current });
      showSweep(true);
    }
    if (w.kind === 'flagged') {
      showSweep(true);
      requestAnimationFrame(() => {
        const el = document.querySelector<HTMLElement>('[data-testid=inl-ov-used]');
        el?.scrollIntoView({ block: 'nearest' });
        el?.focus();
      });
    }
  };
  // V1a: the Sweep tab shows when chosen, and while no chart can be shown yet.
  // V1b: a DAC source without a fitted line (too few levels) has no chart: the Sweep tab shows its readings.
  const hasChart = adcOn || (!x.noDac && !!source?.table.chosen);
  const sweepOn = sweep || !hasChart;
  const sweepTab = (
    <button type="button" role="tab" aria-selected={sweepOn} className={rs.chartTab} onClick={() => showSweep(true)} data-testid="inl-chart-tab-sweep">
      {t('inl.res.tab.sweep')}
    </button>
  );
  const sweepProps = { on: sweepOn, tab: sweepTab, onLeave: () => setSweep(false) };
  // E6 (D93): the toolbar's Export and the chart's export button open the Export tab.
  const openExport = () => theory.select('export');
  // W1 (D57): the view tools and the chart's export, once in the toolbar row (a phone's second line), the export's
  // slot from the tab shown: the Sweep's, a chart's or the ADC box's.
  const viewTools = (
    <ViewTools>
      <FigureButton slot={sweepOn ? 'overview' : adcOn ? 'adc' : 'chart'} testId={sweepOn ? 'inl-sweep-export' : adcOn ? 'inl-adc-export' : 'inl-chart-export'} onOpen={openExport} />
    </ViewTools>
  );
  // A headline tile's press: the Results tab (HeadlineStrip flashes its row).
  const openRail = () => L.showRight('results');

  return (
    <div
      ref={L.shellRef}
      className={s.shell}
      style={L.style}
      data-testid="inl-shell"
      data-mode={L.mode}
      data-dragging={L.dragging ?? undefined}
      data-dock-open={L.dockShown ? '' : undefined}
      data-sheet-size={phone && L.sheet ? L.sheetSize : undefined}
      data-drop={dragging ? '' : undefined}
      data-fullscreen={fullscreen && !empty ? '' : undefined}
    >
      <InlTitleBar sessionName={sessionName(x)} ws={theory.ws} onWs={theory.select} />
      <KeyMapPart open={keysOpen} onClose={() => setKeysOpen(false)} />
      <div className={s.below}>
        <div className={s.work} id="inl-ws-panel-analyser" role="tabpanel" aria-labelledby="inl-ws-tab-analyser" inert={theory.ws !== 'analyser'} data-off={theory.ws !== 'analyser' ? '' : undefined} data-testid="inl-analyser">
          {noteOpen && !(fullscreen && !empty) && (
            <div className={s.note} data-testid="inl-status-note" role="note" data-more={noteMore ? '' : undefined}>
              <p>
                <span className={s.noteText}>{t('inl.note.text')}</span>{' '}
                <button type="button" className={s.noteMore} aria-expanded={noteMore} onClick={() => setNoteMore((v) => !v)} data-testid="inl-status-note-more">
                  {t(noteMore ? 'inl.note.less' : 'inl.note.more')}
                </button>
                {noteMore && <span className={s.noteDetail} data-testid="inl-status-note-detail">{t('inl.note.detail')}</span>}
              </p>
              <button type="button" className={s.titleBtn} onClick={() => setNoteOpen(false)} aria-label={t('inl.note.close')} title={t('inl.note.close')}>
                <IconX />
              </button>
            </div>
          )}
          {/* W1 (D57): the plotter's toolbar (PlotStageToolbar.tsx's wrap, bar, groups and end, PlotterToolbar.module.css):
              [◧] | File ▾ Export | View | Tools | Traces export | source ······ | Undo Redo ? headline [◨]. */}
          <div className={s.toolbarRow} role="toolbar" aria-label={t('inl.shell.toolbar')} data-testid="inl-toolbar">
            <div className={tb.wrap}>
              <div className={tb.bar}>
                {!phone && (
                  <button type="button" className={`${tb.btn} ${L.leftShown ? tb.on : ''}`} onClick={() => L.toggle('left')} aria-pressed={L.leftShown} aria-label={t('inl.shell.left')} title={t('inl.shell.left')} data-testid="inl-toggle-left">
                    <IconPanelLeft />
                  </button>
                )}
                <div className={tb.group} role="group" aria-label={t('inl.tool.file')}>
                  <ToolbarMenu label={t('inl.tool.file')} icon={<IconFolderOpen />} text={phone ? undefined : t('inl.tool.file')} testId="inl-file-menu">
                    <MenuItem onSelect={openPicker} keys="Ctrl+O">{t('inl.open.files')}</MenuItem>
                    <MenuItem onSelect={() => void pasteFromClipboard()} keys="Ctrl+V">{t('inl.open.paste')}</MenuItem>
                    <MenuItem onSelect={x.openExample} testId="inl-menu-example">{t('inl.open.example')}</MenuItem>
                    <MenuSeparator />
                    <MenuItem onSelect={x.closeAll} disabled={empty} testId="inl-menu-close">{t('inl.open.closeAll')}</MenuItem>
                    <SessionItems x={x} view={{ source: viewSource, pick: pick?.code ?? null }} setMsg={ses.setMsg} />
                  </ToolbarMenu>
                  <button type="button" className={tb.btn} onClick={openExport} aria-label={t('inl.exp.menu')} title={t('inl.exp.openTitle')} aria-keyshortcuts="Control+E" data-testid="inl-export-open">
                    <IconDownload />
                    {!phone && <span className={tb.wideText}>{t('inl.exp.menu')}</span>}
                  </button>
                  <SessionBits x={x} msg={ses.msg} setMsg={ses.setMsg} openSession={(f, o) => void ses.openSession(f, o)} />
                </div>
                {!phone && viewTools}
                {sources.length + adcAll.length >= 2 && viewSource !== null && (
                  <div className={`${tb.group} ${s.sourceGroup}`}>
                    <SourceSwitch sources={sources} adcAll={adcAll} value={viewSource} onSource={setSourceId} />
                  </div>
                )}
                <div className={tb.end} role="group" aria-label={t('inl.view.endGroup')}>
                  <button type="button" className={tb.btn} onClick={x.undo} disabled={!x.undoLabel} aria-label={x.undoLabel ? t('inl.undo.undoWhat', { what: x.undoLabel }) : t('inl.undo.undo')} title={x.undoLabel ? t('inl.undo.undoWhat', { what: x.undoLabel }) : t('inl.undo.undo')} aria-keyshortcuts="Control+Z" data-testid="inl-undo">
                    <IconUndo />
                    <span className={tb.wideText}>{t('inl.undo.undo')}</span>
                  </button>
                  <button type="button" className={tb.btn} onClick={x.redo} disabled={!x.redoLabel} aria-label={x.redoLabel ? t('inl.undo.redoWhat', { what: x.redoLabel }) : t('inl.undo.redo')} title={x.redoLabel ? t('inl.undo.redoWhat', { what: x.redoLabel }) : t('inl.undo.redo')} aria-keyshortcuts="Control+Shift+Z Control+Y" data-testid="inl-redo">
                    <IconRedo />
                    <span className={tb.wideText}>{t('inl.undo.redo')}</span>
                  </button>
                  <button type="button" className={tb.btn} onClick={() => setKeysOpen(true)} aria-haspopup="dialog" aria-keyshortcuts="?" aria-label={t('inl.keys.open')} title={t('inl.keys.open')} data-testid="inl-keys-open">
                    <IconHelpCircle />
                  </button>
                  <HeadToggle doc={headline} />
                  {!phone && (
                    <button type="button" className={`${tb.btn} ${L.rightShown ? tb.on : ''}`} onClick={() => L.toggle('right')} aria-pressed={L.rightShown} aria-label={t('inl.shell.right')} title={t('inl.shell.right')} data-testid="inl-toggle-right">
                      <IconPanelRight />
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
          {phone && (
            <div className={s.toolbarRow} role="toolbar" aria-label={t('inl.view.toolbar')} data-testid="inl-toolbar-view">
              <div className={tb.wrap}>
                <div className={tb.bar}>{viewTools}</div>
              </div>
            </div>
          )}
          <main id="main-content" className={s.body}>
            <div className={s.mainRow}>
              <div className={s.left} data-shown={L.leftShown ? '' : undefined} role="region" aria-label={t('inl.shell.left')} data-testid="inl-left">
                <LeftPanel tab={ltab} onTab={setLtab} phone={phone} onShow={() => !L.leftShown && L.toggle('left')} head={(tabs) => head('left', tabs)}>
                  <LogsPanel
                    x={x}
                    mem={memInData ? mem : null}
                    selected={selected}
                    onSelect={setSelected}
                    onOpen={openPicker}
                    onAccept={() => showSweep(true)}
                    onLook={(id, n) => openTrace(null, '*', `log:${id}`, n)}
                    onPair={(n) => {
                      // W2 (D58): the pair's box opens the Pair section and the look of the Sweep's A − B.
                      setReveal((r) => ({ id: 'pair', seq: r.seq + 1 }));
                      pairNext.current = true;
                      openTrace(SWEEP_KEY, 'sweep', 'diff', n);
                    }}
                  />
                </LeftPanel>
              </div>
              <Splitter label={t('inl.shell.splitLeft')} props={L.splitter('left')} hidden={!L.leftInGrid} />
              <div className={s.stage} data-testid="inl-stage">
                {empty ? (
                  <StartArea opening={x.phase === 'opening'} error={x.error} onOpen={openPicker} onPaste={x.openText} onExample={x.openExample} recent={!memInData && <RecentLogs mem={mem} disabled={x.phase === 'opening'} />} />
                ) : (
                  <>
                    <HeadlineSlot x={x} doc={headline} source={adcOn ? null : source} adc={adcOn ? adcShown : null} pick={pick?.code ?? null} phone={phone} openRail={openRail} sources={sources} adcAll={adcAll} note={headNote} />
                    {adcOn && adcShown && <AdcPart all={adcAll} shown={adcShown} pick={pick} onPick={(p) => { onPick(p); setSourceId(p.log); }} sweep={sweepProps} />}
                    {!adcOn && !x.noDac && <ResultCharts sources={sources} source={source} interval={x.edit.stages.interval} pick={pick} onPick={onPick} x={x} metas={metas} sweep={sweepProps} />}
                    {!adcOn && x.noDac && <div className={rs.charts}><div className={rs.chartBar}><div className={rs.chartTabs} role="tablist" aria-label={t('inl.res.title')}>{sweepTab}</div><SweepShow /></div></div>}
                    <div className={s.sweep} data-off={sweepOn ? undefined : ''} role="tabpanel" aria-label={t('inl.res.tab.sweep')} data-testid="inl-sweep">
                      <Overview x={x} fullscreen={fullscreen} onFullscreen={setFullscreen} pick={pick} onPick={onPick} focus={focus} onOpenVisits={() => openDock('visits')} />
                    </div>
                  </>
                )}
              </div>
              <Splitter label={t('inl.shell.splitRight')} props={L.splitter('right')} hidden={!L.rightInGrid} />
              <div className={s.right} data-shown={L.rightShown ? '' : undefined} data-tab={rtab} role="region" aria-label={t('inl.shell.right')} data-testid="inl-results">
                {phone ? head('right') : (
                  <div className={s.rHead}>
                    {rightTabs}
                    <RailWarnings n={warns.length} onOpen={() => openDock('notes')} />
                  </div>
                )}
                <div className={s.rPanel} role="tabpanel" id="inl-right-panel-results" aria-labelledby="inl-right-tab-results" hidden={rtab !== 'results'}>
                  <aside className={ps.panel} aria-label={t('inl.shell.results')}>
                    <div className={ps.panelBody} style={{ padding: 0 }}>
                      {empty ? (
                        <p className={`${ps.muted} ${s.railEmpty}`}>{t('inl.logs.empty')}</p>
                      ) : (
                        <ResultsRail x={x} head={headline} sources={sources} shown={source?.id ?? null} adcAll={adcAll} adcShown={adcShown} adcOn={adcOn} pick={pick} onPick={onPick} onSource={setSourceId} />
                      )}
                    </div>
                  </aside>
                </div>
                <div className={s.rPanel} role="tabpanel" id="inl-right-panel-inspector" aria-labelledby="inl-right-tab-inspector" hidden={rtab !== 'inspector'}>
                  <InspectorPart
                    shown={rtab === 'inspector' && L.rightShown}
                    x={x}
                    selected={selected}
                    reveal={reveal}
                    pairSeq={pairSeq}
                    sweepKey={SWEEP_KEY}
                    onHide={() => L.close('right')}
                    onShowLogs={() => {
                      if (!L.leftShown) L.toggle('left');
                      requestAnimationFrame(() => document.querySelector('[data-testid=inl-clock-chip]')?.scrollIntoView({ block: 'nearest' }));
                    }}
                  />
                </div>
              </div>
              {L.railShown && (
                <div className={s.rail} data-testid="inl-right-rail">
                  <InspectorFrame collapsed onToggle={() => L.toggle('right')} label={tabName(rtab)} hideLabel="" openIcon={<IconPanelRight />} hideIcon={null} />
                </div>
              )}
            </div>
            <Splitter label={t('inl.shell.splitDock')} props={L.splitter('dock')} />
            <div className={s.dock} data-testid="inl-dock">
              {L.dockShown && head('dock')}
              {L.dockShown && (
                <DockPart
                  x={x}
                  tab={dockTab}
                  onTab={setDockTab}
                  log={dockLog}
                  onLog={setTableLog}
                  timed={metas.find((m) => m.id === dockLog)?.timed ?? true}
                  pick={pick}
                  onPick={onPick}
                  onShow={(log, fromMs, toMs) => {
                    setFocus({ log, fromMs, toMs, seq: ++seq.current });
                    showSweep(true);
                  }}
                  sources={sources}
                  source={source}
                  onSource={setSourceId}
                  adcAll={adcAll}
                  adcCodes={adcCodes}
                />
              )}
            </div>
          </main>
          <div className={s.status} data-testid="inl-status-line" role="region" aria-label={t('inl.shell.status')}>
            <InlWait />
            <div className={s.chips} data-testid="inl-chips">
              {statusChips.map((c) => (
                <span key={c} className={c.length > 12 ? `${s.chip} ${s.chipLong}` : s.chip} title={c}>{c}</span>
              ))}
            </div>
            {pick && (pick.code !== null || pick.run !== null) && (
              <span className={ts.pick} data-testid="inl-pick" data-code={pick.code ?? ''}>
                {pick.code !== null ? t('inl.pick.code', { c: pick.code }) : t('inl.pick.run', { n: (pick.run ?? 0) + 1 })}
                <button type="button" onClick={() => setPick(null)} aria-label={t('inl.pick.clear')} title={t('inl.pick.clear')}>×</button>
              </span>
            )}
            {warns.length > 0 && (
              <div className={ts.warns} data-testid="inl-warnings" role="group" aria-label={t('inl.warn.title')}>
                {warns.map((w) => (
                  <button key={w.key} type="button" className={ts.warn} data-testid="inl-warn" data-kind={w.kind} title={t('inl.warn.go')} onClick={() => go(w)}>
                    {w.text}
                  </button>
                ))}
              </div>
            )}
            <div className={s.statusRight}>
              <ViewHint className={s.statusItem} />
              <RemoveNote x={x} />
              {x.undoLabel && !phone && <span className={s.statusItem} data-testid="inl-undo-label">{t('inl.undo.undoWhat', { what: x.undoLabel })}</span>}
              {!phone && (
                <button type="button" className={s.statusBtn} aria-expanded={L.dockShown} onClick={() => L.toggle('dock')} data-testid="inl-toggle-dock">
                  {t('inl.dock.title')}
                </button>
              )}
            </div>
          </div>
          {phone && (
            <nav className={s.phoneNav} aria-label={t('inl.shell.panels')} data-testid="inl-phone-nav">
              <button type="button" className={s.navBtn} aria-expanded={L.sheet === 'left'} onClick={() => L.toggle('left')} data-testid="inl-sheet-left">
                {paneTitle.left}
              </button>
              {RIGHT_TABS.map((k) => (
                <button key={k} type="button" className={s.navBtn} aria-expanded={L.sheet === 'right' && rtab === k} onClick={() => L.sheetTab(k)} data-testid={k === 'results' ? 'inl-sheet-right' : 'inl-sheet-inspector'}>
                  {tabName(k)}
                </button>
              ))}
              <button type="button" className={s.navBtn} aria-expanded={L.sheet === 'dock'} onClick={() => L.toggle('dock')} data-testid="inl-sheet-dock">
                {paneTitle.dock}
              </button>
            </nav>
          )}
        </div>
        <TheoryTab tab={theory} references={references} />
        <ExportTab tab={theory} hold={exportHold} x={x} sources={sources} adcAll={adcAll} shown={{ source: viewSource, sweep: sweepOn, adc: adcOn, pick: pick?.code ?? null }} />
      </div>
      <input
        ref={fileRef}
        type="file"
        multiple
        accept=".csv,.CSV,.txt,.tsv,.log,text/csv,text/plain"
        hidden
        data-testid="inl-file-input"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          x.openFiles(files);
        }}
      />
    </div>
  );
}
