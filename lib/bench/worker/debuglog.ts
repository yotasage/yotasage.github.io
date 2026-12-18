// Instrument control's opt-in debug log in the worker (G2, docs/debug-log/plan.md; the shared core is lib/debuglog).
// `BenchDebug` is made with the tools (tools.ts) and does nothing until the page's `debugStart`: no listener, no
// timer, no hook and nothing in storage. Then it owns one `DebugLog` per start, with
//   - the worker's own probes (lib/debuglog `workerProbes`: the lag heartbeat with source `worker`, clocks, other tabs,
//     errors; and the worker's environment);
//   - the page's lines arriving through `debugRelay` (`DebugLog.take`);
//   - the bench's probes (debugprobes.ts: storage, links, scpi) and the drivers' faults (`event`);
//   - one file, `InstrumentControl_debug_<date>_<time>.txt`, written as numbered parts in the bench root's `debug/`
//     folder (`debug/<name>/<session>_part-<n>.txt`, next to the journal's session folders, which recovery and `tidy`
//     leave alone), with the 200 MB cap of `PartsSink`, counted in stored bytes (G5: a part compressed by
//     compress.ts is handed back with `PartsSink.packed` and counts at its compressed size). The folder is made at
//     the first write, three seconds after the start, never before.
// The file is listed with the run's files (`FileView.kind` `debug`, id `debug:<name>`) and downloaded and deleted
// through the core's `download` and `remove`. Files of earlier workers (a reload) are found in `debug/` and listed
// as found on load: `ready` when their log was stopped, `interrupted` when the worker ended without (what reached the
// disk can be downloaded). The debug log has no network access of any kind.

import { CATEGORY_IDS, DebugLog, EnvironmentProbe, isCategory, PartsSink, workerProbes, type CategoryId, type DebugClock, type DebugProbe, type DetailValue, type PartDir, type PartFile, type RelayBatch } from '../../debuglog';
import type { NavigatorLike } from '../../debuglog/probes/environment';
import type { ListenerTarget } from '../../debuglog/probes/types';
import { errName, removeIfThere, syncHandle, type DirLike } from '../../serial/logger/files';
import { localFields, type ClockPair, type TimeZone } from '../../serial/logger/format';
import type { Clock } from '../clock';
import { compressFile, GZ, GZ_MIME, gzipPlainSize, openGz, openPlain, settlePair, type PackOptions, type Packed } from '../log/gzip';
import type { BenchStore } from '../log/store';
import type { ScpiSession } from '../scpi/session';
import { faultLine, LinksProbe, PortEventsProbe, ScpiProbe, StorageProbe, Taps, type StorageLike } from './debugprobes';
import type { RxDetails } from './rxerrors';
import { PROTOCOL, type DebugLogView, type DebugStartMeta, type FileView } from './protocol';

/** The folder of the debug files in the bench root. */
export const DEBUG_DIR = 'debug';
export const DEBUG_TOOL = 'Instrument control';
const ID_PREFIX = 'debug:';
const PART_RE = /^(.+)_part-(\d+)\.txt(\.gz)?$/;
const STOP_MARK = '\tdebuglog\tstop\t';

/** What the debug log may take from outside instead of the worker's globals (tests). */
export interface DebugEnv {
  /** The generic probes; default `workerProbes({ source: 'worker' })` and the worker's environment. */
  probes?: () => DebugProbe[];
  /** `navigator.serial` (its `connect` and `disconnect`); default the global one. */
  serial?: ListenerTarget | null;
  /** `navigator.storage`; default the global one. */
  storage?: StorageLike | null;
  /** The file's cap in stored bytes (default `DEFAULT_CAP_BYTES`, 200 MB) and part size in plain bytes (default a
   * twentieth of the cap). */
  capBytes?: number;
  partBytes?: number;
}

/** What it needs of the core (a part of the tools' host). */
export interface DebugHost {
  readonly clock: Clock;
  readonly insts: ReadonlyMap<string, { session: ScpiSession | null }>;
  store(): BenchStore | null;
  /** The PC's clock and the stamp clock, read together. */
  pair(): ClockPair;
  readonly zone: TimeZone;
  touch(): void;
  readonly debugEnv?: DebugEnv;
}

