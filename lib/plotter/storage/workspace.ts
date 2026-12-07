/**
 * The autosave under the data worker (P3b3; notes-P3a.md §6): the workspace record and the datasets it names.
 *
 * Saving: the page builds the workspace JSON without sample arrays (`serializeSessionMeta`, a few kB) and posts it
 * with the ids of the datasets it uses (`store.save`); `save` writes every named dataset the database lacks (new, or
 * a new revision) natively in chunks, then the workspace (its `datasetKeys` set to the datasets' storage keys), then
 * deletes the manifests and arrays no longer named. Saves run one at a time; a save asked for while one runs replaces
 * any other waiting one, which then resolves as superseded.
 *
 * Restoring: `restore` reads the workspace and the datasets it names (or a legacy autosave, migrate.ts); `checkStored`
 * checks every dataset as a workspace's (`checkDataset`, the workspace's number cap over them all).
 */

import type { PlotDataset } from '../data/dataset';
import { Checker, WORKSPACE_LIMITS, checkDataset, isPlainObject } from '../validate';
import { DatasetStore, type Pause } from './datasets';
import { SESSIONS, type KvStore } from './kv';
import type { ProgressCount } from '../worker/sliced';
import { LEGACY_IDB_KEY, legacyWorkspace, type StoredWorkspace } from './migrate';

export const WORKSPACE_KEY = 'workspace';

/** A dataset of the core with its revision (a new revision is a new storage key). */
export interface SaveItem {
  ds: PlotDataset;
  rev: number;
}

export interface SaveResult {
  ok: boolean;
  /** A newer save replaced this one before it ran. */
  superseded: boolean;
  ms: number;
  /** Sample bytes written (0 when every dataset was stored already). */
  bytes: number;
  /** Datasets written. */
  written: number;
  /** True once, after the first save in the new form deleted the legacy autosave in IndexedDB. */
  clearedLegacy: boolean;
  error?: string;
}

interface SaveJob {
  json: string;
  items: SaveItem[];
  resolve: (r: SaveResult) => void;
}

const noPause: Pause = () => Promise.resolve();

export class WorkspaceStore {
  readonly datasets = new DatasetStore();
  private readonly keys = new Map<number, string>();
  private kv: Promise<KvStore | null> | null = null;
  private running = false;
  private pending: SaveJob | null = null;
  private legacyCleared = false;
  private lastSetKey = '';
  /** The dataset keys the open workspace names (after a save or a restore; null before either). */
  private lastKeys: string[] | null = null;
  private chain: Promise<unknown> = Promise.resolve();
  /** More dataset keys every collect keeps (the recent files, X1). */
  keepAlso: ((kv: KvStore) => Promise<string[]>) | null = null;

  constructor(
    private readonly open: () => Promise<KvStore | null>,
    readonly pause: Pause = noPause,
    private readonly now: () => number = () => performance.now()
  ) {}

  private store(): Promise<KvStore | null> {
    if (!this.kv) this.kv = this.open().catch(() => null);
    return this.kv;
  }

  kvStore(): Promise<KvStore | null> {
    return this.store();
  }

  /** Runs `fn` after every save and recent-files operation before it (one at a time, so no collect meets a write). */
  exclusive<T>(fn: () => Promise<T>): Promise<T> {
    const p = this.chain.then(fn, fn);
    this.chain = p.catch(() => undefined);
    return p;
  }

  /** Deletes what neither the workspace nor `keepAlso` names; nothing before the first save or restore. */
  async collectNow(kv: KvStore): Promise<void> {
    if (!this.lastKeys) return;
    const extra = this.keepAlso ? await this.keepAlso(kv) : [];
    await this.datasets.collect(kv, [...this.lastKeys, ...extra]);
  }

  /** The storage key of a dataset revision (a restored one keeps the key it was read from). */
  keyOf(item: SaveItem): string {
    let k = this.keys.get(item.rev);
    if (!k) this.keys.set(item.rev, (k = this.datasets.newKey(`d:${item.ds.id.slice(0, 40)}`)));
    return k;
  }

  /** After a restore: revision `rev` of the core is the dataset stored under `key`. */
  adopt(rev: number, key: string): void {
    this.keys.set(rev, key);
  }

  save(json: string, items: SaveItem[]): Promise<SaveResult> {
    return new Promise((resolve) => {
      const job: SaveJob = { json, items, resolve };
      if (this.running) {
        this.pending?.resolve({ ok: false, superseded: true, ms: 0, bytes: 0, written: 0, clearedLegacy: false });
        this.pending = job;
        return;
      }
      void this.loop(job);
    });
  }

  private async loop(first: SaveJob): Promise<void> {
    this.running = true;
    let job: SaveJob | null = first;
    while (job) {
      this.pending = null;
      let result: SaveResult;
      try {
        const j = job;
        result = await this.exclusive(() => this.run(j));
      } catch (err) {
        this.lastSetKey = '';
        result = { ok: false, superseded: false, ms: 0, bytes: 0, written: 0, clearedLegacy: false, error: err instanceof Error ? err.message : String(err) };
      }
      job.resolve(result);
      job = this.pending;
    }
    this.running = false;
  }

