/**
 * T2 (phase 9, D70): the index of the theory's figure views, id → component (lib/inl/theory/figures.ts names the ids).
 * Theory.tsx draws a block `{ fig: id }` with the view named here and its number from `figNumbers`; a figure whose
 * view is not here yet is not placed. T3–T5 add theirs.
 */
import type React from 'react';
import { FigAnatomy, FigLinesPair, FigSum } from './FigLines';

export const FIG_VIEWS: Readonly<Record<string, React.ComponentType<{ no: number }>>> = {
  anatomy: FigAnatomy,
  lines: FigLinesPair,
  sum: FigSum,
};