/** A debug file as listed: this worker's (`current`) or one found on load. */
interface DebugFile {
  session: string;
  folder: string;
  current: boolean;
  state: FileView['state'];
  size: number;
  lines: number;
  started: number;
  ended: number;
  /** Part names in order (found on load; for this worker's, from the sink). */
  parts: string[];
  sink: PartsSink | null;
  /** BL552: the parts kept compressed (plain name → bytes of its `.gz`) and, for a found file, each part's plain bytes. */
  gz: Map<string, number>;
  sizes: Map<string, number>;
}

/** BL552: a closed part of a debug file that is not compressed yet. */
export interface DebugPart {
  /** `debug:<folder>`: the file's id, the compressor's gate key. */
  key: string;
  part: string;
  run(o: PackOptions): Promise<Packed>;
}

/** The DebugLog's clock on the bench's: monotonic and timers from the core's clock, the PC's from `pair()`; counts the
 * timers it holds (none while the log is off). */
class BenchDebugClock implements DebugClock {
  live = 0;
  constructor(
    private readonly clock: Clock,
    private readonly pair: () => ClockPair,
  ) {}
  now(): number {
    return this.clock.now();
  }
  wall(): number {
    return this.pair().wall;
  }
  timer(ms: number, fn: () => void): () => void {
    let live = true;
    this.live++;
    const cancel = this.clock.timer(ms, () => {
      if (live) {
        live = false;
        this.live--;
      }
      fn();
    });
    return () => {
      if (!live) return;
      live = false;
      this.live--;
      cancel();
    };
  }
}

const p2 = (n: number): string => (n < 10 ? `0${n}` : `${n}`);

/** `InstrumentControl_debug_2026-12-17_093000` (the folder; the file adds `.txt`) from local fields; `-<n>` from 2. */
export function debugFolderName(local: Date, n = 1): string {
  const date = `${local.getUTCFullYear()}-${p2(local.getUTCMonth() + 1)}-${p2(local.getUTCDate())}`;
  return `InstrumentControl_debug_${date}_${p2(local.getUTCHours())}${p2(local.getUTCMinutes())}${p2(local.getUTCSeconds())}${n > 1 ? `-${n}` : ''}`;
}

/** The parts' folder, made at the first part (so nothing is in storage before the first write). */
class OpfsParts implements PartDir {
  private dir: DirLike | null = null;
  constructor(
    private readonly root: DirLike,
    private readonly folder: string,
    private readonly wrote: () => void,
    private readonly failed: (e: unknown) => void,
  ) {}

  async create(name: string): Promise<PartFile> {
    try {
      if (this.dir === null) this.dir = await (await this.root.getDirectoryHandle(DEBUG_DIR, { create: true })).getDirectoryHandle(this.folder, { create: true });
      const h = await syncHandle(this.dir, name);
      let at = 0;
      return {
        write: (bytes) => {
          try {
            const n = h.write(bytes, { at });
            at += n;
            if (n !== bytes.length) throw new Error(`wrote ${n} of ${bytes.length} bytes`);
          } catch (e) {
            this.failed(e);
            throw e;
          }
          this.wrote();
        },
        flush: () => h.flush(),
        close: () => h.close(),
      };
    } catch (e) {
      this.failed(e);
      throw e;
    }
  }

  async remove(name: string): Promise<void> {
    if (this.dir !== null) {
      await removeIfThere(this.dir, name);
      await removeIfThere(this.dir, name + GZ);
    }
  }
}

/** Lines recorded by a log so far. */
function lineCount(log: DebugLog): number {
  const lines = log.summary().lines;
  let n = 0;
  for (const k in lines) n += lines[k as keyof typeof lines] ?? 0;
  return n;
}

const cleanMeta = (meta: unknown): Record<string, DetailValue> => {
  const out: Record<string, DetailValue> = {};
  if (meta === null || typeof meta !== 'object') return out;
  let n = 0;
  for (const [k, v] of Object.entries(meta as DebugStartMeta)) {
    if (n >= 20 || !/^[A-Za-z][\w.-]{0,39}$/.test(k)) continue;
    if (typeof v === 'string') out[k] = v.length > 2000 ? `${v.slice(0, 2000)}…` : v;
    else if (typeof v === 'number' || typeof v === 'boolean' || v === null) out[k] = v;
    else continue;
    n++;
  }
  return out;
};

