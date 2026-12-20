// K2 (D43, D68): the live copy to a folder the visitor picked, in the worker beside the journal (only the worker can
// read files its sync handles hold). The serial monitor's DiskCopy (lib/serial/logger/copy.ts, used unchanged)
// writes a part of every file that goes to the folder every 10 s and joins the parts into the file's D50 name when
// it closes (`pickTarget` adds `-2`… on a clash); this file starts and stops it with the folder, turns its progress
// and errors into a `copy` wait and the folder's state, and saves finished or recovered files on request.
//
// Rules (proposed in notes-K2.md, for the owner to confirm):
// - Only files created while a folder is set go to it (`BenchStore.toFolder`); earlier ones stay in the browser
//   until the visitor saves them (`save`).
// - OPFS stays the source for Download and recovery (D49): nothing is deleted from it when a file reaches the folder.
// - A refused folder (NotAllowedError: the permission is gone) or another error is one line in `problems` when it
//   starts, and the folder's state; the copy goes on trying every 10 s, and the page's "Reconnect folder" posts the
//   same folder again. The first copy that works after an error also joins the files that closed meanwhile.
// - Another folder, or none: the files not yet whole in the old folder have their parts there removed (best
//   effort); with a new folder they start again in it, with none they stay in the browser only.
// - BL558: a type set to "Compressed (.gz)" in the folder (log/compressPolicy.ts, `gzFor`) is copied plain as before
//   while it is written (the parts are what a crash leaves in the folder, readable rows up to the last copy), and once
//   whole there (joined at its close, saved, or made whole in the browser) it is compressed into `<target>.gz` in the
//   folder, read back whole and only then the plain file deleted (BL552's commit, `compressAs`): a crash or a failure
//   before that leaves the plain file whole. The journal's `target` then names the `.gz`.
// - G10: the debug log's closed parts and captures, when its folder cell says so, are copied by debugfolder.ts
//   (`debugCopy`), which is handed the same folder.

import type { Clock } from '../clock';
import { DiskCopy, joinLog, partsDirName, pickTarget, type CopyProgress, type JoinResult } from '../../serial/logger/copy';
import { asDir, errName, removeIfThere, splitExt, taken, type DirLike } from '../../serial/logger/files';
import type { JournalEntry } from '../../serial/logger/journal';
import { readManifest, saveManifest, type FoundLog } from '../../serial/logger/recover';
import { SESSION, type EventLog } from '../log/events';
import type { CompressKind } from '../log/compressPolicy';
import { compressAs, GZ, SLICE_BYTES, type PackOptions } from '../log/gzip';
import { entryKind, recoveredFile, type BenchStore, type RecoveredFile } from '../log/store';
import type { DebugFolderCopy } from './debugfolder';
import type { BusyView, FolderView } from './protocol';

export interface FolderHost {
  readonly clock: Clock;
  store(): BenchStore | null;
  recovered(): RecoveredFile[];
  problem(text: string): void;
  touch(): void;
  wall(t: number): number;
  begin(what: BusyView['what'], key: string | null, total: number): BusyView;
  end(b: BusyView): void;
  /** BL525: the events file, for the folder's own lines (kind `folder`). */
  events(): EventLog;
}

/** ms between part copies (D68, the serial monitor's own). */
export const COPY_INTERVAL = 10_000;

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const refused = (e: unknown): boolean => {
  const n = errName(e);
  return n === 'NotAllowedError' || n === 'SecurityError';
};

/** Whether two handles are the same folder: `isSameEntry` where the handle has it, else the same object. */
async function sameFolder(a: DirLike, b: DirLike): Promise<boolean> {
  if (a === b) return true;
  const same = (a as { isSameEntry?: (o: unknown) => Promise<boolean> }).isSameEntry;
  if (typeof same !== 'function') return false;
  try {
    return await same.call(a, b);
  } catch {
    return false;
  }
}

/** A recovered file is whole in the folder as `target`: its dead session's manifest says so (recover.ts `settle`'s
 * 'done', with the name), so a later visit lists it as saved. An interrupted one is closed at what was kept. */
async function markSaved(found: FoundLog, target: string, wall: number): Promise<void> {
  const m = (await readManifest(found.dir)) ?? found.manifest;
  const e = m.entries.find((x) => x.id === found.entry.id);
  if (e === undefined) return;
  if (e.state === 'open') {
    e.state = 'closed';
    e.reason = 'stop';
    e.ended = wall;
    e.bytes = found.keep;
  }
  e.done = true;
  e.target = target;
  e.updated = wall;
  found.entry = e;
  await saveManifest(found.dir, m, wall);
}

