// The regex trial (S4c, D45 decided in S3a, D113): before a new or imported logger, filter or colour rule with a regex
// is saved, the page runs it over the last lines (the editor's preview, about 200) in a throwaway worker with a hard
// limit (1 s). One exec of a backtracking regex cannot be interrupted, so the worker names each line before it runs it
// (a bare number message); when the limit passes, the page terminates the worker and the last number it got is the
// line the pattern stalled on. This file holds what both sides share: the request and replies, the pattern as the
// trial compiles it and the run over the lines. Framework-free (Node runs it in the tests).

/** The editor's preview lines (B-PREVIEW) and the hard limit (D45). */
export const TRIAL_LINES = 200;
export const TRIAL_TIMEOUT_MS = 1000;

/** `first`: one test per line (a logger's capture or rule step, a filter); `all`: every match (a colour rule's matches). */
export type TrialMode = 'first' | 'all';

export interface TrialRequest {
  id: number;
  pattern: string;
  flags: string;
  lines: readonly string[];
  mode: TrialMode;
}

export interface TrialRun {
  /** ms for all lines. */
  ms: number;
  /** Matches per line (0 or 1 in `first` mode). */
  counts: Uint32Array;
  /** The slowest line and its ms (-1 and 0 without lines). */
  slowLine: number;
  slowMs: number;
}

/** Worker → page: a number n ≥ 0 means "line n starts" for the request in flight; the rest are objects. */
export type TrialReply =
  | number
  | { type: 'ready' }
  | { type: 'begin'; id: number }
  | ({ type: 'done'; id: number } & TrialRun)
  | { type: 'error'; id: number; name: string; message: string };

/**
 * The pattern as the trial runs it: `g` and `y` are the trial's own (dropped, then `g` added in `all` mode), other
 * flags as given. Throws the RegExp constructor's SyntaxError for a bad pattern or flag.
 */
export function trialRegExp(pattern: string, flags: string, mode: TrialMode): RegExp {
  const f = flags.replace(/[gy]/g, '');
  return new RegExp(pattern, mode === 'all' ? `${f}g` : f);
}

const clock = (): number => performance.now();

/** Runs `re` (from trialRegExp) over `lines`, calling `onLine(i)` before line i. */
export function runTrial(re: RegExp, lines: readonly string[], mode: TrialMode, onLine?: (i: number) => void): TrialRun {
  const n = lines.length;
  const counts = new Uint32Array(n);
  let slowLine = -1, slowMs = 0;
  const t0 = clock();
  for (let i = 0; i < n; i++) {
    if (onLine) onLine(i);
    const line = lines[i];
    const a = clock();
    if (mode === 'first') counts[i] = re.test(line) ? 1 : 0;
    else {
      re.lastIndex = 0;
      let c = 0;
      for (let m = re.exec(line); m !== null; m = re.exec(line)) {
        c++;
        // An empty match would match again at the same place.
        if (m[0].length === 0) re.lastIndex++;
      }
      counts[i] = c;
    }
    const ms = clock() - a;
    if (ms > slowMs || slowLine < 0) {
      slowMs = ms;
      slowLine = i;
    }
  }
  return { ms: clock() - t0, counts, slowLine, slowMs };
}

/** One request in a worker scope (trial.worker.ts; the tests call it with their own post). */
export function serveTrial(r: TrialRequest, post: (m: TrialReply, transfer?: Transferable[]) => void): void {
  let re: RegExp;
  try {
    re = trialRegExp(r.pattern, r.flags, r.mode);
  } catch (e) {
    post({ type: 'error', id: r.id, name: e instanceof Error ? e.name : 'Error', message: e instanceof Error ? e.message : String(e) });
    return;
  }
  post({ type: 'begin', id: r.id });
  const out = runTrial(re, r.lines, r.mode, (i) => post(i));
  post({ type: 'done', id: r.id, ...out }, [out.counts.buffer]);
}
