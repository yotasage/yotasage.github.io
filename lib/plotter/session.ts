/**
 * Per-figure plotter state (D41) with labelled document undo, gestures and a separate view (D3, D4, D37), step B2.
 *
 * A session holds figures keyed by id (one today); the datasets stay outside, shared by every figure. Each figure
 * keeps its document (traces and figure settings, undoable), its view (pan and zoom limits, never in undo, with the
 * zoom history for back and forward), its cursors (not undoable) and its selected trace. `reduceSession` is a pure
 * reducer the page can hand to `useReducer`; `figureForRender` gives the merged `FigureConfig` the layout, renderers
 * and exporters read. See docs/plotter/notes-B2.md for how the page calls it.
 */

import type { TranslationKey } from '../ui/translations';
import {
  HistoryLabel,
  UndoStack,
  ZoomHistory,
  beginGesture,
  cancelGesture,
  commitGesture,
  createUndoStack,
  createZoomHistory,
  pushEdit,
  pushZoomView,
  redoEdit,
  sameData,
  undoEdit,
  zoomBack,
  zoomForward,
} from './history';
import { withSpectrogramMode } from './specScale';
import { FigureView, documentFigure, emptyView, sameView, splitFigurePatch, viewOfFigure, withView } from './figureView';
import type { CursorState, FigureConfig, TraceConfig } from './types';

/** The undoable part of a figure. Its `figure` never holds view limits (see `figureView.ts`). */
export interface PlotDocument {
  traces: TraceConfig[];
  figure: FigureConfig;
}

export interface FigureState {
  id: string;
  history: UndoStack<PlotDocument>;
  /** Current pan and zoom limits. Outside a pan, equal to `zoom.entries[zoom.index]`. */
  view: FigureView;
  zoom: ZoomHistory;
  cursors: CursorState;
  selectedTraceId: string | null;
}

/** What the last Undo or Redo did, for the status line ("Undone: Move marker M1") and the selection flash (D37). */
export interface UndoFeedback {
  kind: 'undo' | 'redo';
  label: HistoryLabel;
  figureId: string;
  /** Grows by one on every Undo and Redo, so the page can tell two equal labels apart. */
  seq: number;
}

export interface PlotterSession {
  figures: Record<string, FigureState>;
  /** Figure ids in tab order (N15); one figure today. */
  order: string[];
  activeFigureId: string;
  feedback: UndoFeedback | null;
}

/** A document change: a `FigureConfig` patch (view fields in it go to the view) or a function of the document. */
export type DocChange = Partial<FigureConfig> | ((doc: PlotDocument) => PlotDocument);

export type SessionAction = { figureId?: string } & (
  /** A plain edit: one labelled undo entry (none when nothing changed); view fields in a patch go to the view. */
  | { type: 'edit'; label: HistoryLabel; change: DocChange }
  /**
   * A keystroke in a text field or a step of a slider (BL224): opens a gesture with this label if none runs, then
   * changes the present like `gestureUpdate`, so the field's edits become one entry at `gestureCommit` (blur, Enter,
   * slider release) and `gestureCancel` (Escape) restores the value from before editing.
   */
  | { type: 'liveEdit'; label: HistoryLabel; change: DocChange }
  /**
   * O2c: a change the page makes on its own that belongs to the edit before it (the eye's measured unit interval,
   * set when the eye opens or its trace changes): the present changes with no entry of its own, so Undo takes it back
   * with that edit, and Redo brings both back.
   */
  | { type: 'amend'; change: DocChange }
  /** Pointer-down on an editable item. */
  | { type: 'gestureBegin'; label: HistoryLabel }
  /** A move: changes the present without an entry; ignored when no gesture runs. */
  | { type: 'gestureUpdate'; change: DocChange }
  /** Pointer-up: one entry if the document changed since pointer-down. */
  | { type: 'gestureCommit' }
  /** Escape during a drag: back to the state at pointer-down. Also restores a running pan. */
  | { type: 'gestureCancel' }
  /** A pan or axis drag in progress: the view changes, the zoom history does not. */
  | { type: 'viewUpdate'; view: Partial<FigureView> }
  /** The end of a pan: one zoom history entry (none if the view is where it was). */
  | { type: 'viewCommit' }
  /** Escape during a pan: the view goes back to the current zoom history entry. */
  | { type: 'viewCancel' }
  /** A box zoom, wheel step, fit, reset or bookmark: the view and one zoom history entry. */
  | { type: 'setView'; view: Partial<FigureView> }
  | { type: 'zoomBack' }
  | { type: 'zoomForward' }
  | { type: 'undo' }
  | { type: 'redo' }
  /** Cursor moves are not undoable (D3). */
  | { type: 'cursors'; patch: Partial<CursorState> }
  | { type: 'selectTrace'; id: string | null }
  /** A new workspace in this figure (opening a file into a new workspace, an example): history and zoom reset. */
  | {
      type: 'replace';
      document: PlotDocument;
      view?: FigureView;
      cursors?: CursorState;
      selectedTraceId?: string | null;
    }
  /** A whole session (a loaded workspace). */
  | { type: 'load'; session: PlotterSession }
);

