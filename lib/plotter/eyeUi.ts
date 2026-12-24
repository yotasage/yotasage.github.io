/**
 * O2c: the eye's unit interval from the measured edges, framework-free (the page's useEyeUi.ts calls it; notes-O2.md
 * "O2c", "O2d"). From the `edges` job with automatic levels over the eye trace's whole record (edges.ts) and its
 * timing (bitTime.ts, O2d: clock, data or irregular):
 * - `full`: a clock's (or an irregular signal's) UI = the median rising-edge period, a rising edge at 0.5 UI (the span
 *   kept, 2 after a half-period fold); data's UI = the bit time, the crossings at the UI's edges (their circular mean
 *   phase at the fold's start, so the opening is in the middle of each UI);
 * - `half` (clocks only): UI = half the period, span 1, a rising edge at the fold's start, so rising and falling halves
 *   overlay with the opening between them; offered (`halfFits`) when the falling edges land at the rising edges' phase
 *   of that fold (`eyeUiFit` matches with both lists: duty cycle near 50 %);
 * - `fit`: whether the figure's own UI fits the edges. A clock: a UI of k whole periods is checked at UI / k; one under
 *   3/4 of the period against both edge lists, as a half-period fold. Data: a UI of k bit times at UI / k against both
 *   lists, matching up to `DATA_FIT_RMS` (jittery data spreads its crossings wider than a clock's);
 * - `auto`: the patch that sets a measured UI when the eye opens or its trace changes, `null` when the visitor set it.
 */

import { signalTiming, type SignalKind, type SignalTiming } from './bitTime';
import { eyeUiFit, eyeUiFromEdges, type EdgeResult, type EyeUi, type EyeUiFit } from './edges';
import { eyeUiNeedsMeasure } from './eyeHold';
import type { EyeConfig } from './types';

export { eyeUiNeedsMeasure };

/** The largest circular spread of a data signal's crossings (fraction of the UI) for which a UI still matches. */
export const DATA_FIT_RMS = 0.15;

export interface EyeUiState {
  /** The median rising-edge period, `null` without a complete period. */
  period: number | null;
  /** O2d: clock, data or irregular (bitTime.ts), `null` without a complete period. */
  kind: SignalKind | null;
  timing: SignalTiming | null;
  /** The measured UI shown and proposed: the bit time for data, else the period. */
  measured: number | null;
  full: EyeUi | null;
  half: EyeUi | null;
  /** Whether the half-period fold fits (clock-like: duty near 50 %). */
  halfFits: boolean;
  /** How the figure's UI fits the edges (`null` without edges or UI), and the UI it was tested at. */
  fit: EyeUiFit | null;
  fitUi: number | null;
  /** The figure's UI is under 3/4 of a clock's period (a half-period fold): Align puts a rising edge at the fold's start. */
  halfLike: boolean;
  /** Where Align to an edge puts a rising edge, in UI: 0 for data and half-period folds (crossings at the UI's edges), else 0.5. */
  alignPhase: number;
}

/** The trigger offset that puts the first counted rising edge at `phase` UI of a fold of `span` UI of `ui`. */
export function eyeAlignOffset(edges: EdgeResult, ui: number, span: number, phase: number): number | null {
  if (!(ui > 0) || edges.risingTimes.length === 0 || edges.firstTime === null || !Number.isFinite(edges.firstTime)) return null;
  const w = Math.max(1, span) * ui;
  const raw = edges.risingTimes[0] - edges.firstTime - phase * ui;
  return ((raw % w) + w) % w;
}

