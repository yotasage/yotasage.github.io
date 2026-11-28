// Reusable SI / SPICE-prefix numeric input (e.g. "48k", "10meg", "12p", "1.5e-6").
import { useEffect, useState } from 'react';
import { formatQuantity, parseQuantity } from '../../lib/simsetup/numbers';
import styles from '../../styles/Stimulus.module.css';

export interface SiInputProps {
  id?: string;
  ariaLabel?: string;
  value: number;
  unit: 'Hz' | 's' | '';
  min?: number;
  allowZero?: boolean;
  compact?: boolean;
  placeholder?: string;
  onChange: (value: number) => void;
}

function formatDisplay(value: number, unit: 'Hz' | 's' | ''): string {
  if (!Number.isFinite(value)) return '0';
  if (value === 0) return '0';
  if (unit === 'Hz' || unit === 's') {
    return formatQuantity(value, unit, 6, 'si', 'none');
  }
  return String(Number(value.toPrecision(6)));
}

export default function SiInput({
  id,
  ariaLabel,
  value,
  unit,
  min,
  allowZero = true,
  compact = false,
  placeholder,
  onChange,
}: SiInputProps) {
  const [draft, setDraft] = useState<string>(() => formatDisplay(value, unit));
  const [focused, setFocused] = useState(false);
  const [invalid, setInvalid] = useState(false);

  useEffect(() => {
    if (!focused) {
      setDraft(formatDisplay(value, unit));
      setInvalid(false);
    }
  }, [value, unit, focused]);

  function tryParse(text: string): number | null {
    const parsed = parseQuantity(text, unit);
    if (!parsed.ok) return null;
    if (!allowZero && parsed.value <= 0) return null;
    if (min !== undefined && parsed.value < min) return null;
    return parsed.value;
  }

  function handleChange(nextText: string) {
    setDraft(nextText);
    const val = tryParse(nextText);
    if (val === null) {
      setInvalid(true);
    } else {
      setInvalid(false);
      onChange(val);
    }
  }

  function handleBlur() {
    setFocused(false);
    const val = tryParse(draft);
    if (val !== null) {
      onChange(val);
      setDraft(formatDisplay(val, unit));
      setInvalid(false);
    } else {
      setDraft(formatDisplay(value, unit));
      setInvalid(false);
    }
  }

  const cls = [
    compact ? styles.compactInput : styles.input,
    invalid ? styles.inputError : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <input
      id={id}
      type="text"
      inputMode="decimal"
      aria-label={ariaLabel}
      className={cls}
      value={draft}
      placeholder={placeholder}
      onFocus={() => setFocused(true)}
      onBlur={handleBlur}
      onChange={(e) => handleChange(e.target.value)}
    />
  );
}
