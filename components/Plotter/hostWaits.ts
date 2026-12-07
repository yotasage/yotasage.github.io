/**
 * O3: PlotHostLink's waits in the page's registry (lib/plotter/waits.ts): what an analysis does in words' terms
 * (`analysisWhat`: its kind, the trace's label, the reference's, the fit's model) and `withWait`, which registers a
 * core job other than an analysis (the formula, the digital slice) for as long as it runs, with the share done of its
 * `jobProgress` replies.
 */
import { waits, type WaitWhat } from '../../lib/plotter/waits';
import type { TraceConfig } from '../../lib/plotter/types';
import type { DataHost } from '../../lib/plotter/worker/host';
import type { AnalysisKey } from '../../lib/plotter/worker/protocol';

/** The words' terms of analysis `key` over the document's `traces` (labels by id). */
export function analysisWhat(traces: readonly TraceConfig[] | undefined, key: { kind: string; traceId: string; refTraceId?: string; params?: AnalysisKey['params'] }): WaitWhat {
  const label = (id: string) => traces?.find((t) => t.id === id)?.label ?? id;
  const what: WaitWhat = { kind: key.kind, trace: label(key.traceId) };
  if (key.refTraceId !== undefined) what.ref = label(key.refTraceId);
  if (key.params?.regression?.model) what.model = key.params.regression.model;
  return what;
}

/**
 * Runs `run` (a core job; it passes its job number to `onJob`) as wait `what`, its share and count from `jobProgress`
 * (O3b: heard from the host that posts the job, so a job asked before the host is open, the autosave's restore, counts
 * too). With `cancel` (O3b: exports) the status line can cancel it; the job then rejects with `code` 'cancelled'.
 */
export async function withWait<T>(host: () => DataHost | null, what: WaitWhat, run: (onJob: (job: number) => void) => Promise<T>, cancel?: (job: number) => void): Promise<T> {
  let jobNo = -1;
  const w = waits.begin(what, cancel ? { cancel: () => cancel(jobNo) } : {});
  let off: (() => void) | undefined;
  try {
    return await run((j) => {
      jobNo = j;
      off ??= host()?.on('jobProgress', (m) => {
        if (m.job === jobNo) w.progress(m.done, m.count);
      });
    });
  } finally {
    off?.();
    w.end();
  }
}
