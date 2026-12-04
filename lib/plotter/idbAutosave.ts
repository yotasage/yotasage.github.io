/**
 * The plotter's autosave in IndexedDB (P1b, F4). Two parts, so a view change never touches the samples:
 *
 * - the workspace: `ysplot-v2` JSON without sample arrays (`datasets: []`, `datasetKeys` naming the stored datasets),
 *   written after every change (`sessions` store, key `workspace`);
 * - the datasets: each stored natively, once, when it is new or its data changed (a dataset object or sample array
 *   the store has not seen): a manifest (names, units, digital labels, a uniform time axis as `time: { t0, dt, n,
 *   maxError }`, array references with their type) in `datasets`, and each Float64Array or Float32Array as copies
 *   of at most `CHUNK` samples in `chunks` under `[array key, chunk index]`, one transaction
 *   per chunk, each started in an idle period so frames go first. Datasets and arrays no longer named are deleted
 *   afterwards.
 *
 * Restore reads both and hands the page one workspace value with the arrays in place, which `checkWorkspace` checks
 * like any file. The single-string autosave written before P1 (`sessions`/`autosave_latest`) and the old
 * `localStorage` keys are still read, and removed after the first save in the new form. Without IndexedDB the
 * caller keeps a small `localStorage` copy instead (`saveSessionAutosave`).
 */

import type { PlotDataset } from './data/dataset';
import type { Values } from './data/timeAxis';
import { WORKSPACE_LIMITS } from './validate';

const DB_NAME = 'yotasage_plotter_studio_v1';
const DB_VERSION = 2;
const SESSIONS = 'sessions';
const DATASETS = 'datasets';
const CHUNKS = 'chunks';
const WORKSPACE_KEY = 'workspace';
const LEGACY_KEY = 'autosave_latest';
const LEGACY_LS_KEYS = ['ys_plotter_autosave_v1', 'ys.plotter.autosave.v1'];
/**
 * Samples per stored chunk: 1 MiB, so one chunk's copy and structured clone take about 1.5 ms and fit in the idle
 * time after a frame (4 MiB chunks, 6 ms each, raised the pan frames' p95 from 5 to 15 ms while a capture was saved).
 */
export const CHUNK = 1 << 17;
/** Chunks read per request on restore. */
const READ_BATCH = 32;

export interface ArrayRef {
  $a: string;
  n: number;
  /** `f32` for a Float32Array (P2c); absent for float64 (every autosave before P2c). */
  t?: 'f32';
}

/** What `loadAutosave` found: a workspace value with its arrays in place, or the text of an older autosave. */
export type LoadedAutosave = { value: Record<string, unknown> } | { text: string };

// --- keys: a dataset object or sample array keeps its key for the page's lifetime ------------------------------
let seq = 0;
const stamp = Date.now().toString(36);
const datasetKeys = new WeakMap<PlotDataset, string>();
const arrayKeys = new WeakMap<Values, string>();
const newKey = (prefix: string) => `${prefix}~${stamp}.${(seq++).toString(36)}`;
function datasetKey(ds: PlotDataset): string {
  let k = datasetKeys.get(ds);
  if (!k) datasetKeys.set(ds, (k = newKey(`d:${ds.id.slice(0, 40)}`)));
  return k;
}
function arrayKey(a: Values): string {
  let k = arrayKeys.get(a);
  if (!k) arrayKeys.set(a, (k = newKey('a')));
  return k;
}

/** Datasets whose manifest is in the store (written or restored), with the array keys they use. */
const stored = new Map<string, string[]>();
/** Arrays whose chunks are all in the store. */
const storedArrays = new Set<string>();
let legacyCleared = false;
let lastSetKey = '';

// --- IndexedDB helpers --------------------------------------------------------------------------------------------
let dbPromise: Promise<IDBDatabase | null> | null = null;
function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') return resolve(null);
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const s of [SESSIONS, DATASETS, CHUNKS]) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s);
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => { db.close(); dbPromise = null; };
        resolve(db);
      };
      req.onerror = () => resolve(null);
      // `onblocked`: another tab's connection closes on `versionchange` (as this one does), then `onsuccess` fires.
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB write aborted'));
  });
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB read failed'));
  });
}

