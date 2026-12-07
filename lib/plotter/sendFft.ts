/**
 * What Send to FFT sends (O1 item 5; O1d-1 item 7: every sample unless reduced), framework-free: the plan of a send
 * (how many samples reach the FFT tool and at what rate, as `fftHandoffSteps` makes them), the words that say it, whether the visitor is asked first, and the
 * range choice kept for the session. The data core's `sendPlan` analysis finds the range's samples (`sendSpan` in
 * worker/exportJobs.ts, a binary search on a sorted axis) and calls `planFromSpan`.
 */

import { secondsPerXUnit, type HandoffReduction } from '../waveforms/handoff';
import { decimationPlan } from '../waveforms/decimate';

/** The X range sent: the one in view, or the whole trace. */
export type SendRange = 'view' | 'all';

/** A send's plan (the data core's `sendPlan` result). */
export interface SendPlan {
  /** Samples in the range (before any resampling). */
  inRange: number;
  /** Samples the FFT tool gets: every one in the range, unless reduced. */
  sent: number;
  /** Samples per X unit of what is sent; NaN without a span. */
  rate: number;
  /** First and last X of the range's samples. */
  from: number;
  to: number;
  /** The FFT tool gets evenly spaced samples made by linear interpolation (the axis is not stored as start and step). */
  resampled: boolean;
  /** How the samples are reduced (as the payload says it). */
  reduction: HandoffReduction;
}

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

/** Seconds per X unit for the time units the payload converts (it sends Hz); null for any other unit. */
export const secondsPerUnit = secondsPerXUnit;

/** A rate in samples per X unit as text: S/s on a time axis (as the FFT tool reads it), else S/<unit>. */
export function rateText(ratePerUnit: number, xUnit: string, fmt: (v: number, unit: string) => string): string {
  if (!Number.isFinite(ratePerUnit) || ratePerUnit <= 0) return '–';
  const sec = secondsPerUnit(xUnit);
  if (sec !== null) return fmt(ratePerUnit / sec, 'S/s');
  return fmt(ratePerUnit, xUnit ? `S/${xUnit}` : 'S');
}

/** Whole numbers with thin groups of three (65 536), as the plotter's readouts. */
export function countText(n: number): string {
  return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

/** The send's words for `plotter.send.*`: trace, the range's ends, samples and rate. */
export function sendSummaryParams(
  traceName: string,
  plan: SendPlan | null,
  xUnit: string,
  fmt: (v: number, unit: string) => string
): { trace: string; from: string; to: string; samples: string; rate: string } {
  return {
    trace: traceName,
    from: plan ? fmt(plan.from, xUnit) : '',
    to: plan ? fmt(plan.to, xUnit) : '',
    samples: plan ? countText(plan.sent) : '–',
    rate: plan ? rateText(plan.rate, xUnit, fmt) : '–',
  };
}

/**
 * Whether the visitor picks trace and range in the popover before sending: several analog traces shown (which one is
 * not obvious), or a zoomed view (the view or the whole trace).
 */
export function needsSendChoice(visibleAnalog: number, zoomed: boolean): boolean {
  return visibleAnalog > 1 || zoomed;
}

/** The session's range choice (the popover's last pick). The key has the plotter's `ys.plotter.` prefix (L3). */
export const SEND_RANGE_KEY = 'ys.plotter.sendFft.v1';

export function loadSendRange(store: Pick<Storage, 'getItem'> | null): SendRange {
  try {
    return store?.getItem(SEND_RANGE_KEY) === 'all' ? 'all' : 'view';
  } catch {
    return 'view';
  }
}

export function saveSendRange(store: Pick<Storage, 'setItem'> | null, range: SendRange): void {
  try {
    store?.setItem(SEND_RANGE_KEY, range);
  } catch {
    /* storage refused: the choice lasts until the page closes */
  }
}
