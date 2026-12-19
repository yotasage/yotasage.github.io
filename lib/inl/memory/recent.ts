/**
 * L10: the INL & DNL analyser's recent logs in IndexedDB (D17, security.md S6), for "Continue where you left off" on
 * the start area. A store of the tool's own (database `yotasage_inl_v1`, listed by the storage manager), patterned on
 * the plotter's recent files (lib/plotter/storage/recent.ts, recentStore.ts) but kept on the page: the INL core reads
 * files as they are, so an entry is the opened files' bytes as Blobs and the session (lib/inl/export/session.ts's text:
 * settings, hand edits, names, the view), restored through the normal open path.
 *
 * Stores: `entries` (`RecentEntry`, key `id`: one per workspace, from the first file opened until Close all) and
 * `files` (key `<id>/<n>`, the n-th file's Blob). Caps (`RECENT_LIMITS`): 256 MiB of file bytes over all entries and
 * 8 entries, the oldest (by last change) dropped first; a workspace larger than the cap alone is not kept. A full
 * disk (QuotaExceededError) drops the oldest other entry and tries again, else answers `quota` (the page shows it).
 * Everything read back is checked (`checkEntry`): damaged or hostile records are left out, never trusted.
 */

export const RECENT_DB = 'yotasage_inl_v1';
const VERSION = 1;
const ENTRIES = 'entries';
const FILES = 'files';
export const RECENT_LIMITS = { bytes: 256 * 2 ** 20, entries: 8, files: 64, name: 256, session: 256 * 1024 } as const;

export interface RecentFile {
  name: string;
  size: number;
  lastModified: number;
  /** The core's SHA-256 of the bytes when the file was opened (null when not hashed). */
  sha256: string | null;
}
export interface RecentEntry {
  id: string;
  created: number;
  /** Last change (files added, session saved, continued). */
  at: number;
  files: RecentFile[];
  bytes: number;
  /** The session's text (`sessionText`), or null before the first save. */
  session: string | null;
}
export interface RecentFileInput extends RecentFile {
  blob: Blob;
}
export type AddResult = 'ok' | 'tooLarge' | 'quota' | 'none';

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const okNum = (v: unknown, max = Number.MAX_SAFE_INTEGER): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max;
const okStr = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;

/** A stored entry as a plain checked copy, or null when anything in it is off. */
export function checkEntry(raw: unknown): RecentEntry | null {
  if (!isObj(raw)) return null;
  const { id, created, at, files, session } = raw;
  if (!okStr(id, 64) || !/^[A-Za-z0-9_-]+$/.test(id) || !okNum(created) || !okNum(at)) return null;
  if (!Array.isArray(files) || files.length === 0 || files.length > RECENT_LIMITS.files) return null;
  const out: RecentFile[] = [];
  for (const f of files) {
    if (!isObj(f) || !okStr(f.name, RECENT_LIMITS.name) || !okNum(f.size) || !okNum(f.lastModified)) return null;
    const sha = (f.sha256 ?? null) as string | null;
    if (sha !== null && !(typeof sha === 'string' && /^[0-9a-f]{64}$/.test(sha))) return null;
    out.push({ name: f.name, size: f.size, lastModified: f.lastModified, sha256: sha });
  }
  if (session !== null && session !== undefined && !(typeof session === 'string' && session.length <= RECENT_LIMITS.session)) return null;
  return { id, created, at, files: out, bytes: out.reduce((s, f) => s + f.size, 0), session: typeof session === 'string' ? session : null };
}

/**
 * The entries to drop, oldest first, so that `keep` (its bytes counted as `keepBytes`) fits with the others within the
 * caps; `null` when `keep` alone is over the byte cap.
 */
export function evictionPlan(entries: readonly RecentEntry[], keep: string, keepBytes: number, limits: { bytes: number; entries: number } = RECENT_LIMITS): string[] | null {
  if (keepBytes > limits.bytes) return null;
  const others = entries.filter((e) => e.id !== keep).sort((a, b) => a.at - b.at);
  let bytes = keepBytes + others.reduce((s, e) => s + e.bytes, 0);
  let count = others.length + 1;
  const drop: string[] = [];
  for (const e of others) {
    if (bytes <= limits.bytes && count <= limits.entries) break;
    drop.push(e.id);
    bytes -= e.bytes;
    count--;
  }
  return drop;
}

