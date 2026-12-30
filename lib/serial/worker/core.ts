// The serial monitor's worker core (S4b, architecture §1): per source, chunks → S2's splitter (decode, lines, ANSI) →
// the line store → S3's LoggerSet → S3b's journal and disk copy; find and filter in slices (queries.ts); and at most
// one batch per frame to the page with the new rows, counters, the open line, logger states, values, storage events
// and query results, posted only after the page acked the one before (D60, D61). The same class runs on the page when
// no worker can be made (client.ts); there the journal cannot open (no sync access handles) and loggers only feed the
// values until S5e's download path (D64).

import { LineStore, GAP, NOTE, SENT } from '../store';
import { LineSplitter } from '../lines';
import { LoggerSet, type Logger } from '../../logging/logger';
import { DeviceTimeRule } from '../../logging/deviceTime';
// V1a (D532): the captures' modifiers run here, in the worker (registered with capture.ts when this loads).
import '../../logging/mods';
import type { LogSink } from '../../logging/sink';
import { Journal, type Dest, type JournalEntry } from '../../logging/journal';
import { DiskCopy } from '../../logging/copy';
import { asDir, serialRoot, type DirLike } from '../../logging/files';
import { PortManager, type SerialLike } from '../ports';
import { DeviceSource, PortSource, stamp, type Source } from './sources';
import { FileSource } from './fileSource';
import { PauseGate } from './pause';
import { Queries } from './queries';
import { packRows } from './rows';
import { Repeats, type RepeatEnd, type RepeatInfo } from './repeats';
import { waitUntil } from '../pacing';
import {
  FRAME_MS, PROTOCOL, TAIL_ROWS, WORKER_MARKER, errorOf, rowBuffers,
  type Batch, type Command, type LoggerInfo, type SourceBatch, type SourceCounters, type SourceEvent, type SourceOptions,
  type ReopenKind, type SourceSpec, type SourceState, type StorageEvent, type ValueInfo, type WorkerEvent, type WorkerStats,
} from './protocol';

export interface CoreEnv {
  post(msg: WorkerEvent, transfer?: Transferable[]): void;
  /** `navigator.serial` of this context, or null. */
  serial: SerialLike | null;
  local: boolean;
  /** The journal's root (default OPFS `serial/`). */
  root?: () => Promise<DirLike>;
}

const DISCARD: LogSink = { open() {}, write() {}, close() {} };
const encoder = new TextEncoder();
const decoder = new TextDecoder();
/** Why a source's repeats end, by its new state (D110). */
const REPEAT_END: Record<'closed' | 'waiting' | 'ask' | 'failed', RepeatEnd> = { closed: 'closed', waiting: 'lost', ask: 'lost', failed: 'failed' };
/** Chromium runs timers shorter than this at high resolution; a longer one can wake a Windows timer tick (15.6 ms) late. */
const HIGH_RES_MS = 15;

/**
 * A repeat's wait (D110). Measured in Edge's worker: timers of 28–38 ms woke up to 12.6 ms late, 8 ms ones within
 * 0.2 ms. So a long wait sleeps in low-resolution timers until 30 ms before the deadline (a late one still leaves
 * ≥ 14 ms; `alive` is looked at least every second), then one high-resolution timer to HIGH_RES_MS before it, then
 * the port layer's fine wait (D51: a short timer and message-task polling).
 */
async function repeatWait(deadline: number, alive: () => boolean): Promise<void> {
  for (let left = deadline - now(); left > HIGH_RES_MS && alive(); left = deadline - now()) {
    const ms = left > 2 * HIGH_RES_MS ? Math.min(left - 2 * HIGH_RES_MS, 1000) : left - HIGH_RES_MS;
    await new Promise<void>((r) => setTimeout(r, ms));
  }
  await waitUntil(deadline, now, alive);
}
const now = (): number => performance.now();

function zeroCounters(): SourceCounters {
  return { rxBytes: 0, txBytes: 0, lastRx: 0, lastTx: 0, breaks: 0, framing: 0, parity: 0, overruns: 0, unknown: 0, losses: 0, reconnects: 0, rxChunks: 0, queued: 0, dtr: false, rts: false, brk: false, marks: 0, badBytes: 0, escapes: 0, clears: 0, lineEnd: null, storeBytes: 0, paused: 0, dropped: 0 };
}