export class BenchDebug {
  /** The DebugLog's clock; `live` counts its timers (tests: none while off). */
  readonly clock: BenchDebugClock;
  private readonly taps: Taps;
  private log: DebugLog | null = null;
  /** The present log, or the last one after a stop (for the view). */
  private last: DebugLog | null = null;
  private cur: DebugFile | null = null;
  private stopping: Promise<void> | null = null;
  /** This worker's files (each start is one), and those found on load. */
  private readonly mine: DebugFile[] = [];
  private found: DebugFile[] = [];
  private scanning: Promise<void> | null = null;
  private error: string | null = null;
  /** BL552: readers wait here first (the compressor's), and the file whose part is being compressed. */
  gate: (key: string) => Promise<void> = () => Promise.resolve();
  compressing: string | null = null;

  constructor(private readonly host: DebugHost) {
    this.clock = new BenchDebugClock(host.clock, () => host.pair());
    this.taps = new Taps(() => this.sessions());
  }

  /** Whether the log is on. */
  get on(): boolean {
    return this.log !== null;
  }

  // --- commands --------------------------------------------------------------------------------------------------

  /** `debugStart`: on with these categories (a new file), or while on, the categories changed. */
  async start(categories: unknown, meta: unknown): Promise<void> {
    if (!Array.isArray(categories)) throw new Error('The debug log needs a list of categories.');
    const bad = categories.find((c) => !isCategory(c));
    if (bad !== undefined) throw new Error(`Unknown debug log category "${String(bad)}"; known: ${CATEGORY_IDS.join(', ')}.`);
    const cats = categories as CategoryId[];
    if (this.stopping !== null) await this.stopping;
    if (this.log !== null) {
      this.log.setCategories(cats);
      const m = cleanMeta(meta);
      if (Object.keys(m).length > 0) this.log.line(this.clock.now(), 'debuglog', 'log', 'meta', m);
      this.changed();
      return;
    }
    const store = this.host.store();
    if (store === null) throw new Error('The storage is not open.');
    await this.scan();
    const wall = this.clock.wall();
    const local = localFields(wall, this.host.zone);
    const taken = new Set([...this.mine, ...this.found].map((f) => f.folder));
    let folder = debugFolderName(local);
    for (let n = 2; taken.has(folder); n++) folder = debugFolderName(local, n);
    const env = this.host.debugEnv ?? {};
    const sink = new PartsSink(new OpfsParts(store.root, folder, () => this.changed(), (e) => this.failed(e)), {
      capBytes: env.capBytes, partBytes: env.partBytes, prefix: `${store.session}_part-`, suffix: '.txt',
    });
    const log = new DebugLog({ tool: DEBUG_TOOL, clock: this.clock, sink, zone: this.host.zone });
    log.add(...this.probes(store, env));
    const file: DebugFile = { session: store.session, folder, current: true, state: 'writing', size: 0, lines: 0, started: Math.round(wall), ended: 0, parts: [], sink, gz: new Map(), sizes: new Map() };
    this.mine.push(file);
    this.cur = file;
    this.log = this.last = log;
    this.error = null;
    log.start(cats, { session: store.session, protocol: PROTOCOL, ...cleanMeta(meta) });
    this.changed();
  }

  /** `debugStop` (and the worker's shutdown): the summary written, the file closed. */
  stop(): Promise<void> {
    if (this.stopping !== null) return this.stopping;
    const log = this.log;
    const file = this.cur;
    if (log === null || file === null) return Promise.resolve();
    this.log = null;
    this.stopping = log.stop().then(() => {
      this.stopping = null;
      file.state = 'ready';
      file.ended = Math.round(this.clock.wall());
      file.lines = lineCount(log);
      this.changed();
    });
    return this.stopping;
  }

  /** `debugRelay`: the page's lines, while on. */
  relay(batch: RelayBatch): void {
    if (this.log !== null && Array.isArray(batch)) this.log.take(batch);
  }

