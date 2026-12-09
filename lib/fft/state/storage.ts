// U1a (D21, the plotter's storage pattern, security.md): the FFT tool's IndexedDB database `ys-fft`. Datasets are kept
// natively (structured clone: Float64Array columns, no text conversion) in `datasets`, the recent files list in
// `recent`. Every record is versioned and checked on the way out; a bad one is skipped with a reason, never thrown.
// An in-memory store with the same structured-clone copies serves the Node tests and the harness. X1a: v2 adds the
// store `files` (a recent file's own bytes as a Blob); its records and the v2 recent list are read and written only by
// ./recent.ts, which the page's first load does not import.

import type { ParsedDataset, ReadNote } from '../types';
import { MAX_ARRAY_BYTES } from '../../waveforms/limits';
import { DOC_LIMITS, cleanText, isId, isRecord } from './doc';

export const FFT_DB_NAME = 'ys-fft';
export const FFT_DB_VERSION = 2;
export const DATASETS = 'datasets';
export const RECENT = 'recent';
export const FILES = 'files';
export type FftStoreName = typeof DATASETS | typeof RECENT | typeof FILES;

export const DATASET_FORMAT = 'ys-fft-dataset';
export const RECENT_FORMAT = 'ys-fft-recent';
export const STORED_VERSION = 1;
const RECENT_KEY = 'list';

export const STORAGE_LIMITS = Object.freeze({
  /** Recent files kept, newest first. */
  recent: 12,
  /** The samples of every kept dataset together. */
  bytes: 256 * 1024 * 1024,
  /** A recent entry's spectrum thumbnail (the envelope as bytes). */
  thumb: 512,
  columns: 4096,
});

export interface FftKv {
  get(store: FftStoreName, key: string): Promise<unknown>;
  put(store: FftStoreName, key: string, value: unknown): Promise<void>;
  delete(store: FftStoreName, key: string): Promise<void>;
  keys(store: FftStoreName): Promise<string[]>;
}

// ---- IndexedDB -----------------------------------------------------------------------------------------------

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });
}

class IdbKv implements FftKv {
  constructor(private readonly db: IDBDatabase) {}

  private async run<T>(store: FftStoreName, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    const tx = this.db.transaction(store, mode);
    const done = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
    });
    const result = await request(fn(tx.objectStore(store)));
    await done;
    return result;
  }

  get(store: FftStoreName, key: string): Promise<unknown> {
    return this.run(store, 'readonly', (s) => s.get(key));
  }
  async put(store: FftStoreName, key: string, value: unknown): Promise<void> {
    await this.run(store, 'readwrite', (s) => s.put(value, key));
  }
  async delete(store: FftStoreName, key: string): Promise<void> {
    await this.run(store, 'readwrite', (s) => s.delete(key));
  }
  async keys(store: FftStoreName): Promise<string[]> {
    const keys = await this.run(store, 'readonly', (s) => s.getAllKeys());
    return keys.filter((k): k is string => typeof k === 'string');
  }
}

/** The tool's database, or null where there is none or it cannot be opened (private windows, blocked storage). */
export async function openFftKv(factory: IDBFactory | undefined = typeof indexedDB === 'undefined' ? undefined : indexedDB): Promise<FftKv | null> {
  if (!factory) return null;
  try {
    const req = factory.open(FFT_DB_NAME, FFT_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of [DATASETS, RECENT, FILES]) if (!db.objectStoreNames.contains(name)) db.createObjectStore(name);
    };
    // X1a: an upgrade waits for every other tab's connection to close; rather than hang the restore, this page goes
    // without storage (`blocked`), and its own connection makes way for a later version's upgrade.
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      req.onsuccess = () => {
        const d = req.result;
        d.onversionchange = () => d.close();
        resolve(d);
      };
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('blocked'));
    });
    return new IdbKv(db);
  } catch {
    return null;
  }
}

/** The same stores in `Map`s, values copied with `structuredClone` both ways as IndexedDB does (tests, harness). */
export class MemoryFftKv implements FftKv {
  readonly stores: Record<FftStoreName, Map<string, unknown>> = { datasets: new Map(), recent: new Map(), files: new Map() };