class Src {
  source: Source | null = null;
  /** The page has lines below this. */
  sent = 0;
  stylesSent = 1;
  partialKey = '';
  partialDirty = false;
  state: SourceState = { kind: 'closed' };
  stateDirty = false;
  events: SourceEvent[] = [];
  pauseTimer: ReturnType<typeof setTimeout> | null = null;
  pauseAt = Infinity;
  devRule = false;
  lastChunk = 0;
  /** U4a (D440): the visitor's Pause of this source. */
  readonly gate = new PauseGate();
  readonly counters = zeroCounters();

  constructor(readonly id: string, readonly store: LineStore, readonly sp: LineSplitter, public spec: SourceSpec) {}
}

export class SerialCore {
  private readonly sources = new Map<string, Src>();
  private set = new LoggerSet({ sink: DISCARD });
  private readonly loggers = new Map<number, Logger>();
  private readonly keys = new Map<Logger, number>();
  /** S5e1: each logger's destination by its LoggerSet id (the journal's destOf). */
  private readonly dests = new Map<number, Dest>();
  private adding: Dest | undefined = undefined;
  private readonly valueTimes = new Map<number, number>();
  private journal: Journal | null = null;
  private copy: DiskCopy | null = null;
  private ports: PortManager | null = null;
  private readonly queries: Queries;
  private started = false;
  private readonly waiting: Command[] = [];

  private readonly dirty = new Set<Src>();
  private loggersDirty = false;
  private other = false;
  private storage: StorageEvent[] = [];
  private readonly progress = new Map<string, StorageEvent>();
  private awaiting = false;
  private batchTimer: ReturnType<typeof setTimeout> | null = null;
  private lastPost = -Infinity;
  private frameMs = FRAME_MS;
  private cpuFactor = 1;
  private seq = 0;
  private busy = 0;
  private logTimer: ReturnType<typeof setTimeout> | null = null;
  private logAt = Infinity;
  private readonly st = { chunks: 0, chunkMax: 0, chunkGapMax: 0, batches: 0 };
  /** D110: repeating sends, timed here; their changes ride in the next batch. */
  private readonly repeats: Repeats;
  private readonly repeatChanges = new Map<string, RepeatInfo>();

  constructor(private readonly env: CoreEnv) {
    this.queries = new Queries(() => {
      this.other = true;
      this.schedule();
    });
    this.repeats = new Repeats({
      now,
      wait: repeatWait,
      send: (id, data, echo) => this.sendBytes(this.src(id), data, echo, null),
      changed: (info) => {
        this.repeatChanges.set(info.id, info);
        this.other = true;
        this.schedule();
      },
      why: (id) => {
        const k = this.sources.get(id)?.state.kind;
        return k === 'closed' ? 'closed' : k === 'waiting' || k === 'ask' ? 'lost' : null;
      },
    });
  }

  // --- commands ------------------------------------------------------------------------------------------------------

  handle(cmd: Command): void {
    if (cmd.type === 'ping') return this.env.post({ type: 'pong', n: cmd.n, at: stamp() });
    if (cmd.type === 'ack') {
      if (cmd.seq === this.seq) this.awaiting = false;
      this.schedule();
      return;
    }
    if (cmd.type === 'init') {
      void this.init(cmd);
      return;
    }
    if (!this.started) {
      this.waiting.push(cmd);
      return;
    }
    try {
      this.run(cmd);
    } catch (e) {
      if ('req' in cmd) this.fail(cmd.req, e);
    }
  }

  private async init(cmd: Extract<Command, { type: 'init' }>): Promise<void> {
    let storage: string | null = null;
    if (cmd.journal) {
      try {
        const j = await Journal.start(await (this.env.root ?? serialRoot)(), { dest: cmd.dest });
        j.listen((e) => this.storageEvent(e as StorageEvent));
        j.destOf = (f) => this.dests.get(f.loggerId) ?? this.adding;
        this.journal = j;
      } catch (e) {
        storage = errorOf(e).message;
      }
    } else storage = 'off';
    this.set = new LoggerSet({ sink: this.journal ?? DISCARD });
    if (cmd.frameMs) this.frame(cmd.frameMs);
    if (cmd.cpuFactor && cmd.cpuFactor > 1) this.cpuFactor = Math.min(16, cmd.cpuFactor);
    if (this.env.serial) {
      try {
        this.ports = new PortManager(this.env.serial);
        await this.ports.prime();
      } catch {
        this.ports = null;
      }
    }
    this.started = true;
    this.env.post({ type: 'ready', v: PROTOCOL, marker: WORKER_MARKER, session: this.journal?.session ?? null, storage, local: this.env.local });
    for (const c of this.waiting.splice(0)) this.handle(c);
  }

