/**
 * V5b, split from plotNotes.ts in P2 (D56, BL440): the changes of the charts' notes, each one undo entry of the page
 * (labelled by `noteUndoLabel`), handed to the page's commit through plotNotes.ts' `sendNote`. In the part `notes`
 * (loaded on first use by notesPart.ts), with annotate.ts.
 */
import { addNote, noteUndoLabel, putNote, removeNote, type InlNote, type NoteChange } from '../../lib/inl/plot/annotate';
import type { PlotsState } from '../../lib/inl/plot/plotState';
import { dropSelected, notesFor, sendNote } from './plotNotes';

function send(change: NoteChange, next: (p: PlotsState) => PlotsState): void {
  sendNote((t) => noteUndoLabel(change, t), next);
}

export function addNoteTo(key: string, note: InlNote): void {
  send({ kind: 'add', note: note.kind }, (p) => addNote(p, key, note));
}

/** A note changed: `move` (dragged) or `edit` (text, colour, size). */
export function putNoteIn(key: string, note: InlNote, kind: 'move' | 'edit'): void {
  send({ kind, note: note.kind }, (p) => putNote(p, key, note));
}

export function deleteNote(key: string, id: string): void {
  const n = notesFor(key).find((q) => q.id === id);
  if (!n) return;
  dropSelected(key, id);
  send({ kind: 'delete', note: n.kind }, (p) => removeNote(p, key, id));
}

/** Several notes deleted as one undo entry (the orphaned markers). */
export function deleteNotes(key: string, ids: readonly string[]): void {
  const gone = notesFor(key).filter((q) => ids.includes(q.id));
  if (!gone.length) return;
  send({ kind: 'delete', note: gone[0].kind }, (p) => gone.reduce((q, n) => removeNote(q, key, n.id), p));
}
