// Find and filters with a pattern that could run away (BL857, D733): the tool's worker never runs one, as one exec cannot
// be cut and the lines and the loggers would stand still with it. It runs in a worker of its own (search.worker.ts), made
// by the tool's worker on the first such pattern and kept warm. The tool's worker sends a stretch of lines at a time (a
// block, then more while that is quick, halved between two workers; the query's next ones as a Scan would take them) and
// goes on with the lines. Under the hard limit of guard.ts a stretch that does not come back is run once more line by
// line, each line named. If a line alone runs out, the pattern is given up (`stuck`) and the query scans no more. If none
// does, only the joined lines did it, or the computer was busy: the query then goes on line by line, in short stretches
// that grow while they are quick.
//
// Where no worker can be made here the patterns run in the tool's worker as before, line by line, and are given up after
// the first line over LOCAL_LINE_MS; a line that never ends stops this worker, and the page's Restart then holds the query
// (client.ts). `searchServer` is the other side. Framework-free; Node runs both in tests.

import { LOCAL_LINE_MS, TIMERS, WorkerGuard, type GuardReply, type TrialTimers } from '../../logging/worker/guard';
import { TRIAL_TIMEOUT_MS } from '../../logging/worker/trial';
import type { TrialWorkerLike } from '../../logging/worker/trialClient';
import { compileQuery, type FilterMode, type Query } from '../find';
import { downTo, FilterView, upTo, type Filter, type Search } from '../scan';
import { BLOCK_LINES, type Block, type LineStore } from '../store';
import type { Stuck } from './protocol';

export type QueryFilter = { query: Query; mode: FilterMode };

// --- the worker's side --------------------------------------------------------------------------------------------------

/** Some lines: line i's UTF-8 is text[start[i], start[i + 1] − 1), a '\n' after it. */
interface Lines {
  text: Uint8Array;
  start: Uint32Array;
  /** Lines with characters outside ASCII. */
  wide: number;
}

export interface SearchRequest extends Lines {
  id: number;
  named: boolean;
  /** The filters, as JSON (compiled once). */
  key: string;
  /** Each line on its own, not joined. */
  lines: boolean;
}

/** The lines every filter lets through (their places in the stretch). */
export interface Found {
  found: Uint16Array;
}

export type SearchReply = GuardReply<Found>;

const utf8 = new TextDecoder('utf-8');

const compiled = (key: string): Filter[] => (JSON.parse(key) as QueryFilter[]).map((f) => ({ matcher: compileQuery(f.query).matcher!, mode: f.mode }));

/** Line by line; `say` is called with line × filters + filter before each search. */
function byLine(r: Lines, fs: readonly Filter[], say: (at: number) => void): Uint16Array {
  const n = r.start.length - 1, nf = fs.length, out: number[] = [];
  for (let k = 0; k < n; k++) {
    const text = utf8.decode(r.text.subarray(r.start[k], r.start[k + 1] - 1));
    let show = true;
    for (let f = 0; f < nf && show; f++) {
      say(k * nf + f);
      show = fs[f].matcher.line.test(text) === (fs[f].mode === 'show');
    }
    if (show) out.push(k);
  }
  return Uint16Array.from(out);
}

/** One stretch after another; the filters are compiled once. */
export function searchServer(post: (m: SearchReply) => void): (r: SearchRequest) => void {
  let known = new Map<string, Filter[]>();
  return (r) => {
    let fs = known.get(r.key);
    if (!fs) {
      if (known.size >= 32) known = new Map();
      known.set(r.key, (fs = compiled(r.key)));
    }
    let found: Uint16Array;
    if (r.named) found = byLine(r, fs, post);
    else {
      // scan.ts's own scan over a store that holds just these lines
      const n = r.start.length - 1, block = { base: 0, count: n, start: r.start, text: r.text, wide: r.wide } as Block;
      const store = { first: 0, end: n, size: n, blockOf: () => block } as unknown as LineStore;
      const v = new FilterView(store, r.lines ? fs.map((f) => ({ mode: f.mode, matcher: { ...f.matcher, lineSafe: false } })) : fs, 0);
      v.step();
      found = Uint16Array.from(v.visible.view());
    }
    post({ type: 'done', id: r.id, found });
  };
}

