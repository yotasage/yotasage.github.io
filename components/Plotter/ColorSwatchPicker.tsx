import { useEffect, useRef, useState } from 'react';
import { CURATED_SWATCHES } from '../../lib/plotter/types';
import styles from '../../styles/Plotter.module.css';
import { useI18n } from '../../lib/ui/i18n';

interface ColorSwatchPickerProps {
  value: string;
  ariaLabel?: string;
  onChange: (hex: string) => void;
  /** Shown in place of the hex value when several items differ ("Mixed", U2a); the value is then the empty string. */
  mixed?: string;
  testId?: string;
}

/**
 * Compact colour picker: the default Okabe–Ito slots, scope and accent colours (named in English and Norwegian),
 * and a custom hex / native picker.
 */
export default function ColorSwatchPicker({
  value,
  ariaLabel,
  onChange,
  mixed,
  testId,
}: ColorSwatchPickerProps) {
  const { t } = useI18n();
  const label = ariaLabel ?? t('plotter.swatch.choose');
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);

  // Keyboard (U6a): opening moves the focus to the chosen swatch (else the first), arrow keys move in the grid,
  // Escape closes and gives the focus back to the button.
  useEffect(() => {
    if (!open) return;
    const cells = gridRef.current?.querySelectorAll<HTMLButtonElement>('button');
    (gridRef.current?.querySelector<HTMLButtonElement>('[aria-pressed=true]') ?? cells?.[0])?.focus();
  }, [open]);
  const onGridKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const cells = [...(gridRef.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
    const i = cells.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    const cols = Math.max(1, cells.filter((c) => c.offsetTop === cells[0].offsetTop).length);
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols, Home: -i, End: cells.length - 1 - i }[e.key];
    if (step === undefined) return;
    e.preventDefault();
    cells[Math.max(0, Math.min(cells.length - 1, i + step))].focus();
  };

  useEffect(() => {
    if (!open) return;
    const onDocDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      if (rootRef.current?.contains(document.activeElement)) triggerRef.current?.focus();
    };
    document.addEventListener('mousedown', onDocDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className={styles.swatchPickerWrap}>
      <button
        type="button"
        className={styles.swatchTrigger}
        ref={triggerRef}
        aria-label={`${label}: ${mixed ?? value.toUpperCase()}`}
        aria-expanded={open}
        data-testid={testId}
        onClick={() => setOpen((v) => !v)}
      >
        <span className={styles.swatchPreview} style={{ background: value }} />
        <span className={`${styles.swatchHex} ${styles.cssText}`} data-text={mixed ?? value.toUpperCase()} />
      </button>

      {open && (
        <div className={styles.swatchPopover} role="dialog" aria-label={label}>
          <div ref={gridRef} className={styles.swatchGrid} onKeyDown={onGridKey}>
            {CURATED_SWATCHES.map((sw) => {
              const active = sw.hex.toLowerCase() === value.toLowerCase();
              return (
                <button
                  key={sw.hex}
                  type="button"
                  title={`${t(sw.key)} (${sw.hex})`}
                  aria-label={t(sw.key)}
                  aria-pressed={active}
                  className={`${styles.swatchCell} ${active ? styles.swatchCellActive : ''}`}
                  style={{ background: sw.hex }}
                  onClick={() => {
                    onChange(sw.hex);
                    setOpen(false);
                    triggerRef.current?.focus();
                  }}
                />
              );
            })}
          </div>
          <div className={styles.swatchCustomRow}>
            <input
              type="color"
              aria-label={t('plotter.swatch.custom')}
              className={styles.swatchNativeInput}
              value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : '#2563eb'}
              onChange={(e) => onChange(e.target.value)}
            />
            <input
              type="text"
              aria-label={t('plotter.swatch.hex')}
              className={`${styles.input} ${styles.inputMono}`}
              style={{ padding: '0.2rem 0.35rem', fontSize: '0.72rem' }}
              value={value}
              onChange={(e) => {
                const v = e.target.value;
                if (/^#[0-9a-fA-F]{3,6}$/.test(v)) onChange(v);
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
