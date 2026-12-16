import { useRef, useState } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import note from '../../styles/FftNote.module.css';
import { NoteMore } from './lazy';

/**
 * The status note of the FFT & Spectrum Analyzer (R1a, after the serial monitor's SerialNote): "New." and one line
 * saying what the tool does, ellipsised with its whole text as the title, and "What is checked", which opens how it is
 * checked and what is not done yet as a popover under it (./FftNoteMore.tsx, a chunk of its own with its words, loaded
 * at the first press: "Loading…" after 150 ms). It sits in the title bar's row from 1360 px (it adds no row, D39) and
 * in a slim row of its own under the title bar below that (styles/FftNote.module.css, FftShell's `.noteRow`). The
 * title bar renders it on the server too, so it shows before the script. Escape (focus back on the toggle) and a press
 * outside close it (the popover's listeners); the toggle's aria-expanded says it is open.
 */
export default function FftNote() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  return (
    <aside
      className={note.note}
      aria-label={t('fft.note.aria')}
      data-testid="fft-status-note"
      data-own-keys={open || undefined}
    >
      <p className={note.line} title={t('fft.note.now')}>
        <strong className={note.lead}>{t('fft.note.lead')}</strong> {t('fft.note.now')}
      </p>
      <button
        ref={btn}
        type="button"
        className={note.toggle}
        aria-expanded={open}
        aria-controls={open ? 'fft-status-note-detail' : undefined}
        onClick={() => setOpen((o) => !o)}
        data-testid="fft-status-note-more"
      >
        {t('fft.note.more')}
      </button>
      {open && <NoteMore anchor={btn} onClose={() => setOpen(false)} />}
    </aside>
  );
}
