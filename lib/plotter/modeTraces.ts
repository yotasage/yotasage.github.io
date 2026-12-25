/**
 * N5: several traces in Histogram and Eye mode. Histogram counts the first trace (`histogram.traceId`) and
 * `histogram.moreTraceIds` on shared bins; Eye folds the first (`eye.traceId`, with the eye's own UI fields) and each
 * of `eye.lanes` in a lane of its own. These helpers read and write that choice; the first stays the default (a
 * missing `traceId` is the first visible trace, F15), and one trace is the figure without the extra ones (ux.md §1
 * principle 5: the visitor can always go back). Small and framework-free (the page's Inspector and the layout use it).
 */
import { pickModeTrace } from './layoutMap';
import type { EyeConfig, EyeLaneConfig, FigureConfig } from './types';

/** At most this many traces in one histogram or eye (lanes stay wide enough to read; folds stay in memory). */
export const MAX_MODE_TRACES = 4;

type ModeFigure = Pick<FigureConfig, 'mode' | 'histogram' | 'eye'>;

/** The ids after the first that the mode shows (none outside Histogram and Eye). */
export function moreModeIds(figure: ModeFigure): string[] {
  if (figure.mode === 'histogram') return figure.histogram.moreTraceIds ?? [];
  if (figure.mode === 'eye') return (figure.eye.lanes ?? []).map((l) => l.traceId);
  return [];
}

/**
 * The visible traces the mode draws, in order: the first (`pickModeTrace`), then the others chosen that are visible,
 * each once, at most `MAX_MODE_TRACES`. Empty outside Histogram and Eye or with nothing visible.
 */
export function pickModeTraces<T extends { config: { id: string; visible: boolean } }>(traces: readonly T[], figure: ModeFigure): T[] {
  const first = pickModeTrace(traces, figure);
  if (!first) return [];
  const out = [first];
  for (const id of moreModeIds(figure)) {
    if (out.length >= MAX_MODE_TRACES) break;
    const t = traces.find((tr) => tr.config.id === id && tr.config.visible);
    if (t && !out.includes(t)) out.push(t);
  }
  return out;
}

/** The eye settings of lane `traceId`: the eye's own for the first, else the lane's UI fields over the eye's. */
export function laneEye(eye: EyeConfig, traceId: string | null): EyeConfig {
  const lane = traceId ? eye.lanes?.find((l) => l.traceId === traceId) : undefined;
  if (!lane || traceId === eye.traceId) return eye;
  const { lanes: _lanes, hold: _hold, uiFrom: _f, uiTraceId: _u, uiRun: _r, ...rest } = eye;
  const out: EyeConfig = { ...rest, traceId: lane.traceId, uiPeriod: lane.uiPeriod, triggerOffset: lane.triggerOffset, uiSpan: lane.uiSpan };
  if (lane.uiFrom !== undefined) out.uiFrom = lane.uiFrom;
  if (lane.uiTraceId !== undefined) out.uiTraceId = lane.uiTraceId;
  if (lane.uiRun !== undefined) out.uiRun = lane.uiRun;
  if (lane.hold) out.hold = true;
  return out;
}

/** The figure as lane `traceId` sees it (its eye settings in `figure.eye`), for the per-lane controls and hooks. */
export function laneFigure(figure: FigureConfig, traceId: string): FigureConfig {
  const eye = laneEye(figure.eye, traceId);
  return eye === figure.eye ? figure : { ...figure, eye: { ...eye, lanes: undefined } };
}

function laneOf(eye: EyeConfig, traceId: string): EyeLaneConfig {
  const out: EyeLaneConfig = { traceId, uiPeriod: eye.uiPeriod, triggerOffset: eye.triggerOffset, uiSpan: eye.uiSpan };
  if (eye.uiFrom !== undefined) out.uiFrom = eye.uiFrom;
  if (eye.uiTraceId !== undefined) out.uiTraceId = eye.uiTraceId;
  if (eye.uiRun !== undefined) out.uiRun = eye.uiRun;
  return out;
}

/**
 * The eye with lane `traceId`'s UI fields from `next` (an eye config as `laneEye` gave it, changed): the first lane's
 * go in the eye's own fields, another's in its `lanes` entry. Mask, style and palette changes apply to every lane.
 */
export function withLaneEye(eye: EyeConfig, traceId: string, next: EyeConfig): EyeConfig {
  const lanes = eye.lanes ?? [];
  const i = lanes.findIndex((l) => l.traceId === traceId);
  if (i < 0 || traceId === eye.traceId) return { ...next, traceId: eye.traceId, lanes: eye.lanes };
  const { uiPeriod: _p, triggerOffset: _o, uiSpan: _s, uiFrom: _f, uiTraceId: _u, uiRun: _r, traceId: _t, lanes: _l, hold: _h, ...shared } = next;
  const own = laneOf(next, traceId);
  const out: EyeConfig = { ...eye, ...shared, lanes: lanes.map((l, k) => (k === i ? own : l)) };
  return out;
}

/**
 * The figure patch that makes `ids` (the first first) the traces of the mode: Histogram keeps them as `traceId` and
 * `moreTraceIds`; Eye keeps each trace's own UI when it already had a lane (the first's moves into the eye's own fields
 * when another becomes first) and gives a new lane the first lane's UI, unmeasured, so it is measured on its own trace
 * (O2c). One id (or none) is one trace again. `shownFirst`: the trace drawn first now (a missing `traceId` is the
 * first visible one), whose UI is the eye's own.
 */
export function modeTracesPatch(figure: FigureConfig, ids: readonly string[], shownFirst: string | null = null): Partial<FigureConfig> {
  const list = [...new Set(ids)].slice(0, MAX_MODE_TRACES);
  if (figure.mode === 'histogram') {
    const { moreTraceIds: _m, ...hist } = figure.histogram;
    return { histogram: list.length > 1 ? { ...hist, traceId: list[0], moreTraceIds: list.slice(1) } : { ...hist, ...(list[0] ? { traceId: list[0] } : {}) } };
  }
  if (figure.mode !== 'eye') return {};
  const eye = figure.eye;
  const firstId = eye.traceId ?? shownFirst;
  const own = (id: string): EyeLaneConfig => {
    if (id === firstId) return laneOf(eye, id);
    const had = eye.lanes?.find((l) => l.traceId === id);
    if (had) return had;
    // A new lane: the first lane's span and UI until its own is measured (no `uiFrom`, no `uiTraceId`).
    return { traceId: id, uiPeriod: eye.uiPeriod, triggerOffset: 0, uiSpan: eye.uiSpan };
  };
  const lanes = list.map(own);
  const { lanes: _l, ...single } = eye;
  if (lanes.length === 0) return { eye: single };
  const { uiFrom: _f, uiTraceId: _u, uiRun: _r, ...rest } = single;
  const [first, ...more] = lanes;
  const next: EyeConfig = { ...rest, traceId: first.traceId, uiPeriod: first.uiPeriod, triggerOffset: first.triggerOffset, uiSpan: first.uiSpan };
  if (first.uiFrom !== undefined) next.uiFrom = first.uiFrom;
  if (first.uiTraceId !== undefined) next.uiTraceId = first.uiTraceId;
  if (first.uiRun !== undefined) next.uiRun = first.uiRun;
  if (more.length > 0) next.lanes = more;
  return { eye: next };
}
