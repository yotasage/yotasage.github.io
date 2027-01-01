// The page's side of the capture builder's lines (BL854, D143–D147; lineTrial.ts has what runs). `LineTrial` holds one
// capture and a worker that stays warm, and answers two askers: the builder (`tryLines`: its sample lines, once a second)
// and the lines a tool marks itself (`LineMarks`: the terminal's rows). One request is out at a time; of each asker only
// the newest wish waits, so lines that arrive faster than they are tried are left out rather than queued, and a line
// whose answer is known is not sent again.
//
// A line that takes too long: the worker is ended at the limit. A request names its lines as it goes only when asked to
// (a message a line would cost the page more than the answers), so the lines of an unnamed request are tried once more in
// a new worker that does name them. Only when that runs out too is it a runaway (`stuck`, `onstuck`), so a PC that slept
// or a page that stood still for a second condemns no pattern. From then on nothing is run until another capture comes.
//
// Without workers (none can be made, or the script does not load) the lines run on the page, a few ms at a time with each
// line timed, and the capture is given up after the first line over LOCAL_LINE_MS. That one line cannot be cut.
// Workers, clock and timers are passed in, so Node runs this in tests with a clock of its own.

import type { ListCapture } from '../page/captureList';
import { LineRunning, type LineAnswer, type LineReply, type LineRequest, type Marks } from './lineTrial';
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

export interface TrialTimers {
  now(): number;
  set(fn: () => void, ms: number): unknown;
  clear(h: unknown): void;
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

interface Flight<L extends Line> {
  id: number;
  /** The capture it was sent for (`LineTrial.gen`, `key`): values for an earlier one are dropped, marks for another key. */
  gen: number;
  key: string;
  marks: readonly string[];
  lines: readonly string[];
  ask: Ask<L> | null;
  named: boolean;
  /** The line that runs (named). */
  line: number;
  began: number;
  stage: 'load' | 'run' | 'slow' | 'grace';
  timer: unknown;
}

/** An answer that takes longer is a wait the builder shows. */
export const SLOW_MS = 300;
/** After the limit: an answer that came while the page itself stood still is taken first. */
export const GRACE_MS = 50;
/** How long an answer for an earlier capture may keep the worker busy. */
export const STALE_MS = 50;
/** How long a worker may take to load (trialClient.ts). */
export const START_MS = 5000;
/** Without workers: a line that holds the page longer gives the capture up, and a turn's work. */
export const LOCAL_LINE_MS = 100;
export const LOCAL_TURN_MS = 12;
/** Marks kept, twice (the older half goes first). */
const KEPT = 1024;

const TIMERS: TrialTimers = { now: () => performance.now(), set: (fn, ms) => setTimeout(fn, ms), clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>) };
const NO_MARKS: ReadonlyMap<string, Marks> = new Map();

export class LineTrial<L extends Line = Line> implements LineMarks {
  /** The builder's lines were tried: what each text gives. */
  onlines: ((by: ReadonlyMap<string, LineAnswer>, lines: readonly L[]) => void) | null = null;
  /** The capture ran away on a line and is not run any more. */
  onstuck: ((line: string, ms: number) => void) | null = null;
  /** An answer takes long (true), and has come (false). */
  onslow: ((on: boolean) => void) | null = null;
  onchange: (() => void) | null = null;
  /** Why no worker tries the lines (they then run on the page). */
  broken: string | null = null;
  /** The pattern `set` was given last ('': none). */
  key = '';
  /** Workers made and ended, and lines sent (the tests and the harness read them). */
  made = 0;
  killed = 0;
  sent = 0;

  private w: TrialWorkerLike | null = null;
  private loaded = false;
  private deaths = 0;
  private cap: ListCapture | null = null;
  /** The worker holds `cap`. */
  private told = false;
  private careful = false;
  private stuck = false;
  private slow = false;
  private gen = 0;
  private nextId = 1;
  private out: Flight<L> | null = null;
  private wanted: readonly string[] = [];
  private asked: Ask<L> | null = null;
  private by: Map<string, LineAnswer> = new Map();
  private marks = new Map<string, Marks>();
  private older: ReadonlyMap<string, Marks> = NO_MARKS;
  private before: readonly ReadonlyMap<string, Marks>[] = [];
  private local: LineRunning | null = null;
  private turn: unknown = null;
  private gone = false;

