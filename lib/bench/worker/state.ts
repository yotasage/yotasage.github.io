// What the bench core keeps per port and per instrument, the rules that tell a power cycle from a pulled cable,
// and how its records become the views the page gets (protocol.ts). No behaviour of its own: core.ts drives it.

import type { LogFile } from '../../serial/logger/sink';
import { adcPeriodMs, type Hmc8012, type MeterState } from '../drivers/hmc8012';
import type { Hmc8042, SupplyState } from '../drivers/hmc8042';
import type { Instrument } from '../drivers/identify';
import { bytesPerHour, METER_ROW_BYTES, SUPPLY_ROW_BYTES } from '../log/hmcFormat';
import type { MeterLog, SupplyLog } from '../log/instrumentLog';
import type { RecoveredFile, StoredFile } from '../log/store';
import type { ScpiSession } from '../scpi/session';
import type { Metered, PortHandle, PortSource } from './ports';
import type { FileView, InstrumentStatus, InstrumentView, LiveView, PortStatus, PortView } from './protocol';

export interface Src {
  source: PortSource;
  /** "Connect all" holds for it: its free ports are opened, lost instruments looked for. */
  armed: boolean;
  sim: boolean;
  unwatch: () => void;
}

export interface PortRec {
  handle: PortHandle;
  src: Src;
  status: PortStatus;
  message: string;
  key: string | null;
  since: number;
  /** Opens since the visitor's last "Connect all" or the port's last loss. */
  tries: number;
  busy: boolean;
  metered: Metered | null;
}

/** An instrument of an earlier visit (D14), as `instruments.json` in the bench root has it. */
export interface Remembered {
  key: string;
  model: string;
  serial: string;
  firmware: string;
  driver: Instrument['driver'];
  usb: string;
  lastSeen: number;
}

export interface Inst {
  key: string;
  identity: Instrument;
  simulated: boolean;
  status: InstrumentStatus;
  message: string;
  rec: PortRec | null;
  port: string | null;
  usb: string;
  session: ScpiSession | null;
  meterDrv: Hmc8012 | null;
  supplyDrv: Hmc8042 | null;
  metered: Metered | null;
  /** One per instrument for the worker's life: it goes on in its file when the instrument comes back (D26). */
  log: MeterLog | SupplyLog | null;
  file: LogFile | null;
  logging: boolean;
  /** Stopped by hand in a "Start all" run: it does not join the run again by itself. */
  optOut: boolean;
  paused: boolean;
  /** The visitor closed it: it is not looked for again. */
  leaving: boolean;
  faulted: boolean;
  /** Its link was lost: the state it comes back with is compared with the one before (a power cycle?). */
  suspect: boolean;
  gen: number;
  since: number;
  lastSeen: number;
  losses: number;
  meter: MeterState | null;
  supply: SupplyState | null;
  /** Readings, the last one's stamp and what it said. */
  n: number;
  lastT: number;
  text: string;
  value: number;
  channels: (string | null)[] | null;
  anyLive: boolean | null;
  /** Two samples of (time, readings) 1 to 2 s back, for readings a second. */
  aT: number;
  aN: number;
  bT: number;
  bN: number;
  /** Rows written at those two samples, for rows a second. */
  aR: number;
  bR: number;
}

/** Whether a log of it can be started now (the page's Start button; "Start all" takes exactly these). */
export function loggable(i: Inst): boolean {
  const s = i.status;
  return i.log !== null && (s === 'connected' || s === 'starting' || s === 'paused' || s === 'lost' || s === 'notAnswering');
}

export function newInst(key: string, identity: Instrument, rec: PortRec, now: number): Inst {
  return {
    key, identity, simulated: rec.handle.simulated, status: 'absent', message: '', rec, port: null, usb: '', session: null, meterDrv: null, supplyDrv: null,
    metered: null, log: null, file: null, logging: false, optOut: false, paused: false, leaving: false, faulted: false, suspect: false, gen: 0, since: 0, lastSeen: 0, losses: 0,
    meter: null, supply: null, n: 0, lastT: 0, text: '', value: Number.NaN, channels: null, anyLive: null, aT: now, aN: 0, bT: now, bN: 0, aR: 0, bR: 0,
  };
}

/** A meter that was lost came back as it is after power-on (hmc8012.md "The state after a power cycle": DC V,
 * auto range on, null off and 0, SLOW, AUTO) and was not like that before. A meter that already was in that state
 * cannot be told from one whose cable was pulled: its file goes on, which is safe for the readers. */
export function meterPowerCycled(before: MeterState, now: MeterState): boolean {
  if (!(now.func === 'VOLT' && now.autoRange === true && now.nullOn === false && now.nullValue === 0 && now.rate === 'SLOW' && now.trigMode === 'AUTO')) return false;
  return before.func !== 'VOLT' || before.autoRange !== true || before.nullOn !== false || before.nullValue !== 0 || before.rate !== 'SLOW' || before.trigMode !== 'AUTO';
}

