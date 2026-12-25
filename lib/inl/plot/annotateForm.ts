/**
 * V5a (D36, D37): the INL & DNL analyser's annotations as data: the plotter's text box and arrow (`PlotAnnotation`,
 * data-space `x, y` and `x2, y2`, on a panel of the chart named by id) and INL's own code marker, pinned to a code of
 * a trace. Kept per chart key in `plots.notes` (plotState.ts); this file reads them back from a session file
 * (`readNote`: every field checked, a bad note dropped, the plots caps kept), changes them as pure functions over the
 * plots state, and names each change for the undo stack (`noteUndoLabel`). Drawing, hit tests and drags are in
 * annotate.ts, which re-exports this file; session.ts imports only this one.
 */
import type { PlotAnnotation } from '../../plotter/types';
import { goodColour, PLOTS_LIMITS, type PlotNote, type PlotsState, type PlotWords } from './plotState';
import { setNotes } from './plotEdit';

/** The plotter's text box, its `subplot` the chart's panel id. */
export type TextNote = Omit<PlotAnnotation, 'kind' | 'subplot'> & { kind: 'textbox'; subplot: string };
/** The plotter's arrow (`x, y` the tip, `x2, y2` the tail), its `subplot` the chart's panel id. */
export type ArrowNote = Omit<PlotAnnotation, 'kind' | 'subplot'> & { kind: 'arrow'; subplot: string };
/**
 * A ring on `code` of trace `trace`, its label the code and the trace's value there; where it sits is looked up when
 * it is drawn (annotate.ts' `MarkerSource`), so it follows the data. `labelDx, labelDy`: the label box's offset from
 * the ring in px once dragged (absent: placed beside the ring). `text`: words put before the code and value.
 */
export type MarkerNote = {
  id: string;
  kind: 'marker';
  subplot: string;
  trace: string;
  code: number;
  color: string;
  bgColor?: string;
  fontSize?: number;
  text?: string;
  labelDx?: number;
  labelDy?: number;
  showLabel?: boolean;
  /** K28 (BL811): the time correction `code` is on, for a marker by time in a figure of the Export tab (export/figTimes.ts). */
  on?: { factor: number; offsetMs: number };
};

export type InlNote = TextNote | ArrowNote | MarkerNote;
export type NoteKind = InlNote['kind'];
export const NOTE_KINDS: readonly NoteKind[] = ['textbox', 'arrow', 'marker'];

/** Caps of one note's fields (the whole note also within `PLOTS_LIMITS.noteChars` as JSON). */
export const NOTE_LIMITS = Object.freeze({ text: 1000, id: 40, fontMin: 6, fontMax: 48, padMax: 40, borderMax: 8, offset: 4000 });

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;
/** Control characters but the line break and the tab (a note's text may have several lines). */
// eslint-disable-next-line no-control-regex
const TEXT_CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f]/;
const ID = /^[A-Za-z0-9_-]+$/;

const goodName = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max && !CONTROL.test(v);
const goodId = (v: unknown): v is string => typeof v === 'string' && v.length <= NOTE_LIMITS.id && ID.test(v);
const goodNoteText = (v: unknown): v is string => typeof v === 'string' && v.length <= NOTE_LIMITS.text && !TEXT_CONTROL.test(v);
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const within = (v: unknown, lo: number, hi: number): v is number => finite(v) && v >= lo && v <= hi;

/** The optional style fields of a text box or arrow, each kept only when good. */
function readStyle(v: Record<string, unknown>, out: Record<string, unknown>): void {
  if (goodColour(v.bgColor)) out.bgColor = v.bgColor;
  if (within(v.fontSize, NOTE_LIMITS.fontMin, NOTE_LIMITS.fontMax)) out.fontSize = v.fontSize;
  if (v.fontWeight === 'normal' || v.fontWeight === 'bold') out.fontWeight = v.fontWeight;
  if (v.textAlign === 'left' || v.textAlign === 'center' || v.textAlign === 'right') out.textAlign = v.textAlign;
  if (within(v.bgOpacity, 0, 1)) out.bgOpacity = v.bgOpacity;
  if (within(v.borderWidth, 0, NOTE_LIMITS.borderMax)) out.borderWidth = v.borderWidth;
  if (within(v.padding, 0, NOTE_LIMITS.padMax)) out.padding = v.padding;
}

/**
 * One annotation read back (a session file, a pasted state): a clean copy with only the known fields, or null when
 * its kind, id, panel, position, text, trace or code is bad or it is longer than `PLOTS_LIMITS.noteChars` as JSON. A
 * bad optional field (a colour, size, offset) is dropped and the note kept; a bad colour reads as the theme's.
 */
