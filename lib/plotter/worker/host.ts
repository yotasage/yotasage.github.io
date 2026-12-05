/**
 * The page's side of the data core (P3b2; notes-P3a.md §5): `DataHost`, with `WorkerHost` (the core in the data
 * worker, entry.ts) and `LocalHost` (the same `DataCore` on the page, for browsers without `OffscreenCanvas` and for
 * `?plotterHost=local`). Both check every reply (`checkReply`: frames must be the requested device size, an
 * `ImageBitmap` from the worker; slices no longer than asked) and drop what fails. `LocalHost` passes messages
 * without copying them, but always as a new task through a `MessageChannel`, so ordering and asynchrony are the
 * worker's. Choosing and spawning are in spawn.ts (kept apart: `import.meta` cannot load in the Node tests).
 */

import { openIdbKv, type KvStore } from '../storage/kv';
import { DataCore, type Surface } from './core';
import { PROTOCOL_VERSION, checkReply, type Reply, type ReplyExpect, type ReplyType } from './protocol';

export interface DataHost {
  readonly kind: 'worker' | 'local';
  /** Resolves with the core's `ready` (rejects after 10 s without one, or when the worker fails). */
  readonly ready: Promise<{ offscreen: boolean; fonts: number }>;
  post(msg: object, transfer?: Transferable[]): void;
  /** Listens to one reply type; returns the unsubscribe function. `error` also receives `{ code: 'broken' }`. */
  on<T extends ReplyType>(type: T, fn: (msg: Extract<Reply, { type: T }>) => void): () => void;
  /** Resolves once the core has no frame, query or job left. */
  whenIdle(): Promise<void>;
  dispose(): void;
}

export const READY_TIMEOUT_MS = 10_000;

type Listener = (msg: Reply) => void;

abstract class HostBase implements DataHost {
  abstract readonly kind: 'worker' | 'local';
  readonly ready: Promise<{ offscreen: boolean; fonts: number }>;
  protected settleReady!: (r: { offscreen: boolean; fonts: number }) => void;
  protected failReady!: (err: Error) => void;
  private readonly listeners = new Map<ReplyType, Set<Listener>>();
  private readonly frames = new Map<number, { width: number; height: number }>();
  private readonly slices = new Map<number, number>();
  private readonly minimaps = new Map<number, { width: number; height: number }>();
  private idleSeq = 0;
  private readonly idleWaits = new Map<number, () => void>();
  private readyTimer: ReturnType<typeof setTimeout> | null = null;
  /** Replies refused by `checkReply`, for the checks. */
  refused = 0;

  constructor(private readonly imageBitmap: boolean) {
    this.ready = new Promise((resolve, reject) => {
      this.settleReady = resolve;
      this.failReady = reject;
    });
    this.ready.catch(() => {});
    this.readyTimer = setTimeout(() => this.broken('no ready within 10 s'), READY_TIMEOUT_MS);
  }

  protected abstract send(msg: object, transfer: Transferable[]): void;

  post(msg: object, transfer: Transferable[] = []): void {
    const m = msg as { type?: unknown; seq?: unknown; size?: { w: number; h: number }; dpr?: number; job?: unknown; i0?: number; i1?: number };
    if (m.type === 'frame' && typeof m.seq === 'number' && m.size && typeof m.dpr === 'number') {
      this.frames.set(m.seq, { width: Math.round(m.size.w * m.dpr), height: Math.round(m.size.h * m.dpr) });
      if (this.frames.size > 64) this.frames.delete(this.frames.keys().next().value as number);
    }
    if (m.type === 'minimap' && typeof m.seq === 'number' && m.size && typeof m.dpr === 'number') {
      this.minimaps.set(m.seq, { width: Math.round(m.size.w * m.dpr), height: Math.round(m.size.h * m.dpr) });
      if (this.minimaps.size > 64) this.minimaps.delete(this.minimaps.keys().next().value as number);
    }
    if (m.type === 'slice' && typeof m.job === 'number' && typeof m.i0 === 'number' && typeof m.i1 === 'number') this.slices.set(m.job, m.i1 - m.i0);
    this.send(msg, transfer);
  }

  on<T extends ReplyType>(type: T, fn: (msg: Extract<Reply, { type: T }>) => void): () => void {
    let set = this.listeners.get(type);
    if (!set) this.listeners.set(type, (set = new Set()));
    set.add(fn as Listener);
    return () => set.delete(fn as Listener);
  }

  whenIdle(): Promise<void> {
    const seq = ++this.idleSeq;
    return new Promise((resolve) => {
      this.idleWaits.set(seq, resolve);
      this.post({ v: PROTOCOL_VERSION, type: 'idle', seq });
    });
  }

