// Idle (category `idle`, off by default; asks permission): user active or idle and screen locked or unlocked, from
// an IdleDetector the page has already been allowed to use (`IdleDetector.requestPermission()` needs the visitor's
// click, step G3, so the probe is handed the detector, or null when there is none or permission was refused). A line
// at start with the state and one on every change; stop aborts the detector.

import type { DebugProbe, DebugRecorder } from '../host';
import { errorText, unavailable } from '../host';
import { listen, type ListenerTarget } from './types';

export interface IdleDetectorLike extends ListenerTarget {
  userState: string | null;
  screenState: string | null;
  start(options: { threshold: number; signal?: AbortSignal }): Promise<void>;
}

export interface IdleOptions {
  source?: string;
  detector: IdleDetectorLike | null | undefined;
  /** At least 60 000 ms (the API's minimum). */
  thresholdMs?: number;
  /** Makes the AbortController that stops the detector (default `new AbortController()` where it exists). */
  abort?: () => AbortController | null;
}

export class IdleProbe implements DebugProbe {
  readonly category = 'idle' as const;
  readonly name = 'idle';
  private readonly opts: IdleOptions;
  private off: (() => void) | null = null;
  private ctl: AbortController | null = null;
  private gen = 0;

  constructor(opts: IdleOptions) {
    this.opts = opts;
  }

  start(rec: DebugRecorder): void {
    const gen = ++this.gen;
    const src = this.opts.source ?? 'page';
    const det = this.opts.detector;
    if (det === null || det === undefined || typeof det.start !== 'function') {
      unavailable(rec, 'idle', src, this.name, 'IdleDetector (needs permission at a click)');
      return;
    }
    const state = () => ({ user: det.userState, screen: det.screenState });
    this.off = listen(det, ['change'], () => rec.line(rec.clock.now(), src, 'idle', 'idle', state()));
    const make = this.opts.abort ?? (() => (typeof AbortController === 'function' ? new AbortController() : null));
    this.ctl = make();
    const threshold = Math.max(60_000, this.opts.thresholdMs ?? 60_000);
    let p: Promise<void>;
    try {
      p = det.start({ threshold, signal: this.ctl?.signal });
    } catch (e) {
      p = Promise.reject(e);
    }
    p.then(
      () => {
        if (gen === this.gen) rec.line(rec.clock.now(), src, 'idle', 'idle-start', { ...state(), threshold_s: threshold / 1000 });
      },
      (e: unknown) => {
        if (gen === this.gen) rec.line(rec.clock.now(), src, 'idle', 'unavailable', { probe: this.name, what: 'IdleDetector.start', error: errorText(e) });
      },
    );
  }

  stop(): void {
    this.gen++;
    this.off?.();
    this.off = null;
    this.ctl?.abort();
    this.ctl = null;
  }
}