  private reply(req: number, value?: unknown, transfer?: Transferable[]): void {
    this.env.post({ type: 'reply', req, ok: true, value }, transfer);
  }

  private fail(req: number, e: unknown): void {
    this.env.post({ type: 'reply', req, ok: false, ...errorOf(e) });
  }

  private src(id: string): Src {
    const s = this.sources.get(id);
    if (!s) throw new Error(`There is no source “${id}”.`);
    return s;
  }

  private live(id: string): Source {
    const s = this.src(id).source;
    if (!s) throw new Error('The source is not open.');
    return s;
  }

  private logger(key: number): Logger {
    const lg = this.loggers.get(key);
    if (!lg) throw new Error(`There is no logger ${key}.`);
    return lg;
  }

  private run(cmd: Command): void {
    switch (cmd.type) {
      case 'open':
        void this.open(cmd).then(() => this.reply(cmd.req), (e) => this.fail(cmd.req, e));
        return;
      case 'close':
        void this.close(this.src(cmd.id)).then(() => this.reply(cmd.req), (e) => this.fail(cmd.req, e));
        return;
      case 'remove': {
        const s = this.sources.get(cmd.id);
        if (s && s.state.kind === 'closed') {
          this.repeats.endSource(cmd.id, 'closed');
          this.sources.delete(cmd.id);
          this.queries.removeSource(cmd.id);
          this.dirty.delete(s);
        }
        return;
      }
      case 'reopen':
        void this.reopen(cmd).then((v) => this.reply(cmd.req, v), (e) => this.fail(cmd.req, e));
        return;
      case 'rescan':
        void this.live(cmd.id).rescan().then(() => this.reply(cmd.req), (e) => this.fail(cmd.req, e));
        return;
      case 'retune':
        return this.reply(cmd.req, this.sources.get(cmd.id)?.source?.retune?.(cmd.spec) ?? false);
      case 'break': {
        // D124: break on and break off each ride the next batch (counters.brk), even on a silent source.
        const s = this.src(cmd.id);
        const done = () => this.touchKept(s);
        void this.live(cmd.id)
          .sendBreak(cmd.ms ?? 250, done)
          .finally(done)
          .then(() => this.reply(cmd.req), (e) => this.fail(cmd.req, e));
        return;
      }
      case 'clearQueue':
        this.sources.get(cmd.id)?.source?.clearQueue();
        return;
      case 'choose': {
        const s = this.src(cmd.id);
        if (!s.source) throw new Error('The source is not open.');
        void s.source.choose(cmd.index).then(() => this.reply(cmd.req), (e) => this.fail(cmd.req, e));
        return;
      }
      case 'send':
        void this.send(cmd).then(() => this.reply(cmd.req), (e) => this.fail(cmd.req, e));
        return;
      case 'repeat': {
        const s = this.src(cmd.source);
        if (!s.source || s.state.kind !== 'open') throw new Error('The source is not open.');
        const data = typeof cmd.data === 'string' ? encoder.encode(cmd.data) : cmd.data;
        this.repeats.start({ id: cmd.id, source: cmd.source, data, every: cmd.every, count: cmd.count, echo: cmd.echo !== false });
        return this.reply(cmd.req);
      }
      case 'stopRepeat':
        this.repeats.stop(cmd.id);
        return;
      case 'signals': {
        const s = this.src(cmd.id);
        if (!s.source) throw new Error('The source is not open.');
        // D124: the new DTR/RTS state rides the next batch, even on a silent source (the lab board stops with DTR off).
        void s.source
          .signals(cmd)
          .finally(() => this.touchKept(s))
          .then(() => this.reply(cmd.req), (e) => this.fail(cmd.req, e));
        return;
      }
      case 'pause':
        this.pause(this.src(cmd.id), cmd.on, cmd.note);
        return;
      case 'options':
        this.options(this.src(cmd.id), cmd.options);
        return;
      case 'clear': {
        const s = this.src(cmd.id);
        s.store.clear();
        this.touch(s);
        return;
      }
      case 'flag': {
        const st = this.src(cmd.id).store;
        if (cmd.n >= st.first && cmd.n < st.end) st.setFlags(cmd.n, cmd.mask, cmd.on);
        return;
      }
      case 'note':
        this.append(this.src(cmd.id), cmd.text, stamp(), NOTE | (cmd.flags ?? 0));
        return;
      case 'rows': {
        const s = this.src(cmd.id);
        const st = s.store;
        const rows = cmd.to > Math.max(cmd.from, st.first) ? packRows(st, cmd.from, Math.min(cmd.to, s.sent)) : null;
        const tr: Transferable[] = [];
        if (rows) rowBuffers(rows, tr);
        this.env.post({ type: 'rows', req: cmd.req, id: cmd.id, rows, first: st.first, end: s.sent }, tr);
        return;
      }
      case 'logger':
        return this.loggerOp(cmd);
      case 'find':
        this.queries.find(cmd.qid, cmd.id, this.src(cmd.id).store, cmd.query);
        return;
      case 'filter':
        this.queries.filter(cmd.qid, cmd.id, this.src(cmd.id).store, cmd.filters, cmd.from);
        return;
      case 'unquery':
        this.queries.remove(cmd.qid);
        return;
      case 'nearest':
        return this.reply(cmd.req, this.queries.nearest(cmd.qid, cmd.from, cmd.dir));
      case 'folder':
        return this.folder(cmd.req, cmd.handle);
      case 'folderResume':
        if (!this.copy) throw new Error('No folder is set.');
        void this.copy.resume().then(() => this.reply(cmd.req), (e) => this.fail(cmd.req, e));
        return;
      case 'dest':
        if (this.journal) this.journal.dest = cmd.dest;
        return;
      case 'loggerDest':
        return this.loggerDest(cmd.key, cmd.dest);
      case 'entry':
        void this.entryOp(cmd).then((v) => this.reply(cmd.req, v), (e) => this.fail(cmd.req, e));
        return;
      case 'frame':
        return this.frame(cmd.ms);
      case 'stats':
        return this.reply(cmd.req, this.stats());
      case 'dispose':
        void this.dispose().then(() => this.reply(cmd.req), (e) => this.fail(cmd.req, e));
        return;
    }
  }

