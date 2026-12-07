/**
 * Analysis results from the data core (P3c2, notes-P3a.md §2 "Analysis"): each wanted result is an `analyse` job
 * that the core runs in slices (lib/plotter/worker/sliced*.ts), so the page's main thread never computes over the
 * samples. Results are cached on the page by `cacheKey` (the key's JSON, the page's dataset token and the trace's
 * config), so a key already answered is not sent again; a job whose key is no longer wanted is cancelled.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AnalysisKey } from '../../lib/plotter/worker/protocol';
import type { WaitProgress, WaitWhat } from '../../lib/plotter/waits';

import type { PlotHostLink } from './usePlotHost';
import type { PageTrace } from '../../lib/plotter/traceResolve';

export interface JobSpec {
  cacheKey: string;
  key: Omit<AnalysisKey, 'dataRev'>;
  datasetId: string;
  /** O3: what the job does, for its place's busy note (waitWords.ts). */
  what: WaitWhat;
}

const CACHE_SIZE = 96;
const cache = new Map<string, unknown>();

function remember(k: string, v: unknown): void {
  cache.delete(k);
  cache.set(k, v);
  if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value as string);
}

/** The X range of a key: `null` for the whole record, open ends as `null`. */
export function keyRange(lo: number | undefined, hi: number | undefined): [number | null, number | null] | null {
  return lo === undefined && hi === undefined ? null : [lo ?? null, hi ?? null];
}

/** A job spec for `kind` on trace `tr` (null without a trace). */
export function jobSpec(
  link: PlotHostLink,
  kind: AnalysisKey['kind'],
  tr: PageTrace | null,
  range: AnalysisKey['range'],
  extra: { ref?: PageTrace | null; params?: AnalysisKey['params'] } = {}
): JobSpec | null {
  if (!tr) return null;
  const key: Omit<AnalysisKey, 'dataRev'> = { kind, traceId: tr.config.id, range };
  if (extra.ref) key.refTraceId = extra.ref.config.id;
  if (extra.params) key.params = extra.params;
  const ds = tr.config.datasetId;
  const what: WaitWhat = { kind, trace: tr.config.label };
  if (extra.ref) what.ref = extra.ref.config.label;
  if (extra.params?.regression?.model) what.model = extra.params.regression.model;
  const refPart = extra.ref ? `${link.dataToken(extra.ref.config.datasetId)}|${JSON.stringify(extra.ref.config)}` : '';
  return { cacheKey: `${JSON.stringify(key)}|${link.dataToken(ds)}|${JSON.stringify(tr.config)}|${refPart}`, key, datasetId: ds, what };
}

/**
 * O2b: a running job's progress: `done` is its share done (0–1) once the core reports it (`jobProgress`), `null`
 * before or for a job that does not report; `startedAt` is when the page asked for it (`performance.now()`), for the
 * time-left estimate of `JobBusy`. O3: the job's wait in the page's registry (lib/plotter/waits.ts) carries it.
 */
export type JobProgress = WaitProgress;

/** O3: keys whose job the visitor cancelled (the status line): not asked again until a place's Run again. */
const cancelledKeys = new Set<string>();
/** Every hook's re-render on a Run again, so each place that wanted the key shows it running again. */
const retried = new Set<() => void>();

/**
 * The results of `specs` in order: the value, `null` when there is none (no spec, or the job failed) and `undefined`
 * while it is being computed. With `withProgress`, also each running job's `JobProgress` (null when not running); the
 * page re-renders on every report (at most one per 1 % of the job, jobs.ts `PROGRESS_STEP`).
 */
/**
 * O2c: a job in flight, shared by every hook that wants its key (the eye's stage, dock and Inspector ask the same
 * edge count): started by the first, cancelled when the last stops wanting it, its progress and end told to each.
 */
interface SharedJob {
  users: number;
  progress: JobProgress;
  listeners: Set<(end: 'progress' | 'done' | 'failed' | 'cancelled') => void>;
  cancel: () => void;
}
const inFlight = new Map<string, SharedJob>();

function joinJob(link: PlotHostLink, spec: JobSpec, listener: SharedJob['listeners'] extends Set<infer L> ? L : never): { leave: () => void; job: SharedJob } {
  const k = spec.cacheKey;
  let job = inFlight.get(k);
  if (!job) {
    const j: SharedJob = { users: 0, progress: { done: null, startedAt: performance.now() }, listeners: new Set(), cancel: () => undefined };
    const tell = (end: 'progress' | 'done' | 'failed' | 'cancelled') => { for (const l of [...j.listeners]) l(end); };
    const run = link.analyse(spec.key, spec.datasetId, () => {
      if (inFlight.get(k) !== j) return;
      j.progress = run.wait.current;
      tell('progress');
    });
    j.progress = run.wait.current;
    j.cancel = run.cancel;
    run.result.then(
      (v) => {
        remember(k, v);
        if (inFlight.get(k) === j) inFlight.delete(k);
        tell('done');
      },
      (err: { code?: string; byUser?: boolean }) => {
        if (inFlight.get(k) === j) inFlight.delete(k);
        if (err?.code === 'cancelled' && err.byUser) cancelledKeys.add(k);
        tell(err?.code === 'cancelled' ? 'cancelled' : 'failed');
      }
    );
    inFlight.set(k, j);
    job = j;
  }
  const joined = job;
  joined.users++;
  joined.listeners.add(listener);
  let left = false;
  return {
    job: joined,
    leave: () => {
      if (left) return;
      left = true;
      joined.listeners.delete(listener);
      if (--joined.users === 0 && inFlight.get(k) === joined) {
        inFlight.delete(k);
        joined.cancel();
      }
    },
  };
}

