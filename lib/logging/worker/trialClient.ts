// The page's side of the regex trial (S4c, D113; D45): `RegexTrial.run(pattern, flags, lines)` tries a pattern in a
// throwaway worker over the editor's preview lines with a hard limit. The worker is kept warm between keystrokes
// (B-PREVIEW: an answer within 50 ms); a pattern that passes the limit gets its worker terminated, the line it stalled
// on named, and a fresh worker started for the next try. A new run while one is in flight supersedes it (its worker is
// replaced, as one exec cannot be cut). Without workers (none can be made, or the script fails to load) nothing is
// tried: the pattern is only compiled on the page and the result says so (`untried`), and the editor accepts it with a
// warning. Spawning is passed in (spawnTrial.ts), so this file loads in Node and the harness.

import { TRIAL_TIMEOUT_MS, trialRegExp, type TrialMode, type TrialReply, type TrialRequest } from './trial';

export type TrialResult =
  /** The pattern ran over every line within the limit. */
  | { kind: 'ok'; ms: number; counts: Uint32Array; slowLine: number; slowMs: number }
  /** It does not compile (the RegExp constructor's message). */
  | { kind: 'error'; name: string; message: string }
  /** "This pattern takes too long on these lines": it ran `ms` on line `line` (index into the lines given). */
  | { kind: 'timeout'; line: number; text: string; ms: number }
  /** A later run took its place. */
  | { kind: 'superseded' }
  /** No worker could run it: compiled on the page only; accept with a warning. */
  | { kind: 'untried'; reason: string };

export interface TrialWorkerLike {
  postMessage(msg: unknown, transfer?: Transferable[]): void;
  terminate(): void;
  onmessage: ((ev: MessageEvent) => void) | null;
  onerror: ((ev: ErrorEvent) => void) | null;
}

export interface TrialOptions {
  /** The hard limit from the run's first line (default 1 s). */
  timeoutMs?: number;
  mode?: TrialMode;
}

interface Flight {
  id: number;
  lines: readonly string[];
  resolve: (r: TrialResult) => void;
  timer: ReturnType<typeof setTimeout> | null;
  began: number;
  line: number;
  timeoutMs: number;
}

/** How long a worker may take to start and take a request before trials are given up as untried. */
const START_MS = 5000;
const now = (): number => performance.now();
const unref = (t: ReturnType<typeof setTimeout>): void => (t as { unref?: () => void }).unref?.();

export class RegexTrial {
  private w: TrialWorkerLike | null = null;
  /** Why no worker can be made (then every run is `untried`). */
  broken: string | null = null;
  private cur: Flight | null = null;
  private nextId = 1;
  /** Workers made and terminated (the harness's and tests' count). */
  made = 0;
  killed = 0;

  constructor(private readonly spawn: (() => TrialWorkerLike) | null, private readonly startMs = START_MS) {
    if (!spawn) this.broken = 'This browser cannot start a worker here.';
  }

  /** Starts the worker ahead of the first run (the editor opening). */
  warm(): void {
    if (!this.w && !this.broken) this.make();
  }

  run(pattern: string, flags: string, lines: readonly string[], o: TrialOptions = {}): Promise<TrialResult> {
    const mode = o.mode ?? 'first';
    try {
      trialRegExp(pattern, flags, mode);
    } catch (e) {
      const err = e instanceof Error ? e : new Error(String(e));
      return Promise.resolve({ kind: 'error', name: err.name, message: err.message });
    }
    if (this.cur) {
      this.finish(this.cur, { kind: 'superseded' });
      this.kill();
    }
    if (!this.w && !this.broken) this.make();
    const w = this.w;
    if (!w) return Promise.resolve({ kind: 'untried', reason: this.broken ?? 'no worker' });
    return new Promise<TrialResult>((resolve) => {
      const f: Flight = { id: this.nextId++, lines, resolve, timer: null, began: 0, line: -1, timeoutMs: o.timeoutMs ?? TRIAL_TIMEOUT_MS };
      this.cur = f;
      // Until the worker says `begin`: its start (a cold worker loads its script) has a limit of its own.
      f.timer = setTimeout(() => {
        if (this.cur !== f) return;
        this.kill();
        this.broken = `The trial worker did not start within ${this.startMs / 1000} s.`;
        this.finish(f, { kind: 'untried', reason: this.broken });
      }, this.startMs + f.timeoutMs);
      unref(f.timer);
      const req: TrialRequest = { id: f.id, pattern, flags, lines, mode };
      w.postMessage(req);
    });
  }

  dispose(): void {
    if (this.cur) this.finish(this.cur, { kind: 'superseded' });
    this.kill();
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
    w.onmessage = (e) => {
      if (this.w === w) this.receive(e.data as TrialReply);
    };
    w.onerror = (e) => {
      if (this.w !== w) return;
      e.preventDefault?.();
      // A script that fails to load (or throws at the top): no trials in this page.
      this.kill();
      this.broken = `The trial worker failed: ${e.message || 'it did not load'}`;
      if (this.cur) this.finish(this.cur, { kind: 'untried', reason: this.broken });
    };
  }

  private kill(): void {
    const w = this.w;
    if (!w) return;
    this.w = null;
    w.onmessage = null;
    w.onerror = null;
    w.terminate();
    this.killed++;
  }

  private receive(m: TrialReply): void {
    const f = this.cur;
    if (!f) return;
    if (typeof m === 'number') {
      f.line = m;
      return;
    }
    if (m.type === 'ready' || m.id !== f.id) return;
    if (m.type === 'begin') {
      if (f.timer !== null) clearTimeout(f.timer);
      f.began = now();
      f.timer = setTimeout(() => this.timeout(f), f.timeoutMs);
      unref(f.timer);
      return;
    }
    if (m.type === 'error') return this.finish(f, { kind: 'error', name: m.name, message: m.message });
    this.finish(f, { kind: 'ok', ms: m.ms, counts: m.counts, slowLine: m.slowLine, slowMs: m.slowMs });
  }

  private timeout(f: Flight): void {
    if (this.cur !== f) return;
    const ms = now() - f.began;
    this.kill();
    const line = Math.max(0, f.line);
    this.finish(f, { kind: 'timeout', line, text: f.lines[line] ?? '', ms });
    // The next keystroke's try should not wait for a cold start.
    this.make();
  }

  private finish(f: Flight, r: TrialResult): void {
    if (f.timer !== null) clearTimeout(f.timer);
    f.timer = null;
    if (this.cur === f) this.cur = null;
    f.resolve(r);
  }
}
