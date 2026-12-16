// X1a (notes-X1-research.md §3, D21, security.md "Autosave"): the recent files, each keeping the file itself. A file
// opened is kept as a Blob in the store `files` of `ys-fft` v2 (IndexedDB copies the bytes into its own store; no
// JavaScript copy, no main-thread or worker time), so a recent file of any size up to 256 MiB opens again in one action
// through the same readers, its fix (decimal comma, delimiter, raw samples) and its companion file kept. The recent
// list (`recent`/`list`, v2) names the files, newest first, with a spectrum thumbnail (lib/fft/recentThumb.ts).
// Every record read back is checked field by field; a bad one is skipped and named, never trusted. A stored Blob is
// only ever handed to the readers as a File, never shown or decoded otherwise. Not on the page's first load: the
// start screen and the page's remember/restore load this module.

import type { ParsedDataset } from '../types';
import type { ReadFix } from '../data/open';
import { checkReadFix } from '../data/readFix';
import { DOC_LIMITS, cleanText, isId, isRecord } from './doc';
import { DATASETS, FILES, RECENT, RECENT_FORMAT, STORAGE_LIMITS, type Checked, type FftKv, type RecentEntry } from './storage';

export const FILE_FORMAT = 'ys-fft-file';
export const FILE_VERSION = 1;
/** The recent list's record version: v1 (U1a, samples only) entries are dropped and named when read. */
export const RECENT_VERSION = 2;
const RECENT_KEY = 'list';

export const RECENT_LIMITS = Object.freeze({
  /** Recent files kept, newest first. */
  entries: STORAGE_LIMITS.recent,
  /** The kept files' bytes together (each with its companion); a single file over it is not kept. */
  bytes: STORAGE_LIMITS.bytes,
  /** A thumbnail's bytes (lib/fft/recentThumb.ts `spectrumThumb`). */
  thumb: 128,
  /** A stored file's own name (a display name is cut to `DOC_LIMITS.name`). */
  fileName: 1024,
  channels: 4096,
});

/** A kept file (store `files`, key = the entry's `fileKey`). */
export interface StoredFile {
  format: typeof FILE_FORMAT;
  v: typeof FILE_VERSION;
  name: string;
  size: number;
  lastModified: number;
  blob: Blob;
  /** The other file of a header and data pair (or an LTspice .raw's .log). */
  companion?: { name: string; blob: Blob };
  /** The reader options the file was read with. */
  fix?: ReadFix;
  /** Pasted text kept as a text Blob. */
  pasted?: true;
}

/** A recent list entry v2: the v1 fields (`bytes` now the kept Blobs' bytes) and the file it opens. */
export interface RecentFile extends RecentEntry {
  /** The file's own size in bytes (without its companion). */
  size: number;
  /** The file's key in `files`. */
  fileKey: string;
  /** The file's modification time (with its name and size: the same file opened again replaces its entry). */
  lastModified: number;
  channels?: number;
  /** Sample rate in Hz, when the file gave one. */
  fs?: number;
}

/** A recent file ready for the readers: `file` (and `companion`) are made from the stored Blobs. */
export interface RecentOpen {
  entry: RecentFile;
  file: File;
  companion: File | null;
  fix: ReadFix;
  pasted: boolean;
}

/** What `rememberFile` and the others deleted: kept samples and kept files no entry and no `keep` refers to. */
export interface Collected {
  datasets: string[];
  files: string[];
}

export type RememberResult =
  | { ok: true; entries: RecentFile[]; collected: Collected }
  | { ok: false; reason: 'fft-not-kept' | 'fft-storage-full'; entries: RecentFile[] };

