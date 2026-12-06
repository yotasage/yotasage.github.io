import { useEffect, useRef, useState } from 'react';
import { CURATED_SWATCHES } from '../../lib/plotter/types';
import styles from '../../styles/Plotter.module.css';

interface ColorSwatchPickerProps {
  value: string;
  ariaLabel?: string;
  onChange: (hex: string) => void;
  /** Shown in place of the hex value when several items differ ("Mixed", U2a); the value is then the empty string. */
  mixed?: string;
  testId?: string;
}

/**
 * Compact publication-grade color picker combining curated colorblind-safe
 * Okabe-Ito, Paul Tol, and scope palettes with custom hex / native picker.
 */
export default function ColorSwatchPicker({
  value,
  ariaLabel = 'Choose color',
  onChange,
  mixed,
  testId,
}: ColorSwatchPickerProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDocDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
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
        aria-label={ariaLabel}
        aria-expanded={open}
        data-testid={testId}
        onClick={() => setOpen((v) => !v)}
      >
        <span className={styles.swatchPreview} style={{ background: value }} />
        <span className={styles.swatchHex}>{mixed ?? value.toUpperCase()}</span>
      </button>

      {open && (
        <div className={styles.swatchPopover} role="dialog" aria-label={ariaLabel}>
          <div className={styles.swatchGrid}>
            {CURATED_SWATCHES.map((sw) => {
              const active = sw.hex.toLowerCase() === value.toLowerCase();
              return (
                <button
                  key={sw.hex}
                  type="button"
                  title={`${sw.label} (${sw.hex})`}
                  aria-label={sw.label}
                  className={`${styles.swatchCell} ${active ? styles.swatchCellActive : ''}`}
                  style={{ background: sw.hex }}
                  onClick={() => {
                    onChange(sw.hex);
                    setOpen(false);
                  }}
                />
              );
            })}
          </div>
          <div className={styles.swatchCustomRow}>
            <input
              type="color"
              aria-label="Custom color"
              className={styles.swatchNativeInput}
              value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : '#2563eb'}
              onChange={(e) => onChange(e.target.value)}
            />
            <input
              type="text"
              aria-label="Hex color code"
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
