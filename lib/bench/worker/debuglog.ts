// Instrument control's opt-in debug log in the worker (G2, docs/debug-log/plan.md; the shared core is lib/debuglog).
// `BenchDebug` is made with the tools (tools.ts) and does nothing until the page's `debugStart`: no listener, no
// timer, no hook and nothing in storage. Then it owns one `DebugLog` per start, with
//   - the worker's own probes (lib/debuglog `workerProbes`: the lag heartbeat with source `worker`, clocks, other tabs,
//     errors; and the worker's environment);
//   - the page's lines arriving through `debugRelay` (`DebugLog.take`);
//   - the bench's probes (debugprobes.ts: storage, links) and the drivers' faults (`event`);
//   - the SCPI trace (G6b): the taps' tuples on `Taps.bus`, written by the log's format-2 writer in the trace mode
//     asked (`debugStart`'s `trace`, default `folded`);
//   - two files per session (G6b, log format 2), written as numbered parts in one folder of the bench root's `debug/`
//     (next to the journal's session folders, which recovery and `tidy` leave alone):
//       events `InstrumentControl_debug_<date>_<time>.txt`, parts `debug/<name>/<session>_part-<n>.txt`, every
//         category but the SCPI trace and the `dropped` lines of both files, cap `EVENTS_CAP_BYTES` (1 GB);
//       trace `InstrumentControl_debug_<date>_<time>_trace.txt`, parts `debug/<name>/<session>_trace-<n>.txt`, the
//         SCPI trace, cap `TRACE_CAP_BYTES` (200 MB); made at its first line (no trace ticked: no trace file).
//     Both caps count stored bytes (G5: a part compressed by compress.ts is handed back with `PartsSink.packed` and
//     counts at its compressed size). The folder is made at the first write, three seconds after the start.
// Each file is listed with the run's files (`FileView.kind` `debug`, ids `debug:<name>` and `debug:<name>_trace`) and
// downloaded and deleted through the core's `download` and `remove`. Files of earlier workers (a reload) are found in
// `debug/` and listed as found on load: `ready` when their log was stopped (the events' `stop` line), `interrupted`
// when the worker ended without (what reached the disk can be downloaded). Folders of format 1 (one file, `_part-`)
// read as an events file. The debug log has no network access of any kind.
//
// G7b: while the SCPI trace is ticked (any mode but `off`) the log keeps capture windows (lib/debuglog/capture.ts):
// each capture is a small file of its own in the session's folder (debugcaptures.ts), compressed when finished as the
// closed parts are, counted with the events file in Files (its size and stored size) and in the view (`captures`,
// `capturesDropped`, `capturesStored`), found again with the session's files after a crash and deleted with them.
// `mark()` is Mark now (`debugMark`).

import { CATEGORY_IDS, DebugLog, type DebugCaptureOptions, type TriggerSettings, DEFAULT_TRACE_MODE, EnvironmentProbe, EVENTS_CAP_BYTES, isCategory, isTraceMode, PartsSink, TRACE_CAP_BYTES, TRACE_MODES, workerProbes, type CategoryId, type DebugClock, type DebugProbe, type DetailValue, type DebugFileStats, type PartDir, type PartFile, type RelayBatch, type TraceBus, type TraceMode } from '../../debuglog';
import type { NavigatorLike } from '../../debuglog/probes/environment';
import type { ListenerTarget } from '../../debuglog/probes/types';
import { errName, removeIfThere, syncHandle, type DirLike } from '../../serial/logger/files';
import { localFields, type ClockPair, type TimeZone } from '../../serial/logger/format';
import type { Clock } from '../clock';
import { compressFile, GZ, GZ_MIME, gzipPlainSize, openGz, openPlain, settlePair, type PackOptions, type Packed } from '../log/gzip';
import type { BenchStore } from '../log/store';
import type { ScpiSession } from '../scpi/session';
import { captureSizes, foundCaptures, OpfsCaptures, type CaptureEntry } from './debugcaptures';
import { faultLine, LinksProbe, PortEventsProbe, StorageProbe, Taps, type StorageLike } from './debugprobes';
import type { RxDetails } from './rxerrors';
import { PROTOCOL, type DebugFileView, type DebugLogView, type DebugStartMeta, type FileView } from './protocol';

