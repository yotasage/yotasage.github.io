// Instrument control's own debug-log probes (G2, docs/debug-log/plan.md "What it records"): storage, links and the
// SCPI trace, run in the bench worker by worker/debuglog.ts. Like the generic probes of lib/debuglog they do nothing
// until the recorder starts them for a ticked category: then they set the optional hooks of the shared journal
// (`Journal.timing`, lib/serial/logger/journal.ts) and of the SCPI sessions (`ScpiSession.tap`), and take them away
// again at stop, so while a category is off its hot paths cost one null check and nothing else.
//
// storage: every journal write, flush and manifest write over 20 ms is a line (file, bytes, ms) and a tracked value
//   for the summary (its count is the slow ones); a `storage-minute` line counts them all with the worst; a
//   `storage-quota` line at start and each hour (`navigator.storage.estimate()` and `persisted()`).
// links: per instrument a `link-minute` line (replies, latency median, 95 % and worst, timeouts, bytes in and out, the
//   longest wait between two chunks read from its port), and a line for each `connect` and `disconnect` event of
//   `navigator.serial` the worker sees.
// scpi (off by default): every line sent, every reply (with its latency) and every timeout, per instrument, as raw
//   tuples (lib/debuglog/tuple.ts) handed to the taps' one `TraceBus` (lib/debuglog/bus.ts, G6b); the recorder's
//   format-2 writer listens to it while the SCPI trace is on and writes the trace file, and G7's capture ring can
//   listen beside it with no change here. While nobody listens a tap makes no tuple.

import type { CategoryId, DebugProbe, DebugRecorder } from '../../debuglog';
import { CMD_MAX, TEXT_MAX, TraceBus, unavailable } from '../../debuglog';
import { clip, listen, type ListenerTarget } from '../../debuglog/probes/types';
import type { Journal, JournalOp, JournalTiming } from '../../serial/logger/journal';
import type { ScpiSession, SessionTap } from '../scpi/session';

/** The parts of `navigator.storage` the storage probe reads (both exist in a worker in Chromium). */
export interface StorageLike {
  estimate?(): Promise<{ usage?: number; quota?: number }>;
  persisted?(): Promise<boolean>;
}

const SOURCE = 'worker';
const MINUTE = 60_000;
const HOUR = 3_600_000;
const SLOW_MS = 20;
const MB = 1024 * 1024;
const TRACK_KEY: Record<JournalOp, string> = { write: 'write_ms', flush: 'flush_ms', manifest: 'manifest_ms', 'manifest-flush': 'manifest_flush_ms' };
const ms1 = (ms: number): number => Math.round(ms * 10) / 10;

// --- storage ---------------------------------------------------------------------------------------------------------

export interface StorageProbeOptions {
  /** The bench store's journal, or null before the worker booted. */
  journal(): Journal | null;
  storage: StorageLike | null;
  slowMs?: number;
  minuteMs?: number;
  hourMs?: number;
}

export class StorageProbe implements DebugProbe {
  readonly category = 'storage' as const;
  readonly name = 'storage';
  private rec: DebugRecorder | null = null;
  private journal: Journal | null = null;
  private readonly slowMs: number;
  private readonly minuteMs: number;
  private readonly hourMs: number;
  private cancelMinute: (() => void) | null = null;
  private cancelHour: (() => void) | null = null;
  private gen = 0;
  private from = 0;
  private writes = 0;
  private flushes = 0;
  private manifests = 0;
  private slow = 0;
  private worst = 0;
  private worstOp = '';
  private worstFile = '';

  constructor(private readonly o: StorageProbeOptions) {
    this.slowMs = o.slowMs ?? SLOW_MS;
    this.minuteMs = o.minuteMs ?? MINUTE;
    this.hourMs = o.hourMs ?? HOUR;
  }

  start(rec: DebugRecorder): void {
    this.rec = rec;
    this.gen++;
    this.from = rec.clock.now();
    this.reset();
    const j = this.o.journal();
    if (j === null) unavailable(rec, 'storage', SOURCE, this.name, 'journal');
    else {
      this.journal = j;
      j.timing = this.timing;
    }
    this.armMinute();
    this.quota();
    this.armHour();
  }