  constructor(private readonly spawn: (() => TrialWorkerLike) | null, private readonly tm: TrialTimers = TIMERS, private readonly limitMs = TRIAL_TIMEOUT_MS) {
    if (!spawn) this.broken = 'This browser cannot start a worker here.';
    else this.make();
  }

  /** Lines can be tried: there is a capture and it did not run away. */
  get ready(): boolean {
    return this.cap !== null && !this.stuck;
  }

  /**
   * The capture to run from now on (null: none). `key` says what finds its values: with the same key only names, units
   * or changes of the value differ, so the marks stay, and a runaway stays one. `careful`: a typed regex, whose first lines
   * are named at once, so a runaway is told after one limit, and whose marks do not go over from the one before.
   */
  set(capture: ListCapture | null, key: string, careful = false): void {
    if (this.gone) return;
    this.cap = capture;
    this.told = false;
    this.local = null;
    this.gen++;
    this.by = new Map();
    if (!capture) this.asked = null;
    if (!capture || key !== this.key) {
      this.before = capture && !careful && !this.stuck ? [this.marks, this.older] : [];
      this.marks = new Map();
      this.older = NO_MARKS;
      this.stuck = false;
      this.careful = careful;
      this.key = capture ? key : '';
      this.wanted = [];
      this.onchange?.();
    }
    if (this.out && this.out.stage !== 'load') this.leave(this.out);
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
    this.kill();
    this.wanted = [];
    this.asked = null;
    this.tellSlow(false);
  }

