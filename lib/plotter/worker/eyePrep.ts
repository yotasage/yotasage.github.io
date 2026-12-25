/**
 * O2e: the data core's eye making (core.ts holds one; specPrep.ts is the same for the spectrogram): a frame draws the
 * eye only as kept (eyeFold.ts), and what its layout still needs (`eyeNeeds`: the fold, shared with the dock's `eye`
 * job, then the mask and the persistence picture) is made in steps by an internal job, posting its share done
 * (`eyePrep`) and, once all is kept, `ready`, when the page asks for the frame again. It is urgent (jobs.ts: before the
 * others, about 0.8 s on 10 M samples). A running job keeps going for newer needs of the same fold; one for another
 * fold (another trace, UI, offset, span or threshold) is cancelled, and so is one still running out of Eye mode.
 */

import type { EyeNeeds, PlotLayout } from '../layout';
import type { Steps } from '../scene/steps';
import { eyeFoldKey, eyeFoldSl, eyeImageFor, eyeMaskFor } from './eyeFold';
import type { JobQueue } from './jobs';
import { PROTOCOL_VERSION, type Reply } from './protocol';
import { scaledProgress } from './sliced';

export class EyePrep {
  /** The job making what the frame's eye still needs, the newest needs it works for and the fold it makes. */
  private state: { job: number; needs: EyeNeeds; foldKey: string } | null = null;

  constructor(
    private readonly jobs: JobQueue,
    private readonly post: (msg: Reply) => void,
    private readonly fail: (message: string) => void,
    private readonly kick: () => void,
    private readonly nextJob: () => number,
    /** What the eye of the last frame drawn would still need now (its layout and scene again, without drawing). */
    private readonly needsNow: () => EyeNeeds | null
  ) {}

  /** A job's share done (the core's `onProgress` for internal jobs); false when the job is not this one's. */
  progress(job: number, done: number): boolean {
    if (job !== this.state?.job) return false;
    this.post({ v: PROTOCOL_VERSION, type: 'eyePrep', done, ready: false });
    return true;
  }

  /** After a frame is laid out: start, keep or cancel the making. */
  frame(layout: PlotLayout): void {
    if (layout.eyeNeeds) this.start(layout.eyeNeeds);
    else if (!layout.isEye && this.state) {
      // Out of Eye mode: nothing to make any more (the page's note is cleared by `ready`).
      this.jobs.cancel(this.state.job);
      this.state = null;
      this.post({ v: PROTOCOL_VERSION, type: 'eyePrep', done: 1, ready: true });
    }
  }

  private start(needs: EyeNeeds): void {
    const foldKey = `${needs.trace.config.id}|${eyeFoldKey(needs.trace, needs.eye)}`;
    const running = this.state;
    if (running && running.foldKey === foldKey) {
      running.needs = needs;
      return;
    }
    if (running) this.jobs.cancel(running.job);
    // A new making starts at 0 (the page's time left counts from here).
    this.post({ v: PROTOCOL_VERSION, type: 'eyePrep', done: 0, ready: false });
    const state = { job: this.nextJob(), needs, foldKey };
    this.state = state;
    const end = () => {
      if (this.state === state) this.state = null;
    };
    this.jobs.start(
      state.job,
      null,
      this.make(state),
      () => {
        end();
        this.post({ v: PROTOCOL_VERSION, type: 'eyePrep', done: 1, ready: true });
      },
      (err) => {
        end();
        this.fail(err instanceof Error ? err.message : String(err));
      },
      // The plot waits for it: it goes before the other jobs (the dock's eye job waits for its fold anyway).
      true
    );
    this.kick();
  }

  private *make(state: { needs: EyeNeeds }): Steps<void> {
    for (let round = 0; round < 4; round++) {
      const n = state.needs;
      const fold = yield* scaledProgress(eyeFoldSl(n.trace, n.eye), 0, 0.8);
      if (n.mask) yield* scaledProgress(eyeMaskFor(fold, n.eye), 0.8, 0.85);
      // The picture's domain and size follow from the fold's range: lay the last frame out again (no drawing).
      const now = n.image ? null : this.needsNow();
      const sameFold = !!now && now.trace.config.id === n.trace.config.id && eyeFoldKey(now.trace, now.eye) === eyeFoldKey(n.trace, n.eye);
      const want = n.image ?? (sameFold ? now.image : null);
      if (want) yield* scaledProgress(eyeImageFor(fold, want), 0.85, 1);
      // Newer needs of the same fold (a frame drawn meanwhile) are made too.
      if (state.needs === n) return;
    }
  }
}
