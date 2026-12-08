/**
 * L7a: the Inspector's setting fields. A number field shows the automatic value beside its label and in its
 * placeholder; a typed value replaces it, and "Automatic" brings it back (each change is the caller's undo entry). A
 * field commits on Enter or when it loses focus; a value it cannot read is marked and left out.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import s from '../../styles/InlSettings.module.css';

export interface NumFieldProps {
  id: string;
  label: string;
  hint?: string;
  /** The typed value; undefined: automatic. */
  value: number | undefined;
  /** The automatic value as text ('' when there is none yet). */
  auto: string;
  /** The value as text in the field. */
  show?: (v: number) => string;
  parse: (text: string) => number | null;
  valid?: (v: number) => boolean;
  onSet(v: number | undefined): void;
  /** No automatic value: the field is just empty when left out. */
  noAuto?: boolean;
  /** The words beside the label in place of "auto {v}" (L13c: "assumed {v}"). */
  autoText?: string;
}

export function NumField({ id, label, hint, value, auto, show = String, parse, valid, onSet, noAuto, autoText }: NumFieldProps) {
  const { t } = useI18n();
  const [text, setText] = useState(value === undefined ? '' : show(value));
  const [bad, setBad] = useState(false);
  useEffect(() => {
    setText(value === undefined ? '' : show(value));
    setBad(false);
    // Only a new value resets the text: `show` may be a new function on every render.
  }, [value]);
  const commit = () => {
    if (text.trim() === '') {
      setBad(false);
      if (value !== undefined) onSet(undefined);
      return;
    }
    const v = parse(text);
    if (v === null || (valid && !valid(v))) {
      setBad(true);
      return;
    }
    setBad(false);
    if (v !== value) onSet(v);
  };
  return (
    <div className={s.field} data-setting={id} data-auto={auto} data-typed={value === undefined ? undefined : String(value)}>
      <label className={s.label} htmlFor={`inl-set-${id}`} title={hint}>
        <span>{label}</span>
        {!noAuto && auto !== '' && (
          <span className={`${s.autoVal} ${value === undefined ? s.inUse : ''}`} data-testid={`inl-set-${id}-autoval`}>
            {autoText ?? t('inl.set.autoIs', { v: auto })}
          </span>
        )}
      </label>
      <div className={s.inputRow}>
        <input
          id={`inl-set-${id}`}
          className={s.input}
          data-testid={`inl-set-${id}`}
          inputMode="decimal"
          value={text}
          placeholder={noAuto ? '' : auto || t('inl.set.auto')}
          aria-invalid={bad || undefined}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit();
            if (e.key === 'Escape') setText(value === undefined ? '' : show(value));
          }}
        />
        {value !== undefined && (
          <button type="button" className={s.back} data-testid={`inl-set-${id}-reset`} onClick={() => onSet(undefined)} title={noAuto ? t('inl.set.clear') : t('inl.set.backAuto')}>
            {noAuto ? t('inl.set.clear') : t('inl.set.backAutoShort')}
          </button>
        )}
      </div>
      {bad && <p className={s.bad}>{t('inl.set.badValue')}</p>}
    </div>
  );
}

export interface Choice<T extends string> {
  value: T;
  label: string;
}

/** A choice of a few values; `def` is the default, marked, with a way back when another is chosen. */
export function ChoiceField<T extends string>({ id, label, hint, value, def, choices, onSet }: { id: string; label: string; hint?: string; value: T; def: T; choices: Choice<T>[]; onSet(v: T): void }) {
  const { t } = useI18n();
  return (
    <div className={s.field} data-setting={id}>
      <label className={s.label} htmlFor={`inl-set-${id}`} title={hint}>
        <span>{label}</span>
      </label>
      <div className={s.inputRow}>
        <select id={`inl-set-${id}`} className={s.input} data-testid={`inl-set-${id}`} value={value} onChange={(e) => onSet(e.target.value as T)}>
          {choices.map((c) => (
            <option key={c.value} value={c.value}>
              {c.value === def ? t('inl.set.default', { label: c.label }) : c.label}
            </option>
          ))}
        </select>
        {value !== def && (
          <button type="button" className={s.back} data-testid={`inl-set-${id}-reset`} onClick={() => onSet(def)} title={t('inl.set.backDefault')}>
            {t('inl.set.backDefaultShort')}
          </button>
        )}
      </div>
    </div>
  );
}

export function CheckField({ id, label, hint, checked, onSet }: { id: string; label: string; hint?: string; checked: boolean; onSet(v: boolean): void }) {
  return (
    <label className={s.check} title={hint} data-setting={id}>
      <input type="checkbox" data-testid={`inl-set-${id}`} checked={checked} onChange={(e) => onSet(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

export function Facts({ rows, testid }: { rows: Array<[string, ReactNode, string?]>; testid?: string }) {
  return (
    <dl className={s.facts} data-testid={testid}>
      {rows.map(([k, v, id]) => (
        <div key={k} className={s.fact} data-k={id}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}
