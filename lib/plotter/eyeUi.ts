/**
 * O2c: the eye's unit interval from the measured edges, framework-free (the page's useEyeUi.ts calls it; notes-O2.md
 * "O2c"). From the `edges` job with automatic levels over the eye trace's whole record (edges.ts):
 * - `full`: UI = the median rising-edge period, a rising edge at 0.5 UI (the span kept, 2 after a half-period fold);
 * - `half`: UI = half of it, span 1, a rising edge at the fold's start, so rising and falling halves overlay with the
 *   opening between them; offered (`halfFits`) when the falling edges land at the rising edges' phase of that fold
 *   (`eyeUiFit` matches with both lists: duty cycle near 50 %);
 * - `fit`: whether the figure's own UI fits the edges (a UI of k whole periods is checked at UI / k; one under 3/4 of
 *   the period against both edge lists, as a half-period fold);
 * - `auto`: the patch that sets a measured UI when the eye opens or its trace changes, `null` when the visitor set it.
 */

import { eyeUiFit, eyeUiFromEdges, type EdgeResult, type EyeUi, type EyeUiFit } from './edges';
import type { EyeConfig } from './types';

export interface EyeUiState {
  /** The median rising-edge period, `null` without a complete period. */
  period: number | null;
  full: EyeUi | null;
  half: EyeUi | null;
  /** Whether the half-period fold fits (clock-like: duty near 50 %). */
  halfFits: boolean;
  /** How the figure's UI fits the edges (`null` without edges or UI). */
  fit: EyeUiFit | null;
  /** The figure's UI is under 3/4 of the period (a half-period fold): Align puts a rising edge at the fold's start. */
  halfLike: boolean;
}

/** The trigger offset that puts the first counted rising edge at `phase` UI of a fold of `span` UI of `ui`. */
export function eyeAlignOffset(edges: EdgeResult, ui: number, span: number, phase: number): number | null {
  if (!(ui > 0) || edges.risingTimes.length === 0 || edges.firstTime === null || !Number.isFinite(edges.firstTime)) return null;
  const w = Math.max(1, span) * ui;
  const raw = edges.risingTimes[0] - edges.firstTime - phase * ui;
  return ((raw % w) + w) % w;
}

export function eyeUiState(edges: EdgeResult | null | undefined, eye: EyeConfig): EyeUiState {
  const none: EyeUiState = { period: null, full: null, half: null, halfFits: false, fit: null, halfLike: false };
  if (!edges) return none;
  const period = edges.period?.median ?? null;
  const fullSpan = eye.uiFrom === 'half' || !(eye.uiSpan >= 1) ? 2 : Math.round(eye.uiSpan);
  const full = eyeUiFromEdges(edges, { uiSpan: fullSpan });
  const half = eyeUiFromEdges(edges, { half: true });
  const first = edges.firstTime ?? NaN;
  const halfFit = half ? eyeUiFit([edges.risingTimes, edges.fallingTimes], half.uiPeriod, half.triggerOffset, first) : null;
  let fit: EyeUiFit | null = null;
  let halfLike = false;
  const ui = eye.uiPeriod;
  if (period !== null && period > 0 && ui > 0) {
    const ratio = ui / period;
    if (ratio >= 0.75) fit = eyeUiFit([edges.risingTimes], ui / Math.max(1, Math.round(ratio)), eye.triggerOffset, first);
    else {
      halfLike = true;
      fit = eyeUiFit([edges.risingTimes, edges.fallingTimes], ui, eye.triggerOffset, first);
    }
  }
  return { period, full, half, halfFits: halfFit?.matches === true, fit, halfLike };
}

/** Whether the eye's UI should be measured (again) for the trace `traceId`: never set, or measured on another trace. */
export function eyeUiNeedsMeasure(eye: EyeConfig, traceId: string | null): boolean {
  if (!traceId || eye.uiFrom === 'visitor') return false;
  return eye.uiFrom === undefined || eye.uiTraceId !== traceId;
}

/** The eye config with a measured UI (`half` or the whole period) for `traceId`, or `null` without one. */
export function eyeWithMeasured(eye: EyeConfig, st: EyeUiState, half: boolean, traceId: string): EyeConfig | null {
  const u = half ? st.half : st.full;
  if (!u) return null;
  return { ...eye, uiPeriod: u.uiPeriod, triggerOffset: u.triggerOffset, uiSpan: u.uiSpan, uiFrom: half ? 'half' : 'period', uiTraceId: traceId };
}

/** The automatic patch when the eye opens or its trace changes: `null` when nothing is to be measured or no period. */
export function eyeAutoUi(eye: EyeConfig, edges: EdgeResult | null | undefined, traceId: string | null): EyeConfig | null {
  if (!traceId || !edges || !eyeUiNeedsMeasure(eye, traceId)) return null;
  return eyeWithMeasured(eye, eyeUiState(edges, eye), eye.uiFrom === 'half', traceId);
}
