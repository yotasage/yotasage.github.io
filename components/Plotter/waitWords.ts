/**
 * O3: the words of a wait (lib/plotter/waits.ts): what runs ("Fitting a Gaussian to C3") and the time left ("about 5 s
 * left"), from lib/ui/i18n/plotterWaits.ts (first load). Shared by the status line and JobBusy.
 */
import type { TFunc } from '../../lib/ui/i18n';
import { estimateTimeLeft, type TimeLeft } from '../../lib/plotter/timeLeft';
import type { WaitCount, WaitProgress, WaitWhat } from '../../lib/plotter/waits';

const KINDS = new Set([
  'measurements', 'delay', 'eye', 'stats', 'fit', 'matrixRow', 'rangeY', 'yFit', 'yFitLog', 'timing', 'bodeMargins', 'sendPlan', 'sweepEnvelope', 'sweepTable', 'join',
  'edge', 'extremum', 'peaks', 'edges', 'alignEdge', 'alignXcorr', 'riseNote', 'formula', 'slice', 'eyeFold', 'specMake', 'spectrogram', 'harmonics', 'parse', 'preview', 'workspaceSave', 'workspaceOpen',
  'sendFftOpen', 'sendFftTab',
]);
/** O3b: the export formats with words of their own ("Building the PDF"). */
const FORMATS = new Set(['png', 'svg', 'pdf', 'tikz', 'python', 'zip', 'bundle', 'csv', 'tsv']);

/** Bytes as kB, MB or GB with three figures (the load card's and the waits' sizes). */
export function bytesText(n: number): string {
  if (n < 1e3) return `${n} B`;
  const [v, u] = n < 1e6 ? [n / 1e3, 'kB'] : n < 1e9 ? [n / 1e6, 'MB'] : [n / 1e9, 'GB'];
  return `${v.toFixed(v < 10 ? 1 : 0)} ${u}`;
}

/** O3b: a count in a wait's words: "4 800" (a narrow space between thousands), "2.1 M" from 1 M on. */
export function countText(n: number): string {
  if (n >= 1e6) return `${(n / 1e6).toFixed(n < 1e7 ? 2 : 1)} M`;
  return String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, '\u202f');
}

/** O3b: what a wait counted, in words ("12.0 MB of 40.0 MB", "2.10 M of 10.0 M rows", "1 200 of 4 800 items"). */
export function countWords(t: TFunc, c: WaitCount | undefined): string | null {
  if (!c || !(c.of > 0)) return null;
  if (c.unit === 'bytes') return t('plotter.load.bytes', { read: bytesText(c.n), total: bytesText(c.of) });
  return t(`plotter.wait.count.${c.unit}`, { n: countText(c.n), of: countText(c.of) });
}

/** O3b: a file load's words: "Reading WFMSS16.FLT (40 MB)", a pair "WFMSS16 (2 files, 80 MB)", "File 2 of 3: reading …". */
function loadText(t: TFunc, w: WaitWhat): string {
  const key = `plotter.wait.kind.load${(w.files ?? 1) > 1 ? 'Pair' : ''}${(w.count ?? 1) > 1 ? 'Of' : ''}`;
  return t(key, { name: w.name ?? '', size: bytesText(w.bytes ?? 0), files: w.files ?? 1, index: w.index ?? 1, count: w.count ?? 1 });
}
const MODELS = new Set(['poly', 'exp', 'gaussian', 'damped-sine', 'power']);

/** What a wait is doing, in the page's language (without the ending "…"); `count` names a restore's datasets and size. */
export function waitWhatText(t: TFunc, w: WaitWhat, count?: WaitCount): string {
  if (w.kind === 'load') return loadText(t, w);
  if (w.kind === 'export') return t(`plotter.wait.export.${FORMATS.has(w.format ?? '') ? w.format : 'png'}`);
  // O3c: Send to FFT's preparing names the samples when the plan knew them ("Preparing C3 for the FFT tool (10.0 M samples)").
  if (w.kind === 'sendFft') return t(w.samples ? 'plotter.wait.kind.sendFft' : 'plotter.wait.kind.sendFftPlain', { trace: w.trace ?? '', samples: countText(w.samples ?? 0) });
  if (w.kind === 'restore') {
    const sets = count?.sets ?? 0;
    return sets > 0 ? t(sets === 1 ? 'plotter.wait.kind.restoreOne' : 'plotter.wait.kind.restoreOf', { sets, size: bytesText(count?.of ?? 0) }) : t('plotter.wait.kind.restore');
  }
  const kind = KINDS.has(w.kind) ? w.kind : 'other';
  const model = t(`plotter.wait.model.${MODELS.has(w.model ?? '') ? w.model : 'poly'}`);
  return t(`plotter.wait.kind.${kind}`, { trace: w.trace ?? '', ref: w.ref ?? '', model, name: w.name ?? w.trace ?? '', size: bytesText(w.bytes ?? 0) });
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
