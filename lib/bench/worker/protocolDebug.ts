// The debug log's part of the messages between Instrument control's page and its worker (protocol.ts re-exports it):
// what `debugStart` takes, what the snapshot's `debug` says, Mark now's answer. Types only. G9a added the retention
// view (`DebugLogView.retention`): per file its stored bytes, rate and how long its cap holds, what was dropped, the
// captures and the episode, the quota guard's caps and the settings in force (docs/debug-log/notes-G9a.md).

import type { CategoryId, DebugCaps, DebugSettings, TraceMode } from '../../debuglog';

/** G2: what the page tells the debug log about itself, written as `# meta:` lines of the header. Keys are plain
 * words; values are clipped to 2000 characters. */
export type DebugStartMeta = Readonly<Record<string, string | number | boolean | null>>;

/** G2: the debug log as the page shows it (the chip, Settings' card, Copy debug). Always in the snapshot. */
export interface DebugLogView {
  /** On now. */
  on: boolean;
  /** The ticked categories (of the present log, or of the last one after a stop). */
  categories: CategoryId[];
  /** Unix ms of the start of the present (or last) log; null before any. */
  since: number | null;
  /** Bytes in the file now as text (the chip's size: kept parts, after the cap), what they take as stored (G5: what
   * the cap counts; compressed parts at their compressed size), bytes written in all, lines recorded. */
  bytes: number;
  stored: number;
  written: number;
  lines: number;
  /** Plain bytes the cap (200 MB, counted stored) has removed (the oldest parts but the first), the Unix ms of the
   * first and last line removed (null when none, or none of them timed), and the cap. */
  dropped: number;
  droppedSpan: { from: number; to: number } | null;
  capBytes: number;
  /** G6b: the SCPI trace's mode (of the present or last log). */
  traceMode: TraceMode;
  /** The events file of the present (or last) log, as in `files` (kind `debug`); null before any. */
  file: { session: string; id: string; name: string } | null;
  /** G6b: the present (or last) log's files, each with its own numbers: the events file, then the trace file once it
   * has a part. The sizes above are these together (`capBytes` their caps together). */
  files: DebugFileView[];
  /** G7b: the capture windows of the present (or last) log: kept (finished), being written, dropped by the budget
   * (500 MB stored), and the stored bytes of those kept and being written (also in `bytes` and `stored` above, plain
   * and stored; `files` has the events and trace files alone). */
  captures: number;
  capturesOpen: number;
  capturesDropped: number;
  capturesStored: number;
  /** The summary as text lines (what was on, lines per category, worst lags, worst values): for Copy debug. */
  summary: string[];
  /** The last storage error of the debug file (writing stops being counted as kept), or null. */
  error: string | null;
  /** G9a: what the present (or last) log keeps and how long it holds at its rate; null before any. */
  retention: DebugRetentionView | null;
}

/** G7b: a capture Mark now made (`done.mark`). */
export interface DebugMarkReply {
  id: number;
  /** Its stem (`capture-0003-mark`); the file is `<session>_<name>.txt` in the session's debug folder. */
  name: string;
}

/** G6b: one file of the debug log (`DebugLogView.files`): sizes as in `DebugLogView`, its cap, its id in `files`. */
export interface DebugFileView {
  which: 'events' | 'trace';
  id: string;
  name: string;
  bytes: number;
  stored: number;
  written: number;
  dropped: number;
  droppedSpan: { from: number; to: number } | null;
  capBytes: number;
}

/** G9a: one of the debug log's three stores (the events file, the trace file, the captures) as Settings shows it:
 * "events: whole run", "trace: last 9 d", "holds about 2 d at this rate". */
export interface DebugRateView {
  which: 'events' | 'trace' | 'captures';
  /** Stored bytes now (what its cap counts: a part not yet compressed at its plain size). */
  stored: number;
  /** The cap in force (the quota guard's, G10: at most the one asked) and the one asked (the settings'). */
  capBytes: number;
  wantedCap: number;
  /** Stored bytes an hour over the last `rateSpanMs` (up to an hour), null for its first minute (and with nothing
   * written: 0). */
  perHour: number | null;
  rateSpanMs: number;
  /** How long the cap in force holds at that rate (ms), null without a rate or at 0. */
  holdsMs: number | null;
  /** Nothing removed by the cap (or, for the captures, by their budget): the whole run is kept. */
  whole: boolean;
  /** Unix ms from which it is kept whole: the start, or the last line its cap removed (null when unknown). */
  keptFrom: number | null;
  /** What was removed: plain bytes for the files (stored for the captures), and the Unix ms of the first and last line
   * removed (null when none, or for the captures). */
  dropped: number;
  droppedSpan: { from: number; to: number } | null;
}

/** G9a: what the debug log keeps (`DebugLogView.retention`). */
export interface DebugRetentionView {
  /** Events, trace, captures (always the three, the trace's 0 while it writes no file). */
  files: DebugRateView[];
  /** The captures: kept, being written, dropped by the budget, only counted (past the limit an hour per kind and
   * source), their stored bytes and the stored bytes dropped. */
  captures: { kept: number; open: number; dropped: number; limited: number; stored: number; droppedBytes: number };
  /** G8's episodes: how many turned long, whether one is open (`open`, also in its opening) and long, since when (Unix
   * ms of its first hit), its faults (kind, source, hits), hits folded so far. */
  episode: { episodes: number; open: boolean; long: boolean; since: number | null; faults: { trigger: string; source: string; n: number }[]; folded: number };
  /** G10's guard: the caps in force, whether they are scaled down to the free quota, and its last reading (null
   * before one, or without `navigator.storage.estimate`). */
  quota: { caps: DebugCaps; scaled: boolean; quota: number; usage: number; budget: number } | null;
  /** The settings in force (lib/debuglog/settings.ts). */
  settings: DebugSettings;
}
