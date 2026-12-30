// The Logs view's file browser (U3a, R17, D420–D425): the Logs list's rows (logs.ts, newest first) as a tree by day,
// then logger, then file; the items a visitor can see with some groups folded; the WAI-ARIA tree pattern's keys as
// pure moves; the row to show after one is deleted; and the size and lines of a file being written now, from its
// logger's counters (the worker's journal entries only carry byte counts at open and close). Framework-free (Node
// tests in logTree.test.ts).

import type { JournalEntry } from '../../logging/journal';
import type { LoggerInfo } from '../worker/protocol';
import type { LogRow } from './logs';

export interface LogGroup {
  /** `g:<day>/<logger>`. */
  key: string;
  day: string;
  logger: string;
  rows: LogRow[];
}

export interface LogDay {
  /** `d:<day>`. */
  key: string;
  /** The local date of the files' start, `YYYY-MM-DD`. */
  day: string;
  groups: LogGroup[];
  files: number;
  bytes: number;
}

export type TreeItem =
  | { kind: 'day'; key: string; level: 1; parent: null; day: LogDay }
  | { kind: 'logger'; key: string; level: 2; parent: string; group: LogGroup }
  | { kind: 'file'; key: string; level: 3; parent: string; row: LogRow };

const pad = (n: number) => String(n).padStart(2, '0');

/** The local date of a clock time, `YYYY-MM-DD`. */
export function dayOf(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** A file's item key (row keys are `<session>/<journal id>`). */
export const fileKey = (row: Pick<LogRow, 'key'>): string => `f:${row.key}`;

/**
 * The tree (D420): days newest first, in each day the loggers by their newest file, in each logger its files newest
 * first; `rows` come newest first from logRows, so one pass keeps every order.
 */
export function logTree(rows: readonly LogRow[]): LogDay[] {
  const days: LogDay[] = [];
  const byDay = new Map<string, LogDay>();
  const byGroup = new Map<string, LogGroup>();
  for (const r of rows) {
    const day = dayOf(r.start);
    let d = byDay.get(day);
    if (!d) {
      d = { key: `d:${day}`, day, groups: [], files: 0, bytes: 0 };
      byDay.set(day, d);
      days.push(d);
    }
    const gk = `g:${day}/${r.entry.logger}`;
    let g = byGroup.get(gk);
    if (!g) {
      g = { key: gk, day, logger: r.entry.logger, rows: [] };
      byGroup.set(gk, g);
      d.groups.push(g);
    }
    g.rows.push(r);
    d.files++;
    d.bytes += r.size;
  }
  return days;
}

/** The items shown, in order, with the groups whose keys are in `folded` closed. */
export function visibleItems(days: readonly LogDay[], folded: ReadonlySet<string>): TreeItem[] {
  const out: TreeItem[] = [];
  for (const d of days) {
    out.push({ kind: 'day', key: d.key, level: 1, parent: null, day: d });
    if (folded.has(d.key)) continue;
    for (const g of d.groups) {
      out.push({ kind: 'logger', key: g.key, level: 2, parent: d.key, group: g });
      if (folded.has(g.key)) continue;
      for (const r of g.rows) out.push({ kind: 'file', key: fileKey(r), level: 3, parent: g.key, row: r });
    }
  }
  return out;
}

/** What a key does in the tree (WAI-ARIA tree pattern; D423): move the focus, fold or unfold, select, ask to delete. */
export type TreeMove =
  | { do: 'focus'; key: string }
  | { do: 'fold'; key: string; fold: boolean }
  | { do: 'select'; key: string }
  | { do: 'toggle'; key: string }
  | { do: 'delete'; key: string };

export function treeMove(items: readonly TreeItem[], at: string | null, key: string, folded: ReadonlySet<string>): TreeMove | null {
  if (items.length === 0) return null;
  let i = items.findIndex((x) => x.key === at);
  if (i < 0) return { do: 'focus', key: items[0].key };
  const it = items[i];
  const group = it.kind !== 'file';
  switch (key) {
    case 'ArrowDown':
      return i + 1 < items.length ? { do: 'focus', key: items[i + 1].key } : null;
    case 'ArrowUp':
      return i > 0 ? { do: 'focus', key: items[i - 1].key } : null;
    case 'Home':
      return { do: 'focus', key: items[0].key };
    case 'End':
      return { do: 'focus', key: items[items.length - 1].key };
    case 'ArrowRight':
      if (!group) return null;
      if (folded.has(it.key)) return { do: 'fold', key: it.key, fold: false };
      i++;
      return i < items.length && items[i].parent === it.key ? { do: 'focus', key: items[i].key } : null;
    case 'ArrowLeft':
      if (group && !folded.has(it.key)) return { do: 'fold', key: it.key, fold: true };
      return it.parent ? { do: 'focus', key: it.parent } : null;
    case 'Enter':
    case ' ':
      return group ? { do: 'toggle', key: it.key } : { do: 'select', key: it.key };
    case 'Delete':
      return group ? null : { do: 'delete', key: it.key };
    default:
      return null;
  }
}

/**
 * The row to select once `key` is deleted (D424): the next file in the tree's order, else the one before it, else
 * none; folds are not looked at, as the next file may be in a folded group.
 */
export function afterRemove(days: readonly LogDay[], key: string): string | null {
  const files: string[] = [];
  for (const d of days) for (const g of d.groups) for (const r of g.rows) files.push(r.key);
  const i = files.indexOf(key);
  if (i < 0) return null;
  return files[i + 1] ?? files[i - 1] ?? null;
}

/**
 * Bytes and lines of a file being written (D422): its logger's counters (`info.bytes` and `info.records` count every
 * file the logger wrote since it was made) less its files closed before; never less than what the entry says.
 * `closed` is the logger's files of this session (LoggerLive.files, newest last).
 */
export function openCounts(entry: JournalEntry, infos: Iterable<LoggerInfo>, closed: readonly JournalEntry[] | undefined): { bytes: number; records: number } {
  let info: LoggerInfo | null = null;
  for (const x of infos) {
    if (x.file === entry.name) {
      info = x;
      break;
    }
  }
  if (!info) return { bytes: entry.bytes, records: entry.records };
  let bytes = info.bytes;
  let records = info.records;
  for (const e of closed ?? []) {
    if (e.id === entry.id || e.loggerId !== entry.loggerId || e.state !== 'closed') continue;
    bytes -= e.bytes;
    records -= e.records;
  }
  return { bytes: Math.max(entry.bytes, bytes), records: Math.max(entry.records, records) };
}
