// The page's side of the serial monitor's worker (S4b, after lib/plotter/worker/host.ts): one SerialClient holds the
// worker (or, when none can be made, the same core on the page over a MessageChannel, D64), a SourceMirror per source
// (the RowSource S5's view draws), the loggers' states and values, the storage events, find and filter lists, and the
// watchdog of D45: a worker that does not answer a ping for 1.5 s while the page's own timer ran on time is "stalled"
// (the page says so within 2 s); `restart()` makes a new worker with the same sources, loggers, queries and folder,
// holds the loggers with a regex that were running ("restart" pause) and marks the gap in each source's new lines.
// Spawning the worker and loading the page core are passed in (spawn.ts), so this file loads in Node and the harness.

import { LineList, ROWS_BASE, type FilterMode, type Query } from './find';
import { SourceMirror, ValueTrack } from './mirror';
import type { LoggerSpec } from '../logging/logger';
import { capturesOf } from '../logging/capture';
import type { Dest } from '../logging/journal';
import type { SerialLike } from './ports';
import type { SerialCore } from './worker/core';
import type {
  Batch, Command, LoggerInfo, LoggerOp, QueryUpdate, RepeatInfo, ReopenKind, Rows, SourceEvent, SourceOptions, SourceSpec, SourceState, StorageEvent,
  WorkerEvent, WorkerStats,
} from './worker/protocol';

export interface WorkerLike {
  postMessage(msg: unknown, transfer?: Transferable[]): void;
  terminate(): void;
  onmessage: ((ev: MessageEvent) => void) | null;
  onerror: ((ev: ErrorEvent) => void) | null;
  onmessageerror?: ((ev: MessageEvent) => void) | null;
}

export interface ClientOptions {
  /** Makes the dedicated worker; absent or failing → the page core. */
  spawn?: (() => WorkerLike) | null;
  /** Loads the core for the page fallback (`await import`, spawn.ts). */
  loadCore: () => Promise<typeof SerialCore>;
  /** The page's `navigator.serial` for the fallback (default: the global one). */
  serial?: SerialLike | null;
  /** Open the journal (S3b); default true. */
  journal?: boolean;
  dest?: Dest;
  forceLocal?: boolean;
  readyTimeoutMs?: number;
  /** D45: no answer for this long → stalled (default 1500 ms), checked every `pingMs` (250). */
  watchdogMs?: number;
  pingMs?: number;
  /** SourceMirror's row blocks (default 64). */
  maxBlocks?: number;
  /** Harness only: the core spins to stand for a CPU this many times slower. */
  cpuFactor?: number;
}

export interface QueryHandle {
  readonly qid: number;
  readonly source: string;
  /** Sorted line numbers: matches (find) or visible lines (filter). */
  list: LineList;
  scanned: number;
  total: number;
  matches: number;
  done: boolean;
  error: string | null;
  version: number;
}

type Listener<A extends unknown[]> = (...a: A) => void;
interface ClientEvents {
  /** After every batch, with the ms its applying took on the page. */
  batch: [Batch, number];
  loggers: [LoggerInfo[]];
  values: [number, ValueTrack];
  storage: [StorageEvent];
  events: [string, SourceEvent[]];
  state: [string, SourceState];
  query: [QueryHandle];
  /** The worker has not answered for `ms`. */
  stall: [number];
  /** It answers again (no restart needed). */
  answer: [];
  /** A new worker took over after `ms` without an answer. */
  restart: [number];
  /** Repeats that sent or ended (D110); `SerialClient.repeats` already holds the running ones. */
  repeats: [RepeatInfo[]];
}

interface Host {
  readonly kind: 'worker' | 'local';
  post(msg: Command, transfer?: Transferable[]): void;
  dispose(): void;
}

const READY_MS = 10_000;
const KINDS: Record<string, ErrorConstructor> = { SyntaxError, TypeError, RangeError };
/** A worker's error as the page's own kind (a bad regex rejects with a SyntaxError, as LoggerSet.add throws). */
const remoteError = (name: string, message: string): Error => {
  const K = KINDS[name];
  return K ? new K(message) : Object.assign(new Error(message), { name });
};
const now = (): number => performance.now();
const hasRegex = (s: LoggerSpec): boolean => capturesOf(s).some((c) => c.kind === 'regex' || c.lines?.some((x) => x.regex)) || !!s.rule?.steps?.some((x) => x.regex);

