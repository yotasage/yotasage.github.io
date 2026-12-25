// The page's end of the bench worker: commands as promises, the state as one object to subscribe to. Runs in Node
// too (the tests put it straight on a core); spawn.ts makes the real worker.

import { PROTOCOL, type ClocksReply, type CombineReply, type StickReply, type Command, type ConsoleReply, type DebugMarkReply, type DebugReport, type DebugStartMeta, type DiagnosticsReply, type FileRef, type LiveView, type PlanLevels, type SimTest, type Snapshot, type WorkerMessage } from './protocol';
import type { CompressPolicy } from '../log/compressPolicy';
import type { LogPlan } from '../log/plan';
import type { CategoryId, DebugSettings, RelayBatch, TraceMode } from '../../debuglog';

type Extra = { blob?: Blob; name?: string; diagnostics?: DiagnosticsReply; debug?: DebugReport; console?: ConsoleReply; combined?: CombineReply; clocks?: ClocksReply; stick?: StickReply; mark?: DebugMarkReply };

/** What the client needs of a Worker. */
export interface WorkerLike {
  postMessage(message: Command): void;
  onmessage: ((e: { data: unknown }) => void) | null;
  onerror: ((e: unknown) => void) | null;
  terminate(): void;
}

/** What the page renders. A new object for every message, so it can be used as React state as it is. */
export interface BenchView {
  /** The last snapshot (modules-worker.md); null before the first. */
  state: Snapshot | null;
  /** The newest numbers per instrument key (from the snapshot or a later live message). */
  live: ReadonlyMap<string, LiveView>;
  /** Any instrument is logging: hold the page's Web Lock and wake lock while true (D38, D51). */
  logging: boolean;
  /** The worker died or reported an error nobody caught; null when all is well. */
  error: string | null;
}

export interface BenchSupport {
  /** Dedicated module workers and the origin's private storage (needed for anything at all). */
  worker: boolean;
  storage: boolean;
  /** Web Serial (needed for real instruments; the simulated ones work without). */
  serial: boolean;
  /** Why the tool cannot run here, in plain words; null when it can. */
  message: string | null;
}

/** What this browser has. The storage's sync access handles can only be tested in the worker: when they are
 * missing, `start()` rejects and the snapshot's `boot` is `failed` with the reason in `problems`. */
export function benchSupport(env: { Worker?: unknown; navigator?: { serial?: unknown; storage?: { getDirectory?: unknown } } } = globalThis as never): BenchSupport {
  const worker = typeof env.Worker === 'function';
  const nav = env.navigator;
  const storage = !!nav && !!nav.storage && typeof nav.storage.getDirectory === 'function';
  const serial = !!nav && !!nav.serial;
  const message = !worker
    ? 'This browser cannot run the tool: it has no web workers.'
    : !storage
      ? 'This browser cannot run the tool: it has no private file storage for the logs (not available in private windows of some browsers).'
      : null;
  return { worker, storage, serial, message };
}

interface Waiting {
  resolve(m: Extra): void;
  reject(e: Error): void;
}

export class BenchClient {
  view: BenchView = { state: null, live: new Map(), logging: false, error: null };
  private readonly waiting = new Map<number, Waiting>();
  private readonly listeners: ((view: BenchView) => void)[] = [];
  private req = 0;
  private dead = false;

  constructor(private readonly worker: WorkerLike) {
    worker.onmessage = (e) => this.take(e.data as WorkerMessage);
    worker.onerror = (e) => {
      const text = e && typeof e === 'object' && 'message' in e && typeof (e as { message: unknown }).message === 'string' ? (e as { message: string }).message : 'unknown error';
      this.die(`The tool's worker stopped: ${text}`);
    };
  }

  /** Any instrument is logging. */
  get logging(): boolean {
    return this.view.logging;
  }

  /** Calls `fn` with the view now and after every message; returns a function that stops it. */
  subscribe(fn: (view: BenchView) => void): () => void {
    this.listeners.push(fn);
    fn(this.view);
    return () => {
      const i = this.listeners.indexOf(fn);
      if (i >= 0) this.listeners.splice(i, 1);
    };
  }

  // Commands: each resolves when the worker has done it (the view already shows the result) and rejects with the
  // worker's reason.

