// The debug log's recorder (docs/debug-log/plan.md): a no-op until `start`, which the visitor's click calls. While on
// it keeps the lines in memory and hands them to its sink in one batch every few seconds and at `stop`, timing each
// write and flush of its own and recording any over 20 ms in its own category (`log`), so it cannot hide a stall it
// causes. Probes (probes/) are started for the ticked categories only, and stopped at `stop`. One DebugLog is one
// session with one sink: after `stop` it does not start again (make a new one; probes can be handed to it again).

import { SELF, type CategoryId, type LineCategory } from './categories';
import type { DebugClock } from './clock';
import { commentText, detailsText, field, headerText, type DetailValue, type Details } from './format';
import { ProbeHost, errorText } from './host';
import type { RelayBatch } from './relay';
import type { DebugSink } from './sink';
import { SummaryState, summaryLines, type DebugSummary } from './summary';
import { LOCAL_ZONE, TimeWriter, clockLine, type TimeZone } from '../serial/logger/format';

export interface DebugLogOptions {
  /** The tool's name, for the file's first line: `Instrument control`. */
  tool: string;
  clock: DebugClock;
  sink: DebugSink;
  /** The PC's time zone (default the browser's). */
  zone?: TimeZone;
  /** A batch is written this often (default 3000 ms). */
  flushMs?: number;
  /** Own writes and flushes over this are recorded (default 20 ms). */
  slowMs?: number;
  /** A clock pair line this often (default an hour). */
  pairMs?: number;
  /** Past this much text waiting, a batch is written at once (default 1 MB). */
  maxPendingChars?: number;
}

export interface DebugStats {
  on: boolean;
  /** Bytes handed to the sink, and text not written yet. */
  bytes: number;
  pendingChars: number;
  /** What the sink keeps now (the chip's size) and has dropped for the cap. */
  storedBytes: number;
  droppedBytes: number;
}

export type DebugMeta = Readonly<Record<string, DetailValue>>;

const ENC = new TextEncoder();
const SOURCE = 'debuglog';

export class DebugLog extends ProbeHost {
  readonly tool: string;
  private readonly sink: DebugSink;
  private readonly zone: TimeZone;
  private readonly flushMs: number;
  private readonly slowMs: number;
  private readonly pairMs: number;
  private readonly maxPending: number;
  private readonly times: TimeWriter;
  private started = false;
  private pending: string[] = [];
  private pendingChars = 0;
  private offset = 0;
  private from = 0;
  private to = 0;
  private bytes = 0;
  private failedBytes = 0;
  private lastDropped = 0;
  private state = new SummaryState();
  private io: Promise<void> = Promise.resolve();
  private cancelFlush: (() => void) | null = null;
  private cancelPair: (() => void) | null = null;
  private cancelSoon: (() => void) | null = null;

  constructor(opts: DebugLogOptions) {
    super(opts.clock);
    this.tool = opts.tool;
    this.sink = opts.sink;
    this.zone = opts.zone ?? LOCAL_ZONE;
    this.flushMs = opts.flushMs ?? 3000;
    this.slowMs = opts.slowMs ?? 20;
    this.pairMs = opts.pairMs ?? 3_600_000;
    this.maxPending = opts.maxPendingChars ?? 1 << 20;
    this.times = new TimeWriter('iso', this.zone);
  }

  /** Turns the log on with these categories (the visitor's click). False when it has run already. */
  start(categories: Iterable<CategoryId>, meta: DebugMeta = {}): boolean {
    if (this.started) return false;
    this.started = true;
    this.active = true;
    this.setCats(categories);
    const now = this.clock.now();
    const wall = this.clock.wall();
    this.from = now;
    this.offset = wall - now;
    this.pending.push(headerText(this.tool, { stamp: now, wall }, this.zone, this.categories(), meta));
    const cap = this.sink.capBytes;
    this.line(now, SOURCE, SELF, 'start', {
      categories: this.categories().join(','), flush_s: this.flushMs / 1000, cap_mb: cap === undefined ? null : Math.round(cap / 1048576),
    });
    this.armFlush();
    this.armPair();
    this.syncProbes();
    return true;
  }

  /** Stops the probes, writes the stop line and the summary, the last batch, and closes the sink. */
  async stop(): Promise<void> {
    if (!this.active) return this.io;
    this.stopProbes();
    for (const c of [this.cancelFlush, this.cancelPair, this.cancelSoon]) c?.();
    this.cancelFlush = this.cancelPair = this.cancelSoon = null;
    const now = this.clock.now();
    let lines = 1;
    for (const k in this.state.lines) lines += this.state.lines[k as LineCategory] ?? 0;
    this.line(now, SOURCE, SELF, 'stop', { lines });
    this.to = now;
    this.pending.push(commentText(this.summaryLines()));
    this.active = false;
    for (let i = 0; i < 3 && this.pending.length > 0; i++) await this.flush();
    try {
      await this.sink.close?.();
    } catch {
      // A sink that cannot close has written what it could; nothing is left to record it in.
    }
  }

