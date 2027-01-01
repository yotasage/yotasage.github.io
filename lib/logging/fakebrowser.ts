// For tests: the parts of a browser that the storage's page side asks for by name (files.ts openRoot, recover.ts
// heldSessions, page/folder.ts): Web Locks, the private storage (OPFS, fakefs.ts), IndexedDB with what folder.ts uses of it,
// and the folder picker. Two tools' roots can so be tried side by side.

import { MemDir } from './fakefs';

export interface FakeBrowser {
  /** The names of the Web Locks held; a test takes one out to kill its tab. */
  held: Set<string>;
  opfs: MemDir;
  /** IndexedDB: database → object store → key → value. */
  dbs: Map<string, Map<string, Map<string, unknown>>>;
  /** The ids the folder picker was opened with, and what it gives. */
  picked: string[];
  pick: FileSystemDirectoryHandle | null;
}

function fakeIndexedDb(dbs: FakeBrowser['dbs']): { open(name: string): object } {
  const later = (fn: () => void): void => void setImmediate(fn);
  return {
    open(name) {
      const fresh = !dbs.has(name);
      const stores = dbs.get(name) ?? new Map<string, Map<string, unknown>>();
      dbs.set(name, stores);
      const db = {
        objectStoreNames: { contains: (s: string) => stores.has(s) },
        createObjectStore: (s: string) => stores.set(s, new Map()),
        close: () => undefined,
        transaction(s: string) {
          const at = stores.get(s);
          if (!at) throw new Error(`no object store ${s} in ${name}`);
          const tx: { oncomplete?: () => void; objectStore(): object } = {
            objectStore: () => {
              const ask = (run: () => unknown) => {
                const req: { result?: unknown; onsuccess?: () => void } = {};
                later(() => {
                  req.result = run();
                  req.onsuccess?.();
                  later(() => tx.oncomplete?.());
                });
                return req;
              };
              return { get: (k: string) => ask(() => at.get(k)), put: (v: unknown, k: string) => ask(() => void at.set(k, v)), delete: (k: string) => ask(() => void at.delete(k)) };
            },
          };
          return tx;
        },
      };
      const req: { result: object; onupgradeneeded?: () => void; onsuccess?: () => void } = { result: db };
      later(() => {
        if (fresh) req.onupgradeneeded?.();
        req.onsuccess?.();
      });
      return req;
    },
  };
}

/** `navigator`, `indexedDB` and the picker of such a browser (locks are never contended), for as long as `run` takes. */
export async function withBrowser(run: (b: FakeBrowser) => Promise<void>): Promise<void> {
  const b: FakeBrowser = { held: new Set(), opfs: new MemDir(''), dbs: new Map(), picked: [], pick: null };
  const { held, opfs } = b;
  const locks = {
    request: async (name: string, fn: () => Promise<void>): Promise<void> => {
      held.add(name);
      await fn();
      held.delete(name);
    },
    query: async () => ({ held: [...held].map((name) => ({ name, mode: 'exclusive' })), pending: [] }),
  };
  const fakes: Record<string, unknown> = {
    navigator: { locks, storage: { getDirectory: async () => opfs } },
    indexedDB: fakeIndexedDb(b.dbs),
    showDirectoryPicker: async (o: { id: string }) => {
      b.picked.push(o.id);
      if (!b.pick) throw Object.assign(new Error('closed'), { name: 'AbortError' });
      return b.pick;
    },
  };
  const before = Object.keys(fakes).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)] as const);
  for (const [k, value] of Object.entries(fakes)) Object.defineProperty(globalThis, k, { configurable: true, value });
  try {
    await run(b);
  } finally {
    for (const [k, d] of before) {
      if (d) Object.defineProperty(globalThis, k, d);
      else delete (globalThis as Record<string, unknown>)[k];
    }
  }
}

/** Every file under a folder with its bytes (as latin1 text, which keeps each byte), to see that nothing touched it. */
export function bytesOf(dir: MemDir, at = ''): Record<string, string> {
  const out: Record<string, string> = {};
  for (const name of dir.names()) {
    const it = dir.items.get(name);
    if (it instanceof MemDir) Object.assign(out, { [`${at}${name}/`]: '' }, bytesOf(it, `${at}${name}/`));
    else if (it) out[at + name] = Buffer.from(it.bytes()).toString('latin1');
  }
  return out;
}
