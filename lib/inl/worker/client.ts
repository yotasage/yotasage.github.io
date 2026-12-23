/**
 * The page's client of the analysis core (L5): requests with ids, progress, cancel, bytes transferred, replies checked
 * (`checkReply`, security.md S4; `refused` counts the dropped), and the tool's waits. The host is the worker
 * (`workerHost`, spawned by spawn.ts) or the page's fallback (local.ts); both speak the same protocol.
 *
 * Waits: while a request runs, its current stage is a wait in the registry given (lib/inl/waits.ts `inlWaits`), with
 * `WaitWhat.kind` the stage (`read`, `group`, `select`, `steps`, `levels`, `clock` for the pairs stage's clock vote
 * (progress in `edges`), `pairs`, `linearity`; words in
 * lib/ui/i18n/inl.ts `inl.wait.<kind>`), `name` the log (for a pair `name` P and `ref` N, for a read the file), the
 * request's share done (so the time left is the request's) and what the stage counted. A stage's wait starts when the
 * request started, so the registry shows it at once once the request has run `SHOW_AFTER_MS`; cancelling it from the
 * status line cancels the request.
 *
 * Results: an `analyse` reply holds each stage result once per key; the client keeps the values of the last reply and
 * fills in those the core sent as `value: null` (serve.ts `dedupe`), so the page always gets every value.
 */

import type { WaitCount, WaitHandle, WaitRegistry } from '../../waits/registry';
import type { AdcPayload, AdcRequestSettings } from '../adc/analyse';
import type { TimeCorrections } from '../timeCorrection';
import {
  checkReply, PROTOCOL_VERSION, type AnalysePayload, type FileInput, type FixtureRequestName, type GroupEdit, type InlSettingsV1, type Keyed, type LogsPayload,
  type SettlingPayload, type OverviewLaneSpec, type OverviewPayload, type ProgressReply, type Reply, type Request,
} from './protocol';

/** Where requests go: the worker or the page's own core. */
export interface InlHost {
  readonly kind: 'worker' | 'page';
  post(msg: Request, transfer: Transferable[]): void;
  /** Sets the one listener of the host's messages. */
  listen(fn: (data: unknown) => void): void;
  dispose(): void;
}

/** The worker as a host: `error` and `messageerror` end every request with `error { failed }`. */
export function workerHost(worker: Worker): InlHost {
  let fn: ((data: unknown) => void) | null = null;
  worker.onmessage = (ev) => fn?.(ev.data);
  const broken = (why: string) => () => fn?.({ v: PROTOCOL_VERSION, type: 'broken', why });
  worker.onerror = broken('The worker stopped with an error.');
  worker.onmessageerror = broken('A message from the worker could not be read.');
  return {
    kind: 'worker',
    post: (msg, transfer) => worker.postMessage(msg, transfer),
    listen: (f) => {
      fn = f;
    },
    dispose: () => worker.terminate(),
  };
}

/** The request was cancelled. */
export class InlCancelledError extends Error {
  constructor() {
    super('Cancelled.');
    this.name = 'InlCancelledError';
  }
}

/** The core could not carry out the request. */
export class InlRequestError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = 'InlRequestError';
  }
}

export interface InlJob<T> {
  readonly id: number;
  readonly result: Promise<T>;
  cancel(): void;
}

export interface JobOptions {
  onProgress?(p: ProgressReply): void;
}

interface Pending {
  resolve(v: unknown): void;
  reject(e: Error): void;
  type: Request['type'];
  startedAt: number;
  onProgress?: (p: ProgressReply) => void;
  wait: WaitHandle | null;
  where: string;
  cancel: () => void;
}

const COUNT_UNIT: Record<ProgressReply['unit'], WaitCount['unit']> = { bytes: 'bytes', readings: 'samples', visits: 'items', items: 'items', edges: 'items' };

export class InlClient {
  /** Replies that failed `checkReply` and were dropped. */
  refused = 0;
  readonly ready: Promise<void>;
  private seq = 0;
  private readonly pending = new Map<number, Pending>();
  private readonly store = new Map<string, unknown>();
  private readonly names = new Map<string, string>();
  private readyResolve!: () => void;
  private readyReject!: (e: Error) => void;
  private disposed = false;

