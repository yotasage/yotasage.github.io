// X2b-2 (ux.md §8, docs/fft/notes-X2b-2.md): the shortcut sheet, opened by `?` (the key table's `help.shortcuts`,
// registered in FftShell on the first load) and the toolbar's Keyboard shortcuts button. A chunk of its own
// (./lazy.tsx). It is the key table (lib/fft/keys.ts and keySheet.ts) by group, every row with `data-key-id`, the
// listed-only rows and the mouse rows included, so it cannot drift from the router, the tooltips and the palette. The
// plotter's ShortcutsModal in look and behaviour: a modal dialog with the focus inside, Escape, the close button and a
// press outside closing it and the focus going back to where it was.
import '../../lib/ui/i18nRegister/fftKeys';
import { KEY_GROUPS, keyLabel, rowsOf } from '../../lib/fft/keySheet';
import { keyText } from '../../lib/fft/keys';
import { useI18n } from '../../lib/ui/i18n';
import type { TranslationKey } from '../../lib/ui/translations';
import s from '../../styles/FftKeySheet.module.css';
import { IconX } from '../Plotter/PlotterIcons';
import { useDialogFocus } from './useDialogFocus';

/** `mac`: Mod as ⌘ (./useFftKeys.ts `useMac`, given by FftShell so this chunk imports no module of the page's own). */
export default function KeySheet({ onClose, mac }: { onClose: () => void; mac: boolean }) {
  const { t } = useI18n();
  const { ref, onKeyDown } = useDialogFocus<HTMLDivElement>(onClose);
  const title = t('fft.keys.title');
  return (
    <div className={s.backdrop} role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby="fft-keys-title" tabIndex={-1} onKeyDown={onKeyDown} className={s.dialog} data-testid="fft-key-sheet">
        <div className={s.head}>
          <div>
            <h2 id="fft-keys-title" className={s.title}>{title}</h2>
            <p className={s.sub}>{t('fft.keys.subtitle')}</p>
          </div>
          <button type="button" className={s.close} aria-label={t('fft.keys.close')} title={t('fft.keys.close')} onClick={onClose} data-testid="fft-key-sheet-close">
            <IconX size={16} />
          </button>
        </div>
        <div className={s.body} tabIndex={0} role="region" aria-label={title}>
          {KEY_GROUPS.map(([g, words]) => (
            <section key={g} className={s.group} data-testid={`fft-keys-${g}`}>
              <h3 className={s.groupTitle}>{t(words as TranslationKey)}</h3>
              {rowsOf(g).map((r) => (
                <div key={r.id} className={s.row} data-key-id={r.id}>
                  <span className={s.desc}>{t(keyLabel(r.id) as TranslationKey)}</span>
                  <kbd className={s.kbd}>{r.keys.map((k) => keyText(k, mac)).join(' / ')}</kbd>
                </div>
              ))}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
