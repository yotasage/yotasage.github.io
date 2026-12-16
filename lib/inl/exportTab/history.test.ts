// Step E1 of docs/inl-dnl/milestones-7.md (D82): the Export tab's labelled undo stack: undo and redo through 100
// entries with their labels, the oldest dropped past the limit, redo cleared by a new edit, merge keys, and the stack
// driving real Export doc edits.
import assert from 'node:assert/strict';
import test from 'node:test';
import { applyEdit, editLabel, emptyDoc, type ExportDoc, type ExportEdit } from './doc';
import { canRedo, canUndo, emptyHistory, HISTORY_LIMIT, record, redo, redoLabel, undo, undoLabel, type History } from './history';

test('history: undo and redo through 100 entries, each with its label, back to the start and forward again', () => {
  assert.equal(HISTORY_LIMIT, 100);
  let h: History<number> = emptyHistory<number>();
  let cur: number = 0;
  for (let i = 1; i <= 100; i++) {
    h = record(h, cur, `set ${i}`);
    cur = i;
  }
  assert.equal(h.past.length, 100);
  assert.equal(undoLabel(h), 'set 100');
  for (let i = 100; i >= 1; i--) {
    const u: { state: number; history: History<number>; label: string } = undo(h, cur)!;
    assert.equal(u.label, `set ${i}`);
    assert.equal(u.state, i - 1);
    h = u.history;
    cur = u.state;
  }
  assert.equal(cur, 0);
  assert.equal(canUndo(h), false);
  assert.equal(undo(h, cur), null);
  assert.equal(redoLabel(h), 'set 1');
  for (let i = 1; i <= 100; i++) {
    const r: { state: number; history: History<number>; label: string } = redo(h, cur)!;
    assert.equal(r.label, `set ${i}`);
    assert.equal(r.state, i);
    h = r.history;
    cur = r.state;
  }
  assert.equal(cur, 100);
  assert.equal(canRedo(h), false);
  assert.equal(redo(h, cur), null);
  assert.equal(h.past.length + h.future.length, 100);
});

test('history: past the limit the oldest is dropped; a new edit clears redo', () => {
  let h = emptyHistory<number>();
  for (let i = 0; i < 130; i++) h = record(h, i, `e${i}`);
  assert.equal(h.past.length, 100);
  assert.equal(h.past[0].state, 30, 'the 30 oldest are gone');
  let u = undo(h, 130)!;
  u = undo(u.history, u.state)!;
  assert.equal(u.history.future.length, 2);
  const after = record(u.history, u.state, 'new');
  assert.equal(after.future.length, 0);
  assert.equal(undoLabel(after), 'new');
  const small = record(record(record(emptyHistory<string>(2), 'a', '1'), 'b', '2'), 'c', '3');
  assert.deepEqual(small.past.map((e) => e.state), ['b', 'c']);
  assert.equal(emptyHistory(0).limit, 1);
});

test('history: a merge key folds a run of edits into one entry, keeping the oldest state', () => {
  let h = emptyHistory<number>();
  h = record(h, 0, 'width', 'width:f1');
  h = record(h, 1, 'width', 'width:f1');
  h = record(h, 2, 'width', 'width:f1');
  assert.equal(h.past.length, 1);
  assert.equal(h.past[0].state, 0);
  h = record(h, 3, 'other', 'other');
  assert.equal(h.past.length, 2);
  h = record(h, 4, 'plain');
  h = record(h, 5, 'plain');
  assert.equal(h.past.length, 4, 'no key: never merged');
  // After an undo the next edit with the same key is a new entry.
  const u = undo(record(emptyHistory<number>(), 0, 'w', 'k'), 1)!;
  const again = record(record(u.history, u.state, 'w', 'k'), 2, 'w', 'k');
  assert.equal(again.past.length, 1);
});

test('history: drives Export doc edits; undo restores the doc object itself', () => {
  const t = (k: string, v?: Record<string, string | number>) => (v ? `${k}:${Object.values(v).join('/')}` : k);
  let doc = emptyDoc();
  let h: History<ExportDoc> = emptyHistory();
  const docs: ExportDoc[] = [doc];
  const edits: ExportEdit[] = [
    { kind: 'add', figure: { name: 'A · INL', kind: 'inl', source: { kind: 'dac', id: 'A', name: 'A0.CSV', sha256: null }, options: {}, code: null, view: { panels: {} }, looks: {}, notes: [], title: '', labels: {}, legend: null, size: null, inBatch: true } },
    { kind: 'look', patch: { palette: 'okabe-ito' } },
    { kind: 'title', id: 'f1', title: 'INL' },
    { kind: 'remove', id: 'f1' },
  ];
  for (const e of edits) {
    const next = applyEdit(doc, e);
    h = record(h, doc, editLabel(e, doc, t));
    doc = next;
    docs.push(doc);
  }
  assert.equal(undoLabel(h), 'inl.exp.undo.remove:A · INL');
  for (let i = docs.length - 2; i >= 0; i--) {
    const u = undo(h, doc)!;
    assert.equal(u.state, docs[i]);
    h = u.history;
    doc = u.state;
  }
  assert.deepEqual(doc, emptyDoc());
});
