// A worker's loggers and their storage (L3a of docs/log-hub/engine-steps.md): the LoggerSet, the journal it writes to,
// the disk copy into a picked folder, each logger's destination, the timer for what is due without lines, and the
// logging part of the worker's messages (protocol.ts). The tool's own worker core stands around it: it hands over new
// lines and bytes, passes the logging commands on to `run`, and puts `fill`'s news into its next batch. The serial
// monitor's core (lib/serial/worker/core.ts) does so; the Log hub's will. The host knows nothing of ports, of how bytes
// become lines, or of when a batch goes.
//
// `lines` and `bytes` are on the hot path (every chunk of a 1 MB/s stream): the core asks `active` first, and the host
// allocates nothing per call.

import { DiskCopy } from '../copy';
import type { DeviceTimeRule } from '../deviceTime';
import { asDir, openRoot, type DirLike } from '../files';
import type { TimeZone } from '../format';
import { Journal, type Dest, type JournalEntry } from '../journal';
import { LoggerSet, type Logger } from '../logger';
// V1a (D532): the captures' modifiers run here, in the worker (registered with capture.ts when this loads).
import '../mods';
import type { LogRoot } from '../root';
import type { LogSink } from '../sink';
import type { LineSource } from '../source';
import { copyOpen } from './openRead';
import { errorOf, type JournalStats, type LogBatch, type LogCommand, type LoggerInfo, type StorageEvent, type ValueInfo } from './protocol';

export interface LogHostEnv {
  /** The tool's names in the browser's storage: the folder its sessions go in and the prefix of their locks. */
  root: LogRoot;
  /** Opens the root's folder; default its folder in OPFS. */
  open?: () => Promise<DirLike>;
  /** There is news for the next batch (`fill`); `storage` when it is of the storage, not of a logger. */
  changed(what: 'loggers' | 'storage'): void;
  /** The answer to a command with a `req`, after its change. */
  reply(req: number, value?: unknown): void;
  fail(req: number, e: unknown): void;
  /** How far a `readOpen` got (ReadProgress), to be sent at once and not with a batch. */
  progress?(req: number, done: number, of: number): void;
  /** For tests: a clock of their own; default the PC's. */
  time?: HostTime;
}

/** The clocks and the timer of the host, its loggers, the journal and the copy. */
export interface HostTime {
  /** The lines' clock (D8), the PC's clock, and the CPU time of the loggers' time checks (ms). */
  stamp(): number;
  wall(): number;
  cpu(): number;
  timer(fn: () => void, ms: number): unknown;
  clear(t: unknown): void;
  zone?: TimeZone;
}

const DISCARD: LogSink = { open() {}, write() {}, close() {} };
/** The due times are looked at again after this long, by the PC's clock then. */
const LOOK_MS = 3_600_000;

export class LogHost {
  private set: LoggerSet;
  private readonly byKey = new Map<number, Logger>();
  /** S5e1: each logger's destination by its LoggerSet id (the journal's destOf). */
  private readonly dests = new Map<number, Dest>();
  private adding: Dest | undefined = undefined;
  private readonly valueTimes = new Map<number, number>();
  private files: Journal | null = null;
  private copy: DiskCopy | null = null;

  private loggersDirty = false;
  private storage: StorageEvent[] = [];
  private readonly progress = new Map<string, StorageEvent>();
  private timer: unknown = null;
  private timerAt = Infinity;
  private readonly stamp: () => number;
  private readonly later: (fn: () => void, ms: number) => unknown;
  private readonly clear: (t: unknown) => void;

  constructor(private readonly env: LogHostEnv) {
    const t = env.time;
    this.stamp = t ? () => t.stamp() : () => performance.timeOrigin + performance.now();
    this.later = t ? (fn, ms) => t.timer(fn, ms) : (fn, ms) => setTimeout(fn, ms);
    this.clear = t ? (x) => t.clear(x) : (x) => clearTimeout(x as ReturnType<typeof setTimeout>);
    this.set = this.newSet(DISCARD);
  }

  private newSet(sink: LogSink): LoggerSet {
    const t = this.env.time;
    return new LoggerSet(t ? { sink, zone: t.zone, clock: () => ({ stamp: t.stamp(), wall: t.wall() }), cpu: () => t.cpu() } : { sink });
  }

  /**
   * Opens the storage: a session of its own under the root. Call it once, before any logger is added. Returns null, or
   * why the storage cannot be opened; the loggers then run all the same and give values, and their files go nowhere.
   */
  async start(dest?: Dest): Promise<string | null> {
    const { root, open, time: t } = this.env;
    try {
      const j = await Journal.start(await (open ? open() : openRoot(root)), {
        dest, lockPrefix: root.lockPrefix, fileIds: root.fileIds, ...(t && { wall: () => t.wall(), mono: () => t.stamp(), timer: this.later }),
      });
      j.listen((e) => this.storageEvent(e as StorageEvent));
      j.destOf = (f) => this.dests.get(f.loggerId) ?? this.adding;
      this.files = j;
      this.set = this.newSet(j);
      return null;
    } catch (e) {
      return errorOf(e).message;
    }
  }