  stop(): void {
    this.cancelMinute?.();
    this.cancelHour?.();
    this.cancelMinute = this.cancelHour = null;
    const j = this.journal;
    if (j !== null && j.timing === this.timing) j.timing = null;
    this.journal = null;
    const rec = this.rec;
    if (rec !== null && this.writes + this.flushes + this.manifests > 0) this.minuteLine(rec, true);
    this.rec = null;
    this.gen++;
  }

  private readonly timing: JournalTiming = (op, name, bytes, ms, t0) => {
    const rec = this.rec;
    if (rec === null) return;
    if (op === 'write') this.writes++;
    else if (op === 'flush') this.flushes++;
    else this.manifests++;
    if (ms > this.worst) {
      this.worst = ms;
      this.worstOp = op;
      this.worstFile = name;
    }
    if (ms > this.slowMs) {
      this.slow++;
      rec.line(t0, SOURCE, 'storage', `slow-${op}`, { file: name, bytes, ms: ms1(ms) });
      rec.track('storage', TRACK_KEY[op], ms, t0);
    }
  };

  private reset(): void {
    this.writes = this.flushes = this.manifests = this.slow = 0;
    this.worst = 0;
    this.worstOp = this.worstFile = '';
  }

  private minuteLine(rec: DebugRecorder, partial: boolean): void {
    const now = rec.clock.now();
    rec.line(now, SOURCE, 'storage', 'storage-minute', {
      writes: this.writes, flushes: this.flushes, manifests: this.manifests, slow: this.slow, worst_ms: ms1(this.worst),
      worst_op: this.worstOp || undefined, worst_file: this.worstFile || undefined, span_s: Math.round((now - this.from) / 1000), partial: partial || undefined,
    });
    this.from = now;
    this.reset();
  }

  private armMinute(): void {
    const rec = this.rec;
    if (rec === null) return;
    this.cancelMinute = rec.clock.timer(this.minuteMs, () => {
      this.cancelMinute = null;
      if (this.rec === null) return;
      this.minuteLine(this.rec, false);
      this.armMinute();
    });
  }

  private armHour(): void {
    const rec = this.rec;
    if (rec === null) return;
    this.cancelHour = rec.clock.timer(this.hourMs, () => {
      this.cancelHour = null;
      if (this.rec === null) return;
      this.quota();
      this.armHour();
    });
  }

  /** The quota line: what the origin uses of its quota, and whether its storage is persistent. */
  private quota(): void {
    const rec = this.rec;
    const s = this.o.storage;
    if (rec === null) return;
    if (s === null || (typeof s.estimate !== 'function' && typeof s.persisted !== 'function')) {
      unavailable(rec, 'storage', SOURCE, this.name, 'navigator.storage');
      return;
    }
    const gen = this.gen;
    const est = typeof s.estimate === 'function' ? s.estimate().catch(() => null) : Promise.resolve(null);
    const per = typeof s.persisted === 'function' ? s.persisted().catch(() => null) : Promise.resolve(null);
    void Promise.all([est, per]).then(([e, p]) => {
      if (gen !== this.gen || this.rec === null) return;
      const usage = e === null || typeof e.usage !== 'number' ? null : Math.round((e.usage / MB) * 10) / 10;
      const quota = e === null || typeof e.quota !== 'number' ? null : Math.round(e.quota / MB);
      this.rec.line(this.rec.clock.now(), SOURCE, 'storage', 'storage-quota', { usage_mb: usage, quota_mb: quota, persisted: p });
    });
  }
}

// --- links and the SCPI trace: one tap per instrument -----------------------------------------------------------------

/** One instrument's tap on its present session: counts for the links minute, tuples for the SCPI trace's bus. */
export class KeyTap implements SessionTap {
  session: ScpiSession;
  sentN = 0;
  replies = 0;
  timeouts = 0;
  bytesIn = 0;
  bytesOut = 0;
  maxGap = 0;
  lastRead = -1;
  lat = new Float64Array(256);
  nLat = 0;

