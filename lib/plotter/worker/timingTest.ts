/**
 * Timing checks that judge the code, not the machine's load (F55). Imported only by the unit tests and the harness.
 *
 * A wall-clock limit (a slice within 10 ms, a hover within 16 ms) failed at random on a busy machine: another process
 * on the core, the system's paging or a GC pause lands in one slice of hundreds. The thread's CPU time would not
 * see those, but on Windows it advances in 15.6 ms ticks, too coarse for a 10 ms slice. So a timed part:
 * - runs while the process asks for a higher priority (above normal; where that is not allowed, as an ordinary user
 *   on Linux, it runs as it is), so the machine's other normal-priority work waits instead of the timed code;
 * - is run again when its judge finds a problem, at most `runs` times (3): a slow step is slow in every run, a pause
 *   of the machine rarely hits three in a row. The limits stay as written; every run's problems are reported.
 *
 * The limits are the workstation's (performance.md; `npm run perf` measures them there). On a CI runner (`CI=true`, as
 * GitHub Actions sets it: a shared machine of two slow cores) a missed limit is printed as a warning and not failed,
 * so the deploy checks what the code computes, not how fast a runner happens to be that minute.
 */

import { constants, getPriority, setPriority } from 'node:os';

/** A judge's findings: problems as text; empty strings and falsy entries are no problem. */
export type Findings = ReadonlyArray<string | false | null | undefined>;

export interface TimedResult<T> {
  /** The value of the passing run, or of the last one. */
  value: T;
  /** The problems of the passing run (none) or of the last one. */
  problems: string[];
  /** Runs made (1 when the first passed). */
  runs: number;
  /** Every run's problems, for the message or the diagnostics: `run 1: …; run 2: passed`. */
  report: string;
}

let raised = 0;
let before: number | null = null;

/** Raises the process's priority (nested calls share one raise); returns the matching `lower`. */
function raise(): () => void {
  if (raised++ === 0) {
    try {
      before = getPriority(0);
      if (before > constants.priority.PRIORITY_ABOVE_NORMAL) setPriority(0, constants.priority.PRIORITY_ABOVE_NORMAL);
      else before = null;
    } catch {
      before = null;
    }
  }
  return () => {
    if (--raised > 0 || before === null) return;
    try {
      setPriority(0, before);
    } catch {
      // Left raised: the process ends with the tests.
    }
    before = null;
  };
}

/**
 * Runs `attempt(run)` (run counts from 0; an attempt that measures a cached path must make its work anew) until
 * `judge` finds no problem, at most `runs` times. Assertions inside `attempt` that are not about time fail at once.
 */
export async function timedRetry<T>(attempt: (run: number) => T | Promise<T>, judge: (value: T) => Findings, runs = 3): Promise<TimedResult<T>> {
  const lower = raise();
  const lines: string[] = [];
  try {
    for (let run = 0; ; run++) {
      const value = await attempt(run);
      const problems = judge(value).filter((p): p is string => typeof p === 'string' && p.length > 0);
      lines.push(`run ${run + 1}: ${problems.length === 0 ? 'passed' : problems.join(', ')}`);
      if (problems.length === 0 || run + 1 >= runs) {
        if (problems.length > 0 && process.env.CI === 'true') {
          console.log(`::warning::timing limit missed on the CI runner (judged on the workstation only): ${lines.join('; ')}`);
          return { value, problems: [], runs: run + 1, report: lines.join('; ') };
        }
        return { value, problems, runs: run + 1, report: lines.join('; ') };
      }
    }
  } finally {
    lower();
  }
}

/** The message for a failed `timedRetry` (its problems and every run). */
export function timedMessage(label: string, r: TimedResult<unknown>): string {
  return `${label}: ${r.problems.join(', ')} (${r.report})`;
}
