// A recorder for a thread without the file (docs/debug-log/plan.md, "Shape"): the page runs its probes (lag, page,
// computer, errors, idle) into a DebugRelay, which hands their lines to the DebugLog in the worker as plain arrays
// (`post`, then `DebugLog.take` there). Both clocks are on the same scale (performance.timeOrigin +
// performance.now()), so a line keeps the time it happened. Lines are sent once a second while there are any, and
// at once for page and errors lines (a `pagehide` or `freeze` may be the last thing the page does). Like the log it
// is a no-op while off: no timer, no listener, nothing kept.

import type { CategoryId, LineCategory } from './categories';
import type { DebugClock } from './clock';
import { detailsText, type Details } from './format';
import { ProbeHost } from './host';

export type RelayOp =
  | readonly ['line', number, string, LineCategory, string, string]
  | readonly ['lag', string, number, number]
  | readonly ['track', LineCategory, string, number, number]
  | readonly ['pair'];
export type RelayBatch = readonly RelayOp[];

export interface DebugRelayOptions {
  clock: DebugClock;
  /** Hands a batch to the thread with the DebugLog (postMessage). */
  post(batch: RelayBatch): void;
  /** How often waiting lines are sent (default 1000 ms). */
  everyMs?: number;
}

const URGENT: ReadonlySet<LineCategory> = new Set<LineCategory>(['page', 'errors']);

export class DebugRelay extends ProbeHost {
  private readonly post: (batch: RelayBatch) => void;
  private readonly everyMs: number;
  private ops: RelayOp[] = [];
  private cancel: (() => void) | null = null;

  constructor(opts: DebugRelayOptions) {
    super(opts.clock);
    this.post = opts.post;
    this.everyMs = opts.everyMs ?? 1000;
  }

  /** On with these categories (the same as the DebugLog's). False when on already. G7b: `watch`, the categories whose
   * probes run for the worker's capture windows too (`captureWatch`, captureLog.ts): their lines are sent, and the
   * worker's log sees them for its triggers without writing them unless ticked. */
  start(categories: Iterable<CategoryId>, watch?: Iterable<LineCategory>): boolean {
    if (this.active) return false;
    this.active = true;
    this.setCats(categories);
    if (watch !== undefined) this.setWatch(watch);
    this.syncProbes();
    return true;
  }

  /** Stops the probes (they may write last lines) and sends what is waiting. */
  stop(): void {
    if (!this.active) return;
    this.stopProbes();
    this.active = false;
    this.flush();
  }

  line(t: number, source: string, category: LineCategory, kind: string, details?: Details): void {
    if (!this.active || !(this.cats.has(category) || this.watch.has(category))) return;
    this.queue(['line', t, source, category, kind, details === undefined ? '' : detailsText(details)]);
    if (URGENT.has(category)) this.flush();
  }

  lag(source: string, lateMs: number, t: number): void {
    if (this.active) this.queue(['lag', source, lateMs, t]);
  }

  track(category: LineCategory, key: string, value: number, t: number): void {
    if (this.active && this.cats.has(category)) this.queue(['track', category, key, value, t]);
  }

  clockPair(): void {
    if (this.active) this.queue(['pair']);
  }

  /** Sends what is waiting now. */
  flush(): void {
    this.cancel?.();
    this.cancel = null;
    if (this.ops.length === 0) return;
    const batch = this.ops;
    this.ops = [];
    this.post(batch);
  }

  private queue(op: RelayOp): void {
    this.ops.push(op);
    if (this.cancel === null) {
      this.cancel = this.clock.timer(this.everyMs, () => {
        this.cancel = null;
        this.flush();
      });
    }
  }
}