  /** At the worker's shutdown. */
  end(): Promise<void> {
    return this.stop();
  }

  // --- the core's hooks (one line each in core.ts) ----------------------------------------------------------------

  /** An instrument bound on a new session: tapped while the links or scpi category is on. */
  bound(key: string, session: ScpiSession): void {
    if (this.taps.on) this.taps.attach(key, session);
  }

  /** A driver's event: a fault gets a debug line while the log is on. */
  event(key: string, e: { kind: string; t: number }): void {
    if (this.log !== null && e.kind === 'fault') faultLine(this.log, key, e);
  }

  /** BL556: a receive error on a port, as rxerrors.ts folds them: a `links` line while that category is on. */
  rxError(t: number, source: string, d: RxDetails): void {
    if (this.log !== null && this.log.isOn('links')) this.log.line(t, source, 'links', 'rx-error', { error: d.error, count: d.count, folded: d.folded, port: d.port, message: d.message.slice(0, 300) });
  }

  // --- files -----------------------------------------------------------------------------------------------------

  /** Whether a file id is a debug file's. */
  owns(id: string): boolean {
    return id.startsWith(ID_PREFIX);
  }

  /** The debug files as the page lists them: this worker's, then those found on load. The first call after the
   * storage opened looks for files of earlier workers. */
  files(): FileView[] {
    if (this.scanning === null && this.host.store() !== null) void this.scan();
    const out: FileView[] = [];
    for (const f of this.mine) out.push(this.fileView(f));
    for (const f of this.found) out.push(this.fileView(f));
    return out;
  }

  /** A debug file as a Blob of its parts (file-backed; BL552: a compressed part decompressed), or with `gz` as gzip
   * (one gzip member per part, which gzip readers take as one file); refused while it is written. */
  async blob(id: string, gz = false): Promise<{ blob: Blob; name: string }> {
    const f = this.file(id);
    if (f.state === 'writing') throw new Error(`${f.folder}.txt is still being written: stop the debug log first.`);
    await this.gate(ID_PREFIX + f.folder);
    const dir = await this.folderDir(f.folder);
    const blobs: Blob[] = [];
    for (const name of this.partNames(f)) blobs.push(gz ? await openGz(dir, name) : await openPlain(dir, name));
    return gz ? { blob: new Blob(blobs, { type: GZ_MIME }), name: `${f.folder}.txt.gz` } : { blob: new Blob(blobs, { type: 'text/plain' }), name: `${f.folder}.txt` };
  }

  /** L3 ("Compress while logging"): the part being written closes at the next line, so it is compressed while the
   * log goes on (every `LIVE_BATCH_MS` of compress.ts, beside the size of a part). */
  roll(): void {
    this.cur?.sink?.roll();
  }

  /** BL552: the closed parts not compressed yet (all of a file not being written; all but the last of the one that is). */
  parts(): DebugPart[] {
    const out: DebugPart[] = [];
    for (const f of [...this.mine, ...this.found]) {
      if (f.sink !== null) {
        // G5: the sink's own record says which parts are compressed (one place, and no search per part).
        const list = f.sink.parts();
        const end = f.state === 'writing' ? list.length - 1 : list.length;
        for (let i = 0; i < end; i++) {
          const part = list[i].name;
          if (list[i].stored === null) out.push({ key: ID_PREFIX + f.folder, part, run: (o) => this.pack(f, part, o) });
        }
        continue;
      }
      const names = this.partNames(f);
      const closed = f.state === 'writing' ? names.slice(0, -1) : names;
      for (const part of closed) {
        if (f.gz.has(part)) continue;
        out.push({ key: ID_PREFIX + f.folder, part, run: (o) => this.pack(f, part, o) });
      }
    }
    return out;
  }

  private async pack(f: DebugFile, part: string, o: PackOptions): Promise<Packed> {
    const dir = await this.folderDir(f.folder);
    this.compressing = f.folder;
    try {
      const p = await compressFile(dir, part, o);
      // The cap may have removed the part meanwhile, or the file may have been deleted.
      // G5: a part of the log being written (or stopped in this worker) now counts at its stored size in the cap.
      const listed = f.sink !== null ? f.sink.packed(part, p.stored) : this.partNames(f).includes(part);
      if (listed && (this.mine.includes(f) || this.found.includes(f))) f.gz.set(part, p.stored);
      else await removeIfThere(dir, part + GZ).catch(() => undefined);
      return p;
    } finally {
      this.compressing = null;
    }
  }