/** A supply that was lost with its master on came back with it off. */
export function supplyPowerCycled(before: SupplyState, now: SupplyState): boolean {
  return before.master && !now.master;
}

export function portView(rec: PortRec): PortView {
  const h = rec.handle;
  return { id: h.id, label: h.label, usb: h.usb, simulated: h.simulated, status: rec.status, message: rec.message, key: rec.key, since: rec.since };
}

/** Bytes an hour a log would take at the present settings (D22). */
function estimate(i: Inst): number {
  if (i.identity.driver === 'hmc8012') return i.meter === null ? 0 : bytesPerHour(METER_ROW_BYTES, 1000 / adcPeriodMs(i.meter.rate));
  if (i.identity.driver === 'hmc8042') return bytesPerHour(SUPPLY_ROW_BYTES, 1);
  return 0;
}

/** `wallNow`: Unix ms now. Takes the drivers' newest state into the record on the way. */
export function instrumentView(i: Inst, wallNow: number): InstrumentView {
  if (i.meterDrv !== null && i.meterDrv.state !== null) i.meter = i.meterDrv.state;
  if (i.supplyDrv !== null && i.supplyDrv.state !== null) i.supply = i.supplyDrv.state;
  if (i.session !== null && i.session.open) i.lastSeen = wallNow;
  const id = i.identity;
  return {
    key: i.key, model: id.model, serial: id.serial, firmware: id.firmware, driver: id.driver, simulated: i.simulated, status: i.status, message: i.message,
    port: i.port, usb: i.usb, logging: i.logging, loggable: loggable(i), file: i.file === null ? null : i.file.name, since: i.since, lastSeen: i.lastSeen, losses: i.losses,
    meter: i.meter, supply: i.supply, estimateBytesPerHour: estimate(i),
  };
}

export function absentView(r: Remembered): InstrumentView {
  return {
    key: r.key, model: r.model, serial: r.serial, firmware: r.firmware, driver: r.driver, simulated: false, status: 'absent', message: '', port: null, usb: r.usb,
    logging: false, loggable: false, file: null, since: r.lastSeen, lastSeen: r.lastSeen, losses: 0, meter: null, supply: null, estimateBytesPerHour: 0,
  };
}

/** The numbers that move. `now` on the stamp clock, `offset` = Unix ms − stamp. */
export function liveView(i: Inst, now: number, offset: number): LiveView {
  const st = i.log === null ? null : i.log.stats;
  const rows = st === null ? 0 : st.rows;
  if (now - i.bT >= 1000) {
    i.aT = i.bT;
    i.aN = i.bN;
    i.aR = i.bR;
    i.bT = now;
    i.bN = i.n;
    i.bR = rows;
  }
  const dt = now - i.aT;
  const m = i.metered;
  const md = i.meterDrv;
  const sd = i.supplyDrv;
  return {
    key: i.key,
    t: i.lastT > 0 ? Math.round(i.lastT + offset) : 0,
    ageMs: i.lastT > 0 ? now - i.lastT : 0,
    text: i.text,
    value: i.value,
    channels: i.channels,
    anyLive: i.anyLive,
    readings: i.n,
    perSecond: dt > 0 ? ((i.n - i.aN) * 1000) / dt : 0,
    rowsPerSecond: dt > 0 ? ((rows - i.aR) * 1000) / dt : 0,
    rows,
    bytes: st === null ? 0 : st.bytes,
    fileRows: st === null || i.file === null ? 0 : st.fileRows,
    fileBytes: st === null || i.file === null ? 0 : st.fileBytes,
    bytesPerHour: i.log === null ? 0 : i.log.bytesPerHour(),
    latencyMs: m === null ? 0 : m.last,
    latencyMaxMs: m === null ? 0 : m.max,
    polls: md !== null ? md.stats.polls : sd !== null ? sd.stats.polls : 0,
    held: md !== null ? md.stats.timeouts : 0,
    timeouts: i.session === null ? 0 : i.session.counters.timeouts,
    faults: md !== null ? md.stats.faults : sd !== null ? sd.stats.faults : 0,
    relocks: md !== null ? md.stats.relocks : 0,
    skipped: st === null ? 0 : st.skipped,
  };
}

/** This session's files, then those found on load. */
export function fileViews(current: StoredFile[], recovered: RecoveredFile[]): FileView[] {
  const files: FileView[] = [];
  for (const f of current) files.push({ ...f, current: true });
  for (const r of recovered) {
    files.push({
      session: r.session, id: r.id, name: r.name, kind: r.kind, model: r.model, serial: r.serial, n: r.n, size: r.size, rows: r.rows, state: r.state, started: r.started,
      ended: r.ended, error: r.error, current: false,
    });
  }
  return files;
}
