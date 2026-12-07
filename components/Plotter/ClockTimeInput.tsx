import { useState } from 'react';
import { formatClockTime } from '../../lib/plotter/clock';
import { parseClockTime } from '../../lib/plotter/clockParse';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Plotter.module.css';

/**
 * An X position typed as clock time (O4a: the A and B cursor fields while the X axis shows clock time): shows
 * "2026-12-05 23:18:38.997"; Enter or leaving the field reads a date and time (or a bare time of day on the date
 * shown) and commits it as X; a text it cannot read goes back to the value.
 */
export default function ClockTimeInput({ value, origin, testId, ariaLabel, onCommit }: { value: number; origin: number; testId?: string; ariaLabel?: string; onCommit: (v: number) => void }) {
  const { t } = useI18n();
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const v = parseClockTime(draft, origin, value);
    setDraft(null);
    if (v !== null && Number.isFinite(v)) onCommit(v);
  };
  return (
    <input
      type="text"
      className={`${styles.input} ${styles.inputMono}`}
      data-testid={testId}
      data-clock="true"
      aria-label={ariaLabel}
      title={t('plotter.clock.inputTip')}
      value={draft ?? formatClockTime(value, origin)}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit();
        else if (e.key === 'Escape') setDraft(null);
      }}
    />
  );
}
