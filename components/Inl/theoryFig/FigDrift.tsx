/**
 * K20b (BL475): Figure `drift` of topic 3, the drift model (runs.p3's equation): panel A the offset o(t) with its 95 %
 * band over the hours of a made-up log and every visit less its code's level L and the gain term, panel B the gain g(t)
 * with its band and the outer codes' visits less L and the offset, per code from k₀; the run bars along the top and the
 * middle of the span dashed, where o = g = 0 and L is the transfer. Static. Data from lib/inl/theory/driftFig.ts, which
 * runs the analyser's own drift engine (lib/inl/drift.ts) when first drawn (memoised there); this group is a lazy chunk
 * of its own (figViews.ts `driftFig`), so the engine loads only with this figure.
 */
import React, { useMemo } from 'react';
import { driftFig } from '../../../lib/inl/theory/driftFig';
import { StaticFig } from './Kit';

export function FigDrift({ no }: { no: number }) {
  const fig = useMemo(() => driftFig(), []);
  return <StaticFig fig={fig} no={no} />;
}
