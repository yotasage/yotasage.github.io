/**
 * What Send to FFT sends (O1 item 5; O1d-1 item 7: every sample unless reduced; O1d-2 item 8: Quick and Advanced),
 * framework-free: the plan of a send (how many samples reach the FFT tool and at what rate, as `fftHandoffSteps` makes
 * them), the words that say it, the Advanced dialog's choices (checked by `checkSendChoice`) and their session copy.
 * The data core's `sendPlan` analysis finds the range's samples (`sendSpan` in worker/exportJobs.ts, a binary search on
 * a sorted axis) and calls `planFromSpan`.
 */

import { MAX_HANDOFF_SAMPLES, resampledCount, secondsPerXUnit, type HandoffReduction } from '../waveforms/handoff';
import { decimationPlan, MIN_REDUCE_TO } from '../waveforms/decimate';
import type { HandoffRange } from '../waveforms/fftChannel';
import { parseEngNumber } from './types';

/** The X range sent: the one in view, the whole trace, between cursors A and B, or typed start and end. */
export type SendRange = HandoffRange;
export const SEND_RANGES: readonly SendRange[] = ['view', 'all', 'ab', 'typed'];

/** A send's plan (the data core's `sendPlan` result). */
export interface SendPlan {
  /** Samples in the range (before any resampling). */
  inRange: number;
  /** Samples the FFT tool gets: every one in the range, unless reduced (or resampled to another rate). */
  sent: number;
  /** Samples per X unit of what is sent; NaN without a span. */
  rate: number;
  /** The range's average rate in samples per X unit ((inRange − 1) / span); NaN without a span. */
  avgRate: number;
  /** First and last X of the range's samples. */
  from: number;
  to: number;
  /** The FFT tool gets evenly spaced samples made by linear interpolation (the axis is not stored as start and step). */
  resampled: boolean;
  /** How the samples are reduced (as the payload says it). */
  reduction: HandoffReduction;
  /** Bytes of the samples sent (32-bit samples stay 32-bit unless decimated, which gives 64-bit). */
  bytes: number;
}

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

/** The Advanced dialog's choices (O1d-2), kept for the session; the fields hold the text as typed. The dialog starts on the active (or right-clicked) trace. */
export interface SendChoice {
  range: SendRange;
  /** Typed start and end (SI prefixes as elsewhere in the plotter: "1.5m", "20 µs"). */
  from: string;
  to: string;
  /** Reduce to `reduceTo` samples by decimation (else every sample). */
  reduce: boolean;
  reduceTo: string;
  /** The rate of the uniform grid for samples that are not evenly spaced, in S/s on a time axis (else S per X unit); empty: their average rate. */
  rate: string;
}

export const DEFAULT_SEND_CHOICE: Readonly<SendChoice> = { range: 'view', from: '', to: '', reduce: false, reduceTo: '65536', rate: '' };

/** What `checkSendChoice` reads besides the choice: the X range in view (null: not zoomed), cursors A and B (null: not both placed), the X unit. */
export interface SendContext {
  view: readonly [number, number] | null;
  cursors: readonly [number, number] | null;
  xUnit: string;
}

/** A choice made into a send: the range the core reads, its kind as the FFT tool's note says it, and the options. */
export interface CheckedSend {
  ok: boolean;
  /** The range's kind as sent ('view' without a zoom is the whole trace). */
  range: SendRange;
  span: [number | null, number | null];
  reduceTo: number | null;
  /** Samples per X unit of the uniform grid for an uneven axis (null: the average rate). */
  resampleRate: number | null;
  /** i18n keys of what is wrong, by field. */
  errors: { range?: string; reduce?: string; rate?: string };
}

/** A sample count as typed ("65536", "65 536", "64k"), or NaN. */
export function parseCount(text: string): number {
  const v = parseEngNumber(text.replace(/[\s\u00a0\u2009\u202f]/g, ''));
  return v !== null && Number.isInteger(v) ? v : Number.NaN;
}

/** A rate as typed, in samples per X unit (S/s converted on a time axis), or NaN; empty: null. */
export function parseRate(text: string, xUnit: string): number | null {
  const t = text.trim();
  if (!t) return null;
  // "1 MS/s", "250 kSa/s", "1e6 sps": the unit goes, the prefix stays.
  const v = parseEngNumber(t.replace(/\s*(?:S\/s|Sa\/s|sps|S)$/, ''));
  if (v === null || !(v > 0) || !Number.isFinite(v)) return Number.NaN;
  const r = v * (secondsPerXUnit(xUnit) ?? 1);
  return r > 0 && Number.isFinite(r) ? r : Number.NaN;
}

