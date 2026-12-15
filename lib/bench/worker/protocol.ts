// The messages between the Instrument control page and its worker (D38): the page posts commands and renders the
// state it gets back; ports, sessions, polling and files live in the worker. Types only, plus the version.
// docs/bench/modules-worker.md describes every field for the page.

import type { MeterState } from '../drivers/hmc8012';
import type { SupplyState } from '../drivers/hmc8042';
import type { DriverId } from '../drivers/identify';
import type { StoredFile } from '../log/store';

/** Raised when a message's shape changes; `hello` with another number is refused. */
export const PROTOCOL = 2;

// --- page → worker -------------------------------------------------------------------------------------------------

/** Every command carries `req` and is answered by one `done` with the same number. */
export type Command =
  /** First message: the worker opens its storage and looks for files of earlier sessions. Sends nothing to a port. */
  | { type: 'hello'; req: number; version: number }
  /** "Connect all": opens every granted instrument port, asks `*IDN?`, binds by serial; lost ones come back by themselves from then on. */
  /** With `key`: only that instrument, disconnected by hand before (its own port and ports nobody is known on). */
  | { type: 'connect'; req: number; key?: string }
  /** "Try with simulated instruments": adds (and connects) or removes two simulated meters and two supplies. */
  | { type: 'simulate'; req: number; on: boolean }
  /** Gives the front panel back and closes one instrument's link, or all (no `key`); its file is closed. */
  | { type: 'disconnect'; req: number; key?: string }
  /** Start or stop logging for the instruments named, or for all. */
  | { type: 'log'; req: number; on: boolean; keys?: string[] }
  /** The front-panel button (D41): pause polling and send `SYST:LOC`, or go on. */
  | { type: 'panel'; req: number; key: string; pause: boolean }
  /** The visitor's note, into the events file. */
  | { type: 'note'; req: number; text: string }
  /** A finished file as a Blob (in `done`); waits until the journal has released it (D49). */
  | { type: 'download'; req: number; session: string; id: string }
  | { type: 'remove'; req: number; session: string; id: string }
  /** Drops a remembered instrument that is not connected. */
  | { type: 'forget'; req: number; key: string }
  /** Stops every log, gives every front panel back and closes every link. The worker stays usable. */
  | { type: 'stopAll'; req: number }
  /** `stopAll`, then the events file and the storage are closed; the worker takes no command after it. */
  | { type: 'shutdown'; req: number };

export type CommandType = Command['type'];

// --- worker → page -------------------------------------------------------------------------------------------------

export type WorkerMessage =
  | { type: 'state'; state: Snapshot }
  | { type: 'live'; t: number; live: LiveView[] }
  | { type: 'done'; req: number; ok: true; blob?: Blob; name?: string }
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
  /** `0aad:00ff`, '' for a simulated port. */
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

export interface InstrumentView {
  /** `<model>:<serial>`. */
  key: string;
  model: string;
  serial: string;
  firmware: string;
  driver: DriverId;
  simulated: boolean;
  status: InstrumentStatus;
  /** The last fault or close message, '' when none. */
  message: string;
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
  /** The state as last read (the drivers' own shapes, modules.md); null until read. */
  meter: MeterState | null;
  supply: SupplyState | null;
  /** Bytes an hour a log of it would take at its present settings (D22): the size shown before a start. */
  estimateBytesPerHour: number;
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
  what: 'storage' | 'recovering' | 'connecting' | 'reading-state' | 'panel' | 'stopping' | 'download' | 'deleting' | 'shutdown';
  /** The instrument or file it is about, if one. */
  key: string | null;
  done: number;
  total: number;
  /** Unix ms. */
  since: number;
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
  /** This session's files, then those found on load, oldest first. Sizes of files being written are as of `t`. */
  files: FileView[];
  live: LiveView[];
  /** Errors of the storage and errors nobody caught, newest last (at most 20). */
  problems: string[];
}

export function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
