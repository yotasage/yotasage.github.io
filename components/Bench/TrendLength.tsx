import React, { useEffect, useId, useState } from 'react';
import { TREND_CHOICES, TREND_MINUTES_MAX } from '../../lib/bench/view/settings';
import type { TFunc } from '../../lib/ui/i18n';
import styles from '../../styles/Bench.module.css';
import tr from '../../styles/BenchTrend.module.css';
import Popover from './frame/Popover';

// Instrument control, step C7c: how much a card's trend shows. The tool's length in Settings' Display card, an
// instrument's own in its inspector and from its trend's label (a small menu): 1, 5, 15, 30 or 60 minutes, or a
// length of one's own from a minute to a day, in minutes or hours. BL567: the trend under the display and the one on
// the card's turned side have a length each (`trend`, `trendBack`); each label's menu sets its own.

/** "15 min", "2 h" (a whole number of hours from 2 h on; 60 stays "60 min", as the choices say it). */
export function trendShort(minutes: number, t: TFunc): string {
  return minutes >= 120 && minutes % 60 === 0 ? t('bench.trend.nH', { n: minutes / 60 }) : t('bench.trend.nMin', { n: minutes });
}

/** The trend's label: "Last minute", "Last 15 min", "Last hour", "Last 2 h". */
export function trendLabel(minutes: number, t: TFunc): string {
  if (minutes === 1) return t('bench.trend.span');
  if (minutes === 60) return t('bench.trend.lastHour');
  return t('bench.trend.last', { span: trendShort(minutes, t) });
}

/** The time axis' left end: "−1 min", "−15 min", "−2 h". */
export function trendAxis(minutes: number, t: TFunc): string {
  return t('bench.trend.axis', { span: trendShort(minutes, t) });
}

interface PickerProps {
  /** The length of this level; undefined: it takes the level above's (only when `above` is given). */
  value: number | undefined;
  /** The level above (an instrument's model or the tool) and its length: the first choice, "Use … setting". */
  above?: { level: string; minutes: number };
  onChange: (minutes: number | undefined) => void;
  t: TFunc;
  /** `data-set` of the picker (the harness finds it by this). */
  act: string;
  label?: string;
}

/** A select of the choices, and with "Custom…" a number and its unit (minutes or hours) beside it. */
export function TrendLengthPicker({ value, above, onChange, t, act, label }: PickerProps) {
  const own = value !== undefined && !TREND_CHOICES.includes(value);
  const [custom, setCustom] = useState(own);
  const shown = value ?? (above !== undefined ? above.minutes : 1);
  const hours = shown >= 60 && shown % 60 === 0;
  const [unit, setUnit] = useState<'min' | 'h'>(hours ? 'h' : 'min');
  const [text, setText] = useState(String(hours ? shown / 60 : shown));
  useEffect(() => {
    if (value !== undefined && !TREND_CHOICES.includes(value)) setCustom(true);
  }, [value]);
  const id = useId();
  const parse = (s: string, u: 'min' | 'h'): number | undefined => {
    const n = Number(s.replace(',', '.'));
    if (s.trim() === '' || !Number.isFinite(n)) return undefined;
    const m = Math.round(u === 'h' ? n * 60 : n);
    return m >= 1 && m <= TREND_MINUTES_MAX ? m : undefined;
  };
  const typed = parse(text, unit);
  const choose = (v: string): void => {
    if (v === 'custom') {
      setCustom(true);
      const h = shown >= 60 && shown % 60 === 0;
      setUnit(h ? 'h' : 'min');
      setText(String(h ? shown / 60 : shown));
      onChange(shown);
      return;
    }
    setCustom(false);
    onChange(v === '' ? undefined : Number(v));
  };
  const selected = custom ? 'custom' : value === undefined ? (above !== undefined ? '' : '1') : String(value);
  return (
    <span className={tr.lenPick} data-set={act}>
      <select className={styles.select} value={selected} aria-label={label} onChange={(e) => choose(e.target.value)}>
        {above !== undefined && <option value="">{t('bench.trend.useAbove', { level: above.level, span: trendShort(above.minutes, t) })}</option>}
        {TREND_CHOICES.map((m) => <option key={m} value={String(m)}>{t('bench.trend.nMin', { n: m })}</option>)}
        <option value="custom">{t('bench.trend.custom')}</option>
      </select>
      {custom && (
        <span className={tr.lenCustom}>
          <input
            id={id}
            className={styles.select}
            type="number"
            inputMode="decimal"
            min={unit === 'h' ? 0.1 : 1}
            max={unit === 'h' ? 24 : TREND_MINUTES_MAX}
            step="any"
            value={text}
            aria-label={t('bench.trend.customAmount')}
            aria-invalid={typed === undefined}
            title={t('bench.trend.customRange')}
            data-act="trend-custom"
            onChange={(e) => {
              setText(e.target.value);
              const m = parse(e.target.value, unit);
              if (m !== undefined) onChange(m);
            }}
          />
          <select
            className={styles.select}
            value={unit}
            aria-label={t('bench.trend.customUnit')}
            data-act="trend-unit"
            onChange={(e) => {
              const u = e.target.value === 'h' ? 'h' : 'min';
              setUnit(u);
              const m = parse(text, u);
              if (m !== undefined) onChange(m);
            }}
          >
            <option value="min">{t('bench.trend.unitMin')}</option>
            <option value="h">{t('bench.trend.unitH')}</option>
          </select>
          {typed === undefined && <span className={tr.lenBad} role="alert">{t('bench.trend.customRange')}</span>}
        </span>
      )}
    </span>
  );
}

/** The trend's label as a button that opens the same choices for this one instrument (Fable's Popover). BL567: `heading` names the window the menu sets (the trend under the display, or on the turned side); `which` gives
 * the button its `data-testid`, `trend-length-under` or `trend-length-back`. */
export function TrendLengthMenu({ minutes, value, above, onChange, heading, which, t }: { minutes: number; value: number | undefined; above: { level: string; minutes: number }; onChange: (m: number | undefined) => void; heading: string; which: 'under' | 'back'; t: TFunc }) {
  const word = trendLabel(minutes, t);
  return (
    <Popover label={word} aria={t('bench.trend.lenMenu', { label: word, which: heading })} title={heading} buttonClass={tr.lenBtn} act="trend-length" testId={`trend-length-${which}`} heading={heading} width={260}>
      <TrendLengthPicker value={value} above={above} onChange={onChange} t={t} act="trend-length-menu" label={heading} />
      <p className={tr.lenNote}>{t('bench.trend.fills')}</p>
    </Popover>
  );
}
