/**
 * The page's drawable traces and the active trace (F5, F6 per-frame part). Only datasets, trace configs and the
 * waterfall offset are inputs, never the view, and `TraceResolver` keeps each trace object and transformed copy
 * until its own inputs change, so a pan or zoom hands every consumer the same objects and the caches keyed on
 * arrays (pyramid, bounds, fits) keep hitting.
 */
import { useMemo, useRef } from 'react';
import { TraceResolver } from '../../lib/plotter/traceResolve';
import type { ResolvedTrace, TraceConfig } from '../../lib/plotter/types';
import type { WaveformDataset } from '../../lib/waveforms/types';

export function useResolvedTraces(
  datasets: WaveformDataset[],
  traces: TraceConfig[],
  waterfallOffset: number | undefined,
  selectedTraceId: string | null | undefined
): { resolvedTraces: ResolvedTrace[]; activeTrace: ResolvedTrace | null } {
  const resolverRef = useRef<TraceResolver | null>(null);
  const resolvedTraces = useMemo(
    () => (resolverRef.current ??= new TraceResolver()).resolve(datasets, traces, waterfallOffset),
    [datasets, traces, waterfallOffset]
  );
  const activeTrace = useMemo(
    () =>
      resolvedTraces.find((tr) => tr.config.id === selectedTraceId) ??
      resolvedTraces.find((tr) => tr.config.visible) ??
      resolvedTraces[0] ??
      null,
    [resolvedTraces, selectedTraceId]
  );
  return { resolvedTraces, activeTrace };
}
