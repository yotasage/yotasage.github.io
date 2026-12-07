/**
 * O2e: the page's side of the data core making what the frame's eye needs in steps (its fold, mask and persistence
 * picture; lib/plotter/worker/eyeFold.ts, core.ts `prepareEye`): the core's `eyePrep` replies as a job's progress for
 * `JobBusy` (EyeUiStage.tsx: "Folding C3 into the eye…"), null when nothing is being made; on `ready` the link asks
 * for its last frame again. Also the core's longest drain from its `idle` replies (`longestMs`), for the harness
 * (`window.__plotter.coreLongest()`, ui-eye.mjs).
 */
import type { DataHost } from '../../lib/plotter/worker/host';
import type { JobProgress } from './useHostJob';
import { waits, type WaitHandle } from '../../lib/plotter/waits';

export class HostEyePrep {
  /** The share done and since when (a share lower than the last is a new making: its time starts then). */
  progress: JobProgress | null = null;
  /** O3: the making as a wait of the page's registry (the status line names it), while it runs. */
  private wait: WaitHandle | null = null;
  private longest = 0;
  private readonly listeners = new Set<() => void>();

  constructor(private readonly onReady: () => void) {}

  /** Listens to `host`; returns the unsubscribe functions. */
  attach(host: DataHost): Array<() => void> {
    return [
      host.on('eyePrep', (m) => {
        const was = this.progress;
        const next = m.ready ? null : { done: m.done, startedAt: was && m.done >= (was.done ?? 0) ? was.startedAt : performance.now() };
        this.progress = next;
        if (!next) {
          this.wait?.end();
          this.wait = null;
        } else {
          if (!this.wait || next.startedAt !== was?.startedAt) {
            this.wait?.end();
            this.wait = waits.begin({ kind: 'eyeFold' }, { startedAt: next.startedAt });
          }
          this.wait.progress(m.done);
        }
        if (m.ready) this.onReady();
        for (const fn of [...this.listeners]) fn();
      }),
      host.on('idle', (m) => {
        if (m.longestMs !== undefined && m.longestMs > this.longest) this.longest = m.longestMs;
      }),
    ];
  }

  /** Calls `fn` on each change of `progress`; returns the unsubscribe function. */
  onChange = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  /** The core's longest drain (ms) since the last call. */
  takeLongest(): number {
    const ms = this.longest;
    this.longest = 0;
    return ms;
  }
}