  private frame(ms: number): void {
    if (ms > 0 && ms < 1000) this.frameMs = Math.min(50, Math.max(6, ms * 0.9));
  }

  // --- sources -------------------------------------------------------------------------------------------------------

  /** The source's store (kept from an earlier open: a reopen goes on with its lines), its host and its Source. */
  private prepare(id: string, spec: SourceSpec, options?: SourceOptions, restarted?: number): { s: Src; source: Source; fail: (e: unknown) => void } {
    let s = this.sources.get(id);
    if (s && s.state.kind !== 'closed' && s.state.kind !== 'failed') throw Object.assign(new Error('The source is open.'), { name: 'InvalidStateError' });
    if (!s) {
      const store = new LineStore(options?.limits ?? {});
      s = new Src(id, store, new LineSplitter(store, options?.line ?? {}), spec);
      this.sources.set(id, s);
    } else s.spec = spec;
    if (options) this.options(s, options);
    if (restarted !== undefined) {
      const secs = (restarted / 1000).toFixed(1);
      this.append(s, `No lines were read for ${secs} s: the worker stopped answering and was restarted.`, stamp(), NOTE | GAP);
    }
    const src = s;
    const host = {
      chunk: (bytes: Uint8Array, t: number) => this.chunk(src, bytes, t),
      event: (e: SourceEvent) => this.event(src, e),
      state: (st: SourceState) => {
        src.state = st;
        src.stateDirty = true;
        // D110: a repeat ends with its source's open state and never resumes by itself.
        if (st.kind !== 'open' && st.kind !== 'opening' && this.repeats.size) this.repeats.endSource(src.id, REPEAT_END[st.kind]);
        if (st.kind === 'closed' || st.kind === 'waiting') this.flushLine(src);
        this.touch(src);
      },
    };
    let source: Source;
    if (spec.kind === 'device') source = new DeviceSource(spec, host);
    else if (spec.kind === 'file') source = new FileSource(spec, host);
    else {
      if (!this.ports) throw Object.assign(new Error('Web Serial is not available here.'), { name: 'NotSupportedError' });
      source = new PortSource(spec, this.ports, host);
    }
    s.source = source;
    return {
      s, source, fail: (e) => {
        src.source = null;
        host.state({ kind: 'failed', ...errorOf(e) });
      },
    };
  }

  private async open(cmd: Extract<Command, { type: 'open' }>): Promise<void> {
    const { source, fail } = this.prepare(cmd.id, cmd.spec, cmd.options, cmd.restarted);
    try {
      await source.start();
    } catch (e) {
      fail(e);
      throw e;
    }
  }

