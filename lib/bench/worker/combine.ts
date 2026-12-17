// M3 (D20, D73, D78): `combine { files, rateMs }`, the combined file. The worker finds each file named (a finished
// file of this session, or one found on load), refuses what cannot be combined with the reason, and streams them
// through `combineFiles` (lib/bench/log/combine.ts) into a new file of this session, `Combined_<date>_<time>.csv`
// (kind `combined`), which goes to the folder once whole while one is set (K2; X9: never a part of it). One at a time; a `combine` wait
// counts the input rows read. Reached from `BenchTools.run` by one `case`.

import type { Clock } from '../clock';
import { combineFiles, combineRateRefusal, COMBINE_MAX_FILES, type CombineOptions, type CombineSource } from '../log/combine';
import { combinedName, dataKind, isCombinedName, parseDataName } from '../log/names';
import { recoveredBlob, type BenchStore, type RecoveredFile } from '../log/store';
import { localFields, offsetText, type TimeZone } from '../../serial/logger/format';
import type { BusyView, CombineReply } from './protocol';

export interface CombineHost {
  readonly clock: Clock;
  store(): BenchStore | null;
  recovered(): RecoveredFile[];
  /** The visitor's name for an instrument key ('' none). */
  nickname(key: string): string;
  wall(t: number): number;
  begin(what: BusyView['what'], key: string | null, total: number): BusyView;
  end(b: BusyView): void;
  touch(): void;
  /** X9 (review 4 finding 2): a finished combined file goes to the folder (made while one was set). */
  toFolder?(id: string): void;
}

/** Why a file of this name cannot be combined ('' when it can, by its name). */
export function combineNameRefusal(name: string): string {
  if (isCombinedName(name)) return `${name} is a combined file already: pick the instruments' own data files.`;
  const kind = dataKind(name);
  if (kind === null) return `${name} is not a data file of an instrument (an events file is not combined).`;
  if (kind.avgS > 0) return `${name} holds the mean over each ${kind.avgS} s: a combined file takes every reading; pick the instrument's file of every reading.`;
  const p = parseDataName(name);
  if (p === null || (p.model !== 'HMC8012' && !/^HMC804[123]$/.test(p.model))) return `${name} is not of an HMC8012 or HMC804x.`;
  return '';
}

export class Combiner {
  private running: Promise<unknown> | null = null;
  private stopping = false;
  /** BL538: the visitor cancelled the one being made. */
  private cancelled = false;
  /** The unit tests' slices (`sliceMs`, `pause`); the defaults otherwise. */
  slicing: Pick<CombineOptions, 'sliceMs' | 'pause'> = {};

  constructor(private readonly host: CombineHost) {}

  /** Waits for a combined file being made to stop (at shutdown: it is dropped). */
  async end(): Promise<void> {
    this.stopping = true;
    const r = this.running;
    if (r !== null) await r.catch(() => undefined);
  }

  async run(files: unknown, rateMs: unknown): Promise<CombineReply> {
    if (this.running !== null) throw new Error('A combined file is being made: wait for it to finish.');
    this.cancelled = false;
    const p = this.make(files, rateMs);
    this.running = p;
    try {
      return await p;
    } finally {
      this.running = null;
    }
  }

  /** BL538: the one being made stops at its next slice; its half-made file is deleted (as a failed one is) and its
   * `run` rejects with "Cancelled.". Nothing being made: nothing happens. */
  cancel(): void {
    if (this.running !== null) this.cancelled = true;
  }

