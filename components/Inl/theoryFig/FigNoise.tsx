/**
 * T3 (phase 9, notes-T0.md §2 topic 5): the figures of topic 5 drawn so far: `allan` (panel A the Allan deviation of
 * white and of white plus slow noise on log–log axes with the 1/√τ guide and the minimum ringed; panel B the
 * batch-means ratio against m, the line at 1). Both panels have a log X axis, so they get vertical grid lines. Data from
 * lib/inl/theory/noiseFig.ts, computed when first drawn (memoised there). T5: `resolution` (one reading's noise as a bell curve with ±σ and the
 * noise-free band of 6.6 σ; the span and both resolutions written above it).
 */
import React, { useMemo } from 'react';
import { allanFig, resolutionFig } from '../../../lib/inl/theory/noiseFig';
import { altKey, Fig, Panel, StaticFig, useFigWords } from './Kit';

export function FigAllan({ no }: { no: number }) {
  const fig = useMemo(() => allanFig(), []);
  const words = useFigWords(fig);
  return (
    <Fig fig={fig} no={no} words={words}>
      {fig.panels.map((p, i) => (
        <Panel key={p.id} panel={p} words={words} alt={words.w(altKey(fig, i))} xGrid />
      ))}
    </Fig>
  );
}

export function FigResolution({ no }: { no: number }) {
  const fig = useMemo(() => resolutionFig(), []);
  return <StaticFig fig={fig} no={no} />;
}