  constructor(
    readonly key: string,
    session: ScpiSession,
    private readonly taps: Taps,
  ) {
    this.session = session;
  }

  sent(command: string, bytes: number, t: number): void {
    this.sentN++;
    this.bytesOut += bytes;
    const bus = this.taps.bus;
    if (bus.on) bus.add({ t, key: this.key, kind: 'send', cmd: clip(command, CMD_MAX), text: '', ms: NaN });
  }

  reply(command: string, text: string, tSent: number, t: number): void {
    this.replies++;
    const ms = t - tSent;
    if (this.nLat === this.lat.length) {
      const grown = new Float64Array(this.lat.length * 2);
      grown.set(this.lat);
      this.lat = grown;
    }
    this.lat[this.nLat++] = ms;
    const bus = this.taps.bus;
    if (bus.on) bus.add({ t, key: this.key, kind: 'reply', cmd: clip(command, CMD_MAX), text: clip(text, TEXT_MAX), ms });
  }

  timeout(command: string, tSent: number, t: number): void {
    this.timeouts++;
    const bus = this.taps.bus;
    if (bus.on) bus.add({ t, key: this.key, kind: 'timeout', cmd: clip(command, CMD_MAX), text: '', ms: t - tSent });
  }

  data(bytes: number, t: number): void {
    this.bytesIn += bytes;
    const last = this.lastRead;
    if (last >= 0 && t - last > this.maxGap) this.maxGap = t - last;
    this.lastRead = t;
  }

  /** The minute's line (details), then the counts start again. Null when nothing happened. */
  minute(): Record<string, number | boolean> | null {
    if (this.sentN + this.replies + this.timeouts + this.bytesIn === 0) return null;
    const n = this.nLat;
    const sorted = this.lat.slice(0, n).sort();
    const q = (p: number): number => (n === 0 ? 0 : ms1(sorted[Math.min(n - 1, Math.floor(p * n))]));
    const d = {
      sent: this.sentN, replies: this.replies, lat_med_ms: q(0.5), lat_p95_ms: q(0.95), lat_max_ms: n === 0 ? 0 : ms1(sorted[n - 1]), timeouts: this.timeouts,
      bytes_in: this.bytesIn, bytes_out: this.bytesOut, max_read_gap_ms: ms1(this.maxGap), open: this.session.open,
    };
    this.sentN = this.replies = this.timeouts = this.bytesIn = this.bytesOut = this.nLat = 0;
    this.maxGap = 0;
    return d;
  }
}

/** The taps of every instrument, set on their sessions while the links probe runs or anyone listens to the bus. */
export class Taps {
  readonly byKey = new Map<string, KeyTap>();
  /** The recorder while the links probe runs; null otherwise. */
  links: DebugRecorder | null = null;
  /** G6b: the SCPI trace's tuples go here; the taps follow its listeners (`onChange`). */
  readonly bus = new TraceBus();

  /** `sessions()` gives every instrument's present session (the core's instruments). */
  constructor(private readonly sessions: () => Iterable<[string, ScpiSession | null]>) {
    this.bus.onChange = () => this.sync();
  }

  get on(): boolean {
    return this.links !== null || this.bus.on;
  }

  /** An instrument bound on a new session (the core's `onBound`): its tap moves there while tapping. */
  attach(key: string, session: ScpiSession): void {
    let tap = this.byKey.get(key);
    if (tap !== undefined) {
      if (tap.session === session) return;
      if (tap.session.tap === tap) tap.session.tap = null;
      tap.session = session;
    } else {
      tap = new KeyTap(key, session, this);
      this.byKey.set(key, tap);
    }
    tap.lastRead = -1;
    session.tap = tap;
  }

  /** After the links probe started or stopped, or the bus got its first listener or lost its last: every session
   * tapped while either is on, none otherwise. */
  sync(): void {
    if (this.on) {
      for (const [key, s] of this.sessions()) if (s !== null) this.attach(key, s);
      return;
    }
    for (const tap of this.byKey.values()) if (tap.session.tap === tap) tap.session.tap = null;
    this.byKey.clear();
  }

