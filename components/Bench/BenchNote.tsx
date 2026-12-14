import React, { useId, useState } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Bench.module.css';

/**
 * The honest note at the top of Instrument control: what it does, and behind "What is checked" how it is checked,
 * what is not done yet and its limits (D34, D41, D42). The words are in lib/ui/i18n/bench.ts (`bench.note.*`);
 * `bench.note.real` is the sentence about the run on the real instruments.
 */
export default function BenchNote() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <aside className={styles.note} aria-label={t('bench.note.aria')} data-testid="bench-note">
      <p className={styles.noteLine}>
        <strong>{t('bench.note.lead')}</strong> {t('bench.note.now')}{' '}
        <button type="button" className={styles.linkBtn} aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
          {open ? t('bench.note.less') : t('bench.note.more')}
        </button>
      </p>
      <div id={id} hidden={!open}>
        <p>{t('bench.note.checked')} {t('bench.note.real')} {t('bench.note.harness')}</p>
        <p>{t('bench.note.limits')}</p>
      </div>
    </aside>
  );
}
