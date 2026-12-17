// The `stick` command (M5, D76, D78): the files on an HMC8012's USB stick (`EXT`) or in its internal memory (`INT`),
// listed and read to this computer through lib/bench/drivers/hmc8012files.ts. A read is saved byte for byte under
// the meter's own name (`-2`… on a clash) as a stored file of kind `stick` (logger `stick:<model>:<serial>`), offered
// for Download and copied to the folder like any other. Every list and read is a `stick` line in the events file.
//
// Safety (D76, D77, D80): only an HMC8012, connected, not paused for its front panel, not logged by the tool, while
// no clock set runs and no other list or read runs on it; its polling is paused first (a gap, as the front-panel
// button, without `SYST:LOC`) and resumed after; the meter's own log is asked again right before each list and read
// (hmc8012files.ts); a read only of a name the meter listed on this very link. A supply is refused before anything
// is sent (and its policy allows no file action at all). Cancel stops keeping the bytes; nothing is sent until the
// line is quiet (rule 1), then polling resumes. While a list or read runs, the console and the clocks refuse that
// meter (tools.ts, clocks.ts `blocked`), so no line waits behind a reply minutes long. X9 (D81): a meter that is not
// simulated is refused before anything is sent until `REAL_ACTIONS_ALLOWED` lists `stick-list` and `stick-read`.

import { listFiles, readFile, Refused, SizeGuess, type Memory } from '../drivers/hmc8012files';
import { STICK_LOGGER } from '../log/store';
import { realRefusal } from '../scpi/policy';
import type { ScpiSession } from '../scpi/session';
import type { LogFile } from '../../serial/logger/sink';
import type { Clocks } from './clocks';
import type { BusyView, StickFile, StickRead, StickReply } from './protocol';
import type { Inst } from './state';
import type { ToolHost } from './tools';

/** The state read again after a list or read: tries, 1 s apart, before it is left to the visitor (a problem). */
const RESUME_TRIES = 3;

interface Job {
  keep: boolean;
  cancelled: boolean;
  /** A read's wait: Cancel marks it `cancelling` (the page then says it waits for the meter to finish sending). */
  wait?: BusyView;
}

const text = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** `A0.CSV` → `A0-2.CSV` for the second one. */
export function clashName(name: string, n: number): string {
  if (n <= 1) return name;
  const dot = name.lastIndexOf('.');
  return dot < 0 ? `${name}-${n}` : `${name.slice(0, dot)}-${n}${name.slice(dot)}`;
}

export class StickFiles {
  /** The last list of each meter's memory (`<key>|EXT`), on the link it was made on. */
  private readonly listed = new Map<string, { session: ScpiSession; files: StickFile[] }>();
  private readonly jobs = new Map<string, Job>();
  private stopped = false;
  /** X9 (review 4 finding 2): a saved file, kept in the browser while it was read, goes to the folder (tools.ts). */
  toFolder: (id: string) => void = () => {};

  constructor(
    private readonly host: ToolHost,
    private readonly clocks: Clocks,
  ) {}

  /** A list or read runs on the instrument. */
  busy(key: string): boolean {
    return this.jobs.has(key);
  }

  /** M6b (BL537): an instrument whose files are listed or read, or null. */
  first(): string | null {
    for (const k of this.jobs.keys()) return k;
    return null;
  }

  /** At shutdown: nothing more is kept or resumed. */
  end(): void {
    this.stopped = true;
    for (const j of this.jobs.values()) {
      j.keep = false;
      j.cancelled = true;
    }
  }

