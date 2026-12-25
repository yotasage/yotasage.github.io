/**
 * V5b (D36, D37): the charts' annotations as the page shows them, outside React (module state with `subscribeNotes`),
 * beside plotLooks.ts' looks. The notes live in the page state (`InlEditState.plots.notes`, per chart key, so every
 * change is one entry of the page's one undo stack and the session file reads them from there; never in the link or the
 * kept settings): InlTool hands them here with `syncNotes(notes, commit)` after each render, and every change goes back
 * through that `commit` with its undo label. Also kept here: the selected note (one on the page), which charts take
 * notes and markers (`setNoteCaps`, read by the strip's tools), the orphaned markers per key, the text measure of the
 * charts' face and the keys Delete, Backspace and Escape for the selection.
 * P2 (D56, BL440): this store is in the page's first load, the changes themselves (noteOps.ts, with annotate.ts) in the
 * part `notes` (notesPart.ts); a change is only made once that part is there, so `sendNote` takes the label ready made.
 */
import { useSyncExternalStore } from 'react';
import type { InlNote } from '../../lib/inl/plot/annotate';
import type { PlotNote, PlotsState, PlotWords } from '../../lib/inl/plot/plotState';
import { NOTES } from './notesPart';
import { analyserOff } from './useTheoryTab';

/** A change of the notes, as the page's commit takes it (one undo entry): its label in the page's words, and the change. */
export type NoteCommit = (label: (t: PlotWords) => string, next: (p: PlotsState) => PlotsState) => void;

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

/** Whether any chart has a note (the exports load the part `notes` first then). */
export const anyNotes = (): boolean => Object.keys(notes).length > 0;

export function useNotes(key: string): readonly InlNote[] {
  return useSyncExternalStore(subscribeNotes, () => notesFor(key), () => NONE);
}

// ── K13c (BL454): "Add a note here" from the chart menu, taken by that chart's notes (ChartNotes.tsx) once there ──

let ask: { key: string; px: number; py: number } | null = null;

/** A text note asked for at a point of a chart's box (its px); the chart's notes load if they are not there yet. */
export function askNoteAt(key: string, px: number, py: number): void {
  ask = { key, px, py };
  emit();
}

/** Whether a note is asked for on `key` (useChartNotes asks for the part then). */
export const noteAsked = (key: string): boolean => ask?.key === key;

/** The ask on `key`, forgotten once taken. */
export function takeNoteAsk(key: string): { px: number; py: number } | null {
  if (ask?.key !== key) return null;
  const a = ask;
  ask = null;
  emit();
  return a;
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

// ── Changes (each one undo entry; made by noteOps.ts in the part `notes`) ──

/** Hands a change to the page's commit (one undo entry). */
export function sendNote(label: (t: PlotWords) => string, next: (p: PlotsState) => PlotsState): void {
  commitFn?.(label, next);
}

/** Lets the selection go when its note is deleted (noteOps.ts' `deleteNote`). */
export function dropSelected(key: string, id: string): void {
  if (selected?.key === key && selected.id === id) selected = null;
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

// ── The keys (K12, BL883: the measure moved to noteMeasure.ts, which only later parts use) ──

const inField = (el: EventTarget | null): boolean =>
  el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || !!el.closest('[role=dialog],[role=menu]'));

/** Delete or Backspace deletes the selected note, Escape lets it go (not while typing). Returns the cleanup. */
export function installNoteKeys(): () => void {
  const down = (e: KeyboardEvent) => {
    // P3 (D49): nothing while the Theory tab shows.
    if (!selected || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented || inField(e.target) || analyserOff()) return;
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      // A note is only selected once the part `notes` is there.
      NOTES.mod?.deleteNote(selected.key, selected.id);
    } else if (e.key === 'Escape') selectNote('', null);
  };
  window.addEventListener('keydown', down);
  return () => window.removeEventListener('keydown', down);
}

/** For tests of the store: the version counter. */
export const notesVersion = (): number => version;
