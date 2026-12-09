// U1a (D20, ux.md §3): the FFT tool's undo history. The stack and its gesture API are the plotter's (B2,
// lib/plotter/history.ts: snapshots of a document that holds no arrays, a labelled entry per edit, one entry per
// gesture, none for a no-op); this module adds the labels of the FFT's edits and the datasets the history refers to.

import type { Setup, SignalDef } from '../types';
import type { WindowParams } from '../../dsp/windows';
import type { FftDoc, PlotChoices } from './doc';
import { marksLabel } from './marks';

export {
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
  type HistoryLabel,
  type UndoEntry,
  type UndoStack,
} from '../../plotter/history';
import type { HistoryLabel, UndoStack } from '../../plotter/history';

/** At most this many entries are kept; the oldest goes first (the plotter's limit). */
export const FFT_UNDO_LIMIT = 100;

type LabelValue = string | number;

const round = (v: number) => (Number.isInteger(v) ? v : Number(v.toPrecision(6)));

/** A window as it reads in a label: "hann", "kaiser β 14", "chebyshev 100 dB", "gaussian σ 0.4", "tukey α 0.5". */
export function windowText(kind: string, p: WindowParams): string {
  switch (kind) {
    case 'kaiser':
      return `kaiser β ${round(p.kaiserBeta)}`;
    case 'chebyshev':
      return `chebyshev ${round(p.chebyshevDb)} dB`;
    case 'gaussian':
      return `gaussian σ ${round(p.gaussianSigma)}`;
    case 'tukey':
      return `tukey α ${round(p.tukeyAlpha)}`;
    default:
      return kind;
  }
}

/** A field's value in a label's parameters: numbers as numbers, the rest as short language-free text. */
export function labelValue(v: unknown): LabelValue {
  if (v === null || v === undefined) return '—';
  if (typeof v === 'number') return round(v);
  if (typeof v === 'string') return v.slice(0, 48);
  if (typeof v === 'boolean') return v ? 'on' : 'off';
  if (Array.isArray(v)) return v.map((x) => String(labelValue(x))).join('–').slice(0, 48);
  return '…';
}

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** The fields of a setup that differ, nested ones as "conventions.harmonicsCount"; a window change is one "window". */
export function setupChanges(a: Setup, b: Setup): { field: string; from: LabelValue; to: LabelValue }[] {
  const out: { field: string; from: LabelValue; to: LabelValue }[] = [];
  const windowChanged =
    a.window !== b.window ||
    (!same(a.windowParams, b.windowParams) && windowText(a.window, a.windowParams) !== windowText(b.window, b.windowParams));
  if (windowChanged) out.push({ field: 'window', from: windowText(a.window, a.windowParams), to: windowText(b.window, b.windowParams) });
  for (const k of Object.keys(b) as (keyof Setup)[]) {
    if (k === 'window' || k === 'windowParams') continue;
    if (k === 'conventions') {
      for (const c of Object.keys(b.conventions) as (keyof Setup['conventions'])[])
        if (!same(a.conventions[c], b.conventions[c]))
          out.push({ field: `conventions.${c}`, from: labelValue(a.conventions[c]), to: labelValue(b.conventions[c]) });
      continue;
    }
    if (!same(a[k], b[k])) out.push({ field: k, from: labelValue(a[k]), to: labelValue(b[k]) });
  }
  return out;
}

function fieldChanges<T extends object>(a: T, b: T): { field: string; from: LabelValue; to: LabelValue }[] {
  const out: { field: string; from: LabelValue; to: LabelValue }[] = [];
  for (const k of Object.keys(b) as (keyof T & string)[]) if (!same(a[k], b[k])) out.push({ field: k, from: labelValue(a[k]), to: labelValue(b[k]) });
  return out;
}

function changeLabel(part: 'setup' | 'signal' | 'plot', changes: { field: string; from: LabelValue; to: LabelValue }[]): HistoryLabel {
  if (changes.length === 1) return { key: `fft.undo.${part}`, params: { ...changes[0] } };
  return { key: `fft.undo.${part}Many`, params: { count: changes.length, field: changes[0]?.field ?? '' } };
}

/**
 * The label of an edit from the document before and after it ("Window: Hann → Kaiser β 14" is
 * `{ key: 'fft.undo.setup', params: { field: 'window', from: 'hann', to: 'kaiser β 14' } }`); the page words the keys.
 */
