// The bench worker's core (D38): it owns the ports, one SCPI session and driver per instrument, the polling, the
// logs and the journal, and tells the page what is going on. Framework-free: it gets its clock, its ports, its
// storage root and its `post` from outside, so the unit tests run it on a fake clock with simulated instruments
// and bench.worker.ts runs it on the real ones. The page only posts commands (protocol.ts) and renders the state.
//
// Reconnecting (D39, D47): one life of a port is one transport, session and driver. When a link ends the port is
// closed and, while "Connect all" holds, every free port is opened again (at once when a port arrives, and after
// 0.3, 1, 2 and then every 5 s), asked `*IDN?` and bound by serial number through links.ts. Nothing is resumed on
// the old link and the visitor is never asked which port is which. The log object of an instrument is kept for
// the worker's life, so an instrument that comes back goes on in its file (D26).
//
// What the page gets is throttled: one timer, at most one message per `liveMs` (100 ms): a full snapshot when the
// structure changed, else the live numbers. A `done` is preceded by the snapshot it led to.

import type { DirLike } from '../../serial/logger/files';
import type { ClockPair, TimeZone } from '../../serial/logger/format';
import { PcClock } from '../../serial/logger/pcclock';
import type { Clock } from '../clock';
import type { Instrument } from '../drivers/identify';
import { Hmc8012, type MeterEvent, type MeterReading } from '../drivers/hmc8012';
import { Hmc8042, type SupplyEvent, type SupplyReading } from '../drivers/hmc8042';
import { LinkRouter, type Bound } from '../links';
import { EventLog, meterStateText, SESSION, supplyStateText } from '../log/events';
import { MeterLog, SupplyLog } from '../log/instrumentLog';
import { recoverPending } from '../log/pending';
import { BenchStore, recoverFiles, tidy, type RecoveredFile } from '../log/store';
import { REAL_ACTIONS_ALLOWED, type ActionName } from '../scpi/policy';
import type { CloseInfo } from '../transport/transport';
import { debugReport, instrumentExtra, type InstrumentExtra } from './debug';
import { Diagnostics, meterNotes, supplyNotes, type DiagNote } from './diagnostics';
import { dropPermission, hiddenRecord, hiddenViews, listedHidden } from './hidden';
import { withTimeout, type PortSource } from './ports';
import {
  errorText, PROTOCOL, type BusyView, type Command, type DebugReport, type DiagnosticsReply, type InstrumentStatus, type InstrumentView, type LiveView, type SimTest, type Snapshot,
  type WorkerMessage,
} from './protocol';
import { PortScan, STUCK, type ScanHost } from './scan';
import {
  absentView, fileBlob, fileViews, instrumentView, liveView, loggable, meterPowerCycled, newInst, readRemembered, removeFile, supplyPowerCycled, writeRemembered, type Inst, type PortRec, type Remembered, type Src,
} from './state';
import { BenchTools, type ToolExtra } from './tools';
import type { DebugEnv } from './debuglog';

export { meterPowerCycled, supplyPowerCycled } from './state';
export { GONE_LIST_MS, OPEN_TIMEOUT_MS, PORT_TRIES, RETRY_MAX, RETRY_MS } from './scan';

export const REMEMBERED_FILE = 'instruments.json';
/** A driver's stop (selection back, `SYST:LOC`) is given this long; the close after it has the session's 2 s. */
export const STOP_TIMEOUT_MS = 1500;

export interface CoreConfig {
  clock: Clock;
  post(message: WorkerMessage): void;
  /** The storage root (`benchRoot()`); rejects when the browser has none. */
  root(): Promise<DirLike>;
  /** The PC's clock and the stamp clock, read together. */
  pair(): ClockPair;
  /** The same as the PC clock's millisecond turns (waits for it): what the files' times follow. Default `pair`. */
  tick?(): ClockPair;
  zone: TimeZone;
  /** Sessions whose lock is held (`heldSessions()`); none when left out. */
  held?(): Promise<Set<string>>;
  /** Hold the journal's Web Lock; default as the store's. */
  lock?: boolean;
  /** The Web Serial ports, or null where there is no Web Serial. */
  ports: PortSource | null;
  /** Makes the simulated bench. */
  sim(clock: Clock, options?: { streaming?: boolean; ownLog?: boolean; sensor?: boolean }): PortSource;
  flushMs?: number;
  /** At most one message to the page per this many ms; default 100. */
  liveMs?: number;
  /** X9 (D81): the actions allowed on instruments that are not simulated; default `REAL_ACTIONS_ALLOWED`. */
  realAllowed?: readonly ActionName[];
  /** G2: what the debug log takes instead of the worker's globals (tests). */
  debug?: DebugEnv;
}

const EMPTY: Record<string, never> = {};
type Extra = ToolExtra & { blob?: Blob; name?: string; diagnostics?: DiagnosticsReply; debug?: DebugReport };

