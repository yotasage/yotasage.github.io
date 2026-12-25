// The bench's storage (D43, D49): a thin layer over the serial monitor's journal (lib/serial/logger/journal.ts,
// used as it is) with the root folder `bench` in the origin's private storage. One session folder per worker life;
// every data file and the events file is one journal entry, written through a sync access handle (dedicated worker
// only). B1a has the journal, recovery on load and Download; K2 (D68) the live copy to a folder (worker/folder.ts,
// the serial monitor's copy.ts unchanged): a file created while a folder is set goes to it (`toFolder`). No rotation.
// OPFS stays the source for Download and recovery (D49): a file copied or saved to the folder stays here until the
// visitor deletes it (`tidy` never prunes saved files, unlike the serial monitor's day).
//
// Durability: every row is handed to the file at once (one `write` on the sync handle per row, no buffer of our
// own), so a closed tab or a crashed worker loses no row that was written. The journal flushes the files to the disk
// at most once per `flushMs`: 1000 ms here (the serial monitor uses 100), so a power cut or a crash of the whole
// browser loses at most about a second of rows, and the worker is not held up by a flush more than once a second
// (a flush can take 10 ms, which would delay the stamp of a meter reply). A closed file's handle is released at the
// next flush: `released` fires then, and only then may the file be offered for download (D49).
//
// The journal's Web Lock is named `serial-journal:<session>` whatever the root (a fixed prefix in journal.ts):
// harmless, as session names are random and recovery only looks at the folders of its own root.

import type { Clock } from '../clock';
import { keptLength, logBlob, MIME } from '../../serial/logger/download';
import { errName, removeIfThere, type DirLike } from '../../serial/logger/files';
import type { LogFormat } from '../../serial/logger/format';
import { Journal, type JournalEntry, type Manifest } from '../../serial/logger/journal';
import { logFile, prune, readManifest, sessionDirs, settle, type FoundLog, type LogStatus } from '../../serial/logger/recover';
import type { LogFile } from '../../serial/logger/sink';
import type { LogTime } from './hmcFormat';
import { isCombinedName, NameCounter, parseDataName } from './names';
import { compressFile, GZ, GZ_MIME, gunzipBlob, gzipBlob, joinGz, joinPlain, memberName, memberNames, membersSize, packMember, settlePair, type PackOptions, type Packed } from './gzip';
import { PendingEvents } from './pending';

/** The bench's folder in the origin's private storage. */
export const BENCH_ROOT = 'bench';
export const NAMES_FILE = 'names.json';

/** The bench's root in OPFS (worker or page). */
export async function benchRoot(): Promise<DirLike> {
  const opfs = await navigator.storage.getDirectory();
  return (await opfs.getDirectoryHandle(BENCH_ROOT, { create: true })) as unknown as DirLike;
}

/** A file as the page lists it. */
export interface StoredFile {
  session: string;
  /** The journal file in the session folder (`j000001`): with `session`, the file's key. */
  id: string;
  name: string;
  /** M3: `combined` for a combined file (D73, `Combined_<date>_<time>.csv`). M5: `stick` for a file read from a meter
   * (D76), under the meter's own name; its logger is `stick:<model>:<serial>` (`STICK_LOGGER`), which gives `model`, `serial`.
   * G2: `debug` for the opt-in debug log (`InstrumentControl_debug_<date>_<time>.txt`), never a journal entry: parts in
   * the root's `debug/` folder (lib/bench/worker/debuglog.ts), listed and downloaded through the same path. */
  kind: 'data' | 'events' | 'combined' | 'stick' | 'debug';
  /** `HMC8012`, the serial number and `<n>` of a data file; '' and 0 for the events file. */
  model: string;
  serial: string;
  n: number;
  /** Bytes and rows (events: lines) written. For a file of a session that died: the bytes up to the last whole line. */
  size: number;
  rows: number;
  /** `writing`: open. `closing`: closed, its handle not yet released (no download yet, D49). `ready`: can be
   * downloaded or deleted. `interrupted`: left open by a session that died; what was kept can be downloaded. */
  state: 'writing' | 'closing' | 'ready' | 'interrupted';
  /** Unix ms of the start and of the close (0 while open). */
  started: number;
  ended: number;
  error: string | null;
  /** K2 (D68): the file goes to the folder (it was created while one was set); false: kept in the browser only. */
  toFolder: boolean;
  /** Its name in the folder (`pickTarget` adds `-2`… on a clash): '' before its first part, and for a file that
   * was never copied or saved. */
  target: string;
  /** Bytes already in the folder (in parts while it is written; all of it once `saved`). */
  copied: number;
  /** Whole in the folder under `target`: joined at its close, or saved there by the visitor. */
  saved: boolean;
  /** BL552: kept compressed (`<id>.gz` in the session folder; a debug file: any of its parts); `size` stays the
   * plain bytes, `stored` the bytes it takes in the browser's storage (`size` while plain). `compressing`: now. */
  gz: boolean;
  stored: number;
  compressing: boolean;
}

