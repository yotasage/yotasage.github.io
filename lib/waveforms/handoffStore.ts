/**
 * The IndexedDB leg of Send to FFT (O1d-1): when no FFT tab is open, the plotter stores the payload under a random id
 * in a small database of its own and opens `/fft/main?handoff=<id>`; the FFT tool takes the record (read and deleted
 * in one transaction). Records expire after `HANDOFF_TTL_MS`; every put and take first deletes expired ones (by an
 * index on the expiry, so their samples are never read). The id in the URL is an opaque token; the samples never go
 * in the URL. Without IndexedDB both calls resolve to false / null and the channel's `hello` is the fallback.
 */

export const HANDOFF_DB = 'ys_fft_handoff_v1';
const STORE = 'sends';
const BY_UNTIL = 'until';
/** How long a stored send waits for its FFT tab. */
export const HANDOFF_TTL_MS = 60_000;

interface StoredSend {
  id: string;
  until: number;
  payload: unknown;
}

function idb(): IDBFactory | null {
  try {
    return typeof indexedDB === 'undefined' ? null : indexedDB;
  } catch {
    return null;
  }
}

function openDb(): Promise<IDBDatabase | null> {
  const f = idb();
  if (!f) return Promise.resolve(null);
  return new Promise((resolve) => {
    let req: IDBOpenDBRequest;
    try {
      req = f.open(HANDOFF_DB, 1);
    } catch {
      resolve(null);
      return;
    }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' }).createIndex(BY_UNTIL, 'until');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
    req.onblocked = () => resolve(null);
  });
}

/** Deletes the records whose time is up, walking the expiry index by keys only. */
function sweep(store: IDBObjectStore, now: number): void {
  const cur = store.index(BY_UNTIL).openKeyCursor(IDBKeyRange.upperBound(now, true));
  cur.onsuccess = () => {
    const c = cur.result;
    if (!c) return;
    store.delete(c.primaryKey);
    c.continue();
  };
}

function done(tx: IDBTransaction, db: IDBDatabase): Promise<boolean> {
  return new Promise((resolve) => {
    tx.oncomplete = () => {
      db.close();
      resolve(true);
    };
    tx.onerror = tx.onabort = () => {
      db.close();
      resolve(false);
    };
  });
}

/** Stores `payload` under `id` for `HANDOFF_TTL_MS`; false when IndexedDB is missing or refuses (quota). */
export async function putHandoff(id: string, payload: unknown, now = Date.now()): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;
  try {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    sweep(store, now);
    const rec: StoredSend = { id, until: now + HANDOFF_TTL_MS, payload };
    store.put(rec);
    return await done(tx, db);
  } catch {
    db.close();
    return false;
  }
}

/** The payload stored under `id` (deleted as it is read), or null when none, expired or no IndexedDB. */
export async function takeHandoff(id: string, now = Date.now()): Promise<unknown | null> {
  const db = await openDb();
  if (!db) return null;
  try {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    sweep(store, now);
    const req = store.get(id);
    let rec: StoredSend | undefined;
    req.onsuccess = () => {
      rec = req.result as StoredSend | undefined;
      if (rec) store.delete(id);
    };
    const ok = await done(tx, db);
    if (!ok || !rec || typeof rec !== 'object' || !(typeof rec.until === 'number' && rec.until >= now)) return null;
    return rec.payload ?? null;
  } catch {
    db.close();
    return null;
  }
}
