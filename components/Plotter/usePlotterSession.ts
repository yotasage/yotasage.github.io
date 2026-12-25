/**
 * The plotter page's document, view and undo state (step B2b): one `useReducer(reduceSession)` with the datasets
 * beside it, the autosave and restore (`ysplot-v2`), labelled edits, Undo/Redo with the D37 status line and flash,
 * zoom back/forward, and the drag sink the canvas calls for gestures and view moves. Edits made while a field
 * types or slides are one entry per field commit (`useFieldCommits`, B2c). See docs/plotter/notes-B2.md.
 */

import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type SetStateAction } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import type { PlotDataset } from '../../lib/plotter/data/dataset';
import type { DatasetShell } from '../../lib/plotter/data/shell';
import { emptyView, splitFigurePatch, type FigureView } from '../../lib/plotter/figureView';
import { HistoryLabel, clearSubplotYLimits, redoLabel, undoLabel } from '../../lib/plotter/history';
import { SelectedCanvasItem } from '../../lib/plotter/overlayRenderer';
import { createBaseFigure } from '../../lib/plotter/presets';
import {
  DocChange,
  PlotDocument,
  activeFigure,
  createFigureState,
  createSession,
  editLabel,
  figureForRender,
  reduceSession,
  type PlotterSession,
  type SessionAction,
  type UndoFeedback,
} from '../../lib/plotter/session';
import { CursorState, FigureConfig, TraceConfig } from '../../lib/plotter/types';
import { changedCanvasItems, figurePatchLabel } from '../../lib/plotter/undoLabels';
import { LEGACY_LS_KEYS } from '../../lib/plotter/storage/migrate';
import type * as WorkspaceModule from '../../lib/plotter/workspace';
import { useFieldCommits } from './useFieldCommits';
import { keyHint } from '../../lib/plotter/keys';
import type { PlotHostLink } from './usePlotHost';
import { waits } from '../../lib/plotter/waits';

/** `localStorage` hint of whether the last visit left a saved session ('1'), none ('0'), or unknown (null). */
const SESSION_HINT_KEY = 'ys.plotter.session';
const START_WAIT_MS = 200;
function readSessionHint(): '0' | '1' | null {
  try {
    const v = window.localStorage.getItem(SESSION_HINT_KEY);
    return v === '0' || v === '1' ? v : null;
  } catch {
    return '1'; // no storage to ask: wait for the restore as before
  }
}
function writeSessionHint(has: boolean): void {
  try { window.localStorage.setItem(SESSION_HINT_KEY, has ? '1' : '0'); } catch { /* no storage */ }
}

/**
 * The workspace file's reader and writer with their checks (validateFigure.ts), loaded on first use (P5): the restore
 * asks for it at once, in parallel with the data core's answer, so the first paint does not carry it. With
 * "module": "node16" our own files need the `@ts-expect-error` (CLAUDE.md).
 */
let workspaceModule: Promise<typeof WorkspaceModule> | null = null;
function loadWorkspaceModule(): Promise<typeof WorkspaceModule> {
  // @ts-expect-error TS2835, see above.
  workspaceModule ??= import('../../lib/plotter/workspace') as Promise<typeof WorkspaceModule>;
  return workspaceModule;
}

/** How the canvas reports drags: gestures on items (one undo entry each) and view moves (never undo). */
export interface DragSink {
  begin: (label: HistoryLabel) => void;
  update: (patch: Partial<FigureConfig>) => void;
  commit: () => void;
  /** Escape or pointercancel: back to the state at pointer-down (also a running pan). */
  cancel: () => void;
  /** A pan move: the view follows, the zoom history waits for `viewCommit`. */
  view: (patch: Partial<FigureConfig>) => void;
  viewCommit: () => void;
  /** A wheel step, pinch or minimap move: the view now, one zoom history entry once the moves pause. */
  nudge: (patch: Partial<FigureConfig>) => void;
}

/** What the canvas stage and its toolbar show of the history. */
export interface StageHistory {
  canUndo: boolean;
  canRedo: boolean;
  undoTitle: string;
  redoTitle: string;
  canZoomBack: boolean;
  canZoomForward: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onZoomBack: () => void;
  onZoomForward: () => void;
  /** A view jump (animated, one zoom history entry): O1a's Fit Y. */
  onSetView: (view: Partial<FigureView>) => void;
  /** "Undone: …" / "Redone: …" for 2 s after Undo or Redo (D37). */
  status: string | null;
  /** Items to outline for 150 ms after Undo or Redo (empty with reduced motion). */
  flash: SelectedCanvasItem[];
  /** The items the last Undo or Redo touched, kept while the status shows (for the harness). */
  flashed: string;
  drag: DragSink;
}

