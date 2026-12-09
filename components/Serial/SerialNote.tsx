import { useId, useState } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import note from '../../styles/SerialNote.module.css';

/**
 * The status note at the top of the serial monitor (S5d2, D220): one slim line under the title bar saying what the tool
 * does, with "What is checked" opening how it is checked and what is not done yet. Its words are in
 * lib/ui/i18n/serialNote.ts, the one place they live; it is rendered on the server too, so it shows before the script.
 */
export default function SerialNote() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <aside className={note.note} data-open={open ? '' : undefined} aria-label={t('serialNote.aria')} data-testid="serial-note">
      <p className={note.line}>
        <strong className={note.lead}>{t('serialNote.lead')}</strong> {t('serialNote.now')}
      </p>
      <button
        type="button"
        className={note.toggle}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        data-testid="serial-note-more"
      >
        {open ? t('serialNote.less') : t('serialNote.more')}
      </button>
      <div id={id} className={note.more} hidden={!open}>
        <p>{t('serialNote.checked')}</p>
        <p>{t('serialNote.limits')}</p>
      </div>
    </aside>
  );
}