export class BenchCore {
  private readonly clock: Clock;
  private boot: Snapshot['boot'] = 'starting';
  private booting: Promise<void> | null = null;
  private store: BenchStore | null = null;
  private events: EventLog | null = null;
  private router: LinkRouter | null = null;
  private root: DirLike | null = null;
  /** The live readings' scale, fixed (LiveNow); the files' times follow the PC's clock. */
  private readonly offset: number;
  private readonly pc: PcClock;
  private recovered: RecoveredFile[] = [];
  private simSrc: Src | null = null;
  private readonly insts = new Map<string, Inst>();
  /** The port sources, the ports, the scan and the retries, and how a link's end is settled (scan.ts, X7). */
  private readonly scan: PortScan;
  private readonly remembered = new Map<string, Remembered>();
  private saving: Promise<void> = Promise.resolve();
  private saveDue = false;
  private readonly busy: BusyView[] = [];
  private busyId = 0;
  private readonly problems: string[] = [];
  private seq = 0;
  private stateDirty = true;
  private liveFlag = false;
  private lastPost = -Infinity;
  private cancelPost: (() => void) | null = null;
  private readonly liveMs: number;
  /** A run started with "Start all" is going: an instrument that connects joins it (unless stopped by hand). */
  private runAll = false;
  /** Unix ms since when any instrument has been logging without a break; null while none is. */
  private logSince: number | null = null;
  /** Every instrument's diagnostic history since its first connect (X2). */
  private readonly diag = new Diagnostics();
  /** K1 on: the commands of B1b and B2, each in its own file (tools.ts). */
  private readonly tools: BenchTools;

  constructor(private readonly cfg: CoreConfig) {
    this.clock = cfg.clock;
    this.liveMs = cfg.liveMs ?? 100;
    const pair = cfg.pair();
    this.offset = pair.wall - pair.stamp;
    this.pc = new PcClock(cfg.tick ?? cfg.pair);
    const host: ScanHost = {
      clock: this.clock,
      insts: this.insts,
      ready: () => this.boot === 'ready',
      router: () => this.router as LinkRouter,
      events: () => this.events as EventLog,
      note: (key, n) => this.note(key, n),
      setStatus: (i, status) => this.setStatus(i, status),
      problem: (text) => this.problem(text),
      touch: () => this.touch(),
      wall: (t) => this.wall(t),
      begin: (what, key, total) => this.begin(what, key, total),
      end: (b) => this.end(b),
      hidden: (key) => hiddenRecord(this.remembered.get(key)),
      seenHidden: (rec, id) => this.seenHidden(rec, id),
      rxDebug: (t, source, d) => this.tools.debug.rxError(t, source, d),
    };
    this.scan = new PortScan(host);
    this.tools = new BenchTools({ ...host, scan: this.scan, remembered: this.remembered, open: () => this.ensureEvents(), save: () => this.saveRemembered(), store: () => this.store, recovered: () => this.recovered, stop: (keys) => this.setLogging(false, keys), wallOffset: () => this.wallOffset(), zone: cfg.zone, realAllowed: cfg.realAllowed ?? REAL_ACTIONS_ALLOWED, pair: cfg.pair, debugEnv: cfg.debug });
    if (cfg.ports !== null) {
      this.scan.add(cfg.ports, false);
      void this.scan.note();
    }
  }

  /** Whether any instrument is logging. */
  get logging(): boolean {
    for (const i of this.insts.values()) if (i.logging) return true;
    return false;
  }

  // --- commands --------------------------------------------------------------------------------------------------

  /** A command from the page. Always answered by one `done`, after the state it led to. */
  handle(cmd: Command): void {
    this.run(cmd).then(
      (extra) => {
        this.flush();
        this.cfg.post({ type: 'done', req: cmd.req, ok: true, ...extra });
      },
      (e) => {
        this.flush();
        this.cfg.post({ type: 'done', req: cmd.req, ok: false, error: errorText(e) });
      },
    );
  }

  /** An error nobody caught (the shell's `error` and `unhandledrejection`). */
  fail(message: string): void {
    this.problem(message);
    this.cfg.post({ type: 'fatal', message });
  }

