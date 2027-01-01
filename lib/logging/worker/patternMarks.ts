// Where a visitor's patterns match on the lines a page shows, found in a worker (BL856, BL858): a find's pattern, or the
// colour rules'. It is the capture builder's `LineTrial` with patterns in place of a capture, shared by several views of
// the same patterns (`tap`: each asks for the lines it draws and hears when marks came). While a change of the patterns is
// tried the marks of those that stayed go over, so nothing blinks. A page loads this only once it has a pattern that could
// run away (patternCost.ts).

import type { TrialTimers } from './guard';
import type { LinePattern, Marks } from './lineTrial';
import { LineTrial, type LineMarks } from './lineTrialClient';
import type { TrialWorkerLike } from './trialClient';

/** One view's look at the marks: [pattern, start, end, …] a line. */
export interface MarksTap extends LineMarks {
  end(): void;
}

export class PatternMarks {
  /** A pattern ran away on a line: nothing is run until `set` is called without it. */
  onstuck: ((part: number, line: string, ms: number) => void) | null = null;
  /** A pattern was given up as slow (D721); the others go on. */
  onslow: ((part: number, ms: number) => void) | null = null;
  /** The worker and its lines (the tests and the harness read its counts). */
  readonly trial: LineTrial;
  private readonly taps = new Set<Tap>();
  private keys: string[] = [];
  /** Where each of the patterns before stands now (-1: gone). */
  private from: number[] = [];

  constructor(spawn: (() => TrialWorkerLike) | null, tm?: TrialTimers, limitMs?: number) {
    this.trial = new LineTrial(spawn, tm, limitMs, true);
    this.trial.onstuck = (line, ms, part) => this.onstuck?.(part, line, ms);
    this.trial.onpart = (part, ms) => this.onslow?.(part, ms);
    this.trial.onchange = () => {
      for (const t of this.taps) t.onchange?.();
    };
  }

  /** The patterns to run from now on; `null` keeps the place of one that is not run. With none the worker ends. */
  set(list: readonly (LinePattern | null)[], judge = false): void {
    const keys = list.map((p) => (p ? JSON.stringify([p.source, p.flags, p.whole]) : '')), key = keys.some((k) => k) ? JSON.stringify(keys) : '';
    if (key === this.trial.key) return;
    const free = [...keys];
    this.from = this.keys.map((k) => {
      const i = k ? free.indexOf(k) : -1;
      if (i >= 0) free[i] = '';
      return i;
    });
    this.keys = keys;
    this.trial.set(key ? { kind: 'patterns', list, judge } : null, key, true, true);
    if (!key) this.trial.rest();
  }

  tap(): MarksTap {
    const t = new Tap(this);
    this.taps.add(t);
    return t;
  }

  dispose(): void {
    this.taps.clear();
    this.onstuck = this.onslow = null;
    this.trial.dispose();
  }

  /** What one view wants, with what the others do. */
  ask(): void {
    this.trial.want(this.taps.size === 1 ? [...this.taps][0].wanted : [...this.taps].flatMap((t) => t.wanted));
  }

  drop(t: Tap): void {
    if (this.taps.delete(t) && t.wanted.length > 0) this.ask();
  }

  /** The marks before the last change, as the patterns are numbered now. */
  before(text: string): Marks {
    const was = this.trial.was(text);
    if (!was) return null;
    const out: number[] = [];
    for (let i = 0; i < was.length; i += 3) {
      const p = this.from[was[i]] ?? -1;
      if (p >= 0) out.push(p, was[i + 1], was[i + 2]);
    }
    return out.length > 0 ? out : null;
  }
}

class Tap implements MarksTap {
  onchange: (() => void) | null = null;
  wanted: readonly string[] = [];

  constructor(private readonly of: PatternMarks) {}

  at(text: string): Marks | undefined {
    return this.of.trial.at(text);
  }

  was(text: string): Marks {
    return this.of.before(text);
  }

  want(texts: readonly string[]): void {
    this.wanted = texts;
    this.of.ask();
  }

  end(): void {
    this.onchange = null;
    this.of.drop(this);
  }
}
