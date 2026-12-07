/**
 * The page's traces and the active trace (F5, F6 per-frame part). Since P3c3b they hold no samples (`PageTrace`: the
 * config, kind, transform and length; the data core draws and computes). Only datasets, trace configs and the
 * waterfall offset are inputs, never the view, and `PageTraceResolver` keeps each trace object until its own inputs
 * change, so a pan or zoom hands every consumer the same objects.
 */
import { useMemo, useRef } from 'react';
import { PageTraceResolver, type PageTrace } from '../../lib/plotter/traceResolve';
import type { TraceConfig } from '../../lib/plotter/types';
import { currentTrace } from '../../lib/plotter/currentTrace';
import type { DatasetShell } from '../../lib/plotter/data/shell';

export function useResolvedTraces(
  datasets: DatasetShell[],
  traces: TraceConfig[],
  waterfallOffset: number | undefined,
  selectedTraceId: string | null | undefined
): { resolvedTraces: PageTrace[]; activeTrace: PageTrace | null } {
  const resolverRef = useRef<PageTraceResolver | null>(null);
  const resolvedTraces = useMemo(
    () => (resolverRef.current ??= new PageTraceResolver()).resolve(datasets, traces, waterfallOffset),
    [datasets, traces, waterfallOffset]
  );
  // The current trace (lib/plotter/currentTrace.ts): the one every part of the page names (F2 fix).
  const activeTrace = useMemo(() => currentTrace(resolvedTraces, selectedTraceId), [resolvedTraces, selectedTraceId]);
  return { resolvedTraces, activeTrace };
}
