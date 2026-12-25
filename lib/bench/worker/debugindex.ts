// G10 (docs/debug-log/plan.md "Keeping faults on long runs"): the index file of a debug session's folder, so a load
// (`readFound`) does not open every part. With the caps counted in stored bytes a session holds hundreds of parts
// (a part closes every few minutes under "Compress while logging" or the folder copy's roll), and reading each one's
// size, a compressed one's gzip trailer, the first part's header and the last one's tail took a few OPFS calls each.
//
// The file is `<session>_index.json` in the session's folder (next to the parts, which neither PART_RE nor
// CAPTURE_RE take it for), written whole through a writable (which replaces the file only at its close, so a crash
// leaves the old index or the new one, never half of one) whenever a part closes, is compressed or removed, a capture
// is kept, compressed or dropped, and at stop. Format (JSON, version 1):
//
//   { "format": "Instrument control debug index", "version": 1, "session": "<session>", "folder": "<folder>",
//     "written": <Unix ms>, "started": <Unix ms of the log's start>, "ended": <Unix ms, 0 while written>,
//     "whole": <every part of both files listed: written at stop or rebuilt on a load>,
//     "stopped": <the events' stop line was written>, "traceEnded": <the trace's end line was written>,
//     "events": [<part>…], "trace": [<part>…], "captures": [<capture>…] }
//   <part>    = { "name", "n", "bytes" (plain), "stored" (its .gz's bytes, null while plain), "first", "last" (Unix ms
//               of its first and last line, null when not known) }: G5's PartInfo as it is; closed parts only.
//   <capture> = { "stem", "file" (the plain name), "plain", "stored" (null while plain) }: ended captures only.
//
// A load lists the folder's names (no file is opened for that) and takes a part from the index when it is listed
// there in the same state (plain, or `.gz` with a stored size). A part the index does not have (the one being written
// at a crash, one compressed after the index was written, a compress cut by a crash: `settlePair`) is read as before,
// and so is the last part's tail unless the index is whole and has that part (it then says whether the log was
// stopped). A missing, damaged or stale index is rebuilt that way and written again, so the next load reads only the
// index. Rebuilt entries have no first and last time (that would mean reading every line).
//
// G8b (BL586): when that tail says the log was not stopped (a crash) and the caller allows it for the session (not
// this worker's, not one whose lock another tab holds), a long episode open at the end is closed: the events are read
// back from the last part to the last `summary-hour` line (in 1 MB slices, whole lines; the whole file when there is
// none, a log of under an hour) and lib/debuglog/episodeCut.ts finds the episode still open; its `episode-end` line
// (`cut=yes; still_going=unknown`) is written as a new last part of the events, `<session>_part-<n + 1>.txt`, since a
// part kept `.gz` cannot be appended to and the parts the index lists stay as they are. The index is then rebuilt
// with that part (whole), so the next load reads no tail and closes nothing again; a load that still reads it finds
// the episode's end after the checkpoint.

import type { PartInfo, PartsSink } from '../../debuglog';
import { removeIfThere, type DirLike } from '../../serial/logger/files';
import type { FileView } from './protocol';
import { GZ, gzipPlainSize, openPlain, settlePair } from '../log/gzip';
import { CAPTURE_RE, type CaptureEntry } from './debugcaptures';
import { CHECKPOINT_MARK, cutText, scanEpisodes } from '../../debuglog/episodeCut';

export const INDEX_FORMAT = 'Instrument control debug index';
export const INDEX_VERSION = 1;
/** The index file's name ends so: `<session>_index.json`. */
export const INDEX_SUFFIX = '_index.json';
export const ID_PREFIX = 'debug:';
/** G6b: the trace file's name and id add this to the events'. */
export const TRACE_SUFFIX = '_trace';
export const PART_RE = /^(.+)_(part|trace)-(\d+)\.txt(\.gz)?$/;
const STOP_MARK = '\tdebuglog\tstop\t';
/** The trace file's last comment line, written at stop (format 2): a trace whose events file is gone still reads
 * as finished. */
