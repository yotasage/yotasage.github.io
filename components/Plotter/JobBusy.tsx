/**
 * The busy note of a running job (O2b; O3: in every result place; the owner, 2026-12-07: say what runs, how far it is
 * and about how long is left). It names the work ("Fitting a Gaussian to C3…"), shows the share done as a percentage
 * and a bar once the job reports it (`jobProgress`), a moving bar before or for a job that cannot count (a still one
 * with Reduced Motion), and the time left of lib/plotter/timeLeft.ts (the same estimate as the status line). It is laid
 * out but hidden for the wait's first `SHOW_AFTER_MS` (a short job shows nothing). A `role=status` region (polite), so
 * a screen reader hears it once; the result area around it carries `aria-busy`. `JobCancelled` is the place's note
 * after the visitor cancelled its job (status line), with Run again.
 */
import { useEffect, useState } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import { SHOW_AFTER_MS, waits, type WaitProgress } from '../../lib/plotter/waits';
import css from '../../styles/PlotterEdges.module.css';
import type { PlaceJob } from './useHostJob';
import { countWords, timeLeftText, waitWhatText } from './waitWords';
import { useWaits } from './useWaits';

export { timeLeftText };

/**
 * O3: whether a wait begun at `startedAt` is shown yet (after `SHOW_AFTER_MS`), and a clock ticking twice a second for
 * its time left while no report arrives (only while mounted).
 */
export function useWaitClock(startedAt: number | null): { shown: boolean; now: number } {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    const id = setInterval(() => setNow(performance.now()), 500);
    return () => clearInterval(id);
  }, []);
  const [shownAt, setShownAt] = useState<number | null>(null);
  useEffect(() => {
    if (startedAt === null) return undefined;
    const wait = startedAt + SHOW_AFTER_MS - performance.now();
    if (wait <= 0) {
      setShownAt(startedAt);
      return undefined;
    }
    const id = setTimeout(() => setShownAt(startedAt), wait);
    return () => clearTimeout(id);
  }, [startedAt]);
  return { shown: startedAt === null || shownAt === startedAt, now: Math.max(now, performance.now()) };
}

export default function JobBusy({ what, progress, testId }: { what: string; progress: WaitProgress | null; testId?: string }) {
  const { t } = useI18n();
  const { shown, now } = useWaitClock(progress?.startedAt ?? null);
  const done = progress?.done ?? null;
  const pct = done === null ? null : Math.floor(done * 100);
  const left = progress ? timeLeftText(t, progress, now) : null;
  const counted = countWords(t, progress?.count);
  return (
    <div
      className={css.busy}
      role="status"
      aria-live="polite"
      aria-busy="true"
      data-testid={testId}
      data-busy="true"
      data-shown={shown ? 'true' : 'false'}
      data-progress={pct ?? ''}
      data-left={left ?? ''}
      data-count-text={counted ?? ''}
    >
      <span className={css.busyText}>
        <span className={css.busyWhat}>{what}…</span>
        {counted && <span className={css.busyLeft}>{counted}</span>}
        {pct !== null && <span className={css.busyPct}>{t('plotter.job.percent', { pct })}</span>}
        {left && <span className={css.busyLeft}>{left}</span>}
      </span>
      {done === null ? <progress className={css.busyBar} aria-label={what} /> : <progress className={css.busyBar} aria-label={what} max={1} value={done} />}
    </div>
  );
}

/** O3: the note of a job the visitor cancelled ("Cancelled: Fitting a Gaussian to C3."), with Run again. */
export function JobCancelled({ what, onRetry, testId }: { what: string; onRetry: () => void; testId?: string }) {
  const { t } = useI18n();
  return (
    <div className={css.cancelled} role="status" data-testid={testId} data-cancelled="true">
      <span>{t('plotter.wait.cancelled', { what })}</span>
      <button type="button" className={css.cancelledBtn} data-testid={testId ? `${testId}-again` : undefined} onClick={onRetry}>
        {t('plotter.wait.runAgain')}
      </button>
    </div>
  );
}

/**
 * O3: a result place's job: the busy note while it runs, "Cancelled" with Run again after the visitor cancelled it,
 * nothing otherwise (the place shows its result). `testId` names the busy note; the cancelled note is `<testId>-cancelled`.
 */
export function JobStatus({ job, testId }: { job: PlaceJob; testId: string }) {
  const { t } = useI18n();
  if (job.state === 'busy') return <JobBusy what={waitWhatText(t, job.what)} progress={job.progress} testId={testId} />;
  if (job.state === 'cancelled') return <JobCancelled what={waitWhatText(t, job.what)} onRetry={job.retry} testId={`${testId}-cancelled`} />;
  return null;
}

/**
 * O3: the busy note of the newest wait of `kind` in the page's registry (the formula of the Calculator tab; O3b: a file
 * load in the Data tab, an export and the preview in the Export dialog, kinds separated by spaces), else nothing.
 */
export function WaitBusy({ kind, testId, cancel = false }: { kind: string; testId: string; cancel?: boolean }) {
  const { t } = useI18n();
  const list = useWaits();
  const kinds = kind.split(' ');
  let w = null;
  for (let i = list.length - 1; i >= 0 && !w; i--) if (kinds.includes(list[i].what.kind)) w = list[i];
  if (!w) return null;
  const busy = <JobBusy what={waitWhatText(t, w.what, w.progress.count)} progress={w.progress} testId={testId} />;
  if (!cancel || !w.cancellable) return busy;
  // O3b: the Export dialog's own Cancel beside its busy note (the status line's × does the same).
  const id = w.id;
  return (
    <div className={css.busyRow}>
      {busy}
      <button type="button" className={css.cancelledBtn} data-testid={`${testId}-cancel`} onClick={() => waits.cancel(id)}>
        {t('plotter.wait.cancel')}
      </button>
    </div>
  );
}
