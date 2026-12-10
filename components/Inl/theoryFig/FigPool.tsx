/**
 * T3 (phase 9, notes-T0.md §2 topic 2): the figures of topic 2 drawn so far: `visits` (a staircase's readings over
 * three runs, each visit's settling readings hollow; code 2's visit means with their error bars and the pooled level
 * with its band). Data from lib/inl/theory/poolFig.ts, computed when first drawn (memoised there). T4 adds `runTerm`.
 */
import React, { useMemo } from 'react';
import { visitsFig } from '../../../lib/inl/theory/poolFig';
import { StaticFig } from './Kit';

export function FigVisits({ no }: { no: number }) {
  const fig = useMemo(() => visitsFig(), []);
  return <StaticFig fig={fig} no={no} />;
}