  private async run(cmd: Command): Promise<Extra> {
    if (cmd.type === 'hello') {
      if (cmd.version !== PROTOCOL) throw new Error(`The page speaks protocol ${cmd.version}, the worker ${PROTOCOL}: reload the page.`);
      if (this.booting === null) this.booting = this.start();
      await this.booting;
      return EMPTY;
    }
    // X2: these work in any state, also when the storage failed (then they matter most).
    if (cmd.type === 'diagnostics') return { diagnostics: this.diag.reply(cmd, this.wall(this.clock.now())) };
    if (cmd.type === 'ackDiagnostics') {
      this.diag.ack(cmd.key, cmd.upTo);
      this.touch();
      return EMPTY;
    }
    if (cmd.type === 'debug') return { debug: this.debug(cmd.entries) };
    if (this.boot !== 'ready') throw new Error(this.boot === 'ended' ? 'The worker has shut down.' : this.boot === 'failed' ? 'The storage could not be opened.' : 'The worker has not started.');
    this.tools.guard(cmd); // M6b (BL537)
    switch (cmd.type) {
      case 'connect':
        if (cmd.key !== undefined) {
          await this.connectOne(this.inst(cmd.key));
          return EMPTY;
        }
        if (this.scan.srcs.length === 0) throw new Error('Web Serial is not available here: only the simulated instruments work.');
        this.scan.want = null;
        for (const s of this.scan.srcs) s.armed = true;
        this.ensureEvents();
        this.scan.retryN = 0;
        await this.scan.scan(false, null, null, cmd.added === true);
        return EMPTY;
      case 'simulate':
        await this.simulate(cmd.on, cmd.test);
        return EMPTY;
      case 'reconnect': {
        // G3: the instruments of this tab before its reload, and only those.
        const keys = cmd.keys.filter((k) => typeof k === 'string' && k !== '').slice(0, 64);
        if (keys.length === 0 || this.scan.srcs.length === 0) return EMPTY;
        this.scan.want = new Set(keys);
        // A real instrument that was bound is remembered (D14), a simulated one is not: only the sources that can
        // hold one of the keys are looked at (no real port is opened to bring back simulated ones).
        const real = keys.some((k) => this.remembered.has(k));
        const sim = keys.some((k) => !this.remembered.has(k));
        for (const s of this.scan.srcs) if (s.sim ? sim : real) s.armed = true;
        this.ensureEvents();
        this.scan.retryN = 0;
        await this.scan.scan(false, null);
        return EMPTY;
      }
      case 'disconnect': {
        if (cmd.key === undefined) {
          for (const s of this.scan.srcs) s.armed = false;
          await this.release(Array.from(this.insts.values()));
        } else await this.release([this.inst(cmd.key)]);
        this.runChanged();
        return EMPTY;
      }
      case 'log':
        this.tools.log(cmd.plan);
        this.setLogging(cmd.on, cmd.keys);
        return EMPTY;
      case 'panel':
        await this.panel(this.inst(cmd.key), cmd.pause);
        return EMPTY;
      case 'note':
        this.ensureEvents();
        (this.events as EventLog).note(cmd.text);
        return EMPTY;
      case 'download':
        return this.download(cmd.session, cmd.id, cmd.gz === true);
      case 'remove':
        await this.remove(cmd.session, cmd.id);
        return EMPTY;
      case 'forget':
        this.forget(cmd.key);
        return EMPTY;
      case 'hide':
        await this.hide(cmd.key, cmd.forgetPort);
        return EMPTY;
      case 'show':
        this.show(cmd.key);
        return EMPTY;
      case 'forgetHidden':
        await this.forgetHidden(cmd.key);
        return EMPTY;
      case 'stopAll':
        await this.stopAll();
        return EMPTY;
      case 'shutdown':
        await this.shutdown();
        return EMPTY;
      default:
        return this.tools.run(cmd);
    }
  }

  private inst(key: string): Inst {
    const i = this.insts.get(key);
    if (i === undefined) throw new Error(`No instrument ${key}.`);
    return i;
  }

  // --- boot, recovery --------------------------------------------------------------------------------------------

  private async start(): Promise<void> {
    const clock = this.clock;
    let b = this.begin('storage', null, 0);
    try {
      const root = await this.cfg.root();
      this.root = root;
      const time = { wall: this.pc.wall, stampOf: this.pc.stampOf, zone: this.cfg.zone };
      this.store = await BenchStore.open(root, { clock, time, flushMs: this.cfg.flushMs, lock: this.cfg.lock });
    } catch (e) {
      this.boot = 'failed';
      this.problem(`The browser's storage for logs could not be opened: ${errorText(e)}`);
      this.end(b);
      throw e;
    }
    this.end(b);
    const store = this.store;
    store.onReleased(() => this.touch());
    const events = (this.events = new EventLog(store, { clock, pair: this.cfg.tick ?? this.cfg.pair, head: (t) => this.head(t) }));
    b = this.begin('recovering', null, 0);
    try {
      const held = this.cfg.held ? await this.cfg.held() : new Set<string>();
      const alive = (s: string): boolean => s === store.session || held.has(s);
      this.recovered = await recoverFiles(this.root, alive);
      await recoverPending(this.root, alive, (text, s) => events.adopt(text, s));
      await tidy(this.root, alive, this.wall(clock.now()));
      await this.loadRemembered();
    } catch (e) {
      this.problem(`Files of earlier sessions could not be read: ${errorText(e)}`);
    }
    this.end(b);
    this.router = new LinkRouter({ clock, onBound: (bound) => this.onBound(bound), onUnbound: (bound, info, frozen) => this.onUnbound(bound, info, frozen), refuse: (id) => hiddenRecord(this.remembered.get(id.key)) });
    this.boot = 'ready';
    this.touch();
  }

  /** The events file is opened by the first thing worth a line, so a page that is only looked at leaves no file. */
  private ensureEvents(): void {
    (this.events as EventLog).start();
    this.touch();
  }