  /** `stick { key, action, where, name }`. Refusals reject with the reason (nothing about the files was sent). */
  async run(key: string, action: unknown, where: unknown, name: unknown): Promise<StickReply> {
    if (action === 'cancel') {
      const j = this.jobs.get(key);
      if (j === undefined) throw new Error('No file of it is being read.');
      j.keep = false;
      j.cancelled = true;
      if (j.wait !== undefined) {
        j.wait.cancelling = true;
        this.host.touch();
      }
      return { key, where: where === 'INT' ? 'INT' : 'EXT' };
    }
    if (action !== 'list' && action !== 'read') throw new Error('Say list, read or cancel.');
    if (where !== 'EXT' && where !== 'INT') throw new Error('Say EXT (its USB stick) or INT (its internal memory).');
    const i = this.host.insts.get(key);
    const why = this.usable(i);
    if (why !== '') throw new Error(why);
    // X9 (D81): not on a real meter until the owner's first test; nothing is sent.
    const locked = realRefusal(action === 'list' ? 'stick-list' : 'stick-read', i!.simulated, this.host.realAllowed);
    if (locked !== null) throw new Error(locked);
    if (action === 'list') return this.list(i!, where);
    const listed = this.listed.get(`${key}|${where}`);
    const file = typeof name === 'string' && listed !== undefined && listed.session === i!.session ? listed.files.find((f) => f.name === name) : undefined;
    if (file === undefined) throw new Error(`The meter did not list "${String(name)}" in its ${where === 'EXT' ? 'USB stick' : 'internal memory'} on this connection: list its files again first.`);
    if (this.host.store() === null) throw new Error('The storage is not open yet.');
    return this.read(i!, where, file);
  }

  // --- inside ---------------------------------------------------------------------------------------------------

  /** Why its files are not touched now ('' when they may be). */
  private usable(i: Inst | undefined, own = false): string {
    if (i === undefined) return 'No such instrument.';
    if (i.identity.driver === 'hmc8042') {
      return 'A supply’s files are not read by this version: a file query while a supply logged froze its USB until a power cycle. Read its stick on a computer, or put it in a meter.';
    }
    if (i.identity.driver !== 'hmc8012') return 'This version reads the files of an HMC8012 only.';
    if (i.status === 'paused' || i.paused) return 'It is paused for its front panel: let the tool read it again first.';
    if (i.status !== 'connected' || i.session === null || !i.session.open || i.meterDrv === null) return 'It is not connected.';
    if (i.logging) return 'The tool is logging this meter: stop its log first (its rows would stop for as long as the file takes).';
    if (!own && this.jobs.has(i.key)) return 'Its files are being listed or read already: wait for that, or cancel it.';
    if (this.clocks.busy) return 'The clocks are being set: list or read the files when that is done.';
    return '';
  }

  /** Pauses its polling, runs `work`, resumes polling (unless the visitor paused it for the panel meanwhile). */
  private async paused<T>(i: Inst, job: Job, work: (session: ScpiSession) => Promise<T>): Promise<T> {
    const host = this.host;
    const session = i.session!;
    const drv = i.meterDrv!;
    this.jobs.set(i.key, job);
    try {
      await this.clocks.idle(i.key);
      const why = i.session !== session ? 'It is not connected.' : this.usable(i, true);
      if (why !== '') throw new Error(why);
      await drv.pause('stick');
      try {
        return await work(session);
      } finally {
        for (let k = 1; k <= RESUME_TRIES; k++) {
          if (this.stopped || i.session !== session || !session.open || i.paused || i.meterDrv !== drv) break;
          try {
            await drv.resume();
            break;
          } catch (e) {
            if (k === RESUME_TRIES) host.problem(`${i.key}: reading resumed not after its files were read (${text(e)}). Use Pause reading and Resume on its card.`);
            else await new Promise<void>((r) => host.clock.timer(1000, r));
          }
        }
      }
    } finally {
      this.jobs.delete(i.key);
    }
  }

  private async list(i: Inst, where: Memory): Promise<StickReply> {
    const host = this.host;
    const busy = host.begin('stick-list', i.key, 0);
    const t0 = host.clock.now();
    try {
      const files = await this.paused(i, { keep: true, cancelled: false }, (session) =>
        listFiles(session, where, (done, total) => {
          busy.done = done;
          busy.total = total;
          host.touch();
        }).then((files) => {
          this.listed.set(`${i.key}|${where}`, { session, files });
          return files;
        }),
      );
      host.events().line(host.clock.now(), i.key, 'stick', `action=list; where=${where}; files=${files.length}; ms=${(host.clock.now() - t0).toFixed(0)}`);
      return { key: i.key, where, files, t: host.wall(host.clock.now()) };
    } catch (e) {
      if (e instanceof Refused || (e as { code?: string }).code !== undefined) {
        host.events().line(host.clock.now(), i.key, 'stick', `action=list; where=${where}; result=${e instanceof Refused ? 'refused' : 'failed'}; reason=${text(e)}`);
      }
      throw e;
    } finally {
      host.end(busy);
    }
  }