/** A file of an earlier session, found on load. */
export interface RecoveredFile extends StoredFile {
  found: FoundLog;
}

/** M5: the logger of a file read from a meter: `stick:HMC8012:029645241`. */
export const STICK_LOGGER = 'stick:';

function stored(session: string, e: JournalEntry, state: StoredFile['state'], size: number, gzBytes = 0): StoredFile {
  if (e.logger.startsWith(STICK_LOGGER)) {
    const [, model = '', serial = ''] = e.logger.split(':');
    return { ...stored(session, { ...e, logger: '', name: '' }, state, size, gzBytes), name: e.name, kind: 'stick', model, serial };
  }
  const p = parseDataName(e.name);
  return {
    session, id: e.id, name: e.name, kind: p ? 'data' : isCombinedName(e.name) ? 'combined' : 'events', model: p ? p.model : '', serial: p ? p.serial : '', n: p ? p.n : 0,
    size, rows: e.records, state, started: e.wall, ended: e.ended, error: e.error,
    toFolder: e.dest === 'folder', target: e.target, copied: e.done ? size : e.copied, saved: e.done,
    gz: gzBytes > 0, stored: gzBytes > 0 ? gzBytes : size, compressing: false,
  };
}

/** BL558: a journal entry's type as the Files view lists it (`stored` below gives the same). */
export function entryKind(e: JournalEntry): StoredFile['kind'] {
  if (e.logger.startsWith(STICK_LOGGER)) return 'stick';
  return parseDataName(e.name) ? 'data' : isCombinedName(e.name) ? 'combined' : 'events';
}

/** BL552: the bytes of the `.gz` of a found file kept compressed. */
const packedFound = new WeakMap<FoundLog, number>();

/** A file of an earlier session as the page lists it (again after `settle` changed its entry). */
export function recoveredFile(found: FoundLog): RecoveredFile {
  return { ...stored(found.session, found.entry, found.entry.state === 'open' ? 'interrupted' : 'ready', found.keep, packedFound.get(found) ?? 0), found };
}

/** BL552: a file waits for the folder copy (its parts and join read the plain journal file): never compressed then. */
export const forFolder = (e: JournalEntry): boolean => e.dest === 'folder' && !e.done;

/** L3: a file kept as gzip members while it was written (its first `packed` bytes). */
export const hasMembers = (e: JournalEntry): boolean => (e.members ?? 0) > 0;

/** L3: what "Compress while logging" compresses while it is written: a data or events file kept in the browser (not one
 * whose folder copy reads its plain journal file, nor a stick or combined file, which are written whole and soon). */
export const livePackable = (e: JournalEntry): boolean =>
  e.state === 'open' && !forFolder(e) && !e.error && !e.logger.startsWith(STICK_LOGGER) && !isCombinedName(e.name);

export interface StoreOptions {
  clock: Clock;
  time: LogTime;
  /** At most one flush per this many ms; default 1000. */
  flushMs?: number;
  /** Hold the session's Web Lock; default: when `navigator.locks` exists. */
  lock?: boolean;
}

