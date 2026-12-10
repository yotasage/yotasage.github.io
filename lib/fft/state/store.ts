// U1a (architecture.md §5, D18, D20): the FFT tool's store, a reducer over typed actions with selectors. The document
// (setup, signal, plot, markers, cursors, datasets' metadata and D18's bookkeeping) lives in a labelled undo stack;
// the view (limits) and the ui (workspace, panels) beside it never enter undo. Framework-free: the React binding is
// useFftStore.ts.

import { stripForTwoTone, type StripDoc } from '../strip';
import type { BuiltinPresetId } from '../data/presets';
import type { PlotTabId, Setup, SignalDef } from '../types';
import {
  carrySetup,
  defaultDoc,
  defaultSignalFor,
  defaultUi,
  defaultView,
  HIDDEN_MAX,
  isSeriesId,
  LEGEND_OFFSET_MAX,
  type CursorsDoc,
  type DatasetMeta,
  type FftDoc,
  type FftUi,
  type FftView,
  type LegendOffset,
  type Marker,
  type PlotChoices,
  type ViewLimits,
} from './doc';
import {
  FFT_UNDO_LIMIT,
  beginGesture,
  cancelGesture,
  commitGesture,
  createUndoStack,
  pushEdit,
  redoEdit,
  redoLabel,
  referencedDatasetIds,
  isPendingWhat,
  resolveLabel,
  undoEdit,
  undoLabel,
  updateGesture,
  type HistoryLabel,
  type UndoStack,
} from './history';
import { MARK_ACTIONS, applyMarkAction, type MarkAction } from './marks';

export interface FftState {
  history: UndoStack<FftDoc>;
  view: FftView;
  ui: FftUi;
}

/** Edits of the document: each is one labelled undo entry (none when nothing changes), or a step of a running gesture. */
export type DocAction =
  /** The visitor's setup fields; they become `owned` (D18) unless `owned: false`, and drop their fs/N chip. */
  | { type: 'setup'; patch: Partial<Setup>; owned?: boolean; label?: HistoryLabel }
  | { type: 'signal'; patch: Partial<SignalDef>; label?: HistoryLabel }
  | { type: 'plot'; patch: Partial<PlotChoices>; label?: HistoryLabel }
  /** U3a: cursors and pinned markers (state/marks.ts). */
  | MarkAction
  /**
   * D18: adds (or replaces by id) a dataset and makes it active; the visitor's setup is carried, fs and N follow. New
   * ids join Compare. U1b: `more` are opened with it (several files at once, `meta` active), `drop` are taken out in
   * the same entry (received traces over the byte budget).
   */
  | { type: 'openDataset'; meta: DatasetMeta; more?: DatasetMeta[]; drop?: string[]; label?: HistoryLabel }
  | { type: 'selectDataset'; id: string; label?: HistoryLabel }
  /** Removing the active dataset activates the last one left, carried as on choosing it. */
  | { type: 'removeDataset'; id: string; label?: HistoryLabel }
  | { type: 'compare'; ids: string[]; label?: HistoryLabel }
  /** D18's chip: back to the visitor's own fs or N. */
  | { type: 'followBack'; field: 'fs' | 'n'; label?: HistoryLabel }
  /** Several parts at once (a preset, "Snap to integer cycles", a link): one entry with the given label. */
  | { type: 'apply'; doc: Partial<FftDoc>; label: HistoryLabel }
  /**
   * X2a (R7, D18): an automatic choice kept as the visitor's own (`to: 'own'`: its pick set and its `fields` owned, an
   * entry also when no value changes) or put back to Auto (`to: 'auto'`: its `fields` no longer owned and set to the
   * active dataset's defaults, the window 'auto', fs and N without their chips). One undo entry each. Built with its
   * change and label by lib/fft/autoChoices.ts `keepAction`/`autoAction` (`keepDoc`/`autoDoc`), off the first load as
   * an `edit` is.
   */
  | { type: 'auto'; to: 'own' | 'auto'; fields: readonly (keyof Setup)[]; edit: (doc: FftDoc) => FftDoc; label: EditAction['label'] }
  | EditAction;

/**
 * U8d-1: an edit built off the first load (the moved callouts, ./labelEdits; the notes, ./notes): the document after it
 * (the same object: no entry) and its label, or the words of what it changed.
 */
export type EditAction = { type: 'edit'; edit: (doc: FftDoc) => FftDoc; label: HistoryLabel | ((before: FftDoc, after: FftDoc) => HistoryLabel) };