export function readNote(v: unknown): InlNote | null {
  if (!isObj(v) || !goodId(v.id) || !goodName(v.subplot, PLOTS_LIMITS.id)) return null;
  if (v.text !== undefined && !goodNoteText(v.text)) return null;
  const color = goodColour(v.color) ? v.color : '';
  let out: Record<string, unknown>;
  if (v.kind === 'textbox' || v.kind === 'arrow') {
    if (!finite(v.x) || !finite(v.y)) return null;
    out = { id: v.id, kind: v.kind, subplot: v.subplot, x: v.x, y: v.y, text: v.text ?? '', color, yAxis: v.yAxis === 'right' ? 'right' : 'left' };
    if (v.kind === 'arrow' && finite(v.x2) && finite(v.y2)) {
      out.x2 = v.x2;
      out.y2 = v.y2;
    }
    readStyle(v, out);
  } else if (v.kind === 'marker') {
    if (!goodName(v.trace, PLOTS_LIMITS.id) || !Number.isSafeInteger(v.code)) return null;
    out = { id: v.id, kind: 'marker', subplot: v.subplot, trace: v.trace, code: v.code, color };
    if (goodColour(v.bgColor)) out.bgColor = v.bgColor;
    if (within(v.fontSize, NOTE_LIMITS.fontMin, NOTE_LIMITS.fontMax)) out.fontSize = v.fontSize;
    if (v.text) out.text = v.text;
    if (within(v.labelDx, -NOTE_LIMITS.offset, NOTE_LIMITS.offset) && within(v.labelDy, -NOTE_LIMITS.offset, NOTE_LIMITS.offset)) {
      out.labelDx = v.labelDx;
      out.labelDy = v.labelDy;
    }
    if (v.showLabel === false) out.showLabel = false;
    if (isObj(v.on) && within(v.on.factor, 0.01, 100) && within(v.on.offsetMs, -1e13, 1e13)) out.on = { factor: v.on.factor, offsetMs: v.on.offsetMs };
  } else return null;
  return JSON.stringify(out).length <= PLOTS_LIMITS.noteChars ? (out as InlNote) : null;
}

/** As `readNote`, typed for `readPlots(v, readPlotNote)` and `plotsJson(p, readPlotNote)`. */
export const readPlotNote = (v: unknown): PlotNote | null => readNote(v);

// ── Changes of the plots state ─────────────────────────────────────────────────────────────────────────────────

/** The annotations of a chart key (in drawing order: the last on top). */
export const notesOf = (p: PlotsState<PlotNote>, key: string): readonly InlNote[] => (p.notes[key] ?? []) as readonly InlNote[];

/** Whether a chart key has room for another annotation (`PLOTS_LIMITS.notes`). */
export const canAddNote = (p: PlotsState<PlotNote>, key: string): boolean => notesOf(p, key).length < PLOTS_LIMITS.notes;

/** An id not used by any note of `list`: `n<k>`, one past the highest. */
export function nextNoteId(list: readonly { id: string }[]): string {
  let k = 0;
  for (const n of list) {
    const m = /^n(\d{1,9})$/.exec(n.id);
    if (m) k = Math.max(k, Number(m[1]));
  }
  return `n${k + 1}`;
}

/** `note` added on top of the chart key's notes (unchanged when the key is full or the id is taken). */
export function addNote<A extends PlotNote>(p: PlotsState<A>, key: string, note: InlNote): PlotsState<A> {
  const list = (p.notes[key] ?? []) as readonly PlotNote[];
  if (list.length >= PLOTS_LIMITS.notes || list.some((n) => n.id === note.id)) return p;
  return setNotes(p, key, [...list, note] as unknown as A[]);
}

/** The note with `note.id` replaced (moved, edited); unchanged when there is none. */
export function putNote<A extends PlotNote>(p: PlotsState<A>, key: string, note: InlNote): PlotsState<A> {
  const list = (p.notes[key] ?? []) as readonly PlotNote[];
  const i = list.findIndex((n) => n.id === note.id);
  if (i < 0) return p;
  const next = list.slice();
  next[i] = note;
  return setNotes(p, key, next as unknown as A[]);
}

/** The note `id` removed; unchanged when there is none. */
export function removeNote<A extends PlotNote>(p: PlotsState<A>, key: string, id: string): PlotsState<A> {
  const list = (p.notes[key] ?? []) as readonly PlotNote[];
  if (!list.some((n) => n.id === id)) return p;
  return setNotes(p, key, list.filter((n) => n.id !== id) as unknown as A[]);
}

// ── Undo labels ────────────────────────────────────────────────────────────────────────────────────────────────

export type NoteChange = { kind: 'add' | 'move' | 'edit' | 'delete'; note: NoteKind };

const CHANGE_KEYS: Record<NoteChange['kind'], string> = {
  add: 'inl.undo.addNote',
  move: 'inl.undo.moveNote',
  edit: 'inl.undo.editNote',
  delete: 'inl.undo.deleteNote',
};

/** The words of each kind (`inl.ann.*`). */
export const NOTE_KIND_KEYS: Record<NoteKind, string> = { textbox: 'inl.ann.text', arrow: 'inl.ann.arrow', marker: 'inl.ann.marker' };

/** The undo label of a change of an annotation ("add text", "move arrow", "edit marker", "delete text"). */
export const noteUndoLabel = (c: NoteChange, t: PlotWords): string => t(CHANGE_KEYS[c.kind], { what: t(NOTE_KIND_KEYS[c.note]) });
