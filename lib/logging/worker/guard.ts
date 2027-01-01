// A worker that runs a visitor's pattern under a hard limit (BL854, D144; here since BL856): one exec cannot be cut, so the
// worker is ended and another made. One job is out at a time. A job names its lines as it goes (a number a line) only when
// asked to, as a message a line would cost more than the answers: a job that runs out unnamed is run once more in a new
// worker that names them, and only when that runs out too is the line known and the pattern `stuck`. So a PC that slept, or
// a page that stood still for a second, condemns nothing. A worker that dies twice without an answer between counts as stuck.
// Used by the page for the lines it shows (lineTrialClient.ts) and by a tool's worker for its searches (the serial
// monitor's find and filters). Workers, clock and timers are passed in, so Node runs this in tests with a clock of its own.

import type { TrialWorkerLike } from './trialClient';

export interface TrialTimers {
  now(): number;
  set(fn: () => void, ms: number): unknown;
  clear(h: unknown): void;
}

/** An answer that takes longer is a wait the visitor is shown. */
export const SLOW_MS = 300;
/** After the limit: an answer that came while the asker itself stood still is taken first. */
export const GRACE_MS = 50;
/** How long a job nobody wants any more may keep the worker busy. */
export const STALE_MS = 50;
/** How long a worker may take to load (trialClient.ts). */
export const START_MS = 5000;
/** Where no worker can be made, and the lines run on the spot: a line that takes longer gives the pattern up. */
export const LOCAL_LINE_MS = 100;

export const TIMERS: TrialTimers = { now: () => performance.now(), set: (fn, ms) => setTimeout(fn, ms), clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>) };

/** Worker → asker: a number (that line starts), `ready` once loaded, `done` with the answer. */
export type GuardReply<A> = number | { type: 'ready' } | ({ type: 'done'; id: number } & A);

export interface GuardAsker<J, A> {
  /** The job's message; `fresh`: the worker is new and knows nothing yet. */
  message(job: J, id: number, named: boolean, fresh: boolean): unknown;
  /** What of the message is handed over rather than copied. */
  moves?(job: J, named: boolean): Transferable[];
  done(job: J, answer: A, named: boolean, ms: number): void;
  /** The line `at` (the number the worker named last) did not end, or its worker died twice. */
  stuck(job: J, at: number, ms: number): void;
  /** The job ended without an answer (no longer wanted, a worker that died or does not load): ask again if it matters. */
  lost(job: J): void;
  /** An answer takes long (true), and has come or is given up (false). */
  slow?(on: boolean): void;
}

interface Out<J> {
  id: number;
  job: J;
  named: boolean;
  /** The line that runs (named). */
  at: number;
  began: number;
  stage: 'load' | 'run' | 'slow' | 'grace';
  stale: boolean;
  timer: unknown;
}

export class WorkerGuard<J, A> {
  /** Why no worker can be made. */
  broken: string | null = null;
  /** Workers made and ended (the tests and the harness read them). */
  made = 0;
  killed = 0;

  private w: TrialWorkerLike | null = null;
  private loaded = false;
  private fresh = true;
  private deaths = 0;
  private nextId = 1;
  private out: Out<J> | null = null;
  private slow = false;

  /** `perLine`: the limit of a named job is each line's, not the whole job's. */
  constructor(
    private readonly spawn: (() => TrialWorkerLike) | null, private readonly tm: TrialTimers, private readonly limitMs: number,
    private readonly asker: GuardAsker<J, A>, private readonly perLine = false,
  ) {
    if (!spawn) this.broken = 'This browser cannot start a worker here.';
  }

  get busy(): boolean {
    return this.out !== null;
  }

  /** The job that is out. */
  get job(): J | null {
    return this.out ? this.out.job : null;
  }

  /** Its worker has started, so a job would begin at once. */
  get warm(): boolean {
    return this.w !== null && this.loaded;
  }

  /** There is a worker, or one is made now; false when none can be (`broken`). */
  ready(): boolean {
    if (!this.w && !this.broken) this.make();
    return !this.broken;
  }

