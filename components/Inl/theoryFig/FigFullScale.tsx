/**
 * T5 (phase 9, notes-T0.md §2 topic 7): the figures of the assumed full scale, a lazy group of their own (figViews.ts
 * `fullscaleFig`): `bit0` (every step of a 6-bit DAC against its code, the bit-0 steps on their median Q₀, and the full
 * scale that follows) and `lsbDef` (a 2-bit converter's levels under IEEE 1241's and TI's LSB). Data from
 * lib/inl/theory/fullscaleFig.ts, computed when first drawn (memoised there).
 */
import React, { useMemo } from 'react';
import { bit0Fig, lsbDefFig } from '../../../lib/inl/theory/fullscaleFig';
import { StaticFig } from './Kit';

export function FigBit0({ no }: { no: number }) {
  const fig = useMemo(() => bit0Fig(), []);
  return <StaticFig fig={fig} no={no} />;
}

export function FigLsbDef({ no }: { no: number }) {
  const fig = useMemo(() => lsbDefFig(), []);
  return <StaticFig fig={fig} no={no} />;
}
