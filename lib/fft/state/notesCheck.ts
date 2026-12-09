// U8d-1 (D43): the notes of a session file checked, off the first load. session.ts `checkSession` keeps the raw
// `doc.notes` as `rawNotes` without reading it; autosave.ts `restoreSession` (already async) loads this module only when
// a session has notes and calls `withNotes`; tests call the same `withNotes` synchronously on `parseSession`'s result.
// Hostile input loses only what is wrong, each named: not an array (`notes`), a bad note (`notes.<i>`, the first 16,
// then `notes.…`), a text cut at NOTE_TEXT_MAX (./notes) (`notes.<i>.text`), a duplicate id, and everything past NOTES_MAX kept
// (one `notes.…`). Reading stops at NOTES_MAX kept or 4 × NOTES_MAX read, so 100 000 notes cost a short loop. Every
// note is a fresh literal of known fields, so a raw `__proto__` is never copied. U8d-3: a bad style field (./noteStyle:
// out of its bounds, a colour the plotter does not read, or a text box's field on an arrow) drops only itself, named
// `notes.<i>.<field>` (within the same 16 names).

import { PLOT_TABS, dropPinLabels, isRecord, type FftDoc, type FftNote } from './doc';
import { sanitizeLabels } from './labelsCheck';
import { isYAxisUnit } from './settings';
import { NOTES_MAX, isNoteCoord, isNoteId, noteText } from './notes';
import { readNoteStyle, type NoteStyleKey } from './noteStyle';

/** One note read back, or null; `cut` is set when its text was cut or cleaned, `bad` lists the style fields dropped. */
function checkNote(v: unknown, flags: { cut: boolean; bad: NoteStyleKey[] }): FftNote | null {
  if (!isRecord(v) || !isNoteId(v.id) || (v.kind !== 'textbox' && v.kind !== 'arrow') || typeof v.text !== 'string') return null;
  const tab = v.tab;
  if (typeof tab !== 'string' || !(PLOT_TABS as readonly string[]).includes(tab) || !isNoteCoord(v.x) || !isNoteCoord(v.y)) return null;
  const text = noteText(v.text);
  flags.cut = text.length !== v.text.length;
  const n: FftNote = { id: v.id, kind: v.kind, tab: tab as FftNote['tab'], x: v.x, y: v.y, text };
  if (v.kind === 'arrow') {
    if (!isNoteCoord(v.x2) || !isNoteCoord(v.y2)) return null;
    n.x2 = v.x2;
    n.y2 = v.y2;
  }
  if (tab === 'spectrum') {
    if (!isYAxisUnit(v.unit) || (v.scale !== 'tone' && v.scale !== 'noise')) return null;
    n.unit = v.unit;
    n.scale = v.scale;
  } else if (tab === 'window') {
    if (v.view !== 'shape' && v.view !== 'response') return null;
    n.view = v.view;
  }
  flags.bad = readNoteStyle(v, n);
  return n;
}

/** The notes of a session file (undefined: none kept). Every dropped or cut one is named in `problems`. */
export function sanitizeNotes(raw: unknown, problems: string[] = []): FftNote[] | undefined {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw)) {
    problems.push('notes');
    return undefined;
  }
  const out: FftNote[] = [];
  const ids = new Set<string>();
  let bad = 0;
  const name = (p: string) => {
    if (bad++ < 16) problems.push(p);
    else if (bad === 17) problems.push('notes.…');
  };
  const flags: { cut: boolean; bad: NoteStyleKey[] } = { cut: false, bad: [] };
  for (let i = 0; i < raw.length; i++) {
    if (out.length >= NOTES_MAX || i >= 4 * NOTES_MAX) {
      if (bad <= 16) problems.push('notes.…');
      break;
    }
    const n = checkNote(raw[i], flags);
    if (!n || ids.has(n.id)) {
      name(`notes.${i}`);
      continue;
    }
    if (flags.cut) name(`notes.${i}.text`);
    for (const k of flags.bad) name(`notes.${i}.${k}`);
    ids.add(n.id);
    out.push(n);
  }
  return out.length ? out : undefined;
}

/**
 * A checked session with its notes and moved callouts read: `rawNotes` and `rawLabels` checked into `doc.notes` and
 * `doc.labels` (problems added) and taken off. The async restore and the tests share it.
 */
export function withNotes<T extends { doc: FftDoc; problems: string[]; rawNotes?: unknown; rawLabels?: unknown }>(checked: T): T {
  if (!('rawNotes' in checked) && !('rawLabels' in checked)) return checked;
  const { rawNotes, rawLabels, ...rest } = checked;
  const problems = [...checked.problems];
  const doc = { ...checked.doc };
  // U8d-2a: the moved callouts (./labelsCheck); a pinned marker's callout is kept only with its marker (a later pin may
  // take its id).
  const labels = dropPinLabels(sanitizeLabels(rawLabels, problems), new Set(doc.markers.map((m) => m.id)));
  if (labels) doc.labels = labels;
  else delete doc.labels;
  const notes = sanitizeNotes(rawNotes, problems);
  if (notes) doc.notes = notes;
  else delete doc.notes;
  return { ...rest, doc, problems } as T;
}
