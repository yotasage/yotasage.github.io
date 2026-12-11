/**
 * The INL & DNL analyser's chart look (D12, design.md "Charts"): colours and fonts every chart of the tool takes, so
 * the page passes the plotter's tokens once (read from its CSS variables) and an export can pass a print look. The
 * palettes are the plotter's Okabe–Ito order (logs A, B, … and runs) and a ramp over the codes.
 */

import type { SceneFont } from '../../plotter/scene/font';

export interface ChartTheme {
  /** Behind everything, the plot areas, grid lines (major, minor), axis lines. */
  bg: string;
  plot: string;
  grid: string;
  gridMinor: string;
  axis: string;
  /** Text, secondary text. */
  ink: string;
  ink2: string;
  /** The UI face (labels) and the mono face (ticks, readouts). */
  sans: string;
  mono: string;
  /** The accent (chosen range, hover line), flagged readings, excluded ranges, outside the range. */
  accent: string;
  flag: string;
  excluded: string;
  outside: string;
}

/** The plotter's Okabe–Ito order (design.md: A, B, … and for a pair P, N, the differential and the common mode). */
export const OKABE_ITO = ['#0072B2', '#D55E00', '#009E73', '#CC79A7', '#E69F00', '#56B4E9', '#F0E442', '#7F7F7F'] as const;

/** A light look for tests and exports (the page reads its own from the CSS variables). */
export const LIGHT_THEME: ChartTheme = {
  bg: '#ffffff', plot: '#ffffff', grid: '#dfe3ea', gridMinor: '#eef0f4', axis: '#8a93a3', ink: '#1b2330', ink2: '#526075',
  sans: 'Inter, system-ui, sans-serif', mono: '"JetBrains Mono", ui-monospace, monospace',
  accent: '#a21caf', flag: '#D55E00', excluded: '#b42318', outside: '#7f7f7f',
};

export const font = (family: string, size: number, weight = '400'): SceneFont => ({ weight, size, family });

/** Colour of run `k` (Okabe–Ito, skipping the log colours' first two so runs and logs A/B differ). */
export function runColour(k: number): string {
  const set = OKABE_ITO.slice(2, 7);
  return set[((k % set.length) + set.length) % set.length];
}

/**
 * Colour of the code at place `i` of `count` (lowest voltage first): a ramp from blue through green to orange whose
 * lightness alternates between neighbours, so adjacent codes stay apart on a band of many codes.
 */
export function codeColour(i: number, count: number): string {
  const f = count > 1 ? Math.min(1, Math.max(0, i / (count - 1))) : 0.5;
  const hue = 215 - f * 190;
  const light = i % 2 ? 44 : 58;
  return `hsl(${hue.toFixed(1)}, 70%, ${light}%)`;
}