  /** D27, D55: S4a's PortManager.reopen over the page's saved ports, each as a source of its own. */
  private async reopen(cmd: Extract<Command, { type: 'reopen' }>): Promise<ReopenKind[]> {
    if (!this.ports) throw Object.assign(new Error('Web Serial is not available here.'), { name: 'NotSupportedError' });
    const made = cmd.entries.map((e) => ({ e, ...this.prepare(e.id, e.spec, e.options) }));
    const results = await this.ports.reopen(made.map(({ e, source }) => ({
      ids: { usbVendorId: e.spec.usbVendorId, usbProductId: e.spec.usbProductId }, sameAs: e.sameAs, options: (source as PortSource).options(),
    })));
    return results.map((r, i) => {
      const { s, source, fail } = made[i];
      if (r.kind === 'open' || r.kind === 'ask') {
        (source as PortSource).adopt(r);
        return r.kind;
      }
      if (r.kind === 'failed') fail(r.error);
      else {
        s.source = null;
        s.state = { kind: 'closed' };
        s.stateDirty = true;
        this.touch(s);
      }
      return r.kind;
    });
  }

  private async close(s: Src): Promise<void> {
    const source = s.source;
    s.source = null;
    if (source) await source.close();
    this.flushLine(s);
  }

  private options(s: Src, o: SourceOptions): void {
    if (o.line) s.sp.setOptions(o.line);
    if (o.limits) s.store.setLimits(o.limits);
    if (o.deviceTime !== undefined) {
      this.set.deviceTime(s.id, o.deviceTime ? new DeviceTimeRule(o.deviceTime) : null);
      s.devRule = !!o.deviceTime;
    }
    if (o.name !== undefined) this.set.sourceName(s.id, o.name || null);
    this.touch(s);
  }

  private send(cmd: Extract<Command, { type: 'send' }>): Promise<void> {
    const text = typeof cmd.data === 'string' ? cmd.data : null;
    return this.sendBytes(this.src(cmd.id), text !== null ? encoder.encode(text) : (cmd.data as Uint8Array), !!cmd.echo, text);
  }

  /** One write on a source (the send bar, a repeat): the echo line, the loggers' copy, then the port's queue. */
  private async sendBytes(s: Src, bytes: Uint8Array, echo: boolean, text: string | null): Promise<void> {
    if (!s.source) throw new Error('The source is not open.');
    const t = stamp();
    if (echo) this.append(s, (text ?? decoder.decode(bytes)).replace(/\r?\n$|\r$/, ''), t, SENT);
    if (this.set.loggers.length) this.set.bytes(bytes, t, s.id, true);
    await s.source.send(bytes);
  }

  private append(s: Src, text: string, t: number, flags: number): void {
    const n0 = s.store.end;
    s.store.appendText(text, t, flags);
    this.newLines(s, n0);
    this.touch(s);
  }

  /** Closes the open line (close, unplug). */
  private flushLine(s: Src): void {
    const n0 = s.store.end;
    s.sp.flush();
    this.newLines(s, n0);
    s.partialDirty = true;
  }

  private event(s: Src, e: SourceEvent): void {
    if (e.type === 'error') {
      if (e.kind === 'BufferOverrunError') s.sp.markGap();
      else s.sp.markError();
    } else if (e.type === 'gap') s.sp.markGap();
    else if (e.type === 'lost') this.flushLine(s);
    s.events.push(e);
    this.touch(s);
  }

  /**
   * U4a (R20, D440, D441): Pause stops taking the source's bytes and Resume takes them again; the port is read all the
   * while. The open line ends at Pause; a note marks each (the page's words, `note`), the one at Resume with a gap
   * before it, so the terminal shows the hairline and a text log has both lines. Loggers stay as they are and get
   * nothing until Resume (the page shows them waiting).
   */
  private pause(s: Src, on: boolean, note?: string): void {
    const g = s.gate;
    const t = stamp();
    if (on) {
      if (!g.pause(t)) return;
      this.flushLine(s);
      this.append(s, note ?? 'Paused: what the port sends is dropped until Resume.', t, NOTE);
    } else {
      const ms = g.resume(t, s.sp.options.pauseMs);
      if (ms < 0) return;
      this.flushLine(s);
      const text = (note ?? 'Resumed after {s} s; {bytes} bytes sent while paused were dropped.').replace('{s}', (ms / 1000).toFixed(1)).replace('{bytes}', String(g.dropped));
      this.append(s, text, t, NOTE | GAP);
    }
    s.events.push({ type: 'pause', on, t, dropped: g.dropped });
    this.touch(s);
  }

