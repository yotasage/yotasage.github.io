// A trace's sampling rate (O1a item 2) for the Stats tab (components/Plotter/TraceRate.tsx) and the dataset info dialog:
// apart from fitY.ts so that it loads with them, not with the page (P5c).

/** How a trace's samples are spaced in time (worker/analysis.ts `timing`, from `axisTiming.ts`). */
export interface AxisTiming {
  n: number;
  /** The axis is stored as start and step. */
  uniform: boolean;
  /** The step of a uniform axis; else (last − first) / (n − 1). NaN with fewer than two samples. */
  step: number;
  /** Smallest and largest step between neighbours (finite times only); equal to `step` on a uniform axis. */
  minStep: number;
  maxStep: number;
}

/** The statistics line of a trace's rate: a key and its parameters, or null with fewer than two samples. */
export function rateLine(
  tm: AxisTiming | null,
  xUnit: string,
  fmt: (v: number, unit: string) => string
): { key: string; params: Record<string, string> } | null {
  if (!tm || tm.n < 2 || !(Math.abs(tm.step) > 0) || !Number.isFinite(tm.step)) return null;
  // Samples per X unit: S/s for time in seconds, S/<unit> for any other unit, a plain number without one.
  const rateUnit = xUnit ? `S/${xUnit}` : '';
  const stepUnit = xUnit;
  const rate = fmt(1 / Math.abs(tm.step), rateUnit);
  if (tm.uniform) return { key: 'plotter.fitY.rateUniform', params: { rate, step: fmt(tm.step, stepUnit) } };
  return {
    key: 'plotter.fitY.rateAverage',
    params: { rate, min: fmt(tm.minStep, stepUnit), max: fmt(tm.maxStep, stepUnit) },
  };
}

/**
 * The Stats tab's rate tiles (owner, 2026-12-07: tiles like every other statistic): "Sample rate" and "Sample step" of
 * a uniform axis, "Average rate" and "Step" (min – max) of an uneven one; null with fewer than two samples.
 */
export function rateTiles(
  tm: AxisTiming | null,
  xUnit: string,
  fmt: (v: number, unit: string) => string
): { uniform: boolean; rate: string; step: string } | null {
  if (!tm || tm.n < 2 || !(Math.abs(tm.step) > 0) || !Number.isFinite(tm.step)) return null;
  const rate = fmt(1 / Math.abs(tm.step), xUnit ? `S/${xUnit}` : '');
  if (tm.uniform) return { uniform: true, rate, step: fmt(tm.step, xUnit) };
  return { uniform: false, rate, step: `${fmt(tm.minStep, xUnit)} – ${fmt(tm.maxStep, xUnit)}` };
}
