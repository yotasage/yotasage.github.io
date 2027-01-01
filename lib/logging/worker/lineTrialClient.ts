// The page's side of lines tried in a worker (BL854, D143–D147; lineTrial.ts has what runs, guard.ts the hard limit).
// `LineTrial` holds what is tried (the capture builder's capture, or the patterns of a find or the colour rules, BL856)
// and a worker that stays warm, and answers two askers: the builder (`tryLines`: its sample lines, once a second) and the
// lines a tool marks itself (`LineMarks`: the terminal's rows). One request is out at a time; of each asker only the
// newest wish waits, so lines that arrive faster than they are tried are left out rather than queued, and a line whose
// answer is known is not sent again. After a runaway (`stuck`, `onstuck`) nothing is run until something else is set.
//
// Without workers (none can be made, or the script does not load) the lines run on the page, a few ms at a time with each
// line timed, and it is given up after the first line over LOCAL_LINE_MS. That one line cannot be cut.

import { LOCAL_LINE_MS, TIMERS, WorkerGuard, type TrialTimers } from './guard';
import { runningOf, type LineAnswer, type LineDone, type LineRequest, type LineWork, type Marks, type Running } from './lineTrial';
import { TRIAL_TIMEOUT_MS } from './trial';
import type { TrialWorkerLike } from './trialClient';

/** The value marks of lines a tool shows itself. */
export interface LineMarks {
  /** A line's marks; undefined: not tried yet (`want` it). */
  at(text: string): Marks | undefined;
  /** What they were before the capture was last changed, to draw until the new ones come. */
  was(text: string): Marks;
  /** The lines to try now, in place of those wanted before. */
  want(texts: readonly string[]): void;
  /** Called when marks came or the capture changed. */
  onchange: (() => void) | null;
}

/** A line the builder tries its capture on. */
interface Line {
  text: string;
}

interface Ask<L extends Line> {
  lines: readonly L[];
  /** The texts: the lines' and the sample's own. */
  texts: readonly string[];
}

interface Job<L extends Line> {
  /** What it was sent for (`LineTrial.gen`, `key`): values for an earlier one are dropped, marks for another key. */
  gen: number;
  key: string;
  marks: readonly string[];
  lines: readonly string[];
  ask: Ask<L> | null;
}

/** Without workers: a turn's work on the page. */
const LOCAL_TURN_MS = 12;
/** Marks kept, twice (the older half goes first). */
const KEPT = 1024;

const NO_MARKS: ReadonlyMap<string, Marks> = new Map();

export class LineTrial<L extends Line = Line> implements LineMarks {
  /** The builder's lines were tried: what each text gives. */
  onlines: ((by: ReadonlyMap<string, LineAnswer>, lines: readonly L[]) => void) | null = null;
  /** It ran away on a line and is not run any more; `part`: the pattern that did. */
  onstuck: ((line: string, ms: number, part: number) => void) | null = null;
  /** The worker gave one of the patterns up as slow (D721) and goes on with the others. */
  onpart: ((part: number, ms: number) => void) | null = null;
  /** An answer takes long (true), and has come (false). */
  onslow: ((on: boolean) => void) | null = null;
  onchange: (() => void) | null = null;
  /** The key `set` was given last ('': nothing). */
  key = '';
  /** Lines sent (the tests and the harness read it). */
  sent = 0;

  private readonly guard: WorkerGuard<Job<L>, LineDone>;
  private work: LineWork | null = null;
  /** The worker holds `work`. */
  private told = false;
  private careful = false;
  private stuck = false;
  private gen = 0;
  private wanted: readonly string[] = [];
  private asked: Ask<L> | null = null;
  private by: Map<string, LineAnswer> = new Map();
  private marks = new Map<string, Marks>();
  private older: ReadonlyMap<string, Marks> = NO_MARKS;
  private before: readonly ReadonlyMap<string, Marks>[] = [];
  private local: Running | null = null;
  private turn: unknown = null;
  private gone = false;

