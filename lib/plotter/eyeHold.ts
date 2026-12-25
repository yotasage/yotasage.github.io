/**
 * O2d: the eye's fold held while its unit interval is measured (notes-O2.md "O2d"). When the eye opens on a trace (or
 * its trace changes) and the visitor has not set the UI, the page measures it first (the `edges` job, EyeUiStage.tsx)
 * and sends the data core the figure with `eye.hold`, so the core draws the eye's axes without folding the trace at a
 * UI about to be replaced (the default 100 ps folds 10 M samples of a 20 µs signal into about 3 M two-point segments:
 * about 5 s per frame) and the dock asks no eye job; once the measured UI is set, the eye is folded once. When no UI
 * is found, `uiTraceId` is set without a `uiFrom` (measured on that trace, nothing found), which ends the hold.
 * Small and framework-free, so the page's first load can use it (eyeUi.ts and edges.ts load with the eye).
 */

import { pickModeTrace } from './layoutMap';
import { isFamily, measuredRun } from './sweepView';
import type { EyeConfig, FigureConfig, TraceInfo } from './types';

/** BL769: the run of a family the eye folds and its UI is measured on; undefined for any other trace. */
export const eyeRunOf = (tr: Pick<TraceInfo, 'config' | 'sweep'> | null | undefined): number | undefined =>
  tr && isFamily(tr.sweep) ? measuredRun(tr.sweep, tr.config.sweepView) : undefined;

/**
 * Whether the eye's UI should be measured (again) for the trace `traceId`: not when the visitor set it, nor when it
 * was measured on this trace (`uiTraceId`, with or without a UI found) and, of a family, on its measured run `run`.
 */
export function eyeUiNeedsMeasure(eye: EyeConfig, traceId: string | null, run?: number): boolean {
  if (!traceId || eye.uiFrom === 'visitor') return false;
  return eye.uiTraceId !== traceId || eye.uiRun !== run;
}

/** The analog trace Eye mode folds (the chosen one, else the first visible; a missing `traceId` is none chosen). */
export function eyeTraceOf<T extends { kind: string; config: { id: string; visible: boolean } }>(traces: readonly T[], figure: Pick<FigureConfig, 'mode' | 'histogram' | 'eye'>): T | null {
  if (figure.mode !== 'eye') return null;
  const used = pickModeTrace(traces, { mode: 'eye', histogram: figure.histogram, eye: { ...figure.eye, traceId: figure.eye.traceId ?? null } });
  return used && used.kind === 'analog' ? used : null;
}

/** Whether the eye's fold waits for its measured UI: Eye mode on an analog trace whose UI is still to be measured. */
export function eyeFoldHeld(figure: Pick<FigureConfig, 'mode' | 'eye'>, traceId: string | null, run?: number): boolean {
  return figure.mode === 'eye' && eyeUiNeedsMeasure(figure.eye, traceId, run);
}

/**
 * N5: the eye lanes after the first (modeTraces.ts) whose UI is still to be measured on their own analog trace, as a
 * key ('' when none): the core gets those lanes held (`lane.hold`), as the first lane's `eye.hold`.
 */
export function eyeLanesHeld<T extends Pick<TraceInfo, 'kind' | 'config' | 'sweep'>>(traces: readonly T[], figure: Pick<FigureConfig, 'mode' | 'eye'>): string {
  if (figure.mode !== 'eye' || !figure.eye.lanes?.length) return '';
  const out: string[] = [];
  for (const lane of figure.eye.lanes) {
    const tr = traces.find((t) => t.config.id === lane.traceId && t.config.visible);
    if (tr && tr.kind === 'analog' && lane.uiFrom !== 'visitor' && (lane.uiTraceId !== lane.traceId || lane.uiRun !== eyeRunOf(tr))) out.push(lane.traceId);
  }
  return out.join(',');
}

/** N5: the eye with the lanes named in `held` (eyeLanesHeld) held. */
export function withLanesHeld(eye: EyeConfig, held: string): EyeConfig {
  if (!held || !eye.lanes) return eye;
  const ids = new Set(held.split(','));
  return { ...eye, lanes: eye.lanes.map((l) => (ids.has(l.traceId) ? { ...l, hold: true } : l)) };
}
