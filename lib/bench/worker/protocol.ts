// The messages between the Instrument control page and its worker (D38): the page posts commands and renders the
// state it gets back; ports, sessions, polling and files live in the worker. Types only, plus the version.
// docs/bench/modules-worker.md describes every field for the page.

import type { MeterState } from '../drivers/hmc8012';
import type { SupplyState } from '../drivers/hmc8042';
import type { SessionStatus } from '../scpi/session';
import type { DriverId } from '../drivers/identify';
import type { CompressPolicy } from '../log/compressPolicy';
import type { LogPlan } from '../log/plan';
import type { StoredFile } from '../log/store';
import type { CategoryId, RelayBatch, TraceMode } from '../../debuglog';

/** Raised when a message's shape changes; `hello` with another number is refused. 7 since G2: the debug log
 * (`debugStart`, `debugStop`, `debugRelay`, `Snapshot.debug`, `FileView.kind` `debug`); 8 since G3: `reconnect`; 9 since BL547: `InstrumentView.nextTry`;
 * 10 since BL527: `BusyView.session`; 11 since BL530: `plans`; BL538: `combine`'s `action: 'cancel'`; 12 since BL526:
 * `InstrumentView.queries`; 13 since BL552: `compress`, `download`'s `gz`, `FileView.gz`, `stored` and `compressing`; 14 since BL556: `DiagKind` `rxError`
 * (and its place in `DiagInstrument.counts`); 15 since L1: `LogPlan.rate` `{ kind: 'interval', intervalS }` (a reading
 * every x s) and `changes` with every mode, in `log`'s `plan`, `plans`' levels and `InstrumentView.plan`/`logPlan`; 16 since BL557: `LogPlan.tolerance` (`{ abs, relPct }`
 * of "only when it changes") in the same places; 17 since BL557's supplies: `LogPlan.tolerance`'s `absV` and `absA` (a supply's
 * voltage and current; absent, `abs` as before); 18 since BL558: `compress`'s `policy` (per file type, for the
 * browser's storage and the folder copy; absent, `on` and `live` as before); 19 since G6b: `debugStart`'s `trace` (the
 * trace mode), `DebugLogView.traceMode` and `files` (the debug log's events and trace files); 20 since G7b: `debugMark`
 * (Mark now, answered in `done.mark`), `DebugLogView.captures`, `capturesOpen`, `capturesDropped`, `capturesStored`. */
export const PROTOCOL = 20;

/** BL530: the log plan settings as the page holds them (lib/bench/view/settings.ts): the tool's, and those set for a
 * model or an instrument key. */
export interface PlanLevels {
  tool: LogPlan;
  models: Record<string, LogPlan>;
  keys: Record<string, LogPlan>;
}

// --- page → worker -------------------------------------------------------------------------------------------------