  /** The head of every events file: who is there and in what state, so a file is read without the one before. */
  private head(t: number): void {
    const events = this.events as EventLog;
    // By key, so the head does not depend on which port answered first.
    for (const i of Array.from(this.insts.values()).sort((a, b) => (a.key < b.key ? -1 : 1))) {
      if (i.status === 'absent' || i.status === 'disconnected') continue;
      events.present(t, i.identity, i.port ?? '', i.status, i.logging, this.tools.names.get(i.key));
      // Only a state read on the present link; one still being read makes its own `state` line.
      const m = i.meterDrv === null ? null : i.meterDrv.state;
      const s = i.supplyDrv === null ? null : i.supplyDrv.state;
      if (m !== null) events.line(t, i.key, 'state', meterStateText(m));
      else if (s !== null) events.line(t, i.key, 'state', supplyStateText(s));
    }
  }

  /** One instrument the visitor disconnected, connected again from its own panel: its port (found by serial
   * number, as always) and ports nobody is known on; other instruments disconnected by hand stay closed. */
  private async connectOne(i: Inst): Promise<void> {
    if (i.session !== null) return;
    if (i.status === 'frozen') throw new Error(STUCK);
    const src = this.scan.srcs.find((s) => s.sim === i.simulated);
    if (src === undefined) throw new Error(i.simulated ? 'The simulated instruments are switched off.' : 'Web Serial is not available here: only the simulated instruments work.');
    src.armed = true;
    this.ensureEvents();
    this.scan.retryN = 0;
    await this.scan.scan(false, src, i.key);
    if (i.session === null) throw new Error(`${i.key} did not answer on a free port: is it plugged in and switched on? "Connect all" looks on every port.`);
  }

  private async loadRemembered(): Promise<void> {
    const list = await readRemembered(this.root as DirLike, REMEMBERED_FILE);
    for (const r of list) this.remembered.set(r.key, r);
    this.tools.names.load(list);
  }

  private saveRemembered(): void {
    if (this.saveDue) return;
    this.saveDue = true;
    this.saving = this.saving.then(async () => {
      this.saveDue = false;
      try {
        await writeRemembered(this.root as DirLike, REMEMBERED_FILE, this.tools.names.into(Array.from(this.remembered.values())));
      } catch (e) {
        this.problem(`${REMEMBERED_FILE}: ${errorText(e)}`);
      }
    });
  }

  // --- ports (the rest is in scan.ts) --------------------------------------------------------------------------

  private async simulate(on: boolean, test?: SimTest): Promise<void> {
    if (on) {
      if (this.simSrc === null) {
        this.simSrc = this.scan.add(this.cfg.sim(this.clock, { streaming: test === 'stream', ownLog: test === 'own-log', sensor: test === 'sensor' }), true);
        this.ensureEvents();
        (this.events as EventLog).line(this.clock.now(), SESSION, 'note', 'simulated instruments added: their readings are made up by this tool (serial numbers starting with SIM)');
      }
      if (test === 'idle') return;
      this.scan.want = null;
      this.simSrc.armed = true;
      await this.scan.scan(false, this.simSrc);
      return;
    }
    const src = this.simSrc;
    if (src === null) return;
    src.armed = false;
    const list: Inst[] = [];
    for (const i of this.insts.values()) if (i.rec !== null && i.rec.src === src) list.push(i);
    await this.release(list);
    this.runChanged();
    await this.scan.scans;
    this.scan.remove(src);
    this.simSrc = null;
    for (const i of list) {
      if (i.session === null) {
        i.rec = null;
        this.setStatus(i, 'disconnected');
      }
    }
    (this.events as EventLog).line(this.clock.now(), SESSION, 'note', 'simulated instruments removed');
    this.touch();
  }

  // --- instruments -----------------------------------------------------------------------------------------------

