// The commands of B1b and B2 (K1 on), each in a file of its own, reached from `BenchCore.run` by one line
// (`default: return this.tools.run(cmd)`), so core.ts stays inside its budget. `ToolHost` is what they need of the
// core: the scan's host, the port scan itself, the remembered list, two of the core's own steps and (K2) the store
// and the files found on load, (M1) the core's Stop. M1 also reaches `log` (`plan`), the views and new logs through
// one line each in core.ts.

import type { ClockPair, TimeZone } from '../../serial/logger/format';
import type { ActionName } from '../scpi/policy';
import type { ClocksReply, CombineReply, Command, ConsoleReply, StickReply, DebugMarkReply } from './protocol';
import { Clocks } from './clocks';
import { Combiner } from './combine';
import { packsFinished, readPolicy } from '../log/compressPolicy';
import { Compressor } from './compress';
import { consoleQuery } from './console';
import { BenchDebug, type DebugEnv } from './debuglog';
import { DebugFolderCopy } from './debugfolder';
import { FolderCopy } from './folder';
import { cleanNickname, nicknameRefusal, Nicknames } from './names';
import { LogPlans } from './plans';
import type { InstrumentView } from './protocol';
import type { PortScan, ScanHost } from './scan';
import type { Remembered } from './state';
import type { BenchStore, RecoveredFile } from '../log/store';
import { StickFiles } from './stick';
import { StopTimes } from './stopAfter';
import { streamStop } from './stream';

export interface ToolHost extends ScanHost {
  readonly scan: PortScan;
  readonly remembered: ReadonlyMap<string, Remembered>;
  /** Opens the events file if none is (as a connect does). */
  open(): void;
  /** Writes the remembered list (with the names) soon. */
  save(): void;
  /** K2: the session's store (null before boot) and the files of earlier sessions (the core's own list). */
  store(): BenchStore | null;
  recovered(): RecoveredFile[];
  /** M1: Stop, as the page's (`log { on: false, keys }`): the instruments named, or all. */
  stop(keys?: string[]): void;
  /** M4: the PC's Unix ms of a stamp is `stamp + wallOffset()` (unrounded, read from its clock now), and the local zone. */
  wallOffset(): number;
  readonly zone: TimeZone;
  /** X9 (D81): the actions allowed on instruments that are not simulated (`REAL_ACTIONS_ALLOWED`; a test may list more). */
  readonly realAllowed: readonly ActionName[];
  /** G2: the PC's clock and the stamp clock read together, and what the debug log takes instead of the globals. */
  pair(): ClockPair;
  readonly debugEnv?: DebugEnv;
}

export interface ToolExtra {
  console?: ConsoleReply;
  combined?: CombineReply;
  clocks?: ClocksReply;
  stick?: StickReply;
  mark?: DebugMarkReply;
}

const NONE: ToolExtra = {};

export class BenchTools {
  readonly names = new Nicknames();
  /** K2 (D68): the live copy to a folder. */
  readonly folder: FolderCopy;
  /** M1 (D70, D71): each instrument's log plan. */
  readonly plans: LogPlans;
  /** M1 (D69): "Stop after" of the run and of each instrument. */
  readonly stops: StopTimes;
  /** M3 (D73): the combined file. */
  readonly combiner: Combiner;
  /** M4 (D74, D75): the instruments' clocks. */
  readonly clocks: Clocks;
  /** M5 (D76): the files on the meters. */
  readonly stick: StickFiles;
  /** G2: the opt-in debug log (debuglog.ts). */
  readonly debug: BenchDebug;
  /** BL552: "Compress finished files" (compress.ts). */
  readonly compress: Compressor;

  constructor(private readonly host: ToolHost) {
    this.folder = new FolderCopy(host);
    this.plans = new LogPlans(host);
    this.stops = new StopTimes(host);
    this.clocks = new Clocks(host);
    this.stick = new StickFiles(host, this.clocks);
    this.clocks.blocked = (key) => (this.stick.busy(key) ? 'Its files are being listed or read: wait for that, or cancel it.' : '');
    this.combiner = new Combiner({
      clock: host.clock, store: () => host.store(), recovered: () => host.recovered(), nickname: (key) => this.names.get(key),
      wall: (t) => host.wall(t), begin: (what, key, total) => host.begin(what, key, total), end: (b) => host.end(b), touch: () => host.touch(),
      toFolder: (id) => void this.folder.whole(id),
    });
    this.stick.toFolder = (id) => void this.folder.whole(id);
    this.debug = new BenchDebug(host);
    this.compress = new Compressor(host, this.debug);
    this.folder.gzFor = (kind) => this.compress.folderGz(kind);
    // G10: the debug log's closed parts to the folder, as its folder cell says.
    const copy = new DebugFolderCopy({
      clock: host.clock, debug: this.debug, mode: () => this.compress.current.debug.folder, packs: () => packsFinished(this.compress.current, 'debug'),
      problem: (text) => host.problem(text), touch: () => host.touch(),
    });
    this.folder.debugCopy = copy;
    this.debug.folderState = (id, folder, writing) => copy.fileState(id, folder, writing);
  }

