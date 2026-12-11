// FFT U1c-1: the studio shell's layout (docs/fft/design.md §3) and the status line's short analysis summary.
// The layout uses the plotter's shell code (lib/plotter/shellLayout.ts, components/Plotter/useShellLayout.ts) with the
// FFT tool's own key, limits, first visit and pane ids; it is read with every field checked on its own (parseLayout),
// so a damaged entry gives the defaults.

import { fmtInt, windowShortName } from './format';
import type { ShellSpec } from '../plotter/shellLayout';
import type { AnalysisConditions } from './types';

export const FFT_LAYOUT_KEY = 'ys.fft.layout.v1';

/**
 * Data & Setup on the left, Results on the right, both open on a first visit; the dock (Harmonics, Spurs, Window
 * figures) closed. The widths are as narrow as the panels read well (U1c-2a: Data & Setup's label-left sections at
 * 240 px; U1c-2b: Results as one list of rows at 200 px), so the plot keeps at least 60 % of 1440×900 with both open.
 */
export const FFT_SHELL: ShellSpec = Object.freeze({
  key: FFT_LAYOUT_KEY,
  limits: Object.freeze({
    left: Object.freeze({ min: 240, max: 440 }),
    right: Object.freeze({ min: 180, max: 480 }),
    dock: Object.freeze({ min: 0.12, max: 0.5 }),
  }),
  defaults: Object.freeze({ left: 240, right: 200, dock: 0.3, leftOpen: true, rightOpen: true, dockOpen: false }),
  ids: Object.freeze({ left: 'fft-left-pane', right: 'fft-right-pane', dock: 'fft-dock' }),
});

/** U1c-2b: the dock's chosen tab, kept beside the layout (the plotter's layout writer keeps only its own fields). */
export const FFT_DOCK_KEY = 'ys.fft.dock.v1';

/** The dock's tabs in their order (design.md §3; Compare came with U1c-3, Cursors with U3b). */
export const FFT_DOCK_TABS = Object.freeze(['harmonics', 'spurs', 'window', 'compare', 'cursors', 'markers'] as const);
export type FftDockTab = (typeof FFT_DOCK_TABS)[number];

/** The stored dock tab (`{"tab":"spurs"}`), or Harmonics for anything else. */
export function parseDockTab(raw: string | null | undefined): FftDockTab {
  if (!raw || raw.length > 200) return 'harmonics';
  try {
    const v: unknown = JSON.parse(raw);
    const tab = v && typeof v === 'object' ? (v as { tab?: unknown }).tab : undefined;
    return (FFT_DOCK_TABS as readonly unknown[]).includes(tab) ? (tab as FftDockTab) : 'harmonics';
  } catch {
    return 'harmonics';
  }
}

export const serializeDockTab = (tab: FftDockTab): string => JSON.stringify({ tab });

type Words = (key: string, params?: Record<string, string | number>) => string;

/**
 * The analysis in short for the status line (design.md §3): "DFT · N 1 048 576 · Kaiser β 38 · coherent";
 * Welch as "Welch · 7 × 4 096 · Hann"; the tone's coherence last, in the visitor's language. The cycles M are the
 * results rail's "Cycles in record (M)" row's alone (U4b-2, D36, P59), so the summary says coherent or not only.
 */
export function analysisSummary(c: AnalysisConditions, tone: { isCoherent: boolean; cycles: number }, t: Words): string {
  const parts: string[] = [];
  if (c.estimator === 'welch') parts.push('Welch', `${fmtInt(c.segments)} × ${fmtInt(c.transformN)}`);
  else parts.push(c.estimator === 'czt' ? 'CZT' : 'DFT', `N ${fmtInt(c.transformN)}`);
  parts.push(windowShortName(c.window, c.kaiserBeta, t));
  if (Number.isFinite(tone.cycles) && tone.cycles > 0) {
    parts.push(t(tone.isCoherent ? 'fft.shell.coherent' : 'fft.shell.nonCoherent'));
  }
  return parts.join(' · ');
}