/** Every command carries `req` and is answered by one `done` with the same number. */
export type Command =
  /** First message: the worker opens its storage and looks for files of earlier sessions. Sends nothing to a port. */
  | { type: 'hello'; req: number; version: number }
  /** "Connect all": opens every granted instrument port, asks `*IDN?`, binds by serial; lost ones come back by themselves from then on. */
  /** With `key`: only that instrument, disconnected by hand before (its own port and ports nobody is known on). */
  | { type: 'connect'; req: number; key?: string; added?: boolean }
  /** "Try with simulated instruments": adds (and connects) or removes two simulated meters and two supplies. */
  /** `test` (K3, the browser harness only, from the page's `#sim-stream` and `#sim-idle`): `stream`, the second
   * simulated meter is left streaming as a dead tab leaves one; `idle`, the bench is added but not connected. */
  | { type: 'simulate'; req: number; on: boolean; test?: SimTest }
  /** Gives the front panel back and closes one instrument's link, or all (no `key`); its file is closed. */
  | { type: 'disconnect'; req: number; key?: string }
  /** Start or stop logging for the instruments named, or for all. M1 (D70, D71): `plan`, per instrument key, the
   * rate and format its next start uses (kept for the worker's life; an instrument not named keeps its own, every
   * reading in the HMC format by default). A plan given while it logs applies at its next start (`plan` events
   * line with `applies=next start`). Checked whole before anything starts or stops. */
  | { type: 'log'; req: number; on: boolean; keys?: string[]; plan?: Record<string, LogPlan> }
  /** BL530: the page's plan settings as levels, sent whenever they change (and once the worker is ready): what an
   * instrument's next log uses when no `log { plan }` named it since (its key, else its model, else the tool's). An
   * instrument that first connects during a "Start all" run joins with it. Replaces the plans `log { plan }` gave. */
  | { type: 'plans'; req: number; levels: PlanLevels }
  /** The front-panel button (D41): pause polling and send `SYST:LOC`, or go on. */
  | { type: 'panel'; req: number; key: string; pause: boolean }
  /** The visitor's note, into the events file. */
  | { type: 'note'; req: number; text: string }
  /** A finished file as a Blob (in `done`); waits until the journal has released it (D49). BL552: plain (decompressed
   * when kept compressed), or with `gz` as gzip (named `<name>.gz`; a file kept plain is compressed for it). */
  | { type: 'download'; req: number; session: string; id: string; gz?: boolean }
  /** BL552: the page's "Compress finished files", sent when the worker is ready and at every change (off until then). */
  /** BL552 `on`: compress finished files; L3 `live`: compress files while they are written, a batch every `batchMs`
   * (default and for visitors 5 min; the harness's hook shortens it). BL558 `policy`: per file type (log/compressPolicy.ts);
   * when given it rules, `on` and `live` are then ignored. */
  | { type: 'compress'; req: number; on: boolean; live?: boolean; batchMs?: number; policy?: CompressPolicy }
  | { type: 'remove'; req: number; session: string; id: string }
  /** Drops a remembered instrument that is not connected. */
  | { type: 'forget'; req: number; key: string }
  /** C6 (Remove): disconnects it if connected (the page asks the long-run question first), stops its log, hides it
   * (kept in `instruments.json`, never listed or connected until shown again); `forgetPort` also gives up the
   * browser's permission for its port, now when the port is there, else when it is next identified (not for a
   * simulated instrument). */
  | { type: 'hide'; req: number; key: string; forgetPort: boolean }
  /** C6: a hidden instrument back: it is listed and connected again at the next "Connect all" or port event. */
  | { type: 'show'; req: number; key: string }
  /** C6 ("Forget completely"): a hidden instrument dropped from every list, its name too; the port's permission is
   * given up now when the port is there, else when it is next identified. */
  | { type: 'forgetHidden'; req: number; key: string }
  /** Stops every log, gives every front panel back and closes every link. The worker stays usable. */
  | { type: 'stopAll'; req: number }
  /** `stopAll`, then the events file and the storage are closed; the worker takes no command after it. */
  | { type: 'shutdown'; req: number }
  /** X2: the diagnostic entries kept since connect, of one instrument or all; `since` a `seq` (only newer ones),
   * `limit` the newest so many per instrument. Answered in `done.diagnostics`; works before `hello` too. */
  | { type: 'diagnostics'; req: number; key?: string; since?: number; limit?: number }
  /** X2 (W4): the visitor has seen the warnings of `key` (all without it) up to `seq` `upTo`. */
  | { type: 'ackDiagnostics'; req: number; key?: string; upTo: number }
  /** X2 (W2): everything the worker knows now, as one JSON-able object in `done.debug`; `entries` diagnostic
   * entries per instrument (default 200). */
  | { type: 'debug'; req: number; entries?: number }
  /** K1 (D64): one read-only query typed by the visitor, sent ahead of the polls; answered in `done.console`. A line
   * the console's gate refuses is not sent and the command rejects with the reason. */
  | { type: 'console'; req: number; key: string; line: string }
  /** K1 (D65): the visitor's name for an instrument (at most 24 characters; '' takes it away). */
  | { type: 'nickname'; req: number; key: string; name: string }
  /** K1 (D67): "Stop the stream" on a port whose status is `streaming`: `DATA:STREAM 0` as the only line, the line
   * drained, then identified as usual. Never sent unasked. */
  | { type: 'streamStop'; req: number; port: string }
  /** K2 (D68): the folder for the live copy (`showDirectoryPicker`, with permission granted), or null for none.
   * Files created from then on go to it; posting the same folder again (after its permission came back) is
   * "Reconnect folder": the copy catches up. Another folder: files not yet whole in the old one start again there. */
  | { type: 'folder'; req: number; handle: FileSystemDirectoryHandle | null }
  /** K2 (D68): saves a finished file (this session's, released, or one found on load) to the folder, whole; a
   * recovered file that was being copied is joined from its parts. Its name in the folder is `FileView.target`. */
  | { type: 'folderSave'; req: number; session: string; id: string }
  /** M1 (D69): "Stop after" / "Stop at": the run (no `keys`) or the instruments named stop logging at `at` (Unix ms)
   * as Stop does, without its question, on the worker's own clock; null takes the time away. Refused for a time
   * past or more than 7 days ahead and while none of them logs. A time ends with the run (or the instrument's
   * log) and with the worker (a reload). */
  | { type: 'stopAfter'; req: number; keys?: string[]; at: number | null }
  /** M3 (D73): the combined file of finished data files (every reading) at one row every `rateMs` of the PC clock
   * (`COMBINE_RATES_MS`, lib/bench/log/combine.ts); answered in `done.combined` once the file is stored. BL538:
   * `action: 'cancel'` stops the one being made at its next slice; its half-made file is deleted and its `combine`
   * rejects with "Cancelled." (nothing to cancel is no error). */
  | { type: 'combine'; req: number; action?: 'make'; files: FileRef[]; rateMs: number }
  | { type: 'combine'; req: number; action: 'cancel' }
  /** M4 (D74, D75): `measure` the clocks of `keys` (default every connected HMC8012 and HMC8042), or `set` the clocks
   * of `keys` from this computer's clock; a supply is set only when `supplies` names it too (its own log is not read,
   * D36). Answered in `done.clocks`, one result per key. */
  | { type: 'clocks'; req: number; action: 'measure' | 'set'; keys?: string[]; supplies?: string[] }
  /** M5 (D76): the files on a meter (`key` an HMC8012): `list` its stick (`EXT`) or internal memory (`INT`), `read` a
   * file it listed to this computer (a `stick` file), `cancel` the read running on it. Answered in `done.stick`. */
  | { type: 'stick'; req: number; key: string; action: 'list' | 'read' | 'cancel'; where?: 'EXT' | 'INT'; name?: string }
  /** G2 (docs/debug-log/plan.md): the visitor turned the debug log on (or, while on, changed its categories; `meta`
   * is then written as a `meta` line). `categories` from `CATEGORY_IDS` (lib/debuglog), an unknown one refused; `meta`
   * the page's own (`page`: its URL path, `commit`, `settings`: compact text), written in the file's header. Nothing
   * is recorded or stored before it. Starts a new file (`InstrumentControl_debug_<date>_<time>.txt`). G6b: `trace`, the
   * SCPI trace's mode (`off`, `faults`, `folded`, `every`; absent: `folded` at a start, unchanged while on); it writes
   * only while `scpi` is ticked, to a file of its own (`…_trace.txt`). */
  | { type: 'debugStart'; req: number; categories: CategoryId[]; meta?: DebugStartMeta; trace?: TraceMode }
  /** G2: the debug log off: its probes stop, the summary is written, the file closed (then downloadable). */
  | { type: 'debugStop'; req: number }
  /** G2: lines of the page's `DebugRelay` (lib/debuglog/relay.ts) for the worker's file; ignored while it is off. */
  | { type: 'debugRelay'; req: number; batch: RelayBatch }
  /** G7b: Mark now: the last 5 minutes of the SCPI trace as a capture of its own (a file next to the session's, a
   * `capture-begin` line in the events). Answered in `done.mark`: the capture's id and name, or none while the debug
   * log is off or keeps no captures (the SCPI trace not ticked, or its mode `off`). */
  | { type: 'debugMark'; req: number }
  /** G3: reconnect after a reload of the tab: connects these instruments (keys) and only these, on every source;
   * another instrument found on a port is given its keys back and the port closed (`released`, as after a
   * Disconnect). The automatic looks after it keep to them until "Connect all", Add instrument or the simulated
   * bench. Read-only as every connect. */
  | { type: 'reconnect'; req: number; keys: string[] };

