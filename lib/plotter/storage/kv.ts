/**
 * The plotter's storage under its data worker (P3b3; notes-P3a.md §6): the three stores of the autosave database as
 * a small key-value interface, with an IndexedDB adapter (the worker's and `LocalHost`'s) and an in-memory one for
 * the Node tests and the harness. The database is the one P1b made (`yotasage_plotter_studio_v1` version 2, stores
 * `sessions`, `datasets`, `chunks`), so autosaves written by `idbAutosave.ts` restore here and the other way round.
 * One owner of the database (the worker) avoids two threads upgrading or locking it.
 */

export const DB_NAME = 'yotasage_plotter_studio_v1';
export const DB_VERSION = 2;
export const SESSIONS = 'sessions';
export const DATASETS = 'datasets';
export const CHUNKS = 'chunks';

export type RecordStore = typeof SESSIONS | typeof DATASETS;

export interface KvStore {
  get(store: RecordStore, key: string): Promise<unknown>;
  put(store: RecordStore, key: string, value: unknown): Promise<void>;
  delete(store: RecordStore, key: string): Promise<void>;
  /** Chunk `index` of array `array` (an `ArrayBuffer`), one transaction. */
  putChunk(array: string, index: number, buf: ArrayBuffer): Promise<void>;
  /** Chunks `c0..c1` of an array in order; fewer when some are missing. */
  getChunks(array: string, c0: number, c1: number): Promise<unknown[]>;
  /** Deletes every manifest not in `keepSets` and every chunk of an array not in `keepArrays`. */
  collect(keepSets: ReadonlySet<string>, keepArrays: ReadonlySet<string>): Promise<void>;
}

// ---- IndexedDB -----------------------------------------------------------------------------------------------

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

class IdbKv implements KvStore {
  private db: Promise<IDBDatabase | null> | null = null;

  constructor(private readonly factory: IDBFactory) {}

  /** The open database (opened again after another tab's upgrade closed it); `null` when it cannot be opened. */
  open(): Promise<IDBDatabase | null> {
    if (this.db) return this.db;
    this.db = new Promise((resolve) => {
      try {
        const req = this.factory.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          for (const s of [SESSIONS, DATASETS, CHUNKS]) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s);
        };
        req.onsuccess = () => {
          const db = req.result;
          db.onversionchange = () => {
            db.close();
            this.db = null;
          };
          resolve(db);
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    return this.db;
  }

  private async tx(stores: string | string[], mode: IDBTransactionMode): Promise<IDBTransaction> {
    const db = await this.open();
    if (!db) throw new Error('IndexedDB is not available');
    return db.transaction(stores, mode);
  }

  async get(store: RecordStore, key: string): Promise<unknown> {
    const tx = await this.tx(store, 'readonly');
    return request(tx.objectStore(store).get(key));
  }

  async put(store: RecordStore, key: string, value: unknown): Promise<void> {
    const tx = await this.tx(store, 'readwrite');
    tx.objectStore(store).put(value, key);
    await done(tx);
  }

  async delete(store: RecordStore, key: string): Promise<void> {
    const tx = await this.tx(store, 'readwrite');
    tx.objectStore(store).delete(key);
    await done(tx);
  }

  async putChunk(array: string, index: number, buf: ArrayBuffer): Promise<void> {
    const tx = await this.tx(CHUNKS, 'readwrite');
    tx.objectStore(CHUNKS).put(buf, [array, index]);
    await done(tx);
  }

  async getChunks(array: string, c0: number, c1: number): Promise<unknown[]> {
    const tx = await this.tx(CHUNKS, 'readonly');
    return request(tx.objectStore(CHUNKS).getAll(IDBKeyRange.bound([array, c0], [array, c1])));
  }

  async collect(keepSets: ReadonlySet<string>, keepArrays: ReadonlySet<string>): Promise<void> {
    const tx = await this.tx([DATASETS, CHUNKS], 'readwrite');
    const ds = tx.objectStore(DATASETS);
    const chunks = tx.objectStore(CHUNKS);
    for (const k of await request(ds.getAllKeys())) if (typeof k !== 'string' || !keepSets.has(k)) ds.delete(k);
    const cur = chunks.openKeyCursor();
    await new Promise<void>((resolve, reject) => {
      cur.onsuccess = () => {
        const c = cur.result;
        if (!c) return resolve();
        const k = c.key;
        if (!Array.isArray(k) || typeof k[0] !== 'string') {
          chunks.delete(k);
          c.continue();
        } else {
          // One delete of the array's whole range, then on to the next array.
          if (!keepArrays.has(k[0])) chunks.delete(IDBKeyRange.bound([k[0]], [k[0], []]));
          c.continue([k[0], []]);
        }
      };
      cur.onerror = () => reject(cur.error);
    });
    await done(tx);
  }
}

/** The autosave database through IndexedDB, or `null` where there is none (or it cannot be opened). */
export async function openIdbKv(factory: IDBFactory | undefined = typeof indexedDB === 'undefined' ? undefined : indexedDB): Promise<KvStore | null> {
  if (!factory) return null;
  const kv = new IdbKv(factory);
  return (await kv.open()) ? kv : null;
}

// ---- In memory (tests, harness) ------------------------------------------------------------------------------

const chunkKey = (array: string, index: number) => `${array}\u0000${index}`;

/**
 * The same stores in `Map`s. Values are copied with `structuredClone` on the way in and out, as IndexedDB does, so a
 * test sees exactly what a page would read back. `writes` counts chunk writes; tests may damage `chunks` directly.
 */
export class MemoryKv implements KvStore {
  readonly sessions = new Map<string, unknown>();
  readonly datasets = new Map<string, unknown>();
  readonly chunks = new Map<string, unknown>();
  writes = 0;

  private map(store: RecordStore): Map<string, unknown> {
    return store === SESSIONS ? this.sessions : this.datasets;
  }

  async get(store: RecordStore, key: string): Promise<unknown> {
    const v = this.map(store).get(key);
    return v === undefined ? undefined : structuredClone(v);
  }

  async put(store: RecordStore, key: string, value: unknown): Promise<void> {
    this.map(store).set(key, structuredClone(value));
  }

  async delete(store: RecordStore, key: string): Promise<void> {
    this.map(store).delete(key);
  }

  async putChunk(array: string, index: number, buf: ArrayBuffer): Promise<void> {
    this.writes++;
    this.chunks.set(chunkKey(array, index), structuredClone(buf));
  }

  async getChunks(array: string, c0: number, c1: number): Promise<unknown[]> {
    const out: unknown[] = [];
    for (let c = c0; c <= c1; c++) {
      const v = this.chunks.get(chunkKey(array, c));
      if (v !== undefined) out.push(structuredClone(v));
    }
    return out;
  }

  async collect(keepSets: ReadonlySet<string>, keepArrays: ReadonlySet<string>): Promise<void> {
    for (const k of [...this.datasets.keys()]) if (!keepSets.has(k)) this.datasets.delete(k);
    for (const k of [...this.chunks.keys()]) if (!keepArrays.has(k.slice(0, k.indexOf('\u0000')))) this.chunks.delete(k);
  }

  /** The array keys that have chunks (for the tests). */
  arrays(): Set<string> {
    return new Set([...this.chunks.keys()].map((k) => k.slice(0, k.indexOf('\u0000'))));
  }
}
