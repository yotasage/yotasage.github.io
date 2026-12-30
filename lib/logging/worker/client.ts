// The page's side of a worker's LogHost (L3b of docs/log-hub/engine-steps.md): the loggers' states and values as the
// batches bring them, the logging commands, and what a restarted worker is given again (loggers with their
// destinations, the folder). The tool's own client stands around it: it owns the worker, numbers and sends the messages,
// hands over the logging part of each batch, and has the listeners. The serial monitor's (lib/serial/client.ts) does so;
// the Log hub's will. Nothing here knows of ports, sources, or when a worker is taken for stalled.

import { capturesOf } from '../capture';
import type { Dest } from '../journal';
import type { LoggerSpec } from '../logger';
import { ValueTrack } from '../valueTrack';
import type { LogBatch, LogCommand, LoggerInfo, LoggerOp, OpenLog, ReadProgress, StorageEvent } from './protocol';

export interface LogClientEnv {
  /** A number for a command that gets a reply; the owner's own commands count on the same row. */
  next(): number;
  post(cmd: LogCommand): void;
  /** Posts, and resolves with the reply's value or rejects with its error; a restart rejects what is not answered. */
  call<T = void>(cmd: LogCommand & { req: number }): Promise<T>;
  /** News of a batch, each after `loggers` and `values` hold it. */
  loggers(l: LoggerInfo[]): void;
  values(key: number, track: ValueTrack): void;
  storage(e: StorageEvent): void;
}

/** Whether a logger runs a pattern the visitor wrote, so may be what stalled the worker (D45). */
const hasRegex = (s: LoggerSpec): boolean => capturesOf(s).some((c) => c.kind === 'regex' || c.lines?.some((x) => x.regex)) || !!s.rule?.steps?.some((x) => x.regex);

export class LogClient {
  /** The loggers' states as the last batch with news of them had them. */
  loggers: LoggerInfo[] = [];
  /** Each logger's latest values and their history, by its key. */
  readonly values = new Map<number, ValueTrack>();

  private readonly specs = new Map<number, LoggerSpec>();
  private readonly dests = new Map<number, Dest>();
  private folder: FileSystemDirectoryHandle | null = null;
  private nextKey = 1;
  private readonly reads = new Map<number, (done: number, of: number) => void>();

  constructor(private readonly env: LogClientEnv) {}

  // --- what the worker tells -------------------------------------------------------------------------------------------

  /** The logging part of a batch. */
  apply(b: LogBatch): void {
    if (b.loggers) {
      this.loggers = b.loggers;
      this.env.loggers(b.loggers);
    }
    if (b.values) {
      for (const v of b.values) {
        let t = this.values.get(v.key);
        if (!t) this.values.set(v.key, (t = new ValueTrack()));
        t.push(v.time, v.columns, v.texts, v.nums, v.last, v.lastTimes);
        this.env.values(v.key, t);
      }
    }
    if (b.storage) for (const e of b.storage) this.env.storage(e);
  }

  progress(m: ReadProgress): void {
    this.reads.get(m.req)?.(m.done, m.of);
  }

  /**
   * Gives a new worker the loggers, then the folder, each once the one before is answered. A logger with a regex that
   * was running or paused is held (the `restart` pause, after `ms` without an answer), as it may have stalled the old
   * worker. Resolves with what failed to come back, and why.
   */
  async restore(ms: number): Promise<string[]> {
    const errors: string[] = [];
    const note = (what: string) => (e: Error) => errors.push(`${what}: ${e.name}: ${e.message}`);
    const was = new Map(this.loggers.map((l) => [l.key, l.state]));
    for (const [key, spec] of this.specs) {
      const st = was.get(key);
      const held = hasRegex(spec) && (st === 'running' || st === 'paused') ? ms : undefined;
      await this.env.call({ type: 'logger', req: this.env.next(), op: 'add', key, spec, held, dest: this.dests.get(key) }).catch(note(`logger ${spec.name}`));
    }
    if (this.folder) await this.env.call({ type: 'folder', req: this.env.next(), handle: this.folder }).catch(note('folder'));
    return errors;
  }

  // --- commands --------------------------------------------------------------------------------------------------------

  /** Adds a logger; resolves with its key (rejects with the SyntaxError of a bad regex or column). */
  async addLogger(spec: LoggerSpec, dest?: Dest): Promise<number> {
    const key = this.nextKey++;
    await this.env.call({ type: 'logger', req: this.env.next(), op: 'add', key, spec, dest });
    // only now: a logger the worker refused is not given to the next worker either
    this.specs.set(key, spec);
    if (dest) this.dests.set(key, dest);
    return key;
  }

  /** `reason` (a remove only, U2a, D364): `move` closes the file as moved to another port. */
  async logger(key: number, op: LoggerOp, reason?: 'move'): Promise<void> {
    await this.env.call({ type: 'logger', req: this.env.next(), op, key, ...(reason ? { reason } : {}) });
    if (op === 'remove') {
      this.specs.delete(key);
      this.dests.delete(key);
      this.values.delete(key);
    }
  }

  /** S5e1: where a logger's files go (its open file too, unless that has parts in the folder already). */
  loggerDest(key: number, dest: Dest): void {
    this.dests.set(key, dest);
    this.env.post({ type: 'loggerDest', key, dest });
  }

  /** S5e1: a journal file of this session was downloaded or saved to the folder (as `target`); false when unknown. */
  entryDone(id: string, target?: string): Promise<boolean> {
    return this.env.call<boolean>({ type: 'entry', req: this.env.next(), op: 'done', id, target });
  }

  /** S5e1: deletes a closed journal file of this session; false while it is open or unknown. */
  forgetEntry(id: string): Promise<boolean> {
    return this.env.call<boolean>({ type: 'entry', req: this.env.next(), op: 'forget', id });
  }

  /** The picked folder (the page posts it again after "Reconnect folder" with `resumeFolder`); null: the browser only. */
  async setFolder(handle: FileSystemDirectoryHandle | null): Promise<void> {
    await this.env.call({ type: 'folder', req: this.env.next(), handle });
    this.folder = handle;
  }

  resumeFolder(): Promise<void> {
    return this.env.call({ type: 'folderResume', req: this.env.next() });
  }

  /** Where the files of loggers without a destination of their own go. */
  setDest(dest: Dest): void {
    this.env.post({ type: 'dest', dest });
  }

  /** The bytes of journal file `id` written so far, while its logger goes on (`open` false: it was closed by then);
   * `progress` after every 4 MiB. */
  async readOpen(id: string, progress: (done: number, of: number) => void): Promise<OpenLog> {
    const req = this.env.next();
    this.reads.set(req, progress);
    try {
      return await this.env.call<OpenLog>({ type: 'readOpen', req, id });
    } finally {
      this.reads.delete(req);
    }
  }
}
