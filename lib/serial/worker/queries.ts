// Find and filter in the worker (S4b over S2's scan.ts): each query scans its source's store in slices of at most
// `SLICE_MS` so chunks and batches go on between them, keeps growing as lines arrive, and hands the page what its list
// gained since the last batch (D63): at its end, and in front while it scans back from the newest line (D135, D136).
// A query with a pattern that could run away is scanned by patternSearch.ts in a worker of its own (BL857, D733).

import { compileQuery, type LineList, type Query } from '../find';
import { FilterView, Search, type Filter } from '../scan';
import type { TrialTimers } from '../../logging/worker/guard';
import type { TrialWorkerLike } from '../../logging/worker/trialClient';
import { BLOCK_LINES, type LineStore } from '../store';
import { PatternSearch, type PatternQuery, type QueryFilter } from './patternSearch';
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
  /** Scanned by PatternSearch, not here. */
  pattern?: PatternQuery;
}

const copy = (list: LineList, i: number, j: number): Float64Array => list.view().slice(i, j);

export class Queries {
  private readonly runs = new Map<number, Running>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** ms spent scanning (for the batch's `busy`). */
  spent = 0;

  private readonly patterns: PatternSearch;

  /** `spawn` makes the worker for patterns that could run away; without it they run here, line by line. `tm`: for tests. */
  constructor(private readonly onChange: () => void, private readonly now: () => number = () => performance.now(), spawn: (() => TrialWorkerLike) | null = null, tm?: TrialTimers) {
    this.patterns = new PatternSearch(spawn, onChange, tm);
  }

  find(qid: number, source: string, store: LineStore, query: Query): void {
    const c = compileQuery(query);
    if (!c.matcher) return this.failed(qid, source, store, c.error);
    const s = new Search(store, c.matcher);
    this.add({ qid, source, store, task: s, list: s.matches, lo: Infinity, hi: -Infinity, changed: true, sentError: false }, c.matcher.bounded ? null : [{ query, mode: 'show' }]);
  }

  /** `from`: where the scan starts (a paused view's top line); default the newest line (D135). */
  filter(qid: number, source: string, store: LineStore, filters: QueryFilter[], from?: number): void {
    const fs: Filter[] = [];
    for (const f of filters) {
      const c = compileQuery(f.query);
      if (!c.matcher) return this.failed(qid, source, store, c.error);
      fs.push({ matcher: c.matcher, mode: f.mode });
    }
    const v = new FilterView(store, fs, from);
    this.add({ qid, source, store, task: v, list: v.visible, lo: Infinity, hi: -Infinity, changed: true, sentError: false }, fs.every((f) => f.matcher.bounded) ? null : filters);
  }

  private failed(qid: number, source: string, store: LineStore, error: string): void {
    const s = new Search(store, compileQuery({ text: '' }).matcher!);
    this.runs.set(qid, { qid, source, store, task: s, list: s.matches, lo: Infinity, hi: -Infinity, changed: true, error, sentError: false });
    this.onChange();
  }

  private add(r: Running, pattern: QueryFilter[] | null): void {
    this.runs.set(r.qid, r);
    if (!pattern) return this.kick();
    r.pattern = { qid: r.qid, store: r.store, task: r.task, key: JSON.stringify(pattern), parts: pattern.length, lines: false, most: BLOCK_LINES, changed: true, stuck: null, here: false };
    this.patterns.add(r.pattern);
    this.onChange();
  }

  remove(qid: number): void {
    this.runs.delete(qid);
    this.patterns.remove(qid);
  }

  /** Drops every query of a source (closed, or its store replaced). */
  removeSource(source: string): void {
    for (const [k, r] of this.runs) if (r.source === source) this.remove(k);
  }

  /** The source got lines: growing queries scan them. */
  grew(source: string): void {
    for (const r of this.runs.values()) if (r.source === source && !r.error) {
      if (r.pattern) this.patterns.pump();
      else this.kick();
    }
  }

  /** The listed line nearest to `from`, to `reply` (−1: none): at once, or when a pattern's worker has found it. */
  nearest(qid: number, from: number, dir: 1 | -1, reply: (line: number) => void): void {
    const r = this.runs.get(qid);
    if (r?.pattern && r.task instanceof Search) this.patterns.nearest(r.pattern, from, dir, reply);
    else reply(r ? this.nearestHere(r, from, dir) : -1);
  }

  private nearestHere(r: Running, from: number, dir: 1 | -1): number {
    if (r.error) return -1;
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
      if (r.error || r.pattern || r.task.done) continue;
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
      const list = r.list, pat = r.pattern;
      if (pat?.changed) {
        r.changed = true;
        pat.changed = false;
      }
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
      const u: QueryUpdate = { qid: r.qid, scanned: p.scanned, total: r.store.size, matches: list.length, done: r.task.done, add, pre, first: r.store.first };
      if (pat?.here) u.here = true;
      if (pat?.stuck) {
        u.stuck = pat.stuck;
        u.done = true;
      }
      (out ??= []).push(u);
    }
    return out;
  }

  dispose(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    this.patterns.dispose();
    this.runs.clear();
  }
}