  /** The hot path: one chunk of one source. */
  private chunk(s: Src, bytes: Uint8Array, t: number): void {
    if (s.gate.busy) {
      const b = s.gate.take(bytes, t);
      if (b === null || b.length === 0) {
        this.touch(s);
        return;
      }
      bytes = b;
    }
    const t0 = now();
    try {
      if (this.set.loggers.length) this.set.bytes(bytes, t, s.id);
      const n0 = s.store.end;
      s.sp.push(bytes, t);
      this.newLines(s, n0);
      s.partialDirty = true;
      this.armPause(s);
    } catch (e) {
      s.events.push({ type: 'error', kind: 'internal', t, message: errorOf(e).message });
    }
    let dt = now() - t0;
    if (this.cpuFactor > 1) {
      const until = t0 + dt * this.cpuFactor;
      while (now() < until);
      dt = now() - t0;
    }
    const st = this.st;
    st.chunks++;
    if (dt > st.chunkMax) st.chunkMax = dt;
    if (s.lastChunk && t - s.lastChunk > st.chunkGapMax) st.chunkGapMax = t - s.lastChunk;
    s.lastChunk = t;
    this.busy += dt;
    this.touch(s);
  }

  private newLines(s: Src, n0: number): void {
    const end = s.store.end;
    if (end <= n0) return;
    if (this.set.loggers.length || s.devRule) {
      this.set.lines(s.store, n0, end, s.id);
      this.loggersDirty = true;
      this.armLoggers();
    }
    this.queries.grew(s.id);
  }

  /** One timer per source for S2's pause (D15); it may fire early and re-arm. */
  private armPause(s: Src): void {
    const due = s.sp.pauseDue();
    if (due === Infinity) {
      if (s.pauseTimer !== null) clearTimeout(s.pauseTimer);
      s.pauseTimer = null;
      s.pauseAt = Infinity;
      return;
    }
    if (s.pauseTimer !== null && due >= s.pauseAt) return;
    if (s.pauseTimer !== null) clearTimeout(s.pauseTimer);
    s.pauseAt = due;
    s.pauseTimer = setTimeout(() => {
      s.pauseTimer = null;
      s.pauseAt = Infinity;
      const t = stamp();
      if (s.sp.pauseDue() <= t) {
        const n0 = s.store.end;
        if (s.sp.idle(t)) {
          this.newLines(s, n0);
          s.partialDirty = true;
          this.touch(s);
        }
      }
      this.armPause(s);
    }, Math.max(0, due - stamp()));
  }

  /** One timer for the loggers' timed starts, stops and rotations; looked at again every hour, by the PC's clock then. */
  private armLoggers(): void {
    const due = this.set.nextDue();
    if (due === Infinity || (this.logTimer !== null && due >= this.logAt)) return;
    if (this.logTimer !== null) clearTimeout(this.logTimer);
    this.logAt = due;
    this.logTimer = setTimeout(() => {
      this.logTimer = null;
      this.logAt = Infinity;
      this.set.tick(stamp());
      this.loggersDirty = true;
      this.schedule();
      this.armLoggers();
    }, Math.max(0, Math.min(due - stamp(), 3_600_000)));
  }

  // --- loggers and storage -----------------------------------------------------------------------------------------------

  private loggerOp(cmd: Extract<Command, { type: 'logger' }>): void {
    if (cmd.op === 'add') {
      if (this.loggers.has(cmd.key)) throw new Error(`Logger ${cmd.key} exists.`);
      // A logger that starts at once opens its file inside add(), before its id is known: destOf reads `adding`.
      this.adding = cmd.dest;
      let lg: Logger;
      try {
        lg = this.set.add(cmd.spec);
      } finally {
        this.adding = undefined;
      }
      this.loggers.set(cmd.key, lg);
      this.keys.set(lg, cmd.key);
      if (cmd.dest) this.dests.set(lg.id, cmd.dest);
      if (cmd.held && lg.state === 'running') lg.hold({ kind: 'restart', ms: cmd.held });
    } else {
      const lg = this.logger(cmd.key);
      if (cmd.op === 'remove') {
        this.set.remove(lg, cmd.reason);
        this.dests.delete(lg.id);
        this.loggers.delete(cmd.key);
        this.keys.delete(lg);
        this.valueTimes.delete(cmd.key);
      } else if (cmd.op === 'arm') lg.arm();
      else if (cmd.op === 'start') lg.startNow();
      else if (cmd.op === 'stop') lg.stopNow();
      else lg.resume();
    }
    this.armLoggers();
    this.loggersDirty = true;
    this.schedule();
    this.reply(cmd.req);
  }