export function describeEdit(before: FftDoc, after: FftDoc): HistoryLabel {
  const parts: HistoryLabel[] = [];
  if (before.datasets !== after.datasets && !same(before.datasets, after.datasets)) {
    const a = before.datasets;
    const b = after.datasets;
    const added = b.list.find((m) => !a.list.some((x) => x.id === m.id));
    const removed = a.list.find((m) => !b.list.some((x) => x.id === m.id));
    if (added) return { key: 'fft.undo.open', params: { name: added.name } };
    if (removed) return { key: 'fft.undo.remove', params: { name: removed.name } };
    if (a.activeId !== b.activeId) return { key: 'fft.undo.select', params: { name: b.list.find((m) => m.id === b.activeId)?.name ?? '' } };
    return { key: 'fft.undo.compare', params: { count: b.compareIds.length } };
  }
  const setup = setupChanges(before.setup, after.setup);
  if (setup.length) parts.push(changeLabel('setup', setup));
  const signal = fieldChanges<SignalDef>(before.signal, after.signal);
  if (signal.length) parts.push(changeLabel('signal', signal));
  const plot = fieldChanges<PlotChoices>(before.plot, after.plot);
  if (plot.length) parts.push(changeLabel('plot', plot));
  parts.push(...marksLabel(before, after));
  const labels = labelsLabel(before, after);
  if (labels) parts.push(labels);
  if (parts.length === 1) return parts[0];
  if (parts.length === 0) {
    if (!same(before.followed, after.followed)) return { key: 'fft.undo.followed' };
    return { key: 'fft.undo.edit' };
  }
  return { key: 'fft.undo.many', params: { count: parts.length } };
}

/**
 * U8c (D42): the label of what an edit did to the moved callouts (none when nothing): one callout moved or put back,
 * `fft.undo.labelMove` / `fft.undo.labelReset` {name}, else `fft.undo.labelsReset`. A pinned marker's callout that went
 * with its marker is the marker's edit, not one of these. The page passes its own label with the callout's name; this
 * words the rest (a pinned marker by its id: "M1").
 */
export function labelsLabel(before: FftDoc, after: FftDoc): HistoryLabel | null {
  if (before.labels === after.labels) return null;
  const kept = new Set(after.markers.map((m) => m.id));
  const gone = new Set(before.markers.filter((m) => !kept.has(m.id)).map((m) => `pin-${m.id}`));
  const ids = new Set<string>();
  let moved = false;
  for (const tab of ['spectrum', 'intnoise'] as const) {
    const b = before.labels?.[tab] ?? {};
    const a = after.labels?.[tab] ?? {};
    for (const id of new Set([...Object.keys(b), ...Object.keys(a)])) {
      if (gone.has(id)) continue;
      const x = b[id];
      const y = a[id];
      if (x && y && x[0] === y[0] && x[1] === y[1]) continue;
      ids.add(id);
      if (y) moved = true;
    }
  }
  if (ids.size === 0) return null;
  if (ids.size > 1) return { key: 'fft.undo.labelsReset' };
  const id = [...ids][0];
  return { key: moved ? 'fft.undo.labelMove' : 'fft.undo.labelReset', params: { name: id.startsWith('pin-') ? id.slice(4).toUpperCase() : id } };
}

/**
 * U4c-1 (P2, P18): the label of an action the tool names, with what it changed: "Snap to integer cycles: N 4096 →
 * 4093" is `{ key: 'fft.undo.what', params: { what: 'fft.setup.snapCycles', field: 'n', from: 4096, to: 4093 } }`
 * (`what` is the words' key). N comes first, then fs; the other changes are counted (`fft.undo.whatMore`).
 */
export function whatLabel(what: string, before: FftDoc, after: FftDoc): HistoryLabel {
  const changes = [...setupChanges(before.setup, after.setup), ...fieldChanges<SignalDef>(before.signal, after.signal)];
  const at = (f: string) => changes.findIndex((c) => c.field === f);
  const c = changes[at('n') >= 0 ? at('n') : Math.max(0, at('fs'))];
  if (!c) return { key: 'fft.undo.what', params: { what } };
  if (changes.length === 1) return { key: 'fft.undo.what', params: { what, ...c } };
  return { key: 'fft.undo.whatMore', params: { what, ...c, count: changes.length - 1 } };
}

/** A label still to be worded from its change: `fft.undo.what` with only `what` (the store fills in the rest). */
export function isPendingWhat(l: HistoryLabel | undefined): boolean {
  return !!l && l.key === 'fft.undo.what' && l.params?.field === undefined && typeof l.params?.what === 'string';
}

/** The label an edit is kept under: a pending `fft.undo.what` worded from its change, else the given one or describeEdit's. */
export function resolveLabel(label: HistoryLabel | undefined, before: FftDoc, after: FftDoc): HistoryLabel {
  if (label && isPendingWhat(label)) return whatLabel(String(label.params?.what), before, after);
  return label ?? describeEdit(before, after);
}

/**
 * Every dataset id the history refers to (past, present, future and a running gesture's base): the page keeps those
 * datasets' samples and may drop any other (ux.md §3: "their samples kept until no entry refers to them").
 */
export function referencedDatasetIds(stack: UndoStack<FftDoc>): Set<string> {
  const ids = new Set<string>();
  const add = (d: FftDoc) => {
    for (const m of d.datasets.list) ids.add(m.id);
  };
  add(stack.present);
  for (const e of stack.past) add(e.state);
  for (const e of stack.future) add(e.state);
  if (stack.gesture) add(stack.gesture.base);
  return ids;
}