/** BL558: a name for `<target>.gz` in `dir` that no file takes (`-2`… before the extension, as `pickTarget`). */
export async function pickGzName(dir: DirLike, target: string): Promise<string> {
  const [stem, ext] = splitExt(target);
  for (let k = 1; ; k++) {
    const n = `${k === 1 ? target : `${stem}-${k}${ext}`}${GZ}`;
    if (!(await taken(dir, n))) return n;
  }
}

export class FolderCopy {
  /** BL558: whether a file of this type is compressed in the folder (tools.ts: the compressor's policy). */
  gzFor: (kind: CompressKind) => boolean = () => false;
  /** BL558, tests: what every compress in the folder is given (slice, pause, a stop as a crash would). */
  packOptions: PackOptions = {};
  /** G10: the debug log's copy (tools.ts), handed the folder with every change. */
  debugCopy: DebugFolderCopy | null = null;
  private dir: DirLike | null = null;
  private copy: DiskCopy | null = null;
  private state: FolderView['state'] = 'copying';
  private error: string | null = null;
  private since = 0;
  private last: number | null = null;
  /** The `copy` wait of each file being copied, by journal id. */
  private readonly waits = new Map<string, BusyView>();
  /** `set` and `save` run one after the other. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly host: FolderHost) {}

  /** The folder's state for the snapshot; null without one. */
  view(): FolderView | null {
    const dir = this.dir;
    if (dir === null) return null;
    let files = 0;
    let behind = 0;
    const store = this.host.store();
    if (store !== null) {
      for (const e of store.journal.entries) {
        if (e.dest !== 'folder' || e.done) continue;
        files++;
        behind += Math.max(0, e.bytes - e.copied);
      }
    }
    return { name: dir.name, state: this.state, error: this.error, since: this.since, last: this.last, files, behind };
  }

  /** The `folder` command: a folder (the same one again: reconnect), another one, or none. */
  set(handle: FileSystemDirectoryHandle | null): Promise<void> {
    return this.serial(() => this.change(handle === null ? null : asDir(handle)));
  }

  /** The `folderSave` command. */
  save(session: string, id: string): Promise<void> {
    return this.serial(() => this.saveOne(session, id));
  }

  /** X9 (review 4 finding 2): a file of this session made whole in the browser (a stick or combined file, created
   * with `whole`) goes to the folder now, as "Save to the folder" would, when one is set; nothing when none is. A
   * failure is the folder's state and problem, as the live copy's; the file stays in the browser. */
  whole(id: string): Promise<void> {
    if (this.dir === null) return Promise.resolve();
    return this.serial(async () => {
      if (this.dir === null) return;
      try {
        await this.saveOne(this.store().session, id);
      } catch (e) {
        if (this.dir !== null) this.fail(e);
      }
    });
  }

  /** BL525: why Delete of a file is refused while a `copy` wait runs for it (its join or save would fail, the file
   * being gone from the browser), or null. `session` as the `remove` command names it. */
  deleteRefusal(session: string, id: string): string | null {
    const store = this.host.store();
    const own = store !== null && session === store.session;
    if (!this.waits.has(`${own ? '' : session}/${id}`)) return null;
    const name = own ? store.find(id)?.name : this.host.recovered().find((r) => r.session === session && r.id === id)?.found.entry.name;
    return `${name ?? id} is being copied to the folder: delete it once the copy is done.`;
  }

  /** BL558, tests: resolves when no save or compress of the folder is queued or running. */
  async idle(): Promise<void> {
    for (let q = null as Promise<unknown> | null; q !== this.queue; ) {
      q = this.queue;
      await q.catch(() => undefined);
    }
  }

  /** At shutdown, after every file was closed: the joins of the files just closed are written, then the copy stops. */
  async end(): Promise<void> {
    await this.queue.catch(() => undefined);
    // G10: the debug log's last parts (it was stopped before this).
    await this.debugCopy?.end();
    const c = this.copy;
    if (c === null) return;
    c.stop();
    this.host.store()?.flush();
    await c.idle();
    // BL558: the compresses the last joins queued.
    await this.queue.catch(() => undefined);
    this.copy = null;
    for (const b of this.waits.values()) this.host.end(b);
    this.waits.clear();
  }

  private serial<T>(task: () => Promise<T>): Promise<T> {
    const p = this.queue.then(task, task);
    this.queue = p.catch(() => undefined);
    return p;
  }

  private store(): BenchStore {
    const store = this.host.store();
    if (store === null) throw new Error('The browser storage is not available, so there is nothing to copy.');
    return store;
  }