const TRACE_END_RE = /(^|\n)# trace end: /;

export type Which = 'events' | 'trace';

/** A debug file as listed: this worker's (`current`) or one found on load. A session has an events file and, once
 * the trace wrote a line, a trace file, in the same folder. */
export interface DebugFile {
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
  /** G10: a found file's part records (from the index, or rebuilt), for its index after a compress or a delete. */
  infos: PartInfo[];
  /** G7b: the session's captures by stem (events files only): this worker's as its sink writes them, or found. */
  caps: Map<string, CaptureEntry>;
}

/** A debug file's record: `sink` for this worker's (then `current`), null for one found on load. */
export function debugFile(which: Which, session: string, folder: string, sink: PartsSink | null, started: number): DebugFile {
  const base = which === 'trace' ? folder + TRACE_SUFFIX : folder;
  return { which, id: ID_PREFIX + base, name: `${base}.txt`, session, folder, current: sink !== null, state: 'writing', size: 0, lines: 0, started, ended: 0, parts: [], sink, gz: new Map(), sizes: new Map(), infos: [], caps: new Map() };
}

export interface IndexCapture {
  stem: string;
  file: string;
  plain: number;
  stored: number | null;
}

export interface DebugIndex {
  format: string;
  version: number;
  session: string;
  folder: string;
  written: number;
  started: number;
  ended: number;
  whole: boolean;
  stopped: boolean;
  traceEnded: boolean;
  events: PartInfo[];
  trace: PartInfo[];
  captures: IndexCapture[];
}

export const indexName = (session: string): string => session + INDEX_SUFFIX;

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const numOrNull = (v: unknown): v is number | null => v === null || num(v);