  /** S5e1: a logger's destination; its open file follows unless it already has parts in the folder (it is finished
   * there, so no parts folder is left behind). */
  private loggerDest(key: number, dest: Dest): void {
    const lg = this.logger(key);
    this.dests.set(lg.id, dest);
    const j = this.journal;
    if (!j) return;
    for (const e of j.entries) {
      if (e.loggerId !== lg.id || e.state !== 'open' || e.dest === dest) continue;
      if (e.dest === 'folder' && e.parts > 0) continue;
      j.setDest(e, dest);
    }
    if (dest === 'folder') void this.copy?.copyNow();
  }

  private async entryOp(cmd: Extract<Command, { type: 'entry' }>): Promise<boolean> {
    const j = this.journal;
    const e = j?.entry(cmd.id);
    if (!j || !e) return false;
    if (cmd.op === 'forget') return j.forget(e);
    j.markDone(e, cmd.target ?? e.target);
    return true;
  }

  private storageEvent(e: StorageEvent): void {
    this.storage.push(e);
    this.other = true;
    this.schedule();
  }

  private folder(req: number, handle: FileSystemDirectoryHandle | null): void {
    const j = this.journal;
    if (!j) throw new Error('The browser storage is not available, so there is nothing to copy.');
    this.copy?.stop();
    this.copy = null;
    if (!handle) {
      j.dest = 'browser';
      return this.reply(req);
    }
    // Without per-logger destinations (S4b's callers) every file goes to the folder; with them (the page, S5e1) each
    // logger's own choice stands and the folder only starts the copy.
    if (!this.dests.size) {
      j.dest = 'folder';
      for (const e of j.entries) if (e.state === 'open' && e.dest === 'browser') j.setDest(e, 'folder');
    }
    const progress = (entry: JournalEntry, ev: StorageEvent) => {
      this.progress.set(entry.id, ev);
      this.other = true;
      this.schedule();
    };
    this.copy = new DiskCopy(j, asDir(handle), {
      onProgress: (p) => progress(p.entry, { type: 'progress', entry: p.entry, phase: p.phase, done: p.done, total: p.total }),
      onError: (entry, error) => this.storageEvent({ type: 'copyError', entry, ...errorOf(error) }),
      onJoined: (entry) => this.storageEvent({ type: 'joined', entry, target: entry.target }),
    });
    this.copy.start();
    this.reply(req);
  }

  private async dispose(): Promise<void> {
    this.repeats.stopAll();
    for (const s of this.sources.values()) if (s.source) await this.close(s).catch(() => {});
    this.set.stopAll();
    this.copy?.stop();
    this.journal?.flush();
    this.journal?.dispose();
    this.queries.dispose();
  }

  private stats(): WorkerStats {
    const j = this.journal;
    let mem = 0;
    for (const s of this.sources.values()) mem += s.store.memory();
    return {
      ...this.st,
      writes: j ? j.writes.n : 0,
      writeP95: j ? j.writes.quantile(0.95) : 0,
      writeMax: j ? j.writes.max : 0,
      writeMaxAt: j ? j.writes.maxAt : 0,
      flushes: j ? j.flushes.n : 0,
      flushP95: j ? j.flushes.quantile(0.95) : 0,
      flushMax: j ? j.flushes.max : 0,
      storeMemory: mem,
    };
  }

  // --- batches -------------------------------------------------------------------------------------------------------

  private touch(s: Src): void {
    this.dirty.add(s);
    this.schedule();
  }

  /** touch, unless the source was removed meanwhile (a signal or break that ended after the close). */
  private touchKept(s: Src): void {
    if (this.sources.get(s.id) === s) this.touch(s);
  }

  private schedule(): void {
    if (this.awaiting || this.batchTimer !== null) return;
    if (this.dirty.size === 0 && !this.loggersDirty && !this.other) return;
    this.batchTimer = setTimeout(this.flush, Math.max(0, this.lastPost + this.frameMs - now()));
  }