  /** The session's name in the root, or null without storage. */
  get session(): string | null {
    return this.files?.session ?? null;
  }

  /** The journal, to look at only; null before `start` and without storage. */
  get journal(): Journal | null {
    return this.files;
  }

  /** The loggers by the page's keys, to look at only. */
  get loggers(): ReadonlyMap<number, Logger> {
    return this.byKey;
  }

  // --- the sources' side -----------------------------------------------------------------------------------------------

  /** Whether any logger is set, so whether lines and bytes are worth handing over. */
  get active(): boolean {
    return this.set.loggers.length > 0;
  }

  /** New lines [from, to) of a source: after each push, before the next, while `active` or the source has a device-time
   * rule. The caller's batch is due anyway, so `changed` is not called. */
  lines(store: LineSource, from: number, to: number, source: string): void {
    this.set.lines(store, from, to, source);
    this.loggersDirty = true;
    this.arm();
  }

  /** Bytes of a source as they came, before they are made into lines, or (`own`) as the page sent them; while `active`. */
  bytes(chunk: Uint8Array, t: number, source: string, own = false): void {
    this.set.bytes(chunk, t, source, own);
  }

  /** A source's device-time rule (D8); null removes it. */
  deviceTime(source: string, rule: DeviceTimeRule | null): void {
    this.set.deviceTime(source, rule);
  }

  /** The name a source's rows are written with (D660); null writes its id. */
  sourceName(source: string, name: string | null): void {
    this.set.sourceName(source, name);
  }

  /** One timer for the loggers' timed starts, stops and rotations; looked at again every hour, by the PC's clock then. */
  private arm(): void {
    const due = this.set.nextDue();
    if (due === Infinity || (this.timer !== null && due >= this.timerAt)) return;
    if (this.timer !== null) this.clear(this.timer);
    this.timerAt = due;
    this.timer = this.later(this.tick, Math.max(0, Math.min(due - this.stamp(), LOOK_MS)));
  }

  private readonly tick = (): void => {
    this.timer = null;
    this.timerAt = Infinity;
    this.set.tick(this.stamp());
    this.loggersDirty = true;
    this.env.changed('loggers');
    this.arm();
  };

  // --- commands ---------------------------------------------------------------------------------------------------------

  /** Runs one command. What it throws is the caller's to turn into a `fail`, as for its own commands. */
  run(cmd: LogCommand): void {
    switch (cmd.type) {
      case 'logger':
        return this.loggerOp(cmd);
      case 'loggerDest':
        return this.loggerDest(cmd.key, cmd.dest);
      case 'folder':
        this.folder(cmd.handle);
        return this.env.reply(cmd.req);
      case 'folderResume':
        if (!this.copy) throw new Error('No folder is set.');
        void this.copy.resume().then(() => this.env.reply(cmd.req), (e) => this.env.fail(cmd.req, e));
        return;
      case 'dest':
        if (this.files) this.files.dest = cmd.dest;
        return;
      case 'entry':
        void this.entryOp(cmd).then((v) => this.env.reply(cmd.req, v), (e) => this.env.fail(cmd.req, e));
        return;
      case 'readOpen':
        if (!this.files) throw new Error('no journal in this worker');
        void copyOpen(this.files, cmd.id, (done, of) => this.env.progress?.(cmd.req, done, of)).then((r) => this.env.reply(cmd.req, r), (e) => this.env.fail(cmd.req, e));
        return;
    }
  }

  private logger(key: number): Logger {
    const lg = this.byKey.get(key);
    if (!lg) throw new Error(`There is no logger ${key}.`);
    return lg;
  }

  private loggerOp(cmd: Extract<LogCommand, { type: 'logger' }>): void {
    if (cmd.op === 'add') {
      if (this.byKey.has(cmd.key)) throw new Error(`Logger ${cmd.key} exists.`);
      // A logger that starts at once opens its file inside add(), before its id is known: destOf reads `adding`.
      this.adding = cmd.dest;
      let lg: Logger;
      try {
        lg = this.set.add(cmd.spec);
      } finally {
        this.adding = undefined;
      }
      this.byKey.set(cmd.key, lg);
      if (cmd.dest) this.dests.set(lg.id, cmd.dest);
      if (cmd.held && lg.state === 'running') lg.hold({ kind: 'restart', ms: cmd.held });
    } else {
      const lg = this.logger(cmd.key);
      if (cmd.op === 'remove') {
        this.set.remove(lg, cmd.reason);
        this.dests.delete(lg.id);
        this.byKey.delete(cmd.key);
        this.valueTimes.delete(cmd.key);
      } else if (cmd.op === 'arm') lg.arm();
      else if (cmd.op === 'start') lg.startNow();
      else if (cmd.op === 'stop') lg.stopNow();
      else lg.resume();
    }
    this.arm();
    this.loggersDirty = true;
    this.env.changed('loggers');
    this.env.reply(cmd.req);
  }