  async get(store: FftStoreName, key: string): Promise<unknown> {
    const v = this.stores[store].get(key);
    return v === undefined ? undefined : structuredClone(v);
  }
  async put(store: FftStoreName, key: string, value: unknown): Promise<void> {
    this.stores[store].set(key, structuredClone(value));
  }
  async delete(store: FftStoreName, key: string): Promise<void> {
    this.stores[store].delete(key);
  }
  async keys(store: FftStoreName): Promise<string[]> {
    return [...this.stores[store].keys()];
  }
}

// ---- Datasets ------------------------------------------------------------------------------------------------

export interface StoredDataset {
  format: typeof DATASET_FORMAT;
  v: typeof STORED_VERSION;
  savedAt: number;
  dataset: ParsedDataset;
}

export function datasetBytes(ds: ParsedDataset): number {
  let n = 0;
  for (const c of ds.data) n += c.byteLength;
  return n;
}

export type Checked<T> = { ok: true; value: T } | { ok: false; reason: string };

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const intIn = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
const orNull = (v: unknown, ok: (x: unknown) => boolean) => v === null || ok(v);

/** A stored dataset checked field by field; the result holds only the known fields. */
export function checkStoredDataset(raw: unknown): Checked<ParsedDataset> {
  if (!isRecord(raw) || raw.format !== DATASET_FORMAT) return { ok: false, reason: 'format' };
  if (raw.v !== STORED_VERSION) return { ok: false, reason: 'version' };
  const d = raw.dataset;
  if (!isRecord(d) || !isId(d.id)) return { ok: false, reason: 'id' };
  const name = cleanText(d.name, DOC_LIMITS.name);
  if (name === null) return { ok: false, reason: 'name' };
  if (typeof d.format !== 'string' || !/^[a-z0-9-]{1,24}$/.test(d.format)) return { ok: false, reason: 'format of the data' };
  if (!intIn(d.rows, 0, MAX_ARRAY_BYTES / 8)) return { ok: false, reason: 'rows' };
  const rows = d.rows;
  if (!Array.isArray(d.columns) || !Array.isArray(d.data) || d.columns.length !== d.data.length || d.columns.length > STORAGE_LIMITS.columns || d.columns.length === 0)
    return { ok: false, reason: 'columns' };
  let bytes = 0;
  const data: Float64Array[] = [];
  for (const c of d.data) {
    if (!(c instanceof Float64Array) || c.length !== rows) return { ok: false, reason: 'samples' };
    bytes += c.byteLength;
    data.push(c);
  }
  if (bytes > STORAGE_LIMITS.bytes) return { ok: false, reason: 'size' };
  const columns: ParsedDataset['columns'] = [];
  for (let i = 0; i < d.columns.length; i++) {
    const c = d.columns[i];
    if (!isRecord(c)) return { ok: false, reason: 'columns' };
    const cname = cleanText(c.name, DOC_LIMITS.name);
    const unit = c.unit === undefined ? undefined : cleanText(c.unit, 16);
    if (cname === null || unit === null || (c.kind !== 'float' && c.kind !== 'int' && c.kind !== 'text')) return { ok: false, reason: 'columns' };
    if (typeof c.min !== 'number' || typeof c.max !== 'number') return { ok: false, reason: 'columns' };
    const col: ParsedDataset['columns'][number] = {
      index: i,
      name: cname,
      kind: c.kind,
      min: c.min,
      max: c.max,
      nonFiniteCount: intIn(c.nonFiniteCount, 0, rows) ? c.nonFiniteCount : 0,
      isMonotonic: c.isMonotonic === true,
    };
    if (unit !== undefined) col.unit = unit;
    columns.push(col);
  }
  const nCol = columns.length;
  const band = d.defaultBand;
  if (
    !orNull(d.defaultTimeCol, (v) => intIn(v, 0, nCol - 1)) ||
    !intIn(d.defaultSigACol, 0, nCol - 1) ||
    !orNull(d.defaultSigBCol, (v) => intIn(v, 0, nCol - 1)) ||
    (d.defaultKind !== 'single' && d.defaultKind !== 'diff' && d.defaultKind !== 'cm') ||
    !orNull(d.defaultFs, (v) => finite(v) && v > 0) ||
    !orNull(d.defaultFullScale, (v) => finite(v) && v > 0) ||
    !orNull(d.defaultBits, (v) => intIn(v, 1, 64)) ||
    !orNull(band, (v) => Array.isArray(v) && v.length === 2 && finite(v[0]) && finite(v[1]) && v[0] <= v[1]) ||
    (d.defaultInterleaveChannels !== undefined && !intIn(d.defaultInterleaveChannels, 1, 64)) ||
    (d.defaultTwoTone !== undefined && typeof d.defaultTwoTone !== 'boolean')
  )
    return { ok: false, reason: 'defaults' };
  const ds: ParsedDataset = {
    id: d.id,
    name,
    format: d.format as ParsedDataset['format'],
    rows,
    columns,
    data,
    defaultTimeCol: d.defaultTimeCol as number | null,
    defaultSigACol: d.defaultSigACol as number,
    defaultSigBCol: d.defaultSigBCol as number | null,
    defaultKind: d.defaultKind,
    defaultFs: d.defaultFs as number | null,
    defaultFullScale: d.defaultFullScale as number | null,
    defaultBits: d.defaultBits as number | null,
    defaultBand: band === null ? null : [(band as number[])[0], (band as number[])[1]],
  };
  if (d.defaultInterleaveChannels !== undefined) ds.defaultInterleaveChannels = d.defaultInterleaveChannels as number;
  if (d.defaultTwoTone !== undefined) ds.defaultTwoTone = d.defaultTwoTone as boolean;
  const delimiter = d.delimiter === undefined ? undefined : cleanText(d.delimiter, 4);
  if (delimiter) ds.delimiter = delimiter;
  const notes = d.notes === undefined ? undefined : cleanText(d.notes, 2000);
  if (notes) ds.notes = notes;
  if (Array.isArray(d.readNotes)) {
    const keys = new Set(['firstRun', 'digital', 'columns', 'cells', 'frequency', 'skipped']);
    const readNotes: ReadNote[] = [];
    for (const n of d.readNotes.slice(0, 32)) {
      if (!isRecord(n) || typeof n.key !== 'string' || !keys.has(n.key) || !isRecord(n.params)) continue;
      const params: Record<string, string | number> = {};
      for (const [k, v] of Object.entries(n.params).slice(0, 16))
        if (typeof v === 'number' || typeof v === 'string') params[k.slice(0, 32)] = typeof v === 'string' ? v.slice(0, 200) : v;
      readNotes.push({ key: n.key as ReadNote['key'], params });
    }
    if (readNotes.length) ds.readNotes = readNotes;
  }
  return { ok: true, value: ds };
}