/** An undo label from an i18n key; the page translates it with `t(label.key, label.params)`. */
export function editLabel(key: TranslationKey, params?: Record<string, string | number>): HistoryLabel {
  return params ? { key, params } : { key };
}

let figureCounter = 0;

/** A new figure id (`fig1`, `fig2`, … within a page; a loaded workspace keeps its own ids). */
export function createFigureId(existing: Iterable<string> = []): string {
  const taken = new Set(existing);
  let id: string;
  do id = `fig${++figureCounter}`;
  while (taken.has(id));
  return id;
}

/** A figure from a merged `FigureConfig` (as presets and workspaces saved before B2 give it). */
export function createFigureState(
  init: { traces: TraceConfig[]; figure: FigureConfig; cursors: CursorState; selectedTraceId?: string | null; view?: FigureView },
  id: string = createFigureId()
): FigureState {
  const view = init.view ?? viewOfFigure(init.figure);
  return {
    id,
    history: createUndoStack<PlotDocument>({ traces: init.traces, figure: documentFigure(init.figure) }),
    view,
    zoom: createZoomHistory(view),
    cursors: init.cursors,
    selectedTraceId: init.selectedTraceId ?? init.traces[0]?.id ?? null,
  };
}

export function createSession(first: FigureState): PlotterSession {
  return { figures: { [first.id]: first }, order: [first.id], activeFigureId: first.id, feedback: null };
}

export function activeFigure(session: PlotterSession): FigureState {
  return session.figures[session.activeFigureId];
}

/** The `FigureConfig` the layout, the renderers and the exporters read: document plus view. */
export function figureForRender(fig: FigureState): FigureConfig {
  return withView(fig.history.present.figure, fig.view);
}

function applyChange(fig: FigureState, change: DocChange): { doc: PlotDocument; view: FigureView | null } {
  const doc = fig.history.present;
  if (typeof change === 'function') {
    const next = change(doc);
    const figure = documentFigure(next.figure);
    return { doc: figure === next.figure ? next : { ...next, figure }, view: null };
  }
  // F1: entering or leaving Spectrogram mode turns the left Y axis from values into frequency (or back).
  change = withSpectrogramMode(doc.figure, change);
  const split = splitFigurePatch(change, withView(doc.figure, fig.view));
  const keys = Object.keys(split.doc);
  if (keys.length === 0) return { doc, view: split.view };
  return { doc: { ...doc, figure: { ...doc.figure, ...split.doc } }, view: split.view };
}

function setViewAndZoom(fig: FigureState, view: FigureView): FigureState {
  const zoom = pushZoomView(fig.zoom, view);
  return zoom === fig.zoom && sameView(fig.view, view) ? fig : { ...fig, view, zoom };
}

