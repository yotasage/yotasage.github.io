// U1a (D21, security.md): the session as small versioned JSON (the document, the view and the ui; never samples),
// written to `localStorage` under `ys.fft.session.v1` and read back through the same checks as a link: a wrong format,
// version or size refuses the record with a reason, and every field that could not be used is dropped and named.

import { checkSetup, parseGuardedJson } from './settings';
import { isRecord, legacyWorkspace, sanitizeDoc, sanitizeUi, sanitizeView, type FftDoc, type FftUi, type FftView } from './doc';
import type { FftState } from './store';

/** The tool's `localStorage` keys (all `ys.fft.*`). */
export const FFT_STORAGE_KEYS = Object.freeze({
  session: 'ys.fft.session.v1',
  presets: 'ys.fft.presets.v1',
  /** X2c-1: a settings link waiting for its file (lib/fft/state/linkPending.ts), its `#s=` text. */
  link: 'ys.fft.link.v1',
});

export const SESSION_FORMAT = 'ys-fft-session';
export const SESSION_VERSION = 1;
/** A session is a few kB; anything over this is refused unread. */
export const MAX_SESSION_CHARS = 256 * 1024;

export interface SessionRecord {
  format: typeof SESSION_FORMAT;
  v: typeof SESSION_VERSION;
  savedAt: string;
  doc: FftDoc;
  view: FftView;
  ui: FftUi;
}

export type SessionRefusal = 'empty' | 'size' | 'json' | 'format' | 'version';

export type CheckedSession =
  /** `openCompare`: a session saved in the old Compare workspace (U1c-3a): the page opens the Compare dock tab.
   *  `openTheory`: saved on the Theory tab (U7, D40; the old Theory workspace before U1c-3b): the page opens it. */
  | { ok: true; doc: FftDoc; view: FftView; ui: FftUi; savedAt: string; problems: string[]; openCompare?: true; openTheory?: true; rawNotes?: unknown; rawLabels?: unknown }
  | { ok: false; reason: SessionRefusal };

export function sessionOf(state: FftState, now: Date = new Date()): SessionRecord {
  return { format: SESSION_FORMAT, v: SESSION_VERSION, savedAt: now.toISOString(), doc: state.history.present, view: state.view, ui: state.ui };
}

/** The session as JSON text (the gesture's base, if a drag runs, so a reload never keeps half a drag). */
export function serializeSession(state: FftState, now: Date = new Date()): string {
  const base = state.history.gesture ? { ...state, history: { ...state.history, present: state.history.gesture.base } } : state;
  return JSON.stringify(sessionOf(base, now));
}

/** A stored session read back and checked (never throws). */
export function parseSession(text: string | null | undefined): CheckedSession {
  if (!text) return { ok: false, reason: 'empty' };
  if (text.length > MAX_SESSION_CHARS) return { ok: false, reason: 'size' };
  let raw: unknown;
  try {
    raw = parseGuardedJson(text);
  } catch {
    return { ok: false, reason: 'json' };
  }
  return checkSession(raw);
}

export function checkSession(raw: unknown): CheckedSession {
  if (!isRecord(raw) || raw.format !== SESSION_FORMAT) return { ok: false, reason: 'format' };
  if (raw.v !== SESSION_VERSION) return { ok: false, reason: 'version' };
  const problems: string[] = [];
  let doc = sanitizeDoc(raw.doc, (s, p) => checkSetup(s, p), problems);
  // U8d-1 (D43): the notes are checked off the first load (./notesCheck `withNotes`, which restoreSession awaits).
  // U8d-2a: the moved callouts too (./labelsCheck, through the same `withNotes`).
  const rawNotes = isRecord(raw.doc) ? raw.doc.notes : undefined;
  const rawLabels = isRecord(raw.doc) ? raw.doc.labels : undefined;
  const view = sanitizeView(raw.view, problems);
  const ui = sanitizeUi(raw.ui, problems);
  const savedAt = typeof raw.savedAt === 'string' && raw.savedAt.length <= 40 ? raw.savedAt : '';
  // U1c-3a, U1c-3b (D22): the old workspaces are the Analyzer: Compare with the overlays on and the Compare dock tab
  // open, Theory with the Theory panel open, Examples as it is.
  const old = legacyWorkspace(isRecord(raw.ui) ? raw.ui.workspace : undefined);
  if (old.openCompare) doc = { ...doc, plot: { ...doc.plot, compare: true } };
  return { ok: true, doc, view, ui, savedAt, problems, ...old, ...(rawNotes !== undefined ? { rawNotes } : {}), ...(rawLabels !== undefined ? { rawLabels } : {}) };
}