/** G2: what the page tells the debug log about itself, written as `# meta:` lines of the header. Keys are plain
 * words; values are clipped to 2000 characters. */
export type DebugStartMeta = Readonly<Record<string, string | number | boolean | null>>;

/** A stored file: this session's or one found on load. */
export interface FileRef {
  session: string;
  id: string;
}

export type CommandType = Command['type'];

// --- worker → page -------------------------------------------------------------------------------------------------

export type WorkerMessage =
  | { type: 'state'; state: Snapshot }
  | { type: 'live'; t: number; live: LiveView[] }
  | { type: 'done'; req: number; ok: true; blob?: Blob; name?: string; diagnostics?: DiagnosticsReply; debug?: DebugReport; console?: ConsoleReply; combined?: CombineReply; clocks?: ClocksReply; stick?: StickReply; mark?: DebugMarkReply }
  | { type: 'done'; req: number; ok: false; error: string }
  /** An error nobody caught. The worker goes on where it can; the page shows it. Also in `Snapshot.problems`. */
  | { type: 'fatal'; message: string };

export type PortStatus =
  /** Granted and not open. */
  | 'free'
  | 'opening'
  /** Open: drain, then `*IDN?` (300 ms at least). */
  | 'identifying'
  /** An instrument is bound to it: `key`. */
  | 'bound'
  /** A meter left streaming (`DATA:STREAM 1` of a dead tab): nothing was sent; the port was closed again. */
  | 'streaming'
  /** No answer to `*IDN?`. */
  | 'silent'
  /** An answer that is no identity. */
  | 'unknown'
  /** The instrument on it already has a link. */
  | 'duplicate'
  /** `open()` failed (in use by another tab or program): `message`. */
  | 'failed'
  /** Its close did not return (D48): power-cycle the instrument, then reload the page. Never opened again. */
  | 'frozen'
  /** Closed by the visitor's Disconnect; "Connect all" opens it again. */
  | 'released';

