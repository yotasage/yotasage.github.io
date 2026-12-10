// U1a (D21): the autosave. The session (document, view, ui) is written as small JSON to `localStorage` 500 ms after
// the last change, unchanged text not again; the datasets' samples are kept in IndexedDB when a file is opened
// (storage.ts `rememberDataset`). "Continue where you left off" reads both back through their checks: a dataset that is
// gone or fails its check is taken out of the document and named, never thrown.

import type { ParsedDataset } from '../types';
import type { BuiltinPresetId } from '../data/presets';
import type { KeyValueStorage } from './settings';
import { migrateLegacyPresets } from './settings';
import { FFT_STORAGE_KEYS, parseSession, serializeSession, type SessionRefusal } from './session';
import { loadDataset, type Checked, type FftKv } from './storage';
import type * as NotesCheck from './notesCheck';

// @ts-expect-error TS2835: TypeScript wants an extension Turbopack does not resolve (CLAUDE.md).
const importNotesCheck = () => import('./notesCheck') as Promise<typeof NotesCheck>;
import { createFftState, reduceFft, type FftState, type FftStore } from './store';

export interface AutosaveOptions {
  storage: KeyValueStorage;
  delayMs?: number;
  /** A timer (tests pass their own); returns the cancel. */
  schedule?: (fn: () => void, ms: number) => () => void;
  /** A write that failed ("quota" when the storage is full), for the page's note. */
  onError?: (reason: 'quota' | 'write') => void;
  /** U1c-1: the saved state for the status line: a change waits to be written, is written (or had nothing new), failed. */
  onState?: (state: SaveState) => void;
  now?: () => Date;
}

export type SaveState = 'pending' | 'saved' | 'failed';

export interface Autosaver {
  /** Writes a pending change now (on `pagehide`). */
  flush(): void;
  stop(): void;
}

const defaultSchedule = (fn: () => void, ms: number) => {
  const t = setTimeout(fn, ms);
  return () => clearTimeout(t);
};

export function startAutosave(store: FftStore, opts: AutosaveOptions): Autosaver {
  const delay = opts.delayMs ?? 500;
  const schedule = opts.schedule ?? defaultSchedule;
  let last: FftState = store.getState();
  let lastDoc = last.history.gesture ? last.history.gesture.base : last.history.present;
  let written: string | null = null;
  let cancel: (() => void) | null = null;

  const write = () => {
    cancel = null;
    const s = store.getState();
    const text = serializeSession(s, opts.now?.());
    // The time stamp aside, an unchanged session is not written again.
    const body = text.replace(/"savedAt":"[^"]*"/, '');
    if (body === written) {
      opts.onState?.('saved');
      return;
    }
    try {
      opts.storage.setItem(FFT_STORAGE_KEYS.session, text);
      written = body;
      opts.onState?.('saved');
    } catch (e) {
      const name = (e as { name?: string } | null)?.name ?? '';
      opts.onError?.(/quota/i.test(name) ? 'quota' : 'write');
      opts.onState?.('failed');
    }
  };

  const unsubscribe = store.subscribe(() => {
    const s = store.getState();
    const doc = s.history.gesture ? s.history.gesture.base : s.history.present;
    // A running drag changes only the present; the session keeps its base until the gesture ends.
    if (doc === lastDoc && s.view === last.view && s.ui === last.ui) {
      last = s;
      return;
    }
    last = s;
    lastDoc = doc;
    cancel?.();
    cancel = schedule(write, delay);
    opts.onState?.('pending');
  });

  return {
    flush() {
      if (cancel) {
        cancel();
        write();
      }
    },
    stop() {
      cancel?.();
      cancel = null;
      unsubscribe();
    },
  };
}