  private async change(dir: DirLike | null): Promise<void> {
    const store = this.store();
    const j = store.journal;
    const old = this.dir;
    const c = this.copy;
    if (c !== null) {
      c.stop();
      this.copy = null;
      await c.idle();
    }
    for (const b of this.waits.values()) this.host.end(b);
    this.waits.clear();
    const same = old !== null && dir !== null && (await sameFolder(old, dir));
    if (dir !== null) this.line(`action=${same ? 'reconnected' : 'set'}; name=${dir.name}${old !== null && !same ? `; before=${old.name}` : ''}`);
    else if (old !== null) this.line(`action=cleared; name=${old.name}`);
    if (old !== null && !same) {
      // The files not yet whole in the old folder: their parts there go, and they start again in the new one.
      for (const e of j.entries) {
        if (e.dest !== 'folder' || e.done) continue;
        if (e.target !== '') await removeIfThere(old, partsDirName(e.target), true).catch(() => undefined);
        if (e.target !== '' || e.copied > 0) j.noteCopied(e, 0, 0, '');
        if (dir === null) j.setDest(e, 'browser');
      }
    }
    this.dir = dir;
    this.debugCopy?.set(dir);
    store.toFolder = dir !== null;
    this.state = 'copying';
    this.error = null;
    if (!same) {
      this.since = this.host.wall(this.host.clock.now());
      this.last = null;
    }
    this.host.touch();
    if (dir === null) return;
    const clock = this.host.clock;
    const copy = new DiskCopy(j, dir, {
      interval: COPY_INTERVAL,
      mono: () => clock.now(),
      timer: (fn, ms) => clock.timer(ms, fn),
      clear: (t) => (t as () => void)(),
      onProgress: (p) => this.progress(copy, p),
      onError: (e, err) => this.failed(copy, e, err),
      onJoined: (e) => this.joined(copy, e),
    });
    this.copy = copy;
    copy.start();
  }

  /** Something reached the folder: it works (again). After an error, the files that closed meanwhile are joined. */
  private ok(copy: DiskCopy): void {
    this.last = this.host.wall(this.host.clock.now());
    if (this.state !== 'copying') {
      if (this.dir !== null) this.line(`action=copying; name=${this.dir.name}`);
      this.state = 'copying';
      this.error = null;
      if (this.copy === copy) void copy.resume();
    }
    this.host.touch();
  }

  private progress(copy: DiskCopy, p: CopyProgress): void {
    if (this.copy !== copy) return;
    this.ok(copy);
    this.wait('', p.entry.id, p.done, p.total);
  }

  /** A `copy` wait while bytes are left (a catch-up in parts, a join of several parts or chunks, a save), for a
   * file of this session (`session` '') or of an earlier one; its `key` is the file's id, its `session` the file's. */
  private wait(session: string, id: string, done: number, total: number): void {
    const k = `${session}/${id}`;
    let b = this.waits.get(k);
    if (done >= total) {
      if (b !== undefined) {
        this.waits.delete(k);
        this.host.end(b);
      }
      return;
    }
    if (b === undefined) {
      b = this.host.begin('copy', id, total);
      // BL527: the file's session too, so the page finds the file when a recovered one shares its id.
      b.session = session !== '' ? session : this.host.store()?.session ?? '';
      this.waits.set(k, b);
    }
    b.done = done;
    b.total = total;
    this.host.touch();
  }

  private joined(copy: DiskCopy, e: JournalEntry): void {
    if (this.copy !== copy) return;
    this.wait('', e.id, 1, 1);
    this.ok(copy);
    const dir = this.dir;
    const kind = entryKind(e);
    if (dir === null || e.target === '' || !this.gzFor(kind)) return;
    void this.serial(async () => {
      const name = await this.pack(dir, '', e.id, kind, e.target, e.bytes);
      const store = this.host.store();
      if (name !== e.target && store !== null && store.find(e.id) === e) store.journal.markDone(e, name);
      this.host.touch();
    });
  }

  /** BL558: `target`, whole in `dir`, becomes `<target>.gz` there when its type is set so; returns the name the file
   * has now. A failure (or a stop as a crash would, in tests) leaves the plain file whole and is one problem line. */
  private async pack(dir: DirLike, session: string, id: string, kind: CompressKind, target: string, size: number): Promise<string> {
    if (!this.gzFor(kind)) return target;
    const o = this.packOptions;
    const slice = o.slice ?? SLICE_BYTES;
    const pause = o.pause ?? (() => new Promise<void>((r) => setTimeout(r, 0)));
    const total = size + 1;
    let done = 0;
    this.wait(session, id, 0, total);
    try {
      const gzName = await pickGzName(dir, target);
      const p = await compressAs(dir, target, gzName, {
        ...o,
        slice,
        now: () => this.host.clock.now(),
        pause: async () => {
          done = Math.min(size, done + slice);
          this.wait(session, id, done, total);
          await pause();
        },
      });
      this.line(`action=compress; file=${target}; target=${gzName}; plain=${p.plain}; stored=${p.stored}`);
      return gzName;
    } catch (err) {
      this.host.problem(`${target} could not be compressed in the folder "${dir.name}", so it stays there plain: ${message(err)}`);
      return target;
    } finally {
      this.wait(session, id, 1, 1);
    }
  }

