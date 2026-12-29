// The debug log's recorder (docs/debug-log/plan.md): a no-op until `start`, which the visitor's click calls. While on
// it keeps the lines in memory and hands them to its sink in one batch every few seconds and at `stop`, timing each
// write and flush of its own and recording any over 20 ms in its own category (`log`), so it cannot hide a stall it
// causes. Probes (probes/) are started for the ticked categories only, and stopped at `stop`. One DebugLog is one
// session: after `stop` it does not start again (make a new one; probes can be handed to it again).
//
// G5: each batch goes to the sink with the time span of its lines, so a part knows its first and last line and a
// `dropped` line says which span of time the cap removed (`from`, `to`); every hour a `summary-hour` line and the
// summary so far as `# summary-hour: ` comment lines are written at once, so a crash (no `stop`) keeps the last hour's.
//
// G6b (format 2): with `trace` the SCPI trace comes as tuples from a `TraceBus` (bus.ts) through a `Trace2Writer`
// (trace2.ts: one line per exchange, repeats folded unless the mode is `every`), listened to only while the log is on,
// `scpi` is ticked and the mode writes a rolling trace. With `trace.sink` it goes to a file of its own (its own cap,
// its own header, made at its first line: a log without trace lines creates no trace file); every other line, and the
// `dropped`, `slow-write` and `write-failed` lines of both files, go to the events sink, which keeps them all run long.
// A trace batch that fills its part ends the fold's references in that part (`Trace2Writer.reset`), so each part
// reads on its own after the cap removed the one before.
//
// G7b (capture windows): with `captures` the log also keeps the trace's tuples in a capture engine's ring
// (capture.ts) while the SCPI trace is ticked and its mode is not `off` (captureLog.ts `capturesOn`), and every
// probe's line, ticked or not, is read as an observation for its trigger table (`observationOf`); the probes the
// triggers need run then even when their category is not ticked (`ProbeHost.watch`: their lines are seen, not
// written). The engine writes each capture as a file of its own through `captures.sink`; its `capture-begin`,
// `capture-end`, `capture-dropped`, `captures-limited`, `capture-failed` and `capture-slow` lines go to the events.

import { SELF, type CategoryId, type LineCategory } from './categories';
import { CaptureEngine, type CaptureInfo, type CaptureStats } from './capture';
import { CAPTURE_CATEGORIES, capturesOn, observationOf, type DebugCaptureOptions } from './captureLog';
import { TriggerTable } from './captureTriggers';
import type { CaptureConfig } from './settings';
import { DEFAULT_TRACE_MODE, traceRolls, type TraceBus, type TraceMode } from './bus';
import type { DebugClock } from './clock';
import { commentText, detailsText, field, headerText, type DetailValue, type Details } from './format';
import { ProbeHost, errorText } from './host';
import type { RelayBatch } from './relay';
import { storedSize, type DebugSink, type LineSpan } from './sink';
import { SummaryState, summaryLines, type DebugSummary, type TraceSummary } from './summary';
import { Trace2Writer, type Trace2Kind, type Trace2Options } from './trace2';
import type { TraceTuple } from './tuple';
import { LOCAL_ZONE, TimeWriter, clockLine, type TimeZone } from '../serial/logger/format';

/** The SCPI trace (G6b): where the tuples come from, where its lines go, and how they are written. */
export interface DebugTraceOptions {
  bus: TraceBus;
  /** A file of its own; absent, the trace lines go to the events' sink. */
  sink?: DebugSink;
  /** Default `folded` (the SCPI trace ticked as it was before G6b). */
  mode?: TraceMode;
  /** The writer's thresholds (trace2.ts: slowMs 60, maxFoldMs 5000, holdMs 10 000); `fold` follows the mode. */
  writer?: Omit<Trace2Options, 'fold'>;
  /** G7b: the capture windows (none: no captures). */
  captures?: DebugCaptureOptions;
}

export interface DebugLogOptions {
  /** The tool's name, for the file's first line: `Instrument control`. */
  tool: string;
  clock: DebugClock;
  /** The events (with no `trace.sink`, everything). */
  sink: DebugSink;
  /** G6b: the SCPI trace as tuples (none: the trace is whatever `scpi` lines probes write). */
  trace?: DebugTraceOptions;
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
  /** A `summary-hour` checkpoint this often (default an hour). */
  summaryMs?: number;
}