export interface PortView {
  id: string;
  /** `USB 0aad:00ff (1)` or `simulated HMC8012 (1)`. */
  label: string;
  /** `0aad:00ff`; a simulated port gives the id of the instrument it emulates (X9). */
  usb: string;
  simulated: boolean;
  status: PortStatus;
  message: string;
  /** The instrument last identified on it. */
  key: string | null;
  /** Unix ms of the status. */
  since: number;
}

export type InstrumentStatus =
  /** Remembered from an earlier visit (D14), not seen in this one. */
  | 'absent'
  /** Bound; its state is being read. */
  | 'starting'
  /** Polling. */
  | 'connected'
  /** Front-panel pause (D41): not polled, keys unlocked. */
  | 'paused'
  /** The link ended by itself; the worker looks for the instrument again. */
  | 'lost'
  /** It stopped answering; the link was closed and is tried again. */
  | 'notAnswering'
  /** D48. */
  | 'frozen'
  /** The front panel is being given back and the link closed. */
  | 'stopping'
  /** Closed by the visitor. */
  | 'disconnected';

/** C6: an instrument the visitor removed (hidden), for the Settings tab's list; shown while it is not connected. */
export interface HiddenView {
  key: string;
  model: string;
  serial: string;
  /** '' when it has none. */
  nickname: string;
  simulated: boolean;
  /** Unix ms it was last identified (0: never, for a simulated one hidden before it was seen). */
  lastSeen: number;
  /** Its port is there in this visit (a real one identified on a port still plugged in, a simulated one while the
   * simulated bench is on): the permission can be given up now. */
  present: boolean;
  /** The port's permission is given up when the port is next identified (Remove's option while it was away). */
  forgetPort: boolean;
}