  line(t: number, source: string, category: LineCategory, kind: string, details?: Details): void {
    if (!this.active || !this.cats.has(category)) return;
    this.push(t, source, kind, details === undefined ? '' : detailsText(details));
    this.state.countLine(category);
  }

  lag(source: string, lateMs: number, t: number): void {
    if (this.active) this.state.lag(source, lateMs, t);
  }

  track(category: LineCategory, key: string, value: number, t: number): void {
    if (this.active && this.cats.has(category)) this.state.track(category, key, value, t);
  }

  clockPair(): void {
    if (!this.active) return;
    const now = this.clock.now();
    const wall = this.clock.wall();
    this.offset = wall - now;
    this.pending.push(clockLine('text', { stamp: now, wall }, this.zone));
  }

  /** Lines, lags and values from a DebugRelay in another thread (the page's probes). */
  take(batch: RelayBatch): void {
    for (const op of batch) {
      if (op[0] === 'line') this.line(op[1], op[2], op[3], op[4], op[5]);
      else if (op[0] === 'lag') this.lag(op[1], op[2], op[3]);
      else if (op[0] === 'track') this.track(op[1], op[2], op[3], op[4]);
      else if (op[0] === 'pair') this.clockPair();
    }
  }

  /** Local ISO text of a monotonic time, read against the last clock pair. */
  time(t: number): string {
    return this.times.write(t + this.offset, 0);
  }

  /** Writes what is waiting now (also used on pagehide, and by tests). */
  flush(): Promise<void> {
    this.io = this.io.then(() => this.write());
    return this.io;
  }

  summary(): DebugSummary {
    return {
      tool: this.tool,
      on: this.categories(),
      from: this.from,
      to: this.active ? this.clock.now() : this.to,
      lines: { ...this.state.lines },
      bytes: this.bytes,
      droppedBytes: this.sink.droppedBytes ?? 0,
      failedBytes: this.failedBytes,
      lags: this.state.lags(),
      peaks: this.state.peaks(),
    };
  }

  /** The summary as text lines, for the page and Copy debug. */
  summaryLines(): string[] {
    return summaryLines(this.summary(), (t) => this.time(t));
  }

  stats(): DebugStats {
    return {
      on: this.active,
      bytes: this.bytes,
      pendingChars: this.pendingChars,
      storedBytes: this.sink.storedBytes ?? this.bytes,
      droppedBytes: this.sink.droppedBytes ?? 0,
    };
  }

  private push(t: number, source: string, kind: string, details: string): void {
    const text = `${this.time(t)}\t${field(source)}\t${field(kind)}\t${details}\n`;
    this.pending.push(text);
    this.pendingChars += text.length;
    if (this.pendingChars > this.maxPending && this.cancelSoon === null && this.active) {
      this.cancelSoon = this.clock.timer(0, () => {
        this.cancelSoon = null;
        void this.flush();
      });
    }
  }

  /** A line of the log's own, written even while stopping. */
  private own(t: number, kind: string, details: Details): void {
    this.push(t, SOURCE, kind, detailsText(details));
    this.state.countLine(SELF);
  }

  private armFlush(): void {
    this.cancelFlush = this.clock.timer(this.flushMs, () => {
      this.cancelFlush = null;
      if (!this.active) return;
      void this.flush();
      this.armFlush();
    });
  }

  private armPair(): void {
    this.cancelPair = this.clock.timer(this.pairMs, () => {
      this.cancelPair = null;
      if (!this.active) return;
      this.clockPair();
      this.armPair();
    });
  }

  private async write(): Promise<void> {
    if (this.pending.length === 0) return;
    const text = this.pending.join('');
    this.pending = [];
    this.pendingChars = 0;
    const bytes = ENC.encode(text);
    const clock = this.clock;
    const t0 = clock.now();
    try {
      await this.sink.write(bytes);
    } catch (e) {
      this.failedBytes += bytes.length;
      this.own(t0, 'write-failed', { bytes: bytes.length, error: errorText(e) });
      return;
    }
    const t1 = clock.now();
    this.bytes += bytes.length;
    if (t1 - t0 > this.slowMs) {
      this.own(t0, 'slow-write', { ms: Math.round(t1 - t0), bytes: bytes.length });
      this.state.track(SELF, 'write_ms', t1 - t0, t0);
    }
    try {
      await this.sink.flush();
    } catch (e) {
      this.own(t1, 'flush-failed', { error: errorText(e) });
    }
    const t2 = clock.now();
    if (t2 - t1 > this.slowMs) {
      this.own(t1, 'slow-flush', { ms: Math.round(t2 - t1) });
      this.state.track(SELF, 'flush_ms', t2 - t1, t1);
    }
    const dropped = this.sink.droppedBytes ?? 0;
    if (dropped > this.lastDropped) {
      const cap = this.sink.capBytes;
      this.own(t2, 'dropped', { bytes: dropped - this.lastDropped, total_bytes: dropped, cap_mb: cap === undefined ? null : Math.round(cap / 1048576), why: 'the oldest part went to keep the cap' });
      this.lastDropped = dropped;
    }
  }
}
