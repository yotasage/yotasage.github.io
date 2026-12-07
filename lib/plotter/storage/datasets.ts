/**
 * The native dataset form of the autosave (P1b, P2c), moved here from `idbAutosave.ts` as it was (P3b3): a manifest
 * per dataset (names, units, digital labels, a uniform time axis as `time: { t0, dt, n, maxError }`, every sample
 * array as a reference `{ $a, n, t? }`) in `datasets`, and each Float64Array or Float32Array as copies of at most
 * `CHUNK` samples at its stored precision in `chunks` under `[array key, chunk index]`, one transaction per chunk.
 *
 * `DatasetStore` remembers what the database holds (manifests with their arrays, arrays with all their chunks) and
 * the key of each array object it wrote or read, so an array shared by a new revision of a dataset (a formula
 * channel added, a rename) is not written again.
 */

import { storedSource, type PlotDataset } from '../data/dataset';
import type { Values } from '../data/timeAxis';
import { DATASETS, type KvStore } from './kv';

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

const isRef = (v: unknown): v is ArrayRef =>
  !!v && typeof v === 'object' && typeof (v as ArrayRef).$a === 'string' && Number.isSafeInteger((v as ArrayRef).n) && (v as ArrayRef).n >= 0;

/** The dataset without its arrays (each a reference named by `keyOf`), and the arrays in the order referenced. */
export function manifestOf(ds: PlotDataset, keyOf: (a: Values) => string): { manifest: Record<string, unknown>; arrays: Values[] } {
  const arrays: Values[] = [];
  const ref = (a: Values): ArrayRef => {
    arrays.push(a);
    return a instanceof Float32Array ? { $a: keyOf(a), n: a.length, t: 'f32' } : { $a: keyOf(a), n: a.length };
  };
  const t = ds.time;
  const manifest = {
    id: ds.id,
    name: ds.name,
    runLabel: ds.runLabel,
    format: ds.source.format,
    source: storedSource(ds.source),
    precisionSetting: ds.precisionSetting,
    ...(t.kind === 'uniform' ? { time: { t0: t.t0, dt: t.dt, n: t.n, maxError: t.maxError } } : { x: ref(t.values) }),
    xName: ds.xName,
    xUnit: ds.xUnit,
    xLogDefault: ds.xLogDefault,
    timeOrigin: ds.timeOrigin,
    sampleRateHz: ds.sampleRateHz,
    sweep: ds.sweep,
    warnings: ds.warnings,
    channels: ds.channels.map((ch) => ({
      id: ch.id,
      name: ch.name,
      unit: ch.unit,
      kind: ch.kind,
      group: ch.group,
      values: ref(ch.values),
      digital: ch.digital
        ? { times: ref(ch.digital.times), values: ch.digital.values, width: ch.digital.width, scope: ch.digital.scope, radix: ch.digital.radix }
        : undefined,
    })),
  };
  return { manifest, arrays };
}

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

/** Waits between chunk writes (the page's idle period on `LocalHost`; nothing in the worker). */
export type Pause = () => Promise<void>;

export class DatasetStore {
  private seq = 0;
  private readonly stamp = Date.now().toString(36);
  private readonly arrayKeys = new WeakMap<Values, string>();
  /** Manifests in the database (written or read), with the array keys they use. */
  private readonly stored = new Map<string, string[]>();
  /** Arrays whose chunks are all in the database. */
  private readonly storedArrays = new Set<string>();

  /** A new key, unique over this store's life and over earlier sessions (time stamp). */
  newKey(prefix: string): string {
    return `${prefix}~${this.stamp}.${(this.seq++).toString(36)}`;
  }

  arrayKey(a: Values): string {
    let k = this.arrayKeys.get(a);
    if (!k) this.arrayKeys.set(a, (k = this.newKey('a')));
    return k;
  }

  /** Whether `a` was written or read under a key (a restored dataset still holds its stored arrays). */
  knows(a: Values): boolean {
    return this.arrayKeys.has(a);
  }

  has(key: string): boolean {
    return this.stored.has(key);
  }

  /**
   * Writes the dataset under `key` unless the database has it: each array it lacks chunk by chunk (`pause` before
   * each chunk), then the manifest. Resolves the bytes written.
   */
  async write(kv: KvStore, key: string, ds: PlotDataset, pause: Pause): Promise<number> {
    if (this.stored.has(key)) return 0;
    const { manifest, arrays } = manifestOf(ds, (a) => this.arrayKey(a));
    let bytes = 0;
    for (const a of arrays) {
      const ak = this.arrayKey(a);
      if (this.storedArrays.has(ak)) continue;
      for (let c = 0, at = 0; at < a.length; c++, at += CHUNK) {
        await pause();
        // `slice` gives the chunk its own buffer: a view would clone the whole array's buffer.
        const buf = a.slice(at, Math.min(a.length, at + CHUNK)).buffer as ArrayBuffer;
        await kv.putChunk(ak, c, buf);
        bytes += buf.byteLength;
      }
      this.storedArrays.add(ak);
    }
    await kv.put(DATASETS, key, manifest);
    this.stored.set(key, arrays.map((a) => this.arrayKey(a)));
    return bytes;
  }

