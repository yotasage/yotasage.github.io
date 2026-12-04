/**
 * The Analysis panel's computations (F10). Each runs only while its tab is open, is keyed on the trace's data
 * (its arrays) rather than the trace object, and reads a measurement range that settles 120 ms after the view or
 * the cursors stop moving, so pans, wheel bursts and cursor drags never redo full-array work per frame. Once
 * settled, every number is the one the panel showed before.
 */
import { useEffect, useMemo, useState } from 'react';
import { computeScientificFit } from '../../lib/plotter/curveFit';
import { evaluateEyeMask } from '../../lib/plotter/eyePersistence';
import { resolveCursorSample } from '../../lib/plotter/interaction';
import { pickModeTrace } from '../../lib/plotter/layout';
import { computeEyeDiagram, computePropagationDelay, computeWaveformMeasurements } from '../../lib/plotter/measurements';
import { traceSampleAt, traceSamples, traceTimes } from '../../lib/plotter/traceData';
import { computeStats } from '../../lib/plotter/stats';
import { CurveFitModel, CursorSnapMode, CursorState, FigureConfig, ResolvedTrace } from '../../lib/plotter/types';

export type AnalysisTab = 'measurements' | 'matrix' | 'stats' | 'calc' | 'style';
export type RangeScope = 'full' | 'cursors' | 'visible';

export const SETTLE_MS = 120;
const FULL_RANGE: [number | undefined, number | undefined] = [undefined, undefined];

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

/** Min and max of the finite samples in [lo, hi], as `computeStats` finds them, without copying or sorting. */
export function rangeYMinMax(
  tr: ResolvedTrace | null,
  lo: number | undefined,
  hi: number | undefined
): { min: number; max: number } | null {
  if (!tr || tr.kind !== 'analog') return null;
  const { x, y } = tr;
  const n = Math.min(x.length, y.length);
  let min = Infinity;
  let max = -Infinity;
  let count = 0;
  for (let i = 0; i < n; i++) {
    const xv = x[i];
    const yv = y[i];
    if (!Number.isFinite(xv) || !Number.isFinite(yv)) continue;
    if (lo !== undefined && xv < lo) continue;
    if (hi !== undefined && xv > hi) continue;
    count++;
    if (yv < min) min = yv;
    if (yv > max) max = yv;
  }
  return count > 0 ? { min, max } : null;
}