  private onBound(bound: Bound): void {
    const rec = this.scan.byId.get(bound.label);
    if (rec === undefined) throw new Error(`No port ${bound.label}.`);
    const now = this.clock.now();
    const id = bound.identity;
    let inst = this.insts.get(bound.key);
    if (inst === undefined) {
      inst = newInst(bound.key, id, rec, now);
      this.insts.set(bound.key, inst);
    }
    const i = inst;
    i.identity = id;
    i.simulated = rec.handle.simulated;
    i.rec = rec;
    i.port = rec.handle.label;
    i.usb = rec.handle.usb;
    i.session = bound.session;
    this.tools.debug.bound(i.key, bound.session); // G2: tapped while the debug log's links or scpi is on
    i.metered = rec.metered;
    i.leaving = false;
    i.faulted = false;
    i.message = '';
    i.reason = null;
    i.raw = '';
    this.note(i.key, { t: now, kind: this.diag.has(i.key) ? 'back' : 'connect', message: `Identified on ${rec.handle.label}.`, raw: id.idn });
    i.lastSeen = this.wall(now);
    i.aT = i.bT = now;
    i.aN = i.bN = i.n;
    rec.key = bound.key;
    // BL547: `PORT_TRIES` counts tries in a row that did not bind; a bind starts it again, so an instrument that
    // stops answering now and then is tried afresh after each end (run 5's PT100 meter gave up after its fourth).
    rec.tries = 0;
    this.scan.set(rec, 'bound', '');
    const events = this.events as EventLog;
    const store = this.store as BenchStore;
    events.connect(now, id, rec.handle.label, this.tools.names.get(i.key));
    if (!i.simulated) {
      this.remembered.set(i.key, { key: i.key, model: id.model, serial: id.serial, firmware: id.firmware, driver: id.driver, usb: i.usb, lastSeen: i.lastSeen });
      this.saveRemembered();
    }
    const identity = { model: id.model, serial: id.serial, firmware: id.firmware };
    // BL553: bound again before the old link's end was settled: the first reading is written all the same.
    if (i.log !== null) i.log.linkEnded();
    // A driver notices its closed link only at its next poll, perhaps after the instrument is bound again: a fault
    // of an earlier life (`i.session` is another) is written down and closes nothing.
    if (id.driver === 'hmc8012') {
      if (i.log === null) i.log = new MeterLog(store, events, identity, this.tools.plans.options(i.key));
      const log = i.log as MeterLog;
      i.meterDrv = new Hmc8012(bound.session, {
        clock: this.clock,
        onReading: (r: MeterReading) => {
          i.n++;
          i.lastT = r.t;
          i.text = r.text;
          i.value = r.value;
          if (i.logging) {
            log.reading(r);
            if (log.file !== i.file) this.fileChanged(i);
          }
          if (!this.liveFlag) this.liveDirty();
        },
        onEvent: (e: MeterEvent) => {
          if (e.kind === 'state') {
            if (e.previous === null && i.suspect) {
              i.suspect = false;
              if (i.meter !== null && meterPowerCycled(i.meter, e.state)) log.powerCycled(e.t);
            }
            i.meter = e.state;
          }
          log.event(e);
          this.tools.debug.event(i.key, e);
          this.notes(i.key, meterNotes(e));
          if (e.kind === 'fault' && e.fatal && i.session === bound.session) this.dropLink(i, e.message);
          this.touch();
        },
      });
    } else if (id.driver === 'hmc8042') {
      if (i.log === null) i.log = new SupplyLog(store, events, identity, this.tools.plans.options(i.key));
      const log = i.log as SupplyLog;
      i.supplyDrv = new Hmc8042(bound.session, {
        clock: this.clock,
        onReading: (r: SupplyReading) => {
          i.n++;
          i.lastT = r.t;
          i.channels = r.text;
          i.anyLive = r.anyLive;
          if (i.logging) {
            log.reading(r);
            if (log.file !== i.file) this.fileChanged(i);
          }
          if (!this.liveFlag) this.liveDirty();
        },
        onEvent: (e: SupplyEvent) => {
          if (e.kind === 'state') {
            if (i.suspect) {
              i.suspect = false;
              if (i.supply !== null && supplyPowerCycled(i.supply, e.state)) log.powerCycled(e.t);
            }
            i.supply = e.state;
          }
          log.event(e);
          this.tools.debug.event(i.key, e);
          this.notes(i.key, supplyNotes(e));
          if (e.kind === 'fault' && e.fatal && i.session === bound.session) this.dropLink(i, e.message);
          this.touch();
        },
      });
    }
    if (this.runAll && !i.logging && !i.optOut && i.log !== null) {
      i.logging = true;
      events.line(now, i.key, 'auto-start', 'connected while a run started with "Start all" was going: its logging started by itself');
    }
    this.tools.plans.pace(i.key);
    this.setStatus(i, 'starting');
    void this.startDriver(i);
  }

  /** Reads the state (D39) and starts polling; an instrument paused for its front panel stays paused. */
  private async startDriver(i: Inst): Promise<void> {
    const gen = ++i.gen;
    const drv = i.meterDrv ?? i.supplyDrv;
    if (drv === null) {
      this.setStatus(i, 'connected'); // an instrument without a driver: identified, nothing more is sent
      return;
    }
    const b = this.begin('reading-state', i.key, 0);
    try {
      if (i.paused) {
        await drv.readState();
        await drv.pause();
      } else await drv.start();
      if (gen === i.gen && i.status === 'starting') this.setStatus(i, i.paused ? 'paused' : 'connected');
      if (gen === i.gen && i.status === 'connected') this.tools.connected(i.key); // M4: its clock, measured once
    } catch (e) {
      if (gen === i.gen) this.dropLink(i, errorText(e));
    }
    this.end(b);
  }

  /** The instrument stopped answering: its link is closed (the close raced by the session) and tried again. */
  private dropLink(i: Inst, message: string): void {
    i.raw = message;
    const s = i.session;
    if (s === null || !s.open) return;
    i.faulted = true;
    void s.close('The instrument stopped answering.');
  }