// --- the tool's worker's side -------------------------------------------------------------------------------------------

/** One query searched here. */
export interface PatternQuery {
  qid: number;
  store: LineStore;
  task: Search | FilterView;
  key: string;
  /** How many filters it has (a find: one). */
  parts: number;
  /** Line by line from now on; and at most this many lines at a time. */
  lines: boolean;
  most: number;
  changed: boolean;
  stuck: Stuck | null;
  /** It runs in this worker itself, as no other can be made. */
  here: boolean;
}

interface Near {
  q: PatternQuery;
  from: number;
  dir: 1 | -1;
  reply: (line: number) => void;
}

interface Job {
  q: PatternQuery;
  a: number;
  b: number;
  near: Near | null;
  /** One after another in [a, b), each in a worker of its own. */
  pieces: Piece[];
  /** The longest a piece took. */
  ms: number;
}

interface Piece {
  a: number;
  b: number;
  /** Handed over to the worker, and copied anew when they are to be named. */
  lines: Lines;
  found: Uint16Array | null;
}

/** What a worker is at. */
interface Task {
  j: Job;
  p: Piece;
}

/** A stretch has at most a block's lines at first; this many after one that ran out, and when they are quick. */
const FEW = 64, MANY = 16 * BLOCK_LINES;
/** A stretch that took less lets the next be longer. */
const QUICK_MS = 20;
/** A longer stretch is halved between two workers: the second is made for the first such stretch. */
const ONE = 2 * BLOCK_LINES;
/** Without another worker: lines at a time, and how long before others get their turn. */
const HERE_LINES = 256, HERE_MS = 6;

/** The lines [a, b) as the worker gets them; those the store dropped meanwhile are empty (and not taken, `Scan.took`). */
function copy(store: LineStore, a: number, b: number): Lines {
  const start = new Uint32Array(b - a + 1);
  let size = 0, wide = 0;
  for (let n = Math.max(a, store.first); n < b; ) {
    const blk = store.blockOf(n), i = n - blk.base, k = Math.min(BLOCK_LINES, b - blk.base);
    size += blk.start[k] - blk.start[i];
    n = blk.base + k;
  }
  const gone = Math.max(0, Math.min(b, store.first) - a), text = new Uint8Array(size + gone).fill(10, 0, gone);
  for (let i = 0; i <= gone; i++) start[i] = i;
  for (let n = a + gone, to = gone; n < b; ) {
    const blk = store.blockOf(n), i = n - blk.base, k = Math.min(BLOCK_LINES, b - blk.base), d = to - blk.start[i];
    text.set(blk.text.subarray(blk.start[i], blk.start[k]), to);
    for (let x = i + 1, y = n - a + 1; x <= k; x++, y++) start[y] = blk.start[x] + d;
    to += blk.start[k] - blk.start[i];
    wide += blk.wide;
    n = blk.base + k;
  }
  return { text, start, wide };
}

export class PatternSearch {
  private readonly guards: readonly WorkerGuard<Task, Found>[];
  /** What is being searched. */
  private job: Job | null = null;
  private readonly qs = new Map<number, PatternQuery>();
  private nears: Near[] = [];
  private readonly here = new Map<string, Filter[]>();
  private turn: unknown = null;
  /** The stretch that will follow the one being searched, copied meanwhile. */
  private ahead: { store: LineStore; a: number; b: number; pieces: Piece[] } | null = null;
  private gone = false;

