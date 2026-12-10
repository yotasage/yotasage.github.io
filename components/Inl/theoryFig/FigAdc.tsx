/**
 * T3 (phase 9, notes-T0.md §2 topic 6, D71): the figures of topic 6 drawn so far: the interactive `ramp` (a 5-bit
 * ADC's transfer and its ramp histogram; a slider over the number of samples, 10³ … 10⁶, with the measured max |DNL|
 * against the true one, the largest error of any code's DNL and β₉₉ for that many samples in a polite live region).
 * Data from lib/inl/theory/adcFig.ts, cached per slider position there. A position not counted yet is computed one
 * frame after the slider moves, so the readout can say "Counting … samples" (shown only after 150 ms, CLAUDE.md "Every
 * wait is shown"); the slider itself follows the key or the pointer at once. T4: `sine` (an overdriving sine and its
 * bathtub histogram) and `stepped` (one transition found where the share of readings at code ≥ k crosses ½).
 */
import React, { useEffect, useId, useMemo, useState } from 'react';
import { RAMP_DEFAULT, RAMP_SAMPLES, rampFig, rampReady, sineFig, steppedFig } from '../../../lib/inl/theory/adcFig';
import { val } from '../../../lib/inl/theory/frame';
import { Fig, figCss as css, StaticFig, useFigWords } from './Kit';

const LAST = RAMP_SAMPLES.length - 1;

/** D71: the slider's state is the figure's own (not in the link, the session or undo); 10⁴ samples first. */
export function FigRamp({ no }: { no: number }) {
  const [want, setWant] = useState(RAMP_DEFAULT);
  const [shown, setShown] = useState(RAMP_DEFAULT);
  const fig = useMemo(() => rampFig(shown), [shown]);
  const words = useFigWords(fig);
  const id = useId();
  const busy = want !== shown;
  useEffect(() => {
    if (!busy) return;
    // One frame first, so the slider and the wait are painted before the counting holds the thread.
    let to = 0;
    const raf = requestAnimationFrame(() => {
      to = window.setTimeout(() => {
        rampFig(want);
        setShown(want);
      }, 0);
    });
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(to);
    };
  }, [busy, want]);
  const move = (p: number) => {
    const q = Math.max(0, Math.min(LAST, Math.round(p)));
    setWant(q);
    if (rampReady(q)) setShown(q);
  };
  const nWant = { n: val(RAMP_SAMPLES[want], 0) };
  const controls = (
    <div className={css.controls}>
      <div className={css.control}>
        <label htmlFor={`${id}-s`}>{words.w('slider')}</label>
        <input
          id={`${id}-s`}
          type="range"
          min={0}
          max={LAST}
          step={1}
          value={want}
          aria-valuetext={words.w('value', nWant)}
          onChange={(e) => move(Number(e.currentTarget.value))}
          data-testid="inl-fig-ramp-slider"
        />
        <span className={css.value} aria-hidden="true" data-v={words.v('value', nWant)}>
          {words.w('value', nWant)}
        </span>
      </div>
      <output htmlFor={`${id}-s`} aria-live="polite" aria-busy={busy} className={css.readout} data-testid="inl-fig-ramp-readout">
        {busy && (
          <span className={css.wait} data-label="busy">
            {words.w('busy', nWant)}{' '}
          </span>
        )}
        <span data-label="readout" data-v={words.v('readout')} className={busy ? css.stale : undefined}>
          {words.w('readout')}
        </span>
      </output>
    </div>
  );
  return <Fig fig={fig} no={no} words={words} controls={controls} />;
}

export function FigSine({ no }: { no: number }) {
  const fig = useMemo(() => sineFig(), []);
  return <StaticFig fig={fig} no={no} />;
}

export function FigStepped({ no }: { no: number }) {
  const fig = useMemo(() => steppedFig(), []);
  return <StaticFig fig={fig} no={no} />;
}
