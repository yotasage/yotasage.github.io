// Step M6b (D76, D77): what the page keeps and says about the files on a meter, framework-free (tests in
// stick.test.ts). The worker lists and reads (worker/stick.ts); the page keeps each meter's last list, the read it
// started and the last result for the visit, so turning a card or opening the details again keeps them, and a read
// that ends while its card shows the front is still said when the back is shown.

import type { BusyView, InstrumentView, StickFile, StickRead } from '../worker/protocol';

export type Where = 'EXT' | 'INT';

/** A word key (under `bench.`) and its values, as `clockWords` gives. */
export interface Said {
  key: string;
  vars?: Record<string, string | number>;
}

/** The last thing said about a meter's files: a refusal or failure (the worker's English reason, put into words by
 * `whyOf`), or a read's result. */
export type Outcome = { kind: 'refused'; reason: string } | { kind: 'read'; read: StickRead };

export interface MeterFiles {
  /** The memory of the list shown (null: none listed this visit). */
  where: Where | null;
  files: readonly StickFile[] | null;
  /** Unix ms of the list. */
  t: number | null;
  /** A list or read this page asked for and the worker has not answered yet. */
  listing: Where | null;
  reading: { where: Where; name: string } | null;
  /** The visitor pressed Cancel on this read. */
  cancelled: boolean;
  outcome: Outcome | null;
}

export const NO_FILES: MeterFiles = { where: null, files: null, t: null, listing: null, reading: null, cancelled: false, outcome: null };

/** The files of each meter for the visit, with listeners (the page reads it through `useSyncExternalStore`). */
export class MeterFilesMemory {
  private readonly map = new Map<string, MeterFiles>();
  private readonly listeners = new Set<() => void>();

  get(key: string): MeterFiles {
    return this.map.get(key) ?? NO_FILES;
  }

  set(key: string, change: Partial<MeterFiles>): void {
    this.map.set(key, { ...this.get(key), ...change });
    for (const l of this.listeners) l();
  }

  subscribe(l: () => void): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }
}

/** A meter's files are read by this version (D76); a supply's are not (D77). */
export const readsFiles = (i: InstrumentView): boolean => i.driver === 'hmc8012';
export const isSupply = (i: InstrumentView): boolean => i.driver === 'hmc8042';

/** The meter's own wait for its files (a list or a read), if one shows. */
export const stickWait = (busy: readonly BusyView[], key: string): BusyView | undefined =>
  busy.find((b) => (b.what === 'stick' || b.what === 'stick-list') && b.key === key);

/** "about 4 s" / "about 2 min" / "about 1.5 h" for an estimated read time in seconds. */
export function timeWords(s: number): Said {
  if (s < 90) return { key: 'bench.stick.secs', vars: { n: Math.max(1, Math.round(s)) } };
  if (s < 5400) return { key: 'bench.stick.mins', vars: { n: Math.round(s / 60) } };
  return { key: 'bench.stick.hours', vars: { n: (s / 3600).toFixed(1) } };
}

/** One listed file's line after its name, only with what the meter said (D61): its rows, and the estimates from them. */
export function fileWords(f: StickFile, bytes: (n: number) => string, count: (n: number) => string): Said[] {
  if (f.rows === null) return [{ key: 'bench.stick.noRows' }];
  const out: Said[] = [{ key: 'bench.stick.rows', vars: { n: count(f.rows) } }];
  if (f.bytes !== null) out.push({ key: 'bench.stick.size', vars: { size: bytes(f.bytes) } });
  if (f.seconds !== null) out.push(timeWords(f.seconds));
  return out;
}

/** The rate of a wait in bytes a second, from what has come so far (0 before a second has passed or no byte came). */
export function waitRate(b: BusyView, now: number): number {
  const s = (now - b.since) / 1000;
  return s >= 1 && b.done > 0 ? b.done / s : 0;
}