  private failed(copy: DiskCopy, e: JournalEntry | null, err: unknown): void {
    if (this.copy !== copy) return;
    if (e !== null) this.wait('', e.id, 1, 1);
    this.fail(err);
  }

  private fail(err: unknown): void {
    const name = (this.dir as DirLike).name;
    const no = refused(err);
    const text = no
      ? `The folder "${name}" can no longer be written (the browser took its permission away). The files are kept in the browser; reconnect the folder and the copy catches up.`
      : `Copying to the folder "${name}" failed: ${message(err)}. The files are kept in the browser; the copy is tried again every 10 s.`;
    const state = no ? 'refused' : 'failed';
    if (this.state !== state || this.error !== text) {
      this.host.problem(text);
      this.line(`action=${state}; name=${name}${no ? '' : `; error=${message(err)}`}`);
    }
    this.state = state;
    this.error = text;
    this.host.touch();
  }

  // --- saving a finished file -------------------------------------------------------------------------------------

  private async saveOne(session: string, id: string): Promise<void> {
    const dir = this.dir;
    if (dir === null) throw new Error('No folder is set: pick one first.');
    const store = this.store();
    if (session === store.session) {
      const e = store.find(id);
      if (e === undefined) throw new Error('No such file.');
      if (e.state === 'open') {
        throw new Error(e.dest === 'folder' ? `${e.name} is being copied: it is joined in the folder when its log stops.` : `${e.name} is still being written: stop its log first.`);
      }
      if (e.dest === 'folder' && !e.done && this.copy !== null) {
        // Copied already, its join waiting (an error, or a reconnect not yet done): join it now.
        await this.copy.resume();
        await this.copy.idle();
        if (!e.done) throw new Error(this.error ?? `${e.name} could not be joined in the folder.`);
        this.line(`action=save; file=${e.name}; target=${e.target}`);
        return;
      }
      await store.released(e);
      const blob = await store.blob(e);
      const r = await this.write(dir, '', id, await pickTarget(dir, e.name), e.format, 0, blob, 0, blob.size);
      store.journal.markDone(e, r.name);
      this.line(`action=save; file=${e.name}; target=${r.name}`);
      const name = await this.pack(dir, '', id, entryKind(e), r.name, blob.size);
      if (name !== r.name) store.journal.markDone(e, name);
      return;
    }
    const recovered = this.host.recovered();
    const at = recovered.findIndex((r) => r.session === session && r.id === id);
    if (at < 0) throw new Error('No such file.');
    const f = recovered[at];
    const e = f.found.entry;
    // A file a dead session was copying to this same folder: its parts are joined with the rest of its journal file.
    const parts = e.dest === 'folder' && e.target !== '' && e.parts > 0 && (await taken(dir, partsDirName(e.target)).catch(() => false));
    const keep = f.found.keep;
    const target = parts ? e.target : await pickTarget(dir, e.name);
    const r = await this.write(dir, session, id, target, e.format, parts ? e.parts : 0, await store.recoveredBlob(f), parts ? Math.min(e.copied, keep) : 0, keep);
    await markSaved(f.found, r.name, this.host.wall(this.host.clock.now()));
    recovered[at] = recoveredFile(f.found);
    this.line(`action=save; file=${e.name}; target=${r.name}; session=${session}`);
    const name = await this.pack(dir, session, id, f.kind, r.name, keep);
    if (name !== r.name) {
      await markSaved(f.found, name, this.host.wall(this.host.clock.now()));
      const i = recovered.findIndex((x) => x.session === session && x.id === id);
      if (i >= 0) recovered[i] = recoveredFile(f.found);
    }
    this.host.touch();
  }

  /** BL525: a `folder` line in the events file (kept until one is open, G1), so a run's events say where its files
   * were copied. */
  private line(details: string): void {
    (this.host.events() as EventLog | null)?.line(this.host.clock.now(), SESSION, 'folder', details);
  }

  /** Writes a finished file whole into `dir` as `target` (`session` '' for this session's). */
  private async write(
    dir: DirLike, session: string, id: string, target: string, format: JournalEntry['format'], parts: number, journal: Blob, copied: number, keep: number,
  ): Promise<JoinResult> {
    const clock = this.host.clock;
    this.wait(session, id, 0, keep);
    try {
      const r = await joinLog(dir, target, format, parts, journal, copied, keep, (done, total) => this.wait(session, id, done, total), () => clock.now());
      this.wait(session, id, 1, 1);
      if (this.copy !== null) this.ok(this.copy);
      else this.last = this.host.wall(clock.now());
      return r;
    } catch (err) {
      this.wait(session, id, 1, 1);
      if (this.dir === dir) this.fail(err);
      throw new Error(`${target} could not be saved to the folder: ${message(err)}`);
    }
  }
}