  dispose(): void {
    this.gone = true;
    this.onlines = this.onstuck = this.onslow = this.onchange = null;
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

  private tellSlow(on: boolean): void {
    if (on === this.slow) return;
    this.slow = on;
    this.onslow?.(on);
  }

  private make(): void {
    let w: TrialWorkerLike;
    try {
      w = this.spawn!();
    } catch (e) {
      this.broken = `No worker could be made: ${e instanceof Error ? e.message : String(e)}`;
      return;
    }
    this.made++;
    this.w = w;
    this.loaded = this.told = false;
    w.onmessage = (e) => {
      if (this.w === w) this.receive(e.data as LineReply);
    };
    w.onerror = (e) => {
      if (this.w !== w) return;
      e.preventDefault?.();
      const f = this.out;
      // a script that does not load: no workers here; one that dies twice without an answer between: these lines do it
      if (!this.loaded) this.broken = `The trial worker failed: ${e.message || 'it did not load'}`;
      this.kill();
      if (this.loaded && f && ++this.deaths > 1) this.runaway(f, this.tm.now() - f.began);
      else this.pump();
    };
  }

  /** An answer for an earlier capture is out: most are a few ms away, and only a worker that holds on to it is ended. */
  private leave(f: Flight<L>): void {
    this.tm.clear(f.timer);
    f.timer = this.tm.set(() => {
      if (this.out !== f) return;
      this.kill();
      this.tellSlow(false);
      this.pump();
    }, STALE_MS);
  }

  /** Ends the worker and forgets what it was at; the askers' wishes stay. */
  private kill(): void {
    const f = this.out, w = this.w;
    this.out = null;
    if (f) {
      this.tm.clear(f.timer);
      if (f.gen === this.gen) this.asked ??= f.ask;
      if (f.key === this.key && this.wanted.length === 0) this.wanted = f.marks;
    }
    if (!w) return;
    this.w = null;
    w.onmessage = null;
    w.onerror = null;
    w.terminate();
    this.killed++;
  }

  /** The marks and lines still to try, each text once. */
  private left(): { marks: string[]; lines: string[] } {
    return {
      marks: this.wanted.length === 0 ? [] : [...new Set(this.wanted)].filter((t) => this.at(t) === undefined),
      lines: this.asked === null ? [] : [...new Set(this.asked.texts)].filter((t) => !this.by.has(t)),
    };
  }

  private pump(): void {
    if (this.gone || this.out || !this.ready) return;
    const { marks, lines } = this.left();
    if (marks.length + lines.length === 0) {
      this.give(this.asked);
      return;
    }
    if (!this.w && !this.broken) this.make();
    if (this.broken) {
      this.turn ??= this.tm.set(this.runHere, 0);
      return;
    }
    const ask = this.asked;
    this.asked = null;
    this.wanted = [];
    this.send(marks, lines, ask, this.careful);
  }

  private send(marks: readonly string[], lines: readonly string[], ask: Ask<L> | null, named: boolean): void {
    const f: Flight<L> = { id: this.nextId++, gen: this.gen, key: this.key, marks, lines, ask, named, line: -1, began: 0, stage: 'load', timer: null };
    this.out = f;
    const r: LineRequest = { id: f.id, marks, lines, named };
    if (!this.told && this.cap) r.capture = this.cap;
    this.told = true;
    this.sent += marks.length + lines.length;
    if (this.loaded) this.begin(f);
    else f.timer = this.tm.set(() => this.late(f), START_MS);
    this.w!.postMessage(r);
  }

  private begin(f: Flight<L>): void {
    f.began = this.tm.now();
    f.stage = 'run';
    if (f.gen !== this.gen) return this.leave(f);
    this.tm.clear(f.timer);
    f.timer = this.tm.set(() => this.late(f), Math.min(SLOW_MS, this.limitMs));
  }

  private late(f: Flight<L>): void {
    if (this.out !== f) return;
    if (f.stage === 'load') {
      this.broken = `The trial worker did not start within ${START_MS / 1000} s.`;
      this.kill();
      this.pump();
      return;
    }
    if (f.stage !== 'grace') {
      const more = f.stage === 'run' ? this.limitMs - SLOW_MS : 0;
      f.stage = more > 0 ? 'slow' : 'grace';
      f.timer = this.tm.set(() => this.late(f), more > 0 ? more : GRACE_MS);
      this.tellSlow(true);
      return;
    }
    const ms = this.tm.now() - f.began;
    this.kill();
    if (!f.named) {
      // which line? once more, in a new worker that says; what was asked meanwhile waits
      if (this.asked === f.ask) this.asked = null;
      if (this.wanted === f.marks) this.wanted = [];
      this.make();
      if (this.broken) this.pump();
      else this.send(f.marks, f.lines, f.ask, true);
      return;
    }
    this.runaway(f, ms);
  }

  private runaway(f: Flight<L>, ms: number): void {
    const n = Math.max(0, f.line);
    this.giveUp(n < f.marks.length ? f.marks[n] : f.lines[n - f.marks.length] ?? '', ms);
  }

  private giveUp(line: string, ms: number): void {
    this.stuck = true;
    this.deaths = 0;
    this.wanted = [];
    this.asked = null;
    this.before = [];
    this.tellSlow(false);
    this.onstuck?.(line, ms);
    this.onchange?.();
  }

  private receive(m: LineReply): void {
    const f = this.out;
    if (typeof m === 'number') {
      if (f) f.line = m;
      return;
    }
    if (m.type === 'ready') {
      this.loaded = true;
      if (f) this.begin(f);
      return;
    }
    if (!f || m.id !== f.id) return;
    this.tm.clear(f.timer);
    this.out = null;
    this.deaths = 0;
    this.tellSlow(false);
    if (f.gen === this.gen) {
      this.careful = false;
      f.lines.forEach((t, i) => this.by.set(t, m.lines[i]));
      this.give(f.ask);
    }
    if (f.key === this.key && f.marks.length > 0) {
      f.marks.forEach((t, i) => this.keep(t, m.marks[i]));
      this.onchange?.();
    }
    this.pump();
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
    const run = (this.local ??= new LineRunning(this.cap!));
    const { marks, lines } = this.left();
    const t0 = this.tm.now();
    let t = t0, n = 0, marked = false;
    for (; n < marks.length + lines.length && (n === 0 || t - t0 < LOCAL_TURN_MS); n++) {
      const mark = n < marks.length, text = mark ? marks[n] : lines[n - marks.length];
      if (mark) {
        this.keep(text, run.marks(text));
        marked = true;
      } else this.by.set(text, run.values(text));
      const now = this.tm.now();
      if (now - t > LOCAL_LINE_MS) {
        this.giveUp(text, now - t);
        return;
      }
      t = now;
    }
    if (marked) this.onchange?.();
    this.pump();
  };
}