export class BenchStore {
  readonly names = new NameCounter();
  readonly time: LogTime;
  private readonly entryOf = new Map<LogFile, JournalEntry>();
  private readonly free = new Set<string>();
  private readonly watchers: ((file: StoredFile) => void)[] = [];
  private index = 0;
  private saving: Promise<void> = Promise.resolve();
  private namesDirty = false;
  private closed = false;
  /** Errors of the journal and of saving `names.json`, newest last (the page shows them). */
  readonly errors: string[] = [];
  /** BL524: the events kept between two runs, also in the session folder (lib/bench/log/pending.ts). */
  readonly pending: PendingEvents;
  /** BL552: the bytes of each file kept compressed (`<id>.gz`), and the file being compressed. */
  private readonly packed = new Map<string, number>();
  /** L3: the bytes of the members of each file compressed while it was written. */
  private readonly members = new Map<string, number>();
  compressing: string | null = null;
  /** BL552: every reader of a file waits here first (the compressor's `gate`: a compress of it ends, and none starts
   * for a while), by key `<session>/<id>`. */
  gate: (key: string) => Promise<void> = () => Promise.resolve();

  private constructor(
    readonly root: DirLike,
    readonly journal: Journal,
    time: LogTime,
    private readonly cancels: Set<() => void>,
    clock: Clock,
    flushMs: number,
  ) {
    this.time = time;
    this.pending = new PendingEvents(journal.dir, clock, flushMs, this.errors);
    journal.listen((e) => {
      if (e.type === 'released' && e.entry) {
        this.free.add(e.entry.id);
        const file = this.describe(e.entry);
        for (const fn of this.watchers.slice()) fn(file);
      } else if (e.type === 'error') this.errors.push(e.error);
    });
    this.names.onChange = () => this.saveNames();
  }

  /** Starts a session in `root`: reads which names are taken, then opens the journal. */
  static async open(root: DirLike, o: StoreOptions): Promise<BenchStore> {
    const clock = o.clock;
    const cancels = new Set<() => void>();
    const names: string[] = [];
    for (const dir of await sessionDirs(root)) {
      const m = await readManifest(dir);
      if (m) for (const e of m.entries) names.push(e.name);
    }
    let saved: unknown = null;
    try {
      saved = JSON.parse(await (await (await root.getFileHandle(NAMES_FILE)).getFile()).text());
    } catch {
      // no names.json yet, or one that does not parse: the manifests count
    }
    const flushMs = o.flushMs ?? 1000;
    const journal = await Journal.start(root, {
      flushMs,
      lock: o.lock,
      wall: () => clock.now() + o.time.offsetMs,
      mono: () => clock.now(),
      timer: (fn, ms) => {
        const cancel = clock.timer(ms, () => {
          cancels.delete(cancel);
          fn();
        });
        cancels.add(cancel);
      },
    });
    const store = new BenchStore(root, journal, o.time, cancels, clock, flushMs);
    for (const n of names) store.names.seen(n);
    store.names.load(saved);
    return store;
  }

  get session(): string {
    return this.journal.session;
  }

  /** K2 (D68): whether files created from now on go to the folder (set while one is). Files already open keep
   * where they go. */
  get toFolder(): boolean {
    return this.journal.dest === 'folder';
  }

  set toFolder(on: boolean) {
    this.journal.dest = on ? 'folder' : 'browser';
  }

  // --- files -----------------------------------------------------------------------------------------------------