function readPart(v: unknown): PartInfo | null {
  if (v === null || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  if (typeof o.name !== 'string' || !num(o.n) || !num(o.bytes) || !numOrNull(o.stored) || !numOrNull(o.first) || !numOrNull(o.last)) return null;
  return { name: o.name, n: o.n, bytes: o.bytes, stored: o.stored, first: o.first, last: o.last };
}

function readCapture(v: unknown): IndexCapture | null {
  if (v === null || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  if (typeof o.stem !== 'string' || typeof o.file !== 'string' || !num(o.plain) || !numOrNull(o.stored)) return null;
  return { stem: o.stem, file: o.file, plain: o.plain, stored: o.stored };
}

/** The index in a file's text; null when it is not one (damaged, another format or version). */
export function parseIndex(text: string): DebugIndex | null {
  let o: Record<string, unknown>;
  try {
    o = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (o === null || typeof o !== 'object' || o.format !== INDEX_FORMAT || o.version !== INDEX_VERSION) return null;
  const list = <T>(v: unknown, read: (x: unknown) => T | null): T[] | null => {
    if (!Array.isArray(v)) return null;
    const out: T[] = [];
    for (const x of v) {
      const r = read(x);
      if (r === null) return null;
      out.push(r);
    }
    return out;
  };
  const events = list(o.events, readPart);
  const trace = list(o.trace, readPart);
  const captures = list(o.captures, readCapture);
  if (events === null || trace === null || captures === null || typeof o.session !== 'string' || typeof o.folder !== 'string') return null;
  if (!num(o.written) || !num(o.started) || !num(o.ended)) return null;
  return {
    format: INDEX_FORMAT, version: INDEX_VERSION, session: o.session, folder: o.folder, written: o.written, started: o.started, ended: o.ended,
    whole: o.whole === true, stopped: o.stopped === true, traceEnded: o.traceEnded === true, events, trace, captures,
  };
}

/** Writes the index whole (a writable: the old file stays until the new one is closed). */
export async function writeIndex(dir: DirLike, idx: DebugIndex): Promise<void> {
  const w = await (await dir.getFileHandle(indexName(idx.session), { create: true })).createWritable();
  try {
    await w.write(new TextEncoder().encode(JSON.stringify(idx)));
    await w.close();
  } catch (e) {
    await w.abort().catch(() => undefined);
    throw e;
  }
}

/** The index of a session's files as they are now: this worker's closed parts (from the sinks), a found file's
 * records, the ended captures. `files` are the session's listed files (events first). */
export function indexOf(files: readonly DebugFile[], written: number, stopped: boolean, traceEnded: boolean): DebugIndex | null {
  const ev = files.find((f) => f.which === 'events');
  const tr = files.find((f) => f.which === 'trace');
  const any = ev ?? tr;
  if (any === undefined) return null;
  const parts = (f: DebugFile | undefined): PartInfo[] => {
    if (f === undefined) return [];
    if (f.sink === null) return f.infos.map((p) => ({ ...p }));
    const s = f.sink;
    return s.parts().filter((p) => s.closed(p)).map((p) => ({ ...p }));
  };
  const captures: IndexCapture[] = [];
  if (ev !== undefined) for (const c of ev.caps.values()) if (c.done) captures.push({ stem: c.stem, file: c.file, plain: c.plain, stored: c.stored });
  const whole = files.every((f) => f.state !== 'writing');
  return {
    format: INDEX_FORMAT, version: INDEX_VERSION, session: any.session, folder: any.folder, written, started: any.started,
    ended: whole ? Math.max(ev?.ended ?? 0, tr?.ended ?? 0) : 0, whole, stopped, traceEnded, events: parts(ev), trace: parts(tr), captures,
  };
}

/** Writes each session's index when something changed, one write at a time per folder (a change during a write
 * writes it again after); a write that fails is left (the index is a cache: the next load rebuilds it). */
export class IndexWriter {
  private readonly busy = new Map<string, { again: boolean; done: Promise<void> }>();
  /** Index writes done (tests). */
  writes = 0;

  constructor(
    private readonly dirOf: (folder: string) => Promise<DirLike | null>,
    private readonly build: (folder: string) => DebugIndex | null,
  ) {}

  /** Something in the folder changed: its index is written (again). */
  touch(folder: string): void {
    const b = this.busy.get(folder);
    if (b !== undefined) {
      b.again = true;
      return;
    }
    const entry = { again: false, done: Promise.resolve() };
    entry.done = (async () => {
      do {
        entry.again = false;
        await Promise.resolve();
        await this.writeNow(folder);
      } while (entry.again);
      this.busy.delete(folder);
    })();
    this.busy.set(folder, entry);
  }

  /** Resolves when no index write is pending (tests, the worker's end). */
  async idle(): Promise<void> {
    while (this.busy.size > 0) await Promise.all([...this.busy.values()].map((b) => b.done));
  }

  private async writeNow(folder: string): Promise<void> {
    const idx = this.build(folder);
    if (idx === null) return;
    try {
      const dir = await this.dirOf(folder);
      if (dir === null) return;
      await writeIndex(dir, idx);
      this.writes++;
    } catch {
      // the folder is gone (deleted), or the storage is full: the next load rebuilds the index
    }
  }
}

interface Listed {
  name: string;
  n: number;
  which: Which;
}

/** The debug files of an earlier worker's session folder (events, then trace when it has parts): their parts in
 * order, their size, the start, and whether the log was stopped (the events' `stop` line near the end of its last
 * part, or the trace's end line), from the index where it holds them. `rebuilt` when the index was missing or stale
 * and was written again. */
export async function readFound(dir: DirLike, wall: () => number = () => Date.now(), cut?: (session: string) => boolean): Promise<{ files: DebugFile[]; rebuilt: boolean }> {
  // BL552: a part is `<name>` or `<name>.gz`; both there (a compress cut by a crash): the plain one (`settlePair`).
  const byName = new Map<string, Listed>();
  const names = new Map<string, number>();
  const capNames = new Map<string, string>();
  let session = '';
  let hasIndex = false;
  for await (const h of dir.values()) {
    if (h.kind !== 'file') continue;
    names.set(h.name, (names.get(h.name) ?? 0) + 1);
    if (h.name.endsWith(INDEX_SUFFIX)) {
      hasIndex = true;
      continue;
    }
    const c = CAPTURE_RE.exec(h.name);
    if (c !== null) {
      capNames.set(c[3] === undefined ? h.name : h.name.slice(0, -GZ.length), c[2]);
      continue;
    }
    const m = PART_RE.exec(h.name);
    if (m === null) continue;
    session = m[1];
    const name = m[4] === undefined ? h.name : h.name.slice(0, -GZ.length);
    byName.set(name, { name, n: Number(m[3]), which: m[2] === 'trace' ? 'trace' : 'events' });
  }
  let idx: DebugIndex | null = null;
  if (hasIndex) {
    for (const n of names.keys()) {
      if (!n.endsWith(INDEX_SUFFIX)) continue;
      const got = parseIndex(await (await (await dir.getFileHandle(n)).getFile()).text());
      if (got !== null && (session === '' || got.session === session)) idx = got;
    }
  }
  if (session === '' && idx !== null) session = idx.session;
  // The state a name is in on disk, without opening it: plain, gz, or both (a compress cut by a crash).
  const state = (name: string): 'plain' | 'gz' | 'both' => (names.has(name) ? (names.has(name + GZ) ? 'both' : 'plain') : 'gz');
  const fits = (stored: number | null, name: string): boolean => {
    const s = state(name);
    return s !== 'both' && (stored === null) === (s === 'plain');
  };
  let rebuilt = idx === null;
  const out: DebugFile[] = [];
  let stopped = idx?.stopped ?? false;
  let traceEnded = idx?.traceEnded ?? false;
  let started = idx !== null && idx.started > 0 ? idx.started : 0;
  for (const which of ['events', 'trace'] as const) {
    const parts = [...byName.values()].filter((p) => p.which === which).sort((a, b) => a.n - b.n);
    const known = new Map((idx === null ? [] : which === 'events' ? idx.events : idx.trace).map((p) => [p.name, p]));
    if (known.size > parts.filter((p) => known.has(p.name)).length) rebuilt = true; // parts the index has are gone
    if (parts.length === 0) continue;
    const f = debugFile(which, session, dir.name, null, 0);
    let tailRead = false;
    for (let i = 0; i < parts.length; i++) {
      const name = parts[i].name;
      const k = known.get(name);
      let info: PartInfo;
      const last = i === parts.length - 1;
      if (k !== undefined && fits(k.stored, name)) {
        info = { ...k };
      } else {
        known.delete(name);
        rebuilt = true;
        const packed = (await settlePair(dir, name)) === 'gz';
        const b = await (await dir.getFileHandle(packed ? name + GZ : name)).getFile();
        info = { name, n: parts[i].n, bytes: packed ? await gzipPlainSize(b) : b.size, stored: packed ? b.size : null, first: null, last: null };
      }
      if (info.stored !== null) f.gz.set(name, info.stored);
      f.sizes.set(name, info.bytes);
      f.size += info.bytes;
      f.infos.push(info);
      if (i === 0 && started === 0) {
        const head = await (await openPlain(dir, name)).slice(0, 1024).text();
        const m = /unix_ms=(\d+)/.exec(head);
        if (m !== null) started = Number(m[1]);
      }
      if (last && !(idx !== null && idx.whole && known.has(name))) {
        // The tail says whether the log was stopped (an index written while the log ran cannot; a whole one can, when
        // its last part is the one there).
        const fileName = info.stored !== null ? name + GZ : name;
        const b = await (await dir.getFileHandle(fileName)).getFile();
        const p = info.stored !== null ? await openPlain(dir, name) : b;
        const tail = await p.slice(Math.max(0, p.size - 65536)).text();
        if (which === 'events') stopped = tail.includes(STOP_MARK);
        else traceEnded = TRACE_END_RE.test(tail);
        tailRead = true;
        const lm = (b as Blob & { lastModified?: number }).lastModified;
        f.ended = typeof lm === 'number' ? lm : 0;
      } else if (last) f.ended = idx?.ended ?? 0;
    }
    f.state = (which === 'events' ? stopped : stopped || traceEnded) ? 'ready' : 'interrupted';
    f.parts = parts.map((p) => p.name);
    if (which === 'events' && tailRead && !stopped && cut?.(session) === true) {
      const added = await closeCut(dir, f, session, wall()).catch(() => null);
      if (added !== null) rebuilt = true;
    }
    out.push(f);
  }
  for (const f of out) f.started = started;
  // G7b: the session's captures, counted with its events file (from the index where it has them).
  const ev = out.find((f) => f.which === 'events');
  const knownCaps = new Map((idx?.captures ?? []).map((c) => [c.file, c]));
  if (knownCaps.size > [...capNames.keys()].filter((n) => knownCaps.has(n)).length) rebuilt = true;
  if (ev !== undefined) {
    for (const [file, stem] of [...capNames].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))) {
      const k = knownCaps.get(file);
      if (k !== undefined && fits(k.stored, file)) {
        ev.caps.set(stem, { stem, file, plain: k.plain, stored: k.stored, done: true });
        continue;
      }
      rebuilt = true;
      const s = await settlePair(dir, file);
      if (s === 'none') continue;
      const b = await (await dir.getFileHandle(s === 'gz' ? file + GZ : file)).getFile();
      ev.caps.set(stem, { stem, file, plain: s === 'gz' ? await gzipPlainSize(b) : b.size, stored: s === 'gz' ? b.size : null, done: true });
    }
  }
  if (rebuilt && out.length > 0) {
    const fresh = indexOf(out, wall(), stopped, traceEnded);
    if (fresh !== null) await writeIndex(dir, fresh).catch(() => undefined);
  } else if (rebuilt && out.length === 0 && hasIndex) {
    await removeIfThere(dir, indexName(session)).catch(() => undefined);
  }
  return { files: out, rebuilt };
}

const CUT_SLICE = 1 << 20;
const DEC = new TextDecoder();

/** G8b (BL586): closes a long episode the crash left open (see the head): the events from the last `summary-hour`
 * line on, and the `episode-end` line as a new last part. Returns that part's record, or null when none was open. */
async function closeCut(dir: DirLike, f: DebugFile, session: string, now: number): Promise<PartInfo | null> {
  const texts: string[] = [];
  let found = false;
  for (let i = f.parts.length - 1; i >= 0 && !found; i--) {
    const b = await openPlain(dir, f.parts[i]);
    const pieces: string[] = [];
    for (let end = b.size; end > 0 && !found; ) {
      const start = Math.max(0, end - CUT_SLICE);
      const bytes = new Uint8Array(await b.slice(start, end).arrayBuffer());
      // From the first whole line: the one the slice cut goes with the slice before.
      let from = 0;
      if (start > 0) {
        const nl = bytes.indexOf(10);
        if (nl >= 0 && nl + 1 < bytes.length) from = nl + 1;
      }
      let text = DEC.decode(bytes.subarray(from));
      const at = text.lastIndexOf(CHECKPOINT_MARK);
      if (at >= 0) {
        text = text.slice(text.lastIndexOf('\n', at) + 1);
        found = true;
      }
      pieces.unshift(text);
      end = start + from;
    }
    texts.unshift(pieces.join(''));
  }
  const scan = scanEpisodes(texts.join(''));
  if (scan.open === null || scan.stopped || scan.last === null) return null;
  const n = f.infos.reduce((m, p) => Math.max(m, p.n), 0) + 1;
  const name = `${session}_part-${n}.txt`;
  const bytes = new TextEncoder().encode(cutText(scan.open, scan.last, now));
  const w = await (await dir.getFileHandle(name, { create: true })).createWritable();
  try {
    await w.write(bytes);
    await w.close();
  } catch (e) {
    await w.abort().catch(() => undefined);
    throw e;
  }
  const t = Date.parse(scan.last);
  const info: PartInfo = { name, n, bytes: bytes.length, stored: null, first: Number.isFinite(t) ? t : null, last: Number.isFinite(t) ? t : null };
  f.infos.push(info);
  f.parts.push(name);
  f.sizes.set(name, info.bytes);
  f.size += info.bytes;
  return info;
}
