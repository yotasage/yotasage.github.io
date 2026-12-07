/**
 * O3: the one estimate of the time left of a wait (waits.ts `WaitProgress`), shared by the result places' busy note
 * (JobBusy.tsx) and the status line: from the rate since the first report (a job's first part may wait in the queue
 * or jump at once), counted down from the last report, shown only once the wait has run `ESTIMATE_AFTER_MS` and is
 * steady, and rounded so it reads as a sense of time rather than a promise ("about 5 s left", "under a minute").
 * Framework-free; its words are `timeLeftWords` (components/Plotter/waitWords.ts; the FFT tool's in
 * components/Fft/FftWait.tsx). O3c: moved from lib/plotter/timeLeft.ts (which re-exports it), shared with the FFT tool.
 */
import type { WaitProgress } from './registry';

/** No estimate before the wait has run this long. */
export const ESTIMATE_AFTER_MS = 1000;
/** The rate is taken from the first report once this much time and share have passed since it. */
const RATE_MIN_MS = 400;
const RATE_MIN_SHARE = 0.02;

export type TimeLeft = { unit: 's'; n: number } | { unit: 'min'; n: number } | { unit: 'underMinute' };

/** Seconds left, rounded: whole seconds under 10 s, 5 s steps under 45 s, "under a minute", then whole minutes. */
export function roundTimeLeft(seconds: number): TimeLeft | null {
  if (!(seconds >= 0.5) || !Number.isFinite(seconds)) return null;
  if (seconds < 10) return { unit: 's', n: Math.max(1, Math.round(seconds)) };
  if (seconds < 45) return { unit: 's', n: Math.round(seconds / 5) * 5 };
  if (seconds < 60) return { unit: 'underMinute' };
  return { unit: 'min', n: Math.max(1, Math.round(seconds / 60)) };
}

/** The seconds left at `now`, or null when not countable or not steady yet (see the file's comment). */
export function secondsLeft(p: WaitProgress, now: number): number | null {
  const done = p.done;
  if (done === null || done >= 1 || now - p.startedAt < ESTIMATE_AFTER_MS) return null;
  const at = p.at ?? now;
  let rate: number;
  if (p.firstAt !== undefined && p.firstDone !== undefined && at - p.firstAt >= RATE_MIN_MS && done - p.firstDone >= RATE_MIN_SHARE) {
    rate = (done - p.firstDone) / (at - p.firstAt);
  } else if (done >= RATE_MIN_SHARE && at - p.startedAt >= RATE_MIN_MS) {
    rate = done / (at - p.startedAt);
  } else return null;
  if (!(rate > 0)) return null;
  return Math.max(0, (1 - done) / rate - (now - at)) / 1000;
}

/** The rounded time left at `now` (null: say nothing). */
export function estimateTimeLeft(p: WaitProgress, now: number): TimeLeft | null {
  const s = secondsLeft(p, now);
  return s === null ? null : roundTimeLeft(s);
}
