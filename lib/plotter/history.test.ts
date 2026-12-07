// Step B2a of docs/plotter/milestones.md: the labelled undo stack with gestures (architecture §4, D3, D4), the view
// kept out of undo (F2, F3), per-figure state (D41) and workspaces saved before B2. Property tests run seeded random
// sequences against a model of what undo must do.
import assert from 'node:assert/strict';
import { datasetLength } from './data/dataset';
import test from 'node:test';
import {
  HistoryLabel,
  UNDO_LIMIT,
  beginGesture,
  cancelGesture,
  commitGesture,
  createUndoStack,
  pushEdit,
  redoEdit,
  redoLabel,
  sameData,
  undoEdit,
  undoLabel,
  updateGesture,
} from './history';
import { documentFigure, emptyView, splitFigurePatch, viewOfFigure, withView } from './figureView';
import { createBaseFigure, PLOTTER_PRESETS } from './presets';
import {
  FigureState,
  PlotDocument,
  PlotterSession,
  SessionAction,
  POINTER_DRAGS,
  activeFigure,
  createFigureState,
  createSession,
  dragLabel,
  editLabel,
  figureForRender,
  reduceSession,
} from './session';
import type { FigureConfig, PlotMarker } from './types';
import { LEGACY_FIGURE_ID, deserializeSession, deserializeWorkspace, serializeSession, serializeWorkspace } from './workspace';
import { en as shellEn } from '../ui/i18n/plotterShell';
import { timedMessage, timedRetry } from './worker/timingTest';

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const L = (key: string, n?: number): HistoryLabel => (n === undefined ? { key } : { key, params: { n } });

test('undo stack: gestures, edits, labels and the limit', () => {
  let s = createUndoStack(0, 3);
  // A click without movement adds no entry.
  s = commitGesture(beginGesture(s, L('a')));
  assert.equal(s.past.length, 0);
  assert.equal(s.gesture, null);
  // Moves that return to the start add no entry.
  s = commitGesture(updateGesture(updateGesture(beginGesture(s, L('a')), 5), 0));
  assert.equal(s.past.length, 0);
  // A drag is one entry, labelled, and one Undo returns to the state at pointer-down (F2).
  s = beginGesture(s, L('drag'));
  for (let k = 1; k <= 5; k++) s = updateGesture(s, k);
  s = commitGesture(s);
  assert.deepEqual([s.present, s.past.length], [5, 1]);
  assert.deepEqual(undoLabel(s), L('drag'));
  // Cancel restores pointer-down.
  const before = s;
  s = cancelGesture(updateGesture(beginGesture(s, L('x')), 99));
  assert.equal(s.present, 5);
  assert.equal(s.past, before.past);
  // A stray update outside a gesture does nothing.
  assert.equal(updateGesture(s, 42), s);
  // A plain edit with no change adds nothing.
  assert.equal(pushEdit(s, 5, L('same')), s);
  s = pushEdit(pushEdit(pushEdit(s, 6, L('e6')), 7, L('e7')), 8, L('e8'));
  assert.equal(s.past.length, 3, 'limit 3 keeps the last three');
  let u = undoEdit(s);
  assert.deepEqual([u.stack.present, u.label], [7, L('e8')]);
  u = undoEdit(u.stack);
  assert.deepEqual(redoLabel(u.stack), L('e7'));
  const r = redoEdit(u.stack);
  assert.deepEqual([r.stack.present, r.label], [7, L('e7')]);
  // Undo during a drag cancels the drag.
  const mid = updateGesture(beginGesture(s, L('mid')), 100);
  const um = undoEdit(mid);
  assert.deepEqual([um.stack.present, um.label, um.stack.past.length], [8, L('mid'), 3]);
  assert.equal(createUndoStack(0).limit, UNDO_LIMIT);
});

test('sameData: structure, undefined keys, typed arrays by identity', () => {
  assert.ok(sameData({ a: [1, { b: 2 }], c: undefined }, { a: [1, { b: 2 }] }));
  assert.ok(!sameData({ a: [1, 2] }, { a: [1, 3] }));
  assert.ok(!sameData([1], { 0: 1 }));
  const f = new Float64Array(3);
  assert.ok(sameData({ f }, { f }));
  assert.ok(!sameData({ f }, { f: new Float64Array(3) }));
});