export interface Restored {
  state: FftState;
  /** The kept datasets read back, by id. */
  datasets: Map<string, ParsedDataset>;
  /** Built-in signals the page makes again (they are not stored). */
  presets: { id: string; presetId: BuiltinPresetId }[];
  /** Datasets of the session that could not be read back, with the reason; they are out of the document. */
  lost: { id: string; name: string; reason: string }[];
  /** Fields of the session that were dropped or reset. */
  problems: string[];
  /** U1c-3a: saved in the old Compare workspace; the page opens the Compare dock tab (the overlays are on). */
  openCompare?: true;
  /** Saved on the Theory tab (U7, D40; the old Theory workspace before U1c-3b): the page opens the Theory tab. */
  openTheory?: true;
}

/**
 * The saved session for "Continue" (and the old presets moved once): null with the reason when there is none or it
 * was refused. Received data that was never kept (a plotter send not stored) counts as lost. X1b-1b: a dataset whose
 * samples are not kept is given to `reread` (the page reads it again from its kept file, components/Fft/session.ts
 * `rereadKept`), and is lost only when that gives nothing.
 */
export async function restoreSession(
  storage: KeyValueStorage,
  kv: FftKv | null,
  reread?: (meta: { id: string; name: string }) => Promise<ParsedDataset | null>
): Promise<{ ok: true; restored: Restored } | { ok: false; reason: SessionRefusal | 'read' }> {
  let text: string | null;
  try {
    migrateLegacyPresets(storage);
    text = storage.getItem(FFT_STORAGE_KEYS.session);
  } catch {
    return { ok: false, reason: 'read' };
  }
  let checked = parseSession(text);
  if (checked.ok === false) return { ok: false, reason: checked.reason };
  // U8d-1 (D43): a session's notes are checked by a module loaded only when it has some (off the first load).
  // U8d-2a: the moved callouts likewise (./labelsCheck through the same module).
  if (checked.rawNotes !== undefined || checked.rawLabels !== undefined) {
    const raw = checked;
    checked = await importNotesCheck().then(
      (m) => m.withNotes(raw),
      () => {
        const { rawNotes, rawLabels, ...rest } = raw;
        return { ...rest, problems: [...raw.problems, ...(rawNotes !== undefined ? ['notes'] : []), ...(rawLabels !== undefined ? ['labels'] : [])] };
      },
    );
  }
  const datasets = new Map<string, ParsedDataset>();
  const presets: Restored['presets'] = [];
  const lost: Restored['lost'] = [];
  for (const meta of checked.doc.datasets.list) {
    if (meta.source === 'preset' && meta.presetId) {
      presets.push({ id: meta.id, presetId: meta.presetId });
      continue;
    }
    const r: Checked<ParsedDataset> = kv ? await loadDataset(kv, meta.id) : { ok: false, reason: 'no storage' };
    const again = r.ok === false && reread ? await reread(meta) : null;
    if (r.ok === true) datasets.set(meta.id, r.value);
    else if (again && again.id === meta.id) datasets.set(meta.id, again);
    else if (r.ok === false) lost.push({ id: meta.id, name: meta.name, reason: r.reason });
  }
  let state = createFftState({ doc: checked.doc, view: checked.view, ui: checked.ui });
  if (lost.length) {
    // Out of the document without carrying the setup again: the visitor's analysis stays as it was saved.
    const gone = new Set(lost.map((l) => l.id));
    const d = checked.doc.datasets;
    const list = d.list.filter((m) => !gone.has(m.id));
    const activeId = d.activeId !== null && !gone.has(d.activeId) ? d.activeId : (list[list.length - 1]?.id ?? null);
    state = reduceFft(state, {
      type: 'load',
      doc: { ...checked.doc, datasets: { list, activeId, compareIds: d.compareIds.filter((id) => !gone.has(id)) } },
    });
  }
  return { ok: true, restored: { state, datasets, presets, lost, problems: checked.problems, ...(checked.openCompare ? { openCompare: true as const } : {}), ...(checked.openTheory ? { openTheory: true as const } : {}) } };
}
