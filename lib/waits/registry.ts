/**
 * O3: a page's registry of waits (the owner, 2026-12-07: "When the tool is performing any calculations, that should
 * be shown anywhere clearly. If possible, also show the progress." and "Let people know what they are waiting for and
 * give them a sense of how long it might take."). Framework-free and small: part of the plotter's first load. O3c: moved
 * from lib/plotter/waits.ts so the FFT tool keeps a registry of its own without the plotter's code; the plotter's one
 * registry is `waits` there, the FFT tool's `fftWaits` in lib/fft/waits.ts.
 *
 * Whatever makes the visitor wait registers here while it runs: `waits.begin(what, { cancel })` returns a handle whose
 * `progress(done)` reports the share done (0–1; `null` when it cannot be counted) and whose `end()` removes it. The data
 * core's analyses do it in `PlotHostLink.analyse`, the formula and the digital slice in `PlotHostLink.formula` and
 * `sliceDigital`; O3b (file loads, workspace and autosave restore, exports and their preview) and O3c (Send to FFT and
 * the FFT tool's side) register their waits the same way, with a `WaitWhat.kind` of their own and its words in
 * lib/ui/i18n/plotterWaits.ts (`plotter.wait.kind.<kind>`).
 *
 * The status line shows the oldest wait that has run for `SHOW_AFTER_MS` (`shownWaits`), its share and time left
 * (timeLeft.ts), how many more run, and cancels it when it has a `cancel`. Each result place shows its own wait with
 * `JobBusy` (components/Plotter/JobBusy.tsx), from the same `WaitProgress`.
 */

/** What a wait is doing, in words made by `waitWhatText` (components/Plotter/waitWords.ts). */
export interface WaitWhat {
  /** An analysis kind (protocol.ts `AnalysisKind`), 'formula', 'slice', or O3b/O3c's own kinds. */
  kind: string;
  /** The trace's label. */
  trace?: string;
  /** A second trace's label (the delay's reference, the Bode pair's phase). */
  ref?: string;
  /** The fit's model (`CurveFitModel`). */
  model?: string;
  /** A name: the formula trace's label, a file's name. */
  name?: string;
  /** O3b: a file's bytes (with its pair's data file), the files read as one (an RTB pair: 2), the format of an export. */
  bytes?: number;
  files?: number;
  format?: string;
  /** O3b: the file's place among the files opened together, and their count. */
  index?: number;
  count?: number;
  /** O3c: the samples a send carries ("Preparing C3 for the FFT tool (10 M samples)"). */
  samples?: number;
}

/**
 * O3b: what a wait has counted with its share ("rows 2.1 M of 10 M", "page items 1 200 of 4 800", "12 of 40 MB"): `n`
 * of `of` in `unit`; `sets` the datasets of an autosave restore (the core's `ProgressCount`).
 */
export interface WaitCount {
  n: number;
  of: number;
  /** O3c adds the FFT tool's Welch segments, FFT stages and samples. */
  unit: 'bytes' | 'rows' | 'items' | 'datasets' | 'segments' | 'stages' | 'samples';
  sets?: number;
}

/**
 * A wait's progress: `done` is its share done (0–1), `null` while it cannot be counted; `startedAt` when it began
 * (`performance.now()`); `at` when `done` was last reported; `firstAt`/`firstDone` the first report, from which the rate
 * of timeLeft.ts is taken (a job's first part may wait in the queue or jump at once).
 */
export interface WaitProgress {
  done: number | null;
  startedAt: number;
  at?: number;
  firstAt?: number;
  firstDone?: number;
  /** O3b: what was counted with the last share. */
  count?: WaitCount;
}

/** A wait as the registry lists it (a snapshot: a new object on each change). */
export interface Wait {
  readonly id: number;
  readonly what: WaitWhat;
  readonly progress: WaitProgress;
  /** Whether `waits.cancel(id)` can stop it (analyses can; O3b's loads decide for themselves). */
  readonly cancellable: boolean;
}

export interface WaitHandle {
  readonly id: number;
  /** The share done (0–1), or null while not countable, with what was counted (O3b); ignored after `end`. */
  progress(done: number | null, count?: WaitCount): void;
  /** Removes the wait (finished, failed or cancelled); safe to call twice. */
  end(): void;
  /** The progress as last reported (for a result place that shows the same wait). */
  readonly current: WaitProgress;
  /** True once the visitor cancelled it through `waits.cancel`. */
  readonly cancelled: boolean;
}

/** Waits shorter than this show nothing (no flicker), on the status line and in the result places. */
export const SHOW_AFTER_MS = 150;

/** The progress after a report of `done` at `now`. */
export function advance(p: WaitProgress, done: number | null, now: number, count?: WaitCount): WaitProgress {
  const c = count ? { count } : {};
  if (done === null) return { done: null, startedAt: p.startedAt, ...c };
  const d = Math.min(1, Math.max(0, done));
  if (p.firstAt === undefined || p.firstDone === undefined || p.done === null) return { done: d, startedAt: p.startedAt, at: now, firstAt: now, firstDone: d, ...c };
  return { done: Math.max(p.done, d), startedAt: p.startedAt, at: now, firstAt: p.firstAt, firstDone: p.firstDone, ...c };
}

interface Entry {
  wait: Wait;
  cancel: (() => void) | null;
  cancelled: boolean;
}

export class WaitRegistry {
  private readonly entries = new Map<number, Entry>();
  private readonly listeners = new Set<() => void>();
  private seq = 0;
  private snapshot: readonly Wait[] = [];

  constructor(readonly now: () => number = () => performance.now()) {}

  /** Registers a wait that began now (or at `startedAt`); `cancel` makes it cancellable from the status line. */
  begin(what: WaitWhat, opts: { cancel?: () => void; startedAt?: number } = {}): WaitHandle {
    const id = ++this.seq;
    const entry: Entry = {
      wait: { id, what, progress: { done: null, startedAt: opts.startedAt ?? this.now() }, cancellable: !!opts.cancel },
      cancel: opts.cancel ?? null,
      cancelled: false,
    };
    this.entries.set(id, entry);
    this.changed();
    let ended = false;
    let last = entry.wait.progress;
    return {
      id,
      progress: (done, count) => {
        if (ended) return;
        last = advance(last, done, this.now(), count);
        entry.wait = { ...entry.wait, progress: last };
        this.changed();
      },
      end: () => {
        if (ended) return;
        ended = true;
        if (this.entries.delete(id)) this.changed();
      },
      get current() {
        return last;
      },
      get cancelled() {
        return entry.cancelled;
      },
    };
  }

  /** Cancels wait `id` when it can be cancelled (its `cancel` runs, it leaves the list); false otherwise. */
  cancel(id: number): boolean {
    const e = this.entries.get(id);
    if (!e?.cancel) return false;
    e.cancelled = true;
    this.entries.delete(id);
    this.changed();
    e.cancel();
    return true;
  }

  /** Every wait running, in the order begun (the same array until something changes). */
  list(): readonly Wait[] {
    return this.snapshot;
  }

  /** Calls `fn` after every change (begin, progress, end, cancel); returns the unsubscribe function. */
  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private changed(): void {
    this.snapshot = [...this.entries.values()].map((e) => e.wait);
    for (const fn of [...this.listeners]) fn();
  }
}

/** The waits to show at `now`: those that have run for `after` ms or more, the longest-running first. */
export function shownWaits(list: readonly Wait[], now: number, after = SHOW_AFTER_MS): Wait[] {
  return list.filter((w) => now - w.progress.startedAt >= after).sort((a, b) => a.progress.startedAt - b.progress.startedAt || a.id - b.id);
}
