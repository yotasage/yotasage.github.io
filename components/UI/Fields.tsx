import React from 'react';

import { numberSettled, numberTyped } from '../../lib/ui/numberField';
import styles from '../../styles/Fields.module.css';

export function Field({ label, help, wide, children }: { label: string; help?: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <label className={[styles.field, wide ? styles.fieldWide : ''].join(' ')}>
      <span>{label}</span>
      {children}
      {help && <small className={styles.help}>{help}</small>}
    </label>
  );
}

// The option type is inferred from `value` alone, so literal option lists are checked against it.
export function Select<T extends string>({ value, onChange, options, disabled }: {
  value: T;
  onChange: (v: NoInfer<T>) => void;
  options: [NoInfer<T>, string][];
  disabled?: boolean;
}) {
  return (
    <select className={styles.select} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as T)}>
      {options.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
    </select>
  );
}

export function Checkbox({ label, checked, onChange, disabled, wide }: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  wide?: boolean;
}) {
  return (
    <label className={[styles.checkbox, wide ? styles.fieldWide : ''].join(' ')}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

// A number field that keeps the visitor's own text while it is typed in (lib/ui/numberField.ts). A number inside the
// limits is reported upwards at once; anything else is marked as not taken (`aria-invalid`, the red border) and the
// value in use stays. When the field is left or Enter is pressed it settles: a number outside the limits goes to the
// nearest one, and a text that is no number gives way to the value in use.
export function NumberInput({ value, onChange, min = -Infinity, max = Infinity, step, integer = false, id, ariaLabel, className }: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  // 'any' accepts decimals of any length without the browser marking them as invalid.
  step?: number | 'any';
  // Whole numbers only: a fraction is not taken while typed and rounded when the field settles.
  integer?: boolean;
  id?: string;
  ariaLabel?: string;
  // Replaces the shared look (a page with its own field style).
  className?: string;
}) {
  // null while the field is not being typed in: it then shows the value in use.
  const [text, setText] = React.useState<string | null>(null);
  const [seen, setSeen] = React.useState(value);
  if (!Object.is(seen, value)) {
    setSeen(value);
    // A value that came from elsewhere (a preset, undo) replaces what was being typed.
    if (text !== null && numberTyped(text, min, max, integer) !== value) setText(null);
  }
  const settle = () => {
    if (text === null) return;
    const n = numberSettled(text, value, min, max, integer);
    setText(null);
    if (n !== value) onChange(n);
  };

  return (
    <input
      id={id}
      aria-label={ariaLabel}
      className={className ?? styles.input}
      type="number"
      min={Number.isFinite(min) ? min : undefined}
      max={Number.isFinite(max) ? max : undefined}
      step={step ?? 1}
      value={text ?? String(value)}
      aria-invalid={text !== null && numberTyped(text, min, max, integer) === null ? true : undefined}
      onChange={(e) => {
        setText(e.target.value);
        const n = numberTyped(e.target.value, min, max, integer);
        if (n !== null && n !== value) onChange(n);
      }}
      onBlur={settle}
      onKeyDown={(e) => { if (e.key === 'Enter') settle(); }}
    />
  );
}
