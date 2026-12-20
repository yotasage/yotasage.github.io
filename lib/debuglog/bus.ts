// The SCPI trace's one fan-out (G6b, docs/debug-log/retention.md): the instruments' taps (`KeyTap` in
// lib/bench/worker/debugprobes.ts) hand every tuple (tuple.ts) to a `TraceBus`, and whoever wants the trace listens:
// the recorder's format-2 writer (record.ts, the rolling trace file) and, from step G7, the capture ring. A tap asks
// `on` first, so while nobody listens a tap makes no tuple at all (one boolean check). Framework-free; nothing here
// runs on import or construction.

import type { TraceTuple } from './tuple';

export type TraceListener = (u: TraceTuple) => void;

export class TraceBus {
  private list: readonly TraceListener[] = [];
  /** Called when the first listener comes and when the last goes (the taps are set or taken away to match). */
  onChange: (() => void) | null = null;
  /** Throws of listeners, caught so a tap (inside the SCPI session's code) never sees one. */
  errors = 0;

  /** Whether anyone listens: a tap makes a tuple only then. */
  get on(): boolean {
    return this.list.length > 0;
  }

  /** Adds a listener; the returned function takes it away (again: nothing). */
  listen(fn: TraceListener): () => void {
    const was = this.list.length > 0;
    this.list = [...this.list, fn];
    if (!was) this.onChange?.();
    let live = true;
    return () => {
      if (!live) return;
      live = false;
      const at = this.list.indexOf(fn);
      if (at < 0) return;
      this.list = this.list.filter((_, i) => i !== at);
      if (this.list.length === 0) this.onChange?.();
    };
  }

  /** One tuple to every listener, in the order they came. */
  add(u: TraceTuple): void {
    const l = this.list;
    for (let i = 0; i < l.length; i++) {
      try {
        l[i](u);
      } catch {
        this.errors++;
      }
    }
  }
}

/** The trace modes (retention.md, "Trace modes"; the page's choice is step G9). `off`: no trace. `faults`: around
 * faults only, no rolling trace (the capture windows of G7b: captureLog.ts, capture files only). `folded`: the rolling trace
 * with repeated replies folded, plus the captures (the default when the SCPI trace is ticked). `every`: every exchange
 * in full, one line each (no fold), plus the captures. */
export type TraceMode = 'off' | 'faults' | 'folded' | 'every';
export const TRACE_MODES: readonly TraceMode[] = ['off', 'faults', 'folded', 'every'];
export const DEFAULT_TRACE_MODE: TraceMode = 'folded';
export const isTraceMode = (v: unknown): v is TraceMode => typeof v === 'string' && (TRACE_MODES as readonly string[]).includes(v);
/** Whether a mode writes the rolling trace (a trace file). */
export const traceRolls = (m: TraceMode): boolean => m === 'folded' || m === 'every';