// ---------------------------------------------------------------------------------------------------------------
// Session property tests.
// ---------------------------------------------------------------------------------------------------------------

function marker(id: string, x: number): PlotMarker {
  return { id, x, y: 0, traceId: null, label: id, color: '#000', subplot: 0, yAxis: 'left' };
}

function startFigure(): FigureState {
  const figure = createBaseFigure({
    title: 'T',
    markers: [marker('M1', 1), marker('M2', 2)],
    legendOffset: { x: 0, y: 0 },
    subplotMode: 'stacked',
    subplotConfigs: { 0: { heightWeight: 1, yLeftLabel: 'a' }, 1: { heightWeight: 1 } },
    xLim: [0, 10],
  });
  return createFigureState({ traces: [], figure, cursors: { enabled: true, a: 1, b: 2 } }, 'f1');
}

/** A random action: a doc gesture (begin, moves, commit or cancel), a plain edit, a view action or a cursor move. */
function randomSteps(r: () => number, n: number): { actions: SessionAction[]; labels: HistoryLabel[] } {
  const actions: SessionAction[] = [];
  const labels: HistoryLabel[] = [];
  const pick = <T>(xs: T[]): T => xs[Math.floor(r() * xs.length)];
  for (let i = 0; i < n; i++) {
    const op = r();
    if (op < 0.35) {
      const kind = pick(['markerPin', 'legend', 'divider'] as const);
      const label = dragLabel(kind, { name: `M${i}` })!;
      actions.push({ type: 'gestureBegin', label });
      const moves = Math.floor(r() * 4); // 0 moves: a click
      const back = r() < 0.15; // the drag ends where it started
      for (let k = 1; k <= moves; k++) {
        const d = back && k === moves ? 0 : Math.round(r() * 20) - 10 || 1;
        if (kind === 'legend') actions.push({ type: 'gestureUpdate', change: { legendOffset: { x: d, y: -d } } });
        else if (kind === 'divider')
          actions.push({
            type: 'gestureUpdate',
            change: (doc: PlotDocument) => ({
              ...doc,
              figure: {
                ...doc.figure,
                subplotConfigs: { ...doc.figure.subplotConfigs, 0: { ...doc.figure.subplotConfigs?.[0], heightWeight: 1 + d / 100 } },
              },
            }),
          });
        else
          actions.push({
            type: 'gestureUpdate',
            change: (doc: PlotDocument) => ({
              ...doc,
              figure: { ...doc.figure, markers: doc.figure.markers.map((m) => (m.id === 'M1' ? { ...m, x: 1 + d } : m)) },
            }),
          });
      }
      if (r() < 0.2) actions.push({ type: 'gestureCancel' });
      else {
        actions.push({ type: 'gestureCommit' });
        labels.push(label);
      }
    } else if (op < 0.55) {
      const label = editLabel('plotter.edit.figure', { n: i });
      const which = r();
      // Typed limits are a document edit (and a view change); a title edit is a document edit.
      const change: Partial<FigureConfig> =
        which < 0.4 ? { title: `T${i}` } : which < 0.7 ? { homeXLim: [i, i + 5], xLim: null } : { showGrid: r() < 0.5 };
      actions.push({ type: 'edit', label, change });
      labels.push(label);
    } else if (op < 0.85) {
      const v = r();
      if (v < 0.3) actions.push({ type: 'setView', view: { xLim: [i, i + 1 + r()] } });
      else if (v < 0.5) {
        actions.push({ type: 'viewUpdate', view: { xLim: [i, i + 2] } });
        actions.push({ type: r() < 0.7 ? 'viewCommit' : 'viewCancel' });
      } else if (v < 0.65) actions.push({ type: 'zoomBack' });
      else if (v < 0.75) actions.push({ type: 'zoomForward' });
      else if (v < 0.9) actions.push({ type: 'edit', label: L('view-only'), change: { xLim: [i, i + 3], yLeftLim: [0, i + 1] } });
      else actions.push({ type: 'setView', view: emptyView() });
    } else {
      actions.push({ type: 'cursors', patch: { a: r() } });
    }
  }
  return { actions, labels };
}

