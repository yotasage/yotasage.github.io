import { useEffect, useRef, useState } from 'react';
import { formatClockTime } from '../../lib/plotter/clock';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/PlotterClock.module.css';
import type { ChipBox } from './MeasureChips';
import type { ClockControls } from './useClockTime';

/**
 * Clock time on X where it shows (O4a, ux.md §1 "No forced modes"): a chip at the lower right of the lowest lane's plot
 * area naming the X axis (Clock time or Seconds); a click opens its menu: the axis switch and, with two or more dated
 * files, "Align by clock time", and with Clock time "Day marks" (O4b). When some shown data has no clock time and the axis is in seconds, a note above it
 * offers "Show clock time" (closed for this origin with ×). Every change is one undo entry (`useClockTime.ts`).
 */
export default function ClockChip({ clock, box }: { clock: ClockControls; box: ChipBox | null }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [closedFor, setClosedFor] = useState<number | null>(null);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!clock.shown || !box || clock.origin === null) return null;
  const since = formatClockTime(0, clock.origin);
  const note = clock.axis === 'seconds' && clock.undatedShown && closedFor !== clock.origin;
  const name = clock.axis === 'clock' ? t('plotter.clock.clock') : t('plotter.clock.secondsShort');
  return (
    <div
      ref={ref}
      className={styles.wrap}
      style={{ left: box.left + box.width - 6, top: box.bottom - 6 }}
      role="group"
      aria-label={t('plotter.clock.group')}
      data-testid="plotter-clock"
      data-axis={clock.axis}
      data-align={clock.aligned ? 'on' : 'off'}
    >
      {note && (
        <div className={styles.note} style={{ width: Math.max(160, Math.min(400, box.width - 12)) }} role="note" data-testid="plotter-clock-note">
          <span>{t('plotter.clock.note', { time: since })}</span>
          <span className={styles.noteActions}>
            <button type="button" className={styles.noteBtn} data-testid="plotter-clock-show" onClick={() => clock.showClock()}>
              {t('plotter.clock.show')}
            </button>
            <button type="button" className={styles.noteClose} data-testid="plotter-clock-dismiss" aria-label={t('plotter.clock.dismiss')} title={t('plotter.clock.dismiss')} onClick={() => setClosedFor(clock.origin)}>
              ×
            </button>
          </span>
        </div>
      )}
      {open && (
        <div className={styles.menu} role="menu" aria-label={t('plotter.clock.axis')} data-testid="plotter-clock-menu">
          <div className={styles.menuHead}>{t('plotter.clock.axis')}</div>
          {(['clock', 'seconds'] as const).map((a) => (
            <button
              key={a}
              type="button"
              role="menuitemradio"
              aria-checked={clock.axis === a}
              className={styles.menuItem}
              data-testid={`plotter-clock-axis-${a}`}
              title={t('plotter.clock.axisTip', { time: since })}
              onClick={() => {
                clock.setAxis(a);
                setOpen(false);
              }}
            >
              <span className={styles.mark} aria-hidden="true">{clock.axis === a ? '●' : '○'}</span>
              {t(a === 'clock' ? 'plotter.clock.clock' : 'plotter.clock.seconds')}
            </button>
          ))}
          {clock.dated > 1 && (
            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={clock.aligned}
              className={styles.menuItem}
              data-testid="plotter-clock-align"
              title={t('plotter.clock.alignTip')}
              onClick={() => {
                clock.setAlign(!clock.aligned);
                setOpen(false);
              }}
            >
              <span className={styles.mark} aria-hidden="true">{clock.aligned ? '☑' : '☐'}</span>
              {t('plotter.clock.align')}
            </button>
          )}
          {clock.axis === 'clock' && (
            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={clock.dayMarks}
              className={styles.menuItem}
              data-testid="plotter-clock-daymarks"
              title={t('plotter.clock.dayMarksTip')}
              onClick={() => {
                clock.setDayMarks(!clock.dayMarks);
                setOpen(false);
              }}
            >
              <span className={styles.mark} aria-hidden="true">{clock.dayMarks ? '☑' : '☐'}</span>
              {t('plotter.clock.dayMarks')}
            </button>
          )}
        </div>
      )}
      <button
        type="button"
        className={styles.chip}
        data-testid="plotter-clock-chip"
        aria-haspopup="menu"
        aria-expanded={open}
        title={t('plotter.clock.axisTip', { time: since })}
        onClick={() => setOpen((v) => !v)}
      >
        <svg width="11" height="11" viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path d="M8 4.5V8l2.5 1.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
        {name}
        {clock.dated > 1 && clock.aligned && <span className={styles.aligned} aria-label={t('plotter.clock.align')}>⇄</span>}
      </button>
    </div>
  );
}