export type HistoryAction =
  | { type: 'undo' }
  | { type: 'redo' }
  /**
   * Pointer-down on a draggable item: doc actions until `commit` replace the present; `commit` adds one entry. Without
   * a label (U1b: a slider) the entry is labelled from what changed when it is committed.
   */
  | { type: 'begin'; label?: HistoryLabel }
  | { type: 'commit' }
  /** Escape during a drag: back to the state at `begin`, no entry. */
  | { type: 'cancel' };

export type OtherAction =
  /** Pan and zoom of one tab (null: back to the automatic limits). Never in undo. */
  | { type: 'view'; tab: PlotTabId; limits: ViewLimits | null }
  | { type: 'resetView' }
  /** U2b-2: the legend dragged on a tab (null: back to its corner). Never in undo. */
  | { type: 'legend'; tab: PlotTabId; offset: LegendOffset | null }
  /** U2b-2: a series without another home hidden or shown from the legend (`FftView.hidden`). Never in undo. */
  | { type: 'hideSeries'; id: string; hidden: boolean }
  | { type: 'ui'; patch: Partial<FftUi> }
  /** A restored session or a fresh start: the document, view and ui replaced, the history emptied. */
  | { type: 'load'; doc: FftDoc; view?: FftView; ui?: FftUi };

export type FftAction = DocAction | HistoryAction | OtherAction;

export function createFftState(init: { doc?: FftDoc; view?: FftView; ui?: FftUi; limit?: number } = {}): FftState {
  return {
    history: createUndoStack(init.doc ?? defaultDoc(), init.limit ?? FFT_UNDO_LIMIT),
    view: init.view ?? defaultView(),
    ui: init.ui ?? defaultUi(),
  };
}

// ---- Document edits ------------------------------------------------------------------------------------------

function patchOf<T extends object>(cur: T, patch: Partial<T>): T {
  let changed = false;
  for (const k of Object.keys(patch) as (keyof T)[]) if (patch[k] !== undefined && patch[k] !== cur[k]) changed = true;
  if (!changed) return cur;
  const next = { ...cur };
  for (const k of Object.keys(patch) as (keyof T)[]) if (patch[k] !== undefined) next[k] = patch[k] as T[keyof T];
  return next;
}

/** U7e: the fields a starter example sets itself (its band among them); choosing one makes them its own again. */
const EXAMPLE_OWN: readonly (keyof Setup)[] = ['band', 'fullScale', 'bits', 'interleaveChannels', 'twoToneMode'];

/**
 * The document with `meta` active: D18's carried setup, the dataset's own signal columns. A starter example (U7e) takes
 * its own band, full scale, bits, channels and two-tone mode, and they stop being the visitor's, so a band kept from
 * another record cannot hide its tone; a file keeps D18's rule.
 */
function activate(doc: FftDoc, meta: DatasetMeta, list: DatasetMeta[], compareIds: string[]): FftDoc {
  const owned = meta.source === 'preset' ? doc.owned.filter((k) => !EXAMPLE_OWN.includes(k)) : doc.owned;
  const { next, followed } = carrySetup(meta, doc.setup, owned);
  return {
    ...doc,
    setup: next,
    owned: owned.length === doc.owned.length ? doc.owned : owned,
    followed,
    signal: defaultSignalFor(meta),
    datasets: { list, activeId: meta.id, compareIds },
  };
}

/**
 * The document after a doc action (the same object when the action changes nothing). U7g: when two-tone mode changes
 * (an example's own setup or the setup's box), the untouched ADC strip and the two-tone preset follow it in that entry.
 */
export function applyDocAction(doc: FftDoc, a: DocAction): FftDoc {
  const next = docAfter(doc, a);
  if (next === doc || a.type === 'apply') return next;
  const strip = stripForTwoTone(next.strip, doc.setup.twoToneMode, next.setup.twoToneMode);
  return strip === next.strip ? next : { ...next, strip };
}