  /** The link ended: the drivers are let go of here, the end is settled by scan.ts (F4, findings 9 and 10). */
  private onUnbound(bound: Bound, info: CloseInfo, frozen: boolean): void {
    const i = this.insts.get(bound.key);
    const rec = this.scan.byId.get(bound.label);
    const now = this.clock.now();
    if (i === undefined) {
      (this.events as EventLog).disconnect(now, bound.key, info, frozen);
      return;
    }
    if (i.meterDrv !== null) i.meter = i.meterDrv.state ?? i.meter;
    if (i.supplyDrv !== null) i.supply = i.supplyDrv.state ?? i.supply;
    // BL553: an on-change log writes the reading it held back and writes the first one after the link whatever it is.
    if (i.log !== null) i.log.linkEnded();
    i.session = null;
    i.meterDrv = null;
    i.supplyDrv = null;
    i.metered = null;
    i.gen++;
    if (rec !== undefined) rec.metered = null;
    this.scan.unbound(i, rec, info, frozen, now);
  }

  private note(key: string, n: DiagNote): void {
    this.diag.add(key, this.wall(n.t), n);
    this.touch();
  }

  private notes(key: string, list: DiagNote[]): void {
    for (const n of list) this.note(key, n);
  }

  private debug(entries?: number): DebugReport {
    const extras = new Map<string, InstrumentExtra>();
    for (const i of this.insts.values()) extras.set(i.key, instrumentExtra(i));
    return debugReport({ snapshot: this.snapshot(), pair: this.cfg.pair(), offsetMs: this.offset, protocol: PROTOCOL, extras, diag: this.diag, entries });
  }

  private setStatus(i: Inst, status: InstrumentStatus): void {
    if (i.status !== status) {
      i.status = status;
      i.since = this.wall(this.clock.now());
    }
    this.touch();
  }

  private fileChanged(i: Inst): void {
    i.file = i.log === null ? null : i.log.file;
    this.touch();
  }

  // --- logging, pause, stop --------------------------------------------------------------------------------------

  private setLogging(on: boolean, keys: string[] | undefined): void {
    const now = this.clock.now();
    if (on && this.logSince === null) this.pc.restart(); // no log runs: the PC's time at once, should it have been set
    const list = keys === undefined ? Array.from(this.insts.values()) : keys.map((k) => this.inst(k));
    for (const i of list) {
      if (i.log === null) {
        if (keys !== undefined) throw new Error(`${i.key} has no driver: it cannot be logged.`);
        continue;
      }
      if (on) {
        if (!loggable(i)) {
          if (keys !== undefined) throw new Error(`${i.key} is not connected: connect it first.`);
          continue;
        }
        i.logging = true;
        i.optOut = false;
      } else {
        // Stopped by hand in a "Start all" run: it stays stopped when it reconnects.
        i.optOut = keys !== undefined && this.runAll;
        i.logging = false;
        i.log.stop(now);
        i.file = null;
      }
      this.tools.plans.pace(i.key);
    }
    if (keys === undefined) this.runAll = on && this.logging;
    if (on) this.ensureEvents(); // after the flags, so that a new file's head says who is logging
    this.runChanged();
  }

  /** After anything that may have started the first log or stopped the last one. When the last log stops the
   * events file is closed too, so it can be downloaded with the data files without a reload; events from then on
   * are kept and written at the head of the next one (events.ts). */
  private runChanged(): void {
    const logging = this.logging;
    if (logging && this.logSince === null) this.logSince = this.wall(this.clock.now());
    else if (!logging && this.logSince !== null) {
      this.logSince = null;
      this.runAll = false;
      for (const i of this.insts.values()) i.optOut = false;
      (this.events as EventLog).stop();
    }
    this.touch();
  }

  private async panel(i: Inst, pause: boolean): Promise<void> {
    const drv = i.meterDrv ?? i.supplyDrv;
    if (drv === null || (i.status !== 'connected' && i.status !== 'paused')) throw new Error(`${i.key} is not connected.`);
    if (pause === i.paused) return;
    const b = this.begin('panel', i.key, 0);
    try {
      if (pause) {
        i.paused = true;
        await drv.pause();
        if (i.status === 'connected') this.setStatus(i, 'paused');
      } else {
        await drv.resume();
        i.paused = false;
        if (i.status === 'paused') this.setStatus(i, 'connected');
      }
    } finally {
      this.end(b);
    }
  }

  /** Gives the front panels back and closes the links, all at once: one that hangs holds up nobody else. */
  private async release(list: Inst[]): Promise<void> {
    if (list.length === 0) return;
    const b = this.begin('stopping', list.length === 1 ? list[0].key : null, list.length);
    await Promise.all(
      list.map(async (i) => {
        await this.releaseOne(i);
        b.done++;
        this.touch();
      }),
    );
    this.end(b);
  }

  private async releaseOne(i: Inst): Promise<void> {
    i.leaving = true;
    i.logging = false;
    i.paused = false;
    const s = i.session;
    if (s !== null && s.open) {
      this.setStatus(i, 'stopping');
      const drv = i.meterDrv ?? i.supplyDrv;
      // The supply's selected channel back, then SYST:LOC (D36, D48); a link that does not take them is closed anyway.
      if (drv !== null) await withTimeout(this.clock, drv.stop(), STOP_TIMEOUT_MS, 'stop timed out').catch(() => {});
      await s.close('disconnected');
    }
    if (i.log !== null) i.log.stop(this.clock.now());
    i.file = null;
    const rec = i.rec;
    if (rec !== null && rec.status === 'free' && rec.key === i.key) this.scan.set(rec, 'released', '');
    if (i.status !== 'frozen' && i.session === null) this.setStatus(i, 'disconnected');
  }

