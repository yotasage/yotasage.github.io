import React from 'react';
import { useI18n } from '../../lib/ui/i18n';
import frame from '../../styles/BenchFrame.module.css';
import Popover from './frame/Popover';

/** The honest note in full (D34, D41, D42): what the tool does, how it is checked, what is not done yet and its
 * limits. The words are in lib/ui/i18n/bench.ts (`bench.note.*`); `bench.note.real` is the sentence about the run on
 * the real instruments. */
export function NoteText({ short = false }: { short?: boolean }) {
  const { t } = useI18n();
  if (short) return <p><strong>{t('bench.note.lead')}</strong> {t('bench.note.now')}</p>;
  return (
    <>
      <p className={frame.popText}><strong>{t('bench.note.lead')}</strong> {t('bench.note.now')}</p>
      <p className={frame.popText}>{t('bench.note.checked')} {t('bench.note.real')} {t('bench.note.harness')} {t('bench.note.b1b')} {t('bench.note.b2')} {t('bench.note.m6a')} {t('bench.note.m6b')}</p>
      <p className={frame.popText}>{t('bench.note.limits')}</p>
    </>
  );
}

/**
 * The honest note, folded: a small "Read-only" tag beside the tool's name, in every view. A press opens the note in
 * full; it is in full under Settings too ("About this tool"), and on the first visit's empty bench.
 */
export default function BenchNote() {
  const { t } = useI18n();
  return (
    <Popover kind="tag" label={t('bench.frame.readOnly')} aria={`${t('bench.frame.readOnly')}: ${t('bench.note.aria')}`} title={t('bench.note.aria')} testId="bench-note" heading={t('bench.note.aria')} width={460} keep>
      <NoteText />
    </Popover>
  );
}
