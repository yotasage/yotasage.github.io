// Several logs selected at once in the Logs view's file browser (W3, R43, D670–D679): a range in the tree's shown order
// (Shift), one added or taken away (Ctrl/Cmd, a checkbox), every shown file (Ctrl+A), a day's or a logger's files (their
// checkbox), and what one Delete of the selection does: the logs it deletes, the ones being written that it leaves out
// (as Delete of one log is off while its logger writes, D421), their bytes and how many are kept only in this browser;
// then the file to show once they are gone. Selections hold row keys (`<session>/<journal id>`). Framework-free (Node
// tests in logPick.test.ts); loaded with the Logs view's part only.

import type { LogDay, TreeItem } from '../../logging/page/logTree';
import type { LogRow, LogStatus } from '../../logging/page/logs';

/** The row keys of the files shown (groups folded leave theirs out), in the tree's order. */
export function shownFiles(items: readonly TreeItem[]): string[] {
  const out: string[] = [];
  for (const it of items) if (it.kind === 'file') out.push(it.row.key);
  return out;
}

/**
 * Shift-click or Shift+↑/↓: the shown files from `anchor` to `key`, both included, in either direction. An anchor
 * that is not shown (folded away, deleted, none yet) gives `key` alone; a key that is not shown gives nothing.
 */
export function pickRange(items: readonly TreeItem[], anchor: string | null, key: string): string[] {
  const files = shownFiles(items);
  const b = files.indexOf(key);
  if (b < 0) return [];
  const a = anchor === null ? -1 : files.indexOf(anchor);
  if (a < 0) return [key];
  return a <= b ? files.slice(a, b + 1) : files.slice(b, a + 1);
}

/** Ctrl/Cmd-click or a checkbox: `key` added when it was not selected, taken away when it was. */
export function pickToggle(sel: ReadonlySet<string>, key: string): Set<string> {
  const next = new Set(sel);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return next;
}

/** Every file of a day (`d:<day>`) or of a logger in a day (`g:<day>/<logger>`), folded or not, in the tree's order. */
export function groupFiles(days: readonly LogDay[], group: string): string[] {
  for (const d of days) {
    if (d.key === group) return d.groups.flatMap((g) => g.rows.map((r) => r.key));
    for (const g of d.groups) if (g.key === group) return g.rows.map((r) => r.key);
  }
  return [];
}

/** How much of a group is selected: its checkbox's three states. */
export function groupState(sel: ReadonlySet<string>, files: readonly string[]): 'all' | 'some' | 'none' {
  let n = 0;
  for (const k of files) if (sel.has(k)) n++;
  return n === 0 ? 'none' : n === files.length ? 'all' : 'some';
}

/** A group's checkbox: its files all added, or all taken away when every one was selected. */
export function pickGroup(sel: ReadonlySet<string>, files: readonly string[]): Set<string> {
  const next = new Set(sel);
  if (groupState(sel, files) === 'all') for (const k of files) next.delete(k);
  else for (const k of files) next.add(k);
  return next;
}

/** States whose lines are kept only in this browser: deleting them cannot be undone (the one-log question's rule). */
export const KEPT_ONLY: readonly LogStatus[] = ['browser', 'interrupted', 'unsaved', 'waiting'];

export interface PickPlan {
  /** The selected rows still listed, in the list's order. */
  rows: LogRow[];
  /** Bytes of every selected row (being written: as last reported). */
  bytes: number;
  /** The rows one Delete removes (none being written). */
  go: LogRow[];
  /** Bytes of `go`. */
  goBytes: number;
  /** Rows being written: left out of a Delete, Download and Save. */
  writing: LogRow[];
  /** How many of `go` are kept only in this browser. */
  only: number;
}

/** What the selection holds and what one Delete of it does; keys no longer listed are dropped. */
export function pickPlan(rows: readonly LogRow[], sel: ReadonlySet<string>): PickPlan {
  const plan: PickPlan = { rows: [], bytes: 0, go: [], goBytes: 0, writing: [], only: 0 };
  if (sel.size === 0) return plan;
  for (const r of rows) {
    if (!sel.has(r.key)) continue;
    plan.rows.push(r);
    plan.bytes += r.size;
    if (r.status === 'writing') {
      plan.writing.push(r);
      continue;
    }
    plan.go.push(r);
    plan.goBytes += r.size;
    if (KEPT_ONLY.includes(r.status)) plan.only++;
  }
  return plan;
}

/** The selection less the keys no longer listed (the same set when none went, so React keeps it). */
export function pickKeep(sel: ReadonlySet<string>, rows: readonly LogRow[]): ReadonlySet<string> {
  if (sel.size === 0) return sel;
  const listed = new Set(rows.map((r) => r.key));
  let gone = false;
  for (const k of sel) if (!listed.has(k)) gone = true;
  if (!gone) return sel;
  const next = new Set<string>();
  for (const k of sel) if (listed.has(k)) next.add(k);
  return next;
}

/**
 * The row to show once `keys` are deleted (D424 for several): the first file left after the first one deleted, in the
 * tree's order (folds are not looked at), else the last one left before it, else none.
 */
export function afterRemoveAll(days: readonly LogDay[], keys: ReadonlySet<string>): string | null {
  const files: string[] = [];
  for (const d of days) for (const g of d.groups) for (const r of g.rows) files.push(r.key);
  const first = files.findIndex((k) => keys.has(k));
  if (first < 0) return null;
  for (let i = first + 1; i < files.length; i++) if (!keys.has(files[i])) return files[i];
  for (let i = first - 1; i >= 0; i--) if (!keys.has(files[i])) return files[i];
  return null;
}
