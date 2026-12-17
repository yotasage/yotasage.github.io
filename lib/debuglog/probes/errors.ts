// Errors (category `errors`): uncaught errors (`error`) and rejected promises nobody handled (`unhandledrejection`)
// on the page's window or the worker's global, message and source only (no stack). The probe only listens: it never
// calls preventDefault, so the console shows them as before. At most `maxPerMinute` lines a minute; past it they are
// counted and the count is written with the next line after the minute, or at stop.

import type { DebugProbe, DebugRecorder } from '../host';
import { errorText, unavailable } from '../host';
import { clip, listen, type ListenerTarget } from './types';

export interface ErrorsOptions {
  source: string;
  target: ListenerTarget | null | undefined;
  maxPerMinute?: number;
}

export class ErrorsProbe implements DebugProbe {
  readonly category = 'errors' as const;
  readonly name = 'errors';
  private readonly opts: ErrorsOptions;
  private off: (() => void) | null = null;
  private rec: DebugRecorder | null = null;
  private windowFrom = 0;
  private inWindow = 0;
  private suppressed = 0;

  constructor(opts: ErrorsOptions) {
    this.opts = opts;
  }

  start(rec: DebugRecorder): void {
    const target = this.opts.target;
    if (target === null || target === undefined || typeof target.addEventListener !== 'function') {
      unavailable(rec, 'errors', this.opts.source, this.name, 'global');
      return;
    }
    this.rec = rec;
    this.windowFrom = rec.clock.now();
    this.inWindow = 0;
    this.suppressed = 0;
    this.off = listen(target, ['error', 'unhandledrejection'], (ev) => this.seen(ev));
  }

  stop(): void {
    this.off?.();
    this.off = null;
    const rec = this.rec;
    if (rec !== null && this.suppressed > 0) this.writeSuppressed(rec, rec.clock.now());
    this.rec = null;
  }

  private seen(ev: Event): void {
    const rec = this.rec;
    if (rec === null) return;
    const now = rec.clock.now();
    if (now - this.windowFrom >= 60_000) {
      if (this.suppressed > 0) this.writeSuppressed(rec, now);
      this.windowFrom = now;
      this.inWindow = 0;
    }
    if (++this.inWindow > (this.opts.maxPerMinute ?? 60)) {
      this.suppressed++;
      return;
    }
    const e = ev as unknown as { message?: unknown; filename?: unknown; lineno?: unknown; colno?: unknown; reason?: unknown; error?: unknown };
    if (ev.type === 'unhandledrejection') {
      rec.line(now, this.opts.source, 'errors', 'rejection', { reason: clip(errorText(e.reason)) });
      return;
    }
    const message = typeof e.message === 'string' && e.message !== '' ? e.message : e.error !== undefined ? errorText(e.error) : '?';
    const file = typeof e.filename === 'string' && e.filename !== '' ? e.filename : '?';
    const where = `${file}:${typeof e.lineno === 'number' ? e.lineno : '?'}:${typeof e.colno === 'number' ? e.colno : '?'}`;
    rec.line(now, this.opts.source, 'errors', 'error', { message: clip(message), source: clip(where, 300) });
  }

  private writeSuppressed(rec: DebugRecorder, now: number): void {
    rec.line(now, this.opts.source, 'errors', 'errors-suppressed', { count: this.suppressed, max_per_minute: this.opts.maxPerMinute ?? 60 });
    this.suppressed = 0;
  }
}