  /** Opens the storage and finds files of earlier sessions. Sends nothing to any instrument. */
  start(): Promise<void> {
    return this.send({ type: 'hello', req: 0, version: PROTOCOL });
  }
  /** "Connect all" (also the entry point for connect-on-load, B1b): call after `requestPort` gave a new port, too. */
  connect(key?: string, options?: { added?: boolean }): Promise<void> {
    return this.send({ type: 'connect', req: 0, key, added: options?.added === true });
  }
  simulate(on: boolean, test?: SimTest): Promise<void> {
    return this.send({ type: 'simulate', req: 0, on, test });
  }
  disconnect(key?: string): Promise<void> {
    return this.send({ type: 'disconnect', req: 0, key });
  }
  /** M1 (D70, D71): `plan` per instrument key, the rate and format of its log from this start (a log that runs
   * takes it at its next start). */
  startLog(keys?: string[], plan?: Record<string, LogPlan>): Promise<void> {
    return this.send({ type: 'log', req: 0, on: true, keys, plan });
  }
  /** BL530: the page's plan settings, sent whenever they change: an instrument's next log takes its plan from them
   * (also one that first connects during a "Start all" run). */
  plans(levels: PlanLevels): Promise<void> {
    return this.send({ type: 'plans', req: 0, levels });
  }
  /** BL552: "Compress finished files", sent when the worker is ready and at every change; BL558: per file type
   * (`policy`, which then rules). */
  compress(on: boolean, live = false, batchMs?: number, policy?: CompressPolicy): Promise<void> {
    return this.send({ type: 'compress', req: 0, on, live, batchMs, policy });
  }
  stopLog(keys?: string[]): Promise<void> {
    return this.send({ type: 'log', req: 0, on: false, keys });
  }
  panel(key: string, pause: boolean): Promise<void> {
    return this.send({ type: 'panel', req: 0, key, pause });
  }
  note(text: string): Promise<void> {
    return this.send({ type: 'note', req: 0, text });
  }
  remove(session: string, id: string): Promise<void> {
    return this.send({ type: 'remove', req: 0, session, id });
  }
  forget(key: string): Promise<void> {
    return this.send({ type: 'forget', req: 0, key });
  }
  /** C6 (Remove): disconnects it if connected (ask the long-run question first), hides it; `forgetPort` also gives
   * up the browser's permission for its port (now, or when the port is next identified). */
  hide(key: string, forgetPort = false): Promise<void> {
    return this.send({ type: 'hide', req: 0, key, forgetPort });
  }
  /** C6: a hidden instrument back in the list at the next "Connect all" or port event. */
  show(key: string): Promise<void> {
    return this.send({ type: 'show', req: 0, key });
  }
  /** C6 ("Forget completely"): a hidden instrument out of every list; its port's permission given up. */
  forgetHidden(key: string): Promise<void> {
    return this.send({ type: 'forgetHidden', req: 0, key });
  }
  stopAll(): Promise<void> {
    return this.send({ type: 'stopAll', req: 0 });
  }
  /** The file's bytes (a Blob backed by the stored file, not a copy in memory; BL552: a file kept compressed is
   * decompressed, in memory) and its name; with `gz` as gzip, named `<name>.gz`. */
  async download(session: string, id: string, gz = false): Promise<{ blob: Blob; name: string }> {
    const m = await this.ask({ type: 'download', req: 0, session, id, gz });
    if (!m.blob) throw new Error('The worker sent no file.');
    return { blob: m.blob, name: m.name ?? id };
  }
  /** X2 (W1): the diagnostic entries since connect, of one instrument or all; `since` a `seq` for only newer
   * ones, `limit` the newest so many per instrument. Works in any state of the worker. */
  async diagnostics(o: { key?: string; since?: number; limit?: number } = {}): Promise<DiagnosticsReply> {
    const m = await this.ask({ type: 'diagnostics', req: 0, ...o });
    if (!m.diagnostics) throw new Error('The worker sent no diagnostics.');
    return m.diagnostics;
  }
  /** X2 (W4): the visitor has seen the warnings of `key` (of all without it) up to `upTo` (an entry's `seq`). */
  ackDiagnostics(upTo: number, key?: string): Promise<void> {
    return this.send({ type: 'ackDiagnostics', req: 0, key, upTo });
  }
  /** X2 (W2): "Copy debug", everything the worker knows now as one JSON-able object. */
  async debug(entries?: number): Promise<DebugReport> {
    const m = await this.ask({ type: 'debug', req: 0, entries });
    if (!m.debug) throw new Error('The worker sent no debug report.');
    return m.debug;
  }
  /** K1 (D64): one read-only query from the console; rejects with the gate's reason when the line is refused (and
   * then nothing was sent). A timeout resolves, with `timeout` and the error queue. */
  async console(key: string, line: string): Promise<ConsoleReply> {
    const m = await this.ask({ type: 'console', req: 0, key, line });
    if (!m.console) throw new Error('The worker sent no reply.');
    return m.console;
  }
  /** K1 (D65): the visitor's name for an instrument ('' takes it away). */
  nickname(key: string, name: string): Promise<void> {
    return this.send({ type: 'nickname', req: 0, key, name });
  }
  /** K1 (D67): "Stop the stream" on a port whose status is `streaming` (`PortView.id`). */
  streamStop(port: string): Promise<void> {
    return this.send({ type: 'streamStop', req: 0, port });
  }
  /** K2 (D68): the folder for the live copy, or null for none; the same folder again is "Reconnect folder". */
  folder(handle: FileSystemDirectoryHandle | null): Promise<void> {
    return this.send({ type: 'folder', req: 0, handle });
  }
  /** K2 (D68): saves a finished or recovered file to the folder, whole. */
  folderSave(session: string, id: string): Promise<void> {
    return this.send({ type: 'folderSave', req: 0, session, id });
  }
  /** M1 (D69): the run (no `keys`) or the instruments named stop logging at `at` (Unix ms) by themselves, as Stop
   * does; null takes the time away. Rejects with the reason for a time past or over 7 days ahead, or when none of
   * them logs (set it right after `startLog`). */
  stopAfter(at: number | null, keys?: string[]): Promise<void> {
    return this.send({ type: 'stopAfter', req: 0, keys, at });
  }
  /** M3 (D73): the combined file of the data files named (this session's finished ones or ones found on load) at
   * one row every `rateMs`; resolves once it is stored (a `combined` file of this session), rejects with the reason a
   * file cannot be combined. Busy `combine` with input rows while it is made. */
  async combine(files: FileRef[], rateMs: number): Promise<CombineReply> {
    const m = await this.ask({ type: 'combine', req: 0, files, rateMs });
    if (!m.combined) throw new Error('The worker sent no combined file.');
    return m.combined;
  }
  /** BL538: stops the combined file being made; its `combine` rejects with "Cancelled." and leaves no file. */
  combineCancel(): Promise<void> {
    return this.send({ type: 'combine', req: 0, action: 'cancel' });
  }
  /** M4 (D74): measures the clocks of the instruments named (default every connected HMC8012 and HMC8042), queries
   * only; one result per instrument (`refused` with the reason for one not connected or paused). Busy `clocks`. */
  async measureClocks(keys?: string[]): Promise<ClocksReply> {
    const m = await this.ask({ type: 'clocks', req: 0, action: 'measure', keys });
    if (!m.clocks) throw new Error('The worker sent no clocks.');
    return m.clocks;
  }
  /** M4 (D75): sets the clocks of `keys` from this computer's clock; a supply only when `supplies` names it too (the
   * visitor ticked it: its own log is not read). A meter whose own log runs is refused. Busy `clocks`. */
  async setClocks(keys: string[], supplies: string[] = []): Promise<ClocksReply> {
    const m = await this.ask({ type: 'clocks', req: 0, action: 'set', keys, supplies });
    if (!m.clocks) throw new Error('The worker sent no clocks.');
    return m.clocks;
  }
  /** M5 (D76): the files on a meter's USB stick (`EXT`) or in its internal memory (`INT`), with rows and estimates; rejects
   * with the reason when they may not be touched now (a supply, logged by the tool, its own log running…). Busy `stick-list`. */
  async stickList(key: string, where: 'EXT' | 'INT' = 'EXT'): Promise<StickReply> {
    const m = await this.ask({ type: 'stick', req: 0, key, action: 'list', where });
    if (!m.stick) throw new Error('The worker sent no list.');
    return m.stick;
  }
  /** M5 (D76): reads a file the meter listed to this computer (a `stick` file); resolves with `read.result` saved,
   * cancelled or failed, rejects when refused. Busy `stick` with bytes. */
  async stickRead(key: string, where: 'EXT' | 'INT', name: string): Promise<StickReply> {
    const m = await this.ask({ type: 'stick', req: 0, key, action: 'read', where, name });
    if (!m.stick) throw new Error('The worker sent no file.');
    return m.stick;
  }
  /** M5: stops keeping the bytes of the read running on the meter; its `stickRead` resolves `cancelled` once the line is quiet. */
  async stickCancel(key: string): Promise<void> {
    await this.ask({ type: 'stick', req: 0, key, action: 'cancel' });
  }
  /** G2: the debug log on with these categories (or, while on, its categories changed); `meta` for its header
   * (`page`, `commit`, `settings`); G6b: `trace`, the SCPI trace's mode (absent: `folded` at a start, unchanged while
   * on). G9a: `settings` (lib/debuglog/settings.ts): at a start the log's, while on its changes (the trace mode from
   * it when `trace` is absent). Resolves once it records; `view.state.debug` shows it. */
  debugStart(categories: readonly CategoryId[], meta?: DebugStartMeta, trace?: TraceMode, settings?: DebugSettings): Promise<void> {
    return this.send({ type: 'debugStart', req: 0, categories: categories.slice(), meta, trace, settings });
  }
  /** G3: reconnect after a reload: these instruments only (keys kept by the page in `sessionStorage`). */
  reconnect(keys: readonly string[]): Promise<void> {
    return this.send({ type: 'reconnect', req: 0, keys: keys.slice() });
  }
  /** G2: the debug log off; resolves once its file is closed (then listed `ready` in `files`). */
  debugStop(): Promise<void> {
    return this.send({ type: 'debugStop', req: 0 });
  }
  /** G7b: Mark now: the last 5 minutes of the SCPI trace as a capture of its own. Resolves with the capture (its id
   * and name), or null while the debug log is off or keeps no captures (the SCPI trace not ticked, or its mode `off`). */
  async debugMark(): Promise<DebugMarkReply | null> {
    const m = await this.ask({ type: 'debugMark', req: 0 });
    return m.mark ?? null;
  }
  /** G2: a batch of the page's `DebugRelay` (its `post`): fire and forget; a refusal (the worker ended) is dropped. */
  debugRelay(batch: RelayBatch): void {
    if (this.dead) return;
    this.send({ type: 'debugRelay', req: 0, batch }).catch(() => {});
  }
  /** Stops everything, closes the files and ends the worker. */
  async shutdown(): Promise<void> {
    try {
      await this.send({ type: 'shutdown', req: 0 });
    } finally {
      this.dead = true;
      this.worker.terminate();
    }
  }