  /** The links minute: a line per instrument with anything to say; taps of ended sessions with nothing are dropped. */
  minute(rec: DebugRecorder): void {
    const now = rec.clock.now();
    for (const tap of [...this.byKey.values()]) {
      const d = tap.minute();
      if (d !== null) rec.line(now, tap.key, 'links', 'link-minute', d);
      else if (!tap.session.open) {
        if (tap.session.tap === tap) tap.session.tap = null;
        this.byKey.delete(tap.key);
      }
    }
  }
}

export class LinksProbe implements DebugProbe {
  readonly category = 'links' as const;
  readonly name = 'links';
  private cancel: (() => void) | null = null;

  constructor(
    private readonly taps: Taps,
    private readonly minuteMs = MINUTE,
  ) {}

  start(rec: DebugRecorder): void {
    this.taps.links = rec;
    this.taps.sync();
    this.arm(rec);
  }

  stop(): void {
    this.cancel?.();
    this.cancel = null;
    const rec = this.taps.links;
    if (rec !== null) this.taps.minute(rec);
    this.taps.links = null;
    this.taps.sync();
  }

  private arm(rec: DebugRecorder): void {
    this.cancel = rec.clock.timer(this.minuteMs, () => {
      this.cancel = null;
      if (this.taps.links !== rec) return;
      this.taps.minute(rec);
      this.arm(rec);
    });
  }
}

/** `navigator.serial`'s `connect` and `disconnect` in the worker (category links): a USB port added or removed. */
export class PortEventsProbe implements DebugProbe {
  readonly category: CategoryId = 'links';
  readonly name = 'serial-events';
  private off: (() => void) | null = null;

  constructor(private readonly target: ListenerTarget | null) {}

  start(rec: DebugRecorder): void {
    const target = this.target;
    if (target === null || typeof target.addEventListener !== 'function') {
      unavailable(rec, 'links', SOURCE, this.name, 'navigator.serial');
      return;
    }
    this.off = listen(target, ['connect', 'disconnect'], (ev) => {
      const port = (ev as { target?: { getInfo?: () => { usbVendorId?: number; usbProductId?: number } } }).target;
      let usb = '?';
      try {
        const info = port !== undefined && port !== null && typeof port.getInfo === 'function' ? port.getInfo() : null;
        if (info !== null && typeof info.usbVendorId === 'number') usb = `${hex4(info.usbVendorId)}:${typeof info.usbProductId === 'number' ? hex4(info.usbProductId) : '?'}`;
      } catch {
        // a port that cannot say: `usb=?`
      }
      rec.line(rec.clock.now(), SOURCE, 'links', ev.type === 'connect' ? 'port-added' : 'port-removed', { usb });
    });
  }

  stop(): void {
    this.off?.();
    this.off = null;
  }
}

const hex4 = (n: number): string => n.toString(16).padStart(4, '0');

// --- the drivers' faults ---------------------------------------------------------------------------------------------

/** A driver's fault (already in the events file and the diagnostics) as a debug line: a `late` (the page held up,
 * R3) under lag as `held-up`, anything else (a timeout, a lost reply) under links as `fault`. G7b: also while the
 * category is only watched for the capture windows' triggers (`wants`; the line is then seen, not written). */
export function faultLine(rec: DebugRecorder, key: string, e: { kind: string; t: number; code?: string; message?: string; fatal?: boolean; command?: string }): void {
  if (e.kind !== 'fault') return;
  if (e.code === 'late') {
    if (rec.wants('lag')) rec.line(e.t, key, 'lag', 'held-up', { command: e.command, message: clip(e.message ?? '', 300) });
    return;
  }
  if (rec.wants('links')) rec.line(e.t, key, 'links', 'fault', { code: e.code, fatal: e.fatal === true, command: e.command, message: clip(e.message ?? '', 300) });
}
