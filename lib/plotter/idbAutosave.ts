/**
 * Client-side IndexedDB session persistence for large waveform workspaces (> 5 MB),
 * with transparent migration from legacy localStorage autosave.
 */

const DB_NAME = 'yotasage_plotter_studio_v1';
const STORE_NAME = 'sessions';
const RECORD_KEY = 'autosave_latest';
const LEGACY_LS_KEY = 'ys_plotter_autosave_v1';

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveAutosaveJson(json: string): Promise<void> {
  const db = await openDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(json, RECORD_KEY);
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => { db.close(); resolve(); };
      } catch {
        db.close();
        resolve();
      }
    });
    return;
  }
  try {
    if (typeof window !== 'undefined' && json.length < 3_500_000) {
      window.localStorage.setItem(LEGACY_LS_KEY, json);
    }
  } catch {
    // Ignore quota errors
  }
}

export async function loadAutosaveJson(): Promise<string | null> {
  const db = await openDb();
  if (db) {
    const val = await new Promise<string | null>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(RECORD_KEY);
        req.onsuccess = () => {
          db.close();
          resolve(typeof req.result === 'string' ? req.result : null);
        };
        req.onerror = () => { db.close(); resolve(null); };
      } catch {
        db.close();
        resolve(null);
      }
    });
    if (val) return val;
  }
  try {
    if (typeof window !== 'undefined') return window.localStorage.getItem(LEGACY_LS_KEY);
  } catch {
    // Ignore storage errors
  }
  return null;
}