export function eyeUiState(edges: EdgeResult | null | undefined, eye: EyeConfig): EyeUiState {
  const none: EyeUiState = { period: null, kind: null, timing: null, measured: null, full: null, half: null, halfFits: false, fit: null, fitUi: null, halfLike: false, alignPhase: 0.5 };
  if (!edges) return none;
  const period = edges.period?.median ?? null;
  const timing = signalTiming(edges);
  const kind = timing?.kind ?? null;
  const fullSpan = eye.uiFrom === 'half' || !(eye.uiSpan >= 1) ? 2 : Math.round(eye.uiSpan);
  const first = edges.firstTime ?? NaN;
  const both = [edges.risingTimes, edges.fallingTimes];
  const ui = eye.uiPeriod;
  if (timing && timing.kind === 'data' && timing.bit !== null && Number.isFinite(first)) {
    // Data: the bit time, the crossings' circular mean phase at the fold's start.
    const T = timing.bit;
    const at = eyeUiFit(both, T, 0, first);
    const full: EyeUi | null = at ? { uiPeriod: T, triggerOffset: at.meanPhase, uiSpan: fullSpan } : null;
    let fit: EyeUiFit | null = null;
    let fitUi: number | null = null;
    if (ui > 0) {
      fitUi = ui / Math.max(1, Math.round(ui / T));
      const f = eyeUiFit(both, fitUi, eye.triggerOffset, first);
      fit = f ? { ...f, matches: f.spreadRms <= DATA_FIT_RMS * fitUi } : null;
    }
    return { period, kind, timing, measured: T, full, half: null, halfFits: false, fit, fitUi, halfLike: false, alignPhase: 0 };
  }
  const full = eyeUiFromEdges(edges, { uiSpan: fullSpan });
  const half = eyeUiFromEdges(edges, { half: true });
  const halfFit = half ? eyeUiFit(both, half.uiPeriod, half.triggerOffset, first) : null;
  let fit: EyeUiFit | null = null;
  let fitUi: number | null = null;
  let halfLike = false;
  if (period !== null && period > 0 && ui > 0) {
    const ratio = ui / period;
    if (ratio >= 0.75) {
      fitUi = ui / Math.max(1, Math.round(ratio));
      fit = eyeUiFit([edges.risingTimes], fitUi, eye.triggerOffset, first);
    } else {
      halfLike = true;
      fitUi = ui;
      fit = eyeUiFit(both, ui, eye.triggerOffset, first);
    }
  }
  const halfFits = kind === 'clock' && halfFit?.matches === true;
  return { period, kind, timing, measured: period, full, half, halfFits, fit, fitUi, halfLike, alignPhase: halfLike || eye.uiFrom === 'half' ? 0 : 0.5 };
}

/** `eye` measured on `traceId` and, of a family, on its run `run` (BL769). */
function measuredOn(eye: EyeConfig, traceId: string, run: number | undefined): EyeConfig {
  const { uiRun: _, ...rest } = eye;
  return { ...rest, uiTraceId: traceId, ...(run === undefined ? {} : { uiRun: run }) };
}

/** The eye config with a measured UI (`half`: a clock's half period, when there is one) for `traceId` (and its run), or `null` without one. */
export function eyeWithMeasured(eye: EyeConfig, st: EyeUiState, half: boolean, traceId: string, run?: number): EyeConfig | null {
  const h = half && st.half !== null && st.kind !== 'data';
  const u = h ? st.half : st.full;
  if (!u) return null;
  return measuredOn({ ...eye, uiPeriod: u.uiPeriod, triggerOffset: u.triggerOffset, uiSpan: u.uiSpan, uiFrom: h ? 'half' : st.kind === 'data' ? 'bit' : 'period' }, traceId, run);
}

/**
 * The automatic patch when the eye opens or its trace (or the measured run of a family) changes: the measured UI, or (O2d) with no UI found the trace
 * marked as measured (`uiTraceId`, no `uiFrom`), which ends the fold's hold (eyeHold.ts); `null` when nothing is to be
 * measured or the edges are not in yet.
 */
export function eyeAutoUi(eye: EyeConfig, edges: EdgeResult | null | undefined, traceId: string | null, run?: number): EyeConfig | null {
  if (!traceId || edges === undefined || !eyeUiNeedsMeasure(eye, traceId, run)) return null;
  const measured = edges ? eyeWithMeasured(eye, eyeUiState(edges, eye), eye.uiFrom === 'half', traceId, run) : null;
  if (measured) return measured;
  const { uiFrom: _, ...rest } = eye;
  return measuredOn(rest, traceId, run);
}