  /** Deletes a debug file that is not being written. */
  async remove(id: string): Promise<void> {
    const f = this.file(id);
    if (f.state === 'writing') throw new Error(`${f.folder}.txt is still being written: stop the debug log first.`);
    const store = this.host.store();
    if (store === null) throw new Error('The storage is not open.');
    try {
      await removeIfThere(await store.root.getDirectoryHandle(DEBUG_DIR), f.folder, true);
    } catch (e) {
      if (errName(e) !== 'NotFoundError') throw e;
    }
    for (const list of [this.mine, this.found]) {
      const at = list.indexOf(f);
      if (at >= 0) list.splice(at, 1);
    }
    this.changed();
  }

  // --- the view --------------------------------------------------------------------------------------------------

  /** The snapshot's `debug` (made for each snapshot: snapshots go out when something changed, and the log touches
   * the core after each batch it writes). */
  view(): DebugLogView {
    const log = this.last;
    const f = this.cur;
    if (log === null || f === null) return { on: false, categories: [], since: null, bytes: 0, stored: 0, written: 0, lines: 0, dropped: 0, droppedSpan: null, capBytes: 0, file: null, summary: [], error: this.error };
    const st = log.stats();
    const sink = f.sink;
    const gone = sink === null ? [] : sink.droppedParts;
    const from = gone.length > 0 ? gone[0].first : null;
    const to = gone.length > 0 ? gone[gone.length - 1].last : null;
    return {
      on: this.log !== null, categories: log.categories(), since: f.started, bytes: st.plainBytes, stored: st.storedBytes, written: st.bytes, lines: lineCount(log), dropped: st.droppedBytes,
      droppedSpan: from !== null && to !== null ? { from: Math.round(from), to: Math.round(to) } : null, capBytes: sink === null ? 0 : sink.capBytes, file: { session: f.session, id: ID_PREFIX + f.folder, name: `${f.folder}.txt` }, summary: log.summaryLines(), error: this.error,
    };
  }

  // --- inside ----------------------------------------------------------------------------------------------------

  private changed(): void {
    this.host.touch();
  }

  private failed(e: unknown): void {
    this.error = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
    this.changed();
  }

  private *sessions(): Iterable<[string, ScpiSession | null]> {
    for (const [key, i] of this.host.insts) yield [key, i.session];
  }

  private probes(store: BenchStore, env: DebugEnv): DebugProbe[] {
    const nav = (globalThis as { navigator?: NavigatorLike & { serial?: ListenerTarget; storage?: StorageLike } }).navigator;
    const base = env.probes ? env.probes() : [...workerProbes({ source: 'worker' }), new EnvironmentProbe({ source: 'worker', navigator: nav ?? null, extra: { protocol: PROTOCOL } })];
    return [
      ...base,
      new StorageProbe({ journal: () => store.journal, storage: env.storage !== undefined ? env.storage : (nav?.storage ?? null) }),
      new LinksProbe(this.taps),
      new PortEventsProbe(env.serial !== undefined ? env.serial : (nav?.serial ?? null)),
      new ScpiProbe(this.taps),
    ];
  }

  private fileView(f: DebugFile): FileView {
    const size = f.sink !== null ? f.sink.plainBytes : f.size;
    // G5: this worker's file has its stored size in the sink (parts the cap removed no longer count).
    let stored = f.sink !== null ? f.sink.storedBytes : size;
    if (f.sink === null) for (const [name, bytes] of f.gz) stored += bytes - (f.sizes.get(name) ?? 0);
    return {
      session: f.session, id: ID_PREFIX + f.folder, name: `${f.folder}.txt`, kind: 'debug', model: '', serial: '', n: 0,
      size, rows: f.state === 'writing' && this.log !== null ? lineCount(this.log) : f.lines, state: f.state,
      started: f.started, ended: f.ended, error: f.current && f === this.cur ? this.error : null, toFolder: false, target: '', copied: 0, saved: false, current: f.current,
      gz: f.gz.size > 0, stored, compressing: this.compressing === f.folder,
    };
  }