export interface InstrumentView {
  /** `<model>:<serial>`. */
  key: string;
  model: string;
  serial: string;
  firmware: string;
  driver: DriverId;
  simulated: boolean;
  status: InstrumentStatus;
  /** What the status word does not say, in the site's words; '' when it says it all (X2: never the browser's or
   * the instrument's raw text, which is in `raw` and the diagnostics). */
  message: string;
  /** Why the link ended, for `lost`, `notAnswering` and `frozen` (X2); null otherwise. */
  reason: LinkReason | null;
  /** The raw text behind the status: the browser's error, the instrument's or the driver's message; '' when none. */
  raw: string;
  /** Its diagnostic entries since connect (X2): the page's warning mark is `unseen` > 0. */
  diag: DiagSummary;
  /** Label of the port it is on, or was last on. */
  port: string | null;
  usb: string;
  /** Logging is wanted (rows are written while readings come). */
  logging: boolean;
  /** A log of it can be started now (it has a driver and is connected, or lost and looked for). */
  loggable: boolean;
  /** The data file being written, if any. */
  file: string | null;
  /** Unix ms: of the status, and when it last answered. */
  since: number;
  lastSeen: number;
  /** Times its link ended by itself in this session. */
  losses: number;
  /** BL547: Unix ms of the next automatic try of its port while it is lost or not answering and the port is still
   * there (soon after the end, then 5 and 10 and 15 minutes apart, `SLOW_MS`); null when none is planned (being tried
   * now, its port gone, or connected). Connect on its card tries at once. */
  nextTry: number | null;
  /** The state as last read (the drivers' own shapes, modules.md); null until read. */
  meter: MeterState | null;
  supply: SupplyState | null;
  /** Bytes an hour a log of it would take at its present settings (D22): the size shown before a start. */
  estimateBytesPerHour: number;
  /** K1 (D65): the visitor's name for it, '' when none. Never in a data file's name or header. */
  nickname: string;
  /** M1 (D70, D71): the plan its next start uses, and the one its log is written with now (null while it does not
   * log). They differ when the plan was changed during the log: the change applies at the next start.
   * `estimateBytesPerHour` is for `plan`, from its last reading when it has one. */
  plan: LogPlan;
  logPlan: LogPlan | null;
  /** M1 (D69): Unix ms when its own log stops by itself ("Stop after" on its card); null: none. */
  stopAt: number | null;
  /** M4 (D74): its clock as last measured (kept after its link ends, with the time it was measured); null: never. */
  clock: ClockView | null;
  /** M6b (BL537): its files are being listed or read: Start, Pause reading and Disconnect are refused until done. */
  files?: boolean;
  /** BL526: the read-only queries its console sends (its driver's `policy.console`, in the driver's order; the
   * identify list for an instrument without a driver). The page offers them as "Which queries?". */
  queries: readonly string[];
}

/** The numbers that move, per instrument with a link or a log. At most about ten messages a second carry them. */
export interface LiveView {
  key: string;
  /** Unix ms of the last reading (0: none yet) and its age when the message was made. */
  t: number;
  ageMs: number;
  /** Meter: the reply as sent and its number (NaN: over range or no number). Supply: '' and NaN. */
  text: string;
  value: number;
  /** Supply: U1, I1, U2, I2 as sent, null for a channel that is off; null for a meter. */
  channels: (string | null)[] | null;
  /** Supply: whether any output is live (no row is written while none is, D52). */
  anyLive: boolean | null;
  /** Readings since the worker started, and per second over the last 1 to 2 s. */
  readings: number;
  perSecond: number;
  /** Rows written to its files per second, over the same 1 to 2 s (0 while nothing is logged or written). */
  rowsPerSecond: number;
  /** Rows and bytes written in this session, in the current file, and bytes an hour at the rate so far. */
  rows: number;
  bytes: number;
  fileRows: number;
  fileBytes: number;
  bytesPerHour: number;
  /** Send to first reply byte of the last command, and the largest since the link opened, ms. */
  latencyMs: number;
  latencyMaxMs: number;
  /** Of the present link: polls sent; meter readings kept while the value held (once per ADC period); queries that
   * got no reply; poll faults; times the meter's reading clock was locked again. */
  polls: number;
  held: number;
  timeouts: number;
  faults: number;
  relocks: number;
  /** Readings the log could not write (before the first state). */
  skipped: number;
}

/** A wait the page shows (every wait is shown). `total` 0: not countable. */
export interface BusyView {
  id: number;
  what: 'storage' | 'recovering' | 'connecting' | 'reading-state' | 'panel' | 'stopping' | 'download' | 'deleting' | 'shutdown' | 'console' | 'stream-stop'
    /** K2 (D78): bytes copied to the folder (`key` the file's `id`): a catch-up, a join at close, a save. */
    | 'copy'
    /** M3 (D73, D78): the combined file being made: `done`/`total` input rows read. */
    | 'combine'
    /** M4 (D74, D75, D78): clocks measured or set: `done`/`total` instruments (`key` null). */
    | 'clocks'
    /** M5 (D76, D78): `stick-list` a meter's files listed (`done`/`total` files counted, 0 while it lists); `stick`
     * one read (`done` bytes, `total` the estimate, refined from the rows as they come; `key` the meter). */
    | 'stick-list'
    | 'stick';
  /** The instrument or file it is about, if one. */
  key: string | null;
  done: number;
  total: number;
  /** Unix ms. */
  since: number;
  /** M6b: a `stick` read the visitor cancelled: its bytes go on until the meter has finished sending. */
  cancelling?: boolean;  /** BL527: a `copy` wait's file is `session` + `key` (its id): a recovered file may share an id with one of this
   * session, so the page finds the file by both. Set on `copy` waits only. */
  session?: string;
}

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