  protected receive(raw: unknown): void {
    const type = (raw as { type?: unknown } | null)?.type;
    const seq = (raw as { seq?: unknown }).seq as number;
    const job = (raw as { job?: unknown }).job as number;
    const expect: ReplyExpect = {};
    if (type === 'frame') {
      expect.device = this.frames.get(seq) ?? { width: -1, height: -1 };
      expect.imageBitmap = this.imageBitmap;
      this.frames.delete(seq);
    }
    if (type === 'minimap') {
      expect.device = this.minimaps.get(seq) ?? { width: -1, height: -1 };
      expect.imageBitmap = this.imageBitmap;
      this.minimaps.delete(seq);
    }
    if (type === 'slice') {
      expect.sliceLength = this.slices.get(job) ?? 0;
      this.slices.delete(job);
    }
    const r = checkReply(raw, expect);
    if (!r.ok) {
      if (!r.unknown) this.refused++;
      return;
    }
    const msg = r.msg as Reply;
    if (msg.type === 'ready') {
      if (this.readyTimer) clearTimeout(this.readyTimer);
      this.readyTimer = null;
      this.settleReady({ offscreen: msg.offscreen, fonts: msg.fonts });
    }
    if (msg.type === 'idle') {
      const done = this.idleWaits.get(msg.seq);
      this.idleWaits.delete(msg.seq);
      done?.();
    }
    const set = this.listeners.get(msg.type);
    if (set) for (const fn of [...set]) fn(msg);
  }

  protected broken(why: string): void {
    this.failReady(new Error(why));
    const set = this.listeners.get('error');
    const msg: Reply = { v: PROTOCOL_VERSION, type: 'error', code: 'broken', message: why };
    if (set) for (const fn of [...set]) fn(msg);
  }

  dispose(): void {
    if (this.readyTimer) clearTimeout(this.readyTimer);
    this.readyTimer = null;
    this.listeners.clear();
    for (const done of this.idleWaits.values()) done();
    this.idleWaits.clear();
  }
}

/** The core in the data worker. */
export class WorkerHost extends HostBase {
  readonly kind = 'worker' as const;

  constructor(private readonly worker: Worker) {
    super(true);
    worker.onmessage = (ev: MessageEvent) => this.receive(ev.data);
    worker.onerror = (ev: ErrorEvent) => this.broken(ev.message || 'worker error');
    worker.onmessageerror = () => this.broken('message could not be read');
  }

  protected send(msg: object, transfer: Transferable[]): void {
    this.worker.postMessage(msg, transfer);
  }

  dispose(): void {
    super.dispose();
    this.worker.terminate();
  }
}

/** A canvas surface for the page's core: an `OffscreenCanvas` when there is one, else a document canvas. */
export function pageSurface(): (width: number, height: number) => Surface {
  let canvas: OffscreenCanvas | HTMLCanvasElement | null = null;
  let ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D | null = null;
  return (width, height) => {
    if (!canvas) {
      canvas = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(width, height) : document.createElement('canvas');
      ctx = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;
    }
    canvas.width = width;
    canvas.height = height;
    const c = canvas;
    return { ctx: ctx as CanvasRenderingContext2D, frame: () => c };
  };
}

/**
 * The same `DataCore` on the page. Frames are its canvas, reused for the next frame: the presenter draws a frame
 * when it arrives. `surface` is for tests (the recording context).
 */
/** The page's next idle period (at most 500 ms away), so `LocalHost`'s chunk writes go between frames as P1b's did. */
function idlePause(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestIdleCallback === 'function') requestIdleCallback(() => resolve(), { timeout: 500 });
    else setTimeout(resolve, 0);
  });
}

export class LocalHost extends HostBase {
  readonly kind = 'local' as const;
  readonly core: DataCore;
  private readonly toCore: unknown[] = [];
  private readonly toPage: unknown[] = [];
  private readonly coreTasks: Array<() => void> = [];
  private readonly channel = new MessageChannel();

  constructor(opts: { surface?: (width: number, height: number) => Surface; fonts?: number; storage?: () => Promise<KvStore | null> } = {}) {
    super(false);
    // One channel carries the three queues' wake-ups; each message is one task, as a worker's would be.
    this.channel.port2.onmessage = (ev: MessageEvent) => {
      const which = ev.data as number;
      if (which === 0) this.core.handle(this.toCore.shift());
      else if (which === 1) this.receive(this.toPage.shift());
      else this.coreTasks.shift()?.();
    };
    this.core = new DataCore({
      post: (msg) => this.wake(this.toPage, 1, msg),
      surface: opts.surface ?? pageSurface(),
      // A canvas of its own: the main frame's canvas is the last presented frame, which a gesture moves.
      minimapSurface: opts.surface ?? pageSurface(),
      schedule: (fn) => this.wake(this.coreTasks, 2, fn),
      offscreen: false,
      storage: opts.storage ?? (() => openIdbKv()),
      pause: idlePause,
    });
    this.core.ready(opts.fonts ?? 0);
  }

  private wake<T>(queue: T[], which: number, item: T): void {
    queue.push(item);
    this.channel.port1.postMessage(which);
  }

  protected send(msg: object): void {
    this.wake(this.toCore, 0, msg);
  }

  dispose(): void {
    super.dispose();
    this.channel.port1.close();
    this.channel.port2.close();
  }
}