  /** Opens a new file that starts at stamp `t`. `logger` is the instrument's key (`HMC8012:029970603`) or `events`.
   * X9 (review 4 finding 2): `whole` keeps it in the browser while it is written, also while a folder is set (no
   * part of it goes to the folder): a stick or combined file, which is dropped when it does not end well and goes to
   * the folder only once whole (`FolderCopy.whole`). */
  create(name: string, logger: string, format: LogFormat, t: number, whole = false): LogFile {
    const wall = t + this.time.offsetMs;
    const file: LogFile = { logger, loggerId: 0, name, format, index: this.index++, pair: { stamp: t, wall }, stamp: t, wall, bytes: 0, records: 0 };
    this.journal.open(file);
    const e = this.journal.entries[this.journal.entries.length - 1];
    if (whole && e.dest !== 'browser') this.journal.setDest(e, 'browser');
    this.entryOf.set(file, e);
    return file;
  }

  /** Appends bytes (whole lines) at once. The caller raises `file.records` first; `data` may be a view that is
   * used again after the call. */
  write(file: LogFile, data: Uint8Array): void {
    file.bytes += data.length;
    this.journal.write(file, data);
  }

  /** Closes a file; its handle is released at the next flush (`released`). */
  close(file: LogFile): void {
    this.journal.close(file, 'stop');
  }

  /** The journal entry of a file this store opened. */
  entry(file: LogFile): JournalEntry {
    const e = this.entryOf.get(file);
    if (!e) throw new Error(`${file.name} is not a file of this store`);
    return e;
  }

  /** Flushes now (the journal's timer does it by itself; call before reading a file back in a test or at the end). */
  flush(): void {
    this.journal.flush();
  }

  // --- for the page ----------------------------------------------------------------------------------------------

  private describe(e: JournalEntry): StoredFile {
    const m = this.members.get(e.id) ?? 0;
    const gz = this.packed.get(e.id) ?? (m > 0 ? m + e.bytes - (e.packed ?? 0) : 0);
    const f = stored(this.session, e, e.state === 'open' ? 'writing' : this.free.has(e.id) ? 'ready' : 'closing', e.bytes, gz);
    if (this.compressing === e.id) f.compressing = true;
    return f;
  }

  /** This session's files, oldest first. */
  list(): StoredFile[] {
    return this.journal.entries.map((e) => this.describe(e));
  }

  /** Resolves when the entry's handle is released (D49): at once when it already is. */
  released(entry: JournalEntry): Promise<void> {
    return this.journal.released(entry);
  }

  /** Whether the journal has released the entry: only then is Download offered. */
  isReleased(entry: JournalEntry): boolean {
    return this.free.has(entry.id);
  }

  /** Calls `fn` each time a file is released; returns a function that stops it. */
  onReleased(fn: (file: StoredFile) => void): () => void {
    this.watchers.push(fn);
    return () => {
      const i = this.watchers.indexOf(fn);
      if (i >= 0) this.watchers.splice(i, 1);
    };
  }

  /** An entry of this session by its id. */
  find(id: string): JournalEntry | undefined {
    return this.journal.entry(id);
  }

  /** The bytes of a released file, for a download (BL552: decompressed when it is kept compressed). Throws while the
   * file is open or not yet released. */
  async blob(entry: JournalEntry): Promise<Blob> {
    if (!this.free.has(entry.id) || entry.state === 'open') throw new Error(`${entry.name} is still being written`);
    await this.gate(`${this.session}/${entry.id}`);
    if (hasMembers(entry)) return joinPlain(this.journal.dir, entry.id, entry.members ?? 0, entry.plain ? await this.journal.file(entry) : null, MIME[entry.format]);
    if (this.packed.has(entry.id)) return gunzipBlob(await (await this.journal.dir.getFileHandle(entry.id + GZ)).getFile(), MIME[entry.format]);
    return logBlob(await this.journal.file(entry), entry.format);
  }

  /** BL552: a released file as gzip (its `.gz`, or compressed now, streamed (BL558), when it is kept plain). */
  async gzBlob(entry: JournalEntry): Promise<Blob> {
    if (!this.free.has(entry.id) || entry.state === 'open') throw new Error(`${entry.name} is still being written`);
    await this.gate(`${this.session}/${entry.id}`);
    if (hasMembers(entry)) return joinGz(this.journal.dir, entry.id, entry.members ?? 0, entry.plain ? await this.journal.file(entry) : null);
    if (this.packed.has(entry.id)) return (await (await this.journal.dir.getFileHandle(entry.id + GZ)).getFile()).slice(0, undefined, GZ_MIME);
    return gzipBlob(await this.journal.file(entry));
  }