/** One file's numbers. */
export interface DebugFileStats {
  /** Bytes handed to the sink, and text not written yet. */
  bytes: number;
  pendingChars: number;
  /** What the sink keeps now in stored bytes (what its cap counts), in plain bytes (the chip's size, the text read
   * back), and the plain bytes it has dropped for the cap. */
  storedBytes: number;
  plainBytes: number;
  droppedBytes: number;
}

export interface DebugStats extends DebugFileStats {
  on: boolean;
  /** G6b: the trace file's, when it has a sink of its own (else null: its lines are in the numbers above). */
  trace: DebugFileStats | null;
}

export type DebugMeta = Readonly<Record<string, DetailValue>>;

const ENC = new TextEncoder();
const SOURCE = 'debuglog';

/** One file of the session: its sink, the lines waiting for it, their time span, and its counts. */
class Out {
  pending: string[] = [];
  chars = 0;
  /** Unix ms of the earliest and latest line waiting (Infinity and -Infinity when none). */
  first = Infinity;
  last = -Infinity;
  bytes = 0;
  failed = 0;
  lastDropped = 0;
  /** Parts of `sink.droppedParts` already said in a `dropped` line. */
  seenDropped = 0;
  /** Its header is written (the events' at start, the trace's at its first line). */
  begun = false;

  constructor(
    readonly sink: DebugSink,
    /** `events` or `trace` in a session of two files; undefined for a log of one. */
    readonly which: 'events' | 'trace' | undefined,
  ) {}

  /** What waits, as text with its span, and the waiting list emptied. */
  take(): { text: string; span: LineSpan | undefined } {
    const text = this.pending.join('');
    const span = this.first <= this.last ? { first: this.first, last: this.last } : undefined;
    this.pending = [];
    this.chars = 0;
    this.first = Infinity;
    this.last = -Infinity;
    return { text, span };
  }

  stats(): DebugFileStats {
    const stored = this.sink.storedBytes ?? this.bytes;
    return { bytes: this.bytes, pendingChars: this.chars, storedBytes: stored, plainBytes: this.sink.plainBytes ?? stored, droppedBytes: this.sink.droppedBytes ?? 0 };
  }
}

export class DebugLog extends ProbeHost {
  readonly tool: string;
  private readonly zone: TimeZone;
  private readonly flushMs: number;
  private readonly slowMs: number;
  private readonly pairMs: number;
  private readonly maxPending: number;
  private readonly summaryMs: number;
  private readonly times: TimeWriter;
  /** The events (everything, in a log of one file), and the trace's own file or null. */
  private readonly ev: Out;
  private readonly tr: Out | null;
  private readonly bus: TraceBus | null;
  private readonly writerOpts: Omit<Trace2Options, 'fold'>;
  private mode: TraceMode;
  private writer: Trace2Writer | null = null;
  private writerFold = true;
  private unlisten: (() => void) | null = null;
  /** G7b: the capture windows' options, engine (made at the first want) and the bus listener while captures run. */
  private readonly capOpts: DebugCaptureOptions | null;
  private engine: CaptureEngine | null = null;
  private capUnlisten: (() => void) | null = null;
  /** Counts of writers replaced by a change of mode. */
  private readonly oldCounts = { tuples: 0, lines: 0, folded: 0 };
  /** `roll()` asked the trace's file for a new part: done after its next batch. */
  private rollAsked = false;
  private meta: DebugMeta = {};
  private started = false;
  private offset = 0;
  /** G7b: the clock pairs' offsets from the monotonic time they were taken (the last few), so a capture's line,
   * formatted later from the ring, gets the PC's time it had when it happened (a clock jump inside a window). */
  private readonly offsets: { from: number; offset: number }[] = [];
  private from = 0;
  private to = 0;
  private hours = 0;
  private state = new SummaryState();
  private io: Promise<void> = Promise.resolve();
  private cancelFlush: (() => void) | null = null;
  private cancelPair: (() => void) | null = null;
  private cancelSoon: (() => void) | null = null;
  private cancelSummary: (() => void) | null = null;

