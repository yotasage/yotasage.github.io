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
    title: 'Tools & Quick Toggles',
    items: [
      { keys: '1', desc: 'Cursors & direct selection' },
      { keys: '2 / Z', desc: 'Box zoom tool' },
      { keys: '3', desc: 'Pan tool (2D linear & log)' },
      { keys: 'H / V (over plot)', desc: 'Add horizontal / vertical cursor at pointer' },
      { keys: '4 / M', desc: 'Drop marker / marker tool' },
      { keys: '5 / T', desc: 'Place textbox annotation' },
      { keys: '6 / A', desc: 'Draw arrow callout' },
      { keys: '7', desc: 'Draw shaded X/Y span region' },
      { keys: 'C / G / S / F', desc: 'Toggle Cursors / Grid / Snap Mode / Fullscreen' },
      { keys: 'Ctrl + K', desc: 'Open Quick Command Palette' },
      { keys: 'Esc', desc: 'Clear selection & return to Cursors' },
    ],
  },
  {
    title: 'Navigation & Zoom',
    items: [
      { keys: 'Middle-drag', desc: 'Pan X & Y anywhere in the figure (browser autoscroll suppressed)' },
      { keys: 'Right-drag', desc: '2D box zoom (outside axes or across subplots: X-only zoom)' },
      { keys: 'Right-click', desc: 'Open plot or marker context menu' },
      { keys: 'Ctrl + Wheel', desc: 'Zoom X-axis at cursor' },
      { keys: 'Alt + Wheel (canvas)', desc: 'Zoom Y-axis at cursor (or wheel directly over an axis strip)' },
      { keys: 'Shift + Wheel', desc: 'Pan horizontally' },
      { keys: 'Double-click plot', desc: 'Reset zoom to home view' },
      { keys: 'Alt + Left / Right', desc: 'Zoom view history back / forward' },
    ],
  },
  {
    title: 'Markers, Inputs & Direct Manipulation',
    items: [
      { keys: '[  /  ]', desc: 'Jump selected marker to nearest Peak Left / Right on its trace' },
      { keys: 'Shift + [  /  Shift + ]', desc: 'Jump selected marker to nearest Pit Left / Right on its trace' },
      { keys: 'Drag input / Alt + Wheel', desc: 'Scrub numeric fields horizontally or step with Alt + Wheel (+Shift 10×)' },
      { keys: 'Ctrl + Z / Ctrl + Shift + Z', desc: 'Undo / Redo figure changes' },
      { keys: 'Ctrl + Shift + C', desc: 'Copy figure PNG to clipboard' },
      { keys: 'Shift + Click items', desc: 'Multi-select markers, annotations, or spans' },
      { keys: 'Click / Alt + Click legend', desc: 'Toggle trace visibility or solo trace' },
      { keys: 'Double-click title or axis', desc: 'Edit title inline or open axis popover' },
      { keys: 'Delete / Backspace', desc: 'Delete selected marker(s), annotation(s), or span(s)' },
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