export async function saveDataset(kv: FftKv, ds: ParsedDataset, now: number = Date.now()): Promise<void> {
  const rec: StoredDataset = { format: DATASET_FORMAT, v: STORED_VERSION, savedAt: now, dataset: ds };
  await kv.put(DATASETS, ds.id, rec);
}

/** A kept dataset, or why it could not be used (`missing` when it is not there). */
export async function loadDataset(kv: FftKv, id: string): Promise<Checked<ParsedDataset>> {
  let raw: unknown;
  try {
    raw = await kv.get(DATASETS, id);
  } catch {
    return { ok: false, reason: 'read' };
  }
  if (raw === undefined) return { ok: false, reason: 'missing' };
  const c = checkStoredDataset(raw);
  if (c.ok && c.value.id !== id) return { ok: false, reason: 'id' };
  return c;
}

// ---- Recent files --------------------------------------------------------------------------------------------

export interface RecentEntry {
  /** The dataset's key in `datasets`. */
  id: string;
  name: string;
  format: string;
  rows: number;
  bytes: number;
  openedAt: number;
  /** The spectrum's envelope as bytes (X1 draws it); absent until a spectrum was there. */
  thumb?: Uint8Array;
}

export function checkRecentEntry(v: unknown): RecentEntry | null {
  if (!isRecord(v) || !isId(v.id)) return null;
  const name = cleanText(v.name, DOC_LIMITS.name);
  if (name === null || typeof v.format !== 'string' || !/^[a-z0-9-]{1,24}$/.test(v.format)) return null;
  if (!intIn(v.rows, 0, MAX_ARRAY_BYTES / 8) || !intIn(v.bytes, 0, STORAGE_LIMITS.bytes) || !finite(v.openedAt)) return null;
  const e: RecentEntry = { id: v.id, name, format: v.format, rows: v.rows, bytes: v.bytes, openedAt: v.openedAt };
  if (v.thumb !== undefined) {
    if (!(v.thumb instanceof Uint8Array) || v.thumb.length > STORAGE_LIMITS.thumb) return null;
    e.thumb = v.thumb;
  }
  return e;
}