  constructor(readonly host: InlHost, private readonly opts: { waits?: WaitRegistry; now?: () => number } = {}) {
    this.ready = new Promise<void>((resolve, reject) => {
      this.readyResolve = resolve;
      this.readyReject = reject;
    });
    host.listen((data) => this.receive(data));
  }

  get kind(): InlHost['kind'] {
    return this.host.kind;
  }

  /** Reads files in the core (a `File` is cloned, bytes are transferred: the caller's buffer is handed over). */
  open(files: ReadonlyArray<File | FileInput>, o: JobOptions = {}, times?: TimeCorrections): InlJob<LogsPayload> {
    const list: FileInput[] = [];
    const transfer: Transferable[] = [];
    for (const f of files) {
      if (isFileInput(f)) {
        list.push({ name: f.name, data: f.data, lastModified: f.lastModified });
        if (f.data instanceof ArrayBuffer) transfer.push(f.data);
        else if (f.data instanceof Uint8Array && f.data.byteOffset === 0 && f.data.byteLength === f.data.buffer.byteLength && f.data.buffer instanceof ArrayBuffer) transfer.push(f.data.buffer);
      } else list.push({ name: f.name, data: f, lastModified: Number.isFinite(f.lastModified) ? f.lastModified : null });
    }
    return this.request<LogsPayload>({ v: 1, id: 0, type: 'open', files: list, ...(times ? { times: { ...times } } : {}) }, o, transfer);
  }

  /** Replaces the grouping edits and (K27a, when given) the typed time corrections. */
  group(edits: GroupEdit[], times?: TimeCorrections): InlJob<LogsPayload> {
    return this.request<LogsPayload>({ v: 1, id: 0, type: 'group', edits, ...(times ? { times: { ...times } } : {}) }, {});
  }

  /** Drops parts (null: all). */
  close(parts: string[] | null): InlJob<LogsPayload> {
    return this.request<LogsPayload>({ v: 1, id: 0, type: 'close', parts }, {});
  }

  /** Runs the stages whose settings changed; every value filled in. */
  analyse(settings: InlSettingsV1, o: JobOptions = {}): InlJob<AnalysePayload> {
    return this.request<AnalysePayload>({ v: 1, id: 0, type: 'analyse', settings }, o);
  }

  /** L6b: min/max per column of logs over a span on the reference clock (answered at once, no wait shown). */
  overview(fromMs: number, toMs: number, width: number, lanes: OverviewLaneSpec[]): InlJob<OverviewPayload> {
    return this.request<OverviewPayload>({ v: 1, id: 0, type: 'overview', fromMs, toMs, width, lanes }, {});
  }

  /** L11a: an ADC test of one log (code density, or stepped with a linked code log); queued like `analyse`. */
  adc(log: string, settings: AdcRequestSettings): InlJob<AdcPayload> {
    return this.request<AdcPayload>({ v: 1, id: 0, type: 'adc', log, settings }, {});
  }

  /** K27a (BL591): one visit's own settling, of the steps result under `key` (refused when the core has analysed since). */
  settling(log: string, key: string, visit: number): InlJob<SettlingPayload> {
    return this.request<SettlingPayload>({ v: 1, id: 0, type: 'settling', log, key, visit }, {});
  }