  constructor(spawn: (() => TrialWorkerLike) | null, private readonly changed: () => void, private readonly tm: TrialTimers = TIMERS) {
    this.guards = [0, 1].map(() => new WorkerGuard<Task, Found>(spawn, tm, TRIAL_TIMEOUT_MS, {
      message: ({ j, p }, id, named): SearchRequest => {
        if (named) p.lines = copy(j.q.store, p.a, p.b);
        return { id, named, key: j.q.key, lines: j.q.lines, ...p.lines };
      },
      moves: ({ p }, named) => (named ? [] : [p.lines.text.buffer, p.lines.start.buffer]),
      done: ({ j, p }, a, named, ms) => {
        if (named) {
          j.q.lines = true;
          j.q.most = FEW;
          j.ms = Infinity;
        }
        p.found = a.found;
        j.ms = Math.max(j.ms, ms);
        if (j === this.job && j.pieces.every((x) => x.found)) {
          this.job = null;
          if (j.ms < QUICK_MS) j.q.most = Math.min(MANY, j.q.most * 2);
          this.give(j);
        }
        this.pump();
      },
      stuck: ({ j, p }, at, ms) => {
        if (j === this.job) this.giveUp(j.q, p, at, ms);
        this.drop(j);
      },
      lost: ({ j }) => this.drop(j),
    }, true));
  }

  /** A job that is not finished: its other piece is not waited for. */
  private drop(j: Job): void {
    if (j === this.job) this.job = null;
    for (const g of this.guards) if (g.job?.j === j) g.stale();
    this.pump();
  }

  add(q: PatternQuery): void {
    this.qs.set(q.qid, q);
    this.pump();
  }

  remove(qid: number): void {
    const q = this.qs.get(qid);
    if (!q) return;
    this.qs.delete(qid);
    this.answer(q);
    if (this.job?.q === q) this.drop(this.job);
  }

  /** The matching line nearest to `from` in direction `dir` (−1 for none), scanning what is not scanned yet. */
  nearest(q: PatternQuery, from: number, dir: 1 | -1, reply: (line: number) => void): void {
    if (q.stuck || !this.qs.has(q.qid)) return reply(-1);
    this.nears.push({ q, from, dir, reply });
    this.pump();
  }

  /** Something to scan may have come. */
  pump(): void {
    if (this.gone || this.job || this.guards.some((g) => g.busy) || this.turn !== null) return;
    const j = this.next();
    if (!j) return void (this.ahead = null);
    if (this.guards[0].ready()) {
      this.job = j;
      j.pieces.forEach((p, i) => this.guards[i].run({ j, p }, false));
      // (older lines: what is going backwards, and every scan once it has the new lines)
      const { store, most, task } = j.q, b = j.a, a = downTo(b, store.first, Math.min(MANY, most * 2));
      if (a < b && (j.near ? j.near.dir < 0 : b < task.scannedFrom)) this.ahead = { store, a, b, pieces: this.cut(store, a, b) };
    } else {
      j.q.most = HERE_LINES;
      this.turn = this.tm.set(this.runHere, 0);
    }
  }

  dispose(): void {
    this.gone = true;
    this.tm.clear(this.turn);
    for (const q of this.qs.values()) this.answer(q);
    this.qs.clear();
    for (const g of this.guards) g.end();
  }

  /** No more answers for its steps. */
  private answer(q: PatternQuery): void {
    const mine = this.nears.filter((n) => n.q === q);
    if (mine.length === 0) return;
    this.nears = this.nears.filter((n) => n.q !== q);
    for (const n of mine) n.reply(-1);
  }

  /** The steps to a match first, then the queries in turn. */
  private next(): Job | null {
    while (this.nears.length > 0) {
      const n = this.nears[0], s = this.toward(n);
      if (typeof s !== 'number') return this.make(n.q, s, n);
      this.nears.shift();
      n.reply(s);
    }
    for (const q of this.qs.values()) {
      const s = q.stuck ? null : q.task.next(q.most);
      if (!s) continue;
      this.qs.delete(q.qid);
      this.qs.set(q.qid, q);
      return this.make(q, s, null);
    }
    return null;
  }