/** The recent list read back; entries that fail their check are skipped and named in `problems`. */
export async function loadRecent(kv: FftKv): Promise<{ entries: RecentEntry[]; problems: string[] }> {
  const problems: string[] = [];
  let raw: unknown;
  try {
    raw = await kv.get(RECENT, RECENT_KEY);
  } catch {
    return { entries: [], problems: ['recent: read'] };
  }
  if (raw === undefined) return { entries: [], problems };
  if (!isRecord(raw) || raw.format !== RECENT_FORMAT) return { entries: [], problems: ['recent: format'] };
  if (raw.v !== STORED_VERSION) return { entries: [], problems: ['recent: version'] };
  if (!Array.isArray(raw.entries)) return { entries: [], problems: ['recent: entries'] };
  const entries: RecentEntry[] = [];
  const seen = new Set<string>();
  raw.entries.forEach((v, i) => {
    if (entries.length >= STORAGE_LIMITS.recent) {
      problems.push(`recent[${i}]: over the limit`);
      return;
    }
    const e = checkRecentEntry(v);
    if (!e || seen.has(e.id)) problems.push(`recent[${i}]`);
    else {
      seen.add(e.id);
      entries.push(e);
    }
  });
  return { entries, problems };
}

/** The newest first, at most 12 and 256 MiB together; the rest is dropped. */
export function boundRecent(list: RecentEntry[]): { kept: RecentEntry[]; dropped: RecentEntry[] } {
  const sorted = [...list].sort((a, b) => b.openedAt - a.openedAt);
  const kept: RecentEntry[] = [];
  const dropped: RecentEntry[] = [];
  let bytes = 0;
  for (const e of sorted) {
    if (kept.length < STORAGE_LIMITS.recent && bytes + e.bytes <= STORAGE_LIMITS.bytes) {
      kept.push(e);
      bytes += e.bytes;
    } else dropped.push(e);
  }
  return { kept, dropped };
}

async function writeRecent(kv: FftKv, entries: RecentEntry[]): Promise<void> {
  await kv.put(RECENT, RECENT_KEY, { format: RECENT_FORMAT, v: STORED_VERSION, entries });
}

/**
 * A file opened: its samples kept and its entry first in the recent list (the same file opened again, by name, rows
 * and size, replaces its older entry). The oldest entries over the limits are dropped with their samples, except
 * datasets in `keep` (the session's own). Returns the list and the ids whose samples were deleted.
 */
export async function rememberDataset(
  kv: FftKv,
  ds: ParsedDataset,
  opts: { thumb?: Uint8Array; keep?: ReadonlySet<string>; now?: number } = {}
): Promise<{ entries: RecentEntry[]; deleted: string[] }> {
  const now = opts.now ?? Date.now();
  await saveDataset(kv, ds, now);
  const bytes = datasetBytes(ds);
  const entry: RecentEntry = { id: ds.id, name: ds.name.slice(0, DOC_LIMITS.name), format: ds.format, rows: ds.rows, bytes, openedAt: now };
  if (opts.thumb && opts.thumb.length <= STORAGE_LIMITS.thumb) entry.thumb = opts.thumb;
  const { entries: old } = await loadRecent(kv);
  const replaced = old.filter((e) => e.id === ds.id || (e.name === entry.name && e.rows === entry.rows && e.bytes === entry.bytes));
  const { kept } = boundRecent([entry, ...old.filter((e) => !replaced.includes(e))]);
  await writeRecent(kv, kept);
  const deleted = await collectDatasets(kv, new Set([...kept.map((e) => e.id), ...(opts.keep ?? [])]));
  return { entries: kept, deleted };
}

/** Takes one entry off the recent list (and its samples unless `keep` holds it). */
export async function forgetRecent(kv: FftKv, id: string, keep: ReadonlySet<string> = new Set()): Promise<RecentEntry[]> {
  const { entries } = await loadRecent(kv);
  const kept = entries.filter((e) => e.id !== id);
  await writeRecent(kv, kept);
  if (!keep.has(id)) await kv.delete(DATASETS, id);
  return kept;
}

/** Deletes every kept dataset that neither the recent list nor `keep` refers to; returns their ids. */
export async function collectDatasets(kv: FftKv, keep: ReadonlySet<string>): Promise<string[]> {
  const deleted: string[] = [];
  for (const k of await kv.keys(DATASETS))
    if (!keep.has(k)) {
      await kv.delete(DATASETS, k);
      deleted.push(k);
    }
  return deleted;
}
