/**
 * The current trace (F2 fix): the one rule every part of the plotter uses to name "the trace" when the visitor has not
 * pointed at one, so the Inspector, the trace list, the status line, the dock's readouts, the cursor dots and the
 * pointer's snap always name the same trace. The visitor's choice (`selectedTraceId`) wins while that trace exists,
 * hidden or not (hiding never moves the choice; the eye in the trace list is the way back); without a choice, or once
 * the chosen trace is removed, it is the first visible trace in the document's order (the order the data core lays
 * out and the trace list shows), else the first trace. The first visible trace is also the default of the modes that
 * draw one trace (`pickModeTrace`, F15). Undo restores the traces and so the same answer. Framework-free.
 */

/** What the rule reads of a trace: its id and whether it is shown. */
export interface TraceKey {
  id: string;
  visible: boolean;
}

/** The first visible item, else null. */
export function firstVisibleOf<T>(items: readonly T[], key: (t: T) => TraceKey): T | null {
  for (const t of items) if (key(t).visible) return t;
  return null;
}

/** The current item of `items` by the rule above (`key` reads its id and visibility). */
export function currentOf<T>(items: readonly T[], selectedId: string | null | undefined, key: (t: T) => TraceKey): T | null {
  if (selectedId != null) for (const t of items) if (key(t).id === selectedId) return t;
  return firstVisibleOf(items, key) ?? items[0] ?? null;
}

const ofConfig = (t: { config: TraceKey }): TraceKey => t.config;
const self = (t: TraceKey): TraceKey => t;

/** The current trace of resolved traces (`{ config }`: the page's `PageTrace`, the core's `ResolvedTrace`). */
export function currentTrace<T extends { config: TraceKey }>(traces: readonly T[], selectedId: string | null | undefined): T | null {
  return currentOf<T>(traces, selectedId, ofConfig);
}

/** The current trace of trace configs (the document's `TraceConfig` list). */
export function currentTraceConfig<T extends TraceKey>(traces: readonly T[], selectedId: string | null | undefined): T | null {
  return currentOf<T>(traces, selectedId, self);
}

/** The first visible of resolved traces (the default of Histogram and Eye, F15). */
export function firstVisibleTrace<T extends { config: TraceKey }>(traces: readonly T[]): T | null {
  return firstVisibleOf<T>(traces, ofConfig);
}