export interface RememberFileOptions {
  companion?: File | null;
  fix?: ReadFix;
  pasted?: boolean;
  thumb?: Uint8Array;
  channels?: number;
  fs?: number | null;
  /** Dataset ids (= file keys) the session still refers to: their samples and files are never deleted here. */
  keep?: ReadonlySet<string>;
  now?: number;
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const intIn = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
const FORMAT = /^[a-z0-9-]{1,24}$/;

/** A stored file name: a non-empty string within the limit, control characters made spaces. */
function fileName(v: unknown): string | null {
  return typeof v === 'string' && v.length > 0 && v.length <= RECENT_LIMITS.fileName ? cleanText(v, RECENT_LIMITS.fileName) : null;
}

const isThumb = (v: unknown): v is Uint8Array => v instanceof Uint8Array && v.length > 0 && v.length <= RECENT_LIMITS.thumb;
const isQuota = (e: unknown): boolean => {
  const n = (e as { name?: unknown } | null)?.name;
  return n === 'QuotaExceededError' || n === 'NS_ERROR_DOM_QUOTA_REACHED';
};

// ---- Checks ----------------------------------------------------------------------------------------------------

/** A v2 entry checked field by field (only the known fields kept), or null. */
export function checkRecentFile(v: unknown): RecentFile | null {
  if (!isRecord(v) || !isId(v.id) || !isId(v.fileKey)) return null;
  if (typeof v.name !== 'string' || v.name.length > DOC_LIMITS.name || typeof v.format !== 'string' || !FORMAT.test(v.format)) return null;
  const name = cleanText(v.name, DOC_LIMITS.name) as string;
  const bytes = RECENT_LIMITS.bytes;
  if (!intIn(v.rows, 0, Number.MAX_SAFE_INTEGER) || !intIn(v.bytes, 0, bytes) || !intIn(v.size, 0, v.bytes as number)) return null;
  if (!finite(v.openedAt) || !finite(v.lastModified)) return null;
  const e: RecentFile = {
    id: v.id,
    name,
    format: v.format,
    rows: v.rows,
    bytes: v.bytes,
    openedAt: v.openedAt,
    size: v.size,
    fileKey: v.fileKey,
    lastModified: v.lastModified,
  };
  if (v.channels !== undefined) {
    if (!intIn(v.channels, 1, RECENT_LIMITS.channels)) return null;
    e.channels = v.channels;
  }
  if (v.fs !== undefined) {
    if (!finite(v.fs) || !(v.fs > 0)) return null;
    e.fs = v.fs;
  }
  if (v.thumb !== undefined) {
    if (!isThumb(v.thumb)) return null;
    e.thumb = v.thumb;
  }
  return e;
}

/** A stored file checked: the Blob a Blob of the size it says, names cleaned, the fix through its one check. */
export function checkStoredFile(raw: unknown): Checked<StoredFile> {
  if (!isRecord(raw) || raw.format !== FILE_FORMAT) return { ok: false, reason: 'format' };
  if (raw.v !== FILE_VERSION) return { ok: false, reason: 'version' };
  const name = fileName(raw.name);
  if (name === null) return { ok: false, reason: 'name' };
  if (!intIn(raw.size, 0, RECENT_LIMITS.bytes) || !finite(raw.lastModified)) return { ok: false, reason: 'size' };
  if (!(raw.blob instanceof Blob) || raw.blob.size !== raw.size) return { ok: false, reason: 'blob' };
  const rec: StoredFile = { format: FILE_FORMAT, v: FILE_VERSION, name, size: raw.size, lastModified: raw.lastModified, blob: raw.blob };
  if (raw.companion !== undefined) {
    const c = raw.companion;
    const cname = isRecord(c) ? fileName(c.name) : null;
    if (!isRecord(c) || cname === null || !(c.blob instanceof Blob) || raw.size + c.blob.size > RECENT_LIMITS.bytes) return { ok: false, reason: 'companion' };
    rec.companion = { name: cname, blob: c.blob };
  }
  if (raw.fix !== undefined) {
    const fix = checkReadFix(raw.fix, raw.size);
    if (!fix) return { ok: false, reason: 'fix' };
    rec.fix = fix;
  }
  if (raw.pasted !== undefined) {
    if (raw.pasted !== true) return { ok: false, reason: 'pasted' };
    rec.pasted = true;
  }
  return { ok: true, value: rec };
}

// ---- The list ----------------------------------------------------------------------------------------------------

/**
 * The recent list read back, newest first as written; entries that fail their check, repeat an id or a file key, or
 * come from the v1 list (samples only, no file kept) are skipped and named in `problems`.
 */
export async function loadRecentFiles(kv: FftKv): Promise<{ entries: RecentFile[]; problems: string[] }> {
  const problems: string[] = [];
  let raw: unknown;
  try {
    raw = await kv.get(RECENT, RECENT_KEY);
  } catch {
    return { entries: [], problems: ['recent: read'] };
  }
  if (raw === undefined) return { entries: [], problems };
  if (!isRecord(raw) || raw.format !== RECENT_FORMAT) return { entries: [], problems: ['recent: format'] };
  if (!Array.isArray(raw.entries)) return { entries: [], problems: ['recent: entries'] };
  if (raw.v === 1) return { entries: [], problems: raw.entries.slice(0, RECENT_LIMITS.entries).map((_, i) => `recent[${i}]: v1, no file kept`) };
  if (raw.v !== RECENT_VERSION) return { entries: [], problems: ['recent: version'] };
  const entries: RecentFile[] = [];
  const seen = new Set<string>();
  raw.entries.forEach((v, i) => {
    if (entries.length >= RECENT_LIMITS.entries) {
      problems.push(`recent[${i}]: over the limit`);
      return;
    }
    const e = checkRecentFile(v);
    if (!e || seen.has(e.id) || seen.has(`f:${e.fileKey}`)) problems.push(`recent[${i}]`);
    else {
      seen.add(e.id);
      seen.add(`f:${e.fileKey}`);
      entries.push(e);
    }
  });
  return { entries, problems };
}

/** The newest first, at most 12 entries and 256 MiB of kept bytes together; the rest is dropped. */
export function boundRecentFiles(list: readonly RecentFile[]): { kept: RecentFile[]; dropped: RecentFile[] } {
  const sorted = [...list].sort((a, b) => b.openedAt - a.openedAt);
  const kept: RecentFile[] = [];
  const dropped: RecentFile[] = [];
  let bytes = 0;
  for (const e of sorted) {
    if (kept.length < RECENT_LIMITS.entries && bytes + e.bytes <= RECENT_LIMITS.bytes) {
      kept.push(e);
      bytes += e.bytes;
    } else dropped.push(e);
  }
  return { kept, dropped };
}

function writeList(kv: FftKv, entries: readonly RecentFile[]): Promise<void> {
  return kv.put(RECENT, RECENT_KEY, { format: RECENT_FORMAT, v: RECENT_VERSION, entries });
}

/**
 * Deletes every kept sample set and file that neither an entry of `entries` (the list as stored when left out) nor
 * `keep` refers to: samples by the entry's id, files by its file key; `keep` holds dataset ids, which are also the
 * keys of the files they were read from.
 */
export async function collectStored(kv: FftKv, keep: ReadonlySet<string> = new Set(), entries?: readonly RecentFile[]): Promise<Collected> {
  const list = entries ?? (await loadRecentFiles(kv)).entries;
  const ids = new Set(keep);
  const keys = new Set(keep);
  for (const e of list) {
    ids.add(e.id);
    keys.add(e.fileKey);
  }
  const out: Collected = { datasets: [], files: [] };
  for (const k of await kv.keys(DATASETS))
    if (!ids.has(k)) {
      await kv.delete(DATASETS, k);
      out.datasets.push(k);
    }
  for (const k of await kv.keys(FILES))
    if (!keys.has(k)) {
      await kv.delete(FILES, k);
      out.files.push(k);
    }
  return out;
}

/**
 * A file opened: the file itself kept under the dataset's id and its entry first in the recent list (the same file
 * again, by name, size and modification time, replaces its entry). The oldest entries over the limits are dropped with
 * their files and samples, except those in `keep`. A file (with its companion) over 256 MiB is not kept
 * (`fft-not-kept`); a full storage drops the oldest entry and tries once more, then gives `fft-storage-full` with the
 * new file left out. Errors other than a full storage are thrown.
 */
export async function rememberFile(
  kv: FftKv,
  ds: Pick<ParsedDataset, 'id' | 'name' | 'format' | 'rows'>,
  file: File,
  opts: RememberFileOptions = {}
): Promise<RememberResult> {
  const now = opts.now ?? Date.now();
  const keep = opts.keep ?? new Set<string>();
  const companion = opts.companion ?? null;
  const bytes = file.size + (companion ? companion.size : 0);
  const { entries: old } = await loadRecentFiles(kv);
  if (bytes > RECENT_LIMITS.bytes) return { ok: false, reason: 'fft-not-kept', entries: old };
  const fileKey = ds.id;
  const entry: RecentFile = {
    id: ds.id,
    name: cleanText(ds.name, DOC_LIMITS.name) || (cleanText(file.name, DOC_LIMITS.name) ?? 'file'),
    format: FORMAT.test(ds.format) ? ds.format : 'csv',
    rows: ds.rows,
    bytes,
    openedAt: now,
    size: file.size,
    fileKey,
    lastModified: finite(file.lastModified) ? file.lastModified : 0,
  };
  if (intIn(opts.channels, 1, RECENT_LIMITS.channels)) entry.channels = opts.channels;
  if (finite(opts.fs) && opts.fs > 0) entry.fs = opts.fs;
  if (isThumb(opts.thumb)) entry.thumb = opts.thumb;
  const rec: StoredFile = {
    format: FILE_FORMAT,
    v: FILE_VERSION,
    name: (file.name || 'file').slice(0, RECENT_LIMITS.fileName),
    size: file.size,
    lastModified: entry.lastModified,
    blob: file,
  };
  if (companion) rec.companion = { name: (companion.name || 'file').slice(0, RECENT_LIMITS.fileName), blob: companion };
  const fix = opts.fix ? checkReadFix(opts.fix, file.size) : null;
  if (fix && Object.keys(fix).length) rec.fix = fix;
  if (opts.pasted) rec.pasted = true;

  const same = (e: RecentFile) => e.id === entry.id || (e.name === entry.name && e.size === entry.size && e.lastModified === entry.lastModified);
  const list = boundRecentFiles([entry, ...old.filter((e) => !same(e))]).kept;
  // The files and samples of the entries replaced or over the limits go first, to make room for the new file.
  await collectStored(kv, keep, list);
  try {
    await kv.put(FILES, fileKey, rec);
    await writeList(kv, list);
  } catch (err) {
    if (!isQuota(err)) throw err;
    let at = list.length - 1;
    while (at >= 0 && list[at].id === entry.id) at--;
    let retried = false;
    if (at >= 0) {
      list.splice(at, 1);
      await collectStored(kv, keep, list);
      try {
        await kv.put(FILES, fileKey, rec);
        await writeList(kv, list);
        retried = true;
      } catch {
        // full again: below
      }
    }
    if (!retried) {
      const without = list.filter((e) => e.id !== entry.id);
      try {
        await writeList(kv, without);
        if (!keep.has(fileKey)) await kv.delete(FILES, fileKey);
      } catch {
        // the list as it was stays; the next collect removes a file no entry names
      }
      return { ok: false, reason: 'fft-storage-full', entries: without };
    }
  }
  return { ok: true, entries: list, collected: await collectStored(kv, keep, list) };
}

/** A recent file made ready for the readers, or why it cannot be (`missing`, `read`, or its record's check). */
export async function loadRecentFile(kv: FftKv, id: string): Promise<Checked<RecentOpen>> {
  const { entries } = await loadRecentFiles(kv);
  const entry = entries.find((e) => e.id === id);
  if (!entry) return { ok: false, reason: 'missing' };
  let raw: unknown;
  try {
    raw = await kv.get(FILES, entry.fileKey);
  } catch {
    return { ok: false, reason: 'read' };
  }
  if (raw === undefined) return { ok: false, reason: 'missing' };
  const c = checkStoredFile(raw);
  if (c.ok === false) return { ok: false, reason: c.reason };
  const r = c.value;
  if (r.size !== entry.size) return { ok: false, reason: 'size' };
  const file = new File([r.blob], r.name, { lastModified: r.lastModified, type: r.blob.type });
  const companion = r.companion ? new File([r.companion.blob], r.companion.name, { type: r.companion.blob.type }) : null;
  return { ok: true, value: { entry, file, companion, fix: r.fix ?? {}, pasted: r.pasted === true } };
}

/** The entry's thumbnail set (made after the file's first result); false when the entry is gone or the thumb is bad. */
export async function setRecentThumb(kv: FftKv, id: string, thumb: Uint8Array): Promise<boolean> {
  if (!isThumb(thumb)) return false;
  const { entries } = await loadRecentFiles(kv);
  const e = entries.find((x) => x.id === id);
  if (!e) return false;
  e.thumb = thumb;
  await writeList(kv, entries);
  return true;
}

/** Takes one entry off the list, with its file and samples unless `keep` holds its id. */
export async function forgetRecent(kv: FftKv, id: string, keep: ReadonlySet<string> = new Set()): Promise<RecentFile[]> {
  const { entries } = await loadRecentFiles(kv);
  const kept = entries.filter((e) => e.id !== id);
  await writeList(kv, kept);
  await collectStored(kv, keep, kept);
  return kept;
}

/** "Clear all": the list emptied and every kept file and sample set deleted, except those `keep` holds. */
export async function clearRecent(kv: FftKv, keep: ReadonlySet<string> = new Set()): Promise<Collected> {
  await writeList(kv, []);
  return collectStored(kv, keep, []);
}