  private readonly flush = (): void => {
    this.batchTimer = null;
    if (this.awaiting) return;
    const f0 = now();
    const transfer: Transferable[] = [];
    const sources: SourceBatch[] = [];
    for (const s of this.dirty) sources.push(this.sourceBatch(s, transfer));
    this.dirty.clear();
    const b: Batch = { type: 'batch', seq: ++this.seq, at: stamp(), sources, busy: this.busy + this.queries.spent };
    this.busy = 0;
    this.queries.spent = 0;
    if (this.loggersDirty) {
      this.loggersDirty = false;
      b.loggers = this.loggerInfos();
      const v = this.values();
      if (v) b.values = v;
    }
    if (this.other) {
      this.other = false;
      if (this.storage.length || this.progress.size) {
        b.storage = this.storage.concat([...this.progress.values()]);
        this.storage = [];
        this.progress.clear();
      }
      if (this.repeatChanges.size) {
        b.repeats = [...this.repeatChanges.values()];
        this.repeatChanges.clear();
      }
      const q = this.queries.updates();
      if (q) {
        b.queries = q;
        for (const u of q) {
          transfer.push(u.add.buffer);
          if (u.pre) transfer.push(u.pre.buffer);
        }
      }
    }
    if (this.cpuFactor > 1) {
      const until = f0 + (now() - f0) * this.cpuFactor;
      while (now() < until);
    }
    this.awaiting = true;
    this.lastPost = now();
    this.st.batches++;
    this.env.post(b, transfer);
  };

  private sourceBatch(s: Src, transfer: Transferable[]): SourceBatch {
    const st = s.store;
    const lo = Math.max(s.sent, st.first);
    let rows = null, flags = null;
    if (st.end > lo) {
      const rf = Math.max(lo, st.end - TAIL_ROWS);
      rows = packRows(st, rf, st.end);
      rowBuffers(rows, transfer);
      if (rf > lo) {
        const data = new Uint16Array(rf - lo);
        for (let n = lo; n < rf; ) {
          const blk = st.blockOf(n);
          const i0 = n - blk.base, i1 = Math.min(blk.count, rf - blk.base);
          data.set(blk.flags.subarray(i0, i1), n - lo);
          n = blk.base + i1;
        }
        flags = { from: lo, data };
        transfer.push(data.buffer);
      }
    }
    s.sent = st.end;
    const c = s.counters;
    s.source?.count(c);
    c.marks = s.sp.marks;
    c.badBytes = s.sp.badBytes;
    c.escapes = s.sp.dropped;
    c.clears = s.sp.clears;
    c.lineEnd = s.sp.detected;
    c.storeBytes = st.bytes;
    c.paused = s.gate.since;
    c.dropped = s.gate.dropped;
    const sty = st.styles;
    let styles = null;
    if (sty.size > s.stylesSent) {
      styles = { from: s.stylesSent, fg: sty.fg.slice(s.stylesSent, sty.size), bg: sty.bg.slice(s.stylesSent, sty.size), attrs: sty.attrs.slice(s.stylesSent, sty.size) };
      s.stylesSent = sty.size;
    }
    const out: SourceBatch = { id: s.id, first: st.first, end: st.end, oldest: st.oldestTime(), rows, flags, styles, counters: { ...c } };
    if (s.partialDirty) {
      s.partialDirty = false;
      const p = s.sp.partial();
      const key = p ? `${p.time}|${p.flags}|${p.runAt.length}|${p.text}` : '';
      if (key !== s.partialKey) {
        s.partialKey = key;
        out.partial = p ? { text: p.text, runAt: p.runAt.slice(), runStyle: p.runStyle.slice(), time: p.time, flags: p.flags } : null;
      }
    }
    if (s.stateDirty) {
      s.stateDirty = false;
      out.state = s.state;
    }
    if (s.events.length) {
      out.events = s.events;
      s.events = [];
    }
    return out;
  }

  private loggerInfos(): LoggerInfo[] {
    const out: LoggerInfo[] = [];
    for (const [key, lg] of this.loggers) {
      out.push({
        key, name: lg.spec.name, state: lg.state, pause: lg.pause, lines: lg.lines, records: lg.records, unmatched: lg.unmatched,
        bytes: lg.bytes, files: lg.files, file: lg.file ? lg.file.name : null, columns: lg.columnNames,
      });
    }
    return out;
  }

  private values(): ValueInfo[] | undefined {
    let out: ValueInfo[] | undefined;
    for (const [key, lg] of this.loggers) {
      const t = lg.valueTime;
      if (!lg.capture || t !== t || this.valueTimes.get(key) === t) continue;
      this.valueTimes.set(key, t);
      (out ??= []).push({ key, time: t, columns: lg.capture.columns.map((c) => c.name), texts: lg.valueTexts.slice(), nums: lg.valueNums.slice(), last: lg.lastTexts.slice(), lastTimes: lg.lastTimes.slice() });
    }
    return out;
  }
}