  /** At shutdown, after the files are closed and before the store is: G2 the debug log stopped (its file closed), M3 a combined file being made is stopped (and
   * dropped), then what the folder copy still has to write. */
  async end(): Promise<void> {
    await this.compress.end();
    await this.debug.end();
    this.stops.end();
    this.clocks.end();
    this.stick.end();
    await this.combiner.end();
    return this.folder.end();
  }

  /** M1: before the core starts or stops logs for `log`: the plans it carries, and the stop times of logs that
   * ended (so none carries over into a new run). */
  log(plan: unknown): void {
    this.plans.set(plan);
    this.stops.prune();
  }

  /** M1: the snapshot's instrument views get their plans, sizes an hour and stop times; returns the run's. */
  views(list: InstrumentView[]): number | null {
    // BL552: a file released or a debug part closed since is picked up (after the snapshot is made).
    if (this.compress.enabled) void Promise.resolve().then(() => this.compress.kick());
    // G10: a debug part closed since is copied to the folder (when set and chosen).
    void Promise.resolve().then(() => this.folder.debugCopy?.kick());
    this.plans.views(list);
    const at = this.stops.at();
    for (const v of list) {
      v.stopAt = this.stops.of(v.key);
      v.clock = this.clocks.of(v.key);
      // M6b (BL537): its log cannot start while its files are read.
      if (this.stick.busy(v.key)) {
        v.files = true;
        v.loggable = false;
      }
    }
    return at;
  }

  /** M4: an instrument's driver has read its state after a connect (its clock is measured once). */
  connected(key: string): void {
    this.clocks.connected(key);
  }

  /** M6b (BL537): the core's own commands that would reach a meter whose files are listed or read (Start of its log,
   * Pause reading or Resume, Disconnect; Start all and Disconnect all while any is) are refused with the reason
   * before anything is sent: a line sent into the file's reply would cut it short (rule 1). Stop is never refused. */
  guard(cmd: Command): void {
    let keys: readonly string[] | undefined;
    if (cmd.type === 'log') {
      if (!cmd.on) return;
      keys = cmd.keys;
    } else if (cmd.type === 'panel') keys = [cmd.key];
    else if (cmd.type === 'disconnect') keys = cmd.key === undefined ? undefined : [cmd.key];
    else if (cmd.type === 'hide') keys = [cmd.key];
    else return;
    const key = keys === undefined ? this.stick.first() : keys.find((k) => this.stick.busy(k));
    if (key !== undefined && key !== null) throw new Error(`The files of ${key} are being listed or read: wait for that, or cancel the read (it ends once the meter has finished sending).`);
  }

  /** A command the core does not handle itself. */
  async run(cmd: Command): Promise<ToolExtra> {
    switch (cmd.type) {
      case 'console':
        // M5: a query would wait behind a file reply minutes long (rule 1: nothing is sent into it).
        if (this.stick.busy(cmd.key)) throw new Error('Its files are being listed or read: the console waits until that is done.');
        return { console: await consoleQuery(this.host, cmd.key, String(cmd.line ?? '')) };
      case 'nickname':
        this.nickname(cmd.key, String(cmd.name ?? ''));
        return NONE;
      case 'streamStop':
        await streamStop(this.host, cmd.port);
        return NONE;
      case 'folder':
        await this.folder.set(cmd.handle);
        return NONE;
      case 'folderSave':
        await this.folder.save(cmd.session, cmd.id);
        return NONE;
      case 'combine':
        if (cmd.action === 'cancel') {
          this.combiner.cancel();
          return NONE;
        }
        return { combined: await this.combiner.run(cmd.files, cmd.rateMs) };
      case 'compress':
        this.compress.set(cmd.on === true, cmd.live === true, typeof cmd.batchMs === 'number' ? cmd.batchMs : undefined, cmd.policy === undefined ? undefined : readPolicy(cmd.policy));
        return NONE;
      case 'plans':
        this.plans.setLevels(cmd.levels);
        this.host.touch();
        return NONE;
      case 'clocks':
        return { clocks: cmd.action === 'set' ? await this.clocks.set(cmd.keys, cmd.supplies) : await this.clocks.measure(cmd.keys) };
      case 'stick':
        return { stick: await this.stick.run(cmd.key, cmd.action, cmd.where, cmd.name) };
      case 'stopAfter':
        this.stops.set(cmd.keys, cmd.at === undefined ? null : cmd.at);
        return NONE;
      case 'debugStart':
        await this.debug.start(cmd.categories, cmd.meta, cmd.trace, cmd.settings);
        return NONE;
      case 'debugStop':
        await this.debug.stop();
        return NONE;
      case 'debugRelay':
        this.debug.relay(cmd.batch);
        return NONE;
      case 'debugMark': {
        const mark = this.debug.mark();
        return mark === null ? NONE : { mark };
      }
      default:
        throw new Error(`Unknown command "${(cmd as { type: string }).type}".`);
    }
  }

  private nickname(key: string, raw: string): void {
    const host = this.host;
    if (!host.insts.has(key) && !host.remembered.has(key)) throw new Error(`No instrument ${key}.`);
    const name = cleanNickname(raw);
    const why = nicknameRefusal(name);
    if (why !== null) throw new Error(why);
    const before = this.names.set(key, name);
    if (before === name) return;
    host.events().line(host.clock.now(), key, 'nickname', `from=${before}; to=${name}`);
    if (host.remembered.has(key)) host.save();
    host.touch();
  }
}
