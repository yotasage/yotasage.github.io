// A4a (D19): a number field of the setup. It keeps a draft and commits on Enter, Tab, blur or a step button (one
// analysis and one undo entry per commit, none while typing); SI prefixes and exponents parse (`50M`, `1.25e9`); a bad
// value says why with its limit and keeps the last good one; a value the engine cuts says so under the field (E39).
// The plotter's SiNumberInput is not used here: it scrubs and prints with SI prefixes, has no message line, and its
// limits clamp silently, where these fields say what they kept and why.
import { useEffect, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useI18n } from '../../../lib/ui/i18n';
import { parseSiNumber } from '../../../lib/fft/state/settings';
import s from '../../../styles/FftSetup.module.css';

/** A number as the field shows it when not being edited: plain digits the parser and Number() both read. */
export function plain(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return '';
  return String(Number(v.toPrecision(12)));
}

/** A number in a message: grouped digits for integers, six significant digits otherwise. */
export function shown(v: number): string {
  if (Number.isInteger(v) && Math.abs(v) < 1e15) return v.toLocaleString('en-US').replace(/,/g, ' ');
  return String(Number(v.toPrecision(6)));
}

export const by1 = (v: number, dir: 1 | -1) => v + dir;
export const byPow2 = (v: number, dir: 1 | -1) => (dir > 0 ? Math.max(16, 2 ** Math.floor(Math.log2(v) + 1)) : 2 ** Math.ceil(Math.log2(v) - 1));

export interface NumFieldProps {
  id: string;
  label: ReactNode;
  value: number | null;
  onCommit: (v: number | null) => void;
  /** Shown after the control (the field itself holds plain numbers). */
  unit?: string;
  /** Inclusive limits; `above` is an exclusive lower one (> 0). */
  min?: number;
  max?: number;
  above?: number;
  integer?: boolean;
  allowEmpty?: boolean;
  placeholder?: string;
  /** Step buttons and arrow keys: the next value from `v` in direction `dir`. */
  step?: (v: number, dir: 1 | -1) => number;
  /** A further check of a parsed value: the message, or null when it is fine. */
  check?: (v: number) => string | null;
  /** E39: what the engine does with the value in use, said under the field. */
  note?: string | null;
  /** Under the field, full width, before the message (P42: N's "Coherent setup…"; D18's chips). */
  after?: ReactNode;
}

/** One label-left row (the section's grid) with the field, then what goes under it. */
export default function NumField({ id, label, value, onCommit, unit, min, max, above, integer, allowEmpty, placeholder, step, check, note, after }: NumFieldProps) {
  const { t } = useI18n();
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // A value set from elsewhere (a dataset, a preset, the Coherent setup) ends any draft and its message.
  useEffect(() => {
    setDraft(null);
    setError(null);
  }, [value]);

  const kept = value === null ? '—' : shown(value);
  const apply = (v: number | null) => {
    setError(null);
    setDraft(null);
    if (v !== value) onCommit(v);
  };
  const validate = (v: number): string | null => {
    const lo = min ?? -Infinity;
    const hi = max ?? Infinity;
    if (v < lo || v > hi) {
      if (Number.isFinite(hi) && Number.isFinite(lo)) return t('fft.field.range', { min: shown(lo), max: shown(hi), value: kept });
      return v > hi ? t('fft.field.max', { max: shown(hi), value: kept }) : t('fft.field.min', { min: shown(lo), value: kept });
    }
    if (above !== undefined && !(v > above)) return t('fft.field.above', { min: shown(above), value: kept });
    return check ? check(v) : null;
  };
  const commit = (text: string) => {
    if (text.trim() === '') {
      if (allowEmpty) apply(null);
      else setError(t('fft.field.empty', { value: kept }));
      return;
    }
    let v = parseSiNumber(text);
    if (v === null) {
      setError(t('fft.field.invalid', { text: text.trim().slice(0, 24), value: kept }));
      return;
    }
    if (integer) v = Math.round(v);
    const msg = validate(v);
    if (msg) setError(msg);
    else apply(v);
  };
  const stepBy = (dir: 1 | -1) => {
    if (!step) return;
    const from = draft !== null ? (parseSiNumber(draft) ?? value) : value;
    let v = step(from ?? min ?? 0, dir);
    if (integer) v = Math.round(v);
    v = Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v));
    if (above !== undefined && !(v > above)) return;
    if (!check || !check(v)) apply(v);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (draft !== null) commit(draft);
    } else if (e.key === 'Escape') {
      if (draft !== null || error) e.stopPropagation();
      setDraft(null);
      setError(null);
    } else if (step && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      stepBy(e.key === 'ArrowUp' ? 1 : -1);
    }
  };
  const input = (
    <input
      id={id}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      spellCheck={false}
      className={`${s.input} ${error ? s.inputBad : ''}`}
      placeholder={placeholder}
      aria-invalid={error ? true : undefined}
      aria-describedby={error || note ? `${id}-msg` : undefined}
      value={draft ?? plain(value)}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft !== null) commit(draft);
      }}
      onKeyDown={onKeyDown}
    />
  );
  return (
    <>
      <div className={s.row} data-setup-row="">
        <label className={s.label} htmlFor={id}>
          {label}
        </label>
        <span className={s.ctrl}>
          {step && integer ? (
            <span className={s.numWrap}>
              <button type="button" className={s.step} aria-label={t('fft.field.smaller')} onClick={() => stepBy(-1)} tabIndex={-1}>
                −
              </button>
              {input}
              <button type="button" className={s.step} aria-label={t('fft.field.larger')} onClick={() => stepBy(1)} tabIndex={-1}>
                +
              </button>
            </span>
          ) : (
            input
          )}
          {unit && <span className={s.unit}>{unit}</span>}
        </span>
      </div>
      {after}
      {(error || note) && (
        <span id={`${id}-msg`} className={error ? s.msg : s.note} role={error ? 'alert' : undefined}>
          {error ?? note}
        </span>
      )}
    </>
  );
}