function docAfter(doc: FftDoc, a: DocAction): FftDoc {
  switch (a.type) {
    case 'setup': {
      const setup = patchOf(doc.setup, a.patch);
      if (setup === doc.setup) return doc;
      const keys = (Object.keys(a.patch) as (keyof Setup)[]).filter((k) => a.patch[k] !== undefined);
      let owned = doc.owned;
      if (a.owned !== false) {
        const add = keys.filter((k) => !owned.includes(k));
        if (add.length) owned = [...owned, ...add];
      }
      let followed = doc.followed;
      if ((keys.includes('fs') && followed.fs) || (keys.includes('n') && followed.n)) {
        followed = { ...followed };
        if (keys.includes('fs')) delete followed.fs;
        if (keys.includes('n')) delete followed.n;
      }
      return { ...doc, setup, owned, followed };
    }
    case 'signal': {
      const signal = patchOf(doc.signal, a.patch);
      return signal === doc.signal ? doc : { ...doc, signal };
    }
    case 'plot': {
      const plot = patchOf(doc.plot, a.patch);
      return plot === doc.plot ? doc : { ...doc, plot };
    }
    case 'cursor':
    case 'activeCursor':
    case 'pinMarker':
    case 'renameMarker':
    case 'removeMarker':
    case 'markers':
    case 'cursors':
      return applyMarkAction(doc, a);
    case 'edit':
    case 'auto':
      return a.edit(doc);
    case 'openDataset': {
      const drop = new Set(a.drop ?? []);
      let list = doc.datasets.list.slice();
      let compareIds = doc.datasets.compareIds;
      for (const meta of [a.meta, ...(a.more ?? [])]) {
        drop.delete(meta.id);
        const at = list.findIndex((m) => m.id === meta.id);
        if (at >= 0) list[at] = meta;
        else list.push(meta);
        if (!compareIds.includes(meta.id)) compareIds = [...compareIds, meta.id];
      }
      if (drop.size) {
        list = list.filter((m) => !drop.has(m.id));
        compareIds = compareIds.filter((id) => !drop.has(id));
      }
      return activate(doc, a.meta, list, compareIds);
    }
    case 'selectDataset': {
      if (a.id === doc.datasets.activeId) return doc;
      const meta = doc.datasets.list.find((m) => m.id === a.id);
      return meta ? activate(doc, meta, doc.datasets.list, doc.datasets.compareIds) : doc;
    }
    case 'removeDataset': {
      if (!doc.datasets.list.some((m) => m.id === a.id)) return doc;
      const list = doc.datasets.list.filter((m) => m.id !== a.id);
      const compareIds = doc.datasets.compareIds.filter((id) => id !== a.id);
      if (doc.datasets.activeId !== a.id) return { ...doc, datasets: { ...doc.datasets, list, compareIds } };
      const last = list[list.length - 1];
      if (!last) return { ...doc, followed: {}, datasets: { list, activeId: null, compareIds } };
      return activate(doc, last, list, compareIds);
    }
    case 'compare': {
      const known = new Set(doc.datasets.list.map((m) => m.id));
      const ids = [...new Set(a.ids)].filter((id) => known.has(id));
      return { ...doc, datasets: { ...doc.datasets, compareIds: ids } };
    }
    case 'followBack': {
      const f = doc.followed[a.field];
      if (!f) return doc;
      const followed = { ...doc.followed };
      delete followed[a.field];
      return { ...doc, setup: { ...doc.setup, [a.field]: f.own }, followed };
    }
    case 'apply':
      return { ...doc, ...a.doc };
  }
}

const DOC_ACTIONS: ReadonlySet<string> = new Set([
  'setup', 'signal', 'plot', ...MARK_ACTIONS, 'openDataset', 'selectDataset', 'removeDataset', 'compare', 'followBack', 'apply', 'edit', 'auto',
]);

export function isDocAction(a: FftAction): a is DocAction {
  return DOC_ACTIONS.has(a.type);
}

// ---- Reducer -------------------------------------------------------------------------------------------------

/** A gesture begun without a label: worded as "Edit" while it runs, from its change when committed. */
const DESCRIBE_ON_COMMIT: HistoryLabel = Object.freeze({ key: 'fft.undo.edit' });