  private async stopAll(): Promise<void> {
    await this.scan.halt();
    await this.release(Array.from(this.insts.values()));
    this.runChanged();
  }

  private async shutdown(): Promise<void> {
    const b = this.begin('shutdown', null, 0);
    try {
      this.scan.rx.flush(); // BL556: folded receive errors, into the run's events file
      await this.stopAll();
      this.scan.dispose();
      this.simSrc = null;
      (this.events as EventLog).stop(true);
      await this.saving;
      await this.tools.end();
      await (this.store as BenchStore).shutdown();
    } finally {
      this.boot = 'ended';
      this.end(b);
      if (this.cancelPost !== null) this.cancelPost();
      this.cancelPost = null;
      this.stateDirty = true;
    }
  }

  // --- files -----------------------------------------------------------------------------------------------------

  private async download(session: string, id: string, gz: boolean): Promise<Extra> {
    const store = this.store as BenchStore;
    const b = this.begin('download', id, 0);
    try {
      return await (this.tools.debug.owns(id) ? this.tools.debug.blob(id, gz) : fileBlob(store, this.recovered, session, id, gz));
    } finally {
      this.end(b);
    }
  }

  private async remove(session: string, id: string): Promise<void> {
    const store = this.store as BenchStore;
    // BL525: not while its copy to the folder runs (the join or save would fail with the file gone).
    const busy = this.tools.folder.deleteRefusal(session, id);
    if (busy !== null) throw new Error(busy);
    const b = this.begin('deleting', id, 0);
    try {
      await (this.tools.debug.owns(id) ? this.tools.debug.remove(id) : removeFile(store, this.recovered, session, id, this.wall(this.clock.now())));
    } finally {
      this.end(b);
    }
  }

  private forget(key: string): void {
    const i = this.insts.get(key);
    if (i !== undefined) {
      if (i.session !== null) throw new Error(`${key} is connected: disconnect it first.`);
      if (i.log !== null) i.log.stop(this.clock.now());
      this.insts.delete(key);
      this.runChanged();
    }
    this.tools.names.delete(key);
    if (this.remembered.delete(key)) this.saveRemembered();
    this.touch();
  }

  // --- removed (hidden) instruments, C6 (hidden.ts) ---------------------------------------------------------------

  /** Remove: hidden first (an identify under way is refused from now on), then its link released and its log
   * stopped; it leaves the list. `forgetPort` (the owner after R4): forgotten completely as well, as "Forget
   * completely" does: not listed under Hidden instruments, the port's permission given up now when the port is there,
   * else when next seen; it comes back only through Add instrument. */
  private async hide(key: string, forgetPort: boolean): Promise<void> {
    const i = this.insts.get(key);
    const was = this.remembered.get(key);
    if (i === undefined && (was === undefined || was.gone === true)) throw new Error(`No instrument ${key}.`);
    const simulated = i !== undefined ? i.simulated : was?.simulated === true;
    let r: Remembered;
    if (was !== undefined) r = was;
    else {
      const id = (i as Inst).identity;
      r = { key, model: id.model, serial: id.serial, firmware: id.firmware, driver: id.driver, usb: (i as Inst).usb, lastSeen: (i as Inst).lastSeen };
      this.remembered.set(key, r);
    }
    r.hidden = true;
    if (simulated) r.simulated = true;
    if (i !== undefined) {
      if (i.session !== null) await this.release([i]);
      if (i.rec !== null) this.scan.hideOn(i.rec, key);
      if (i.log !== null) i.log.stop(this.clock.now());
      i.logging = false;
      this.insts.delete(key);
      this.runChanged();
    }
    if (forgetPort && !simulated) {
      await this.forgetHidden(key);
      return;
    }
    this.saveRemembered();
    this.touch();
  }

  /** Back in the list at the next "Connect all" or port event, as any remembered instrument. */
  private show(key: string): void {
    const r = this.remembered.get(key);
    if (r === undefined || !listedHidden(r)) throw new Error(`${key} is not hidden.`);
    if (r.simulated === true) this.remembered.delete(key); // the simulated ones are remembered only while hidden
    else {
      delete r.hidden;
      delete r.forgetPort;
    }
    this.scan.shown(key);
    this.saveRemembered();
    this.touch();
  }

  /** "Forget completely": out of every list with its name; the port's permission now, or when it is next seen. */
  private async forgetHidden(key: string): Promise<void> {
    const r = this.remembered.get(key);
    if (r === undefined || !listedHidden(r)) throw new Error(`${key} is not hidden.`);
    this.tools.names.delete(key);
    const rec = r.simulated === true ? undefined : this.scan.recOf(key);
    if (r.simulated === true) this.remembered.delete(key);
    else if (rec !== undefined) {
      await dropPermission(this.scan, rec, (t) => this.problem(t));
      this.remembered.delete(key);
    } else {
      r.gone = true;
      r.forgetPort = true;
    }
    this.saveRemembered();
    this.touch();
  }