  /** S5e1: a logger's destination; its open file follows unless it already has parts in the folder (it is finished
   * there, so no parts folder is left behind). */
  private loggerDest(key: number, dest: Dest): void {
    const lg = this.logger(key);
    this.dests.set(lg.id, dest);
    const j = this.files;
    if (!j) return;
    for (const e of j.entries) {
      if (e.loggerId !== lg.id || e.state !== 'open' || e.dest === dest) continue;
      if (e.dest === 'folder' && e.parts > 0) continue;
      j.setDest(e, dest);
    }
    if (dest === 'folder') void this.copy?.copyNow();
  }

  private async entryOp(cmd: Extract<LogCommand, { type: 'entry' }>): Promise<boolean> {
    const j = this.files;
    const e = j?.entry(cmd.id);
    if (!j || !e) return false;
    if (cmd.op === 'forget') return j.forget(e);
    j.markDone(e, cmd.target ?? e.target);
    return true;
  }

  private storageEvent(e: StorageEvent): void {
    this.storage.push(e);
    this.env.changed('storage');
  }

  private folder(handle: FileSystemDirectoryHandle | null): void {
    const j = this.files;
    if (!j) throw new Error('The browser storage is not available, so there is nothing to copy.');
    this.copy?.stop();
    this.copy = null;
    if (!handle) {
      j.dest = 'browser';
      return;
    }
    // Without per-logger destinations (S4b's callers) every file goes to the folder; with them (the page, S5e1) each
    // logger's own choice stands and the folder only starts the copy.
    if (!this.dests.size) {
      j.dest = 'folder';
      for (const e of j.entries) if (e.state === 'open' && e.dest === 'browser') j.setDest(e, 'folder');
    }
    const t = this.env.time;
    this.copy = new DiskCopy(j, asDir(handle), {
      onProgress: (p) => {
        this.progress.set(p.entry.id, { type: 'progress', entry: p.entry, phase: p.phase, done: p.done, total: p.total });
        this.env.changed('storage');
      },
      onError: (entry: JournalEntry | null, error) => this.storageEvent({ type: 'copyError', entry, ...errorOf(error) }),
      onJoined: (entry) => this.storageEvent({ type: 'joined', entry, target: entry.target }),
      ...(t && { mono: () => t.stamp(), timer: this.later, clear: this.clear }),
    });
    this.copy.start();
  }

  // --- what the page is told ---------------------------------------------------------------------------------------------

  /** Whether `fill` has anything to say. */
  get due(): boolean {
    return this.loggersDirty || this.storage.length > 0 || this.progress.size > 0;
  }

  /** Puts what changed since the last call into the batch: every logger's state, the values taken since, the storage's
   * events, and the newest progress of each file. */
  fill(b: LogBatch): void {
    if (this.loggersDirty) {
      this.loggersDirty = false;
      b.loggers = this.loggerInfos();
      const v = this.values();
      if (v) b.values = v;
    }
    if (this.storage.length || this.progress.size) {
      b.storage = this.storage.concat([...this.progress.values()]);
      this.storage = [];
      this.progress.clear();
    }
  }

  private loggerInfos(): LoggerInfo[] {
    const out: LoggerInfo[] = [];
    for (const [key, lg] of this.byKey) {
      out.push({
        key, name: lg.spec.name, state: lg.state, pause: lg.pause, lines: lg.lines, records: lg.records, unmatched: lg.unmatched,
        bytes: lg.bytes, files: lg.files, file: lg.file ? lg.file.name : null, columns: lg.columnNames,
      });
    }
    return out;
  }

  private values(): ValueInfo[] | undefined {
    let out: ValueInfo[] | undefined;
    for (const [key, lg] of this.byKey) {
      const t = lg.valueTime;
      if (!lg.capture || t !== t || this.valueTimes.get(key) === t) continue;
      this.valueTimes.set(key, t);
      (out ??= []).push({ key, time: t, columns: lg.capture.columns.map((c) => c.name), texts: lg.valueTexts.slice(), nums: lg.valueNums.slice(), last: lg.lastTexts.slice(), lastTimes: lg.lastTimes.slice() });
    }
    return out;
  }

  stats(): JournalStats {
    const j = this.files;
    return {
      writes: j ? j.writes.n : 0,
      writeP95: j ? j.writes.quantile(0.95) : 0,
      writeMax: j ? j.writes.max : 0,
      writeMaxAt: j ? j.writes.maxAt : 0,
      flushes: j ? j.flushes.n : 0,
      flushP95: j ? j.flushes.quantile(0.95) : 0,
      flushMax: j ? j.flushes.max : 0,
    };
  }

  /** Ends the loggers' files, the copy and the journal, after the core has closed its sources (their last lines count). */
  dispose(): void {
    this.set.stopAll();
    this.copy?.stop();
    this.files?.flush();
    this.files?.dispose();
  }
}