export function reduceFft(state: FftState, action: FftAction): FftState {
  if (isDocAction(action)) {
    const h = state.history;
    const next = applyDocAction(h.present, action);
    if (next === h.present) return state;
    const history = h.gesture ? updateGesture(h, next) : pushEdit(h, next, resolveLabel(typeof action.label === 'function' ? action.label(h.present, next) : action.label, h.present, next));
    return history === h ? state : { ...state, history };
  }
  switch (action.type) {
    case 'undo': {
      const { stack } = undoEdit(state.history);
      return stack === state.history ? state : { ...state, history: stack };
    }
    case 'redo': {
      const { stack } = redoEdit(state.history);
      return stack === state.history ? state : { ...state, history: stack };
    }
    case 'begin':
      return { ...state, history: beginGesture(state.history, action.label ?? DESCRIBE_ON_COMMIT) };
    case 'commit': {
      const h = state.history;
      const g = h.gesture;
      // U4c-1: a gesture named by the tool (Coherent setup) is worded with what it changed when it is committed.
      const relabel = g && (g.label === DESCRIBE_ON_COMMIT || isPendingWhat(g.label));
      const labelled = g && relabel ? { ...h, gesture: { ...g, label: resolveLabel(g.label === DESCRIBE_ON_COMMIT ? undefined : g.label, g.base, h.present) } } : h;
      const history = commitGesture(labelled);
      if (history === labelled) return state;
      return { ...state, history };
    }
    case 'cancel': {
      const history = cancelGesture(state.history);
      return history === state.history ? state : { ...state, history };
    }
    case 'view': {
      const limits = { ...state.view.limits };
      if (action.limits) limits[action.tab] = action.limits;
      else if (limits[action.tab]) delete limits[action.tab];
      else return state;
      return { ...state, view: { ...state.view, limits } };
    }
    case 'legend': {
      const cur = state.view.legend?.[action.tab];
      const o = action.offset;
      const clamp = (v: number) => Math.max(-LEGEND_OFFSET_MAX, Math.min(LEGEND_OFFSET_MAX, Math.round(v)));
      const next = o && Number.isFinite(o.x) && Number.isFinite(o.y) ? { x: clamp(o.x), y: clamp(o.y) } : null;
      if (next ? cur && cur.x === next.x && cur.y === next.y : !cur) return state;
      const legend = { ...state.view.legend };
      if (next) legend[action.tab] = next;
      else delete legend[action.tab];
      const view: FftView = { ...state.view, legend };
      if (!Object.keys(legend).length) delete view.legend;
      return { ...state, view };
    }
    case 'hideSeries': {
      if (!isSeriesId(action.id)) return state;
      const cur = state.view.hidden ?? [];
      const has = cur.includes(action.id);
      if (has === action.hidden || (action.hidden && cur.length >= HIDDEN_MAX)) return state;
      const hidden = action.hidden ? [...cur, action.id] : cur.filter((x) => x !== action.id);
      const view: FftView = { ...state.view, hidden };
      if (!hidden.length) delete view.hidden;
      return { ...state, view };
    }
    case 'resetView':
      return Object.keys(state.view.limits).length ? { ...state, view: defaultView() } : state;
    case 'ui': {
      const ui = patchOf(state.ui, action.patch);
      return ui === state.ui ? state : { ...state, ui };
    }
    case 'load':
      return createFftState({ doc: action.doc, view: action.view ?? state.view, ui: action.ui ?? state.ui, limit: state.history.limit });
  }
}

// ---- Selectors -----------------------------------------------------------------------------------------------

export const selectDoc = (s: FftState): FftDoc => s.history.present;
export const selectSetup = (s: FftState): Setup => s.history.present.setup;
export const selectSignal = (s: FftState): SignalDef => s.history.present.signal;
export const selectPlot = (s: FftState): PlotChoices => s.history.present.plot;
export const selectMarkers = (s: FftState): Marker[] => s.history.present.markers;
/** U4d-1 (D38): the headline strip's tiles. */
export const selectStrip = (s: FftState): StripDoc => s.history.present.strip;
export const selectCursors = (s: FftState): CursorsDoc => s.history.present.cursors;
export const selectDatasets = (s: FftState): DatasetMeta[] => s.history.present.datasets.list;
export const selectView = (s: FftState): FftView => s.view;
export const selectUi = (s: FftState): FftUi => s.ui;
export const selectCanUndo = (s: FftState): boolean => s.history.past.length > 0 || s.history.gesture !== null;
export const selectCanRedo = (s: FftState): boolean => s.history.gesture === null && s.history.future.length > 0;
/** The Undo button's tooltip label, null when there is nothing to undo. */
export const selectUndoLabel = (s: FftState): HistoryLabel | null => undoLabel(s.history);
export const selectRedoLabel = (s: FftState): HistoryLabel | null => redoLabel(s.history);
export const selectReferencedDatasets = (s: FftState): Set<string> => referencedDatasetIds(s.history);

export function selectActiveDataset(s: FftState): DatasetMeta | null {
  const d = s.history.present.datasets;
  return d.list.find((m) => m.id === d.activeId) ?? null;
}

/** The built-in signal the active dataset is, if it is one. */
export function selectActivePreset(s: FftState): BuiltinPresetId | null {
  return selectActiveDataset(s)?.presetId ?? null;
}

export function selectLimits(s: FftState, tab: PlotTabId): ViewLimits | null {
  return s.view.limits[tab] ?? null;
}

// ---- Store ---------------------------------------------------------------------------------------------------

export interface FftStore {
  getState(): FftState;
  dispatch(action: FftAction): void;
  /** Called after every change of state (not for actions that change nothing); returns the unsubscribe. */
  subscribe(listener: () => void): () => void;
}

export function createFftStore(initial: FftState = createFftState()): FftStore {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    getState: () => state,
    dispatch(action) {
      const next = reduceFft(state, action);
      if (next === state) return;
      state = next;
      for (const l of [...listeners]) l();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