  private async run(job: SaveJob): Promise<SaveResult> {
    const t0 = this.now();
    const kv = await this.store();
    if (!kv) return { ok: false, superseded: false, ms: 0, bytes: 0, written: 0, clearedLegacy: false, error: 'no storage' };
    const value = JSON.parse(job.json) as unknown;
    if (!isPlainObject(value)) throw new Error('the workspace is not an object');
    const keys = job.items.map((it) => this.keyOf(it));
    let bytes = 0;
    let written = 0;
    for (let i = 0; i < job.items.length; i++) {
      if (this.datasets.has(keys[i])) continue;
      bytes += await this.datasets.write(kv, keys[i], job.items[i].ds, this.pause);
      written++;
    }
    await kv.put(SESSIONS, WORKSPACE_KEY, JSON.stringify({ ...value, datasets: [], datasetKeys: keys }));
    let clearedLegacy = false;
    if (!this.legacyCleared) {
      await kv.delete(SESSIONS, LEGACY_IDB_KEY);
      this.legacyCleared = clearedLegacy = true;
    }
    const setKey = keys.join('\n');
    this.lastKeys = keys;
    if (setKey !== this.lastSetKey) {
      await this.collectNow(kv);
      this.lastSetKey = setKey;
    }
    return { ok: true, superseded: false, ms: this.now() - t0, bytes, written, clearedLegacy };
  }

  /**
   * Reads the autosave: the native form (workspace and datasets), else the pre-P1b string in IndexedDB, else the first
   * of `legacyTexts` (the page's `localStorage` copies, newest first) that is set. `null` when there is none. Throws
   * when the native form is damaged (a manifest or chunk missing, a chunk of the wrong size, over the number cap),
   * so the page starts fresh.
   */
  async restore(legacyTexts: readonly string[] = [], onProgress?: (count: ProgressCount) => void): Promise<StoredWorkspace | null> {
    const kv = await this.store();
    if (kv) {
      const [json, legacy] = await Promise.all([kv.get(SESSIONS, WORKSPACE_KEY), kv.get(SESSIONS, LEGACY_IDB_KEY)]);
      if (typeof json === 'string') {
        const value = JSON.parse(json) as unknown;
        if (!isPlainObject(value)) throw new Error('autosave damaged');
        const keys = (Array.isArray(value.datasetKeys) ? (value.datasetKeys as unknown[]).slice(0, WORKSPACE_LIMITS.maxDatasets) : []).filter(
          (k): k is string => typeof k === 'string'
        );
        const budget = { left: WORKSPACE_LIMITS.maxNumbers };
        const datasets: unknown[] = [];
        // O3b: the bytes to read (from the manifests) first, then the bytes read as each batch of chunks arrives.
        let of = 0;
        if (onProgress) for (const k of keys) of += await this.datasets.storedBytes(kv, k);
        const count: ProgressCount = { n: 0, of, unit: 'bytes', sets: keys.length };
        const onBytes = onProgress
          ? (b: number) => {
              count.n = Math.min(of, count.n + b);
              onProgress({ ...count });
            }
          : undefined;
        if (onProgress) onProgress({ ...count });
        for (const k of keys) datasets.push(await this.datasets.read(kv, k, budget, onBytes));
        this.lastSetKey = keys.join('\n');
        this.lastKeys = keys;
        return { form: 'native', value: { ...value, datasets: [] }, datasets, keys };
      }
      if (typeof legacy === 'string') return legacyWorkspace(legacy);
    }
    const text = legacyTexts.find((t) => t.length > 0);
    return text === undefined ? null : legacyWorkspace(text);
  }
}

export interface CheckedStored {
  datasets: PlotDataset[];
  /** The storage key of each checked dataset whose arrays are the stored ones (so it need not be written again). */
  keys: Array<string | null>;
  repairs: number;
  notes: string[];
}

/**
 * Checks the restored datasets as a workspace's (`checkDataset`, one number cap over them all; throws a
 * `WorkspaceError` over it). A dataset that is refused or repeats an id is left out and counted as a repair.
 */
export function checkStored(stored: StoredWorkspace, store: WorkspaceStore): CheckedStored {
  const c = new Checker();
  const out: CheckedStored = { datasets: [], keys: [], repairs: 0, notes: [] };
  const seen = new Set<string>();
  stored.datasets.forEach((raw, i) => {
    const ds = checkDataset(c, `datasets[${i}]`, raw);
    if (!ds || seen.has(ds.id)) {
      c.fix(`datasets[${i}]`, ds ? 'repeated id' : 'not a dataset');
      return;
    }
    seen.add(ds.id);
    const key = stored.keys[i];
    const same = ds.channels.every((ch) => store.datasets.knows(ch.values) && (!ch.digital || store.datasets.knows(ch.digital.times)));
    out.datasets.push(ds);
    out.keys.push(key && same ? key : null);
  });
  out.repairs = c.count;
  out.notes = c.notes.slice(0, 20);
  return out;
}