  /** `perLine`: one line may take the limit, not a whole request (guard.ts). */
  constructor(spawn: (() => TrialWorkerLike) | null, private readonly tm: TrialTimers = TIMERS, limitMs = TRIAL_TIMEOUT_MS, perLine = false) {
    this.guard = new WorkerGuard<Job<L>, LineDone>(spawn, tm, limitMs, {
      message: (j, id, named, fresh) => {
        const r: LineRequest = { id, marks: j.marks, lines: j.lines, named };
        if ((fresh || !this.told) && this.work) r.work = this.work;
        this.told = true;
        return r;
      },
      done: (j, a) => this.receive(j, a),
      stuck: (j, at, ms) => {
        const parts = this.work?.kind === 'patterns' ? this.work.list.length : 1, n = Math.floor(at / parts);
        this.giveUp(n < j.marks.length ? j.marks[n] : j.lines[n - j.marks.length] ?? '', ms, at % parts);
      },
      lost: (j) => {
        if (j.gen === this.gen) this.asked ??= j.ask;
        if (j.key === this.key && this.wanted.length === 0) this.wanted = j.marks;
        this.pump();
      },
      slow: (on) => this.onslow?.(on),
    }, perLine);
    this.guard.ready();
  }

  /** Why no worker tries the lines (they then run on the page). */
  get broken(): string | null {
    return this.guard.broken;
  }

  /** Workers made and ended (the tests and the harness read them). */
  get made(): number {
    return this.guard.made;
  }

  get killed(): number {
    return this.guard.killed;
  }

  /** Lines can be tried: there is something to run and it did not run away. */
  get ready(): boolean {
    return this.work !== null && !this.stuck;
  }

  /**
   * What to run from now on (null: nothing). `key` says what finds its values: with the same key only names, units or
   * changes of the value differ, so the marks stay, and a runaway stays one. `careful`: typed, so its first lines are named
   * at once and a runaway is told after one limit. `carry`: the marks there are go over (`was`) until the new ones come.
   */
  set(work: LineWork | null, key: string, careful = false, carry = !careful && !this.stuck): void {
    if (this.gone) return;
    this.work = work;
    this.told = false;
    this.local = null;
    this.gen++;
    this.by = new Map();
    if (!work) this.asked = null;
    if (!work || key !== this.key) {
      this.before = work && carry ? [this.marks, this.older] : [];
      this.marks = new Map();
      this.older = NO_MARKS;
      this.stuck = false;
      this.careful = careful;
      this.key = work ? key : '';
      this.wanted = [];
      this.onchange?.();
    }
    this.guard.stale();
    this.pump();
  }

  /** Tries the capture on `lines` and on `also` (a sample that is none of them): `onlines` gets what each text gives. */
  tryLines(lines: readonly L[], also?: string): void {
    const texts = lines.map((l) => l.text);
    if (also !== undefined) texts.push(also);
    this.asked = { lines, texts };
    this.pump();
  }

  at(text: string): Marks | undefined {
    if (!this.ready) return null;
    let m = this.marks.get(text);
    if (m === undefined) {
      m = this.older.get(text);
      if (m !== undefined) this.keep(text, m);
    }
    return m;
  }

  was(text: string): Marks {
    for (const m of this.before) {
      const x = m.get(text);
      if (x !== undefined) return x;
    }
    return null;
  }

  want(texts: readonly string[]): void {
    this.wanted = texts;
    this.pump();
  }

  /** Not shown any more: the worker ends, what is known stays. The next lines make a new one. */
  rest(): void {
    this.guard.end();
    this.wanted = [];
    this.asked = null;
  }

  dispose(): void {
    this.gone = true;
    this.onlines = this.onstuck = this.onpart = this.onslow = this.onchange = null;
    this.tm.clear(this.turn);
    this.rest();
  }

