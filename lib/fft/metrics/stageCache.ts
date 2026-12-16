/**
 * P1a (E48, E36): what an analysis keeps between runs of the same record, so a setting that does not shape a stage
 * reuses it: the record's statistics, its time plot and every spectrum (raw DFT or Welch) by the settings that make it.
 * Keys are relative to one record (dataset, signal and resampling; the core scopes them). Bounded by bytes, least
 * recently used first out.
 */

export interface StageCache {
  get<T>(key: string): T | undefined;
  set(key: string, value: unknown, bytes: number): void;
}

/** A least-recently-used map bounded by the bytes its entries hold. */
export class ByteLru implements StageCache {
  private readonly map = new Map<string, { value: unknown; bytes: number }>();
  private total = 0;

  constructor(private readonly budget: number) {}

  get<T>(key: string): T | undefined {
    const e = this.map.get(key);
    if (!e) return undefined;
    this.map.delete(key);
    this.map.set(key, e);
    return e.value as T;
  }

  set(key: string, value: unknown, bytes: number): void {
    const old = this.map.get(key);
    if (old) {
      this.total -= old.bytes;
      this.map.delete(key);
    }
    if (bytes > this.budget) return;
    this.map.set(key, { value, bytes });
    this.total += bytes;
    for (const [k, e] of this.map) {
      if (this.total <= this.budget) break;
      this.map.delete(k);
      this.total -= e.bytes;
    }
  }

  /** Drops every key starting with `prefix` (a record that is no longer held). */
  dropPrefix(prefix: string): void {
    for (const [k, e] of this.map) {
      if (k.startsWith(prefix)) {
        this.map.delete(k);
        this.total -= e.bytes;
      }
    }
  }

  get bytes(): number {
    return this.total;
  }

  get size(): number {
    return this.map.size;
  }
}

/** `cache` with every key under `prefix` (one record's stages). */
export function scopedCache(cache: StageCache, prefix: string): StageCache {
  return {
    get: <T,>(key: string) => cache.get<T>(prefix + key),
    set: (key: string, value: unknown, bytes: number) => cache.set(prefix + key, value, bytes),
  };
}
