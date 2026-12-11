import '../../lib/ui/i18nRegister/fftNoteMore';
import { useEffect, type RefObject } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import menu from '../../styles/FftPanels.module.css';
import note from '../../styles/FftNotePop.module.css';

/**
 * R1a: the status note's opened part, a popover under "What is checked" in the look of the toolbar's menus
 * (FftPanels.module.css `menuPanel`, `menuEnd`), over the page so it moves nothing: how the tool is checked and what is
 * not done yet. A chunk of its own (./lazy.tsx `NoteMore`) with its words in English and Norwegian, loaded at the first
 * press (B-JS). A press outside the note and Escape close it (as ToolbarMenu), Escape with the focus back on the toggle.
 */
export default function FftNoteMore({ anchor, onClose }: { anchor: RefObject<HTMLButtonElement | null>; onClose: () => void }) {
  const { t } = useI18n();
  useEffect(() => {
    const down = (e: PointerEvent) => {
      const wrap = anchor.current?.parentElement;
      if (wrap && !wrap.contains(e.target as Node)) onClose();
    };
    // Escape from anywhere while it is open (the note is `data-own-keys`, so the page's key router leaves it alone).
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onClose();
      anchor.current?.focus();
    };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('keydown', key, true);
    };
  }, [anchor, onClose]);
  return (
    <div id="fft-status-note-detail" role="group" aria-label={t('fft.note.more')} className={`${menu.menuPanel} ${menu.menuEnd} ${note.pop}`} data-testid="fft-status-note-detail">
      <p>{t('fft.note.checked')}</p>
      <p>{t('fft.note.limits')}</p>
    </div>
  );
}