/** K2 (D68): the folder of the live copy. */
export interface FolderView {
  /** The folder's own name, as the picker showed it. */
  name: string;
  /** `copying`: parts every 10 s, joined at each file's close. `refused`: the browser took the permission away
   * (NotAllowedError): offer "Reconnect folder" (post the same handle again). `failed`: another error (`error`);
   * tried again every 10 s and on reconnect. Files stay whole in the browser all the while. */
  state: 'copying' | 'refused' | 'failed';
  /** The last error, in English; null while copying. */
  error: string | null;
  /** Unix ms the folder was set, and of the last part, join or save written (null: none yet). */
  since: number;
  last: number | null;
  /** Files that go to the folder and are not yet whole there, and their bytes written in the browser that are not
   * yet in the folder. */
  files: number;
  behind: number;
}

/** K3: the simulated bench as a browser check wants it (`simulate`'s `test`). */
/** M6a: `own-log`, the second meter's own log runs (the check of Set clocks refusing it). */
export type SimTest = 'stream' | 'idle' | 'own-log';

/** K1 (D64): the answer to a console query. */
export interface ConsoleReply {
  /** The line as sent (trimmed). */
  sent: string;
  /** The reply as the instrument sent it ('' after a timeout); at most 4 096 characters reach a reply. */
  text: string;
  /** Unix ms of the reply's arrival, or of the timeout. */
  t: number;
  /** Send to reply, ms; null after a timeout. */
  ms: number | null;
  /** No reply in time: `errors` holds the error queue as read after it. */
  timeout: boolean;
  errors: string[];
}

/** M3 (D73): the combined file made: a file of this session (`kind` `combined`), stored and released. */
export interface CombineReply {
  session: string;
  id: string;
  name: string;
  /** Rows written (no header), the columns (Time first), its bytes. */
  rows: number;
  columns: string[];
  bytes: number;
  /** Input rows read, and of them skipped (a time earlier than the row before, or a line that is no row). */
  inputRows: number;
  skipped: number;
  /** Unix ms of its first and last row (null: no row: nothing of the files stood at any tick). */
  first: number | null;
  last: number | null;
}

/** M4 (D74): an instrument's clock against this computer's. */
export interface ClockView {
  /** Instrument − this computer, s, to the ms (positive: it is ahead). */
  offsetS: number;
  /** ± ms: half the window its seconds ticked over in. */
  uncMs: number;
  /** Unix ms of the measurement. */
  t: number;
  /** After its connect, on request, or right after setting it. */
  why: 'connect' | 'request' | 'set';
}

/** M4: one instrument's part of a `clocks` command. */
export interface ClockResult {
  key: string;
  /** `measured`; `set` (its time line went at its moment: `after` shows where it landed); `refused`: nothing was
   * written (`reason`: its own log runs, a supply not ticked, not connected, paused for its panel…); `failed`: no
   * answer, a lost link or a clock that did not tick (`reason`). */
  result: 'measured' | 'set' | 'refused' | 'failed';
  /** In English ('' none). */
  reason: string;
  /** For `measure`: the measurement in `after`. For `set`: before and after (null: not measured). */
  before: ClockView | null;
  after: ClockView | null;
  /** For `set`: the lines that set it ('' none), when the time line was handed to the link against its whole second
   * (ms; about −2 on time), the tries and the error queue read after. */
  date: string;
  time: string;
  lateMs: number | null;
  tries: number;
  errors: string[];
}

export interface ClocksReply {
  results: ClockResult[];
}

/** M5 (D76): a file the meter listed. `rows` from `DATA:POIN?` (null: no number); `bytes` and `seconds` are estimates
 * (24 bytes a row, 30 kB/s from the stick, 15 kB/s internal, and the quiet wait at the end); null without rows. */
export interface StickFile {
  name: string;
  rows: number | null;
  bytes: number | null;
  seconds: number | null;
}

/** M5: a file read to this computer. `result` `saved`: whole, stored as a `stick` file (`file`); `cancelled`: the
 * visitor's Cancel (nothing kept); `failed` (`reason`): no answer, a lost link, or still sending at the time limit
 * (nothing kept). `ms` from the send to the last byte, `rate` bytes a second from the first byte to the last. */
