/**
 * T3 (phase 9, notes-T0.md §2 topic 6, D71): the figures of topic 6 drawn so far: the interactive `ramp` (a 5-bit
 * ADC's transfer and its ramp histogram; a slider over the number of samples, 10³ … 10⁶, with the measured max |DNL|
 * against the true one, the largest error of any code's DNL and β₉₉ for that many samples in a polite live region).
 * Data from lib/inl/theory/adcFig.ts, cached per slider position there. A position not counted yet is counted in slices
 * of about 12 ms with a frame between them (T6: one long count held the thread, so Edge never started the wait's fade
 * and the visitor never saw it), so the readout can say "Counting … samples" with the share counted and, past a second,
 * the time left (shown only after 150 ms, CLAUDE.md "Every wait is shown"); the slider follows the key or pointer at once. T4: `sine` (an overdriving sine and its
 * bathtub histogram) and `stepped` (one transition found where the share of readings at code ≥ k crosses ½).
 */
import React, { useEffect, useId, useMemo, useState } from 'react';
import { RAMP_DEFAULT, RAMP_SAMPLES, rampCount, rampFig, rampReady, sineFig, steppedFig } from '../../../lib/inl/theory/adcFig';
import { val } from '../../../lib/inl/theory/frame';
import { Fig, figCss as css, StaticFig, useFigWords } from './Kit';

const LAST = RAMP_SAMPLES.length - 1;
/** T6: how long one slice of the ramp's count may hold the thread. */
const SLICE_MS = 12;

/** D71: the slider's state is the figure's own (not in the link, the session or undo); 10⁴ samples first. */
export function FigRamp({ no }: { no: number }) {
  const [want, setWant] = useState(RAMP_DEFAULT);
  const [shown, setShown] = useState(RAMP_DEFAULT);
  const fig = useMemo(() => rampFig(shown), [shown]);
  const words = useFigWords(fig);
  const id = useId();
  const busy = want !== shown;
  const [progress, setProgress] = useState<{ pct: number; left: number } | null>(null);
  useEffect(() => {
    if (!busy) return;
    // T6: slices of about 8 ms, each in a task of its own (a MessageChannel, which no browser clamps as it does nested
    // timers), so the frames between them paint the slider, the wait's fade and the share counted.
    let live = true;
    const ch = new MessageChannel();
    const t0 = performance.now();
    const n0 = rampCount(want, 0);
    const total = RAMP_SAMPLES[want];
    let said = 0;
    ch.port1.onmessage = () => {
      if (!live) return;
      const n = rampCount(want, SLICE_MS);
      if (n >= total) {
        rampFig(want);
        setProgress(null);
        setShown(want);
        return;
      }
      // The share and time left at most every 100 ms: a render per slice would cost more than the count on a slow device.
      const now = performance.now();
      if (now - said >= 100) {
        said = now;
        const rate = (n - n0) / Math.max(1, now - t0);
        setProgress({ pct: Math.floor((100 * n) / total), left: rate > 0 ? (total - n) / rate / 1000 : Infinity });
      }
      ch.port2.postMessage(0);
    };
    // One frame first, so the moved slider is painted before the first slice.
    const raf = requestAnimationFrame(() => ch.port2.postMessage(0));
    return () => {
      live = false;
      cancelAnimationFrame(raf);
      ch.port1.close();
    };
  }, [busy, want]);
  const move = (p: number) => {
    const q = Math.max(0, Math.min(LAST, Math.round(p)));
    setWant(q);
    setProgress(null);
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
            {words.w('busy', { ...nWant, pct: val(progress?.pct ?? 0, 0) })}
            {progress && progress.left >= 1 && Number.isFinite(progress.left) ? words.w('busyLeft', { left: val(Math.ceil(progress.left), 0) }) : ''}{' '}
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
