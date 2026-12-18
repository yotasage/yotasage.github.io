// Sliced computations of the INL & DNL analyser (K4, BL248): a stage that would take one long call is written as a
// generator that yields between pieces of about a millisecond or less, so the core (worker/core.ts `drive`) can pause
// at its slice budget, report progress and see a cancel. Each yield carries the share of the job done (0–1). The
// arithmetic is the same as the one-call form, in the same order, so results are identical to the last bit; `drain`
// runs a job in one call for the callers and tests that want the value directly. Framework-free.

/** A sliced job: yields its share done (0–1) between pieces, returns its value. */
export type Work<T> = Generator<number, T, void>;

/** Work units (records, readings, inner-loop iterations) between two yields of a job. */
export const CHUNK = 4096;

/** Runs a job to its end in one call. */
export function drain<T>(job: Work<T>): T {
  for (;;) {
    const r = job.next();
    if (r.done) return r.value;
  }
}

/** A job's yields mapped onto [from, to] of the job that runs it. */
export function* part<T>(job: Work<T>, from: number, to: number): Work<T> {
  const span = to - from;
  for (;;) {
    const r = job.next();
    if (r.done) return r.value;
    yield from + span * (r.value as number);
  }
}
