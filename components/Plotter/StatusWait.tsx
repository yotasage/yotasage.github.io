/**
 * O3: the status line's one item for everything that runs (the owner, 2026-12-07: a calculation "should be shown
 * anywhere clearly" with its progress and "a sense of how long it might take"): the longest-running wait of the
 * page's registry (lib/plotter/waits.ts) that has run 150 ms ("Fitting a Gaussian to C3 · 42 % · about 3 s left"),
 * "+2 more" when several run (their words as the tooltip), a thin bar (moving when the share cannot be counted, still
 * with Reduced Motion), and Cancel (×; Escape while the item has focus) where the wait can be cancelled; the result
 * place then says "Cancelled" with Run again. Hidden while nothing has run 150 ms (no flicker). First load.
 */
import { useEffect, useState, type KeyboardEvent } from 'react';
import { shownWaits, SHOW_AFTER_MS, waits } from '../../lib/plotter/waits';
import { estimateTimeLeft } from '../../lib/plotter/timeLeft';
import type { TFunc } from '../../lib/ui/i18n';
import shell from '../../styles/PlotterShell.module.css';
import { IconX } from './PlotterIcons';
import { useWaits } from './useWaits';
import { countWords, timeLeftWords, waitWhatText } from './waitWords';

export default function StatusWait({ t, phone = false }: { t: TFunc; phone?: boolean }) {
  const list = useWaits();
  // A clock while anything runs: to show a wait once it has run SHOW_AFTER_MS and to count its time left down.
  const [now, setNow] = useState(() => performance.now());
  const running = list.length > 0;
  useEffect(() => {
    if (!running) return undefined;
    setNow(performance.now());
    const id = setInterval(() => setNow(performance.now()), Math.min(250, SHOW_AFTER_MS));
    return () => clearInterval(id);
  }, [running]);
  const at = Math.max(now, running ? performance.now() : now);
  const shown = shownWaits(list, at);
  const top = shown[0];
  if (!top) return null;
  const what = waitWhatText(t, top.what, top.progress.count);
  // O3b: what it counted ("12.0 MB of 40.0 MB", "2.10 M of 10.0 M rows").
  const counted = countWords(t, top.progress.count);
  const done = top.progress.done;
  const pct = done === null ? null : Math.floor(done * 100);
  const left = estimateTimeLeft(top.progress, at);
  const leftText = left ? timeLeftWords(t, left) : null;
  const others = shown.slice(1);
  const cancel = () => waits.cancel(top.id);
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && top.cancellable) {
      e.preventDefault();
      e.stopPropagation();
      cancel();
    }
  };
  return (
    <span
      className={shell.statusWait}
      role="group"
      aria-label={t('plotter.wait.region')}
      tabIndex={top.cancellable ? 0 : -1}
      onKeyDown={onKey}
      data-testid="plotter-status-wait"
      data-kind={top.what.kind}
      data-progress={pct ?? ''}
      data-left={leftText ?? ''}
      data-count={shown.length}
      data-kinds={shown.map((w) => w.what.kind).join(' ')}
      data-count-text={counted ?? ''}
      title={[what, counted ?? '', pct !== null ? t('plotter.job.percent', { pct }) : '', leftText ?? ''].filter(Boolean).join(' · ')}
    >
      {done === null ? <progress className={shell.statusWaitBar} aria-hidden="true" /> : <progress className={shell.statusWaitBar} aria-hidden="true" max={1} value={done} />}
      <span className={shell.statusWaitWhat} role="status" data-testid="plotter-status-wait-what">{what}…</span>
      {counted && !phone && <span className={shell.statusWaitNum} data-testid="plotter-status-wait-count">{counted}</span>}
      {pct !== null && <span className={shell.statusWaitNum} data-testid="plotter-status-wait-pct">{t('plotter.job.percent', { pct })}</span>}
      {leftText && !phone && <span className={shell.statusWaitNum} data-testid="plotter-status-wait-left">{leftText}</span>}
      {others.length > 0 && (
        <span className={shell.statusWaitNum} data-testid="plotter-status-wait-more" title={t('plotter.wait.moreTip', { list: others.map((w) => waitWhatText(t, w.what, w.progress.count)).join('; ') })}>
          {t('plotter.wait.more', { n: others.length })}
        </span>
      )}
      {top.cancellable && (
        <button
          type="button"
          className={shell.statusBtn}
          data-testid="plotter-status-wait-cancel"
          aria-label={t('plotter.wait.cancelTip', { what })}
          title={t('plotter.wait.cancelTip', { what })}
          onClick={cancel}
        >
          <IconX />
        </button>
      )}
    </span>
  );
}
