// Recovery on load (S5e2, D7, D195, D196): which of the earlier visits' logs the page offers back once, and how. A file
// that was open when its tab died is "interrupted"; a closed one that never reached its folder is "unsaved". A folder
// logger's file is finished in the folder by itself when the folder is ready ("resumed": the parts already copied and
// the rest of the journal joined into one file, the parts folder removed); waits for "Reconnect folder" when the folder
// asks; any other file is offered with "Save what was kept" (to the folder) and Download. BL841: a tab that has just died
// can hold its session's lock a moment longer and then looks alive, so the page looks again a few times. Framework-free.

import type { LogRow } from './logs';

export const SEEN_KEY = 'serial.recoverSeen';
/** Keys kept in `serial.recoverSeen` (the newest). */
export const MAX_SEEN = 256;

export type OfferKind =
  /** Finished in the folder without a click (D195). */
  | 'resume'
  /** Resumes once "Reconnect folder" is answered. */
  | 'wait'
  /** "Save what was kept" to the folder (or the picker) and Download. */
  | 'kept'
  /** Download only (no folder picker, as Firefox; or a download logger). */
  | 'download';

export type FolderKind = 'none' | 'ready' | 'ask';

export function offerKind(row: Pick<LogRow, 'entry'>, folder: FolderKind, canPick: boolean): OfferKind {
  const dest = row.entry.dest;
  if (dest === 'download' || !canPick) return 'download';
  if (dest === 'folder') return folder === 'ready' ? 'resume' : folder === 'ask' ? 'wait' : 'kept';
  return 'kept';
}

/** The rows to offer: earlier visits' interrupted and unsaved files not offered before, oldest first. */
export function offerRows(rows: readonly LogRow[], seen: ReadonlySet<string>): LogRow[] {
  return rows.filter((r) => !r.live && (r.status === 'interrupted' || r.status === 'unsaved') && !seen.has(r.key)).reverse();
}

/** BL841: the waits before each further look, while a session of another tab is held (in all 15 s; then it is a live tab). */
export const LOOK_AGAIN_MS: readonly number[] = [1000, 2000, 4000, 8000];

/** The rows to offer after a further look: only those of sessions held at the look before (`was`) and free now (`held`). */
export function lateRows(rows: readonly LogRow[], was: readonly string[], held: readonly string[], seen: ReadonlySet<string>): LogRow[] {
  const freed = new Set(was.filter((s) => !held.includes(s)));
  return freed.size ? offerRows(rows.filter((r) => freed.has(r.session)), seen) : [];
}

export function readSeen(raw: string | null | undefined): string[] {
  if (!raw || raw.length > 64 * 1024) return [];
  try {
    const x = JSON.parse(raw) as unknown;
    return Array.isArray(x) ? x.filter((k): k is string => typeof k === 'string' && k.length <= 128).slice(-MAX_SEEN) : [];
  } catch {
    return [];
  }
}

export function writeSeen(keys: readonly string[]): string {
  return JSON.stringify([...new Set(keys)].slice(-MAX_SEEN));
}
