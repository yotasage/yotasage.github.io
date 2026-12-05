/**
 * Analysis results from the data core (P3c2, notes-P3a.md §2 "Analysis"): each wanted result is an `analyse` job
 * that the core runs in slices (lib/plotter/worker/sliced*.ts), so the page's main thread never computes over the
 * samples. Results are cached on the page by `cacheKey` (the key's JSON, the page's dataset token and the trace's
 * config), so a key already answered is not sent again; a job whose key is no longer wanted is cancelled.
 */
import { useEffect, useRef, useState } from 'react';
import type { AnalysisKey } from '../../lib/plotter/worker/protocol';
import type { ResolvedTrace } from '../../lib/plotter/types';
import type { PlotHostLink } from './usePlotHost';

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
  tr: ResolvedTrace | null,
  range: AnalysisKey['range'],
  extra: { ref?: ResolvedTrace | null; params?: AnalysisKey['params'] } = {}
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
 * The results of `specs` in order: the value, `null` when there is none (no spec, or the job failed) and `undefined`
 * while it is being computed.
 */
export function useHostJobs<V>(link: PlotHostLink, specs: Array<JobSpec | null>): Array<V | null | undefined> {
  const [, setTick] = useState(0);
  const running = useRef(new Map<string, () => void>());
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
      const run = link.analyse(spec.key, spec.datasetId);
      const k = spec.cacheKey;
      running.current.set(k, run.cancel);
      run.result.then(
        (v) => {
          remember(k, v);
          if (running.current.delete(k)) setTick((t) => t + 1);
        },
        (err: { code?: string }) => {
          if (err?.code !== 'cancelled') failed.current.add(k);
          if (running.current.delete(k)) setTick((t) => t + 1);
        }
      );
    }
    for (const [k, cancel] of [...running.current]) {
      if (wanted.has(k)) continue;
      running.current.delete(k);
      cancel();
    }
  }, [link, ids]);

  useEffect(
    () => () => {
      for (const cancel of running.current.values()) cancel();
      running.current.clear();
    },
    []
  );

  return specs.map((s) => {
    if (!s) return null;
    if (cache.has(s.cacheKey)) return cache.get(s.cacheKey) as V;
    return failed.current.has(s.cacheKey) ? null : undefined;
  });
}

export function useHostJob<V>(link: PlotHostLink, spec: JobSpec | null): V | null | undefined {
  return useHostJobs<V>(link, [spec])[0];
}