/**
 * The results of `specs` in order: the value, `null` when there is none (no spec, or the job failed) and `undefined`
 * while it is being computed. With `withProgress`, also each running job's `JobProgress` (null when not running); the
 * page re-renders on every report (at most one per 1 % of the job, jobs.ts `PROGRESS_STEP`). Hooks that want the same
 * key share one job (O2c).
 */
/** O3: what each spec's place shows: its value, busy (running), cancelled by the visitor, or nothing (no spec, failed). */
export type JobState = 'done' | 'busy' | 'cancelled' | 'none';

export interface JobsResult<V> {
  values: Array<V | null | undefined>;
  progress: Array<JobProgress | null>;
  states: JobState[];
  /** Asks a cancelled spec's job again (the place's Run again). */
  retry: (spec: JobSpec | null) => void;
}

function useJobs<V>(link: PlotHostLink, specs: Array<JobSpec | null>, withProgress: boolean): JobsResult<V> {
  const [tick, setTick] = useState(0);
  const running = useRef(new Map<string, { leave: () => void; job: SharedJob }>());
  const failed = useRef(new Set<string>());
  const ids = specs.map((s) => s?.cacheKey ?? '').join('\u0001');
  const specsRef = useRef(specs);
  specsRef.current = specs;

  useEffect(() => {
    const wanted = new Set<string>();
    for (const spec of specsRef.current) {
      if (!spec || cache.has(spec.cacheKey) || failed.current.has(spec.cacheKey) || cancelledKeys.has(spec.cacheKey)) continue;
      wanted.add(spec.cacheKey);
      if (running.current.has(spec.cacheKey)) continue;
      const k = spec.cacheKey;
      const sub = joinJob(link, spec, (end) => {
        if (end === 'progress') {
          if (withProgress && running.current.has(k)) setTick((t) => t + 1);
          return;
        }
        if (end === 'failed') failed.current.add(k);
        // A cancel by the visitor shows "Cancelled" in every place that wanted the key (they re-render).
        if (running.current.get(k) === sub) {
          running.current.delete(k);
          setTick((t) => t + 1);
        }
      });
      running.current.set(k, sub);
    }
    for (const [k, sub] of [...running.current]) {
      if (wanted.has(k)) continue;
      running.current.delete(k);
      sub.leave();
    }
  }, [link, ids, withProgress, tick]);

  useEffect(() => {
    const on = () => setTick((t) => t + 1);
    retried.add(on);
    return () => {
      retried.delete(on);
      for (const sub of running.current.values()) sub.leave();
      running.current.clear();
    };
  }, []);

  const values = specs.map((s) => {
    if (!s) return null;
    if (cache.has(s.cacheKey)) return cache.get(s.cacheKey) as V;
    return failed.current.has(s.cacheKey) || cancelledKeys.has(s.cacheKey) ? null : undefined;
  });
  const states: JobState[] = specs.map((s, i) =>
    !s ? 'none' : values[i] !== undefined ? (cache.has(s.cacheKey) ? 'done' : cancelledKeys.has(s.cacheKey) ? 'cancelled' : 'none') : 'busy'
  );
  const prog = specs.map((s, i) => (s && values[i] === undefined ? (running.current.get(s.cacheKey)?.job.progress ?? inFlight.get(s.cacheKey)?.progress ?? { done: null, startedAt: performance.now() }) : null));
  const retry = useCallback((spec: JobSpec | null) => {
    if (!spec || !cancelledKeys.delete(spec.cacheKey)) return;
    for (const on of [...retried]) on();
  }, []);
  return { values, progress: prog, states, retry };
}

export function useHostJobs<V>(link: PlotHostLink, specs: Array<JobSpec | null>): Array<V | null | undefined> {
  return useJobs<V>(link, specs, false).values;
}

/** `useHostJobs` with each running job's progress (O2b: the busy note's share done and time left), state and Run again (O3). */
export function useHostJobsProgress<V>(link: PlotHostLink, specs: Array<JobSpec | null>): JobsResult<V> {
  return useJobs<V>(link, specs, true);
}

export function useHostJob<V>(link: PlotHostLink, spec: JobSpec | null): V | null | undefined {
  return useHostJobs<V>(link, [spec])[0];
}

/** O3: what a result place shows of its job (JobBusy.tsx `JobStatus`): its state, progress, words and Run again. */
export interface PlaceJob {
  state: JobState;
  progress: JobProgress | null;
  what: WaitWhat;
  retry: () => void;
}

/** The place of spec `i` of a `useHostJobsProgress` result. */
export function placeJob<V>(r: JobsResult<V>, specs: Array<JobSpec | null>, i: number): PlaceJob {
  const spec = specs[i];
  return { state: r.states[i], progress: r.progress[i], what: spec?.what ?? { kind: 'other' }, retry: () => r.retry(spec) };
}