// --- writing --------------------------------------------------------------------------------------------------------
function ref(a: Values, out: Values[]): ArrayRef {
  out.push(a);
  return a instanceof Float32Array ? { $a: arrayKey(a), n: a.length, t: 'f32' } : { $a: arrayKey(a), n: a.length };
}

/** The dataset without its arrays (each a reference), and the arrays in the order referenced. */
export function manifestOf(ds: PlotDataset): { manifest: Record<string, unknown>; arrays: Values[] } {
  const arrays: Values[] = [];
  const t = ds.time;
  const manifest = {
    id: ds.id,
    name: ds.name,
    runLabel: ds.runLabel,
    format: ds.source.format,
    precisionSetting: ds.precisionSetting,
    ...(t.kind === 'uniform' ? { time: { t0: t.t0, dt: t.dt, n: t.n, maxError: t.maxError } } : { x: ref(t.values, arrays) }),
    xName: ds.xName,
    xUnit: ds.xUnit,
    xLogDefault: ds.xLogDefault,
    sampleRateHz: ds.sampleRateHz,
    warnings: ds.warnings,
    channels: ds.channels.map((ch) => ({
      id: ch.id,
      name: ch.name,
      unit: ch.unit,
      kind: ch.kind,
      group: ch.group,
      values: ref(ch.values, arrays),
      digital: ch.digital
        ? { times: ref(ch.digital.times, arrays), values: ch.digital.values, width: ch.digital.width, scope: ch.digital.scope, radix: ch.digital.radix }
        : undefined,
    })),
  };
  return { manifest, arrays };
}

/** The next idle period of the main thread (at most 500 ms away), so chunks are written between frames. */
function idle(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestIdleCallback === 'function') requestIdleCallback(() => resolve(), { timeout: 500 });
    else setTimeout(resolve, 0);
  });
}

async function writeArray(db: IDBDatabase, a: Values): Promise<void> {
  const key = arrayKey(a);
  if (storedArrays.has(key)) return;
  for (let c = 0, at = 0; at < a.length; c++, at += CHUNK) {
    await idle();
    const tx = db.transaction(CHUNKS, 'readwrite');
    // `slice` gives the chunk its own buffer: a view would clone the whole array's buffer.
    tx.objectStore(CHUNKS).put(a.slice(at, Math.min(a.length, at + CHUNK)).buffer, [key, c]);
    await done(tx);
  }
  storedArrays.add(key);
}

/** Deletes every dataset manifest and chunk the workspace no longer names. */
async function collect(db: IDBDatabase, keep: string[]): Promise<void> {
  const keepSets = new Set(keep);
  const keepArrays = new Set<string>();
  for (const k of keep) for (const a of stored.get(k) ?? []) keepArrays.add(a);
  const tx = db.transaction([DATASETS, CHUNKS], 'readwrite');
  const ds = tx.objectStore(DATASETS);
  const allSets = await request(ds.getAllKeys());
  for (const k of allSets) if (typeof k !== 'string' || !keepSets.has(k)) ds.delete(k);
  const cur = tx.objectStore(CHUNKS).openKeyCursor();
  await new Promise<void>((resolve, reject) => {
    cur.onsuccess = () => {
      const c = cur.result;
      if (!c) return resolve();
      const k = c.key;
      if (!Array.isArray(k) || typeof k[0] !== 'string') {
        tx.objectStore(CHUNKS).delete(k);
        c.continue();
      } else if (!keepArrays.has(k[0])) {
        // One delete of the array's whole range, then on to the next array.
        tx.objectStore(CHUNKS).delete(IDBKeyRange.bound([k[0]], [k[0], []]));
        c.continue([k[0], []]);
      } else c.continue([k[0], []]);
    };
    cur.onerror = () => reject(cur.error);
  });
  await done(tx);
  for (const k of [...stored.keys()]) if (!keepSets.has(k)) stored.delete(k);
  for (const a of [...storedArrays]) if (!keepArrays.has(a)) storedArrays.delete(a);
}

