// INL step W3b (BL462): a removed dataset is held until its undo entry leaves the plotter's history; Undo puts it
// back where it was, Redo takes it out again, and the record is dropped (the dataset freed) once the entry is gone.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { DatasetShell } from './data/shell';
import { createUndoStack, pushEdit, redoEdit, undoEdit, beginGesture, updateGesture, cancelGesture, type HistoryLabel, type UndoStack } from './history';
import { heldPlace, reconcileHeld, type HeldDataset } from './heldDatasets';

type Doc = { traces: Array<{ datasetId: string }>; n: number };
const ds = (id: string) => ({ id }) as unknown as DatasetShell;
const ids = (list: readonly DatasetShell[]) => list.map((d) => d.id).join(',');

/** Three datasets with a trace each; `b` removed as one labelled edit, as handleRemoveDataset does. */
function removed(limit?: number) {
  const a = ds('a'), b = ds('b'), c = ds('c');
  const start: Doc = { traces: [{ datasetId: 'a' }, { datasetId: 'b' }, { datasetId: 'c' }], n: 0 };
  const label: HistoryLabel = { key: 'plotter.edit.removeDataset', params: { name: 'b' } };
  let stack: UndoStack<Doc> = createUndoStack(start, limit);
  stack = pushEdit(stack, { ...start, traces: start.traces.filter((t) => t.datasetId !== 'b') }, label);
  const held: HeldDataset[] = [{ shell: b, index: 1, label }];
  return { a, b, c, label, stack, held, list: [a, c] };
}

test('W3b: Undo puts the dataset back at its place, Redo takes it out, Undo again brings it back', () => {
  const r = removed();
  let { stack } = r;
  let s = reconcileHeld(r.held, r.list, stack);
  assert.equal(ids(s.datasets), 'a,c');
  assert.equal(s.held, r.held, 'nothing changes right after the remove');
  assert.equal(s.datasets, r.list);
  stack = undoEdit(stack).stack;
  s = reconcileHeld(s.held, s.datasets, stack);
  assert.equal(ids(s.datasets), 'a,b,c');
  assert.equal(s.held.length, 1);
  stack = redoEdit(stack).stack;
  s = reconcileHeld(s.held, s.datasets, stack);
  assert.equal(ids(s.datasets), 'a,c');
  stack = undoEdit(stack).stack;
  s = reconcileHeld(s.held, s.datasets, stack);
  assert.equal(ids(s.datasets), 'a,b,c');
  assert.equal(heldPlace(stack, r.label), 'undone');
});

test('W3b: a new edit after the Undo drops the record and keeps the dataset', () => {
  const r = removed();
  let stack = undoEdit(r.stack).stack;
  let s = reconcileHeld(r.held, r.list, stack);
  stack = pushEdit(stack, { ...stack.present, n: 1 }, { key: 'other' });
  s = reconcileHeld(s.held, s.datasets, stack);
  assert.equal(s.held.length, 0);
  assert.equal(ids(s.datasets), 'a,b,c');
});

test('W3b: the remove falling off the history cap frees the dataset; edits before it keep it', () => {
  const r = removed(5);
  let stack = r.stack;
  let s = reconcileHeld(r.held, r.list, stack);
  for (let i = 1; i <= 4; i++) {
    stack = pushEdit(stack, { ...stack.present, n: i }, { key: `e${i}` });
    s = reconcileHeld(s.held, s.datasets, stack);
    assert.equal(s.held.length, 1, `still held after ${i} edits`);
  }
  stack = pushEdit(stack, { ...stack.present, n: 5 }, { key: 'e5' });
  s = reconcileHeld(s.held, s.datasets, stack);
  assert.equal(s.held.length, 0);
  assert.equal(ids(s.datasets), 'a,c');
});

test('W3b: a new workspace (history reset) frees a removed dataset', () => {
  const r = removed();
  const s = reconcileHeld(r.held, r.list, createUndoStack<Doc>({ traces: [], n: 0 }));
  assert.equal(s.held.length, 0);
  assert.equal(ids(s.datasets), 'a,c');
});

test('W3b: a remove made during a gesture counts as done, and its cancel brings the dataset back', () => {
  const a = ds('a'), b = ds('b');
  const label: HistoryLabel = { key: 'plotter.edit.removeDataset' };
  const start: Doc = { traces: [{ datasetId: 'a' }, { datasetId: 'b' }], n: 0 };
  let stack = beginGesture(createUndoStack(start), label);
  stack = updateGesture(stack, { ...start, traces: [{ datasetId: 'a' }] });
  const held: HeldDataset[] = [{ shell: b, index: 1, label }];
  let s = reconcileHeld(held, [a], stack);
  assert.equal(ids(s.datasets), 'a');
  assert.equal(s.held.length, 1);
  stack = cancelGesture(stack);
  s = reconcileHeld(s.held, s.datasets, stack);
  assert.equal(ids(s.datasets), 'a,b');
  assert.equal(s.held.length, 0);
});

test('W3b: a remove that made no entry (a dataset without traces) is freed at once', () => {
  const a = ds('a'), b = ds('b');
  const start: Doc = { traces: [{ datasetId: 'a' }], n: 0 };
  const label: HistoryLabel = { key: 'plotter.edit.removeDataset' };
  const stack = pushEdit(createUndoStack(start), { ...start }, label);
  assert.equal(stack.past.length, 0);
  const s = reconcileHeld([{ shell: b, index: 1, label }], [a], stack);
  assert.equal(s.held.length, 0);
  assert.equal(ids(s.datasets), 'a');
});

test('W3b: a dataset removed, brought back and removed again is held once, by the newer entry', () => {
  const r = removed();
  let stack = undoEdit(r.stack).stack;
  let s = reconcileHeld(r.held, r.list, stack);
  const label2: HistoryLabel = { key: 'plotter.edit.removeDataset', params: { name: 'b' } };
  stack = pushEdit(stack, { ...stack.present, traces: stack.present.traces.filter((t) => t.datasetId !== 'b') }, label2);
  s = reconcileHeld([...s.held, { shell: r.b, index: 1, label: label2 }], s.datasets.filter((d) => d.id !== 'b'), stack);
  assert.equal(s.held.length, 1);
  assert.equal(s.held[0].label, label2);
  assert.equal(ids(s.datasets), 'a,c');
  stack = undoEdit(stack).stack;
  s = reconcileHeld(s.held, s.datasets, stack);
  assert.equal(ids(s.datasets), 'a,b,c');
});