/** Replays actions and returns the session and the documents after each committed entry (deduplicated by model). */
function replay(session: PlotterSession, actions: SessionAction[]): { session: PlotterSession; violations: string[] } {
  const violations: string[] = [];
  for (const a of actions) {
    const before = activeFigure(session);
    session = reduceSession(session, a);
    const after = activeFigure(session);
    const viewOnly = ['setView', 'viewUpdate', 'viewCommit', 'viewCancel', 'zoomBack', 'zoomForward', 'cursors'].includes(a.type);
    if (viewOnly && after.history !== before.history) violations.push(`${a.type} changed the undo stack`);
    if (a.type === 'edit' && a.label.key === 'view-only' && after.history.past.length !== before.history.past.length)
      violations.push('a pan/zoom patch pushed an undo entry (F3)');
    if (a.type !== 'gestureCancel' && a.type !== 'viewCancel' && a.type !== 'viewUpdate' && a.type !== 'gestureUpdate') {
      const zv = after.zoom.entries[after.zoom.index];
      if (zv && after.history.gesture === null && JSON.stringify(viewOfFigure(withView(createBaseFigure(), after.view))) !== JSON.stringify(viewOfFigure(withView(createBaseFigure(), zv))))
        violations.push(`${a.type}: view and zoom history out of step`);
    }
  }
  return { session, violations };
}

test('session property: N entries then N Undos return the first document; Redo returns the last; labels in order', async () => {
  // The time limit is judged on up to three runs (F55, worker/timingTest.ts); the property fails at once.
  const res = await timedRetry(
    () => {
      const t0 = Date.now();
      const r = rng(20261204);
      let runs = 0;
      let entries = 0;
      for (let run = 0; run < 3000; run++) {
        const start = createSession(startFigure());
        const n = 1 + Math.floor(r() * 30);
        const { actions } = randomSteps(r, n);
        const { session: end, violations } = replay(start, actions);
        assert.deepEqual(violations, [], `run ${run}`);
        const fig = activeFigure(end);
        // The model: every recorded label is one entry, except edits and gestures that changed nothing, which the stack
        // must drop. Read the entries the stack holds and check each one changed the document.
        const count = fig.history.past.length;
        entries += count;
        const docs: PlotDocument[] = [];
        let s = end;
        const undone: HistoryLabel[] = [];
        for (let k = 0; k < count; k++) {
          docs.push(activeFigure(s).history.present);
          const viewBefore = activeFigure(s).view;
          s = reduceSession(s, { type: 'undo' });
          assert.ok(s.feedback && s.feedback.kind === 'undo', 'undo feedback');
          undone.push(s.feedback!.label);
          assert.equal(activeFigure(s).view, viewBefore, 'undo leaves the view alone');
          assert.ok(!sameData(docs[docs.length - 1], activeFigure(s).history.present), `run ${run}: an entry that changed nothing`);
        }
        assert.ok(sameData(activeFigure(s).history.present, activeFigure(start).history.present), `run ${run}: N Undos did not return the first document`);
        const seq = s.feedback?.seq ?? 0;
        const again = reduceSession(s, { type: 'undo' });
        assert.equal(again.feedback?.seq ?? 0, seq, 'nothing left to undo gives no feedback');
        // Redo all: back to the last document, labels in the order of the edits.
        const redone: HistoryLabel[] = [];
        for (let k = 0; k < count; k++) {
          s = reduceSession(s, { type: 'redo' });
          redone.push(s.feedback!.label);
        }
        assert.ok(sameData(activeFigure(s).history.present, fig.history.present), `run ${run}: Redo did not return the last document`);
        assert.deepEqual(redone, [...undone].reverse());
        runs++;
      }
      return { ms: Date.now() - t0, runs, entries };
    },
    ({ ms }) => [ms >= 10000 && `property test took ${ms} ms`]
  );
  assert.deepEqual(res.problems, [], timedMessage('session property', res));
  assert.ok(res.value.runs === 3000 && res.value.entries > 3000, `entries ${res.value.entries}`);
});