  /** Runs a job (none may be out, and `ready()` must have said yes). */
  run(job: J, named: boolean): void {
    const o: Out<J> = { id: this.nextId++, job, named, at: -1, began: 0, stage: 'load', stale: false, timer: null };
    this.out = o;
    const m = this.asker.message(job, o.id, named, this.fresh);
    this.fresh = false;
    if (this.loaded) this.begin(o);
    else this.arm(o, START_MS);
    this.w!.postMessage(m, this.asker.moves?.(job, named) ?? []);
  }

  /** Nobody wants the job that is out: most end a few ms later, and only a worker that holds on to it is ended. */
  stale(): void {
    const o = this.out;
    if (!o || o.stale) return;
    o.stale = true;
    if (o.stage !== 'load') this.arm(o, STALE_MS);
  }

  /** Ends the worker; what it was at is forgotten without a word. */
  end(): void {
    this.kill();
    this.tellSlow(false);
  }

  private tellSlow(on: boolean): void {
    if (on === this.slow) return;
    this.slow = on;
    this.asker.slow?.(on);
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
    this.loaded = false;
    this.fresh = true;
    w.onmessage = (e) => {
      if (this.w === w) this.receive(e.data as GuardReply<A>);
    };
    w.onerror = (e) => {
      if (this.w !== w) return;
      e.preventDefault?.();
      const o = this.out, loaded = this.loaded;
      // a script that does not load: no workers here; one that dies twice without an answer between: these lines do it
      if (!loaded) this.broken = `The trial worker failed: ${e.message || 'it did not load'}`;
      if (loaded && o && ++this.deaths > 1) this.giveUp(o);
      else this.lose();
    };
  }

  private kill(): void {
    const w = this.w;
    if (this.out) this.tm.clear(this.out.timer);
    this.out = null;
    if (!w) return;
    this.w = null;
    w.onmessage = null;
    w.onerror = null;
    w.terminate();
    this.killed++;
  }

  private lose(): void {
    const o = this.out;
    this.kill();
    this.tellSlow(false);
    if (o) this.asker.lost(o.job);
  }

  private giveUp(o: Out<J>): void {
    const ms = this.tm.now() - o.began;
    this.deaths = 0;
    this.kill();
    this.tellSlow(false);
    this.asker.stuck(o.job, Math.max(0, o.at), ms);
  }

  private arm(o: Out<J>, ms: number): void {
    this.tm.clear(o.timer);
    o.timer = this.tm.set(() => this.late(o), ms);
  }

  private begin(o: Out<J>): void {
    o.began = this.tm.now();
    o.stage = 'run';
    this.arm(o, o.stale ? STALE_MS : Math.min(SLOW_MS, this.limitMs));
  }

  private late(o: Out<J>): void {
    if (this.out !== o) return;
    if (o.stage === 'load') {
      this.broken = `The trial worker did not start within ${START_MS / 1000} s.`;
      return this.lose();
    }
    if (o.stale) return this.lose();
    if (o.stage === 'run' && this.limitMs > SLOW_MS) {
      o.stage = 'slow';
      this.arm(o, this.limitMs - SLOW_MS);
      return this.tellSlow(true);
    }
    const left = this.perLine && o.named ? this.limitMs - (this.tm.now() - o.began) : 0;
    if (left > 0) {
      // another line runs since
      o.stage = 'slow';
      return this.arm(o, left);
    }
    if (o.stage !== 'grace') {
      o.stage = 'grace';
      this.arm(o, GRACE_MS);
      return this.tellSlow(true);
    }
    if (o.named) return this.giveUp(o);
    // which line? once more, in a new worker that says
    this.kill();
    if (this.ready()) this.run(o.job, true);
    else {
      this.tellSlow(false);
      this.asker.lost(o.job);
    }
  }

  private receive(m: GuardReply<A>): void {
    const o = this.out;
    if (typeof m === 'number') {
      if (!o) return;
      o.at = m;
      if (this.perLine) o.began = this.tm.now();
      return;
    }
    if (m.type === 'ready') {
      this.loaded = true;
      if (o) this.begin(o);
      return;
    }
    if (!o || m.id !== o.id) return;
    this.tm.clear(o.timer);
    this.out = null;
    this.deaths = 0;
    this.tellSlow(false);
    this.asker.done(o.job, m, o.named, this.tm.now() - o.began);
  }
}
