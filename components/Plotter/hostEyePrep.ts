/**
 * O2e: the page's side of the data core making what the frame's eye needs in steps (its fold, mask and persistence
 * picture; lib/plotter/worker/eyeFold.ts, core.ts `prepareEye`): the core's `eyePrep` replies as a job's progress for
 * `JobBusy` (EyeUiStage.tsx: "Folding C3 into the eye…"), null when nothing is being made; on `ready` the link asks
 * for its last frame again. N7b: the same for the frame's spectrogram (`specPrep` replies, worker/specPrep.ts) as
 * `specProgress` (SpecStage.tsx: "Computing the spectrogram of C3…"). Also the core's longest drain from its `idle`
 * replies (`longestMs`), for the harness (`window.__plotter.coreLongest()`, ui-eye.mjs).
 */
import type { DataHost } from '../../lib/plotter/worker/host';
import type { JobProgress } from './useHostJob';
import { waits, type WaitHandle } from '../../lib/plotter/waits';

/** One kind of making: its share done and since when, and its wait on the status line while it runs. */
class Making {
  /** The share done and since when (a share lower than the last is a new making: its time starts then). */
  progress: JobProgress | null = null;
  private wait: WaitHandle | null = null;

  constructor(private readonly kind: string) {}

  update(m: { done: number; ready: boolean }): void {
    const was = this.progress;
    const next = m.ready ? null : { done: m.done, startedAt: was && m.done >= (was.done ?? 0) ? was.startedAt : performance.now() };
    this.progress = next;
    if (!next) {
      this.wait?.end();
      this.wait = null;
      return;
    }
    if (!this.wait || next.startedAt !== was?.startedAt) {
      this.wait?.end();
      this.wait = waits.begin({ kind: this.kind }, { startedAt: next.startedAt });
    }
    this.wait.progress(m.done);
  }
}

export class HostEyePrep {
  private readonly eye = new Making('eyeFold');
  private readonly spec = new Making('specMake');
  private longest = 0;
  private readonly listeners = new Set<() => void>();

  constructor(private readonly onReady: () => void) {}

  /** The eye's making (null when nothing is being made). */
  get progress(): JobProgress | null {
    return this.eye.progress;
  }

  /** N7b: the spectrogram's making (null when nothing is being made). */
  get specProgress(): JobProgress | null {
    return this.spec.progress;
  }

  /** Listens to `host`; returns the unsubscribe functions. */
  attach(host: DataHost): Array<() => void> {
    const on = (making: Making) => (m: { done: number; ready: boolean }) => {
      making.update(m);
      if (m.ready) this.onReady();
      for (const fn of [...this.listeners]) fn();
    };
    return [
      host.on('eyePrep', on(this.eye)),
      host.on('specPrep', on(this.spec)),
      host.on('idle', (m) => {
        if (m.longestMs !== undefined && m.longestMs > this.longest) this.longest = m.longestMs;
      }),
    ];
  }

  /** Calls `fn` on each change of `progress` or `specProgress`; returns the unsubscribe function. */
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
