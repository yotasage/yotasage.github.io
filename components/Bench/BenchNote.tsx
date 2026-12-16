import React, { useEffect, useId, useLayoutEffect, useState } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Bench.module.css';

/**
 * The honest note at the top of Instrument control: what it does, and behind "What is checked" how it is checked,
 * what is not done yet and its limits (D34, D41, D42). "Got it, hide this" folds it to one line, remembered. The words are in lib/ui/i18n/bench.ts (`bench.note.*`);
 * `bench.note.real` is the sentence about the run on the real instruments.
 */
const KEY = 'bench.note.hidden';
const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

export default function BenchNote() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const id = useId();
  // Read once and hidden, the note stays one line on later visits (remembered in this browser); "About this tool" shows it again.
  useIsoLayoutEffect(() => {
    try {
      if (window.localStorage.getItem(KEY) === '1') setHidden(true);
    } catch { /* no storage: the note stays open */ }
  }, []);
  const hide = (on: boolean): void => {
    setHidden(on);
    if (on) setOpen(false);
    try {
      if (on) window.localStorage.setItem(KEY, '1');
      else window.localStorage.removeItem(KEY);
    } catch { /* not remembered */ }
  };
  return (
    <aside className={styles.note} aria-label={t('bench.note.aria')} data-testid="bench-note" data-hidden={hidden ? '' : undefined}>
      <p className={styles.noteLine}>
        <strong>{t('bench.note.lead')}</strong>{' '}
        {hidden ? (
          <button type="button" className={styles.linkBtn} aria-expanded={false} onClick={() => hide(false)}>{t('bench.note.aria')}</button>
        ) : (
          <>
            {t('bench.note.now')}{' '}
            <button type="button" className={styles.linkBtn} aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
              {open ? t('bench.note.less') : t('bench.note.more')}
            </button>
            <span className={styles.noteSep} aria-hidden="true"> · </span>
            <button type="button" className={styles.linkBtn} onClick={() => hide(true)}>{t('bench.note.hide')}</button>
          </>
        )}
      </p>
      <div id={id} hidden={!open || hidden}>
        <p>{t('bench.note.checked')} {t('bench.note.real')} {t('bench.note.harness')} {t('bench.note.b1b')} {t('bench.note.b2')} {t('bench.note.m6a')} {t('bench.note.m6b')}</p>
        <p>{t('bench.note.limits')}</p>
      </div>
    </aside>
  );
}
