// U8d-1 (D43): the visitor's notes on the plot, off the first load (the plot's scene chunk imports it through
// lib/fft/plot/figureNotes.ts; the notes part of U8d-2 through the scene). Pure functions over the document's
// `FftNote[]` and the store's `edit` actions built from them: add, edit, move (body, tip, tail) and delete, each one
// undo entry with its words (lib/ui/i18n/fftFigure.ts, registered with the scene chunk: such an entry only exists once
// the scene is loaded), none for a no-op. The unit rule: a spectrum note is shown only in the unit and scale it was
// placed in, a window note only in its view; the others hide and `notesHidden` counts them for the Notes list (U8d-2b).
// Imports doc.ts and the store as types only, so nothing here joins the first load.

import type { HistoryLabel } from '../../plotter/history';
import type { PlotTabId, SpectrumScale, YAxisUnit } from '../types';
import type { FftDoc, FftNote, WindowViewId } from './doc';
import type { EditAction } from './store';

/** At most this many notes in a document; a note's text at most this many characters (64 × 1000 fits a session). */
export const NOTES_MAX = 64;
export const NOTE_TEXT_MAX = 1000;
/** The largest coordinate kept (finite, and far from overflowing in a pixel map). */
export const NOTE_COORD_MAX = 1e300;

/** The part of a note that moves: a textbox's box or an arrow's shaft (`body`), an arrow's tip or tail. */
export type NoteHandle = 'body' | 'tip' | 'tail';

/** What the plot shows, as far as the unit rule asks. */
export interface NotePlot {
  tab: PlotTabId;
  yUnit: YAxisUnit;
  scale?: SpectrumScale;
  windowView: WindowViewId;
}

// Control characters but tab and line feed (\r goes: a pasted CRLF keeps one break).
const TEXT_CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f]/g;

/** A note's text: line breaks and tabs kept, other control characters removed, cut to NOTE_TEXT_MAX. */
export const noteText = (v: string): string => v.replace(TEXT_CONTROL, '').slice(0, NOTE_TEXT_MAX);

export const isNoteId = (v: unknown): v is string => typeof v === 'string' && /^n\d{1,6}$/.test(v);

/** A coordinate a note may keep. */
export const isNoteCoord = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= NOTE_COORD_MAX;

/** The next free note id ("n1", "n2", …: one more than the highest). */
export function nextNoteId(list: readonly FftNote[]): string {
  let top = 0;
  for (const n of list) top = Math.max(top, Number(n.id.slice(1)) || 0);
  return `n${Math.min(top + 1, 999999)}`;
}

const DB_UNITS: readonly string[] = ['dBFS', 'dBV', 'dBm'];

/** A note's unit and scale (spectrum) or view (window) as the plot shows them now. */
export function noteWhere(plot: NotePlot): Pick<FftNote, 'unit' | 'scale' | 'view'> {
  if (plot.tab === 'spectrum') return { unit: plot.yUnit, scale: plot.scale ?? 'tone' };
  if (plot.tab === 'window') return { view: plot.windowView };
  return {};
}

/**
 * The unit rule: a note is shown on its own tab; a spectrum note only in its unit and, for dBFS, dBV and dBm, its scale
 * (amplitude or noise: the other units have one); a window note only in its view.
 */
export function noteShown(n: FftNote, plot: NotePlot): boolean {
  if (n.tab !== plot.tab) return false;
  if (n.tab === 'spectrum') return n.unit === plot.yUnit && (!DB_UNITS.includes(plot.yUnit) || (n.scale ?? 'tone') === (plot.scale ?? 'tone'));
  if (n.tab === 'window') return n.view === plot.windowView;
  return true;
}

/** The notes `plot` shows, in their order (the last drawn on top). */
export const notesShown = (list: readonly FftNote[] | undefined, plot: NotePlot): FftNote[] => (list ?? []).filter((n) => noteShown(n, plot));