interface Job {
  json: string;
  datasets: PlotDataset[];
  keys: string[];
}
let pending: Job | null = null;
let running: Promise<boolean> | null = null;

async function run(job: Job): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;
  for (let i = 0; i < job.datasets.length; i++) {
    const key = job.keys[i];
    if (stored.has(key)) continue;
    const { manifest, arrays } = manifestOf(job.datasets[i]);
    for (const a of arrays) await writeArray(db, a);
    const tx = db.transaction(DATASETS, 'readwrite');
    tx.objectStore(DATASETS).put(manifest, key);
    await done(tx);
    stored.set(key, arrays.map(arrayKey));
  }
  const tx = db.transaction(SESSIONS, 'readwrite');
  tx.objectStore(SESSIONS).put(job.json, WORKSPACE_KEY);
  if (!legacyCleared) tx.objectStore(SESSIONS).delete(LEGACY_KEY);
  await done(tx);
  if (!legacyCleared) {
    legacyCleared = true;
    try {
      for (const k of LEGACY_LS_KEYS) window.localStorage.removeItem(k);
    } catch {
      // Storage off: nothing to remove
    }
  }
  const setKey = job.keys.join('\n');
  if (setKey !== lastSetKey) {
    await collect(db, job.keys);
    lastSetKey = setKey;
  }
  return true;
}

/**
 * Saves the session: `buildJson(keys)` is called at once with the stored keys of `datasets` (in order) and must return
 * the workspace JSON without sample arrays; the datasets the store lacks are written natively before it. Saves run
 * one at a time; a save asked for while one runs replaces any other waiting one. Resolves `false` when IndexedDB is
 * not available or a write failed (the caller then keeps its small `localStorage` copy).
 */
export function saveAutosave(datasets: PlotDataset[], buildJson: (keys: string[]) => string): Promise<boolean> {
  const keys = datasets.map(datasetKey);
  const job: Job = { json: buildJson(keys), datasets, keys };
  if (running) {
    pending = job;
    return running;
  }
  const loop = async (): Promise<boolean> => {
    let ok = true;
    let next: Job | null = job;
    while (next) {
      pending = null;
      try {
        ok = await run(next);
      } catch {
        ok = false;
        lastSetKey = '';
      }
      next = pending;
    }
    running = null;
    return ok;
  };
  running = loop();
  return running;
}

// --- reading ----------------------------------------------------------------------------------------------------------
const isRef = (v: unknown): v is ArrayRef =>
  !!v && typeof v === 'object' && typeof (v as ArrayRef).$a === 'string' && Number.isSafeInteger((v as ArrayRef).n) && (v as ArrayRef).n >= 0;

/** A new array for a stored reference: Float32Array when it says `f32`, else Float64Array (every older autosave). */
export function arrayFor(r: ArrayRef): Values {
  return r.t === 'f32' ? new Float32Array(r.n) : new Float64Array(r.n);
}

/** Copies stored chunk `c` (an ArrayBuffer of the reference's type) into `out`; throws when its size is wrong. */
export function putChunk(out: Values, r: ArrayRef, c: number, buf: unknown): void {
  const at = c * CHUNK;
  const len = Math.min(CHUNK, r.n - at);
  const f32 = out instanceof Float32Array;
  if (!(buf instanceof ArrayBuffer) || buf.byteLength !== len * (f32 ? 4 : 8)) throw new Error('autosave chunk damaged');
  out.set(f32 ? new Float32Array(buf) : new Float64Array(buf), at);
}

