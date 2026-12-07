/**
 * Analysis results from the data core (P3c2, notes-P3a.md §2 "Analysis"): each wanted result is an `analyse` job
 * that the core runs in slices (lib/plotter/worker/sliced*.ts), so the page's main thread never computes over the
 * samples. Results are cached on the page by `cacheKey` (the key's JSON, the page's dataset token and the trace's
 * config), so a key already answered is not sent again; a job whose key is no longer wanted is cancelled.
 */
import { useEffect, useRef, useState } from 'react';
import type { AnalysisKey } from '../../lib/plotter/worker/protocol';

import type { PlotHostLink } from './usePlotHost';
import type { PageTrace } from '../../lib/plotter/traceResolve';

export interface JobSpec {
  cacheKey: string;
  key: Omit<AnalysisKey, 'dataRev'>;
  datasetId: string;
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
  const refPart = extra.ref ? `${link.dataToken(extra.ref.config.datasetId)}|${JSON.stringify(extra.ref.config)}` : '';
  return { cacheKey: `${JSON.stringify(key)}|${link.dataToken(ds)}|${JSON.stringify(tr.config)}|${refPart}`, key, datasetId: ds };
}

/**
 * O2b: a running job's progress: `done` is its share done (0–1) once the core reports it (`jobProgress`), `null`
 * before or for a job that does not report; `startedAt` is when the page asked for it (`performance.now()`), for the
 * time-left estimate of `JobBusy`.
 */
export interface JobProgress {
  done: number | null;
  startedAt: number;
}

/**
 * The results of `specs` in order: the value, `null` when there is none (no spec, or the job failed) and `undefined`
 * while it is being computed. With `withProgress`, also each running job's `JobProgress` (null when not running); the
 * page re-renders on every report (at most one per 1 % of the job, jobs.ts `PROGRESS_STEP`).
 */
function useJobs<V>(link: PlotHostLink, specs: Array<JobSpec | null>, withProgress: boolean): { values: Array<V | null | undefined>; progress: Array<JobProgress | null> } {
  const [, setTick] = useState(0);
  const running = useRef(new Map<string, () => void>());
  const progress = useRef(new Map<string, JobProgress>());
  const failed = useRef(new Set<string>());
  const ids = specs.map((s) => s?.cacheKey ?? '').join('\u0001');
  const specsRef = useRef(specs);
  specsRef.current = specs;

  useEffect(() => {
    const wanted = new Set<string>();
    for (const spec of specsRef.current) {
      if (!spec || cache.has(spec.cacheKey) || failed.current.has(spec.cacheKey)) continue;
      wanted.add(spec.cacheKey);
      if (running.current.has(spec.cacheKey)) continue;
      const k = spec.cacheKey;
      const p: JobProgress = { done: null, startedAt: performance.now() };
      progress.current.set(k, p);
      const onProgress = withProgress
        ? (done: number) => {
            if (!running.current.has(k)) return;
            progress.current.set(k, { done, startedAt: p.startedAt });
            setTick((t) => t + 1);
          }
        : undefined;
      const run = link.analyse(spec.key, spec.datasetId, onProgress);
      running.current.set(k, run.cancel);
      run.result.then(
        (v) => {
          remember(k, v);
          progress.current.delete(k);
          if (running.current.delete(k)) setTick((t) => t + 1);
        },
        (err: { code?: string }) => {
          if (err?.code !== 'cancelled') failed.current.add(k);
          progress.current.delete(k);
          if (running.current.delete(k)) setTick((t) => t + 1);
        }
      );
    }
    for (const [k, cancel] of [...running.current]) {
      if (wanted.has(k)) continue;
      running.current.delete(k);
      progress.current.delete(k);
      cancel();
    }
  }, [link, ids, withProgress]);

  useEffect(
    () => () => {
      for (const cancel of running.current.values()) cancel();
      running.current.clear();
      progress.current.clear();
    },
    []
  );

  const values = specs.map((s) => {
    if (!s) return null;
    if (cache.has(s.cacheKey)) return cache.get(s.cacheKey) as V;
    return failed.current.has(s.cacheKey) ? null : undefined;
  });
  const prog = specs.map((s, i) => (s && values[i] === undefined ? (progress.current.get(s.cacheKey) ?? { done: null, startedAt: performance.now() }) : null));
  return { values, progress: prog };
}

export function useHostJobs<V>(link: PlotHostLink, specs: Array<JobSpec | null>): Array<V | null | undefined> {
  return useJobs<V>(link, specs, false).values;
}

/** `useHostJobs` with each running job's progress (O2b: the busy note's share done and time left). */
export function useHostJobsProgress<V>(link: PlotHostLink, specs: Array<JobSpec | null>): { values: Array<V | null | undefined>; progress: Array<JobProgress | null> } {
  return useJobs<V>(link, specs, true);
}

export function useHostJob<V>(link: PlotHostLink, spec: JobSpec | null): V | null | undefined {
  return useHostJobs<V>(link, [spec])[0];
}
