/**
 * E5b: the Export tab's small fields, in the INL Inspector's look (InlSettings.module.css `input`, `text`, `box`, `back`)
 * inside the plotter's `Field` rows: a number and a text committed on Enter or when left (Escape puts the value back),
 * a check box, and a choice through the plotter's `PlSelect`. Each commit is one edit of the doc, so one undo entry.
 */
import { useState, type ReactNode } from 'react';
import { Field } from '../../Plotter/inspector/Field';
import PlSelect, { type PlOption } from '../../Plotter/PlSelect';
import s from '../../../styles/InlSettings.module.css';
import css from '../../../styles/InlExportTab.module.css';

/** Six digits; whole numbers past a million (the Sweep's times in ms) in full. */
export const fmt = (v: number) => (Math.abs(v) >= 1e6 ? String(Math.round(v)) : String(Number(v.toPrecision(6))));

/** A number, or null when emptied (`nullable`); a value out of `min`–`max` is refused (marked, not committed). */
export function NumField({ label, value, placeholder, onCommit, testId, min, max, step, nullable = false, unit, disabled, data }: {
  label: string;
  value: number | null;
  placeholder?: string;
  onCommit(v: number | null): void;
  testId: string;
  min?: number;
  max?: number;
  step?: number;
  nullable?: boolean;
  unit?: string;
  disabled?: boolean;
  data?: Record<string, string>;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? (value === null ? '' : fmt(value));
  const parse = (v: string): number | null | undefined => {
    const q = v.trim().replace(',', '.').replace('−', '-');
    if (!q) return nullable ? null : undefined;
    const n = Number(q);
    if (!Number.isFinite(n) || (min !== undefined && n < min) || (max !== undefined && n > max)) return undefined;
    return n;
  };
  const bad = draft !== null && parse(draft) === undefined;
  const commit = () => {
    if (draft === null) return;
    const v = parse(draft);
    setDraft(null);
    if (v === undefined || v === value) return;
    onCommit(v);
  };
  return (
    <Field label={label} unit={unit}>
      <input
        className={s.input}
        type="text"
        inputMode="decimal"
        value={text}
        placeholder={placeholder}
        aria-invalid={bad ? 'true' : undefined}
        disabled={disabled}
        step={step}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
          else if (e.key === 'Escape' && draft !== null) {
            e.preventDefault();
            setDraft(null);
          }
        }}
        data-testid={testId}
        {...data}
      />
    </Field>
  );
}

/** A text, committed trimmed; empty is allowed (the caller says what it means). */
export function TextField({ label, value, placeholder, onCommit, testId, max = 160, data }: { label: string; value: string; placeholder?: string; onCommit(v: string): void; testId: string; max?: number; data?: Record<string, string> }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const v = draft.trim();
    setDraft(null);
    if (v !== value) onCommit(v);
  };
  return (
    <Field label={label}>
      <input
        className={`${s.input} ${s.text}`}
        type="text"
        maxLength={max}
        value={draft ?? value}
        placeholder={placeholder}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
          else if (e.key === 'Escape' && draft !== null) {
            e.preventDefault();
            setDraft(null);
          }
        }}
        data-testid={testId}
        {...data}
      />
    </Field>
  );
}

export function CheckField({ label, checked, onChange, testId, hint, disabled, data }: { label: string; checked: boolean; onChange(on: boolean): void; testId: string; hint?: string; disabled?: boolean; data?: Record<string, string> }) {
  return (
    <Field label={label}>
      <span className={css.checkLine}>
        <input type="checkbox" className={s.box} checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} data-testid={testId} {...data} />
        {hint && <span className={css.fieldHint}>{hint}</span>}
      </span>
    </Field>
  );
}

export function ChoiceField<T extends string>({ label, value, options, onChange, testId, disabled }: { label: string; value: T; options: readonly PlOption<T>[]; onChange(v: T): void; testId: string; disabled?: boolean }) {
  return (
    <Field label={label} group>
      <PlSelect<T> value={value} options={options} onChange={onChange} ariaLabel={label} testId={testId} disabled={disabled} className={css.select} />
    </Field>
  );
}

/** A row of small buttons under the fields. */
export function Buttons({ children }: { children: ReactNode }) {
  return <div className={css.btnRow}>{children}</div>;
}
