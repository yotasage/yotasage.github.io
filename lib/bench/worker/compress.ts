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
//
// L3, "Compress while logging" (`compress { live }`, off by default): every `LIVE_BATCH_MS` (5 min) each data and
// events file being written (store.ts `livePackable`) has what was written since its last batch compressed once into
// a gzip member of its own (`BenchStore.batch`; the last minutes stay plain until the next batch), and the debug log
// being written closes its part (`BenchDebug.roll`), which is then compressed as every closed part is. A file closed
// with members has its plain rest made the last member (`BenchStore.compress`), with or without "Compress finished
// files". Batches come before finished files in the queue (one compress at a time, as before).
//
// BL558: what is compressed is set per file type (log/compressPolicy.ts, `compress { policy }`): a type `plain` is
// left as it is, `finished` is compressed once finished (as BL552 did for every type), `live` also in batches while
// it is written (data and events files, the debug log's parts). Without a policy (older pages, tests) `on` and `live`
// map to one (`policyFromOld`). The folder copy's half of the policy is read by folder.ts through `folderGz`.

import type { Clock } from '../clock';
import type { PackOptions, Packed } from '../log/gzip';
import { anyLive, anyPacked, packsFinished, packsLive, policyFromOld, type CompressKind, type CompressPolicy } from '../log/compressPolicy';
import { compressRecovered, entryKind, forFolder, hasMembers, isPackedFound, livePackable, type BenchStore, type RecoveredFile } from '../log/store';
import type { BenchDebug } from './debuglog';

/** A file given out plain is not compressed for this long after. */
export const HOLD_MS = 5 * 60_000;
/** While on, how often finished files are looked for besides the snapshots. */
export const SWEEP_MS = 60_000;
/** L3: how often a file being written has a batch compressed while "Compress while logging" is on (the one place). */
export const LIVE_BATCH_MS = 5 * 60_000;
/** L3: the shortest batch period the page may ask for (the harness's hook; visitors always get `LIVE_BATCH_MS`). */
export const LIVE_BATCH_MIN_MS = 1000;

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
  /** BL558: per file type; every type plain until the page sends its setting. */
  private policy: CompressPolicy = policyFromOld(false, false);
  private live = false;
  private batchMs = LIVE_BATCH_MS;
  private cancelLive: (() => void) | null = null;
  /** L3: the open files whose batch is due (`<session>/<id>`), set at each tick of the live timer. */
  private readonly due = new Set<string>();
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
    return anyPacked(this.policy);
  }

  /** BL558: the policy in force (the page's, `DEFAULT_POLICY` shape). */
  get current(): CompressPolicy {
    return this.policy;
  }

  /** BL558: whether a file of type `k` is compressed in the folder (folder.ts). */
  folderGz(k: CompressKind): boolean {
    return this.policy[k].folder === 'gz';
  }

  /** L3: whether "Compress while logging" is on, and its batch period. */
  get liveOn(): boolean {
    return this.live;
  }

  get batchPeriod(): number {
    return this.batchMs;
  }

  /** BL558: the page's policy per file type (`policy`), or without one BL552's "Compress finished files" (`on`) and
   * L3's "Compress while logging" (`live`); batches every `batchMs` (default and for visitors `LIVE_BATCH_MS`). A type
   * turned plain: nothing new starts on it (one running ends; files stay as they are). */
  set(on: boolean, live = false, batchMs = LIVE_BATCH_MS, policy?: CompressPolicy): void {
    this.policy = policy ?? policyFromOld(on, live);
    live = anyLive(this.policy);
    const ms = Math.max(LIVE_BATCH_MIN_MS, Number.isFinite(batchMs) ? batchMs : LIVE_BATCH_MS);
    if (!live || this.ended || ms !== this.batchMs) {
      this.cancelLive?.();
      this.cancelLive = null;
      this.due.clear();
    }
    this.live = live && !this.ended;
    this.batchMs = ms;
    if (this.live && this.cancelLive === null) this.tick();
    if (!this.enabled || this.ended) {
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
    if (!this.enabled || this.ended || this.running !== null) return;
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
    this.cancelLive?.();
    this.cancelLive = null;
    this.cancelSweep?.();
    this.cancelSweep = null;
    await this.idle();
  }

  /** L3: every `batchMs` while live: each file being written is due for a batch, the debug log's part closes. */
  private tick(): void {
    this.cancelLive = this.host.clock.timer(this.batchMs, () => {
      this.cancelLive = null;
      if (!this.live || this.ended) return;
      this.tick();
      const store = this.host.store();
      if (store !== null) for (const e of store.journal.entries) if (this.liveFor(e)) this.due.add(`${store.session}/${e.id}`);
      if (packsLive(this.policy, 'debug')) this.debug.roll();
      this.kick();
    });
  }

  private sweep(): void {
    this.cancelSweep = this.host.clock.timer(SWEEP_MS, () => {
      this.cancelSweep = null;
      if (!this.enabled || this.ended) return;
      this.sweep();
      this.kick();
    });
  }

  /** L3 and BL558: a file being written whose type is compressed while written. */
  private liveFor(e: Parameters<typeof livePackable>[0]): boolean {
    return livePackable(e) && packsLive(this.policy, entryKind(e));
  }

  private async run(job: Job): Promise<void> {
    const clock = this.host.clock;
    try {
      const p = await job.run({ ...this.options, now: () => clock.now() });
      if (p.plain > 0 || p.stored > 0) this.done.push({ ...p, name: job.name });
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
      // L3: due batches first (a file being written has no reader: Download waits for its close).
      for (const e of store.journal.entries) {
        const key = `${store.session}/${e.id}`;
        if (!this.due.has(key)) continue;
        this.due.delete(key);
        if (this.live && this.liveFor(e) && !this.failed.has(key)) return { key, id: key, name: e.name, run: async (o) => (await store.batch(e, o)) ?? { plain: 0, stored: 0, ms: 0 } };
      }
      for (const e of store.journal.entries) {
        const key = `${store.session}/${e.id}`;
        if (e.state === 'closed' && store.isReleased(e) && !forFolder(e) && !store.isPacked(e) && (packsFinished(this.policy, entryKind(e)) || hasMembers(e)) && free(key)) {
          return { key, id: key, name: e.name, run: (o) => store.compress(e, o) };
        }
      }
    }
    for (const r of this.host.recovered()) {
      const key = `${r.session}/${r.id}`;
      const e = r.found.entry;
      if (e.state === 'closed' && packsFinished(this.policy, r.kind) && !forFolder(e) && !isPackedFound(r) && free(key)) return { key, id: key, name: r.name, run: (o) => compressRecovered(r, o) };
    }
    for (const p of packsFinished(this.policy, 'debug') ? this.debug.parts() : []) {
      const id = `${p.key}/${p.part}`;
      if (free(p.key, id)) return { key: p.key, id, name: p.part, run: p.run };
    }
    return null;
  }
}
