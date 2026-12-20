// The debug log's SCPI trace as raw tuples (G6–G8, docs/debug-log/retention.md): what an instrument's session tap
// (`SessionTap` in lib/bench/scpi/session.ts, `KeyTap` in lib/bench/worker/debugprobes.ts) saw, kept as data and not
// as formatted text, so a ring in memory (G7's capture windows) and the format-2 writer with its fold (G6) share one
// shape. Framework-free; nothing here is written anywhere.

/** What a tap saw: a line sent, a reply to it, or no reply in time. */
export type TraceKind = 'send' | 'reply' | 'timeout';

/** One thing a tap saw. A `reply` and a `timeout` carry the command they answer and `ms`, so the line sent before them
 * can be written as part of the same exchange (its time is `t - ms`); a `send` that no reply or timeout follows (a
 * write, or a line whose answer never came before the session closed) stands alone. */
export interface TraceTuple {
  /** When the tap saw it: `DebugClock.now()` (monotonic ms, as every debug line's time). */
  t: number;
  /** The instrument's key, the line's source (`HMC8012:029677825`). */
  key: string;
  kind: TraceKind;
  /** The command line as sent (for `reply` and `timeout`: the command they answer). */
  cmd: string;
  /** The reply's text; '' for `send` and `timeout`. */
  text: string;
  /** `reply`: ms from send to reply; `timeout`: ms waited; `send`: NaN. */
  ms: number;
}