test('session property: committed labels come back in reverse order; clicks, cancels and no-op edits add nothing', () => {
  const r = rng(7);
  for (let run = 0; run < 2000; run++) {
    const start = createSession(startFigure());
    const { actions, labels } = randomSteps(r, 1 + Math.floor(r() * 25));
    // Expected labels: replay one action at a time and keep the label of each action that grew the stack.
    let s = start;
    const expected: HistoryLabel[] = [];
    let pending: HistoryLabel | null = null;
    for (const a of actions) {
      const before = activeFigure(s).history.past.length;
      const docBefore = activeFigure(s).history.gesture?.base ?? activeFigure(s).history.present;
      if (a.type === 'gestureBegin') pending = a.label;
      s = reduceSession(s, a);
      const after = activeFigure(s).history.past.length;
      if (a.type === 'gestureCommit') {
        const changed = !sameData(docBefore, activeFigure(s).history.present);
        assert.equal(after - before, changed ? 1 : 0, 'a gesture adds one entry iff it changed the document');
        if (changed) expected.push(pending!);
      } else if (a.type === 'gestureCancel') {
        assert.equal(after, before);
        assert.ok(sameData(activeFigure(s).history.present, docBefore), 'cancel restores pointer-down');
      } else if (a.type === 'edit') {
        const changed = !sameData(docBefore, activeFigure(s).history.present);
        assert.equal(after - before, changed ? 1 : 0, 'an edit adds one entry iff it changed the document');
        if (changed) expected.push(a.label);
      } else assert.equal(after, before, `${a.type} added an entry`);
    }
    assert.ok(expected.length <= labels.length);
    const got: HistoryLabel[] = [];
    for (;;) {
      const seq = s.feedback?.seq ?? 0;
      s = reduceSession(s, { type: 'undo' });
      if ((s.feedback?.seq ?? 0) === seq) break;
      got.push(s.feedback!.label);
    }
    assert.deepEqual(got, [...expected].reverse(), `run ${run}`);
  }
});

test('F2 and F3 on the engine: a legend drag undoes in one step, a click adds nothing, zoom stays out of undo', () => {
  let s = createSession(startFigure());
  s = reduceSession(s, { type: 'gestureBegin', label: dragLabel('legend')! });
  for (let k = 1; k <= 3; k++) s = reduceSession(s, { type: 'gestureUpdate', change: { legendOffset: { x: 10 * k, y: 5 * k } } });
  s = reduceSession(s, { type: 'gestureCommit' });
  assert.deepEqual(figureForRender(activeFigure(s)).legendOffset, { x: 30, y: 15 });
  s = reduceSession(s, { type: 'undo' });
  assert.deepEqual(figureForRender(activeFigure(s)).legendOffset, { x: 0, y: 0 });
  assert.deepEqual(s.feedback?.label, { key: 'plotter.edit.moveLegend' });
  // A click on a marker.
  let c = createSession(startFigure());
  c = reduceSession(reduceSession(c, { type: 'gestureBegin', label: dragLabel('markerPin', { name: 'M1' })! }), { type: 'gestureCommit' });
  assert.equal(activeFigure(c).history.past.length, 0);
  // A box zoom as the page patches it today (xLim plus a subplot Y limit) changes the view and the zoom history only.
  let z = createSession(startFigure());
  const merged = figureForRender(activeFigure(z));
  const patch: Partial<FigureConfig> = {
    xLim: [1, 2],
    yLeftLim: [0, 1],
    subplotConfigs: { ...merged.subplotConfigs, 0: { ...merged.subplotConfigs?.[0], yLeftLim: [0, 1] } },
  };
  z = reduceSession(z, { type: 'edit', label: L('zoom'), change: patch });
  const zf = activeFigure(z);
  assert.equal(zf.history.past.length, 0);
  assert.deepEqual(zf.view.xLim, [1, 2]);
  assert.deepEqual(zf.view.subplotYLimits, { 0: [0, 1] });
  assert.equal(zf.zoom.index, 1);
  assert.equal(zf.history.present.figure.subplotConfigs?.[0]?.yLeftLim, undefined, 'the document holds no limits');
  assert.equal(figureForRender(zf).subplotConfigs?.[0]?.yLeftLabel, 'a', 'labels survive the merge');
  // Zoom back returns the first view; Undo has nothing to do.
  z = reduceSession(z, { type: 'zoomBack' });
  assert.deepEqual(activeFigure(z).view.xLim, [0, 10]);
  const zs = z.feedback;
  z = reduceSession(z, { type: 'undo' });
  assert.equal(z.feedback, zs);
  // A typed limit is a document edit and a zoom history entry (architecture §3).
  let ty = createSession(startFigure());
  ty = reduceSession(ty, { type: 'edit', label: editLabel('plotter.edit.setLimits'), change: { homeXLim: [2, 4], xLim: null } });
  const tf = activeFigure(ty);
  assert.equal(tf.history.past.length, 1);
  assert.equal(tf.view.xLim, null);
  assert.equal(tf.zoom.entries.length, 2);
  ty = reduceSession(ty, { type: 'undo' });
  assert.equal(activeFigure(ty).history.present.figure.homeXLim, null);
});

