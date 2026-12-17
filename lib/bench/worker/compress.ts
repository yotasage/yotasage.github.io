// BL552: "Compress finished files" in the worker. While the page's setting is on (`compress { on }`, sent when the
// page is ready and at every change; off until then), finished files are compressed one at a time into `<id>.gz`
// (lib/bench/log/gzip.ts, in slices with a pause between them, so polls go on): this session's closed and released
// files, closed files of earlier sessions, and the closed parts of debug files (also of the one being written). A file
// being written stays plain, and so does one whose copy to the folder is not whole yet (the copy reads its plain
// journal file; `forFolder`), and an interrupted one (what was kept is cut at its last whole line when it is read).
//
// Readers go through `gate(key)` (set on the store and the debug log): a compress of that file ends first, and none
// starts on it for `HOLD_MS` after, so a file given out plain (a download, a combine, a save to the folder) is not
// deleted under its reader. A file whose compress failed is left plain for the worker's life (the reason is one of the
// store's errors, which the page shows).
//
// Started by `kick()`: after each snapshot (tools.views, so a file released or a debug part closed is soon picked up),
// at `set(true)` and every `SWEEP_MS` while on (a file held by a read becomes free again).

import type { Clock } from '../clock';
import type { PackOptions, Packed } from '../log/gzip';
import { compressRecovered, forFolder, isPackedFound, type BenchStore, type RecoveredFile } from '../log/store';
import type { BenchDebug } from './debuglog';

/** A file given out plain is not compressed for this long after. */
export const HOLD_MS = 5 * 60_000;
/** While on, how often finished files are looked for besides the snapshots. */
export const SWEEP_MS = 60_000;

export interface CompressHost {
  readonly clock: Clock;
  store(): BenchStore | null;
  recovered(): RecoveredFile[];
  touch(): void;
}

interface Job {
  /** The file's gate key (`<session>/<id>`, `debug:<folder>`). */
  key: string;
  /** Unique per compress (a debug file has one per part). */
  id: string;
  name: string;
  run(o: PackOptions): Promise<Packed>;
}

export class Compressor {
  private on = false;
  private ended = false;
  private running: { key: string; done: Promise<void> } | null = null;
  private readonly served = new Map<string, number>();
  private readonly failed = new Set<string>();
  private cancelSweep: (() => void) | null = null;
  private readonly gateFn = (key: string): Promise<void> => this.gate(key);
  /** Every file compressed in this worker's life, oldest first (tests; the debug log could list them). */
  readonly done: (Packed & { name: string })[] = [];
  /** What every compress is given besides the clock (tests: slice size, pause). */
  options: PackOptions = {};

  constructor(
    private readonly host: CompressHost,
    private readonly debug: BenchDebug,
  ) {
    debug.gate = this.gateFn;
  }

  get enabled(): boolean {
    return this.on;
  }

  /** The page's "Compress finished files". Off: nothing new starts (one running ends; files stay as they are). */
  set(on: boolean): void {
    this.on = on;
    if (!on || this.ended) {
      this.cancelSweep?.();
      this.cancelSweep = null;
      return;
    }
    if (this.cancelSweep === null) this.sweep();
    this.kick();
  }

  /** Waits for a compress of the file `key` to end, then holds it plain for `HOLD_MS` (readers call it first). */
  async gate(key: string): Promise<void> {
    this.served.set(key, this.host.clock.now());
    const r = this.running;
    if (r !== null && r.key === key) await r.done;
    this.served.set(key, this.host.clock.now());
  }

  /** Starts the next compress if on and none is running. */
  kick(): void {
    if (!this.on || this.ended || this.running !== null) return;
    const job = this.next();
    if (job === null) return;
    const done = this.run(job).finally(() => {
      this.running = null;
      this.host.touch();
      this.kick();
    });
    this.running = { key: job.key, done };
    this.host.touch();
  }

  /** Resolves when no compress is running (tests; the worker's end). */
  async idle(): Promise<void> {
    while (this.running !== null) await this.running.done;
  }

  /** At the worker's end: no new compress; the one running ends (a cut one would be settled on the next load). */
  async end(): Promise<void> {
    this.ended = true;
    this.cancelSweep?.();
    this.cancelSweep = null;
    await this.idle();
  }

  private sweep(): void {
    this.cancelSweep = this.host.clock.timer(SWEEP_MS, () => {
      this.cancelSweep = null;
      if (!this.on || this.ended) return;
      this.sweep();
      this.kick();
    });
  }

  private async run(job: Job): Promise<void> {
    const clock = this.host.clock;
    try {
      const p = await job.run({ ...this.options, now: () => clock.now() });
      this.done.push({ ...p, name: job.name });
    } catch (e) {
      this.failed.add(job.id);
      this.host.store()?.errors.push(`${job.name} could not be compressed (it stays as it is): ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  private next(): Job | null {
    const now = this.host.clock.now();
    const free = (key: string, id = key): boolean => {
      const t = this.served.get(key);
      return (t === undefined || now - t >= HOLD_MS) && !this.failed.has(id);
    };
    const store = this.host.store();
    if (store !== null) {
      store.gate = this.gateFn;
      for (const e of store.journal.entries) {
        const key = `${store.session}/${e.id}`;
        if (e.state === 'closed' && store.isReleased(e) && !forFolder(e) && !store.isPacked(e) && free(key)) {
          return { key, id: key, name: e.name, run: (o) => store.compress(e, o) };
        }
      }
    }
    for (const r of this.host.recovered()) {
      const key = `${r.session}/${r.id}`;
      const e = r.found.entry;
      if (e.state === 'closed' && !forFolder(e) && !isPackedFound(r) && free(key)) return { key, id: key, name: r.name, run: (o) => compressRecovered(r, o) };
    }
    for (const p of this.debug.parts()) {
      const id = `${p.key}/${p.part}`;
      if (free(p.key, id)) return { key: p.key, id, name: p.part, run: p.run };
    }
    return null;
  }
}