export interface WorkspaceInit {
  datasets: PlotDataset[];
  traces: TraceConfig[];
  figure: FigureConfig;
  cursors: CursorState;
  selectedTraceId?: string | null;
}

const NUDGE_COMMIT_MS = 400;
/** No item flashes: one array, so what depends on the flash is not worked out again. */
const NO_FLASH: SelectedCanvasItem[] = [];

export function usePlotterSession(plotHost: PlotHostLink) {
  const { t } = useI18n();
  // The page opens empty (X1, F43): the start screen shows until the autosave is restored or the visitor opens data.
  const [init] = useState<WorkspaceInit>(() => ({ datasets: [], traces: [], figure: createBaseFigure(), cursors: { enabled: false, a: 0, b: 1 } }));
  const [datasets, setDatasetsRaw] = useState<DatasetShell[]>(() => init.datasets.map((d) => plotHost.adopt(d)));
  const [session, dispatchRaw] = useReducer(reduceSession, init, (i) =>
    createSession(
      createFigureState({ traces: i.traces, figure: i.figure, cursors: i.cursors, selectedTraceId: i.traces[1]?.id ?? i.traces[0]?.id ?? null })
    )
  );
  // The reload race (F53, U2b): the page shows the first example at once and the autosave replaces it when read. What
  // the visitor does in between (picks a trace, edits a field, moves a cursor) is kept here and done again on the
  // restored session, so it lands where the visitor meant it; if the visitor changed the data (opened a file or an
  // example, added a derived trace), the restore is left out and the visitor's page stays. Only what follows the
  // visitor's first key or pointer press counts, so the page's own start-up changes are not done twice.
  const pendingRef = useRef<SessionAction[] | null>([]);
  const actedRef = useRef(false);
  const dataTouchedRef = useRef(false);
  const dispatch = useCallback((a: SessionAction) => {
    if (actedRef.current) pendingRef.current?.push(a);
    dispatchRaw(a);
  }, []);
  const setDatasets = useCallback((v: SetStateAction<DatasetShell[]>) => {
    if (pendingRef.current && actedRef.current) dataTouchedRef.current = true;
    setDatasetsRaw(v);
  }, []);
  useEffect(() => {
    const acted = (e: Event) => {
      if (e.isTrusted) actedRef.current = true;
    };
    window.addEventListener('pointerdown', acted, true);
    window.addEventListener('keydown', acted, true);
    return () => {
      window.removeEventListener('pointerdown', acted, true);
      window.removeEventListener('keydown', acted, true);
    };
  }, []);

  const fig = activeFigure(session);
  const doc = fig.history.present;
  const { traces } = doc;
  const figure = useMemo(() => figureForRender(fig), [doc.figure, fig.view]); // eslint-disable-line react-hooks/exhaustive-deps
  const figureRef = useRef(figure);
  figureRef.current = figure;
  const docRef = useRef(doc);
  docRef.current = doc;

  // --- edits (live while a field types or slides: one entry when the field commits) ---
  const fields = useFieldCommits(dispatch);
  const edit = useCallback(
    (label: HistoryLabel, change: DocChange) => dispatch({ type: fields.live() ? 'liveEdit' : 'edit', label, change }),
    [fields]
  );
  const editDoc = useCallback(
    (key: Parameters<typeof editLabel>[0], params: Record<string, string | number> | undefined, change: (prev: PlotDocument) => PlotDocument) =>
      edit(editLabel(key, params), change),
    [edit]
  );
  const updateFigure = useCallback((patch: Partial<FigureConfig>, label?: HistoryLabel) => {
    edit(label ?? figurePatchLabel(figureRef.current, patch), patch);
  }, [edit]);
  /** O2c: a change the page makes on its own, part of the edit before it (no undo entry; session.ts `amend`). */
  const amendFigure = useCallback((patch: Partial<FigureConfig>) => dispatch({ type: 'amend', change: patch }), []);
  const updateCursors = useCallback((patch: Partial<CursorState>) => dispatch({ type: 'cursors', patch }), []);
  const selectTrace = useCallback((id: string | null) => dispatch({ type: 'selectTrace', id }), []);
  const traceName = useCallback((id: string) => docRef.current.traces.find((tr) => tr.id === id)?.label ?? '', []);

  // --- view ---
  const nudgeTimer = useRef(0);
  const flushNudge = useCallback(() => {
    if (!nudgeTimer.current) return;
    window.clearTimeout(nudgeTimer.current);
    nudgeTimer.current = 0;
    dispatch({ type: 'viewCommit' });
  }, []);
  const drag = useMemo<DragSink>(() => {
    const view = (patch: Partial<FigureConfig>) => {
      const v = splitFigurePatch(patch, figureRef.current).view;
      if (v) dispatch({ type: 'viewUpdate', view: v });
    };
    return {
      begin: (label) => dispatch({ type: 'gestureBegin', label }),
      update: (patch) => dispatch({ type: 'gestureUpdate', change: patch }),
      commit: () => dispatch({ type: 'gestureCommit' }),
      cancel: () => dispatch({ type: 'gestureCancel' }),
      view,
      viewCommit: () => dispatch({ type: 'viewCommit' }),
      nudge: (patch) => {
        view(patch);
        window.clearTimeout(nudgeTimer.current);
        nudgeTimer.current = window.setTimeout(() => {
          nudgeTimer.current = 0;
          dispatch({ type: 'viewCommit' });
        }, NUDGE_COMMIT_MS);
      },
    };
  }, []);
  useEffect(() => () => window.clearTimeout(nudgeTimer.current), []);

  // View jumps animate over --pl-dur (design.md §8, D19): the host moves the frames, the state jumps at once.
  const resetView = useCallback(() => {
    flushNudge();
    plotHost.animateNext();
    dispatch({ type: 'setView', view: emptyView() });
  }, [flushNudge, plotHost]);
  /** A saved view (a bookmark): the view and one zoom history entry. */
  const setView = useCallback((view: Partial<FigureView>) => {
    flushNudge();
    plotHost.animateNext();
    dispatch({ type: 'setView', view });
  }, [flushNudge, plotHost]);
  const clearHomeLimits = useCallback(() => {
    flushNudge();
    const f = figureRef.current;
    updateFigure(
      { xLim: null, yLeftLim: null, yRightLim: null, homeXLim: null, homeYLeftLim: null, subplotConfigs: clearSubplotYLimits(f.subplotConfigs) },
      editLabel('plotter.edit.setLimits')
    );
  }, [flushNudge, updateFigure]);

  // --- undo, redo, zoom history ---
  const undo = useCallback(() => { fields.flush(); dispatch({ type: 'undo' }); }, [fields]);
  const redo = useCallback(() => { fields.flush(); dispatch({ type: 'redo' }); }, [fields]);
  const zoomBack = useCallback(() => { flushNudge(); plotHost.animateNext(); dispatch({ type: 'zoomBack' }); }, [flushNudge, plotHost]);
  const zoomForward = useCallback(() => { flushNudge(); plotHost.animateNext(); dispatch({ type: 'zoomForward' }); }, [flushNudge, plotHost]);


  // --- D37 feedback: the status line for 2 s and one flash of the items the step touched ---
  const labelText = useCallback((l: HistoryLabel) => t(l.key, l.params), [t]);
  // Worked out while the step is rendered, and ended by the timers: an effect that set them after every Undo and Redo
  // left an update waiting at each commit, as the autosave's "Saving…" did (BL465, below).
  const fb = session.feedback;
  const step = useMemo(() => {
    if (!fb) return null;
    const h = session.figures[fb.figureId]?.history;
    if (!h) return null;
    const before = fb.kind === 'undo' ? h.future[0]?.state : h.past[h.past.length - 1]?.state;
    const items = changedCanvasItems(before?.figure, h.present.figure);
    const status = t(fb.kind === 'undo' ? 'plotter.undo.undone' : 'plotter.undo.redone', { label: labelText(fb.label) });
    const still = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    return { status, flashed: items.map((it) => `${it.kind}:${it.id}`).join(' '), flash: still || items.length === 0 ? NO_FLASH : items };
  }, [fb]); // eslint-disable-line react-hooks/exhaustive-deps
  /** The steps whose flash (150 ms) and status line (2 s) are over. */
  const [over, setOver] = useState<{ flash: UndoFeedback | null; status: UndoFeedback | null }>({ flash: null, status: null });
  useEffect(() => {
    if (!fb) return;
    const t1 = window.setTimeout(() => setOver((o) => ({ flash: fb, status: o.status })), 150);
    const t2 = window.setTimeout(() => setOver((o) => ({ flash: o.flash, status: fb })), 2000);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [fb]);
  const feedback = step !== null && over.status !== fb ? step : null;
  const flash = feedback !== null && over.flash !== fb ? feedback.flash : NO_FLASH;

  const uLabel = undoLabel(fig.history);
  const rLabel = redoLabel(fig.history);
  const stage: StageHistory = {
    canUndo: !!uLabel,
    canRedo: !!rLabel,
    undoTitle: `${uLabel ? t('plotter.undo.button', { label: labelText(uLabel) }) : t('plotter.undo.nothing')} · ${keyHint('edit.undo')}`,
    redoTitle: `${rLabel ? t('plotter.redo.button', { label: labelText(rLabel) }) : t('plotter.redo.nothing')} · ${keyHint('edit.redo')}`,
    canZoomBack: fig.zoom.index > 0,
    canZoomForward: fig.zoom.index < fig.zoom.entries.length - 1,
    onUndo: undo,
    onRedo: redo,
    onZoomBack: zoomBack,
    onZoomForward: zoomForward,
    onSetView: setView,
    status: feedback?.status ?? null,
    flash,
    flashed: feedback?.flashed ?? '',
    drag,
  };

  // --- workspaces ---
  /** A new workspace in the active figure (an example, files opened into a fresh page): history and zoom reset. */
  const replaceWorkspace = useCallback((w: Omit<WorkspaceInit, 'datasets'> & { datasets: DatasetShell[] }) => {
    flushNudge();
    setDatasets(w.datasets);
    dispatch({
      type: 'replace',
      document: { traces: w.traces, figure: w.figure },
      cursors: w.cursors,
      selectedTraceId: w.selectedTraceId ?? w.traces[0]?.id ?? null,
    });
  }, [flushNudge]);
  /**
   * Opens a `.ysplot.json` of any version (v1 upgraded), every value checked (security.md I1); throws a
   * `WorkspaceError` for a file it refuses, and returns what it repaired.
   */
  const loadWorkspaceText = useCallback(async (text: string) => {
    const loaded = (await loadWorkspaceModule()).deserializeSession(text);
    flushNudge();
    setDatasets(loaded.datasets.map((d) => plotHost.adopt(d)));
    dispatch({ type: 'load', session: loaded.session });
    return { repairs: loaded.repairs };
  }, [flushNudge, plotHost]);
  /** The workspace file (`ysplot-v2` with samples): the datasets copied from the core in slices, one at a time. */
  const workspaceJson = useCallback(async () => {
    const ws = loadWorkspaceModule();
    const full: PlotDataset[] = [];
    // O3b: a wait counted by the datasets copied from the core (the text is then written in one call on the page).
    const wait = waits.begin({ kind: 'workspaceSave' });
    try {
      for (let i = 0; i < datasets.length; i++) {
        wait.progress(i / (datasets.length + 1), { n: i, of: datasets.length, unit: 'datasets' });
        full.push(await plotHost.fullDataset(datasets[i]));
      }
      wait.progress(datasets.length / (datasets.length + 1), { n: datasets.length, of: datasets.length, unit: 'datasets' });
      return (await ws).serializeSession(full, session);
    } finally {
      wait.end();
    }
  }, [datasets, session, plotHost]);

  // --- autosave (F4, P1b; through the data host since P3c1): restored once, then saved 800 ms after any change. The
  // timer only builds the workspace JSON without sample arrays (a few kB) and posts it (`store.save`); the core writes
  // the datasets its store lacks, a chunk per slice. Saving starts only once the restore has finished, so a slow
  // restore is never overwritten. Without IndexedDB, small sessions go to `localStorage` as before. ---
  const [restoreDone, setRestoreDone] = useState(false);
  // When the start screen may show (X3a): at once when the last visit left no session (the hint says '0'), after at most
  // START_WAIT_MS when the hint is missing (a first visit: opening IndexedDB in a new profile can take 300 ms), and only
  // after the restore when a session was saved. A restore that finds a session still replaces the start screen.
  const [startReady, setStartReady] = useState(false);
  useEffect(() => {
    let active = true;
    const hint = readSessionHint();
    const wait = hint === '0' ? 0 : hint === null ? START_WAIT_MS : -1;
    const waitTimer = wait >= 0 ? window.setTimeout(() => { if (active) setStartReady(true); }, wait) : 0;
    const ws = loadWorkspaceModule();
    void (async () => {
      try {
        let saved: { datasets: DatasetShell[]; session: PlotterSession } | null = null;
        try {
          const found = await plotHost.restore();
          if (found) saved = { session: (await ws).deserializeSession(found.json).session, datasets: found.datasets };
        } catch (err) {
          // No storage: the small `localStorage` copy, read on the page as before.
          if ((err as { code?: string }).code !== 'store') throw err;
          const text = LEGACY_LS_KEYS.map((k) => window.localStorage.getItem(k)).find((v) => !!v);
          const read = text ? (await ws).deserializeSession(text) : null;
          saved = read ? { session: read.session, datasets: read.datasets.map((d) => plotHost.adopt(d)) } : null;
        }
        if (active && saved && saved.datasets.length > 0 && !dataTouchedRef.current) {
          const queued = pendingRef.current ?? [];
          pendingRef.current = null;
          setDatasetsRaw(saved.datasets);
          dispatchRaw({ type: 'load', session: saved.session });
          for (const a of queued) dispatchRaw(a);
        } else if (!saved) writeSessionHint(false);
      } catch {
        // A damaged autosave: start fresh (the next save replaces it)
      }
      if (active) {
        pendingRef.current = null;
        setRestoreDone(true);
        setStartReady(true);
      }
    })();
    return () => { active = false; window.clearTimeout(waitTimer); };
  }, [plotHost]);

  // The status line's saved state (U3b, design.md §10): "Saving…" from a change until its save is written, then "Saved";
  // "Not saved" when neither the core's store nor `localStorage` (too large) took it. A newer change wins over an older save.
  // "Saving…" is worked out while rendering, from what the last finished save wrote: an effect that set it after every
  // change left an update waiting at each commit, and 50 edit keys handled with no task of React's between them
  // (keys queued behind slow work) stopped the page with "Maximum update depth exceeded" (BL465).
  const [written, setWritten] = useState<{ session: PlotterSession; datasets: DatasetShell[]; state: 'saved' | 'unsaved' } | null>(null);
  const saveState: 'saving' | 'saved' | 'unsaved' = written !== null && written.session === session && written.datasets === datasets ? written.state : 'saving';
  const saveSeqRef = useRef(0);
  useEffect(() => {
    if (!restoreDone) return;
    const seq = ++saveSeqRef.current;
    const done = (state: 'saved' | 'unsaved') => {
      if (saveSeqRef.current !== seq) return;
      setWritten({ session, datasets, state });
      if (state === 'saved') writeSessionHint(datasets.length > 0);
    };
    const timer = window.setTimeout(async () => {
      const ws = await loadWorkspaceModule();
      void plotHost.save(ws.serializeSessionMeta(session, []), datasets.map((d) => d.id)).then((ok) => {
        if (ok) return done('saved');
        // No storage: small sessions (60 000 points at most) go to `localStorage`, copied from the core.
        if (datasets.reduce((acc, d) => acc + d.time.n * (1 + d.channels.length), 0) > 60_000) return done('unsaved');
        void Promise.all(datasets.map((d) => plotHost.fullDataset(d))).then((full) => done(ws.saveSessionAutosave(full, session) ? 'saved' : 'unsaved'), () => done('unsaved'));
      }, () => done('unsaved'));
    }, 800);
    return () => window.clearTimeout(timer);
  }, [datasets, session, restoreDone, plotHost]);

  return {
    saveState,
    restoreDone,
    startReady,
    datasets,
    setDatasets,
    traces,
    figure,
    cursors: fig.cursors,
    selectedTraceId: fig.selectedTraceId,
    /** The active figure's undo stack (W3b: usePlotterData.ts holds a removed dataset while its entry is in it). */
    history: fig.history,
    edit,
    editDoc,
    updateFigure,
    amendFigure,
    updateCursors,
    selectTrace,
    traceName,
    resetView,
    setView,
    clearHomeLimits,
    undo,
    redo,
    stage,
    replaceWorkspace,
    loadWorkspaceText,
    workspaceJson,
  };
}