export interface StickRead {
  name: string;
  result: 'saved' | 'cancelled' | 'failed';
  reason: string;
  file: (FileRef & { name: string }) | null;
  bytes: number;
  rows: number;
  ms: number;
  rate: number;
}

export interface StickReply {
  key: string;
  where: 'EXT' | 'INT';
  /** `list`: the files in the meter's order (t: Unix ms of the list). */
  files?: StickFile[];
  t?: number;
  /** `read`. */
  read?: StickRead;
}

/** A file as the page lists it: `StoredFile` (modules.md) and where it is from. `session` + `id` is its key. */
export interface FileView extends StoredFile {
  /** Of this worker's session (false: found on load, of an earlier one). */
  current: boolean;
}

export interface Snapshot {
  version: number;
  /** Counts up with every snapshot. */
  seq: number;
  /** Unix ms. */
  t: number;
  /** `starting` until `hello` is done; `failed`: no storage (`problems` says why); `ended` after `shutdown`. */
  boot: 'starting' | 'ready' | 'failed' | 'ended';
  session: string | null;
  /** Web Serial exists in the worker. Without it only the simulated instruments work. */
  serial: boolean;
  /** The simulated bench is on. */
  simulated: boolean;
  /** "Connect all" was pressed: lost instruments are looked for again. */
  armed: boolean;
  /** Any instrument is logging: the page keys its Web Lock, wake lock and warning on this (D38, D51). */
  logging: boolean;
  /** Unix ms since when logging has gone on without a break (the first start after none was logging); null while
   * none is. The elapsed time of the run. */
  logSince: number | null;
  /** The run was started with "Start all" and is going: an instrument that connects starts logging by itself. */
  runAll: boolean;
  busy: BusyView[];
  ports: PortView[];
  instruments: InstrumentView[];
  /** C6: the hidden instruments (never in `instruments`), by key. */
  hidden: HiddenView[];
  /** This session's files, then those found on load, oldest first. Sizes of files being written are as of `t`. */
  files: FileView[];
  live: LiveView[];
  /** K2 (D68): the live copy's folder; null: none (the default), files are kept in the browser only. */
  folder: FolderView | null;
  /** M1 (D69): Unix ms when the whole run stops by itself ("Stop after" of the session bar); null: none. */
  stopAt: number | null;
  /** Errors of the storage and errors nobody caught, newest last (at most 20). */
  problems: string[];
  /** G2: the opt-in debug log. */
  debug: DebugLogView;
}

/** Why a link ended (X2, F4). `unplugged`: its port went away (cable, hub, power), so it is lost, never frozen;
 * `linkLost`: the link broke while its port is still there; `noAnswer`: the tool closed it after it stopped
 * answering; `stuck`: its port is still there and did not close within 2 s (D48: frozen). */
export type LinkReason = 'unplugged' | 'linkLost' | 'noAnswer' | 'stuck';

/** What a diagnostic entry is about (X2). Warnings (counted in `unseen`): `missed`, `fault`, `errorQueue`, `trip`,
 * `lost`, `notAnswering`, `frozen`, `rxError`. */
export type DiagKind =
  /** Identified and bound for the first time in this worker's life, or again after its link ended. */
  | 'connect'
  | 'back'
  /** The state read whole (at connect, after a pause). */
  | 'state'
  /** A setting changed (also the meter's own logging, a supply's set values, master, armed, selection, mode). */
  | 'settings'
  /** A question not answered in time (a timeout; polling went on). */
  | 'missed'
  /** A command failed (fatal or not; `notAnswering`, a write that hung, a reply that could not be read). */
  | 'fault'
  /** HOLD at the meter's panel recognised, and released. */
  | 'hold'
  | 'holdEnd'
  /** One entry of the instrument's error queue (`raw`). */
  | 'errorQueue'
  /** A supply's OVP, OPP or fuse tripped or cleared. */
  | 'trip'
  /** Front-panel pause (D41) and back. */
  | 'panel'
  | 'panelEnd'
  /** The link ended by itself, the tool closed it after it stopped answering, or its port is stuck. */
  | 'lost'
  | 'notAnswering'
  | 'frozen'
  /** Its port went away after its link had ended (lost or not answering): it was unplugged. Not a warning: the
   * `lost` or `notAnswering` before it is. */
  | 'portGone'
  /** Closed by the visitor (Disconnect, Stop all, leaving). */
  | 'disconnect'
  /** K1 (D64): a console query and its reply, or its timeout with the error queue. Not a warning. */
  | 'console'
  /** BL556: receive errors on its Web Serial port (Break, Framing, Parity, Buffer overrun); the link went on. One
   * entry stands for one error or for those folded in over 10 s (its `counts` share counts every error). */
  | 'rxError';

