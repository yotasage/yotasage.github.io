// Lines tried in a worker (BL854, D143): what both sides share. A visitor's pattern (a capture's regex, or steps, which
// compile to one; a find's or a colour rule's, BL856) can take seconds or for ever on one line, and one exec cannot be cut,
// so the page never runs it: this runs in a throwaway worker (lineTrial.worker.ts) that the page ends when a line takes too
// long (lineTrialClient.ts), and the page gets what came out. For a capture that is the values, where they are and what
// each step leaves, made by the builder's own code (captureBuild.ts), so the results are those the page had; for patterns
// the places of their matches. Framework-free; Node runs it in tests.

import { lineRunner, markerOf, runSteps, type LineValues, type StepRun } from '../page/captureBuild';
import type { ListCapture } from '../page/captureList';
import type { GuardReply } from './guard';

/** What a capture gives on a line: its values with their places, and for steps what each leaves. */
export interface LineAnswer extends LineValues {
  steps: StepRun | null;
}

/** One of several patterns run on the lines (BL856). */
export interface LinePattern {
  source: string;
  /** With `g`. */
  flags: string;
  /** Only whether it is there: the whole line is its one match. */
  whole?: boolean;
}

/** Patterns in place of a capture; `null` keeps the place of one that is not run. `judge`: a slow one is given up (D721). */
export interface LinePatterns {
  kind: 'patterns';
  list: readonly (LinePattern | null)[];
  judge?: boolean;
}

export type LineWork = ListCapture | LinePatterns;

/** What a tool marks on a line, or null for nothing: a capture's value spans [start, end, start, end…], or for patterns
 * their matches [pattern, start, end, pattern, start, end…], in the patterns' order. */
export type Marks = readonly number[] | null;

export interface LineRequest {
  id: number;
  /** What to run, when it is another than the last request's (a new worker has none). */
  work?: LineWork;
  /** Lines to mark, then lines to read values from. */
  marks: readonly string[];
  lines: readonly string[];
  /** Say each line's number before it is run (times the number of patterns, plus the pattern's), so the page knows which
   * one never ended. */
  named: boolean;
}

export interface LineDone {
  marks: Marks[];
  lines: LineAnswer[];
  /** Patterns given up as slow (D721): [pattern, ms, pattern, ms…]. */
  slow?: number[];
}

export type LineReply = GuardReply<LineDone>;

const NOTHING: LineValues = { ok: false, values: [], spans: [] };

/** What runs over the lines. `say` is called before each of the `parts` patterns runs. */
export interface Running {
  readonly parts: number;
  marks(text: string, say?: (part: number) => void): Marks;
  values(text: string): LineAnswer;
  /** The patterns given up as slow since it was last asked. */
  slow?(): number[] | undefined;
}

/** Runs one capture over lines; a line on which something throws gives nothing. */
export class LineRunning implements Running {
  readonly parts = 1;
  private readonly find: ReturnType<typeof markerOf>;
  private readonly runner: ReturnType<typeof lineRunner>;

  constructor(private readonly capture: ListCapture) {
    this.find = markerOf(capture);
    this.runner = lineRunner(capture);
  }

  marks(text: string, say?: (part: number) => void): Marks {
    say?.(0);
    try {
      return this.find ? this.find(text) : null;
    } catch {
      return null;
    }
  }

  values(text: string): LineAnswer {
    try {
      return { ...(this.runner ? this.runner.run(text) : NOTHING), steps: this.capture.kind === 'steps' ? runSteps(this.capture, text) : null };
    } catch {
      return { ...NOTHING, steps: null };
    }
  }
}

/** Most matches of one pattern on a line. */
export const MAX_MATCHES = 256;
/**
 * A pattern's search of one line taking longer than this is slow. The clock is wall time, so one slow search may be the
 * computer's doing (BL703, D721): a judged pattern is given up when it is slow STALL_ROW times in a row, slow again on the
 * line it was last slow on, or once over RUNAWAY_MS.
 */
export const STALL_MS = 20;
export const STALL_ROW = 3;
export const RUNAWAY_MS = 250;

interface Searched {
  re: RegExp;
  whole: boolean;
  /** Slow searches in a row, and the line the last of them was on (null: none since a quick search of it). */
  slow: number;
  slowText: string | null;
}

/** Runs patterns over lines: where each matches. */
export class PatternRunning implements Running {
  readonly parts: number;
  private readonly list: (Searched | null)[];
  private readonly judged: boolean;
  private off: number[] = [];

  constructor(work: LinePatterns, private readonly clock: () => number = () => performance.now()) {
    this.parts = work.list.length;
    this.list = work.list.map((p) => p && { re: new RegExp(p.source, p.flags), whole: p.whole === true, slow: 0, slowText: null });
    this.judged = work.judge === true;
  }

  marks(text: string, say?: (part: number) => void): Marks {
    const out: number[] = [];
    for (let p = 0; p < this.parts; p++) {
      const c = this.list[p];
      if (!c) continue;
      say?.(p);
      const t0 = this.judged ? this.clock() : 0;
      const re = c.re;
      re.lastIndex = 0;
      if (c.whole) {
        if (re.test(text)) out.push(p, 0, text.length);
      } else {
        let k = 0;
        for (let m = re.exec(text); m !== null && k < MAX_MATCHES; m = re.exec(text)) {
          const s = m.index, e = s + m[0].length;
          if (e === s) {
            re.lastIndex = s + 1;
            continue;
          }
          out.push(p, s, e);
          k++;
        }
      }
      if (this.judged) this.judge(p, c, this.clock() - t0, text);
    }
    return out.length > 0 ? out : null;
  }

  values(): LineAnswer {
    return { ...NOTHING, steps: null };
  }

  slow(): number[] | undefined {
    if (this.off.length === 0) return undefined;
    const off = this.off;
    this.off = [];
    return off;
  }

  private judge(p: number, c: Searched, ms: number, text: string): void {
    if (ms > STALL_MS) {
      if (++c.slow >= STALL_ROW || c.slowText === text || ms > RUNAWAY_MS) {
        this.list[p] = null;
        this.off.push(p, ms);
      } else c.slowText = text;
    } else if (c.slow !== 0 || c.slowText !== null) {
      c.slow = 0;
      if (c.slowText === text) c.slowText = null;
    }
  }
}

export const runningOf = (w: LineWork): Running => (w.kind === 'patterns' ? new PatternRunning(w) : new LineRunning(w));

/** The worker's side: one request after another, keeping what runs between them. */
export function lineServer(post: (m: LineReply) => void): (r: LineRequest) => void {
  let run: Running | null = null;
  return (r) => {
    if (r.work) run = runningOf(r.work);
    const marks: Marks[] = [];
    const lines: LineAnswer[] = [];
    let n = 0;
    const say = r.named && run ? (p: number) => post(n * run!.parts + p) : undefined;
    for (const x of r.marks) {
      marks.push(run ? run.marks(x, say) : null);
      n++;
    }
    for (const x of r.lines) {
      say?.(0);
      lines.push(run ? run.values(x) : { ...NOTHING, steps: null });
      n++;
    }
    post({ type: 'done', id: r.id, marks, lines, slow: run?.slow?.() });
  };
}