function zoomPresent(fig: FigureState): FigureView {
  return fig.zoom.entries[fig.zoom.index] ?? emptyView();
}

function mergeView(view: FigureView, patch: Partial<FigureView>): FigureView {
  return { ...view, ...patch };
}

/** One figure's reducer; `null` feedback means the action was not an Undo or Redo that did something. */
export function reduceFigure(
  fig: FigureState,
  action: SessionAction
): { fig: FigureState; feedback: Omit<UndoFeedback, 'seq' | 'figureId'> | null } {
  switch (action.type) {
    case 'edit': {
      const { doc, view } = applyChange(fig, action.change);
      const history = pushEdit(fig.history, doc, action.label);
      let next = history === fig.history ? fig : { ...fig, history };
      if (view) next = setViewAndZoom(next, view);
      return { fig: next, feedback: null };
    }
    case 'amend': {
      const { doc, view } = applyChange(fig, action.change);
      if (sameData(doc, fig.history.present)) return { fig, feedback: null };
      let next: FigureState = { ...fig, history: { ...fig.history, present: doc } };
      if (view && !sameView(view, fig.view)) next = { ...next, view };
      return { fig: next, feedback: null };
    }
    case 'gestureBegin':
      return { fig: { ...fig, history: beginGesture(fig.history, action.label) }, feedback: null };
    case 'liveEdit':
    case 'gestureUpdate': {
      let base = fig;
      if (!fig.history.gesture) {
        if (action.type === 'gestureUpdate') return { fig, feedback: null };
        base = { ...fig, history: beginGesture(fig.history, action.label) };
      }
      const { doc, view } = applyChange(base, action.change);
      let next: FigureState = { ...base, history: { ...base.history, present: doc } };
      if (view && !sameView(view, fig.view)) next = { ...next, view };
      return { fig: next, feedback: null };
    }
    case 'gestureCommit': {
      const history = commitGesture(fig.history);
      let next = history === fig.history ? fig : { ...fig, history };
      if (!sameView(next.view, zoomPresent(next))) next = setViewAndZoom(next, next.view);
      return { fig: next, feedback: null };
    }
    case 'gestureCancel': {
      const history = cancelGesture(fig.history);
      const view = zoomPresent(fig);
      return {
        fig: history === fig.history && sameView(view, fig.view) ? fig : { ...fig, history, view },
        feedback: null,
      };
    }
    case 'viewUpdate': {
      const view = mergeView(fig.view, action.view);
      return { fig: sameView(view, fig.view) ? fig : { ...fig, view }, feedback: null };
    }
    case 'viewCommit':
      return { fig: setViewAndZoom(fig, fig.view), feedback: null };
    case 'viewCancel': {
      const view = zoomPresent(fig);
      return { fig: sameView(view, fig.view) ? fig : { ...fig, view }, feedback: null };
    }
    case 'setView':
      return { fig: setViewAndZoom(fig, mergeView(fig.view, action.view)), feedback: null };
    case 'zoomBack':
    case 'zoomForward': {
      const res = action.type === 'zoomBack' ? zoomBack(fig.zoom) : zoomForward(fig.zoom);
      if (!res.entry) return { fig, feedback: null };
      return { fig: { ...fig, zoom: res.history, view: res.entry }, feedback: null };
    }
    case 'undo':
    case 'redo': {
      const res = action.type === 'undo' ? undoEdit(fig.history) : redoEdit(fig.history);
      if (!res.label) return { fig, feedback: null };
      return { fig: { ...fig, history: res.stack }, feedback: { kind: action.type, label: res.label } };
    }
    case 'cursors':
      return { fig: { ...fig, cursors: { ...fig.cursors, ...action.patch } }, feedback: null };
    case 'selectTrace':
      return { fig: fig.selectedTraceId === action.id ? fig : { ...fig, selectedTraceId: action.id }, feedback: null };
    case 'replace': {
      const created = createFigureState(
        {
          traces: action.document.traces,
          figure: action.document.figure,
          cursors: action.cursors ?? fig.cursors,
          selectedTraceId: action.selectedTraceId,
          view: action.view,
        },
        fig.id
      );
      return { fig: created, feedback: null };
    }
    case 'load':
      return { fig, feedback: null };
  }
}