export interface DiagEntry {
  /** Counts up over all instruments in the worker's life: `since` and `upTo` take it. */
  seq: number;
  /** Unix ms (the PC's clock). */
  t: number;
  key: string;
  kind: DiagKind;
  warning: boolean;
  /** Short, in the site's words. */
  message: string;
  /** The browser's, the instrument's or the driver's own text; '' when none. */
  raw: string;
  /** The SCPI line that was asked, when one was. */
  command: string | null;
}

/** Per instrument, in `InstrumentView.diag`. */
export interface DiagSummary {
  /** Entries since connect (also those no longer kept), and warnings among them. Never reset by Start all. */
  total: number;
  warnings: number;
  /** Warnings after `acked`: the page's "new since you last looked". */
  unseen: number;
  /** `seq` of the newest entry and of the last acknowledged one (0: none). */
  last: number;
  acked: number;
}

export interface DiagInstrument extends DiagSummary {
  key: string;
  /** Unix ms of its first entry (its first connect in this worker's life). */
  since: number;
  counts: Record<DiagKind, number>;
  /** Entries no longer kept (the ring holds the newest `DIAG_MAX`). */
  dropped: number;
  /** Oldest first. */
  entries: DiagEntry[];
}

export interface DiagnosticsReply {
  /** Unix ms, and the newest `seq` of any instrument. */
  t: number;
  seq: number;
  instruments: DiagInstrument[];
}

/** One instrument in `DebugReport`. */
export interface DebugInstrument {
  key: string;
  /** K1 (D65): the visitor's name for it, '' when none. */
  nickname: string;
  model: string;
  serial: string;
  firmware: string;
  driver: DriverId;
  simulated: boolean;
  port: string | null;
  usb: string;
  status: InstrumentStatus;
  reason: LinkReason | null;
  message: string;
  raw: string;
  /** Unix ms. */
  since: number;
  lastSeen: number;
  losses: number;
  paused: boolean;
  /** The state as last read (its `t` is when, on the stamp clock), or null. */
  state: MeterState | SupplyState | null;
  /** The last reading: Unix ms, its age at `DebugReport.t`, the reply, the meter's number (null for over range) or
   * the supply's channels; null before the first. */
  reading: { t: number; ageMs: number; text: string; value: number | null; channels: (string | null)[] | null; anyLive: boolean | null } | null;
  counters: { readings: number; perSecond: number; polls: number; held: number; missed: number; faults: number; relocks: number; skipped: number };
  latency: { lastMs: number; maxMs: number };
  /** The driver's own counters and rates (a meter's `pollHz` and learnt `periodMs`, `busy`, `carried`), or null. */
  driverStats: Record<string, number> | null;
  /** The present link's session, or null. */
  link: { status: SessionStatus; sent: number; replies: number; timeouts: number; refused: number; strayBytes: number } | null;
  logging: { on: boolean; file: string | null; rows: number; bytes: number; fileRows: number; fileBytes: number; rowsPerSecond: number; bytesPerHour: number };
  diagnostics: Omit<DiagInstrument, 'key'>;
}

/** "Copy debug" (W2): plain data only (no Map, no Blob, no file contents); NaN and Infinity are null. */
export interface DebugReport {
  kind: 'bench-debug';
  format: 1;
  protocol: number;
  /** Unix ms and the same as ISO 8601 (UTC). */
  t: number;
  iso: string;
  /** The worker's clock pair: the PC's clock and the stamp clock read together, and Unix ms − stamp. */
  clock: { wall: number; stamp: number; offsetMs: number };
  session: {
    id: string | null; boot: Snapshot['boot']; serial: boolean; simulated: boolean; armed: boolean; logging: boolean; logSince: number | null; runAll: boolean;
    busy: BusyView[]; problems: string[]; files: FileView[];
  };
  ports: PortView[];
  instruments: DebugInstrument[];
}

export function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