  /** BL552: whether the file is kept compressed. */
  isPacked(entry: JournalEntry): boolean {
    return this.packed.has(entry.id);
  }

  /** BL552: compresses a closed, released file into `<id>.gz` (gzip.ts `compressFile`); refused while it is open, held
   * or waits for the folder copy. */
  async compress(entry: JournalEntry, o: PackOptions = {}): Promise<Packed> {
    if (!this.free.has(entry.id) || entry.state === 'open' || forFolder(entry)) throw new Error(`${entry.name} is not finished`);
    this.compressing = entry.id;
    try {
      if (hasMembers(entry)) return await this.packRest(entry, o);
      const p = await compressFile(this.journal.dir, entry.id, o);
      if (this.journal.entry(entry.id) === entry) this.packed.set(entry.id, p.stored);
      else await removeIfThere(this.journal.dir, entry.id + GZ);
      return p;
    } finally {
      this.compressing = null;
    }
  }

  /** L3: a closed file with members: its plain rest becomes the last member (none when it is empty), the manifest
   * says so (flushed), then the plain file goes. A crash before the manifest leaves an unnamed member (recovery deletes
   * it); after it, an unnamed plain file (`tidy` deletes it). */
  private async packRest(entry: JournalEntry, o: PackOptions): Promise<Packed> {
    const dir = this.journal.dir;
    const t0 = (o.now ?? Date.now)();
    const rest = entry.plain ? await this.journal.file(entry) : null;
    const k = (entry.members ?? 0) + 1;
    const p = rest !== null && rest.size > 0 ? await packMember(dir, entry.id, k, rest, o) : null;
    const old = entry.plain;
    if (p !== null) {
      entry.members = k;
      this.members.set(entry.id, (this.members.get(entry.id) ?? 0) + p.stored);
    }
    entry.packed = entry.bytes;
    entry.plain = '';
    this.journal.commitManifest();
    if (old) await removeIfThere(dir, old);
    const total = this.members.get(entry.id) ?? 0;
    if (this.journal.entry(entry.id) === entry) this.packed.set(entry.id, total);
    return { plain: rest?.size ?? 0, stored: p?.stored ?? 0, ms: (o.now ?? Date.now)() - t0 };
  }

  /** L3 ("Compress while logging"): the bytes written since the file's last batch become its next member (checked),
   * then the journal's `cut` moves the plain file on past them. Null when there is nothing to do (the file is not
   * `livePackable`, holds no new bytes, or closed meanwhile: the member is then deleted). `cutAt` is for tests. */
  async batch(entry: JournalEntry, o: PackOptions & { cutAt?: (at: 'opened' | 'committed') => void } = {}): Promise<Packed | null> {
    if (!livePackable(entry)) return null;
    const from = entry.packed ?? 0;
    const upto = this.journal.readable(entry);
    if (upto <= from) return null;
    const buf = new Uint8Array(upto - from);
    this.journal.read(entry, from, buf);
    const k = (entry.members ?? 0) + 1;
    const dir = this.journal.dir;
    this.compressing = entry.id;
    try {
      const p = await packMember(dir, entry.id, k, new Blob([buf]), o);
      if (!(await this.journal.cut(entry, upto, o.cutAt))) {
        await removeIfThere(dir, memberName(entry.id, k));
        return null;
      }
      this.members.set(entry.id, (this.members.get(entry.id) ?? 0) + p.stored);
      return p;
    } finally {
      this.compressing = null;
    }
  }

  /** BL552: the bytes of a file of an earlier session (through `gate`, as `blob`). */
  async recoveredBlob(file: RecoveredFile): Promise<Blob> {
    await this.gate(`${file.session}/${file.id}`);
    return recoveredBlob(file);
  }