  private async send(cmd: Command): Promise<void> {
    await this.ask(cmd);
  }

  private ask(cmd: Command): Promise<Extra> {
    if (this.dead) return Promise.reject(new Error(this.view.error ?? 'The worker has ended.'));
    cmd.req = ++this.req;
    return new Promise((resolve, reject) => {
      this.waiting.set(cmd.req, { resolve, reject });
      this.worker.postMessage(cmd);
    });
  }

  private take(m: WorkerMessage): void {
    switch (m.type) {
      case 'state': {
        const live = new Map<string, LiveView>();
        for (const l of m.state.live) live.set(l.key, l);
        this.publish({ state: m.state, live, logging: m.state.logging, error: this.view.error });
        break;
      }
      case 'live': {
        const live = new Map(this.view.live);
        for (const l of m.live) live.set(l.key, l);
        this.publish({ ...this.view, live });
        break;
      }
      case 'done': {
        const w = this.waiting.get(m.req);
        if (!w) break;
        this.waiting.delete(m.req);
        // `in`, not `m.ok`: the repo-wide tsconfig (strict off) does not narrow on a boolean
        if ('error' in m) w.reject(new Error(m.error));
        else w.resolve(m);
        break;
      }
      case 'fatal':
        this.publish({ ...this.view, error: m.message });
        break;
    }
  }

  private publish(view: BenchView): void {
    this.view = view;
    for (const fn of this.listeners.slice()) fn(view);
  }

  private die(message: string): void {
    this.dead = true;
    this.publish({ ...this.view, error: message });
    for (const w of this.waiting.values()) w.reject(new Error(message));
    this.waiting.clear();
  }
}