async function readArray(db: IDBDatabase, r: ArrayRef, budget: { left: number }): Promise<Values> {
  budget.left -= r.n;
  if (budget.left < 0) throw new Error('autosave larger than a workspace may be');
  const out = arrayFor(r);
  const chunks = Math.ceil(r.n / CHUNK);
  for (let c0 = 0; c0 < chunks; c0 += READ_BATCH) {
    const c1 = Math.min(chunks, c0 + READ_BATCH) - 1;
    const tx = db.transaction(CHUNKS, 'readonly');
    const got = await request(tx.objectStore(CHUNKS).getAll(IDBKeyRange.bound([r.$a, c0], [r.$a, c1])));
    if (got.length !== c1 - c0 + 1) throw new Error('autosave chunk missing');
    for (let i = 0; i < got.length; i++) putChunk(out, r, c0 + i, got[i]);
  }
  arrayKeys.set(out, r.$a);
  return out;
}

const restored = new Map<string, { key: string; first: unknown }>();

/** The manifest with its references replaced by the stored arrays (anything malformed is left for the checker). */
async function readDataset(db: IDBDatabase, key: string, budget: { left: number }): Promise<unknown> {
  const tx = db.transaction(DATASETS, 'readonly');
  const m = await request(tx.objectStore(DATASETS).get(key));
  if (!m || typeof m !== 'object') throw new Error('autosave dataset missing');
  const o = m as Record<string, unknown>;
  const used: string[] = [];
  const fill = async (holder: Record<string, unknown>, field: string) => {
    const r = Object.prototype.hasOwnProperty.call(holder, field) ? holder[field] : undefined;
    if (!isRef(r)) return;
    holder[field] = await readArray(db, r, budget);
    used.push(r.$a);
  };
  await fill(o, 'x');
  if (Array.isArray(o.channels)) {
    for (const ch of o.channels as unknown[]) {
      if (!ch || typeof ch !== 'object') continue;
      const c = ch as Record<string, unknown>;
      await fill(c, 'values');
      if (c.digital && typeof c.digital === 'object') await fill(c.digital as Record<string, unknown>, 'times');
    }
  }
  stored.set(key, used);
  for (const a of used) storedArrays.add(a);
  // A restored dataset is known by its first channel's array, which the checker keeps as it is.
  const first = Array.isArray(o.channels) && o.channels[0] && typeof o.channels[0] === 'object' ? (o.channels[0] as Record<string, unknown>).values : null;
  if (typeof o.id === 'string') restored.set(o.id, { key, first: ArrayBuffer.isView(first) ? first : null });
  return o;
}

/**
 * Reads the autosave: the split form (workspace and datasets), else the pre-P1 string in IndexedDB, else the
 * `localStorage` copies. Throws when the split form is damaged (a missing chunk), so the page starts fresh.
 */
export async function loadAutosave(): Promise<LoadedAutosave | null> {
  const db = await openDb();
  if (db) {
    const tx = db.transaction(SESSIONS, 'readonly');
    const [json, legacy] = await Promise.all([
      request(tx.objectStore(SESSIONS).get(WORKSPACE_KEY)),
      request(tx.objectStore(SESSIONS).get(LEGACY_KEY)),
    ]);
    if (typeof json === 'string') {
      const value = JSON.parse(json) as unknown;
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('autosave damaged');
      const o = value as Record<string, unknown>;
      const keys = Array.isArray(o.datasetKeys) ? (o.datasetKeys as unknown[]).slice(0, WORKSPACE_LIMITS.maxDatasets) : [];
      const budget = { left: WORKSPACE_LIMITS.maxNumbers };
      const datasets: unknown[] = [];
      for (const k of keys) if (typeof k === 'string') datasets.push(await readDataset(db, k, budget));
      o.datasets = datasets;
      lastSetKey = keys.join('\n');
      return { value: o };
    }
    if (typeof legacy === 'string') return { text: legacy };
  }
  try {
    for (const k of LEGACY_LS_KEYS.slice().reverse()) {
      const text = window.localStorage.getItem(k);
      if (text) return { text };
    }
  } catch {
    // Storage off
  }
  return null;
}

/** After a restore: the page's checked datasets keep the stored keys when they hold the restored arrays. */
export function adoptRestored(datasets: PlotDataset[]): void {
  for (const ds of datasets) {
    const r = restored.get(ds.id);
    if (r && r.first !== null && r.first === ds.channels[0]?.values) datasetKeys.set(ds, r.key);
  }
  restored.clear();
}