/** K12 (BL283): past this many bytes of recent logs the page asks the browser once to keep them (`persist()`). */
export const PERSIST_BYTES = 64 * 2 ** 20;

/** K12 (BL283): what the browser says of the site's storage: kept until cleared (`persisted`; null where it cannot
 *  say), and its estimate of what the site may use and uses (null each where it gives none). */
export interface StorageState {
  persisted: boolean | null;
  quota: number | null;
  usage: number | null;
}

type StorageApi = { persisted?(): Promise<boolean>; persist?(): Promise<boolean>; estimate?(): Promise<{ quota?: number; usage?: number }> };
const storageApi = (): StorageApi | null => (typeof navigator !== 'undefined' && navigator.storage ? (navigator.storage as StorageApi) : null);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);

/** K12 (BL283): the storage's state; with `ask` (the recent logs past `PERSIST_BYTES`, not yet kept), the browser is
 *  asked to keep them first (it may grant at once, ask the visitor, or refuse). Never throws. */
export async function storageState(ask: boolean): Promise<StorageState> {
  const api = storageApi();
  if (!api) return { persisted: null, quota: null, usage: null };
  let persisted: boolean | null = null;
  try {
    persisted = api.persisted ? await api.persisted() : null;
    if (ask && persisted === false && api.persist) persisted = await api.persist();
  } catch {
    /* left unknown */
  }
  let est: { quota?: number; usage?: number } = {};
  try {
    est = (api.estimate ? await api.estimate() : null) ?? {};
  } catch {
    /* none */
  }
  return { persisted, quota: num(est.quota), usage: num(est.usage) };
}

export function newRecentId(now = Date.now()): string {
  return `r${now.toString(36)}${Math.floor(Math.random() * 36 ** 6).toString(36)}`;
}