/** The pure session reducer for the page (`useReducer(reduceSession, …)`). */
export function reduceSession(session: PlotterSession, action: SessionAction): PlotterSession {
  if (action.type === 'load') return action.session;
  const id = action.figureId ?? session.activeFigureId;
  const fig = session.figures[id];
  if (!fig) return session;
  const res = reduceFigure(fig, action);
  if (res.fig === fig && !res.feedback) return session;
  return {
    ...session,
    figures: res.fig === fig ? session.figures : { ...session.figures, [id]: res.fig },
    feedback: res.feedback ? { ...res.feedback, figureId: id, seq: (session.feedback?.seq ?? 0) + 1 } : session.feedback,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// The page's pointer drags (`usePlotCanvasPointer.ts` `DragState['kind']`) and what each does to undo.
// ---------------------------------------------------------------------------------------------------------------

export type PointerDragKind =
  | 'vCursor'
  | 'hCursor'
  | 'boxZoom'
  | 'pan'
  | 'axisPan'
  | 'markerPin'
  | 'markerLabel'
  | 'annotBody'
  | 'annotTip'
  | 'annotTail'
  | 'arrowCreate'
  | 'spanCreate'
  | 'legend'
  | 'divider'
  | 'traceDrag'
  | 'spanEdge'
  | 'spanBody';

/**
 * How each drag reaches the state:
 * - `gesture`: `gestureBegin` at pointer-down with `label`, `gestureUpdate` per move, `gestureCommit` at pointer-up,
 *   `gestureCancel` on Escape;
 * - `edit`: nothing while dragging (a draft is drawn), one `edit` with `label` at pointer-up;
 * - `view`: `viewUpdate` per move and `viewCommit` at pointer-up (`pan`, `axisPan`), or one `setView` (`boxZoom`);
 *   never in undo;
 * - `cursor`: `cursors` per move; not undoable.
 */
export const POINTER_DRAGS: Record<PointerDragKind, { undo: 'gesture' | 'edit' | 'view' | 'cursor'; label?: TranslationKey }> = {
  vCursor: { undo: 'cursor' },
  hCursor: { undo: 'cursor' },
  boxZoom: { undo: 'view' },
  pan: { undo: 'view' },
  axisPan: { undo: 'view' },
  markerPin: { undo: 'gesture', label: 'plotter.edit.moveMarker' },
  markerLabel: { undo: 'gesture', label: 'plotter.edit.moveMarkerLabel' },
  annotBody: { undo: 'gesture', label: 'plotter.edit.moveAnnotation' },
  annotTip: { undo: 'gesture', label: 'plotter.edit.moveArrowTip' },
  annotTail: { undo: 'gesture', label: 'plotter.edit.moveArrowTail' },
  legend: { undo: 'gesture', label: 'plotter.edit.moveLegend' },
  divider: { undo: 'gesture', label: 'plotter.edit.resizeLanes' },
  spanEdge: { undo: 'gesture', label: 'plotter.edit.resizeSpan' },
  spanBody: { undo: 'gesture', label: 'plotter.edit.moveSpan' },
  arrowCreate: { undo: 'edit', label: 'plotter.edit.addArrow' },
  spanCreate: { undo: 'edit', label: 'plotter.edit.addSpan' },
  traceDrag: { undo: 'edit', label: 'plotter.edit.moveTrace' },
};

/** The undo label of a drag, with its parameters (`name` of the marker or region, `lane` for a trace drop). */
export function dragLabel(kind: PointerDragKind, params?: Record<string, string | number>): HistoryLabel | null {
  const key = POINTER_DRAGS[kind].label;
  return key ? editLabel(key, params) : null;
}