  /** A hidden instrument identified on a port (and closed again by the router): nothing shown or logged; a
   * permission waiting to be given up is given up now. */
  private async seenHidden(rec: PortRec, id: Instrument): Promise<void> {
    const r = this.remembered.get(id.key);
    if (r === undefined) return;
    if (rec.granted === true) {
      // The owner after R4: the visitor picked this port in the browser's list just now (Add instrument). A hidden or
      // forgotten instrument on it comes back as if connected for the first time: its record and name go, nothing is
      // given up, and the port is opened again at once.
      rec.granted = false;
      this.remembered.delete(id.key);
      this.tools.names.delete(id.key);
      this.saveRemembered();
      this.scan.shown(id.key);
      this.touch();
      void this.scan.scan(false, null, id.key);
      return;
    }
    r.lastSeen = this.wall(this.clock.now());
    r.firmware = id.firmware;
    r.usb = rec.handle.usb;
    if (r.forgetPort === true) {
      await dropPermission(this.scan, rec, (t) => this.problem(t));
      delete r.forgetPort;
      if (r.gone === true) this.remembered.delete(id.key);
    }
    this.saveRemembered();
    this.touch();
  }

  // --- what the page gets ----------------------------------------------------------------------------------------

  /** The PC's time of a stamp, by its clock now: `offset`, the files' scale, is seconds off after days. */
  private wall(t: number): number {
    return Math.round(t + this.wallOffset());
  }

  private wallOffset(): number {
    const p = this.cfg.pair();
    return p.wall - p.stamp;
  }

  private problem(text: string): void {
    this.problems.push(text);
    if (this.problems.length > 20) this.problems.shift();
    this.touch();
  }

  private begin(what: BusyView['what'], key: string | null, total: number): BusyView {
    const b: BusyView = { id: ++this.busyId, what, key, done: 0, total, since: this.wall(this.clock.now()) };
    this.busy.push(b);
    this.touch();
    return b;
  }

  private end(b: BusyView): void {
    const at = this.busy.indexOf(b);
    if (at >= 0) this.busy.splice(at, 1);
    this.touch();
  }

  private touch(): void {
    this.stateDirty = true;
    this.arm();
  }

  private liveDirty(): void {
    this.liveFlag = true;
    this.arm();
  }

  private arm(): void {
    if (this.cancelPost !== null || this.boot === 'ended') return;
    const wait = this.lastPost + this.liveMs - this.clock.now();
    this.cancelPost = this.clock.timer(wait > 0 ? wait : 0, this.emit);
  }

  private readonly emit = (): void => {
    this.cancelPost = null;
    this.lastPost = this.clock.now();
    if (this.stateDirty) this.cfg.post({ type: 'state', state: this.snapshot() });
    else if (this.liveFlag) this.cfg.post({ type: 'live', t: this.wall(this.lastPost), live: this.liveViews() });
    this.stateDirty = false;
    this.liveFlag = false;
  };

  /** Posts the snapshot now if anything changed (before a `done`). */
  private flush(): void {
    if (!this.stateDirty) return;
    if (this.cancelPost !== null) this.cancelPost();
    this.emit();
  }

  private liveViews(): LiveView[] {
    const now = this.clock.now();
    const out: LiveView[] = [];
    for (const i of this.insts.values()) if (i.session !== null || i.log !== null) out.push(liveView(i, now, this.offset));
    return out;
  }

  /** The whole state, as the page gets it. */
  snapshot(): Snapshot {
    const now = this.clock.now();
    const store = this.store;
    const ports = this.scan.views();
    const instruments: InstrumentView[] = [];
    let logging = false;
    for (const i of this.insts.values()) {
      if (i.logging) logging = true;
      const next = this.scan.nextTry(i);
      instruments.push(instrumentView(i, this.wall(now), this.diag.summary(i.key), this.tools.names.get(i.key), next === null ? null : this.wall(next)));
    }
    for (const r of this.remembered.values()) if (!this.insts.has(r.key) && !hiddenRecord(r) && r.simulated !== true) instruments.push(absentView(r, this.tools.names.get(r.key)));
    const files = fileViews(store !== null && this.boot !== 'ended' ? store.list() : [], this.recovered).concat(this.tools.debug.files());
    const stopAt = this.tools.views(instruments);
    const problems = store === null ? this.problems.slice() : store.errors.slice(-10).concat(this.problems);
    return {
      version: PROTOCOL, seq: ++this.seq, t: this.wall(now), boot: this.boot, session: store === null ? null : store.session, serial: this.cfg.ports !== null,
      simulated: this.simSrc !== null, armed: this.scan.armed, logging, logSince: this.logSince, runAll: this.runAll, busy: this.busy.map((b) => ({ ...b })), ports, instruments,
      hidden: hiddenViews(this.remembered, this.scan, this.tools.names), files, live: this.liveViews(), folder: this.tools.folder.view(), stopAt, problems, debug: this.tools.debug.view(),
    };
  }
}