/**
 * The notes of the plot's tab it hides (kept for another unit, scale or view): their count and where they are shown,
 * once each, in the order of the notes (the Notes list's line "{n} notes kept for another unit" and its switch).
 */
export function notesHidden(list: readonly FftNote[] | undefined, plot: NotePlot): { count: number; places: Pick<FftNote, 'unit' | 'scale' | 'view'>[] } {
  const places: Pick<FftNote, 'unit' | 'scale' | 'view'>[] = [];
  const seen = new Set<string>();
  let count = 0;
  for (const n of list ?? []) {
    if (n.tab !== plot.tab || noteShown(n, plot)) continue;
    count++;
    const at = n.tab === 'window' ? { view: n.view } : { unit: n.unit, scale: DB_UNITS.includes(n.unit ?? '') ? (n.scale ?? 'tone') : undefined };
    const key = `${at.view ?? ''}|${'unit' in at ? `${at.unit}|${at.scale ?? ''}` : ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    places.push(at);
  }
  return { count, places };
}

// ---- The list's edits (the same array when nothing changes) --------------------------------------------------------

/** A new note's fields checked and copied (a fresh literal of known fields), or null. */
function made(id: string, n: Omit<FftNote, 'id'>): FftNote | null {
  if (!isNoteCoord(n.x) || !isNoteCoord(n.y) || (n.kind !== 'textbox' && n.kind !== 'arrow')) return null;
  const out: FftNote = { id, kind: n.kind, tab: n.tab, x: n.x, y: n.y, text: noteText(String(n.text ?? '')) };
  if (n.kind === 'arrow') {
    if (!isNoteCoord(n.x2) || !isNoteCoord(n.y2)) return null;
    out.x2 = n.x2;
    out.y2 = n.y2;
  }
  if (n.tab === 'spectrum') {
    if (!n.unit) return null;
    out.unit = n.unit;
    out.scale = n.scale ?? 'tone';
  } else if (n.tab === 'window') {
    if (!n.view) return null;
    out.view = n.view;
  }
  return out;
}

/** `list` with `note` added under the next free id (none past NOTES_MAX or with a bad coordinate). */
export function addNote(list: readonly FftNote[], note: Omit<FftNote, 'id'>): readonly FftNote[] {
  if (list.length >= NOTES_MAX) return list;
  const n = made(nextNoteId(list), note);
  return n ? [...list, n] : list;
}

function replace(list: readonly FftNote[], id: string, change: (n: FftNote) => FftNote | null): readonly FftNote[] {
  const at = list.findIndex((n) => n.id === id);
  if (at < 0) return list;
  const next = change(list[at]);
  if (!next || JSON.stringify(next) === JSON.stringify(list[at])) return list;
  const out = list.slice();
  out[at] = next;
  return out;
}

/** `list` with the text of note `id` set (cleaned as noteText). */
export const editNote = (list: readonly FftNote[], id: string, text: string): readonly FftNote[] =>
  replace(list, id, (n) => ({ ...n, text: noteText(String(text)) }));

/** The note's coordinates after moving `handle` by (`dx`, `dy`) in data units: the body moves an arrow's tip and tail. */
export function movedNote(n: FftNote, handle: NoteHandle, dx: number, dy: number): FftNote {
  const out = { ...n };
  const tip = handle === 'body' || handle === 'tip' || n.kind === 'textbox';
  const tail = n.kind === 'arrow' && (handle === 'body' || handle === 'tail');
  if (tip) {
    out.x = n.x + dx;
    out.y = n.y + dy;
  }
  if (tail) {
    out.x2 = (n.x2 ?? n.x) + dx;
    out.y2 = (n.y2 ?? n.y) + dy;
  }
  return out;
}

const coordsOk = (n: FftNote) => isNoteCoord(n.x) && isNoteCoord(n.y) && (n.kind === 'textbox' || (isNoteCoord(n.x2) && isNoteCoord(n.y2)));

/** `list` with note `id`'s `handle` moved by (`dx`, `dy`) in data units (none past NOTE_COORD_MAX). */
export const moveNote = (list: readonly FftNote[], id: string, handle: NoteHandle, dx: number, dy: number): readonly FftNote[] =>
  replace(list, id, (n) => {
    const m = movedNote(n, handle, dx, dy);
    return coordsOk(m) ? m : null;
  });

/** `list` with note `id` at the coordinates of `at` (a drag's place from ../plot/noteMarks `dragNote`). */
export const placeNote = (list: readonly FftNote[], id: string, at: Pick<FftNote, 'x' | 'y' | 'x2' | 'y2'>): readonly FftNote[] =>
  replace(list, id, (n) => {
    const m: FftNote = { ...n, x: at.x, y: at.y };
    if (n.kind === 'arrow') {
      m.x2 = at.x2 ?? n.x2;
      m.y2 = at.y2 ?? n.y2;
    }
    return coordsOk(m) ? m : null;
  });

/** `list` without note `id`. */
export const removeNote = (list: readonly FftNote[], id: string): readonly FftNote[] => removeNotes(list, [id]);

/** `list` without the notes `ids` (every note when absent). */
export function removeNotes(list: readonly FftNote[], ids?: readonly string[]): readonly FftNote[] {
  const out = ids ? list.filter((n) => !ids.includes(n.id)) : [];
  return out.length === list.length ? list : out;
}

// ---- The store's edits (one undo entry each) -----------------------------------------------------------------------

/** `doc` with `notes` (an empty list: the key left out, so a document without notes is as it was). */
export function withNotes(doc: FftDoc, notes: readonly FftNote[]): FftDoc {
  if (notes === (doc.notes ?? NONE) || (!notes.length && !doc.notes)) return doc;
  const out = { ...doc };
  if (notes.length) out.notes = notes as FftNote[];
  else delete out.notes;
  return out;
}

const NONE: readonly FftNote[] = [];

const edit = (change: (list: readonly FftNote[]) => readonly FftNote[], label: HistoryLabel): EditAction => ({
  type: 'edit',
  edit: (doc) => withNotes(doc, change(doc.notes ?? NONE)),
  label,
});

/** Undo words: "Add note" / "Add arrow", "Edit note", "Move note" / "Move arrow", "Delete note", "Delete all notes". */
const word = (what: 'Add' | 'Edit' | 'Move' | 'Delete', kind: FftNote['kind'] | undefined): HistoryLabel => ({
  key: `fft.undo.${kind === 'arrow' ? 'arrow' : 'note'}${what}`,
});

/** Adds a note under the next free id. Placing and typing a new note is one entry: U8d-2 runs it as a gesture (`begin` with these words). */
export const noteAdd = (note: Omit<FftNote, 'id'>): EditAction => edit((l) => addNote(l, note), word('Add', note.kind));

/** Sets a note's text. `kind` words the entry (an arrow's label: "Edit arrow"). */
export const noteEdit = (id: string, text: string, kind?: FftNote['kind']): EditAction => edit((l) => editNote(l, id, text), word('Edit', kind));

/** Moves a note's handle by data units, or (`at`) to a drag's place. */
export const noteMove = (id: string, kind: FftNote['kind'], move: { handle: NoteHandle; dx: number; dy: number } | { at: Pick<FftNote, 'x' | 'y' | 'x2' | 'y2'> }): EditAction =>
  edit((l) => ('at' in move ? placeNote(l, id, move.at) : moveNote(l, id, move.handle, move.dx, move.dy)), word('Move', kind));

/** Deletes a note. */
export const noteDelete = (id: string, kind?: FftNote['kind']): EditAction => edit((l) => removeNote(l, id), word('Delete', kind));

/** Deletes the notes `ids` (every note when absent): "Delete all notes" (one note: its own words). */
export function notesDelete(ids?: readonly string[], list?: readonly FftNote[]): EditAction {
  if (ids?.length === 1) return noteDelete(ids[0], list?.find((n) => n.id === ids[0])?.kind);
  return edit((l) => removeNotes(l, ids), { key: 'fft.undo.notesDelete' });
}
