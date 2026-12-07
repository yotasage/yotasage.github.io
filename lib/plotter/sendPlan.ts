// The plan of a Send to FFT in the data core (`sendPlan` analysis, worker/exportJobs.ts): apart from sendFft.ts so that
// decimate.ts stays out of the plotter page's first load (P5c).

import type { HandoffReduction } from '../waveforms/handoffBase';
import { decimationPlan } from '../waveforms/decimate';
import type { SendPlan } from './sendFft';

/**
 * The plan of `count` samples from `x0` to `x1` (`uniform`: the axis is stored as start and step), as
 * `fftHandoffSteps` makes it: every sample (resampled to as many evenly spaced points when not uniform), or with
 * `reduceTo` decimated by the factor of `decimationPlan`; the rate is (count − 1) / span / factor.
 */
export function planFromSpan(count: number, x0: number, x1: number, uniform: boolean, reduceTo: number | null = null): SendPlan | null {
  if (!(count >= 1) || !Number.isFinite(x0) || !Number.isFinite(x1)) return null;
  const d = decimationPlan(count, reduceTo);
  const span = x1 - x0;
  const reduction: HandoffReduction = !uniform ? { kind: 'resampled', factor: d.factor } : d.factor > 1 ? { kind: 'decimated', factor: d.factor } : { kind: 'none' };
  return { inRange: count, sent: d.out, rate: span > 0 && count > 1 ? (count - 1) / span / d.factor : Number.NaN, from: x0, to: x1, resampled: !uniform, reduction };
}