export class SerialClient {
  kind: 'worker' | 'local' = 'worker';
  session: string | null = null;
  /** Why the journal is not open (null when it is). */
  storage: string | null = null;
  readonly mirrors = new Map<string, SourceMirror>();
  readonly values = new Map<number, ValueTrack>();
  loggers: LoggerInfo[] = [];
  /** The running repeats by id (D110): the page's list with Stop. */
  readonly repeats = new Map<string, RepeatInfo>();
  stalled = false;
  /** The last restart: ms without an answer and what failed to come back (logger or source and why). */
  lastRestart: { ms: number; errors: string[] } | null = null;
  /** Receiving: batches applied, total and longest ms, and the last 4096 apply times (the harness's B-RATE row). */
  readonly recv = { batches: 0, total: 0, max: 0, ms: new Float32Array(4096) };

  private host: Host | null = null;
  private req = 0;
  private readonly calls = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  private readonly rowCalls = new Map<number, { mirror: SourceMirror; gen: number; asked: number } | { done: (r: Rows | null) => void }>();
  private readonly listeners = new Map<keyof ClientEvents, Set<Listener<never[]>>>();
  private readonly specs = new Map<string, { spec: SourceSpec; options: SourceOptions; open: boolean }>();
  private readonly loggerSpecs = new Map<number, LoggerSpec>();
  /** U4a (D440): the paused sources and their Pause note, paused again in a restarted worker. */
  private readonly held = new Map<string, string | undefined>();
  /** S5e1: each logger's destination, given again to a restarted worker. */
  private readonly loggerDests = new Map<number, Dest>();
  private nextKey = 1;
  private readonly queries = new Map<number, { h: QueryHandle; cmd: Command }>();
  private nextQid = 1;
  private folderHandle: FileSystemDirectoryHandle | null = null;
  private ping = 0;
  private pingAt = -1;
  private lastTick = 0;
  private lastHeard = 0;
  /** When the worker last answered before the stall (the gap a restart marks). */
  private stallFrom: number | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private ready: (() => void) | null = null;
  private failReady: ((e: Error) => void) | null = null;

  private constructor(private readonly o: ClientOptions) {}

  /** A client over a new worker (or the page core); resolves once the core is ready. */
  static async open(o: ClientOptions): Promise<SerialClient> {
    const c = new SerialClient(o);
    await c.start();
    const ms = o.pingMs ?? 250;
    c.lastTick = now();
    c.timer = setInterval(() => c.watch(), ms);
    (c.timer as { unref?: () => void }).unref?.();
    return c;
  }

  private async start(): Promise<void> {
    const o = this.o;
    if (!o.forceLocal && o.spawn) {
      let w: WorkerLike | null = null;
      try {
        w = o.spawn();
        const host = this.workerHost(w);
        this.host = host;
        await this.handshake(o.readyTimeoutMs ?? READY_MS);
        return;
      } catch {
        w?.terminate();
        this.host = null;
      }
    }
    const Core = await o.loadCore();
    const ch = new MessageChannel();
    const serial = o.serial !== undefined ? o.serial : ((globalThis.navigator as unknown as { serial?: SerialLike })?.serial ?? null);
    const core = new Core({ post: (m, t) => ch.port2.postMessage(m, t ?? []), serial, local: true });
    ch.port2.onmessage = (e) => core.handle(e.data as Command);
    ch.port1.onmessage = (e) => this.receive(e.data as WorkerEvent);
    this.host = {
      kind: 'local',
      post: (m, t) => ch.port1.postMessage(m, t ?? []),
      dispose: () => {
        ch.port1.close();
        ch.port2.close();
      },
    };
    await this.handshake(READY_MS);
  }

  private workerHost(w: WorkerLike): Host {
    w.onmessage = (e) => this.receive(e.data as WorkerEvent);
    w.onerror = (e) => {
      // A script that fails to load ends the handshake at once (the page core takes over).
      if (this.failReady) {
        e.preventDefault?.();
        this.failReady(new Error(e.message || 'the worker failed'));
      }
    };
    return { kind: 'worker', post: (m, t) => w.postMessage(m, t ?? []), dispose: () => w.terminate() };
  }