/** The folder of the debug files in the bench root. */
export const DEBUG_DIR = 'debug';
export const DEBUG_TOOL = 'Instrument control';
const ID_PREFIX = 'debug:';
/** G6b: the trace file's name and id add this to the events'. */
export const TRACE_SUFFIX = '_trace';
const PART_RE = /^(.+)_(part|trace)-(\d+)\.txt(\.gz)?$/;
const STOP_MARK = '\tdebuglog\tstop\t';

type Which = 'events' | 'trace';

/** What the debug log may take from outside instead of the worker's globals (tests). */
export interface DebugEnv {
  /** The generic probes; default `workerProbes({ source: 'worker' })` and the worker's environment. */
  probes?: () => DebugProbe[];
  /** `navigator.serial` (its `connect` and `disconnect`); default the global one. */
  serial?: ListenerTarget | null;
  /** `navigator.storage`; default the global one. */
  storage?: StorageLike | null;
  /** The trace file's cap in stored bytes (default `TRACE_CAP_BYTES`, 200 MB) and part size in plain bytes (default
   * a twentieth of the cap). */
  capBytes?: number;
  partBytes?: number;
  /** G6b: the events file's (default `EVENTS_CAP_BYTES`, 1 GB, and a twentieth of it). */
  eventsCapBytes?: number;
  eventsPartBytes?: number;
  /** G6b: the trace mode when `debugStart` names none (default `folded`). */
  traceMode?: TraceMode;
  /** G7b: the capture engine's windows, slices, budget and scheduler (tests; defaults as lib/debuglog/capture.ts),
   * and changes of its trigger table (G9's settings). */
  captures?: DebugCaptureOptions['engine'];
  triggers?: TriggerSettings;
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

/** A debug file as listed: this worker's (`current`) or one found on load. A session has an events file and, once
 * the trace wrote a line, a trace file, in the same folder. */
interface DebugFile {
  which: Which;
  /** `debug:<folder>` or `debug:<folder>_trace`, and the name it is downloaded as. */
  id: string;
  name: string;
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
  /** G7b: the session's captures by stem (events files only): this worker's as its sink writes them, or found. */
  caps: Map<string, CaptureEntry>;
}

/** BL552: a closed part of a debug file that is not compressed yet. */
export interface DebugPart {
  /** The file's id (`debug:<folder>`, `debug:<folder>_trace`), the compressor's gate key. */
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

/** Lines recorded by a log so far: all, or of one file (the trace's are its scpi lines). */
function lineCount(log: DebugLog, which?: Which): number {
  const lines = log.summary().lines;
  let n = 0;
  for (const k in lines) n += lines[k as keyof typeof lines] ?? 0;
  if (which === undefined) return n;
  const scpi = lines.scpi ?? 0;
  return which === 'trace' ? scpi : n - scpi;
}

/** A debug file's record: `sink` for this worker's (then `current`), null for one found on load. */
function debugFile(which: Which, session: string, folder: string, sink: PartsSink | null, started: number): DebugFile {
  const base = which === 'trace' ? folder + TRACE_SUFFIX : folder;
  return { which, id: ID_PREFIX + base, name: `${base}.txt`, session, folder, current: sink !== null, state: 'writing', size: 0, lines: 0, started, ended: 0, parts: [], sink, gz: new Map(), sizes: new Map(), caps: new Map() };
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
  /** The present (or last) session's events and trace files. */
  private cur: DebugFile | null = null;
  private curTrace: DebugFile | null = null;
  private stopping: Promise<void> | null = null;
  /** This worker's files (each start is an events and a trace file), and those found on load. */
  private readonly mine: DebugFile[] = [];
  private found: DebugFile[] = [];
  private scanning: Promise<void> | null = null;
  private error: string | null = null;
  /** BL552: readers wait here first (the compressor's), and the file (its id) whose part is being compressed. */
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

  /** G6b: the SCPI trace's tuples from every instrument's tap (the log's writer listens; G7's capture ring may too). */
  get traceBus(): TraceBus {
    return this.taps.bus;
  }

  // --- commands --------------------------------------------------------------------------------------------------

  /** `debugStart`: on with these categories (a new session: its events file, and its trace file at the first trace
   * line), or while on, the categories (and the trace mode, when given) changed. */
  async start(categories: unknown, meta: unknown, trace?: unknown): Promise<void> {
    if (!Array.isArray(categories)) throw new Error('The debug log needs a list of categories.');
    const bad = categories.find((c) => !isCategory(c));
    if (bad !== undefined) throw new Error(`Unknown debug log category "${String(bad)}"; known: ${CATEGORY_IDS.join(', ')}.`);
    if (trace !== undefined && trace !== null && !isTraceMode(trace)) throw new Error(`Unknown trace mode "${String(trace)}"; known: ${TRACE_MODES.join(', ')}.`);
    const cats = categories as CategoryId[];
    const mode = isTraceMode(trace) ? trace : null;
    if (this.stopping !== null) await this.stopping;
    if (this.log !== null) {
      this.log.setCategories(cats);
      if (mode !== null) this.log.setTraceMode(mode);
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
    const dir = new OpfsParts(store.root, folder, () => this.changed(), (e) => this.failed(e));
    const events = new PartsSink(dir, { capBytes: env.eventsCapBytes ?? EVENTS_CAP_BYTES, partBytes: env.eventsPartBytes, prefix: `${store.session}_part-`, suffix: '.txt' });
    const traced = new PartsSink(dir, { capBytes: env.capBytes ?? TRACE_CAP_BYTES, partBytes: env.partBytes, prefix: `${store.session}_trace-`, suffix: '.txt' });
    const caps = new OpfsCaptures(dir, store.session, () => this.changed());
    const log = new DebugLog({
      tool: DEBUG_TOOL, clock: this.clock, sink: events, zone: this.host.zone,
      trace: { bus: this.taps.bus, sink: traced, mode: mode ?? env.traceMode ?? DEFAULT_TRACE_MODE, captures: { sink: caps, triggers: env.triggers, engine: env.captures } },
    });
    log.add(...this.probes(store, env));
    const ef = debugFile('events', store.session, folder, events, Math.round(wall));
    ef.caps = caps.entries;
    const tf = debugFile('trace', store.session, folder, traced, Math.round(wall));
    this.mine.push(ef, tf);
    this.cur = ef;
    this.curTrace = tf;
    this.log = this.last = log;
    this.error = null;
    log.start(cats, { session: store.session, protocol: PROTOCOL, ...cleanMeta(meta) });
    this.changed();
  }

  /** `debugStop` (and the worker's shutdown): the summary written, the files closed. */
  stop(): Promise<void> {
    if (this.stopping !== null) return this.stopping;
    const log = this.log;
    const file = this.cur;
    const trace = this.curTrace;
    if (log === null || file === null) return Promise.resolve();
    this.log = null;
    this.stopping = log.stop().then(() => {
      this.stopping = null;
      const ended = Math.round(this.clock.wall());
      for (const f of trace === null ? [file] : [file, trace]) {
        f.state = 'ready';
        f.ended = ended;
        f.lines = lineCount(log, f.which);
      }
      this.changed();
    });
    return this.stopping;
  }

  /** `debugRelay`: the page's lines, while on. */
  relay(batch: RelayBatch): void {
    if (this.log !== null && Array.isArray(batch)) this.log.take(batch);
  }

  /** G7b `debugMark` (Mark now): the last 5 minutes of the trace as a capture of its own; null while the log is off
   * or keeps no captures (the SCPI trace not ticked, or its mode `off`). */
  mark(): { id: number; name: string } | null {
    const c = this.log?.mark() ?? null;
    if (c === null) return null;
    this.changed();
    return { id: c.id, name: c.name };
  }

  /** At the worker's shutdown. */
  end(): Promise<void> {
    return this.stop();
  }

  // --- the core's hooks (one line each in core.ts) ----------------------------------------------------------------

  /** An instrument bound on a new session: tapped while the links category is on or the trace's bus has listeners. */
  bound(key: string, session: ScpiSession): void {
    if (this.taps.on) this.taps.attach(key, session);
  }

  /** A driver's event: a fault gets a debug line while the log is on. */
  event(key: string, e: { kind: string; t: number }): void {
    if (this.log !== null && e.kind === 'fault') faultLine(this.log, key, e);
  }

  /** BL556: a receive error on a port, as rxerrors.ts folds them: a `links` line while that category is on. */
  rxError(t: number, source: string, d: RxDetails): void {
    if (this.log !== null && this.log.wants('links')) this.log.line(t, source, 'links', 'rx-error', { error: d.error, count: d.count, folded: d.folded, port: d.port, message: d.message.slice(0, 300) });
  }

  // --- files -----------------------------------------------------------------------------------------------------

  /** Whether a file id is a debug file's. */
  owns(id: string): boolean {
    return id.startsWith(ID_PREFIX);
  }

  /** The debug files as the page lists them: this worker's, then those found on load (each session's events file,
   * then its trace file once it has a part). The first call after the storage opened looks for files of earlier
   * workers. */
  files(): FileView[] {
    if (this.scanning === null && this.host.store() !== null) void this.scan();
    const out: FileView[] = [];
    for (const f of this.mine) if (listed(f)) out.push(this.fileView(f));
    for (const f of this.found) out.push(this.fileView(f));
    return out;
  }

  /** A debug file as a Blob of its parts (file-backed; BL552: a compressed part decompressed), or with `gz` as gzip
   * (one gzip member per part, which gzip readers take as one file); refused while it is written. */
  async blob(id: string, gz = false): Promise<{ blob: Blob; name: string }> {
    const f = this.file(id);
    if (f.state === 'writing') throw new Error(`${f.name} is still being written: stop the debug log first.`);
    await this.gate(f.id);
    const dir = await this.folderDir(f.folder);
    const blobs: Blob[] = [];
    for (const name of this.partNames(f)) blobs.push(gz ? await openGz(dir, name) : await openPlain(dir, name));
    return gz ? { blob: new Blob(blobs, { type: GZ_MIME }), name: `${f.name}.gz` } : { blob: new Blob(blobs, { type: 'text/plain' }), name: f.name };
  }

  /** L3 ("Compress while logging"): the parts being written close (the events' at once, the trace's after its next
   * batch), so they are compressed while the log goes on (every `LIVE_BATCH_MS` of compress.ts, beside the size of a
   * part). */
  roll(): void {
    this.log?.roll();
  }

  /** BL552: the closed parts not compressed yet (all of a file not being written; all but the last of one that is). */
  parts(): DebugPart[] {
    const out: DebugPart[] = [];
    for (const f of [...this.mine, ...this.found]) {
      // G7b: the session's ended captures not compressed yet (also while the log goes on).
      for (const e of f.caps.values()) if (e.done && e.stored === null) out.push({ key: f.id, part: e.file, run: (o) => this.packCapture(f, e, o) });
      if (f.sink !== null) {
        // G5: the sink's own record says which parts are compressed (one place, and no search per part).
        const list = f.sink.parts();
        const end = f.state === 'writing' ? list.length - 1 : list.length;
        for (let i = 0; i < end; i++) {
          const part = list[i].name;
          if (list[i].stored === null) out.push({ key: f.id, part, run: (o) => this.pack(f, part, o) });
        }
        continue;
      }
      const names = this.partNames(f);
      const closed = f.state === 'writing' ? names.slice(0, -1) : names;
      for (const part of closed) {
        if (f.gz.has(part)) continue;
        out.push({ key: f.id, part, run: (o) => this.pack(f, part, o) });
      }
    }
    return out;
  }

  private async pack(f: DebugFile, part: string, o: PackOptions): Promise<Packed> {
    const dir = await this.folderDir(f.folder);
    this.compressing = f.id;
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

  /** G7b: a capture compressed; its stored size goes to the engine's budget (this worker's log) and the Files row. */
  private async packCapture(f: DebugFile, e: CaptureEntry, o: PackOptions): Promise<Packed> {
    const dir = await this.folderDir(f.folder);
    this.compressing = f.id;
    try {
      const p = await compressFile(dir, e.file, o);
      // The budget may have dropped it meanwhile, or the session may have been deleted.
      const kept = f.caps.get(e.stem) === e && (this.mine.includes(f) || this.found.includes(f));
      if (kept) {
        e.stored = p.stored;
        if (f === this.cur) this.last?.captures?.stored(e.stem, p.stored);
      } else await removeIfThere(dir, e.file + GZ).catch(() => undefined);
      this.changed();
      return p;
    } finally {
      this.compressing = null;
    }
  }

  /** Deletes a debug file that is not being written: its parts, or its session's folder when the other file of the
   * session is not listed (any more). */
  async remove(id: string): Promise<void> {
    const f = this.file(id);
    if (f.state === 'writing') throw new Error(`${f.name} is still being written: stop the debug log first.`);
    const store = this.host.store();
    if (store === null) throw new Error('The storage is not open.');
    const all = [...this.mine, ...this.found];
    const other = all.find((x) => x !== f && x.folder === f.folder && listed(x));
    try {
      if (other === undefined) await removeIfThere(await store.root.getDirectoryHandle(DEBUG_DIR), f.folder, true);
      else {
        const dir = await this.folderDir(f.folder);
        // G7b: the events file's captures go with it (they are counted in its row).
        for (const name of [...this.partNames(f), ...[...f.caps.values()].map((c) => c.file)]) {
          await removeIfThere(dir, name);
          await removeIfThere(dir, name + GZ);
        }
      }
    } catch (e) {
      if (errName(e) !== 'NotFoundError') throw e;
    }
    const gone = (x: DebugFile): boolean => x === f || (other === undefined && x.folder === f.folder);
    for (const list of [this.mine, this.found]) {
      for (let i = list.length - 1; i >= 0; i--) if (gone(list[i])) list.splice(i, 1);
    }
    this.changed();
  }

  // --- the view --------------------------------------------------------------------------------------------------

  /** The snapshot's `debug` (made for each snapshot: snapshots go out when something changed, and the log touches
   * the core after each batch it writes). Sizes are the session's two files together; `files` has each. */
  view(): DebugLogView {
    const log = this.last;
    const f = this.cur;
    if (log === null || f === null) {
      return { on: false, categories: [], since: null, bytes: 0, stored: 0, written: 0, lines: 0, dropped: 0, droppedSpan: null, capBytes: 0, traceMode: DEFAULT_TRACE_MODE, file: null, files: [], captures: 0, capturesOpen: 0, capturesDropped: 0, capturesStored: 0, summary: [], error: this.error };
    }
    const st = log.stats();
    const files: DebugFileView[] = [fileStats(f, st)];
    const tf = this.curTrace;
    if (tf !== null && st.trace !== null && listed(tf)) files.push(fileStats(tf, st.trace));
    let bytes = 0;
    let stored = 0;
    let written = 0;
    let dropped = 0;
    let cap = 0;
    let from = Infinity;
    let to = -Infinity;
    for (const x of files) {
      bytes += x.bytes;
      stored += x.stored;
      written += x.written;
      dropped += x.dropped;
      cap += x.capBytes;
      if (x.droppedSpan !== null) {
        from = Math.min(from, x.droppedSpan.from);
        to = Math.max(to, x.droppedSpan.to);
      }
    }
    // G7b: the session's captures are part of its size (stored as the budget counts them).
    const cs = captureSizes(f.caps.values());
    const ce = log.captureStats();
    return {
      on: this.log !== null, categories: log.categories(), since: f.started, bytes: bytes + cs.plain, stored: stored + cs.stored, written, lines: lineCount(log), dropped,
      droppedSpan: from <= to ? { from, to } : null, capBytes: cap, traceMode: log.traceMode, file: { session: f.session, id: f.id, name: f.name }, files,
      captures: ce === null ? 0 : ce.captures, capturesOpen: ce === null ? 0 : ce.open, capturesDropped: ce === null ? 0 : ce.dropped, capturesStored: cs.stored, summary: log.summaryLines(), error: this.error,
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
    ];
  }

  private fileView(f: DebugFile): FileView {
    let size = f.sink !== null ? f.sink.plainBytes : f.size;
    // G5: this worker's file has its stored size in the sink (parts the cap removed no longer count).
    let stored = f.sink !== null ? f.sink.storedBytes : size;
    if (f.sink === null) for (const [name, bytes] of f.gz) stored += bytes - (f.sizes.get(name) ?? 0);
    // G7b: an events file's row counts its session's captures (the download with them is G9's).
    if (f.caps.size > 0) {
      const cs = captureSizes(f.caps.values());
      size += cs.plain;
      stored += cs.stored;
    }
    return {
      session: f.session, id: f.id, name: f.name, kind: 'debug', model: '', serial: '', n: 0,
      size, rows: f.state === 'writing' && this.log !== null && f.current ? lineCount(this.log, f.which) : f.lines, state: f.state,
      started: f.started, ended: f.ended, error: f.current && (f === this.cur || f === this.curTrace) ? this.error : null, toFolder: false, target: '', copied: 0, saved: false, current: f.current,
      gz: f.gz.size > 0, stored, compressing: this.compressing === f.id,
    };
  }

  private file(id: string): DebugFile {
    const f = this.owns(id) ? (this.mine.find((x) => x.id === id && listed(x)) ?? this.found.find((x) => x.id === id)) : undefined;
    if (f === undefined) throw new Error('No such file.');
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
        found.push(...(await readFound(d)));
      }
    } catch {
      // a folder that cannot be read is left out
    }
    found.sort((a, b) => a.started - b.started || (a.folder < b.folder ? -1 : a.folder > b.folder ? 1 : a.which === b.which ? 0 : a.which === 'events' ? -1 : 1));
    this.found = found.filter((f) => !this.mine.some((m) => m.folder === f.folder));
    if (this.found.length > 0) this.changed();
  }
}

/** A file of this worker is listed once it can hold anything: the events always, the trace from its first part. */
const listed = (f: DebugFile): boolean => f.which === 'events' || f.sink === null || f.sink.parts().length > 0;

/** One file of the view (`DebugLogView.files`). */
function fileStats(f: DebugFile, st: DebugFileStats): DebugFileView {
  const gone = f.sink === null ? [] : f.sink.droppedParts;
  const from = gone.length > 0 ? gone[0].first : null;
  const to = gone.length > 0 ? gone[gone.length - 1].last : null;
  return {
    which: f.which, id: f.id, name: f.name, bytes: st.plainBytes, stored: st.storedBytes, written: st.bytes, dropped: st.droppedBytes,
    droppedSpan: from !== null && to !== null ? { from: Math.round(from), to: Math.round(to) } : null, capBytes: f.sink === null ? 0 : f.sink.capBytes,
  };
}

/** The trace file's last comment line, written at stop (format 2): a trace whose events file is gone still reads
 * as finished. */
const TRACE_END_RE = /(^|\n)# trace end: /;

/** The debug files of an earlier worker's session folder (events, then trace when it has parts): their parts in
 * order, their size, the start from the events' header (else the trace's), and whether the log was stopped (the
 * events' `stop` line near the end of its last part, or the trace's end line). */
async function readFound(dir: DirLike): Promise<DebugFile[]> {
  // BL552: a part is `<name>` or `<name>.gz`; both there (a compress cut by a crash): the plain one (`settlePair`).
  const byName = new Map<string, { name: string; n: number; which: Which }>();
  let session = '';
  for await (const h of dir.values()) {
    const m = h.kind === 'file' ? PART_RE.exec(h.name) : null;
    if (m === null) continue;
    session = m[1];
    const name = m[4] === undefined ? h.name : h.name.slice(0, -GZ.length);
    byName.set(name, { name, n: Number(m[3]), which: m[2] === 'trace' ? 'trace' : 'events' });
  }
  const out: DebugFile[] = [];
  let stopped = false;
  let started = 0;
  for (const which of ['events', 'trace'] as const) {
    const parts = [...byName.values()].filter((p) => p.which === which).sort((a, b) => a.n - b.n);
    if (parts.length === 0) continue;
    const f = debugFile(which, session, dir.name, null, 0);
    let head = '';
    let tail = '';
    for (let i = 0; i < parts.length; i++) {
      const name = parts[i].name;
      const packed = (await settlePair(dir, name)) === 'gz';
      const b = await (await dir.getFileHandle(packed ? name + GZ : name)).getFile();
      const plain = packed ? await gzipPlainSize(b) : b.size;
      if (packed) f.gz.set(name, b.size);
      f.sizes.set(name, plain);
      f.size += plain;
      if (i === 0) head = await (packed ? await openPlain(dir, name) : b).slice(0, 1024).text();
      if (i === parts.length - 1) {
        const p = packed ? await openPlain(dir, name) : b;
        tail = await p.slice(Math.max(0, p.size - 65536)).text();
        const lm = (b as Blob & { lastModified?: number }).lastModified;
        f.ended = typeof lm === 'number' ? lm : 0;
      }
    }
    const m = /unix_ms=(\d+)/.exec(head);
    if (started === 0 && m !== null) started = Number(m[1]);
    if (which === 'events') stopped = tail.includes(STOP_MARK);
    f.state = stopped || (which === 'trace' && TRACE_END_RE.test(tail)) ? 'ready' : 'interrupted';
    f.parts = parts.map((p) => p.name);
    out.push(f);
  }
  for (const f of out) f.started = started;
  // G7b: the session's captures, counted with its events file.
  const ev = out.find((f) => f.which === 'events');
  if (ev !== undefined) ev.caps = await foundCaptures(dir);
  return out;
}