const req = <T>(r: IDBRequest<T>): Promise<T> =>
  new Promise((res, rej) => {
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
const done = (tx: IDBTransaction): Promise<void> =>
  new Promise((res, rej) => {
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
    tx.onabort = () => rej(tx.error ?? new DOMException('aborted', 'AbortError'));
  });
const fileKey = (id: string, n: number) => `${id}/${n}`;
const isQuota = (e: unknown) => !!e && typeof e === 'object' && (e as { name?: string }).name === 'QuotaExceededError';

export class RecentStore {
  private db: Promise<IDBDatabase | null> | null = null;
  constructor(private readonly factory: IDBFactory | null = typeof indexedDB === 'undefined' ? null : indexedDB) {}

  /** The database, or null without IndexedDB (private windows, blocked storage). Closed when another tab deletes it. */
  private open(): Promise<IDBDatabase | null> {
    if (this.db) return this.db;
    const f = this.factory;
    this.db = !f
      ? Promise.resolve(null)
      : new Promise<IDBDatabase | null>((res) => {
          let r: IDBOpenDBRequest;
          try {
            r = f.open(RECENT_DB, VERSION);
          } catch {
            res(null);
            return;
          }
          r.onupgradeneeded = () => {
            const d = r.result;
            if (!d.objectStoreNames.contains(ENTRIES)) d.createObjectStore(ENTRIES, { keyPath: 'id' });
            if (!d.objectStoreNames.contains(FILES)) d.createObjectStore(FILES);
          };
          r.onsuccess = () => {
            const d = r.result;
            d.onversionchange = () => {
              d.close();
              this.db = null;
            };
            d.onclose = () => {
              this.db = null;
            };
            res(d);
          };
          r.onerror = () => res(null);
          r.onblocked = () => res(null);
        });
    const p = this.db;
    void p.then((d) => {
      if (!d && this.db === p) this.db = null;
    });
    return p;
  }

  async available(): Promise<boolean> {
    return (await this.open()) !== null;
  }

  /** Every entry, newest first (damaged ones left out). */
  async list(): Promise<RecentEntry[]> {
    const d = await this.open();
    if (!d) return [];
    const raw = await req(d.transaction(ENTRIES, 'readonly').objectStore(ENTRIES).getAll());
    return raw.map(checkEntry).filter((e): e is RecentEntry => e !== null).sort((a, b) => b.at - a.at);
  }

  private async get(d: IDBDatabase, id: string): Promise<RecentEntry | null> {
    return checkEntry(await req(d.transaction(ENTRIES, 'readonly').objectStore(ENTRIES).get(id)));
  }

  /** Files added to entry `id` (made when new); files already in it (same name and size) are skipped. */
  async addFiles(id: string, files: readonly RecentFileInput[], now = Date.now()): Promise<AddResult> {
    const d = await this.open();
    if (!d) return 'none';
    const cur = (await this.get(d, id)) ?? { id, created: now, at: now, files: [], bytes: 0, session: null };
    const have = new Set(cur.files.map((f) => `${f.name}\n${f.size}`));
    const add = files.filter((f) => {
      const k = `${f.name}\n${f.size}`;
      if (have.has(k)) return false;
      have.add(k);
      return true;
    });
    if (cur.files.length + add.length > RECENT_LIMITS.files) return 'tooLarge';
    const bytes = cur.bytes + add.reduce((s, f) => s + f.size, 0);
    const plan = evictionPlan(await this.list(), id, bytes);
    if (!plan) return 'tooLarge';
    for (const old of plan) await this.forget(old);
    const next: RecentEntry = { ...cur, at: now, bytes, files: [...cur.files, ...add.map(({ name, size, lastModified, sha256 }) => ({ name, size, lastModified, sha256 }))] };
    for (;;) {
      try {
        const tx = d.transaction([ENTRIES, FILES], 'readwrite');
        add.forEach((f, i) => tx.objectStore(FILES).put(f.blob, fileKey(id, cur.files.length + i)));
        tx.objectStore(ENTRIES).put(next);
        await done(tx);
        return 'ok';
      } catch (e) {
        if (!isQuota(e)) throw e;
        const oldest = (await this.list()).filter((q) => q.id !== id).pop();
        if (!oldest) return 'quota';
        await this.forget(oldest.id);
      }
    }
  }

  /** The session's text saved into entry `id` (nothing when the entry is gone). */
  async setSession(id: string, session: string, now = Date.now()): Promise<AddResult> {
    const d = await this.open();
    if (!d) return 'none';
    if (session.length > RECENT_LIMITS.session) return 'tooLarge';
    const cur = await this.get(d, id);
    if (!cur) return 'none';
    try {
      const tx = d.transaction(ENTRIES, 'readwrite');
      tx.objectStore(ENTRIES).put({ ...cur, session, at: now });
      await done(tx);
      return 'ok';
    } catch (e) {
      if (isQuota(e)) return 'quota';
      throw e;
    }
  }

  /** The entry and its files (as `File`s with their names and dates); null and the entry removed when a file is gone. */
  async read(id: string, onFile?: (n: number, of: number) => void): Promise<{ entry: RecentEntry; files: File[] } | null> {
    const d = await this.open();
    if (!d) return null;
    const entry = await this.get(d, id);
    if (!entry) return null;
    const files: File[] = [];
    for (let i = 0; i < entry.files.length; i++) {
      const f = entry.files[i];
      const blob: unknown = await req(d.transaction(FILES, 'readonly').objectStore(FILES).get(fileKey(id, i)));
      if (!(blob instanceof Blob) || blob.size !== f.size) {
        await this.forget(id);
        return null;
      }
      files.push(new File([blob], f.name, { lastModified: f.lastModified }));
      onFile?.(i + 1, entry.files.length);
    }
    return { entry, files };
  }

  async forget(id: string): Promise<void> {
    const d = await this.open();
    if (!d) return;
    const tx = d.transaction([ENTRIES, FILES], 'readwrite');
    tx.objectStore(ENTRIES).delete(id);
    tx.objectStore(FILES).delete(IDBKeyRange.bound(`${id}/`, `${id}/￿`));
    await done(tx);
  }

  async clear(): Promise<void> {
    const d = await this.open();
    if (!d) return;
    const tx = d.transaction([ENTRIES, FILES], 'readwrite');
    tx.objectStore(ENTRIES).clear();
    tx.objectStore(FILES).clear();
    await done(tx);
  }
}