  private async make(files: unknown, rateMs: unknown): Promise<CombineReply> {
    const host = this.host;
    const store = host.store();
    if (store === null) throw new Error('The storage is not open yet.');
    const why = combineRateRefusal(rateMs);
    if (why !== '') throw new Error(why);
    if (!Array.isArray(files) || files.length === 0) throw new Error('Pick at least one data file.');
    if (files.length > COMBINE_MAX_FILES) throw new Error(`At most ${COMBINE_MAX_FILES} files go into one combined file.`);
    // Every file is checked before any is read.
    const seen = new Set<string>();
    const picks: { name: string; rows: number; key: string; blob: () => Promise<Blob> }[] = [];
    const recovered = host.recovered();
    for (const f of files as unknown[]) {
      const ref = f as { session?: unknown; id?: unknown } | null;
      const session = typeof ref?.session === 'string' ? ref.session : '';
      const id = typeof ref?.id === 'string' ? ref.id : '';
      const at = `${session}/${id}`;
      if (seen.has(at)) throw new Error('A file is picked twice.');
      seen.add(at);
      if (session === store.session) {
        const e = store.find(id);
        if (e === undefined) throw new Error('No such file.');
        const no = combineNameRefusal(e.name);
        if (no !== '') throw new Error(no);
        if (e.state === 'open') throw new Error(`${e.name} is still being written: stop its log first.`);
        const p = parseDataName(e.name);
        picks.push({ name: e.name, rows: e.records, key: p ? `${p.model}:${p.serial}` : '', blob: async () => {
          await store.released(e);
          return store.blob(e);
        } });
        continue;
      }
      const r = recovered.find((x) => x.session === session && x.id === id);
      if (r === undefined) throw new Error('No such file.');
      const no = combineNameRefusal(r.name);
      if (no !== '') throw new Error(no);
      picks.push({ name: r.name, rows: r.rows, key: `${r.model}:${r.serial}`, blob: () => recoveredBlob(r) });
    }
    let total = 0;
    for (const p of picks) total += p.rows;
    const busy = host.begin('combine', null, total);
    const t0 = host.clock.now();
    const zone: TimeZone = store.time.zone;
    const local = localFields(host.wall(t0), zone);
    const taken = new Set([...store.list(), ...recovered].map((f) => f.name));
    let k = 1;
    while (taken.has(combinedName(local, k))) k++;
    const name = combinedName(local, k);
    // X9 (review 4 finding 2): written in the browser only, to the folder once whole (a stopped or failed one leaves
    // no part there).
    const folder = store.toFolder;
    const file = store.create(name, 'combined', 'csv', t0, true);
    let ok = false;
    try {
      const sources: CombineSource[] = [];
      for (const p of picks) sources.push({ name: p.name, rows: p.rows, nickname: host.nickname(p.key), blob: await p.blob() });
      if (this.cancelled) throw new Error('Cancelled.');
      const iso = local.toISOString();
      const made = `${iso.slice(0, 10)} ${iso.slice(11, 19)} UTC${offsetText(zone.offset(host.wall(t0)))}`;
      let flushed = 0;
      let written = 0;
      const res = await combineFiles(sources, {
        rateMs: rateMs as number,
        zone,
        made,
        write: (bytes, rows) => {
          file.records += rows;
          store.write(file, bytes);
          written += bytes.length;
          if (written - flushed >= 4 << 20) {
            flushed = written;
            store.flush();
          }
        },
        progress: (done, all) => {
          busy.done = done > all ? all : done;
          busy.total = all;
          host.touch();
        },
        stopped: () => this.stopping || this.cancelled,
        ...this.slicing,
      });
      store.close(file);
      store.flush();
      const e = store.entry(file);
      await store.released(e);
      ok = true;
      if (folder) host.toFolder?.(e.id);
      return { session: store.session, id: e.id, name, rows: res.rows, columns: res.columns, bytes: res.bytes, inputRows: res.inputRows, skipped: res.skipped, first: res.first, last: res.last };
    } catch (err) {
      throw this.cancelled ? new Error('Cancelled.') : err;
    } finally {
      if (!ok) {
        // A combined file that failed or was stopped is not kept: half of one would say less than it seems to.
        const e = store.entry(file);
        if (e.state === 'open') store.close(file);
        store.flush();
        await store.released(e).then(() => store.remove(e)).catch(() => false);
      }
      host.end(busy);
    }
  }
}
