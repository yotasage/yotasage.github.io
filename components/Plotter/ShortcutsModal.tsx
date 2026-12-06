import { useEffect, useRef } from 'react';
import { useDialogFocus } from './useDialogFocus';
import { IconX } from './PlotterIcons';
import { KEY_GROUPS, KEY_TABLE } from '../../lib/plotter/keys';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Plotter.module.css';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

/** The sheet is the key table (lib/plotter/keys.ts) by group, so it cannot drift from the tooltips and the handlers. */
type Key = Parameters<ReturnType<typeof useI18n>['t']>[0];

export default function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  const { t } = useI18n();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useDialogFocus(open, dialogRef);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className={styles.modalBackdrop}
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('plotter.shortcuts.title')}
        data-testid="plotter-shortcuts-modal"
        ref={dialogRef}
        tabIndex={-1}
        className={styles.modalDialog}
      >
        <div className={styles.modalHeader}>
          <div>
            <h2 className={styles.modalTitle}>{t('plotter.shortcuts.title')}</h2>
            <p className={styles.modalSubtitle}>{t('plotter.shortcuts.subtitle')}</p>
          </div>
          <button type="button" className={styles.iconBtn} aria-label={t('plotter.sheet.close')} onClick={onClose}>
            <IconX size={16} />
          </button>
        </div>

        <div className={styles.shortcutsBody} tabIndex={0} role="region" aria-label={t('plotter.shortcuts.title')}>
          {KEY_GROUPS.map(([group, title]) => (
            <div key={group} className={styles.shortcutGroup} data-testid={`plotter-shortcuts-${group}`}>
              <h3 className={styles.cardTitle}>{t(title as Key)}</h3>
              <div className={styles.shortcutList}>
                {KEY_TABLE.filter((e) => e.group === group).map((e) => (
                  <div key={e.id} className={styles.shortcutRow} data-key-id={e.id}>
                    <span className={styles.shortcutDesc}>{t(e.label as Key)}</span>
                    <kbd className={styles.kbd}>{e.keys.join(' / ')}</kbd>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