  /** Deletes a finished, released file of this session (BL552: with its `.gz`); false while it is open or held. */
  async remove(entry: JournalEntry): Promise<boolean> {
    if (!this.free.has(entry.id)) return false;
    const done = await this.journal.forget(entry);
    if (done) {
      this.free.delete(entry.id);
      this.packed.delete(entry.id);
      this.members.delete(entry.id);
      await removeIfThere(this.journal.dir, entry.id + GZ);
      for (const name of memberNames(entry.id, entry.members ?? 0)) await removeIfThere(this.journal.dir, name);
    }
    return done;
  }

  // --- names.json ------------------------------------------------------------------------------------------------

  private saveNames(): void {
    if (this.namesDirty) return;
    this.namesDirty = true;
    this.saving = this.saving.then(async () => {
      this.namesDirty = false;
      try {
        const w = await (await this.root.getFileHandle(NAMES_FILE, { create: true })).createWritable();
        await w.write(new TextEncoder().encode(JSON.stringify(this.names)));
        await w.close();
      } catch (e) {
        this.errors.push(`names.json: ${e instanceof Error ? e.message : String(e)}`);
      }
    });
  }

  /** Resolves when `names.json` holds every number given so far. */
  namesSaved(): Promise<void> {
    return this.saving;
  }

  // --- the end ---------------------------------------------------------------------------------------------------

  /** Flushes, releases every handle and the lock, and cancels the journal's timers. Files still open stay `open`
   * in the manifest, as after a crash: close them first (InstrumentLog.stop, EventLog.stop). */
  async shutdown(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    await this.saving;
    await this.pending.close();
    this.journal.dispose();
    for (const c of this.cancels) c();
    this.cancels.clear();
  }
}

// --- recovery on load (D43) ----------------------------------------------------------------------------------------

/** The files of sessions that are not alive, oldest session first. `alive(session)`: in the worker, the store's
 * own session or one whose lock is held (`heldSessions()` of lib/serial/logger/recover.ts). As the serial monitor's
 * `scanLogs`, and BL552: a file kept compressed (`<id>.gz` only) is found too, and a `.gz` beside its plain file (a
 * compress cut by a crash) is deleted first (gzip.ts `settlePair`). */
export async function recoverFiles(root: DirLike, alive: (session: string) => boolean): Promise<RecoveredFile[]> {
  const out: RecoveredFile[] = [];
  for (const dir of await sessionDirs(root)) {
    if (alive(dir.name)) continue;
    const manifest = await readManifest(dir);
    if (!manifest) continue;
    for (const entry of manifest.entries) {
      if (hasMembers(entry)) {
        out.push(await foundWithMembers(dir, manifest, entry));
        continue;
      }
      const has = await settlePair(dir, entry.id);
      if (has === 'none') continue;
      const file = await (await dir.getFileHandle(has === 'gz' ? entry.id + GZ : entry.id)).getFile();
      const status = statusOf(entry);
      // A compressed file was closed and whole: its plain bytes are the manifest's.
      const keep = has === 'gz' ? entry.bytes : await keptLength(file, entry.format);
      const found: FoundLog = { session: dir.name, dir, manifest, entry, status, size: file.size, keep };
      if (has === 'gz') packedFound.set(found, file.size);
      out.push(recoveredFile(found));
    }
  }
  return out;
}

const statusOf = (entry: JournalEntry): LogStatus => (entry.state === 'open' ? 'interrupted' : entry.done ? 'saved' : entry.dest === 'browser' ? 'browser' : 'unsaved');

/** L3: a found file with members. A member past the manifest's count (a batch cut by a crash before the journal's
 * commit) is deleted; the plain rest (`plain`) counts up to its last whole line. Kept as it is (members and rest:
 * never compressed further after its session), so `isPackedFound` is true. */
