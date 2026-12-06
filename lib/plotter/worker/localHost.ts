/**
 * `LocalHost` (P3b2; split from host.ts in P5): the same `DataCore` on the page, for browsers without
 * `OffscreenCanvas` and for `?plotterHost=local`. It passes messages without copying them, but always as a new task
 * through a `MessageChannel`, so ordering and asynchrony are the worker's. spawn.ts loads this file with
 * `await import` only when the fallback is chosen, so the core, its readers and renderers stay out of the page's
 * first-load JavaScript.
 */

import { openIdbKv, type KvStore } from '../storage/kv';
import { DataCore, type Surface } from './core';
import { HostBase } from './host';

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
