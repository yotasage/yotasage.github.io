/**
 * The recent files' store (X1): the list record and its datasets in the autosave database, run in the workspace
 * store's queue. The format, the bounds and the checks are in recent.ts.
 */

import { WORKSPACE_LIMITS } from '../validate';
import { SESSIONS, type KvStore } from './kv';
import { RECENT_KEY, RECENT_LIMITS, RECENT_VERSION, bound, bytesOf, checkRecentList, infoOf, thumbOf, type RecentEntry, type RecentInfo } from './recent';
import type { SaveItem, WorkspaceStore } from './workspace';

export interface RecentMeta {
  name: string;
  size: number;
  format: string;
}

const isQuota = (err: unknown) => !!err && typeof err === 'object' && /quota/i.test(String((err as { name?: unknown }).name ?? '') + String((err as { message?: unknown }).message ?? ''));

/** The recent list in the database (one per workspace store; see the top of the file). */
export class RecentStore {
  private entries: RecentEntry[] | null = null;

  constructor(
    private readonly ws: WorkspaceStore,
    private readonly clock: () => number = () => Date.now()
  ) {
    ws.keepAlso = (kv) => this.keys(kv);
  }

  private async kv(): Promise<KvStore> {
    const kv = await this.ws.kvStore();
    if (!kv) throw Object.assign(new Error('no storage'), { code: 'store' });
    return kv;
  }

  /** The list, read once (and every entry's dataset made known to the store, so a collect keeps its arrays). */
  private async load(kv: KvStore): Promise<RecentEntry[]> {
    if (this.entries) return this.entries;
    let raw: unknown;
    try {
      raw = await kv.get(SESSIONS, RECENT_KEY);
    } catch {
      raw = undefined;
    }
    const list: RecentEntry[] = [];
    for (const e of checkRecentList(raw)) if (await this.ws.datasets.learn(kv, e.key).catch(() => false)) list.push(e);
    this.entries = list;
    return list;
  }

  /** The dataset keys the list holds (for the workspace store's collect). */
  async keys(kv: KvStore): Promise<string[]> {
    return (await this.load(kv)).map((e) => e.key);
  }

  private async write(kv: KvStore, list: RecentEntry[]): Promise<void> {
    this.entries = list;
    await kv.put(SESSIONS, RECENT_KEY, { v: RECENT_VERSION, entries: list });
  }

  list(): Promise<RecentInfo[]> {
    return this.ws.exclusive(async () => (await this.load(await this.kv())).map(infoOf));
  }

  /**
   * Adds (or moves to the top) the file a dataset was read from: the dataset written under its autosave key, then the
   * entry. Resolves the list and whether the file was kept (not when larger than the cap or refused by the quota).
   */
  add(item: SaveItem, meta: RecentMeta): Promise<{ entries: RecentInfo[]; added: boolean }> {
    return this.ws.exclusive(async () => {
      const kv = await this.kv();
      let list = await this.load(kv);
      const bytes = bytesOf(item.ds);
      if (bytes > RECENT_LIMITS.maxBytes) return { entries: list.map(infoOf), added: false };
      const key = this.ws.keyOf(item);
      const same = (e: RecentEntry) => e.key === key || (e.name === meta.name && e.size === meta.size && e.format === meta.format);
      // Room first: the entries the new one pushes past the bounds go before it is written.
      const others = list.filter((e) => !same(e));
      const room = bound([{ key, bytes } as RecentEntry, ...others]).kept.slice(1);
      if (room.length < others.length) {
        await this.write(kv, list.filter((e) => same(e) || room.includes(e)));
        await this.ws.collectNow(kv);
        list = this.entries ?? [];
      }
      for (;;) {
        try {
          await this.ws.datasets.write(kv, key, item.ds, this.ws.pause);
          break;
        } catch (err) {
          const others = list.filter((e) => !same(e));
          if (!isQuota(err) || others.length === 0) return { entries: list.map(infoOf), added: false };
          const drop = others[others.length - 1];
          await this.write(kv, list.filter((e) => e !== drop));
          await this.ws.collectNow(kv);
          list = this.entries ?? [];
        }
      }
      const entry: RecentEntry = {
        id: this.ws.datasets.newKey('r'),
        name: meta.name.slice(0, RECENT_LIMITS.maxName) || 'data',
        size: meta.size,
        format: meta.format.slice(0, RECENT_LIMITS.maxFormat) || 'data',
        at: Math.round(this.clock()),
        rows: item.ds.time.kind === 'samples' ? item.ds.time.values.length : item.ds.time.n,
        channels: item.ds.channels.length,
        bytes,
        thumb: thumbOf(item.ds),
        key,
      };
      const { kept, dropped } = bound([entry, ...list.filter((e) => !same(e))]);
      await this.write(kv, kept);
      if (dropped.length > 0 || list.some(same)) await this.ws.collectNow(kv);
      return { entries: kept.map(infoOf), added: true };
    });
  }

  /**
   * The stored dataset of entry `id` (unchecked: the caller checks it as a workspace's), its key, and the list with
   * the entry moved to the top. An entry whose dataset cannot be read is removed, and the error thrown.
   */
  read(id: string): Promise<{ raw: Record<string, unknown>; key: string; entries: RecentInfo[] }> {
    return this.ws.exclusive(async () => {
      const kv = await this.kv();
      const list = await this.load(kv);
      const e = list.find((x) => x.id === id);
      if (!e) throw Object.assign(new Error('This recent file is no longer stored.'), { code: 'recentGone' });
      let raw: Record<string, unknown>;
      try {
        raw = await this.ws.datasets.read(kv, e.key, { left: WORKSPACE_LIMITS.maxNumbers });
      } catch {
        await this.write(kv, list.filter((x) => x !== e));
        await this.ws.collectNow(kv);
        throw Object.assign(new Error('This recent file could not be read and was removed from the list.'), { code: 'recentGone' });
      }
      const moved = [{ ...e, at: Math.round(this.clock()) }, ...list.filter((x) => x !== e)];
      await this.write(kv, moved);
      return { raw, key: e.key, entries: moved.map(infoOf) };
    });
  }

  /** Removes entry `id`, or every entry (`null`), and deletes the data no longer named by the list or the workspace. */
  remove(id: string | null): Promise<RecentInfo[]> {
    return this.ws.exclusive(async () => {
      const kv = await this.kv();
      const list = await this.load(kv);
      const kept = id === null ? [] : list.filter((e) => e.id !== id);
      await this.write(kv, kept);
      await this.ws.collectNow(kv);
      return kept.map(infoOf);
    });
  }
}
