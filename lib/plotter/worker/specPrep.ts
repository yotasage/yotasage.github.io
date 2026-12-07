/**
 * N7a: the data core's spectrogram making (core.ts holds one): a frame whose layout needs the view's spectrogram
 * (layout.ts `specNeeds`) starts an internal job that makes it in steps (specCache.ts `spectrogramFor`), posting its share
 * done (`specPrep`) and `ready` once it is kept, when the page asks for the frame again. A frame for another view (a
 * pan, a zoom, new settings) cancels a running one for an older view: only the newest view is made, the frames meanwhile
 * show the last one stretched. Out of Spectrogram mode a running one is cancelled. It goes before the other jobs.
 */

import type { PlotLayout } from '../layout';
import type { JobQueue } from './jobs';
import { PROTOCOL_VERSION, type Reply } from './protocol';
import { spectrogramFor, type SpecWant } from './specCache';

export class SpecPrep {
  private state: { job: number; want: SpecWant } | null = null;

  constructor(
    private readonly jobs: JobQueue,
    private readonly post: (msg: Reply) => void,
    private readonly fail: (message: string) => void,
    private readonly kick: () => void,
    private readonly nextJob: () => number
  ) {}

  /** A job's share done (the core's `onProgress` for internal jobs). */
  progress(job: number, done: number): void {
    if (job === this.state?.job) this.post({ v: PROTOCOL_VERSION, type: 'specPrep', done, ready: false });
  }

  /** After a frame is laid out: start, keep or cancel the making. */
  frame(layout: PlotLayout): void {
    if (layout.specNeeds) this.start(layout.specNeeds);
    else if (this.state && !layout.isSpectrogram) {
      this.jobs.cancel(this.state.job);
      this.state = null;
      this.post({ v: PROTOCOL_VERSION, type: 'specPrep', done: 1, ready: true });
    }
  }

  private start(want: SpecWant): void {
    const running = this.state;
    if (running && running.want.key === want.key) return;
    if (running) this.jobs.cancel(running.job);
    this.post({ v: PROTOCOL_VERSION, type: 'specPrep', done: 0, ready: false });
    const state = { job: this.nextJob(), want };
    this.state = state;
    const end = () => {
      if (this.state === state) this.state = null;
    };
    this.jobs.start(
      state.job,
      null,
      spectrogramFor(want),
      () => {
        end();
        this.post({ v: PROTOCOL_VERSION, type: 'specPrep', done: 1, ready: true });
      },
      (err) => {
        end();
        this.fail(err instanceof Error ? err.message : String(err));
      },
      true
    );
    this.kick();
  }
}
