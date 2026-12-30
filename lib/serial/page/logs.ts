// The Logs list (S5e1, design.md "Left panel": *Logs*, saved logs in the browser, folds under Ports and Loggers): one
// row per journal file, from this session's storage events (live) and the dead sessions recover.ts finds (past), newest
// first, with what became of it, its size and times; and the question before a logger with lines kept only in this
// browser is deleted. Framework-free (Node tests in logs.test.ts).

import type { JournalEntry } from '../../logging/journal';
import type { LoggerDest } from '../../logging/page/loggers';

/**
 * What became of a file: `writing` (open now), `browser` (kept in this browser only), `folder` (joined into the
 * folder), `downloaded`, `waiting` (for the folder: not picked, or its permission is gone), `interrupted` (open when
 * its tab died), `unsaved` (closed, never reached its folder).
 */
export type LogStatus = 'writing' | 'browser' | 'folder' | 'downloaded' | 'waiting' | 'interrupted' | 'unsaved';

export interface LogRow {
  /** `<session>/<journal id>`, unique. */
  key: string;
  session: string;
  live: boolean;
  entry: JournalEntry;
  status: LogStatus;
  /** Bytes kept (live: as last reported; past: up to the last whole record). */
  size: number;
  /** Clock times of its start and end (0 while open). */
  start: number;
  end: number;
}

/** What recover.ts gives for a past file (FoundLog without its folder handle). */
export interface PastLog {
  session: string;
  entry: JournalEntry;
  status: 'interrupted' | 'unsaved' | 'browser' | 'saved';
  keep: number;
}

/** The status of a file of this session. */
export function liveStatus(e: JournalEntry): LogStatus {
  if (e.state === 'open') return 'writing';
  if (e.done) return e.dest === 'download' ? 'downloaded' : e.target ? 'folder' : 'browser';
  if (e.dest === 'folder') return 'waiting';
  return 'browser';
}

function pastStatus(p: PastLog): LogStatus {
  if (p.status === 'saved') return p.entry.dest === 'download' ? 'downloaded' : p.entry.target ? 'folder' : 'browser';
  return p.status;
}

/** The rows: this session's files, then the past ones, newest start first; a file listed by both comes once (live). */
export function logRows(live: Iterable<JournalEntry>, session: string | null, past: readonly PastLog[]): LogRow[] {
  const rows: LogRow[] = [];
  const seen = new Set<string>();
  if (session) {
    for (const e of live) {
      const key = `${session}/${e.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      rows.push({ key, session, live: true, entry: e, status: liveStatus(e), size: e.bytes, start: e.wall, end: e.state === 'closed' ? endWall(e) : 0 });
    }
  }
  for (const p of past) {
    const key = `${p.session}/${p.entry.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({ key, session: p.session, live: false, entry: p.entry, status: pastStatus(p), size: p.keep, start: p.entry.wall, end: p.entry.state === 'closed' ? endWall(p.entry) : 0 });
  }
  return rows.sort((a, b) => b.start - a.start || (a.key < b.key ? 1 : -1));
}

/** A closed file's end on the clock: its `ended` (the journal's wall clock), or its start when unknown. */
function endWall(e: JournalEntry): number {
  return e.ended > 0 ? e.ended : e.wall;
}

/** Whether a row can be downloaded, saved to the folder, or deleted now. */
export function rowActions(r: LogRow, folderSupported: boolean): { download: boolean; save: boolean; remove: boolean } {
  const open = r.status === 'writing';
  return {
    download: !open && r.size > 0,
    // a live file waiting for the folder is joined by the copy once the folder is back: no second save
    save: folderSupported && !open && r.size > 0 && r.status !== 'folder' && !(r.live && r.status === 'waiting'),
    remove: !open,
  };
}

/**
 * Lines a logger would leave kept only in this browser when deleted (ux.md: "deleting one with unsaved lines asks"):
 * its records when it saves to the browser only, else 0 (its open file closes and goes to the folder or a download).
 */
export function unsavedLines(dest: LoggerDest, records: number | undefined): number {
  return dest === 'browser' && records ? records : 0;
}