export function useAnalysisResults(opts: {
  tab: AnalysisTab;
  traces: ResolvedTrace[];
  activeTrace: ResolvedTrace | null;
  figure: FigureConfig;
  cursors: CursorState;
  rangeScope: RangeScope;
  delayRefId: string;
}) {
  const { tab, traces, activeTrace, figure, cursors, rangeScope, delayRefId } = opts;
  const onMeasure = tab === 'measurements';
  const onStats = tab === 'stats';

  const analogTraces = useMemo(() => traces.filter((tr) => tr.kind === 'analog' && tr.config.visible), [traces]);
  const derivedTraces = useMemo(() => traces.filter((tr) => Boolean(tr.config.expression)), [traces]);

  // The range: primitives, each bound settled while the scope is chosen at once, so a pan or a cursor drag
  // moves it only once things rest (and never for the full scope).
  const xLo = useSettled(figure.xLim ? Math.min(figure.xLim[0], figure.xLim[1]) : undefined, SETTLE_MS);
  const xHi = useSettled(figure.xLim ? Math.max(figure.xLim[0], figure.xLim[1]) : undefined, SETTLE_MS);
  const cLo = useSettled(Math.min(cursors.a, cursors.b), SETTLE_MS);
  const cHi = useSettled(Math.max(cursors.a, cursors.b), SETTLE_MS);
  const byCursors = rangeScope === 'cursors' && cursors.enabled;
  const byView = !byCursors && rangeScope === 'visible' && xLo !== undefined && xHi !== undefined;
  const rangeLo = byCursors ? cLo : byView ? xLo : undefined;
  const rangeHi = byCursors ? cHi : byView ? xHi : undefined;
  const rangeBounds = useMemo<[number | undefined, number | undefined]>(
    () => (rangeLo === undefined && rangeHi === undefined ? FULL_RANGE : [rangeLo, rangeHi]),
    [rangeLo, rangeHi]
  );

  const snapMode: CursorSnapMode = cursors.snapMode ?? 'free';
  const analogActive = activeTrace && activeTrace.kind === 'analog' ? activeTrace : null;
  // Analyses read float64 copies of the transformed data (materialised once per channel and transform), only when shown.
  // Measurements and delay read the stored values and a uniform axis as start and step (no copies); statistics and
  // fits sort or solve on float64 copies, made only while the Stats tab is open.
  const ax = onStats ? analogActive?.x : undefined;
  const ay = onStats ? analogActive?.y : undefined;

  const cursorReadout = useMemo(() => {
    if (!onMeasure || !analogActive) return null;
    const sA = resolveCursorSample(cursors.a, cursors.aTraceId, snapMode, analogActive, traces);
    const sB = resolveCursorSample(cursors.b, cursors.bTraceId, snapMode, analogActive, traces);
    const ya = sA.y;
    const yb = sB.y;
    const dx = cursors.b - cursors.a;
    const dy = yb - ya;
    const freq = Math.abs(dx) > 1e-18 ? 1 / Math.abs(dx) : Number.NaN;
    const slope = Math.abs(dx) > 1e-18 ? dy / dx : Number.NaN;
    return {
      ya,
      yb,
      dx,
      dy,
      freq,
      slope,
      labelA: sA.trace?.config.label ?? analogActive.config.label,
      labelB: sB.trace?.config.label ?? analogActive.config.label,
    };
  }, [onMeasure, analogActive, cursors, snapMode, traces]);

  const cursorTableRows = useMemo(() => {
    if (!onMeasure || !cursors.enabled || analogTraces.length < 2) return [];
    const dx = cursors.b - cursors.a;
    return analogTraces.map((tr) => {
      const ya = traceSampleAt(tr, cursors.a);
      const yb = traceSampleAt(tr, cursors.b);
      const dy = Number.isFinite(ya) && Number.isFinite(yb) ? yb - ya : Number.NaN;
      const slope = Number.isFinite(dy) && Math.abs(dx) > 1e-18 ? dy / dx : Number.NaN;
      return { tr, ya, yb, dy, slope };
    });
  }, [onMeasure, analogTraces, cursors]);

  const measurements = useMemo(() => {
    if (!onMeasure || !analogActive) return null;
    return computeWaveformMeasurements(traceTimes(analogActive), traceSamples(analogActive), rangeBounds[0], rangeBounds[1]);
  }, [onMeasure, analogActive, rangeBounds]);

  const activeId = analogActive?.config.id;
  const refTrace = analogActive
    ? (analogTraces.find((tr) => tr.config.id === delayRefId) ?? analogTraces.find((tr) => tr.config.id !== activeId) ?? null)
    : null;
  const delayMeas = useMemo(() => {
    if (!onMeasure || !analogActive || !refTrace) return null;
    return computePropagationDelay(traceTimes(refTrace), traceSamples(refTrace), traceTimes(analogActive), traceSamples(analogActive));
  }, [onMeasure, analogActive, refTrace]);

  // The eye tiles measure the trace the Eye mode draws (F15), not the Analysis card's active trace.
  const eyeTrace = figure.mode === 'eye' ? pickModeTrace(traces, figure) : null;
  const ex = onMeasure && eyeTrace && eyeTrace.kind === 'analog' ? eyeTrace.x : undefined;
  const ey = onMeasure && eyeTrace && eyeTrace.kind === 'analog' ? eyeTrace.y : undefined;
  const eyeCfg = figure.eye;
  const eyeResult = useMemo(() => {
    if (!onMeasure || !ex || !ey) return null;
    const data = computeEyeDiagram(ex, ey, eyeCfg);
    if (!data) return null;
    const mask = evaluateEyeMask(data.segments, eyeCfg, data.metrics);
    return { metrics: data.metrics, mask };
  }, [onMeasure, ex, ey, eyeCfg]);

  const stats = useMemo(() => {
    if (!onStats || !ax || !ay) return null;
    return computeStats(ax, ay, rangeBounds[0], rangeBounds[1]);
  }, [onStats, ax, ay, rangeBounds]);

  const fitModel: CurveFitModel = figure.regression.model ?? 'poly';
  const fitDegree = figure.regression.degree;
  const regression = useMemo(() => {
    if (!onStats || !ax || !ay) return null;
    return computeScientificFit(ax, ay, fitModel, fitDegree, rangeBounds[0], rangeBounds[1]);
  }, [onStats, ax, ay, fitModel, fitDegree, rangeBounds]);

  return {
    analogTraces,
    derivedTraces,
    rangeBounds,
    snapMode,
    cursorReadout,
    cursorTableRows,
    measurements,
    delayMeas,
    eyeMetrics: eyeResult?.metrics ?? null,
    eyeMaskRes: eyeResult?.mask ?? null,
    stats,
    regression,
  };
}
