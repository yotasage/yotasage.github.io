import { useEffect, useRef, useState } from 'react';
import { LANE_LAYOUTS } from '../../lib/plotter/laneLayout';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/PlotterClock.module.css';
import type { ChipBox } from './MeasureChips';
import type { LayoutControls } from './useLayoutChoice';

/**
 * The lane layout where it shows (O4b, ux.md §1 "No forced modes"): a chip at the lower right of the lowest lane's plot
 * area (left of the clock chip) naming the layout the plotter picked on opening (Digital lanes, Stacked lanes, One
 * plot); a click opens its menu: the three layouts and, with digital channels, "Show the digital channels". Every change
 * is one undo entry (`useLayoutChoice.ts`). Styles shared with the clock chip.
 */
export default function LayoutChip({ layout, box }: { layout: LayoutControls; box: ChipBox | null }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!layout.shown || !box) return null;
  const offered = LANE_LAYOUTS.filter((l) => l !== 'digital' || layout.hasDigital);
  return (
    <div
      ref={ref}
      className={styles.wrap}
      style={{ left: box.left + box.width - 6, top: box.bottom - 6 }}
      role="group"
      aria-label={t('plotter.layout.group')}
      data-testid="plotter-layout"
      data-layout={layout.layout}
      data-digital={layout.hasDigital ? (layout.digitalShown ? 'shown' : 'hidden') : 'none'}
    >
      {open && (
        <div className={styles.menu} role="menu" aria-label={t('plotter.layout.group')} data-testid="plotter-layout-menu">
          <div className={styles.menuHead}>{t('plotter.layout.group')}</div>
          {offered.map((l) => (
            <button
              key={l}
              type="button"
              role="menuitemradio"
              aria-checked={layout.layout === l}
              className={styles.menuItem}
              data-testid={`plotter-layout-${l}`}
              onClick={() => {
                layout.setLayout(l);
                setOpen(false);
              }}
            >
              <span className={styles.mark} aria-hidden="true">{layout.layout === l ? '●' : '○'}</span>
              {t(`plotter.layout.${l}`)}
            </button>
          ))}
          {layout.hasDigital && (
            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={layout.digitalShown}
              className={styles.menuItem}
              data-testid="plotter-layout-digital-shown"
              onClick={() => {
                layout.setDigitalShown(!layout.digitalShown);
                setOpen(false);
              }}
            >
              <span className={styles.mark} aria-hidden="true">{layout.digitalShown ? '☑' : '☐'}</span>
              {t('plotter.layout.digitalShown')}
            </button>
          )}
        </div>
      )}
      <button
        type="button"
        className={styles.chip}
        data-testid="plotter-layout-chip"
        aria-haspopup="menu"
        aria-expanded={open}
        title={t('plotter.layout.tip')}
        onClick={() => setOpen((v) => !v)}
      >
        <svg width="11" height="11" viewBox="0 0 16 16" aria-hidden="true">
          <rect x="1.5" y="2" width="13" height="5" rx="1" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <rect x="1.5" y="9" width="13" height="5" rx="1" fill="none" stroke="currentColor" strokeWidth="1.4" />
        </svg>
        {t(`plotter.layout.${layout.layout}`)}
      </button>
    </div>
  );
}
