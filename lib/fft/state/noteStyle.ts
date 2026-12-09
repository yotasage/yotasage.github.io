// U8d-3 (D43): a note's style, as the plotter's annotations carry it (lib/plotter/types.ts PlotAnnotation): the text's
// colour, the box's colour, the font size and weight for every note; the text's alignment, the box's opacity, its
// border width and padding for a text box only (an arrow's label box is drawn with fixed ones by every writer, and its
// line has no width or head of its own in PlotAnnotation, so the arrow gets nothing more). Off the first load: the
// session check (./notesCheck), the figure (../plot/figureNotes) and the style popover (components/Fft/notes/NoteStyle)
// import it. Bounds as the INL & DNL analyser's note style (font 6–48 px, border ≤ 8 px, padding ≤ 40 px, opacity 0–1);
// colours through the plotter's own reader, kept as lowercase `#rrggbb` (`#rrggbbaa` with an alpha). A value equal to
// the drawing's default is not stored, so a note back at its defaults has no style keys and draws byte for byte as an
// unstyled one. Each change is one undo entry "Style note" / "Style arrow" (words in lib/ui/i18n/fftFigure.ts).

import type { HistoryLabel } from '../../plotter/history';
import { parseColour } from '../../plotter/colour';
import type { FftNote } from './doc';
import type { EditAction } from './store';

/** The style fields of a note, in the order the popover shows them. */
export const NOTE_STYLE_KEYS = ['color', 'bgColor', 'fontSize', 'fontWeight', 'textAlign', 'bgOpacity', 'borderWidth', 'padding'] as const;
export type NoteStyleKey = (typeof NOTE_STYLE_KEYS)[number];
export type NoteStyle = Pick<FftNote, NoteStyleKey>;
/** The fields an arrow keeps (the others are a text box's own). */
export const ARROW_STYLE_KEYS: readonly NoteStyleKey[] = ['color', 'bgColor', 'fontSize', 'fontWeight'];
export const styleKeysOf = (kind: FftNote['kind']): readonly NoteStyleKey[] => (kind === 'arrow' ? ARROW_STYLE_KEYS : NOTE_STYLE_KEYS);

export const NOTE_FONT_MIN = 6;
export const NOTE_FONT_MAX = 48;
export const NOTE_BORDER_MAX = 8;
export const NOTE_PADDING_MAX = 40;

/** The drawing's defaults (lib/plotter/scene/displayOverlay.ts and every writer): what an unset field looks like. */
export function noteStyleDefaults(kind: FftNote['kind']): Required<Omit<NoteStyle, 'color' | 'bgColor'>> {
  return { fontSize: kind === 'arrow' ? 11 : 11.5, fontWeight: 'bold', textAlign: 'left', bgOpacity: 0.94, borderWidth: 1.25, padding: 8 };
}

const hex2 = (v: number) => Math.round(v).toString(16).padStart(2, '0');

/** A colour the plotter reads, as lowercase `#rrggbb` (`#rrggbbaa` when translucent); null when it reads none. */
export function noteColour(v: unknown): string | null {
  const c = parseColour(v);
  if (!c) return null;
  const a = c.a < 1 ? hex2(c.a * 255) : '';
  return `#${hex2(c.r)}${hex2(c.g)}${hex2(c.b)}${a}`;
}

const num = (v: unknown, lo: number, hi: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);

/** One style field checked: its stored value (normalised), or null when bad or not the kind's. */
export function checkStyleField(kind: FftNote['kind'], key: NoteStyleKey, v: unknown): NoteStyle[NoteStyleKey] | null {
  if (!styleKeysOf(kind).includes(key)) return null;
  switch (key) {
    case 'color':
    case 'bgColor':
      return noteColour(v);
    case 'fontSize':
      return num(v, NOTE_FONT_MIN, NOTE_FONT_MAX);
    case 'fontWeight':
      return v === 'normal' || v === 'bold' ? v : null;
    case 'textAlign':
      return v === 'left' || v === 'center' || v === 'right' ? v : null;
    case 'bgOpacity':
      return num(v, 0, 1);
    case 'borderWidth':
      return num(v, 0, NOTE_BORDER_MAX);
    case 'padding':
      return num(v, 0, NOTE_PADDING_MAX);
  }
}

/**
 * The style fields of a raw note (a session's) set on `out`, a fresh note of the same kind; returns the names of the
 * fields dropped (bad, or a text box's field on an arrow). A field equal to its default is kept out, unnamed.
 */
export function readNoteStyle(raw: Record<string, unknown>, out: FftNote): NoteStyleKey[] {
  const bad: NoteStyleKey[] = [];
  const defaults = noteStyleDefaults(out.kind) as Record<string, unknown>;
  for (const key of NOTE_STYLE_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(raw, key) || raw[key] === undefined) continue;
    const v = checkStyleField(out.kind, key, raw[key]);
    if (v === null) bad.push(key);
    else if (v !== defaults[key]) (out as unknown as Record<string, unknown>)[key] = v;
  }
  return bad;
}

/** A change of style: a field's new value, or undefined to clear it (back to the default). */
export type NoteStylePatch = { [K in NoteStyleKey]?: NoteStyle[K] | undefined };

/** `n` with `patch` applied (bad values and the other kind's fields ignored; a default clears the field). */
export function styledNote(n: FftNote, patch: NoteStylePatch): FftNote {
  const out: FftNote = { ...n };
  const o = out as unknown as Record<string, unknown>;
  const defaults = noteStyleDefaults(n.kind) as Record<string, unknown>;
  for (const key of NOTE_STYLE_KEYS) {
    if (!(key in patch)) continue;
    const raw = patch[key];
    if (raw === undefined) {
      delete o[key];
      continue;
    }
    const v = checkStyleField(n.kind, key, raw);
    if (v === null) continue;
    if (v === defaults[key]) delete o[key];
    else o[key] = v;
  }
  return out;
}

/** True when the note has any style field set. */
export const hasNoteStyle = (n: FftNote): boolean => NOTE_STYLE_KEYS.some((k) => n[k] !== undefined);

/** `list` with note `id` restyled (the same array when nothing changes). */
export function styleNote(list: readonly FftNote[], id: string, patch: NoteStylePatch): readonly FftNote[] {
  const at = list.findIndex((n) => n.id === id);
  if (at < 0) return list;
  const next = styledNote(list[at], patch);
  if (JSON.stringify(next) === JSON.stringify(list[at])) return list;
  const out = list.slice();
  out[at] = next;
  return out;
}

/** The patch that clears every style field. */
export const NOTE_STYLE_RESET: NoteStylePatch = Object.fromEntries(NOTE_STYLE_KEYS.map((k) => [k, undefined]));

const NONE: readonly FftNote[] = [];

/** Restyles note `id`: one undo entry "Style note" / "Style arrow" (none when nothing changes). */
export const noteStyleEdit = (id: string, kind: FftNote['kind'], patch: NoteStylePatch): EditAction => ({
  type: 'edit',
  edit: (doc) => {
    const list = doc.notes ?? NONE;
    const next = styleNote(list, id, patch);
    return next === list ? doc : { ...doc, notes: next as FftNote[] };
  },
  label: { key: kind === 'arrow' ? 'fft.undo.arrowStyle' : 'fft.undo.noteStyle' } satisfies HistoryLabel,
});