  private file(id: string): DebugFile {
    const folder = id.slice(ID_PREFIX.length);
    const f = this.mine.find((x) => x.folder === folder) ?? this.found.find((x) => x.folder === folder);
    if (!this.owns(id) || f === undefined) throw new Error('No such file.');
    return f;
  }

  private partNames(f: DebugFile): string[] {
    return f.sink !== null ? f.sink.parts().map((p) => p.name) : f.parts;
  }

  private async folderDir(folder: string): Promise<DirLike> {
    const store = this.host.store();
    if (store === null) throw new Error('The storage is not open.');
    return (await store.root.getDirectoryHandle(DEBUG_DIR)).getDirectoryHandle(folder);
  }

  /** Once: the debug files of earlier workers in `debug/` (read only; nothing is made). */
  private scan(): Promise<void> {
    if (this.scanning === null) this.scanning = this.scanNow();
    return this.scanning;
  }

  private async scanNow(): Promise<void> {
    const store = this.host.store();
    if (store === null) return;
    let top: DirLike;
    try {
      top = await store.root.getDirectoryHandle(DEBUG_DIR);
    } catch {
      return; // none yet (NotFoundError), or not readable: nothing to list
    }
    const found: DebugFile[] = [];
    try {
      for await (const d of top.values()) {
        if (d.kind !== 'directory') continue;
        const f = await readFound(d);
        if (f !== null) found.push(f);
      }
    } catch {
      // a folder that cannot be read is left out
    }
    found.sort((a, b) => a.started - b.started || (a.folder < b.folder ? -1 : 1));
    this.found = found.filter((f) => !this.mine.some((m) => m.folder === f.folder));
    if (this.found.length > 0) this.changed();
  }
}

/** A debug file of an earlier worker: its parts in order, their size, its start from the header's clock pair, and
 * whether its log was stopped (the `stop` line near the end of the last part). */
async function readFound(dir: DirLike): Promise<DebugFile | null> {
  // BL552: a part is `<name>` or `<name>.gz`; both there (a compress cut by a crash): the plain one (`settlePair`).
  const byName = new Map<string, { name: string; n: number }>();
  let session = '';
  for await (const h of dir.values()) {
    const m = h.kind === 'file' ? PART_RE.exec(h.name) : null;
    if (m === null) continue;
    session = m[1];
    const name = m[3] === undefined ? h.name : h.name.slice(0, -GZ.length);
    byName.set(name, { name, n: Number(m[2]) });
  }
  const parts = [...byName.values()].sort((a, b) => a.n - b.n);
  if (parts.length === 0) return null;
  const gz = new Map<string, number>();
  const sizes = new Map<string, number>();
  let size = 0;
  let ended = 0;
  let head = '';
  let tail = '';
  for (let i = 0; i < parts.length; i++) {
    const name = parts[i].name;
    const packed = (await settlePair(dir, name)) === 'gz';
    const b = await (await dir.getFileHandle(packed ? name + GZ : name)).getFile();
    const plain = packed ? await gzipPlainSize(b) : b.size;
    if (packed) gz.set(name, b.size);
    sizes.set(name, plain);
    size += plain;
    if (i === 0) head = await (packed ? await openPlain(dir, name) : b).slice(0, 1024).text();
    if (i === parts.length - 1) {
      const p = packed ? await openPlain(dir, name) : b;
      tail = await p.slice(Math.max(0, p.size - 65536)).text();
      const lm = (b as Blob & { lastModified?: number }).lastModified;
      ended = typeof lm === 'number' ? lm : 0;
    }
  }
  const started = /unix_ms=(\d+)/.exec(head);
  return {
    session, folder: dir.name, current: false, state: tail.includes(STOP_MARK) ? 'ready' : 'interrupted', size, lines: 0,
    started: started === null ? 0 : Number(started[1]), ended, parts: parts.map((p) => p.name), sink: null, gz, sizes,
  };
}