  private async readArray(kv: KvStore, r: ArrayRef, budget: { left: number }, onBytes?: (bytes: number) => void): Promise<Values> {
    budget.left -= r.n;
    if (budget.left < 0) throw new Error('autosave larger than a workspace may be');
    const out = arrayFor(r);
    const chunks = Math.ceil(r.n / CHUNK);
    for (let c0 = 0; c0 < chunks; c0 += READ_BATCH) {
      const c1 = Math.min(chunks, c0 + READ_BATCH) - 1;
      const got = await kv.getChunks(r.$a, c0, c1);
      if (got.length !== c1 - c0 + 1) throw new Error('autosave chunk missing');
      for (let i = 0; i < got.length; i++) putChunk(out, r, c0 + i, got[i]);
      onBytes?.((Math.min(r.n, (c1 + 1) * CHUNK) - c0 * CHUNK) * (r.t === 'f32' ? 4 : 8));
    }
    this.arrayKeys.set(out, r.$a);
    return out;
  }

  /**
   * The manifest under `key` with its references replaced by the stored arrays (anything else malformed is left for
   * `checkDataset`). Throws when the manifest or a chunk is missing or a chunk has the wrong size, or when the arrays
   * pass `budget.left` numbers.
   */
  async read(kv: KvStore, key: string, budget: { left: number }, onBytes?: (bytes: number) => void): Promise<Record<string, unknown>> {
    const m = await kv.get(DATASETS, key);
    if (!m || typeof m !== 'object' || Array.isArray(m)) throw new Error('autosave dataset missing');
    const o = m as Record<string, unknown>;
    const used: string[] = [];
    const fill = async (holder: Record<string, unknown>, field: string) => {
      const r = Object.prototype.hasOwnProperty.call(holder, field) ? holder[field] : undefined;
      if (!isRef(r)) return;
      holder[field] = await this.readArray(kv, r, budget, onBytes);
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
    this.stored.set(key, used);
    for (const a of used) this.storedArrays.add(a);
    return o;
  }

  /** O3b: the bytes of the arrays the manifest under `key` references (0 when it is missing), for a restore's progress. */
  async storedBytes(kv: KvStore, key: string): Promise<number> {
    const m = await kv.get(DATASETS, key);
    if (!m || typeof m !== 'object') return 0;
    const o = m as Record<string, unknown>;
    const size = (r: unknown) => (isRef(r) ? r.n * (r.t === 'f32' ? 4 : 8) : 0);
    let bytes = size(o.x);
    for (const ch of Array.isArray(o.channels) ? (o.channels as Array<Record<string, unknown> | null>) : []) {
      bytes += size(ch?.values) + size((ch?.digital as Record<string, unknown> | undefined)?.times);
    }
    return bytes;
  }

  /**
   * Makes a stored manifest known (the arrays it references, without reading them), so `collect` keeps its arrays:
   * the recent files' datasets (X1). False when the manifest is missing or not an object.
   */
  async learn(kv: KvStore, key: string): Promise<boolean> {
    if (this.stored.has(key)) return true;
    const m = await kv.get(DATASETS, key);
    if (!m || typeof m !== 'object' || Array.isArray(m)) return false;
    const o = m as Record<string, unknown>;
    const used: string[] = [];
    const take = (r: unknown) => {
      if (isRef(r)) used.push(r.$a);
    };
    take(o.x);
    if (Array.isArray(o.channels)) {
      for (const ch of o.channels as unknown[]) {
        if (!ch || typeof ch !== 'object') continue;
        const c = ch as Record<string, unknown>;
        take(c.values);
        if (c.digital && typeof c.digital === 'object') take((c.digital as Record<string, unknown>).times);
      }
    }
    this.stored.set(key, used);
    return true;
  }

  /** Deletes every manifest and array the database holds that `keep` (manifest keys) does not use. */
  async collect(kv: KvStore, keep: readonly string[]): Promise<void> {
    const keepSets = new Set(keep);
    const keepArrays = new Set<string>();
    for (const k of keep) for (const a of this.stored.get(k) ?? []) keepArrays.add(a);
    await kv.collect(keepSets, keepArrays);
    for (const k of [...this.stored.keys()]) if (!keepSets.has(k)) this.stored.delete(k);
    for (const a of [...this.storedArrays]) if (!keepArrays.has(a)) this.storedArrays.delete(a);
  }
}
