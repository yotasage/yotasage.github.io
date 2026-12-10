/**
 * T2 (phase 9, notes-T0.md §2 topic 1): the figures of topic 1 drawn so far: `anatomy` (Figure: one step's DNL and one
 * level's INL), `lines` (the end-point and best-fit lines and the INL against each) and the interactive `sum` (code 4's
 * level moved by a slider, D71: DNL bars over INL per code, the readouts in a polite live region); T3 adds
 * `offsetGain` (the ideal and the measured end-point line, the offset and the gain error arrowed), T4 `nonMono` (a
 * backward step, not monotonic, beside a falling staircase, monotonic and inverting), T5 `dacAdc` (a DAC's levels beside an
 * ADC's transition levels). Data from
 * lib/inl/theory/linesFig.ts, each computed when first drawn (memoised there; `sum` cached per slider position).
 */
import React, { useId, useMemo, useState } from 'react';
import { anatomyFig, dacAdcFig, linesFig, nonMonoFig, offsetGainFig, SUM_SLIDER, sumFig, sumIndex } from '../../../lib/inl/theory/linesFig';
import { Fig, figCss as css, StaticFig, useFigWords } from './Kit';

export function FigAnatomy({ no }: { no: number }) {
  const fig = useMemo(() => anatomyFig(), []);
  return <StaticFig fig={fig} no={no} />;
}

export function FigLinesPair({ no }: { no: number }) {
  const fig = useMemo(() => linesFig(), []);
  return <StaticFig fig={fig} no={no} />;
}

export function FigOffsetGain({ no }: { no: number }) {
  const fig = useMemo(() => offsetGainFig(), []);
  return <StaticFig fig={fig} no={no} />;
}

/** D71: the slider's state is the figure's own (not in the link, the session or undo); position 0 is what print and the
 *  harness see first. */
export function FigSum({ no }: { no: number }) {
  const [i, setI] = useState(() => sumIndex(SUM_SLIDER.value));
  const fig = useMemo(() => sumFig(i / 20), [i]);
  const words = useFigWords(fig);
  const id = useId();
  const mono = fig.values.monotonic.v === 1;
  const state = mono ? 'mono' : 'nonMono';
  const controls = (
    <div className={css.controls}>
      <div className={css.control}>
        <label htmlFor={`${id}-s`}>{words.w('slider')}</label>
        <input
          id={`${id}-s`}
          type="range"
          min={SUM_SLIDER.min}
          max={SUM_SLIDER.max}
          step={SUM_SLIDER.step}
          value={(i / 20).toFixed(2)}
          aria-valuetext={words.w('value')}
          onChange={(e) => setI(sumIndex(Number(e.currentTarget.value)))}
          data-testid="inl-fig-sum-slider"
        />
        <span className={css.value} aria-hidden="true" data-v={words.v('value')}>
          {words.w('value')}
        </span>
      </div>
      <output htmlFor={`${id}-s`} aria-live="polite" className={css.readout} data-testid="inl-fig-sum-readout">
        <span data-label="readout" data-v={words.v('readout')}>{words.w('readout')}</span>
        {' · '}
        <span data-label={state} data-v={words.v(state) || undefined} className={mono ? css.good : css.bad}>
          {words.w(state)}
        </span>
      </output>
    </div>
  );
  return <Fig fig={fig} no={no} words={words} controls={controls} />;
}

export function FigNonMono({ no }: { no: number }) {
  const fig = useMemo(() => nonMonoFig(), []);
  return <StaticFig fig={fig} no={no} />;
}

export function FigDacAdc({ no }: { no: number }) {
  const fig = useMemo(() => dacAdcFig(), []);
  return <StaticFig fig={fig} no={no} />;
}