  constructor(opts: DebugLogOptions) {
    super(opts.clock);
    this.tool = opts.tool;
    this.zone = opts.zone ?? LOCAL_ZONE;
    this.flushMs = opts.flushMs ?? 3000;
    this.slowMs = opts.slowMs ?? 20;
    this.pairMs = opts.pairMs ?? 3_600_000;
    this.maxPending = opts.maxPendingChars ?? 1 << 20;
    this.summaryMs = opts.summaryMs ?? 3_600_000;
    this.times = new TimeWriter('iso', this.zone);
    const tsink = opts.trace?.sink;
    this.ev = new Out(opts.sink, tsink === undefined ? undefined : 'events');
    this.tr = tsink === undefined ? null : new Out(tsink, 'trace');
    this.bus = opts.trace?.bus ?? null;
    this.mode = opts.trace?.mode ?? DEFAULT_TRACE_MODE;
    this.writerOpts = opts.trace?.writer ?? {};
    const co = opts.trace?.captures;
    this.capOpts = co === undefined ? null : { ...co };
  }

  /** Turns the log on with these categories (the visitor's click). False when it has run already. */
  start(categories: Iterable<CategoryId>, meta: DebugMeta = {}): boolean {
    if (this.started) return false;
    this.started = true;
    this.active = true;
    this.meta = meta;
    this.setCats(categories);
    const now = this.clock.now();
    const wall = this.clock.wall();
    this.from = now;
    this.offset = wall - now;
    this.offsets.push({ from: now, offset: this.offset });
    this.ev.pending.push(headerText(this.tool, { stamp: now, wall }, this.zone, this.categories(), meta, this.ev.which));
    this.ev.begun = true;
    const cap = this.ev.sink.capBytes;
    const d: Record<string, DetailValue> = { categories: this.categories().join(','), flush_s: this.flushMs / 1000, cap_mb: cap === undefined ? null : Math.round(cap / 1048576) };
    if (this.bus !== null) d.trace = this.mode;
    if (this.tr !== null) d.trace_cap_mb = this.tr.sink.capBytes === undefined ? null : Math.round(this.tr.sink.capBytes / 1048576);
    this.line(now, SOURCE, SELF, 'start', d);
    this.armFlush();
    this.armPair();
    this.armSummary();
    this.syncProbes();
    return true;
  }

  /** Stops the probes and the trace, writes the stop line and the summary, the last batches, and closes the sinks. */
  async stop(): Promise<void> {
    if (!this.active) return this.io;
    this.stopProbes();
    this.endTrace();
    await this.endCaptures();
    for (const c of [this.cancelFlush, this.cancelPair, this.cancelSoon, this.cancelSummary]) c?.();
    this.cancelFlush = this.cancelPair = this.cancelSoon = this.cancelSummary = null;
    const now = this.clock.now();
    let lines = 1;
    for (const k in this.state.lines) lines += this.state.lines[k as LineCategory] ?? 0;
    this.line(now, SOURCE, SELF, 'stop', { lines });
    // The trace's own last line (a comment): its file reads as finished also without the events'.
    if (this.tr !== null && this.tr.begun) this.tr.pending.push(commentText([`trace end: ${this.time(now)}; lines=${this.traceCounts().lines}`]));
    this.to = now;
    this.ev.pending.push(commentText(this.summaryLines()));
    this.active = false;
    for (let i = 0; i < 3 && (this.ev.pending.length > 0 || (this.tr !== null && this.tr.pending.length > 0)); i++) await this.flush();
    for (const o of this.tr === null ? [this.ev] : [this.tr, this.ev]) {
      try {
        await o.sink.close?.();
      } catch {
        // A sink that cannot close has written what it could; nothing is left to record it in.
      }
    }
  }

  line(t: number, source: string, category: LineCategory, kind: string, details?: Details): void {
    if (!this.active) return;
    if (this.capUnlisten !== null) this.see(t, source, category, kind, details);
    if (!this.cats.has(category)) return;
    const o = category === 'scpi' && this.tr !== null ? this.traceOut() : this.ev;
    this.push(o, t, source, kind, details === undefined ? '' : detailsText(details));
    this.state.countLine(category);
  }

  lag(source: string, lateMs: number, t: number): void {
    if (this.active && this.cats.has('lag')) this.state.lag(source, lateMs, t);
  }

  track(category: LineCategory, key: string, value: number, t: number): void {
    if (this.active && this.cats.has(category)) this.state.track(category, key, value, t);
  }

