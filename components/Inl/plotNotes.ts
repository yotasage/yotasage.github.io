/**
 * V5b (D36, D37): the charts' annotations as the page shows them, outside React (module state with `subscribeNotes`),
 * beside plotLooks.ts' looks. The notes live in the page state (`InlEditState.plots.notes`, per chart key, so every
 * change is one entry of the page's one undo stack and the session file reads them from there; never in the link or the
 * kept settings): InlTool hands them here with `syncNotes(notes, commit)` after each render, and every change goes back
 * through that `commit` with its `NoteChange` (labelled by `noteUndoLabel`). Also kept here: the selected note (one on
 * the page), which charts take notes and markers (`setNoteCaps`, read by the strip's tools), the orphaned markers per
 * key, the text measure of the charts' face and the keys Delete, Backspace and Escape for the selection.
 */
import { useSyncExternalStore } from 'react';
import { fontCss } from '../../lib/plotter/scene/font';
import type { SceneFont } from '../../lib/plotter/scene/font';
import { addNote, putNote, removeNote, type InlNote, type NoteChange, type NoteMeasure } from '../../lib/inl/plot/annotate';
import type { PlotNote, PlotsState } from '../../lib/inl/plot/plotState';

/** A change of the notes, as the page's commit takes it (one undo entry). */
export type NoteCommit = (change: NoteChange, next: (p: PlotsState) => PlotsState) => void;

/** What a chart's notes can do: notes at all (text, arrow), and markers (a chart with codes). */
export interface NoteCaps {
  markers: boolean;
}

const NONE: readonly InlNote[] = Object.freeze([]);
let notes: Readonly<Record<string, readonly PlotNote[]>> = {};
let commitFn: NoteCommit | null = null;
let selected: { key: string; id: string } | null = null;
const caps = new Map<string, NoteCaps>();
const orphans = new Map<string, readonly string[]>();
let version = 0;
const subs = new Set<() => void>();
const emit = () => {
  version++;
  subs.forEach((f) => f());
};

export const subscribeNotes = (f: () => void): (() => void) => {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
};

/** The page's notes and commit, handed over after each render (a change emits). */
export function syncNotes(next: Readonly<Record<string, readonly PlotNote[]>>, commit: NoteCommit | null): void {
  commitFn = commit;
  if (next === notes) return;
  notes = next;
  if (selected && !notesFor(selected.key).some((n) => n.id === selected!.id)) selected = null;
  emit();
}

export const notesFor = (key: string): readonly InlNote[] => (notes[key] as readonly InlNote[] | undefined) ?? NONE;

export function useNotes(key: string): readonly InlNote[] {
  return useSyncExternalStore(subscribeNotes, () => notesFor(key), () => NONE);
}

// ── The selection ──

export function selectNote(key: string, id: string | null): void {
  const next = id === null ? null : { key, id };
  if (next?.key === selected?.key && next?.id === selected?.id) return;
  selected = next;
  emit();
}

/** The selected note's id on this chart key, or null. */
export function useSelectedNote(key: string): string | null {
  return useSyncExternalStore(subscribeNotes, () => (selected?.key === key ? selected.id : null), () => null);
}

export const selectedNote = (): { key: string; id: string } | null => selected;

// ── Changes (each one undo entry) ──

function send(change: NoteChange, next: (p: PlotsState) => PlotsState): void {
  commitFn?.(change, next);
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
  if (selected?.key === key && selected.id === id) selected = null;
  send({ kind: 'delete', note: n.kind }, (p) => removeNote(p, key, id));
}

/** Several notes deleted as one undo entry (the orphaned markers). */
export function deleteNotes(key: string, ids: readonly string[]): void {
  const gone = notesFor(key).filter((q) => ids.includes(q.id));
  if (!gone.length) return;
  send({ kind: 'delete', note: gone[0].kind }, (p) => gone.reduce((q, n) => removeNote(q, key, n.id), p));
}

// ── What each chart can take, and its orphans ──

export function setNoteCaps(key: string, c: NoteCaps): void {
  const have = caps.get(key);
  if (have && have.markers === c.markers) return;
  caps.set(key, c);
  emit();
}

export function dropNoteCaps(key: string): void {
  if (caps.delete(key)) emit();
}

/** What a chart key takes (null: no notes). */
export const noteCapsOf = (key: string | null | undefined): NoteCaps | null => (key ? caps.get(key) ?? null : null);

/** Whether a chart key takes notes (null: none) and markers. */
export function useNoteCaps(key: string | null): NoteCaps | null {
  return useSyncExternalStore(subscribeNotes, () => (key ? caps.get(key) ?? null : null), () => null);
}

export function setOrphans(key: string, ids: readonly string[]): void {
  const have = orphans.get(key) ?? NONE_IDS;
  if (have.length === ids.length && have.every((v, i) => v === ids[i])) return;
  if (ids.length) orphans.set(key, ids);
  else orphans.delete(key);
  emit();
}
const NONE_IDS: readonly string[] = Object.freeze([]);

export function useOrphans(key: string): readonly string[] {
  return useSyncExternalStore(subscribeNotes, () => orphans.get(key) ?? NONE_IDS, () => NONE_IDS);
}

// ── The measure and the keys ──

let measureCtx: CanvasRenderingContext2D | null = null;
let measureFn: NoteMeasure | undefined;
/** Text widths in a note's font on a canvas of the page's own (the engine's estimate without one). */
export function noteMeasure(): NoteMeasure | undefined {
  if (measureFn) return measureFn;
  if (typeof document === 'undefined') return undefined;
  measureCtx ??= document.createElement('canvas').getContext('2d');
  const ctx = measureCtx;
  if (!ctx) return undefined;
  measureFn = (s: string, f: SceneFont) => {
    ctx.font = fontCss(f);
    return ctx.measureText(s).width;
  };
  return measureFn;
}

const inField = (el: EventTarget | null): boolean =>
  el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || !!el.closest('[role=dialog],[role=menu]'));

/** Delete or Backspace deletes the selected note, Escape lets it go (not while typing). Returns the cleanup. */
export function installNoteKeys(): () => void {
  const down = (e: KeyboardEvent) => {
    if (!selected || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented || inField(e.target)) return;
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      deleteNote(selected.key, selected.id);
    } else if (e.key === 'Escape') selectNote('', null);
  };
  window.addEventListener('keydown', down);
  return () => window.removeEventListener('keydown', down);
}

/** For tests of the store: the version counter. */
export const notesVersion = (): number => version;
