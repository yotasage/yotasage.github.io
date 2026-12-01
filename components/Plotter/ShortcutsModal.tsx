import { useEffect } from 'react';
import { IconX } from './PlotterIcons';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Plotter.module.css';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUT_GROUPS: { title: string; items: { keys: string; desc: string }[] }[] = [
  {
    title: 'Tools',
    items: [
      { keys: 'V', desc: 'Cursors & direct selection' },
      { keys: 'H', desc: 'Pan tool (2D linear & log)' },
      { keys: 'Z', desc: 'Box zoom tool' },
      { keys: 'M', desc: 'Drop marker at hover / marker tool' },
      { keys: 'T', desc: 'Place textbox annotation' },
      { keys: 'A', desc: 'Draw arrow callout' },
      { keys: 'Esc', desc: 'Clear selection & return to Cursors' },
    ],
  },
  {
    title: 'Navigation & Zoom',
    items: [
      { keys: 'Right-drag', desc: '2D box zoom (outside axes or across subplots: X-only zoom)' },
      { keys: 'Right-click', desc: 'Open plot context menu' },
      { keys: 'Ctrl + Wheel', desc: 'Zoom X-axis at cursor' },
      { keys: 'Alt + Wheel', desc: 'Zoom Y-axis at cursor' },
      { keys: 'Shift + Wheel', desc: 'Pan horizontally' },
      { keys: 'Middle-drag', desc: 'Pan X & Y freely' },
      { keys: 'Double-click plot', desc: 'Reset zoom to home view' },
      { keys: 'Alt + [  /  Alt + ]', desc: 'Zoom view back / forward' },
    ],
  },
  {
    title: 'Editing & Direct Manipulation',
    items: [
      { keys: 'Ctrl + Z / Ctrl + Shift + Z', desc: 'Undo / Redo figure changes' },
      { keys: 'Double-click title or axis', desc: 'Edit figure title or axis label inline' },
      { keys: 'Drag legend box', desc: 'Reposition legend freely (double-click to reset)' },
      { keys: 'Drag subplot divider', desc: 'Resize stacked subplot lane heights' },
      { keys: 'Drag trace vertically', desc: 'Move trace into another or new subplot lane' },
      { keys: 'Alt + Click eye icon', desc: 'Solo / un-solo trace visibility' },
      { keys: 'Delete / Backspace', desc: 'Delete selected marker or annotation' },
    ],
  },
];

export default function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  const { t } = useI18n();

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
        className={styles.modalDialog}
      >
        <div className={styles.modalHeader}>
          <div>
            <h2 className={styles.modalTitle}>{t('plotter.shortcuts.title')}</h2>
            <p className={styles.modalSubtitle}>{t('plotter.shortcuts.subtitle')}</p>
          </div>
          <button type="button" className={styles.iconBtn} aria-label="Close shortcuts dialog" onClick={onClose}>
            <IconX size={16} />
          </button>
        </div>

        <div className={styles.shortcutsBody}>
          {SHORTCUT_GROUPS.map((group) => (
            <div key={group.title} className={styles.shortcutGroup}>
              <h3 className={styles.cardTitle}>{group.title}</h3>
              <div className={styles.shortcutList}>
                {group.items.map((item) => (
                  <div key={item.keys} className={styles.shortcutRow}>
                    <span className={styles.shortcutDesc}>{item.desc}</span>
                    <kbd className={styles.kbd}>{item.keys}</kbd>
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