test('pan: viewUpdate moves the view, viewCommit adds one zoom entry, viewCancel and gestureCancel restore it', () => {
  let s = createSession(startFigure());
  for (let k = 1; k <= 5; k++) s = reduceSession(s, { type: 'viewUpdate', view: { xLim: [k, k + 10] } });
  assert.equal(activeFigure(s).zoom.entries.length, 1);
  s = reduceSession(s, { type: 'viewCancel' });
  assert.deepEqual(activeFigure(s).view.xLim, [0, 10]);
  s = reduceSession(s, { type: 'viewUpdate', view: { xLim: [3, 13] } });
  s = reduceSession(s, { type: 'viewCommit' });
  assert.equal(activeFigure(s).zoom.entries.length, 2);
  s = reduceSession(s, { type: 'viewCommit' });
  assert.equal(activeFigure(s).zoom.entries.length, 2, 'a pan that ends where it is adds nothing');
  s = reduceSession(s, { type: 'viewUpdate', view: { xLim: [5, 6] } });
  s = reduceSession(s, { type: 'gestureCancel' });
  assert.deepEqual(activeFigure(s).view.xLim, [3, 13]);
});

test('per-figure state: actions reach the figure they name; replace resets history and zoom', () => {
  const a = startFigure();
  const b = createFigureState({ traces: [], figure: createBaseFigure({ title: 'B' }), cursors: { enabled: false, a: 0, b: 1 } }, 'f2');
  let s = createSession(a);
  s = { ...s, figures: { ...s.figures, f2: b }, order: ['f1', 'f2'] };
  s = reduceSession(s, { type: 'edit', figureId: 'f2', label: L('t'), change: { title: 'B2' } });
  assert.equal(s.figures.f1, a);
  assert.equal(s.figures.f2.history.present.figure.title, 'B2');
  s = reduceSession(s, { type: 'undo' });
  assert.equal(s.feedback, null, 'the active figure f1 has nothing to undo');
  s = reduceSession(s, { type: 'undo', figureId: 'f2' });
  assert.equal(s.feedback?.figureId, 'f2');
  assert.equal(reduceSession(s, { type: 'undo', figureId: 'nope' }), s);
  s = reduceSession(s, { type: 'edit', label: L('t'), change: { title: 'x' } });
  s = reduceSession(s, { type: 'replace', document: { traces: [], figure: createBaseFigure({ xLim: [1, 2] }) } });
  const f = activeFigure(s);
  assert.equal(f.id, 'f1');
  assert.equal(f.history.past.length, 0);
  assert.deepEqual(f.view.xLim, [1, 2]);
  assert.equal(f.history.present.figure.xLim, null);
  assert.equal(f.zoom.entries.length, 1);
});

