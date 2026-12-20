/**
 * L7a: the Inspector's setting fields. A number field shows the automatic value beside its label and in its
 * placeholder; a typed value replaces it, and "Automatic" brings it back (each change is the caller's undo entry). A
 * field commits on Enter or when it loses focus; a value it cannot read is marked and left out. W4c (BL467): every field
 * is the plotter's Inspector row (`Line`), the facts its info rows. W4d (BL468): every choice is the plotter's PlSelect
 * (`Pick`), every button the plotter's `toolBtn` look (`.back` of InlSettings.module.css).
 */
import '../../lib/ui/i18nRegister/inlLater3';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import PlSelect, { type PlOption } from '../Plotter/PlSelect';
import s from '../../styles/InlSettings.module.css';
import ins from '../../styles/PlotterInspector.module.css';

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
  /** K15: a control after the field (the limits' unit). */
  after?: ReactNode;
}

export function NumField({ id, label, hint, value, auto, show = String, parse, valid, onSet, noAuto, autoText, after }: NumFieldProps) {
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
    <Line
      label={
        <>
          <span>{label}</span>
          {!noAuto && auto !== '' && (
            <span className={`${s.autoVal} ${value === undefined ? s.inUse : ''}`} data-testid={`inl-set-${id}-autoval`}>
              {autoText ?? t('inl.set.autoIs', { v: auto })}
            </span>
          )}
        </>
      }
      htmlFor={`inl-set-${id}`}
      title={hint}
      data={{ 'data-setting': id, 'data-auto': auto, 'data-typed': value === undefined ? undefined : String(value) }}
      below={bad && <p className={s.bad}>{t('inl.set.badValue')}</p>}
    >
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
      {after}
      {value !== undefined && (
        <button type="button" className={s.back} data-testid={`inl-set-${id}-reset`} onClick={() => onSet(undefined)} title={noAuto ? t('inl.set.clear') : t('inl.set.backAuto')}>
          {noAuto ? t('inl.set.clear') : t('inl.set.backAutoShort')}
        </button>
      )}
    </Line>
  );
}

export interface Choice<T extends string> {
  value: T;
  label: string;
}

/** A choice of a few values; `def` is the default, marked, with a way back when another is chosen. */
export function ChoiceField<T extends string>({ id, label, hint, value, def, choices, onSet }: { id: string; label: string; hint?: string; value: T; def: T; choices: Choice<T>[]; onSet(v: T): void }) {
  const { t } = useI18n();
  const options = choices.map((c): PlOption<T> => [c.value, c.value === def ? t('inl.set.default', { label: c.label }) : c.label]);
  return (
    <Line label={label} htmlFor={`inl-set-${id}`} title={hint} data={{ 'data-setting': id }}>
      <Pick id={`inl-set-${id}`} label={label} value={value} options={options} onChange={onSet} />
      {value !== def && (
        <button type="button" className={s.back} data-testid={`inl-set-${id}-reset`} onClick={() => onSet(def)} title={t('inl.set.backDefault')}>
          {t('inl.set.backDefaultShort')}
        </button>
      )}
    </Line>
  );
}

/**
 * W4d (BL468): a choice as the plotter's PlSelect, imported unchanged. PlSelect takes no id, so its button (the
 * role=combobox, test id `id`) is given `id` here for the row's `<label for>`; `label` is also its aria-label, which
 * names its list too. One change per choice: PlSelect calls `onChange` only for another value.
 */
export function Pick<T extends string>({ id, label, value, options, onChange }: { id: string; label: string; value: T; options: readonly PlOption<T>[]; onChange(v: T): void }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const b = ref.current?.querySelector('button');
    if (b) b.id = id;
  }, [id]);
  return (
    <span ref={ref} className={s.pick}>
      <PlSelect<T> value={value} options={options} onChange={onChange} testId={id} ariaLabel={label} />
    </span>
  );
}

/** A tick box in the plotter's row: its label left, the box right (as the plotter's ticked fields). */
export function CheckField({ id, label, hint, checked, onSet }: { id: string; label: string; hint?: string; checked: boolean; onSet(v: boolean): void }) {
  return (
    <Line label={label} htmlFor={`inl-set-${id}`} title={hint} data={{ 'data-setting': id }}>
      <input type="checkbox" id={`inl-set-${id}`} className={s.box} data-testid={`inl-set-${id}`} checked={checked} onChange={(e) => onSet(e.target.checked)} />
    </Line>
  );
}

/** Read-only facts as the plotter's info rows (a `Field` with a readout): the name left, the value right. */
export function Facts({ rows, testid }: { rows: Array<[string, ReactNode, string?]>; testid?: string }) {
  return (
    <dl className={s.facts} data-testid={testid}>
      {rows.map(([k, v, id]) => (
        <div key={k} className={ins.field} data-k={id}>
          <dt className={ins.label}>{k}</dt>
          <dd className={`${ins.readout} ${s.factVal}`}>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * W4c (BL467): one field in the plotter's row, label left and control right, drawn with the classes of the plotter's
 * `Field` (components/Plotter/inspector/Field.tsx) but with a `<label for>`, so the control is named by the label alone
 * (not by the buttons beside it), the label keeps its tooltip and the automatic value, and the row its data attributes.
 * `unit` follows the control as the plotter's; `below` (a bad value, a count check) spans the row under both.
 */
export function Line({ label, htmlFor, title, unit, data, below, children }: { label: ReactNode; htmlFor: string; title?: string; unit?: string; data?: Record<string, string | undefined>; below?: ReactNode; children: ReactNode }) {
  return (
    <div className={`${ins.field} ${s.line}`} {...data}>
      <label className={`${ins.label} ${s.lineLabel}`} htmlFor={htmlFor} title={title}>
        {label}
      </label>
      <span className={ins.ctrl}>
        {children}
        {unit && <span className={ins.unit}>{unit}</span>}
      </span>
      {below}
    </div>
  );
}