  private keep(text: string, m: Marks): void {
    if (this.marks.size >= KEPT) {
      this.older = this.marks;
      this.marks = new Map();
    }
    this.marks.set(text, m);
  }

  /** The marks and lines still to try, each text once. */
  private left(): { marks: string[]; lines: string[] } {
    return {
      marks: this.wanted.length === 0 ? [] : [...new Set(this.wanted)].filter((t) => this.at(t) === undefined),
      lines: this.asked === null ? [] : [...new Set(this.asked.texts)].filter((t) => !this.by.has(t)),
    };
  }

  private pump(): void {
    if (this.gone || this.guard.busy || !this.ready) return;
    const { marks, lines } = this.left();
    if (marks.length + lines.length === 0) {
      this.give(this.asked);
      return;
    }
    if (!this.guard.ready()) {
      this.turn ??= this.tm.set(this.runHere, 0);
      return;
    }
    const ask = this.asked;
    this.asked = null;
    this.wanted = [];
    this.sent += marks.length + lines.length;
    this.guard.run({ gen: this.gen, key: this.key, marks, lines, ask }, this.careful);
  }

  private giveUp(line: string, ms: number, part: number): void {
    this.stuck = true;
    this.wanted = [];
    this.asked = null;
    this.before = [];
    this.onstuck?.(line, ms, part);
    this.onchange?.();
  }

  private receive(j: Job<L>, m: LineDone): void {
    if (j.gen === this.gen) {
      this.careful = false;
      j.lines.forEach((t, i) => this.by.set(t, m.lines[i]));
      this.give(j.ask);
    }
    if (j.key === this.key && j.marks.length > 0) {
      j.marks.forEach((t, i) => this.keep(t, m.marks[i]));
      this.onchange?.();
      this.tellSlow(m.slow, j.key);
    }
    this.pump();
  }

  /** The patterns given up as slow, while what ran is still what is set. */
  private tellSlow(slow: readonly number[] | undefined, key: string): void {
    if (slow) for (let i = 0; i < slow.length && key === this.key; i += 2) this.onpart?.(slow[i], slow[i + 1]);
  }

  /** The builder gets the answers for what it asked; those of lines gone by are let go. */
  private give(ask: Ask<L> | null): void {
    if (!ask) return;
    if (this.asked === ask) this.asked = null;
    const by = new Map<string, LineAnswer>();
    for (const t of ask.texts) {
      const a = this.by.get(t);
      if (a) by.set(t, a);
    }
    this.by = by;
    this.onlines?.(by, ask.lines);
  }

  /** Without a worker: a turn of a few ms on the page, each line timed. */
  private readonly runHere = (): void => {
    this.turn = null;
    if (this.gone || !this.ready) return;
    const run = (this.local ??= runningOf(this.work!)), key = this.key;
    const { marks, lines } = this.left();
    const t0 = this.tm.now();
    let t = t0, n = 0, marked = false;
    // which of several patterns took longest on the line
    let part = 0, since = t0, worst = 0, worstMs = -1;
    const next = (p: number, now: number): void => {
      if (now - since > worstMs) [worst, worstMs] = [part, now - since];
      part = p;
      since = now;
    };
    const say = run.parts > 1 ? (p: number) => next(p, this.tm.now()) : undefined;
    for (; n < marks.length + lines.length && (n === 0 || t - t0 < LOCAL_TURN_MS); n++) {
      const mark = n < marks.length, text = mark ? marks[n] : lines[n - marks.length];
      since = t;
      worstMs = -1;
      if (mark) {
        this.keep(text, run.marks(text, say));
        marked = true;
      } else this.by.set(text, run.values(text));
      const now = this.tm.now();
      if (now - t > LOCAL_LINE_MS) {
        next(0, now);
        return this.giveUp(text, now - t, worst);
      }
      t = now;
    }
    if (marked) this.onchange?.();
    this.tellSlow(run.slow?.(), key);
    this.pump();
  };
}
