/**
 * O3: the words of a wait (lib/plotter/waits.ts): what runs ("Fitting a Gaussian to C3") and the time left ("about 5 s
 * left"), from lib/ui/i18n/plotterWaits.ts (first load). Shared by the status line and JobBusy.
 */
import type { TFunc } from '../../lib/ui/i18n';
import { estimateTimeLeft, type TimeLeft } from '../../lib/plotter/timeLeft';
import type { WaitProgress, WaitWhat } from '../../lib/plotter/waits';

const KINDS = new Set([
  'measurements', 'delay', 'eye', 'stats', 'fit', 'matrixRow', 'rangeY', 'yFit', 'yFitLog', 'timing', 'bodeMargins', 'sendPlan',
  'edge', 'extremum', 'peaks', 'edges', 'riseNote', 'formula', 'slice', 'eyeFold',
]);
const MODELS = new Set(['poly', 'exp', 'gaussian', 'damped-sine', 'power']);

/** What a wait is doing, in the page's language (without the ending "…"). */
export function waitWhatText(t: TFunc, w: WaitWhat): string {
  const kind = KINDS.has(w.kind) ? w.kind : 'other';
  const model = t(`plotter.wait.model.${MODELS.has(w.model ?? '') ? w.model : 'poly'}`);
  return t(`plotter.wait.kind.${kind}`, { trace: w.trace ?? '', ref: w.ref ?? '', model, name: w.name ?? w.trace ?? '' });
}

/** "about 5 s left", "under a minute left", "about 2 min left". */
export function timeLeftWords(t: TFunc, left: TimeLeft): string {
  if (left.unit === 'underMinute') return t('plotter.job.underMinute');
  return t('plotter.job.left', { time: t(left.unit === 's' ? 'plotter.job.seconds' : 'plotter.job.minutes', { n: left.n }) });
}

/** The time left of `p` at `now` in words, or null (not countable or not steady yet). */
export function timeLeftText(t: TFunc, p: WaitProgress, now: number): string | null {
  const left = estimateTimeLeft(p, now);
  return left ? timeLeftWords(t, left) : null;
}
