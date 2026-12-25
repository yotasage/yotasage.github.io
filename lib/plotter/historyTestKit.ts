/**
 * Seeded random sessions for the plotter's undo property tests (B2a): the same sequences for history.test.ts, which
 * checks what each action may do to the undo stack, and history.timing.test.ts, which times them (T2,
 * docs/testing/guide.md). Imported only by those two.
 */
import type { HistoryLabel } from './history';
import { emptyView } from './figureView';
import { createBaseFigure } from './presets';
import { createFigureState, dragLabel, editLabel, type FigureState, type PlotDocument, type SessionAction } from './session';
import type { FigureConfig, PlotMarker } from './types';

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const L = (key: string, n?: number): HistoryLabel => (n === undefined ? { key } : { key, params: { n } });

export function marker(id: string, x: number): PlotMarker {
  return { id, x, y: 0, traceId: null, label: id, color: '#000', subplot: 0, yAxis: 'left' };
}

export function startFigure(): FigureState {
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
export function randomSteps(r: () => number, n: number): { actions: SessionAction[]; labels: HistoryLabel[] } {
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
