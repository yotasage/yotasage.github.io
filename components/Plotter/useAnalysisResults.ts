/**
 * The Analysis panel's results (F10). Each is asked of the data core only while its tab is open (P3c2: sliced
 * jobs in the worker, cached on the page, cancelled when no longer wanted; the cursors' samples from the core's
 * `cursors` query) and reads a measurement range that settles 120 ms after the view or the cursors stop moving, so
 * pans, wheel bursts and cursor drags never ask for full-array work per frame. The numbers are those of the
 * one-step functions (bit for bit, lib/plotter/worker/sliced.test.ts).
 */
import { useEffect, useMemo, useState } from 'react';
import type { ScientificFitResult } from '../../lib/plotter/curveFit';
import type { evaluateEyeMask } from '../../lib/plotter/eyePersistence';
import { eyeFoldHeld, eyeRunOf, eyeTraceOf } from '../../lib/plotter/eyeHold';
import type { computeEyeDiagram, computePropagationDelay, computeWaveformMeasurements } from '../../lib/plotter/measurements';
import type { computeStats } from '../../lib/plotter/stats';
import type { CursorRow } from '../../lib/plotter/worker/protocol';
import { CursorSnapMode, CursorState, FigureConfig } from '../../lib/plotter/types';
import type { PlotHostLink } from './usePlotHost';
import { jobSpec, keyRange, placeJob, useHostJobsProgress } from './useHostJob';
import { isFamily, measuredLabel, readRun } from '../../lib/plotter/sweepView';
import { cursorAsk } from './hostQuery';
import type { PageTrace } from '../../lib/plotter/traceResolve';

type Measurements = ReturnType<typeof computeWaveformMeasurements>;
type Delay = ReturnType<typeof computePropagationDelay>;
type EyeResult = { metrics: NonNullable<ReturnType<typeof computeEyeDiagram>>['metrics']; mask: ReturnType<typeof evaluateEyeMask> };
type Stats = ReturnType<typeof computeStats>;
/** The fit as the core posts it (without `evaluate`, which the panel does not call). */
type Fit = Omit<ScientificFitResult, 'evaluate'>;
interface CursorReply {
  a: { traceId: string | null; y: number };
  b: { traceId: string | null; y: number };
  rows: CursorRow[];
  at: [number, number];
}

export type AnalysisTab = 'measurements' | 'matrix' | 'stats' | 'calc' | 'packets' | 'code';
export type RangeScope = 'full' | 'cursors' | 'visible';

export const SETTLE_MS = 120;

/** `value` once it has not changed for `ms` (the first value at once). */
export function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    if (Object.is(value, settled)) return undefined;
    const id = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(id);
  }, [value, settled, ms]);
  return settled;
}

/**
 * The measurement range of `rangeScope` as a job key's range: each bound settled while the scope is chosen at once, so
 * a pan or a cursor drag moves it only once things rest (and never for the full scope). Shared by the dock and the
 * measurement chips on the plot (U4b), so both ask the same job and show the same numbers.
 */
export function useAnalysisRange(figure: FigureConfig, cursors: CursorState, rangeScope: RangeScope): ReturnType<typeof keyRange> {
  const xLo = useSettled(figure.xLim ? Math.min(figure.xLim[0], figure.xLim[1]) : undefined, SETTLE_MS);
  const xHi = useSettled(figure.xLim ? Math.max(figure.xLim[0], figure.xLim[1]) : undefined, SETTLE_MS);
  const cLo = useSettled(Math.min(cursors.a, cursors.b), SETTLE_MS);
  const cHi = useSettled(Math.max(cursors.a, cursors.b), SETTLE_MS);
  const byCursors = rangeScope === 'cursors' && cursors.enabled;
  const byView = !byCursors && rangeScope === 'visible' && xLo !== undefined && xHi !== undefined;
  const rangeLo = byCursors ? cLo : byView ? xLo : undefined;
  const rangeHi = byCursors ? cHi : byView ? xHi : undefined;
  return keyRange(rangeLo, rangeHi);
}

