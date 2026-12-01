import { useState } from 'react';
import { formatEng, parseEngNumber } from '../../lib/plotter/types';
import styles from '../../styles/Plotter.module.css';

interface SiNumberInputProps {
  value: number | null;
  unit?: string;
  placeholder?: string;
  ariaLabel?: string;
  testId?: string;
  className?: string;
  allowEmpty?: boolean;
  onCommit: (val: number | null) => void;
}

/**
 * Engineering SI-aware number input: displays clean formatted values like
 * "4.9 µs" when blurred, and parses inputs such as "4.9u", "10kHz", "1.2meg",
 * or "2e-6" on Enter or blur.
 */
export default function SiNumberInput({
  value,
  unit = '',
  placeholder = 'auto',
  ariaLabel,
  testId,
  className = '',
  allowEmpty = false,
  onCommit,
}: SiNumberInputProps) {
  const [draft, setDraft] = useState<string | null>(null);

  const formatted =
    value != null && Number.isFinite(value)
      ? unit
        ? formatEng(value, unit)
        : formatEng(value)
      : '';

  const commit = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) {
      if (allowEmpty) onCommit(null);
      setDraft(null);
      return;
    }
    const parsed = parseEngNumber(trimmed);
    if (parsed !== null && Number.isFinite(parsed)) {
      onCommit(parsed);
    }
    setDraft(null);
  };

  return (
    <input
      type="text"
      inputMode="decimal"
      aria-label={ariaLabel}
      data-testid={testId}
      className={`${styles.input} ${styles.inputMono} ${className}`}
      placeholder={placeholder}
      value={draft !== null ? draft : formatted}
      onFocus={(e) => {
        setDraft(formatted);
        setTimeout(() => e.target.select(), 0);
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft !== null) commit(draft);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          if (draft !== null) commit(draft);
          (e.target as HTMLInputElement).blur();
        } else if (e.key === 'Escape') {
          setDraft(null);
          (e.target as HTMLInputElement).blur();
        }
      }}
    />
  );
}
