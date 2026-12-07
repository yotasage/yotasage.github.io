/**
 * The busy note of a running data-core job (O2b; the owner, 2026-12-07: say what runs, how far it is and about how
 * long is left). It names the work ("Counting edges of C3 − C4…"), shows the share done as a percentage and a bar once
 * the job reports it (`jobProgress`, `useHostJobsProgress`), an indeterminate bar before or for a job that does not
 * report, and, once the job has run for a second with countable progress, a rounded time left from the rate so far.
 * A `role=status` region (polite), so a screen reader hears it once; the result area around it carries `aria-busy`.
 * Made to be reused by O3's indicator for every plotter calculation: it needs only a label and a `JobProgress`.
 */
import { useEffect, useState } from 'react';
import { useI18n, type TFunc } from '../../lib/ui/i18n';
import css from '../../styles/PlotterEdges.module.css';
import type { JobProgress } from './useHostJob';
import '../../lib/ui/i18nRegister/plotterEdges';

/** Shown only after the job has run this long with countable progress (a short job never shows a guess). */
export const TIME_LEFT_AFTER_MS = 1000;

/** The time left from the rate so far, rounded ("about 5 s left"), or null when not countable yet. */
export function timeLeftText(t: TFunc, p: JobProgress, now: number): string | null {
  const elapsed = now - p.startedAt;
  if (p.done === null || p.done < 0.02 || p.done >= 1 || elapsed < TIME_LEFT_AFTER_MS) return null;
  const left = (elapsed * (1 - p.done)) / p.done / 1000;
  if (left < 0.5) return null;
  const time =
    left < 10
      ? t('plotter.job.seconds', { n: Math.max(1, Math.round(left)) })
      : left < 60
        ? t('plotter.job.seconds', { n: Math.round(left / 5) * 5 })
        : t('plotter.job.minutes', { n: Math.round(left / 60) });
  return t('plotter.job.left', { time });
}

export default function JobBusy({ what, progress, testId }: { what: string; progress: JobProgress | null; testId?: string }) {
  const { t } = useI18n();
  // A clock for the time left while no report arrives (twice a second; only while shown).
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    const id = setInterval(() => setNow(performance.now()), 500);
    return () => clearInterval(id);
  }, []);
  const done = progress?.done ?? null;
  const pct = done === null ? null : Math.floor(done * 100);
  const left = progress ? timeLeftText(t, progress, Math.max(now, performance.now())) : null;
  return (
    <div className={css.busy} role="status" aria-live="polite" data-testid={testId} data-busy="true" data-progress={pct ?? ''}>
      <span className={css.busyText}>
        <span className={css.busyWhat}>{what}…</span>
        {pct !== null && <span className={css.busyPct}>{t('plotter.job.percent', { pct })}</span>}
        {left && <span className={css.busyLeft}>{left}</span>}
      </span>
      {done === null ? <progress className={css.busyBar} aria-label={what} /> : <progress className={css.busyBar} aria-label={what} max={1} value={done} />}
    </div>
  );
}
