/**
 * L6a: the clock chip of a P/N pair (D19, the look of the plotter's ClockChip.tsx): "B's clock is 8 h 02 min 53 s
 * ahead of A's (fitted on 147 edges, ±0.45 reading)", and its controls: one reading earlier or later, a typed offset
 * (h:mm:ss or seconds), and the ways back, "Fitted" and "Header clocks only". Every change is one undo entry.
 */
import { useState } from 'react';
import type { LogClock } from '../../lib/inl/types';
import type { PairResult } from '../../lib/inl/pairTypes';
import { useI18n, type TFunc } from '../../lib/ui/i18n';
import { durationText, offsetFieldText, parseOffset, signed } from './format';
import s from '../../styles/InlPanels.module.css';

export interface ClockChipProps {
  pName: string;
  nName: string;
  pair: PairResult;
  /** The typed clock, or null when the fitted one is used. */
  typed: LogClock | null;
  /** N's time between readings, ms (one nudge). */
  intervalMs: number;
  onClock(next: LogClock | null, label: string): void;
}

const HEADER_ONLY: LogClock = { offsetMs: 0, ratePpm: 0, refMs: null, auto: false };

export function aheadWords(t: TFunc, pName: string, nName: string, aheadMs: number): string {
  if (Math.abs(aheadMs) < 500) return t('inl.clock.same', { n: nName, p: pName });
  return t(aheadMs > 0 ? 'inl.clock.ahead' : 'inl.clock.behind', { n: nName, p: pName, time: durationText(aheadMs) });
}

export default function ClockChip({ pName, nName, pair, typed, intervalMs, onClock }: ClockChipProps) {
  const { t } = useI18n();
  const [editing, setEditing] = useState(false);
  const [field, setField] = useState('');
  const clock = pair.clock;
  const aheadMs = -clock.offsetMs;
  const fit = pair.fit;
  const how = typed
    ? typed.offsetMs === 0 && typed.ratePpm === 0
      ? t('inl.clock.headerOnly')
      : t('inl.clock.typed')
    : fit.method === 'edges'
      ? t('inl.clock.fitted', { edges: fit.edges.matched, rms: fit.residual.rmsReadings.toFixed(2) })
      : t('inl.clock.header');
  const rate = clock.ratePpm !== 0 ? t('inl.clock.rate', { ppm: signed(clock.ratePpm, 2, true) }) : '';
  const now = aheadWords(t, pName, nName, aheadMs);
  const set = (next: LogClock | null, toAhead: number) => onClock(next, t('inl.undo.clock', { n: nName, from: signed(aheadMs / 1000, 3, true), to: signed(toAhead / 1000, 3, true) }));
  const nudge = (k: number) => set({ ...clock, offsetMs: clock.offsetMs - k * intervalMs, auto: false }, aheadMs + k * intervalMs);
  const submit = () => {
    const v = parseOffset(field);
    if (v === null) return;
    setEditing(false);
    set({ offsetMs: -v, ratePpm: 0, refMs: null, auto: false }, v);
  };

  return (
    <div className={s.clockChip} data-testid="inl-clock-chip" data-ahead-ms={Math.round(aheadMs)} data-typed={typed ? 'true' : 'false'}>
      <div className={s.clockText}>
        <span className={s.clockIcon} aria-hidden="true">◷</span>
        <span>
          {now} <span className={s.muted}>({how}{rate ? `, ${rate}` : ''})</span>
        </span>
      </div>
      <div className={s.rowBtns}>
        <button type="button" className={s.btn} onClick={() => nudge(-1)} title={t('inl.clock.earlierTip')} data-testid="inl-clock-earlier">−1</button>
        <button type="button" className={s.btn} onClick={() => nudge(1)} title={t('inl.clock.laterTip')} data-testid="inl-clock-later">+1</button>
        <button
          type="button"
          className={s.btn}
          aria-expanded={editing}
          onClick={() => {
            setField(offsetFieldText(aheadMs));
            setEditing((e) => !e);
          }}
          data-testid="inl-clock-type"
        >
          {t('inl.clock.type')}
        </button>
        {typed && (
          <button type="button" className={s.btn} onClick={() => set(null, fit.aheadMs)} data-testid="inl-clock-fitted">{t('inl.clock.backToFitted')}</button>
        )}
        {!(typed && typed.offsetMs === 0 && typed.ratePpm === 0) && (
          <button type="button" className={s.btn} onClick={() => set(HEADER_ONLY, 0)} data-testid="inl-clock-header">{t('inl.clock.useHeader')}</button>
        )}
      </div>
      {editing && (
        <form
          className={s.clockForm}
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <label className={s.fieldLabel}>
            {t('inl.clock.fieldLabel', { n: nName, p: pName })}
            <input className={s.input} value={field} onChange={(e) => setField(e.target.value)} placeholder="8:02:53" spellCheck={false} data-testid="inl-clock-field" />
          </label>
          <button type="submit" className={s.btn} disabled={parseOffset(field) === null}>{t('inl.clock.apply')}</button>
        </form>
      )}
    </div>
  );
}