/**
 * The Advanced dialog's choice made into a send (and what is wrong with it): the range (the view's when zoomed, else
 * the whole trace; A–B only with both cursors placed; typed ends parsed with SI prefixes, in either order, not equal),
 * the reduction (a whole number from `MIN_REDUCE_TO` to `MAX_HANDOFF_SAMPLES`) and the rate for uneven samples.
 * Quick sends use it with `quick` (every sample at the average rate; a range that cannot be used falls back to the
 * X range in view).
 */
export function checkSendChoice(c: SendChoice, ctx: SendContext, quick = false): CheckedSend {
  const errors: CheckedSend['errors'] = {};
  const view = (): Pick<CheckedSend, 'range' | 'span'> => (ctx.view ? { range: 'view', span: [ctx.view[0], ctx.view[1]] } : { range: 'all', span: [null, null] });
  let r: Pick<CheckedSend, 'range' | 'span'>;
  switch (c.range) {
    case 'all':
      r = { range: 'all', span: [null, null] };
      break;
    case 'ab': {
      const ab = ctx.cursors;
      if (ab && Number.isFinite(ab[0]) && Number.isFinite(ab[1]) && ab[0] !== ab[1]) r = { range: 'ab', span: [Math.min(ab[0], ab[1]), Math.max(ab[0], ab[1])] };
      else {
        errors.range = 'plotter.send.errAb';
        r = view();
      }
      break;
    }
    case 'typed': {
      const a = parseEngNumber(c.from);
      const b = parseEngNumber(c.to);
      if (a !== null && b !== null && Number.isFinite(a) && Number.isFinite(b) && a !== b) r = { range: 'typed', span: [Math.min(a, b), Math.max(a, b)] };
      else {
        errors.range = 'plotter.send.errTyped';
        r = view();
      }
      break;
    }
    default:
      r = view();
  }
  let reduceTo: number | null = null;
  let resampleRate: number | null = null;
  if (!quick) {
    if (c.reduce) {
      const n = parseCount(c.reduceTo);
      if (n >= MIN_REDUCE_TO && n <= MAX_HANDOFF_SAMPLES) reduceTo = n;
      else errors.reduce = 'plotter.send.errReduce';
    }
    const rate = parseRate(c.rate, ctx.xUnit);
    if (rate !== null && Number.isNaN(rate)) errors.rate = 'plotter.send.errRate';
    else resampleRate = rate;
  }
  if (quick) delete errors.range;
  return { ok: Object.keys(errors).length === 0, ...r, reduceTo, resampleRate, errors };
}

/** The session's choices (the Advanced dialog's last Send). The key has the plotter's `ys.plotter.` prefix (L3); O1b stored the range alone there. */
export const SEND_CHOICE_KEY = 'ys.plotter.sendFft.v1';

/** Longest text kept in a field (a typed number never needs more). */
const FIELD_MAX = 40;

/** The session's choices, every field checked (anything else, or a store that throws, gives the defaults). */
export function loadSendChoice(store: Pick<Storage, 'getItem'> | null): SendChoice {
  let raw: string | null = null;
  try {
    raw = store?.getItem(SEND_CHOICE_KEY) ?? null;
  } catch {
    raw = null;
  }
  const out: SendChoice = { ...DEFAULT_SEND_CHOICE };
  if (raw === null || raw.length > 2000) return out;
  // O1b stored the range alone.
  if (raw === 'all' || raw === 'view') return { ...out, range: raw };
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return out;
  }
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return out;
  const o = v as Record<string, unknown>;
  const own = (k: string): unknown => (Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);
  const text = (k: string): string | null => {
    const x = own(k);
    return typeof x === 'string' && x.length <= FIELD_MAX ? x : null;
  };
  const range = own('range');
  if (typeof range === 'string' && (SEND_RANGES as readonly string[]).includes(range)) out.range = range as SendRange;
  if (typeof own('reduce') === 'boolean') out.reduce = own('reduce') as boolean;
  out.from = text('from') ?? out.from;
  out.to = text('to') ?? out.to;
  out.reduceTo = text('reduceTo') ?? out.reduceTo;
  out.rate = text('rate') ?? out.rate;
  return out;
}

export function saveSendChoice(store: Pick<Storage, 'setItem'> | null, c: SendChoice): void {
  try {
    store?.setItem(SEND_CHOICE_KEY, JSON.stringify({ range: c.range, from: c.from.slice(0, FIELD_MAX), to: c.to.slice(0, FIELD_MAX), reduce: c.reduce, reduceTo: c.reduceTo.slice(0, FIELD_MAX), rate: c.rate.slice(0, FIELD_MAX) }));
  } catch {
    /* storage refused: the choice lasts until the page closes */
  }
}
