// Find and filter in the worker (S4b over S2's find.ts): each query scans its source's store in slices of at most
// `SLICE_MS` so chunks and batches go on between them, keeps growing as lines arrive, and hands the page what its list
// gained since the last batch (D63): at its end, and in front while it scans back from the newest line (D135, D136).

import { compileQuery, FilterView, Search, type LineList, type Filter, type FilterMode, type Query } from '../find';
import type { LineStore } from '../store';
import type { QueryUpdate } from './protocol';

export const SLICE_MS = 6;

interface Running {
  qid: number;
  source: string;
  store: LineStore;
  task: Search | FilterView;
  list: LineList;
  /** Smallest and largest line numbers handed to the page (lo > hi: none yet). Every list entry between them has been
   * handed, as the scanned lines are one stretch that only grows at its ends. */
  lo: number;
  hi: number;
  changed: boolean;
  error?: string;
  sentError: boolean;
}

const copy = (list: LineList, i: number, j: number): Float64Array => list.view().slice(i, j);

export class Queries {
  private readonly runs = new Map<number, Running>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** ms spent scanning (for the batch's `busy`). */
  spent = 0;

  constructor(private readonly onChange: () => void, private readonly now: () => number = () => performance.now()) {}

  find(qid: number, source: string, store: LineStore, query: Query): void {
    const c = compileQuery(query);
    if (!c.matcher) return this.failed(qid, source, store, c.error);
    const s = new Search(store, c.matcher);
    this.add({ qid, source, store, task: s, list: s.matches, lo: Infinity, hi: -Infinity, changed: true, sentError: false });
  }

  /** `from`: where the scan starts (a paused view's top line); default the newest line (D135). */
  filter(qid: number, source: string, store: LineStore, filters: { query: Query; mode: FilterMode }[], from?: number): void {
    const fs: Filter[] = [];
    for (const f of filters) {
      const c = compileQuery(f.query);
      if (!c.matcher) return this.failed(qid, source, store, c.error);
      fs.push({ matcher: c.matcher, mode: f.mode });
    }
    const v = new FilterView(store, fs, from);
    this.add({ qid, source, store, task: v, list: v.visible, lo: Infinity, hi: -Infinity, changed: true, sentError: false });
  }

  private failed(qid: number, source: string, store: LineStore, error: string): void {
    const s = new Search(store, compileQuery({ text: '' }).matcher!);
    this.runs.set(qid, { qid, source, store, task: s, list: s.matches, lo: Infinity, hi: -Infinity, changed: true, error, sentError: false });
    this.onChange();
  }

  private add(r: Running): void {
    this.runs.set(r.qid, r);
    this.kick();
  }

  remove(qid: number): void {
    this.runs.delete(qid);
  }

  /** Drops every query of a source (closed, or its store replaced). */
  removeSource(source: string): void {
    for (const [k, r] of this.runs) if (r.source === source) this.runs.delete(k);
  }

  /** The source got lines: growing queries scan them. */
  grew(source: string): void {
    for (const r of this.runs.values()) if (r.source === source && !r.error) {
      this.kick();
      return;
    }
  }

  nearest(qid: number, from: number, dir: 1 | -1): number {
    const r = this.runs.get(qid);
    if (!r || r.error) return -1;
    if (r.task instanceof Search) return r.task.nearest(from, dir);
    const list = r.list;
    list.dropBefore(r.store.first);
    if (dir > 0) {
      const i = list.lowerBound(from);
      return i < list.length ? list.at(i) : -1;
    }
    const i = list.lowerBound(from + 1) - 1;
    return i >= 0 ? list.at(i) : -1;
  }

  private kick(): void {
    if (this.timer === null) this.timer = setTimeout(this.slice, 0);
  }

  private readonly slice = (): void => {
    this.timer = null;
    const t0 = this.now();
    const deadline = t0 + SLICE_MS;
    let more = false;
    for (const r of this.runs.values()) {
      if (r.error || r.task.done) continue;
      const p = r.task.step(deadline);
      r.changed = true;
      if (!p.done) more = true;
      if (this.now() > deadline) {
        more = true;
        break;
      }
    }
    this.spent += this.now() - t0;
    if (more) this.kick();
    this.onChange();
  };

  /** What changed since the last call. */
  updates(): QueryUpdate[] | undefined {
    let out: QueryUpdate[] | undefined;
    for (const r of this.runs.values()) {
      if (r.error) {
        if (r.sentError) continue;
        r.sentError = true;
        (out ??= []).push({ qid: r.qid, scanned: 0, total: 0, matches: 0, done: true, add: new Float64Array(0), first: r.store.first, error: r.error });
        continue;
      }
      const list = r.list;
      list.dropBefore(r.store.first);
      const some = r.lo <= r.hi;
      const j = some ? list.lowerBound(r.lo) : 0;
      const i = some ? list.lowerBound(r.hi + 1) : 0;
      if (!r.changed && j === 0 && i >= list.length) continue;
      r.changed = false;
      const pre = j > 0 ? copy(list, 0, j) : undefined;
      const add = copy(list, i, list.length);
      // the page's list is now this list
      const n = list.length;
      r.lo = n ? list.at(0) : Infinity;
      r.hi = n ? list.at(n - 1) : -Infinity;
      const p = r.task.progress();
      (out ??= []).push({ qid: r.qid, scanned: p.scanned, total: r.store.size, matches: list.length, done: r.task.done, add, pre, first: r.store.first });
    }
    return out;
  }

  dispose(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    this.runs.clear();
  }
}