  /** The nearest match when the scanned lines tell it, else the stretch to scan for it (Search.nearest, in steps). */
  private toward(n: Near): number | [number, number] {
    const { task, store, most } = n.q;
    const lo = task.scannedFrom, hi = task.scannedTo, list = (task as Search).matches;
    list.dropBefore(store.first);
    if (n.dir > 0) {
      let from = Math.max(n.from, store.first);
      if (from >= lo && from < hi) {
        const i = list.lowerBound(from);
        if (i < list.length) return list.at(i);
        from = hi;
      }
      if (from >= store.end) return -1;
      return [from, upTo(from, from < lo ? lo : store.end, most)];
    }
    let from = Math.min(n.from, store.end - 1);
    if (from >= lo && from < hi) {
      const i = list.lowerBound(from + 1) - 1;
      if (i >= 0) return list.at(i);
      from = lo - 1;
    }
    if (from < store.first) return -1;
    return [downTo(from + 1, from >= hi ? hi : store.first, most), from + 1];
  }

  private make(q: PatternQuery, [a, b]: [number, number], near: Near | null): Job {
    const h = this.ahead, mine = h?.store === q.store && h.a === a && h.b === b && (h.pieces.length < 2 || this.guards[1].ready());
    if (mine) this.ahead = null; // (handed over with the message, so used once)
    return { q, a, b, near, pieces: mine ? h!.pieces : this.cut(q.store, a, b), ms: 0 };
  }

  private cut(store: LineStore, a: number, b: number): Piece[] {
    const two = b - a > ONE && !this.guards[0].broken && this.guards[1].ready() && this.guards[1].warm;
    const at = two ? [a, Math.floor((a + b) / 2 / BLOCK_LINES) * BLOCK_LINES, b] : [a, b];
    return at.slice(1).map((e, i) => ({ a: at[i], b: e, lines: copy(store, at[i], e), found: null }));
  }

  private give(j: Job): void {
    const q = j.q, found = new Float64Array(j.pieces.reduce((n, p) => n + p.found!.length, 0));
    let k = 0;
    for (const p of j.pieces) for (const x of p.found!) found[k++] = p.a + x;
    q.task.took(j.a, j.b, found);
    q.changed = true;
    const n = j.near;
    if (n && this.nears[0] === n) {
      if (found.length > 0) {
        this.nears.shift();
        n.reply(n.dir > 0 ? found[0] : found[found.length - 1]);
      } else n.from = n.dir > 0 ? j.b : j.a - 1;
    }
    this.changed();
  }

  private giveUp(q: PatternQuery, p: Piece, at: number, ms: number): void {
    const n = p.a + Math.floor(at / q.parts);
    q.stuck = { line: n < q.store.first ? '' : q.store.text(n), n, part: at % q.parts, ms };
    q.changed = true;
    this.answer(q);
    this.changed();
  }

  /** In this worker: some lines at a time, each timed. */
  private readonly runHere = (): void => {
    this.turn = null;
    const until = this.tm.now() + HERE_MS;
    for (let j = this.next(); j; j = this.next()) {
      const q = j.q;
      q.here = true;
      q.most = HERE_LINES;
      let fs = this.here.get(q.key);
      if (!fs) this.here.set(q.key, (fs = compiled(q.key)));
      let at = 0, t = this.tm.now(), bad = -1, ms = 0;
      const timed = (next: number): void => {
        const now = this.tm.now();
        if (bad < 0 && now - t > LOCAL_LINE_MS) [bad, ms] = [at, now - t];
        at = next;
        t = now;
      };
      const p = j.pieces[0];
      p.found = byLine(p.lines, fs, timed);
      timed(0);
      if (bad >= 0) this.giveUp(q, p, bad, ms);
      else this.give(j);
      if (this.tm.now() >= until) break;
    }
    this.pump();
  };
}
