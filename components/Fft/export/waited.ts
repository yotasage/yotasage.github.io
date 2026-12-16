// E1d-1 (moved out of ./ExportDialog.tsx in E2c-2, so the report's chunk, ./ExportReport.tsx, shares it): a file's steps
// with their progress pointed at a wait of lib/fft/waits.ts, stopped once the wait is cancelled.
import { setProgressSink } from '../../../lib/plotter/worker/sliced';
import type { Steps } from '../../../lib/plotter/scene/steps';

export class Cancelled extends Error {
  code = 'cancelled';
}

/** What `waited` reports to and asks: a wait handle, or one that also stops when its part goes away. */
export interface WaitLike {
  progress(done: number | null): void;
  readonly cancelled: boolean;
}

/** `g` with `reportProgress` pointed at `wait` around each step; throws `Cancelled` once the wait was cancelled. */
export function* waited<T>(g: Steps<T>, wait: WaitLike): Steps<T> {
  // At most one report per percent (each is a change of the page's waits).
  let last = -1;
  const sink = (f: number) => {
    if (f - last < 0.01 && f < 1) return;
    last = f;
    wait.progress(f);
  };
  for (;;) {
    if (wait.cancelled) throw new Cancelled('cancelled');
    const was = setProgressSink(sink);
    let s: IteratorResult<void | PromiseLike<unknown>, T>;
    try {
      s = g.next();
    } finally {
      setProgressSink(was);
    }
    if (s.done === true) return s.value;
    yield s.value;
  }
}