test('figure view split and merge', () => {
  const fig = createBaseFigure({
    xLim: [0, 1],
    yRightLim: [2, 3],
    subplotConfigs: { 0: { yLeftLim: [4, 5], yLeftLabel: 'L' }, 2: { yRightLim: [6, 7] } },
  });
  const doc = documentFigure(fig);
  assert.deepEqual([doc.xLim, doc.yRightLim, doc.subplotConfigs], [null, null, { 0: { yLeftLabel: 'L' } }]);
  assert.equal(documentFigure(doc), doc, 'a clean document is returned as is');
  const view = viewOfFigure(fig);
  assert.deepEqual(view.subplotYRightLimits, { 2: [6, 7] });
  assert.ok(sameData(withView(doc, view), { ...fig }));
  assert.equal(withView(doc, emptyView()), doc);
  const split = splitFigurePatch({ title: 'x', xLim: null }, fig);
  assert.deepEqual(split.doc, { title: 'x' });
  assert.equal(split.view?.xLim, null);
  assert.deepEqual(split.view?.subplotYLimits, { 0: [4, 5] });
  assert.equal(splitFigurePatch({ title: 'y' }, fig).view, null);
});

test('workspaces: one saved before B2 upgrades on load; v2 round-trips; the old reader reads v2', () => {
  const preset = PLOTTER_PRESETS[0].build();
  const v1 = serializeWorkspace({
    datasets: preset.datasets,
    traces: preset.traces,
    figure: { ...preset.figure, xLim: [1e-6, 2e-6], legendPos: 'top-left' as never, subplotConfigs: { 1: { yLeftLim: [0, 1], heightWeight: 2 } } },
    cursors: preset.cursors,
    selectedTraceId: preset.traces[0]?.id,
  });
  assert.match(v1, /"schema":"ysplot-v1"/);
  const { datasets, session } = deserializeSession(v1);
  assert.equal(datasets.length, preset.datasets.length);
  assert.deepEqual(session.order, [LEGACY_FIGURE_ID]);
  const f = activeFigure(session);
  assert.equal(f.id, LEGACY_FIGURE_ID);
  assert.equal(f.history.present.figure.xLim, null);
  assert.equal(f.history.present.figure.legendPos, 'upper-left', 'old legend names still upgrade');
  assert.deepEqual(f.history.present.figure.subplotConfigs, { 1: { heightWeight: 2 } });
  assert.deepEqual(f.view.xLim, [1e-6, 2e-6]);
  assert.deepEqual(f.view.subplotYLimits, { 1: [0, 1] });
  assert.equal(f.history.past.length, 0);
  // v2 round trip.
  const edited = reduceSession(session, { type: 'edit', label: L('t'), change: { title: 'Saved' } });
  const v2 = serializeSession(datasets, edited);
  assert.match(v2, /"schema":"ysplot-v2"/);
  const back = deserializeSession(v2);
  const g = activeFigure(back.session);
  assert.equal(g.history.present.figure.title, 'Saved');
  assert.deepEqual(g.view, activeFigure(edited).view);
  assert.equal(datasetLength(back.datasets[0]), datasetLength(preset.datasets[0]));
  // Workspaces write reconstructed times, so the axis comes back uniform with the same start and step.
  const [ta, tb] = [back.datasets[0].time, preset.datasets[0].time];
  assert.ok(ta.kind === 'uniform' && tb.kind === 'uniform' && ta.t0 === tb.t0 && ta.dt === tb.dt && ta.n === tb.n);
  // The page's reader until B2b gets the merged figure from a v2 file.
  const ws = deserializeWorkspace(v2);
  assert.deepEqual(ws.figure.xLim, [1e-6, 2e-6]);
  assert.equal(ws.figure.subplotConfigs?.[1]?.yLeftLim?.[1], 1);
  assert.throws(() => deserializeSession('{"schema":"ysplot-v2","datasets":[],"figures":[]}'));
});

test('drag kinds and labels: every undoable drag has a label key the translations hold', () => {
  for (const [kind, d] of Object.entries(POINTER_DRAGS)) {
    if (d.undo === 'gesture' || d.undo === 'edit') {
      assert.ok(d.label && d.label in shellEn, `${kind} label ${d.label}`);
    } else assert.equal(d.label, undefined, kind);
  }
  for (const k of ['plotter.undo.button', 'plotter.redo.button', 'plotter.undo.undone', 'plotter.undo.redone']) assert.ok(k in shellEn, k);
});
