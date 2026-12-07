/**
 * What Send to FFT sends (O1 item 5), framework-free: the plan of a send (how many samples reach the FFT tool and at
 * what rate, as `buildFftHandoff` makes them), the words that say it, whether the visitor is asked first, and the
 * range choice kept for the session. The data core's `sendPlan` analysis finds the range's samples (`sendSpan` in
 * worker/exportJobs.ts, a binary search on a sorted axis) and calls `planFromSpan`.
 */

import { MAX_HANDOFF_SAMPLES } from '../waveforms/handoff';

/** The X range sent: the one in view, or the whole trace. */
export type SendRange = 'view' | 'all';

/** A send's plan (the data core's `sendPlan` result). */
export interface SendPlan {
  /** Samples in the range (before any resampling). */
  inRange: number;
  /** Samples the FFT tool gets (≤ `MAX_HANDOFF_SAMPLES`). */
  sent: number;
  /** Samples per X unit of what is sent; NaN without a span. */
  rate: number;
  /** First and last X of the range's samples. */
  from: number;
  to: number;
  /** The FFT tool gets evenly spaced samples made by linear interpolation. */
  resampled: boolean;
}

/**
 * The plan of `count` samples from `x0` to `x1` (`uniform`: the axis is stored as start and step). `buildFftHandoff`
 * keeps up to 65 536 evenly spaced samples as they are and otherwise resamples to min(count, 65 536) points over the
 * same span, so the rate is (sent − 1) / span in both cases.
 */
export function planFromSpan(count: number, x0: number, x1: number, uniform: boolean): SendPlan | null {
  if (!(count >= 1) || !Number.isFinite(x0) || !Number.isFinite(x1)) return null;
  const sent = Math.min(count, MAX_HANDOFF_SAMPLES);
  const span = x1 - x0;
  return { inRange: count, sent, rate: span > 0 && sent > 1 ? (sent - 1) / span : Number.NaN, from: x0, to: x1, resampled: count > MAX_HANDOFF_SAMPLES || !uniform };
}

/** Seconds per X unit for the time units `buildFftHandoff` converts (it sends Hz); null for any other unit. */
export function secondsPerUnit(xUnit: string): number | null {
  switch (xUnit.toLowerCase()) {
    case 's': return 1;
    case 'ms': return 1e-3;
    case 'us':
    case 'µs': return 1e-6;
    case 'ns': return 1e-9;
    case 'ps': return 1e-12;
    default: return null;
  }
}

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