  private handshake(ms: number): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const t = setTimeout(() => this.failReady?.(new Error(`no ready within ${ms / 1000} s`)), ms);
      (t as { unref?: () => void }).unref?.();
      this.ready = () => {
        clearTimeout(t);
        this.ready = this.failReady = null;
        resolve();
      };
      this.failReady = (e) => {
        clearTimeout(t);
        this.ready = this.failReady = null;
        reject(e);
      };
      this.post({ type: 'init', journal: this.o.journal !== false, dest: this.o.dest, cpuFactor: this.o.cpuFactor });
    });
  }

  // --- events ----------------------------------------------------------------------------------------------------------

  on<K extends keyof ClientEvents>(type: K, fn: Listener<ClientEvents[K]>): () => void {
    let s = this.listeners.get(type);
    if (!s) this.listeners.set(type, (s = new Set()));
    s.add(fn as Listener<never[]>);
    return () => s.delete(fn as Listener<never[]>);
  }

  private emit<K extends keyof ClientEvents>(type: K, ...a: ClientEvents[K]): void {
    const s = this.listeners.get(type);
    if (s) for (const fn of s) (fn as Listener<ClientEvents[K]>)(...a);
  }

  private post(msg: Command, transfer?: Transferable[]): void {
    this.host?.post(msg, transfer);
  }

  private call<T = void>(msg: Command & { req: number }, transfer?: Transferable[]): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.calls.set(msg.req, { resolve: resolve as (v: unknown) => void, reject });
      this.post(msg, transfer);
    });
  }

  private receive(m: WorkerEvent): void {
    this.lastHeard = now();
    if (this.stalled && m.type !== 'ready') {
      this.stalled = false;
      this.emit('answer');
    }
    switch (m.type) {
      case 'ready':
        this.kind = m.local ? 'local' : 'worker';
        this.session = m.session;
        this.storage = m.storage;
        this.ready?.();
        return;
      case 'pong':
        if (m.n === this.ping) this.pingAt = -1;
        return;
      case 'reply': {
        const c = this.calls.get(m.req);
        if (!c) return;
        this.calls.delete(m.req);
        if (m.ok) c.resolve(m.value);
        else {
          const f = m as Extract<WorkerEvent, { type: 'reply'; ok: false }>;
          c.reject(remoteError(f.name, f.message));
        }
        return;
      }
      case 'rows': {
        const r = this.rowCalls.get(m.req);
        this.rowCalls.delete(m.req);
        if (!r) return;
        if ('done' in r) {
          r.done(m.rows);
          return;
        }
        const mc = r as { mirror: SourceMirror; gen: number; asked: number };
        if (mc.gen === mc.mirror.generation) mc.mirror.applyRows(mc.asked, m.rows, m.first);
        return;
      }
      case 'batch':
        return this.apply(m);
    }
  }

  private apply(b: Batch): void {
    const t0 = now();
    for (const sb of b.sources) {
      const m = this.mirrors.get(sb.id);
      if (!m) continue;
      const before = m.state;
      const ev = m.apply(sb);
      if (ev) this.emit('events', sb.id, ev);
      if (m.state !== before) this.emit('state', sb.id, m.state);
    }
    this.post({ type: 'ack', seq: b.seq });
    if (b.queries) for (const u of b.queries) this.applyQuery(u);
    if (b.loggers) {
      this.loggers = b.loggers;
      this.emit('loggers', b.loggers);
    }
    if (b.values) {
      for (const v of b.values) {
        let t = this.values.get(v.key);
        if (!t) this.values.set(v.key, (t = new ValueTrack()));
        t.push(v.time, v.columns, v.texts, v.nums, v.last, v.lastTimes);
        this.emit('values', v.key, t);
      }
    }
    if (b.storage) for (const e of b.storage) this.emit('storage', e);
    if (b.repeats) {
      for (const r of b.repeats) {
        if (r.end === null) this.repeats.set(r.id, r);
        else this.repeats.delete(r.id);
      }
      this.emit('repeats', b.repeats);
    }
    const ms = now() - t0;
    const r = this.recv;
    r.ms[r.batches % r.ms.length] = ms;
    r.batches++;
    r.total += ms;
    if (ms > r.max) r.max = ms;
    this.emit('batch', b, ms);
  }

  private applyQuery(u: QueryUpdate): void {
    const q = this.queries.get(u.qid);
    if (!q) return;
    const h = q.h;
    if (u.error) h.error = u.error;
    if (u.pre) h.list.prepend(u.pre);
    h.list.dropBefore(u.first);
    for (let i = 0; i < u.add.length; i++) h.list.push(u.add[i]);
    h.scanned = u.scanned;
    h.total = u.total;
    h.matches = h.list.length;
    h.done = u.done;
    h.version++;
    this.emit('query', h);
  }

  // --- watchdog (D45) --------------------------------------------------------------------------------------------------

  private watch(): void {
    const t = now();
    const onTime = t - this.lastTick < (this.o.pingMs ?? 250) * 3;
    this.lastTick = t;
    if (this.pingAt < 0) {
      this.pingAt = t;
      this.post({ type: 'ping', n: ++this.ping });
      return;
    }
    if (!onTime) {
      this.pingAt = t;
      return;
    }
    if (!this.stalled && t - this.pingAt > (this.o.watchdogMs ?? 1500)) {
      this.stalled = true;
      this.stallFrom = this.lastHeard;
      this.emit('stall', t - this.lastHeard);
    }
  }

  /** Ends the stalled worker and starts a new one with the same sources, loggers, queries and folder. */
  async restart(): Promise<void> {
    const t0 = now(), from = this.stallFrom ?? this.lastHeard;
    const ms = Math.max(1, Math.round(t0 - from));
    this.stallFrom = null;
    this.host?.dispose();
    this.host = null;
    for (const c of this.calls.values()) c.reject(Object.assign(new Error('The worker was restarted.'), { name: 'AbortError' }));
    this.calls.clear();
    for (const r of this.rowCalls.values()) if ('done' in r) r.done(null);
    this.rowCalls.clear();
    for (const m of this.mirrors.values()) m.reset();
    if (this.repeats.size) {
      // D110: repeats ran in the old worker and resume only when asked.
      const ended = [...this.repeats.values()].map((r) => ({ ...r, end: 'restart' as const }));
      this.repeats.clear();
      this.emit('repeats', ended);
    }
    this.stalled = false;
    this.pingAt = -1;
    await this.start();
    this.lastHeard = now();
    const errors: string[] = [];
    const note = (what: string) => (e: Error) => errors.push(`${what}: ${e.name}: ${e.message}`);
    const was = new Map(this.loggers.map((l) => [l.key, l.state]));
    for (const [key, spec] of this.loggerSpecs) {
      const st = was.get(key);
      const held = hasRegex(spec) && (st === 'running' || st === 'paused') ? ms : undefined;
      await this.call({ type: 'logger', req: ++this.req, op: 'add', key, spec, held, dest: this.loggerDests.get(key) }).catch(note(`logger ${spec.name}`));
    }
    if (this.folderHandle) await this.call({ type: 'folder', req: ++this.req, handle: this.folderHandle }).catch(note('folder'));
    for (const [id, s] of this.specs) {
      if (s.open) await this.call({ type: 'open', req: ++this.req, id, spec: s.spec, options: s.options, restarted: ms }).catch(note(`source ${id}`));
      if (this.held.has(id)) {
        const n = this.held.get(id);
        this.post({ type: 'pause', id, on: true, ...(n !== undefined ? { note: n } : {}) });
      }
    }
    this.lastRestart = { ms, errors };
    for (const q of this.queries.values()) {
      q.h.list = new LineList(ROWS_BASE);
      q.h.version++;
      this.post(q.cmd);
    }
    this.emit('restart', ms);
  }

  // --- sources -----------------------------------------------------------------------------------------------------------

  /** The mirror of a source (made on first use; it outlives close until `remove`). */
  mirror(id: string): SourceMirror {
    let m = this.mirrors.get(id);
    if (!m) {
      const mm = new SourceMirror(id, { maxBlocks: this.o.maxBlocks });
      mm.request = (from, to) => {
        const req = ++this.req;
        this.rowCalls.set(req, { mirror: mm, gen: mm.generation, asked: from });
        this.post({ type: 'rows', req, id, from, to });
      };
      this.mirrors.set(id, (m = mm));
    }
    return m;
  }

  /**
   * Lines [from, to) of a source as the worker holds them, not kept in its mirror (S5c1: a copy that reaches lines the
   * view does not hold, copyLong.ts); null when none is kept there or the worker restarted meanwhile.
   */
  rowsFor(id: string, from: number, to: number): Promise<Rows | null> {
    return new Promise((done) => {
      const req = ++this.req;
      this.rowCalls.set(req, { done });
      this.post({ type: 'rows', req, id, from, to });
    });
  }

  async openSource(id: string, spec: SourceSpec, options: SourceOptions = {}): Promise<SourceMirror> {
    const m = this.mirror(id);
    this.specs.set(id, { spec, options: { ...options }, open: true });
    try {
      await this.call({ type: 'open', req: ++this.req, id, spec, options });
    } catch (e) {
      this.specs.get(id)!.open = false;
      throw e;
    }
    return m;
  }

  async closeSource(id: string): Promise<void> {
    const s = this.specs.get(id);
    if (s) s.open = false;
    await this.call({ type: 'close', req: ++this.req, id });
  }

  removeSource(id: string): void {
    this.specs.delete(id);
    this.held.delete(id);
    this.mirrors.delete(id);
    this.post({ type: 'remove', id });
  }

  /**
   * D27: reopens the ports this browser still allows, one source per saved entry (`sameAs`: S4a's sameAsKey, equal for
   * interchangeable boards); resolves with what each became.
   */
  async reopen(entries: { id: string; spec: Extract<SourceSpec, { kind: 'port' }>; sameAs: string; options?: SourceOptions }[]): Promise<ReopenKind[]> {
    for (const e of entries) {
      this.mirror(e.id);
      this.specs.set(e.id, { spec: e.spec, options: { ...e.options }, open: true });
    }
    const kinds = await this.call<ReopenKind[]>({ type: 'reopen', req: ++this.req, entries });
    kinds.forEach((k, i) => {
      if (k === 'none' || k === 'failed') this.specs.get(entries[i].id)!.open = false;
    });
    return kinds;
  }

  /** D16: after the page's Reconnect (`requestPort` with S4a's `requestFilter`), the worker looks again. */
  rescan(id: string): Promise<void> {
    return this.call({ type: 'rescan', req: ++this.req, id });
  }

  /**
   * BL669 (D726): the spec a port that waits for its device (`waiting`, `ask`) opens with when it comes back. Resolves
   * false when the worker's port does not wait (it came back, or was closed, before this was heard).
   */
  async retune(id: string, spec: Extract<SourceSpec, { kind: 'port' }>): Promise<boolean> {
    const ok = await this.call<boolean>({ type: 'retune', req: ++this.req, id, spec });
    const s = this.specs.get(id);
    if (ok && s) s.spec = spec;
    return ok;
  }

  sendBreak(id: string, ms = 250): Promise<void> {
    return this.call({ type: 'break', req: ++this.req, id, ms });
  }

  clearQueue(id: string): void {
    this.post({ type: 'clearQueue', id });
  }

  choose(id: string, index: number): Promise<void> {
    return this.call({ type: 'choose', req: ++this.req, id, index });
  }

  /** Sends text or bytes; with `echo` the text becomes a SENT line (D6). */
  send(id: string, data: string | Uint8Array, echo = true): Promise<void> {
    return this.call({ type: 'send', req: ++this.req, id, data, echo });
  }

  /**
   * D110: sends `data` on `source` every `every` ms, `count` times (0: until stopped), timed in the worker with the
   * port's pacing; `id` is the macro's (a second repeat of it replaces the first). Resolves once the first send is
   * queued; `repeats` lists the running ones, and the `repeats` event brings their counts and ends.
   */
  repeat(id: string, source: string, data: string | Uint8Array, o: { every: number; count: number; echo?: boolean }): Promise<void> {
    return this.call({ type: 'repeat', req: ++this.req, id, source, data, every: o.every, count: o.count, echo: o.echo !== false });
  }

  stopRepeat(id: string): void {
    this.post({ type: 'stopRepeat', id });
  }

  setSignals(id: string, s: { dtr?: boolean; rts?: boolean; brk?: boolean }): Promise<void> {
    return this.call({ type: 'signals', req: ++this.req, id, ...s });
  }

  /**
   * U4a (R20, D440): Pause stops taking the source's bytes (the port is read on and the device notices nothing), Resume
   * takes them again; `note` is the line the terminal and text logs get (protocol.ts). Not an undo entry (D20).
   */
  pause(id: string, on: boolean, note?: string): void {
    if (on) this.held.set(id, note);
    else this.held.delete(id);
    this.post({ type: 'pause', id, on, ...(note !== undefined ? { note } : {}) });
  }

  setOptions(id: string, options: SourceOptions): void {
    const s = this.specs.get(id);
    if (s) s.options = { ...s.options, ...options, line: { ...s.options.line, ...options.line }, limits: { ...s.options.limits, ...options.limits } };
    this.post({ type: 'options', id, options });
  }

  clear(id: string): void {
    this.post({ type: 'clear', id });
  }

  setFlag(id: string, n: number, mask: number, on: boolean): void {
    this.mirrors.get(id)?.setFlags(n, mask, on);
    this.post({ type: 'flag', id, n, mask, on });
  }

  note(id: string, text: string): void {
    this.post({ type: 'note', id, text });
  }

  // --- loggers and storage --------------------------------------------------------------------------------------------

  /** Adds a logger; resolves with its key (rejects with the SyntaxError of a bad regex or column). */
  async addLogger(spec: LoggerSpec, dest?: Dest): Promise<number> {
    const key = this.nextKey++;
    await this.call({ type: 'logger', req: ++this.req, op: 'add', key, spec, dest });
    this.loggerSpecs.set(key, spec);
    if (dest) this.loggerDests.set(key, dest);
    return key;
  }

  /** S5e1: where a logger's files go (its open file too, unless that has parts in the folder already). */
  loggerDest(key: number, dest: Dest): void {
    this.loggerDests.set(key, dest);
    this.post({ type: 'loggerDest', key, dest });
  }

  /** S5e1: a journal file of this session was downloaded or saved to the folder (as `target`); false when unknown. */
  entryDone(id: string, target?: string): Promise<boolean> {
    return this.call<boolean>({ type: 'entry', req: ++this.req, op: 'done', id, target });
  }

  /** S5e1: deletes a closed journal file of this session; false while it is open or unknown. */
  forgetEntry(id: string): Promise<boolean> {
    return this.call<boolean>({ type: 'entry', req: ++this.req, op: 'forget', id });
  }

  /** `reason` (a remove only, U2a, D364): `move` closes the file as moved to another port. */
  async logger(key: number, op: LoggerOp, reason?: 'move'): Promise<void> {
    await this.call({ type: 'logger', req: ++this.req, op, key, ...(reason ? { reason } : {}) });
    if (op === 'remove') {
      this.loggerSpecs.delete(key);
      this.loggerDests.delete(key);
      this.values.delete(key);
    }
  }

  /** The picked folder (S5e posts it again after "Reconnect folder" with `resumeFolder`); null: the browser only. */
  async setFolder(handle: FileSystemDirectoryHandle | null): Promise<void> {
    await this.call({ type: 'folder', req: ++this.req, handle });
    this.folderHandle = handle;
  }

  resumeFolder(): Promise<void> {
    return this.call({ type: 'folderResume', req: ++this.req });
  }

  setDest(dest: Dest): void {
    this.post({ type: 'dest', dest });
  }

  stats(): Promise<WorkerStats> {
    return this.call({ type: 'stats', req: ++this.req });
  }

  /** The page's frame interval (ms), so batches follow its frames. */
  frame(ms: number): void {
    this.post({ type: 'frame', ms });
  }

  // --- find and filter -----------------------------------------------------------------------------------------------

  private query(source: string, make: (qid: number) => Command): QueryHandle {
    const qid = this.nextQid++;
    const h: QueryHandle = { qid, source, list: new LineList(ROWS_BASE), scanned: 0, total: 0, matches: 0, done: false, error: null, version: 0 };
    const cmd = make(qid);
    this.queries.set(qid, { h, cmd });
    this.post(cmd);
    return h;
  }

  /** Finds lines in a source (S2's Search in the worker, growing as lines arrive). */
  find(source: string, query: Query): QueryHandle {
    return this.query(source, (qid) => ({ type: 'find', qid, id: source, query }));
  }

  /** The lines a filter set shows (S2's FilterView in the worker), scanned from `from` (a paused view's top line;
   * default the newest, so a following view gets its rows first, D135). */
  filter(source: string, filters: { query: Query; mode: FilterMode }[], from?: number): QueryHandle {
    return this.query(source, (qid) => ({ type: 'filter', qid, id: source, filters, from }));
  }

  /** Next or previous match from a line (scans what is not scanned yet). */
  nearest(h: QueryHandle, from: number, dir: 1 | -1): Promise<number> {
    return this.call({ type: 'nearest', req: ++this.req, qid: h.qid, from, dir });
  }

  endQuery(h: QueryHandle): void {
    this.queries.delete(h.qid);
    this.post({ type: 'unquery', qid: h.qid });
  }

  /** Closes the loggers' files cleanly and ends the worker. */
  async dispose(): Promise<void> {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    if (!this.host) return;
    try {
      await Promise.race([this.call({ type: 'dispose', req: ++this.req }), new Promise((r) => (setTimeout(r, 2000) as { unref?: () => void }).unref?.())]);
    } catch {
      // ending anyway
    }
    this.host?.dispose();
    this.host = null;
  }
}
