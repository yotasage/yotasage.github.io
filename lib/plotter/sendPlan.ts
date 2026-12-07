// The plan of a Send to FFT in the data core (`sendPlan` analysis, worker/exportJobs.ts): apart from sendFft.ts so that
// handoff.ts and decimate.ts stay out of the plotter page's first load (P5c).

import { resampledCount, type HandoffReduction } from '../waveforms/handoff';
import { decimationPlan } from '../waveforms/decimate';
import type { SendPlan } from './sendFft';

/**
 * The plan of `count` samples from `x0` to `x1` (`uniform`: the axis is stored as start and step), as
 * `fftHandoffSteps` makes it: every sample (an uneven axis resampled to as many evenly spaced points, or to
 * `resampleRate` per X unit by `resampledCount`), then with `reduceTo` decimated by the factor of `decimationPlan`;
 * the rate is (points − 1) / span / factor. `f32`: the trace's samples are stored as 32-bit floats.
 */
export function planFromSpan(count: number, x0: number, x1: number, uniform: boolean, reduceTo: number | null = null, resampleRate: number | null = null, f32 = false): SendPlan | null {
  if (!(count >= 1) || !Number.isFinite(x0) || !Number.isFinite(x1)) return null;
  const span = x1 - x0;
  const m = uniform ? count : resampledCount(count, span, resampleRate);
  const d = decimationPlan(m, reduceTo);
  const reduction: HandoffReduction = !uniform ? { kind: 'resampled', factor: d.factor } : d.factor > 1 ? { kind: 'decimated', factor: d.factor } : { kind: 'none' };
  const spans = span > 0;
  return {
    inRange: count,
    sent: d.out,
    rate: spans && m > 1 ? (m - 1) / span / d.factor : Number.NaN,
    avgRate: spans && count > 1 ? (count - 1) / span : Number.NaN,
    from: x0,
    to: x1,
    resampled: !uniform,
    reduction,
    bytes: d.out * (f32 && d.factor === 1 ? 4 : 8),
  };
}
