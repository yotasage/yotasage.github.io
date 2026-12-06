/**
 * The data core's recent-files jobs (X1; storage/recentStore.ts): `recent.list`, `recent.add` (after a file is read:
 * its dataset stored under the autosave's key and its thumbnail made here, F43), `recent.open` (the stored dataset
 * read, checked as a workspace's and added like a file just read) and `recent.remove`. Each answers `recent`, or
 * `error` with code `store` (no storage), `recentGone` (an entry that is no longer stored) or `unknown`.
 */

import type { PlotDataset } from '../data/dataset';
import { RecentStore } from '../storage/recentStore';
import type { WorkspaceStore } from '../storage/workspace';
import { Checker, checkDataset } from '../validate';
import { PROTOCOL_VERSION, type Reply, type Request } from './protocol';

type RecentRequest = Extract<Request, { type: 'recent.list' | 'recent.add' | 'recent.open' | 'recent.remove' }>;

/** What the jobs need of the core. */
export interface RecentCore {
  storage(): WorkspaceStore | null;
  stored(id: string): { ds: PlotDataset; rev: number } | undefined;
  /** Adds a dataset like a file just read (`meta` posted, pyramids built); resolves its revision. */
  add(ds: PlotDataset, job: number): number;
  post(msg: Reply): void;
  error(job: number, code: string, message: string): void;
}

const stores = new WeakMap<WorkspaceStore, RecentStore>();
let reopened = 0;

function recentOf(ws: WorkspaceStore): RecentStore {
  let r = stores.get(ws);
  if (!r) stores.set(ws, (r = new RecentStore(ws)));
  return r;
}

export async function runRecent(core: RecentCore, m: RecentRequest): Promise<void> {
  const ws = core.storage();
  if (!ws) return core.error(m.job, 'store', 'no storage');
  const recent = recentOf(ws);
  const reply = (r: Omit<Extract<Reply, { type: 'recent' }>, 'v' | 'type' | 'job'>) => core.post({ v: PROTOCOL_VERSION, type: 'recent', job: m.job, ...r });
  try {
    switch (m.type) {
      case 'recent.list':
        return reply({ entries: await recent.list() });
      case 'recent.remove':
        return reply({ entries: await recent.remove(m.id) });
      case 'recent.add': {
        const s = core.stored(m.datasetId);
        if (!s) return core.error(m.job, 'unknown', `no dataset ${m.datasetId}`);
        const r = await recent.add(s, { name: m.name, size: m.size, format: m.format });
        return reply({ entries: r.entries, added: r.added });
      }
      case 'recent.open': {
        const { raw, key, entries } = await recent.read(m.id);
        const c = new Checker();
        const ds = checkDataset(c, 'recent', raw);
        if (!ds) return core.error(m.job, 'recentGone', 'This recent file could not be read.');
        // A file opened again while it is open gets an id of its own (the page removes the old one after).
        const renamed = !!core.stored(ds.id);
        // (Ids are at most 64 letters, digits, `_` and `-`: the workspace's rule.)
        if (renamed) {
          const tail = `_r${(++reopened).toString(36)}${Date.now().toString(36).slice(-4)}`;
          ds.id = ds.id.slice(0, 64 - tail.length) + tail;
        }
        const rev = core.add(ds, m.job);
        if (!renamed && c.count === 0) ws.adopt(rev, key);
        return reply({ entries, opened: ds.id });
      }
    }
  } catch (err) {
    const e = err as { code?: unknown; message?: unknown };
    core.error(m.job, typeof e.code === 'string' ? e.code : 'store', typeof e.message === 'string' ? e.message : 'Recent files could not be read.');
  }
}