  private async read(i: Inst, where: Memory, f: StickFile): Promise<StickReply> {
    const host = this.host;
    const store = host.store()!;
    const job: Job = { keep: true, cancelled: false };
    const guess = new SizeGuess(f.rows, where);
    const busy = host.begin('stick', i.key, guess.total);
    job.wait = busy;
    const taken = new Set([...store.list(), ...host.recovered()].map((x) => x.name.toUpperCase()));
    let n = 1;
    while (taken.has(clashName(f.name, n).toUpperCase())) n++;
    const target = clashName(f.name, n);
    const logger = `${STICK_LOGGER}${i.identity.model}:${i.identity.serial}`;
    let file: LogFile | null = null;
    // X9 (review 4 finding 2): the file is written in the browser only and goes to the folder once whole, so a
    // cancelled or failed read leaves no part of it there (a live copy's join raced the file's removal).
    const folder = store.toFolder;
    let flushed = 0;
    const out: StickRead = { name: f.name, result: 'failed', reason: '', file: null, bytes: 0, rows: 0, ms: 0, rate: 0 };
    try {
      const r = await this.paused(i, job, (session) =>
        readFile(session, where, f.name, f.rows, (bytes, t) => {
          guess.add(bytes);
          busy.done = guess.bytes;
          busy.total = guess.total;
          host.touch();
          if (!job.keep) return;
          if (file === null) file = store.create(target, logger, /\.CSV$/i.test(target) ? 'csv' : 'text', t, true);
          let lf = 0;
          for (let k = 0; k < bytes.length; k++) if (bytes[k] === 10) lf++;
          file.records += lf;
          store.write(file, bytes);
          if (file.bytes - flushed >= 4 << 20) {
            flushed = file.bytes;
            store.flush();
          }
        }),
      );
      out.bytes = r.bytes;
      out.ms = Math.round(r.tLast - r.tSent);
      out.rate = r.tLast > r.tFirst ? Math.round((r.bytes * 1000) / (r.tLast - r.tFirst)) : 0;
      if (job.cancelled) out.result = 'cancelled';
      else if (!r.quiet) out.reason = `The meter was still sending after ${Math.round((r.tLast - r.tSent) / 1000)} s: the file was not kept.`;
      else if (file !== null) {
        const kept: LogFile = file;
        out.rows = kept.records;
        store.close(kept);
        store.flush();
        const e = store.entry(kept);
        await store.released(e);
        out.result = 'saved';
        out.file = { session: store.session, id: e.id, name: target };
        if (folder) this.toFolder(e.id);
      }
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (e instanceof Refused || code === 'refused') {
        host.events().line(host.clock.now(), i.key, 'stick', `action=read; where=${where}; name=${f.name}; result=refused; reason=${text(e)}`);
        throw e;
      }
      // A plain error is a refusal before anything was sent (the state changed while it waited).
      if (code === undefined) throw e;
      out.result = job.cancelled ? 'cancelled' : 'failed';
      out.reason = text(e);
    } finally {
      if (out.result !== 'saved' && file !== null) {
        // Half of a file is not kept: it would say less than it seems to (D61).
        const half: LogFile = file;
        const e = store.entry(half);
        if (e.state === 'open') store.close(half);
        store.flush();
        await store.released(e).then(() => store.remove(e)).catch(() => false);
      }
      host.end(busy);
    }
    const parts = [`action=read`, `where=${where}`, `name=${f.name}`, `result=${out.result}`, `bytes=${out.bytes}`];
    if (out.file !== null) parts.push(`saved_as=${out.file.name}`, `rows=${out.rows}`);
    if (out.ms > 0) parts.push(`ms=${out.ms}`, `rate_bps=${out.rate}`);
    if (out.reason !== '') parts.push(`reason=${out.reason}`);
    host.events().line(host.clock.now(), i.key, 'stick', parts.join('; '));
    return { key: i.key, where, read: out };
  }
}
