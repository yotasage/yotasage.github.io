/**
 * T3 (phase 9, notes-T0.md §2 topic 4): the figures of topic 4 drawn so far: `carry` (a 4-bit DAC's DNL per code, the
 * major carry 0111 → 1000 in the accent, the quarter carries lighter). Data from lib/inl/theory/bitsFig.ts, computed
 * when first drawn (memoised there). T4: `weights` (a 3-bit DAC's levels as stacked bit weights).
 */
import React, { useMemo } from 'react';
import { carryFig, weightsFig } from '../../../lib/inl/theory/bitsFig';
import { StaticFig } from './Kit';

export function FigCarry({ no }: { no: number }) {
  const fig = useMemo(() => carryFig(), []);
  return <StaticFig fig={fig} no={no} />;
}

export function FigWeights({ no }: { no: number }) {
  const fig = useMemo(() => weightsFig(), []);
  return <StaticFig fig={fig} no={no} />;
}