  clockPair(): void {
    if (!this.active) return;
    const now = this.clock.now();
    const wall = this.clock.wall();
    this.offset = wall - now;
    this.offsets.push({ from: now, offset: this.offset });
    if (this.offsets.length > 64) this.offsets.splice(0, 32);
    const text = clockLine('text', { stamp: now, wall }, this.zone);
    this.ev.pending.push(text);
    // The trace's times are read against the same pair: a reader of that file alone sees it too.
    if (this.tr !== null && this.tr.begun) this.tr.pending.push(text);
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

  // --- the SCPI trace (G6b) --------------------------------------------------------------------------------------

  /** The trace mode now. */
  get traceMode(): TraceMode {
    return this.mode;
  }

  /** Changes the trace mode (also while on: an events line says so, the trace file a comment line). */
  setTraceMode(mode: TraceMode): void {
    if (mode === this.mode) return;
    this.mode = mode;
    if (!this.active) return;
    const now = this.clock.now();
    this.line(now, SOURCE, SELF, 'trace-mode', { mode });
    if (this.tr !== null && this.tr.begun) this.tr.pending.push(commentText([`trace: mode=${mode} from ${this.time(now)}`]));
    this.syncProbes();
  }

  /** The trace writer's counts so far (tuples taken, lines written, repeats folded). */
  traceCounts(): { tuples: number; lines: number; folded: number } {
    const c = this.oldCounts;
    const w = this.writer?.counts;
    return w === undefined ? { ...c } : { tuples: c.tuples + w.tuples, lines: c.lines + w.lines, folded: c.folded + w.folded };
  }

  /** "Compress while logging" (Instrument control): each file's part closes, so it is compressed while the log goes
   * on. The events' at once; the trace's after its next batch, with the fold's references ended in it. */
  roll(): void {
    if (this.tr !== null) this.ev.sink.roll?.();
    this.rollAsked = true;
  }

  // --- the capture windows (G7b) --------------------------------------------------------------------------------

  /** Whether captures run now (on, `captures` given, the SCPI trace ticked and its mode not `off`). */
  get capturing(): boolean {
    return this.capUnlisten !== null;
  }

  /** The capture engine (made at the first time captures ran; null before): its `list`, `stats`, `stored`. */
  get captures(): CaptureEngine | null {
    return this.engine;
  }

  /** Mark now: the last 5 minutes as a capture of its own. Null while captures do not run. */
  mark(): Readonly<CaptureInfo> | null {
    const e = this.engine;
    if (e === null || this.capUnlisten === null) return null;
    const id = e.mark();
    if (id === null) return null;
    this.line(this.clock.now(), 'capture', SELF, 'mark', { id });
    return e.find(id);
  }

  /** G9a: the capture windows' settings changed (lib/debuglog/settings.ts `captureConfig`): the engine's now, or
   * those it is made with when captures first run. */
  configureCaptures(c: CaptureConfig): void {
    const o = this.capOpts;
    if (o === null) return;
    const { triggers, ...engine } = c;
    if (triggers !== undefined) o.triggers = triggers;
    o.engine = { ...o.engine, ...engine };
    this.engine?.configure(c);
  }

  /** The engine's counts (null before captures first ran). */
  captureStats(): CaptureStats | null {
    return this.engine === null ? null : this.engine.stats();
  }

  // --- reading -----------------------------------------------------------------------------------------------------

  /** Local ISO text of a monotonic time: the tool's own scale (`DebugClock.at`), or read against the last clock pair. */
  time(t: number): string {
    return this.times.write(this.wallAt(t), 0);
  }

  private wallAt(t: number): number {
    return this.clock.at !== undefined ? this.clock.at(t) : t + this.offset;
  }

  /** Writes what is waiting now (also used on pagehide, and by tests). */
  flush(): Promise<void> {
    this.io = this.io.then(() => this.write());
    return this.io;
  }

  summary(): DebugSummary {
    const ev = this.ev.stats();
    const s: DebugSummary = {
      tool: this.tool,
      on: this.categories(),
      from: this.from,
      to: this.active ? this.clock.now() : this.to,
      lines: { ...this.state.lines },
      bytes: ev.bytes,
      droppedBytes: ev.droppedBytes,
      keptBytes: ev.plainBytes,
      storedBytes: ev.storedBytes,
      failedBytes: this.ev.failed,
      lags: this.state.lags(),
      peaks: this.state.peaks(),
    };
    const ep = this.engine?.episodes?.checkpoint() ?? null;
    if (ep !== null) s.episode = ep;
    if (this.bus !== null) {
      const c = this.traceCounts();
      const t: TraceSummary = { mode: this.mode, tuples: c.tuples, lines: c.lines, folded: c.folded };
      if (this.tr !== null) {
        const st = this.tr.stats();
        Object.assign(t, { bytes: st.bytes, keptBytes: st.plainBytes, storedBytes: st.storedBytes, droppedBytes: st.droppedBytes, failedBytes: this.tr.failed });
      }
      s.trace = t;
    }
    return s;
  }

  /** The summary as text lines, for the page and Copy debug. */
  summaryLines(): string[] {
    return summaryLines(this.summary(), (t) => this.time(t));
  }

  stats(): DebugStats {
    return { on: this.active, ...this.ev.stats(), trace: this.tr === null ? null : this.tr.stats() };
  }

  // --- inside ------------------------------------------------------------------------------------------------------

  protected override syncProbes(): void {
    // The triggers' probes run while captures do (their lines seen, written only when ticked).
    const want = this.wantCaptures();
    this.watch.clear();
    if (want) for (const c of CAPTURE_CATEGORIES) this.watch.add(c);
    super.syncProbes();
    this.syncTrace();
    this.syncCaptures(want);
  }

  private wantCaptures(): boolean {
    return this.active && this.capOpts !== null && this.bus !== null && capturesOn(this.cats, this.mode);
  }

  /** G7b: the engine listens to the bus while captures run. It is made once and stays on until `stop` (open windows
   * close in their time after the trace goes off; nothing new comes). */
  private syncCaptures(want: boolean): void {
    const bus = this.bus;
    const o = this.capOpts;
    if (bus === null || o === null) return;
    if (want && this.capUnlisten === null) {
      if (this.engine === null) {
        this.engine = new CaptureEngine({
          ...o.engine, clock: this.clock, sink: o.sink, triggers: new TriggerTable(o.triggers ?? {}),
          events: (t, kind, d) => this.line(t, 'capture', SELF, kind, d),
          timeText: (t) => this.timeAt(t),
          header: (info) => this.captureHeader(info),
        });
      }
      this.engine.start();
      const e = this.engine;
      this.capUnlisten = bus.listen((u) => {
        e.push(u);
        if (u.kind === 'timeout') e.observe({ trigger: 'link-timeout', source: u.key, t: u.t, details: { command: u.cmd, ms: Math.round(u.ms) } });
      });
    } else if (!want && this.capUnlisten !== null) {
      this.capUnlisten();
      this.capUnlisten = null;
    }
  }

  private async endCaptures(): Promise<void> {
    this.capUnlisten?.();
    this.capUnlisten = null;
    const e = this.engine;
    if (e === null) return;
    await e.stop();
    const st = e.stats();
    this.line(this.clock.now(), 'capture', SELF, 'captures', {
      kept: st.captures, dropped: st.dropped, counted: st.counted, stored_bytes: st.storedBytes, dropped_bytes: st.droppedBytes, slices: st.slices, slice_max_ms: Math.round(st.sliceHoldMsMax * 10) / 10, slow_slices: st.slowSlices, overwritten: st.overwritten,
    });
  }

  /** A capture line's time: read against the clock pair in effect at `t` (the newest at or before it). */
  private timeAt(t: number): string {
    if (this.clock.at !== undefined) return this.time(t);
    const o = this.offsets;
    let off = this.offset;
    for (let i = o.length - 1; i >= 0; i--) {
      off = o[i].offset;
      if (o[i].from <= t) break;
    }
    return this.times.write(t + off, 0);
  }

  /** A line seen by the triggers (any category while captures run). */
  private see(t: number, source: string, category: LineCategory, kind: string, details: Details | undefined): void {
    const o = observationOf(t, source, category, kind, details);
    if (o !== null) this.engine?.observe(o);
  }

  /** A capture file's head: the tool's header (format, columns, clock pair, the log's meta) and what it holds. */
  private captureHeader(info: Readonly<CaptureInfo>): string {
    const now = this.clock.now();
    return headerText(this.tool, { stamp: now, wall: now + this.offset }, this.zone, ['scpi'], this.meta, 'capture') +
      commentText([`capture: ${info.name}; kind=${info.kind}; every exchange, one line each (format 2 without the fold), between capture-begin and capture-end`]);
  }

  /** The trace writer and the bus's listener follow `active`, the scpi tick and the mode. */
  private syncTrace(): void {
    const bus = this.bus;
    if (bus === null) return;
    const want = this.active && this.cats.has('scpi') && traceRolls(this.mode);
    const fold = this.mode !== 'every';
    if (this.writer !== null && (!want || this.writerFold !== fold)) this.retireWriter();
    if (want && this.writer === null) {
      this.writer = new Trace2Writer(this.emit, { ...this.writerOpts, fold });
      this.writerFold = fold;
    }
    if (want && this.unlisten === null) this.unlisten = bus.listen(this.onTuple);
    else if (!want && this.unlisten !== null) {
      this.unlisten();
      this.unlisten = null;
    }
  }

  private endTrace(): void {
    this.unlisten?.();
    this.unlisten = null;
    if (this.writer !== null) this.retireWriter();
  }

  /** Its open folds and held sends written, its counts kept. */
  private retireWriter(): void {
    const w = this.writer!;
    w.flush();
    this.oldCounts.tuples += w.counts.tuples;
    this.oldCounts.lines += w.counts.lines;
    this.oldCounts.folded += w.counts.folded;
    this.writer = null;
  }

  private readonly onTuple = (u: TraceTuple): void => {
    this.writer?.add(u);
  };

  /** A format-2 line of the writer (also its last ones after the scpi tick went: not gated by the category). */
  private readonly emit = (t: number, key: string, kind: Trace2Kind, details: string): void => {
    this.push(this.traceOut(), t, key, kind, details);
    this.state.countLine('scpi');
  };

  /** Where trace lines go: the trace's file (its header first, at its first line) or the events'. */
  private traceOut(): Out {
    const o = this.tr;
    if (o === null) return this.ev;
    if (!o.begun) {
      o.begun = true;
      const now = this.clock.now();
      const w = this.writerOpts;
      o.pending.push(
        headerText(this.tool, { stamp: now, wall: now + this.offset }, this.zone, ['scpi'], this.meta, 'trace') +
          commentText([`trace: mode=${this.mode}; slow_ms=${w.slowMs ?? 60}; fold_ms=${w.maxFoldMs ?? 5000}; status_fold_ms=${w.statusFoldMs ?? 60_000}; lines as docs/debug-log/notes-G6a.md`]),
      );
    }
    return o;
  }

  private push(o: Out, t: number, source: string, kind: string, details: string): void {
    const text = `${this.time(t)}\t${field(source)}\t${field(kind)}\t${details}\n`;
    const wall = this.wallAt(t);
    if (wall < o.first) o.first = wall;
    if (wall > o.last) o.last = wall;
    o.pending.push(text);
    o.chars += text.length;
    if (o.chars > this.maxPending && this.cancelSoon === null && this.active) {
      this.cancelSoon = this.clock.timer(0, () => {
        this.cancelSoon = null;
        void this.flush();
      });
    }
  }

  /** A line of the log's own (always in the events), written even while stopping. */
  private own(t: number, kind: string, details: Details): void {
    if (this.capUnlisten !== null) this.see(t, SOURCE, SELF, kind, details);
    this.push(this.ev, t, SOURCE, kind, detailsText(details));
    this.state.countLine(SELF);
  }

  private armFlush(): void {
    this.cancelFlush = this.clock.timer(this.flushMs, () => {
      this.cancelFlush = null;
      if (!this.active) return;
      this.writer?.tick(this.clock.now());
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

  /** G5: the summary so far as an `summary-hour` line and `# summary-hour: ` comment lines, written at once. */
  private armSummary(): void {
    this.cancelSummary = this.clock.timer(this.summaryMs, () => {
      this.cancelSummary = null;
      if (!this.active) return;
      this.checkpoint();
      this.armSummary();
    });
  }

  private checkpoint(): void {
    const now = this.clock.now();
    const d: Record<string, DetailValue> = { n: ++this.hours, since_s: Math.round((now - this.from) / 1000) };
    // G8b (BL586): an open long episode, so a load after a crash can close it (lib/debuglog/episodeCut.ts).
    const ep = this.engine?.episodes?.checkpoint() ?? null;
    if (ep !== null) Object.assign(d, { episode: ep.episode, episode_since: this.time(ep.since), episode_faults: ep.faults, episode_captures: ep.captures, episode_samples: ep.samples });
    this.own(now, 'summary-hour', d);
    const s = this.summary();
    s.to = now;
    this.ev.pending.push(commentText(summaryLines(s, (t) => this.time(t)).map((l) => `summary-hour: ${l}`)));
    void this.flush();
  }

  /** The trace's batch first, so its `dropped` and slow lines go with the events' batch after it. */
  private async write(): Promise<void> {
    if (this.tr !== null) await this.writeOut(this.tr);
    await this.writeOut(this.ev);
  }

  private async writeOut(o: Out): Promise<void> {
    if (o.pending.length === 0) return;
    let { text, span } = o.take();
    let bytes = ENC.encode(text);
    let roll = false;
    // The file the trace lines are in: when this batch fills its part (or a roll was asked), the writer's open folds
    // are written into it and its references end, so the next part begins with whole lines.
    if (o === (this.tr ?? this.ev) && (this.rollAsked || o.sink.fills?.(bytes.length) === true)) {
      roll = this.rollAsked;
      this.rollAsked = false;
      if (this.writer !== null) {
        this.writer.reset();
        if (o.pending.length > 0) {
          const more = o.take();
          text += more.text;
          bytes = ENC.encode(text);
          if (more.span !== undefined) span = span === undefined ? more.span : { first: Math.min(span.first, more.span.first), last: Math.max(span.last, more.span.last) };
        }
      }
    }
    const file = o.which;
    const clock = this.clock;
    const t0 = clock.now();
    try {
      await o.sink.write(bytes, span);
    } catch (e) {
      o.failed += bytes.length;
      this.own(t0, 'write-failed', file === undefined ? { bytes: bytes.length, error: errorText(e) } : { file, bytes: bytes.length, error: errorText(e) });
      return;
    }
    if (roll) o.sink.roll?.();
    const t1 = clock.now();
    o.bytes += bytes.length;
    if (t1 - t0 > this.slowMs) {
      this.own(t0, 'slow-write', file === undefined ? { ms: Math.round(t1 - t0), bytes: bytes.length } : { file, ms: Math.round(t1 - t0), bytes: bytes.length });
      this.state.track(SELF, 'write_ms', t1 - t0, t0);
    }
    try {
      await o.sink.flush();
    } catch (e) {
      this.own(t1, 'flush-failed', file === undefined ? { error: errorText(e) } : { file, error: errorText(e) });
    }
    const t2 = clock.now();
    if (t2 - t1 > this.slowMs) {
      this.own(t1, 'slow-flush', file === undefined ? { ms: Math.round(t2 - t1) } : { file, ms: Math.round(t2 - t1) });
      this.state.track(SELF, 'flush_ms', t2 - t1, t1);
    }
    const dropped = o.sink.droppedBytes ?? 0;
    if (dropped > o.lastDropped) this.dropped(t2, o, dropped);
  }

  /** The `dropped` line (always in the events): the plain bytes the cap removed since the last one, and (a sink of
   * parts) what they took on disk, how many parts, the time span of their lines, and where the kept lines after the
   * first part now begin. `file` names the file in a session of two. */
  private dropped(t: number, o: Out, total: number): void {
    const cap = o.sink.capBytes;
    const d: Record<string, DetailValue> = {};
    if (o.which !== undefined) d.file = o.which;
    d.bytes = total - o.lastDropped;
    const parts = o.sink.droppedParts;
    if (parts !== undefined && parts.length > o.seenDropped) {
      let stored = 0;
      let first = Infinity;
      let last = -Infinity;
      for (let i = o.seenDropped; i < parts.length; i++) {
        const p = parts[i];
        stored += storedSize(p);
        if (p.first !== null && p.first < first) first = p.first;
        if (p.last !== null && p.last > last) last = p.last;
      }
      d.stored_bytes = stored;
      d.parts = parts.length - o.seenDropped;
      if (first <= last) {
        d.from = this.times.write(first, 0);
        d.to = this.times.write(last, 0);
        d.span_s = Math.round((last - first) / 1000);
      }
      o.seenDropped = parts.length;
    }
    d.total_bytes = total;
    // Parts go oldest first, so all that was dropped is one span from the first dropped part's first line to `to`.
    const t0 = parts !== undefined && parts.length > 0 ? parts[0].first : null;
    if (t0 !== null && d.to !== undefined) d.total_from = this.times.write(t0, 0);
    d.cap_mb = cap === undefined ? null : Math.round(cap / 1048576);
    d.why = 'the oldest part went to keep the cap, counted in stored bytes';
    this.own(t, 'dropped', d);
    o.lastDropped = total;
  }
}