async function foundWithMembers(dir: DirLike, manifest: Manifest, entry: JournalEntry): Promise<RecoveredFile> {
  const n = entry.members ?? 0;
  await removeIfThere(dir, memberName(entry.id, n + 1));
  let rest: Blob | null = null;
  if (entry.plain) {
    try {
      rest = await (await dir.getFileHandle(entry.plain)).getFile();
    } catch (e) {
      if (errName(e) !== 'NotFoundError') throw e;
    }
  }
  const restKeep = rest === null ? 0 : await keptLength(rest, entry.format);
  const stored = (await membersSize(dir, entry.id, n)) + restKeep;
  const found: FoundLog = { session: dir.name, dir, manifest, entry, status: statusOf(entry), size: rest?.size ?? 0, keep: (entry.packed ?? 0) + restKeep };
  packedFound.set(found, stored);
  return recoveredFile(found);
}

async function restOf(f: FoundLog): Promise<Blob | null> {
  if (!f.entry.plain) return null;
  const rest = await logFile(f);
  return rest.slice(0, Math.max(0, f.keep - (f.entry.packed ?? 0)));
}

/** The bytes of a recovered file up to its last whole line, for a download (decompressed when kept compressed). */
export async function recoveredBlob(file: RecoveredFile): Promise<Blob> {
  const f = file.found;
  if (hasMembers(f.entry)) return joinPlain(f.dir, f.entry.id, f.entry.members ?? 0, await restOf(f), MIME[f.entry.format]);
  if (packedFound.has(f)) return (await gunzipBlob(await (await f.dir.getFileHandle(f.entry.id + GZ)).getFile(), MIME[f.entry.format])).slice(0, f.keep, MIME[f.entry.format]);
  return logBlob(await logFile(f), f.entry.format, f.keep);
}

/** BL552: a recovered file as gzip (its `.gz`, or compressed now, streamed: BL558). */
export async function recoveredGz(file: RecoveredFile): Promise<Blob> {
  const f = file.found;
  if (hasMembers(f.entry)) return joinGz(f.dir, f.entry.id, f.entry.members ?? 0, await restOf(f));
  if (packedFound.has(f)) return (await (await f.dir.getFileHandle(f.entry.id + GZ)).getFile()).slice(0, undefined, GZ_MIME);
  return gzipBlob(await recoveredBlob(file));
}

/** BL552: compresses a closed recovered file (not one interrupted, nor one waiting for the folder); updates `file`. */
export async function compressRecovered(file: RecoveredFile, o: PackOptions = {}): Promise<Packed> {
  const f = file.found;
  if (f.entry.state !== 'closed' || forFolder(f.entry) || packedFound.has(f)) throw new Error(`${file.name} is not to be compressed`);
  file.compressing = true;
  try {
    const p = await compressFile(f.dir, f.entry.id, o);
    packedFound.set(f, p.stored);
    file.gz = true;
    file.stored = p.stored;
    return p;
  } finally {
    file.compressing = false;
  }
}

/** Whether a recovered file is kept compressed. */
export const isPackedFound = (file: RecoveredFile): boolean => packedFound.has(file.found);

/** Deletes a recovered file (BL552: with its `.gz`). */
export async function removeRecovered(file: RecoveredFile, wall = Date.now()): Promise<void> {
  const e = file.found.entry;
  await settle(file.found, 'discard', wall);
  await removeIfThere(file.found.dir, e.id + GZ);
  if (e.plain) await removeIfThere(file.found.dir, e.plain);
  for (const name of memberNames(e.id, e.members ?? 0)) await removeIfThere(file.found.dir, name);
}

/** Removes what dead sessions left behind that no manifest lists (spare journal files) and sessions without files.
 * Files saved to a folder are kept (no `keepMs`): only the visitor deletes a file (D49). */
export async function tidy(root: DirLike, alive: (session: string) => boolean, wall = Date.now()): Promise<{ files: number; sessions: number }> {
  try {
    return await prune(root, alive, wall, Infinity);
  } catch (e) {
    if (errName(e) === 'NoModificationAllowedError') return { files: 0, sessions: 0 };
    throw e;
  }
}