  /** L6b: a synthetic fixture log (the harness's 10M log for B-PAN). */
  fixture(name: FixtureRequestName): InlJob<LogsPayload> {
    return this.request<LogsPayload>({ v: 1, id: 0, type: 'fixture', name }, {});
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const p of this.pending.values()) {
      p.wait?.end();
      p.reject(new InlCancelledError());
    }
    this.pending.clear();
    this.host.dispose();
  }

  private request<T>(msg: Request, o: JobOptions, transfer: Transferable[] = []): InlJob<T> {
    const id = ++this.seq;
    const m = { ...msg, id } as Request;
    let cancel = () => {};
    const result = new Promise<T>((resolve, reject) => {
      if (this.disposed) {
        reject(new InlCancelledError());
        return;
      }
      cancel = () => {
        if (this.pending.has(id)) this.host.post({ v: 1, id: ++this.seq, type: 'cancel', target: id }, []);
      };
      this.pending.set(id, {
        resolve: resolve as (v: unknown) => void, reject, type: m.type, startedAt: this.now(), onProgress: o.onProgress, wait: null, where: '', cancel,
      });
      this.host.post(m, transfer);
    });
    return { id, result, cancel: () => cancel() };
  }

  private now(): number {
    return this.opts.now ? this.opts.now() : performance.now();
  }

  private receive(data: unknown): void {
    if (data && typeof data === 'object' && (data as { type?: unknown }).type === 'broken') {
      const why = String((data as { why?: unknown }).why ?? 'The worker stopped.');
      this.readyReject(new InlRequestError('failed', why));
      for (const [id, p] of this.pending) this.finish(id, p, new InlRequestError('failed', why));
      return;
    }
    const c = checkReply(data);
    if (c.ok === false) {
      this.refused++;
      if (c.id !== null) {
        const p = this.pending.get(c.id);
        if (p) this.finish(c.id, p, new InlRequestError('malformed', `A reply was refused: ${c.why}`));
      }
      return;
    }
    const r: Reply = c.msg;
    if (r.type === 'ready') {
      this.readyResolve();
      return;
    }
    const p = this.pending.get(r.id);
    if (r.type === 'error' && r.id === -1) return;
    if (!p) return;
    switch (r.type) {
      case 'progress':
        this.progress(p, r);
        return;
      case 'cancelled':
        this.finish(r.id, p, new InlCancelledError());
        return;
      case 'error':
        this.finish(r.id, p, new InlRequestError(r.code, r.detail));
        return;
      case 'result':
        if (r.stage === 'overview' || r.stage === 'adc' || r.stage === 'settling') this.finish(r.id, p, null, r.payload);
        else if (r.stage === 'analyse') {
          const filled = this.fill(r.payload);
          if (typeof filled === 'string') this.finish(r.id, p, new InlRequestError('malformed', filled));
          else this.finish(r.id, p, null, filled);
        } else {
          for (const l of r.payload.logs) this.names.set(l.id, l.name);
          this.finish(r.id, p, null, r.payload);
        }
        return;
      default:
    }
  }

  private progress(p: Pending, r: ProgressReply): void {
    p.onProgress?.(r);
    const waits = this.opts.waits;
    if (!waits) return;
    const where = `${r.stage}\u0000${r.log}\u0000${r.unit}`;
    if (where !== p.where || !p.wait) {
      p.wait?.end();
      p.where = where;
      const [a, b] = (r.log ?? '').split('\u0000');
      const what = r.stage === 'read'
        ? { kind: 'read', name: a, bytes: r.of }
        : b !== undefined ? { kind: r.unit === 'edges' ? 'clock' : r.stage, name: this.names.get(a) ?? a, ref: this.names.get(b) ?? b } : { kind: r.stage, name: this.names.get(a) ?? a };
      p.wait = waits.begin(what, { cancel: p.cancel, startedAt: p.startedAt });
    }
    p.wait.progress(r.share, { n: r.done, of: r.of, unit: COUNT_UNIT[r.unit] });
  }

  private finish(id: number, p: Pending, error: Error | null, value?: unknown): void {
    this.pending.delete(id);
    p.wait?.end();
    if (error) p.reject(error);
    else p.resolve(value);
  }

  /** Fills in the values sent as null from the last reply's, and keeps this reply's values for the next. */
  private fill(payload: AnalysePayload): AnalysePayload | string {
    const next = new Map<string, unknown>();
    let missing: string | null = null;
    const f = <T>(x: Keyed<T>): Keyed<T> => {
      const value = x.value ?? (this.store.get(x.key) as T | undefined) ?? null;
      if (value === null) missing ??= x.key;
      next.set(x.key, value);
      return { key: x.key, value };
    };
    const out: AnalysePayload = {
      logs: payload.logs.map((l) => ({ ...l, mask: f(l.mask), steps: f(l.steps), levels: f(l.levels), linearity: f(l.linearity) })),
      pairs: payload.pairs.map((q) => ({ ...q, pair: f(q.pair), linearity: f(q.linearity) })),
      ...(payload.leftOut ? { leftOut: payload.leftOut } : {}),
      stats: payload.stats,
    };
    if (missing) return `The result ${missing} was not sent and is not held.`;
    this.store.clear();
    for (const [k, v] of next) this.store.set(k, v);
    return out;
  }
}

function isFileInput(f: File | FileInput): f is FileInput {
  return typeof (f as FileInput).data !== 'undefined' && 'name' in f;
}