export function useAnalysisResults(opts: {
  plotHost: PlotHostLink;
  tab: AnalysisTab;
  traces: PageTrace[];
  activeTrace: PageTrace | null;
  figure: FigureConfig;
  cursors: CursorState;
  rangeScope: RangeScope;
  delayRefId: string;
}) {
  const { plotHost, tab, traces, activeTrace, figure, cursors, rangeScope, delayRefId } = opts;
  const onMeasure = tab === 'measurements';
  const onStats = tab === 'stats';

  const analogTraces = useMemo(() => traces.filter((tr) => tr.kind === 'analog' && tr.config.visible), [traces]);
  const derivedTraces = useMemo(() => traces.filter((tr) => Boolean(tr.config.expression)), [traces]);

  const range = useAnalysisRange(figure, cursors, rangeScope);

  const snapMode: CursorSnapMode = cursors.snapMode ?? 'free';
  const analogActive = activeTrace && activeTrace.kind === 'analog' ? activeTrace : null;

  // The cursors' samples and the cursor table from the core's `cursors` query (one in flight; the newest waits).
  const [cursorReply, setCursorReply] = useState<CursorReply | null>(null);
  const wantRows = onMeasure && cursors.enabled && analogTraces.length >= 2;
  useEffect(() => {
    if (!onMeasure || !analogActive) return undefined;
    let live = true;
    void plotHost.cursorQuery
      .ask('panel', cursorAsk(cursors, analogActive.config.id, wantRows))
      .then((r) => {
        if (live && r) setCursorReply({ a: r.a, b: r.b, rows: r.rows, at: [cursors.a, cursors.b] });
      });
    return () => {
      live = false;
    };
  }, [plotHost, onMeasure, analogActive, cursors.a, cursors.b, cursors.aTraceId, cursors.bTraceId, cursors.aRun, cursors.bRun, snapMode, wantRows, traces]);

  const cursorReadout = useMemo(() => {
    if (!onMeasure || !analogActive || !cursorReply) return null;
    const ya = cursorReply.a.y;
    const yb = cursorReply.b.y;
    const dx = cursors.b - cursors.a;
    const dy = yb - ya;
    const freq = Math.abs(dx) > 1e-18 ? 1 / Math.abs(dx) : Number.NaN;
    const slope = Math.abs(dx) > 1e-18 ? dy / dx : Number.NaN;
    // BL769: a cursor on the trace it snapped to reads, and is named by, the run it snapped to (queries.ts `resolveCursorSample`).
    const label = (id: string | null, own: string | null | undefined, run: number | undefined) => {
      const tr = traces.find((t) => t.config.id === id) ?? analogActive;
      const snapped = snapMode === 'closest' && !!own && own === id;
      return measuredLabel(tr, snapped && isFamily(tr.sweep) ? readRun(tr.sweep, tr.config.sweepView, run) : undefined);
    };
    return { ya, yb, dx, dy, freq, slope, labelA: label(cursorReply.a.traceId, cursors.aTraceId, cursors.aRun), labelB: label(cursorReply.b.traceId, cursors.bTraceId, cursors.bRun) };
  }, [onMeasure, analogActive, cursors, cursorReply, traces, snapMode]);

  const cursorTableRows = useMemo(() => {
    if (!wantRows || !cursorReply) return [];
    const out: Array<{ tr: PageTrace; ya: number; yb: number; dy: number; slope: number }> = [];
    for (const row of cursorReply.rows) {
      const tr = analogTraces.find((t) => t.config.id === row.traceId);
      if (tr) out.push({ tr, ya: row.ya, yb: row.yb, dy: row.dy, slope: row.slope });
    }
    return out;
  }, [wantRows, cursorReply, analogTraces]);

  // Every full-array result is a sliced job in the core (useHostJob.ts); `undefined` while it runs shows nothing.
  const activeId = analogActive?.config.id;
  const refTrace = analogActive
    ? (analogTraces.find((tr) => tr.config.id === delayRefId) ?? analogTraces.find((tr) => tr.config.id !== activeId) ?? null)
    : null;
  // The eye tiles measure the trace the Eye mode draws (F15), not the Analysis card's active trace.
  // O2c: a missing `traceId` (none chosen yet) is the first visible trace, as the eye draws it.
  // O2d: no eye job while the UI is measured (eyeHold.ts): it would fold at a UI about to be replaced.
  const eyeAnalog = eyeTraceOf(traces, figure);
  const eyeHeld = eyeFoldHeld(figure, eyeAnalog?.config.id ?? null, eyeRunOf(eyeAnalog));
  const specs = [
    onMeasure ? jobSpec(plotHost, 'measurements', analogActive, range) : null,
    onMeasure && refTrace ? jobSpec(plotHost, 'delay', analogActive, null, { ref: refTrace }) : null,
    onMeasure && !eyeHeld ? jobSpec(plotHost, 'eye', eyeAnalog, null, { params: { eye: figure.eye } }) : null,
    onStats ? jobSpec(plotHost, 'stats', analogActive, range) : null,
    onStats ? jobSpec(plotHost, 'fit', analogActive, range, { params: { regression: figure.regression } }) : null,
  ];
  // O3: each place shows its job running (JobBusy) or cancelled from the status line (Run again), never older numbers.
  const jr = useHostJobsProgress<unknown>(plotHost, specs);
  const [measurements, delayMeas, eyeResult, stats, regression] = jr.values as unknown as [Measurements | null | undefined, Delay | null | undefined, EyeResult | null | undefined, Stats | null | undefined, Fit | null | undefined];
  const jobs = {
    measurements: placeJob(jr, specs, 0),
    delay: placeJob(jr, specs, 1),
    eye: placeJob(jr, specs, 2),
    stats: placeJob(jr, specs, 3),
    fit: placeJob(jr, specs, 4),
  };

  return {
    analogTraces,
    derivedTraces,
    range,
    snapMode,
    cursorReadout,
    cursorTableRows,
    measurements: measurements ?? null,
    delayMeas: delayMeas ?? null,
    eyeMetrics: eyeResult?.metrics ?? null,
    eyeMaskRes: eyeResult?.mask ?? null,
    stats: stats ?? null,
    regression: regression ?? null,
    jobs,
  };
}
