/**
 * T3 (phase 9, notes-T0.md §2 topic 2): the figures of topic 2 drawn so far: `visits` (a staircase's readings over
 * three runs, each visit's settling readings hollow; code 2's visit means with their error bars and the pooled level
 * with its band); T4 `runTerm` (three run means per code, the truth, and the pooled level's bars without and with the
 * run-to-run term) and `topBit` (topic 3: the run difference of a top bit that changed, and its bit-weight fit). Data from
 * lib/inl/theory/poolFig.ts, computed when first drawn (memoised there).
 */
import React, { useMemo } from 'react';
import { runTermFig, topBitFig, visitsFig } from '../../../lib/inl/theory/poolFig';
import { StaticFig } from './Kit';

export function FigVisits({ no }: { no: number }) {
  const fig = useMemo(() => visitsFig(), []);
  return <StaticFig fig={fig} no={no} />;
}

export function FigRunTerm({ no }: { no: number }) {
  const fig = useMemo(() => runTermFig(), []);
  return <StaticFig fig={fig} no={no} />;
}

export function FigTopBit({ no }: { no: number }) {
  const fig = useMemo(() => topBitFig(), []);
  return <StaticFig fig={fig} no={no} />;
}
