// What the bench core keeps per port and per instrument, the rules that tell a power cycle from a pulled cable,
// and how its records become the views the page gets (protocol.ts). No behaviour of its own: core.ts drives it.

import type { DirLike } from '../../serial/logger/files';
import type { LogFile } from '../../serial/logger/sink';
import { adcPeriodMs, type Hmc8012, type MeterState } from '../drivers/hmc8012';
import type { Hmc8042, SupplyState } from '../drivers/hmc8042';
import { policyFor, type DriverId, type Instrument } from '../drivers/identify';
import { bytesPerHour, METER_ROW_BYTES, SUPPLY_ROW_BYTES } from '../log/hmcFormat';
import { DEFAULT_PLAN } from '../log/plan';
import type { MeterLog, SupplyLog } from '../log/instrumentLog';
import { recoveredGz, removeRecovered, type BenchStore, type RecoveredFile, type StoredFile } from '../log/store';
import type { ScpiSession } from '../scpi/session';
import type { Metered, PortHandle, PortSource } from './ports';
import type { DiagKind, DiagSummary, FileView, InstrumentStatus, InstrumentView, LinkReason, LiveView, PortStatus, PortView } from './protocol';

export interface Src {
  source: PortSource;
  /** "Connect all" holds for it: its free ports are opened, lost instruments looked for. */
  armed: boolean;
  sim: boolean;
  unwatch: () => void;
  /** C6 (the owner after R4): the handles any listing of this source has given in this visit, and whether one has
   * run: a handle that comes after Add instrument and was never listed before is a port the visitor just granted. */
  seen: WeakSet<PortHandle>;
  noted: boolean;
}

export interface PortRec {
  handle: PortHandle;
  src: Src;
  status: PortStatus;
  message: string;
  key: string | null;
  since: number;
  /** Opens in a row that did not bind, since the visitor's last Connect or the port's last loss or bind (BL547). */
  tries: number;
  /** Clock ms when its last open started (0: never): the slow tries after `PORT_TRIES` are timed from it (BL547). */
  at: number;
  busy: boolean;
  metered: Metered | null;
  /** C6: a hidden instrument is on it (`key`): never opened again in this visit while it stays hidden, and not in
   * the page's port list. */
  hidden: boolean;
  /** C6 (the owner after R4): granted by the visitor through Add instrument just now: a hidden or forgotten instrument
   * found on it comes back as if connected for the first time. */
  granted?: boolean;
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
  /** K1 (D65): the visitor's name for it; left out when none. */
  name?: string;
  /** C6: removed by the visitor (hidden): never listed or connected until shown again. */
  hidden?: boolean;
  /** C6: a simulated instrument (kept only while hidden; the simulated ones are otherwise not remembered). */
  simulated?: boolean;
  /** C6: give up the browser's permission for its port when the port is next identified. */
  forgetPort?: boolean;
  /** C6: forgotten completely while its port was not there: listed nowhere, kept only until its port is next
   * identified, when the permission is given up and the record dropped. */
  gone?: boolean;
}

export interface Inst {
  key: string;
  identity: Instrument;
  simulated: boolean;
  status: InstrumentStatus;
  message: string;
  /** Why its last link ended, and the raw text behind its status (X2). */
  reason: LinkReason | null;
  raw: string;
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

/** How an instrument's link ended (F4, X2): its status, the reason and its diagnostic entry. `leaving`: the
 * visitor closed it; `faulted`: the tool closed it after it stopped answering; `lost`: the transport said the link
 * broke; `frozen`: its close did not return within 2 s; `gone`: its port went away (unplugged: the browser's
 * `disconnect`, or no longer listed). A pulled hub takes the port away and its close may hang too: only a port
 * that is still there is frozen. */
export function linkEnd(leaving: boolean, faulted: boolean, lost: boolean, frozen: boolean, gone: boolean): { status: InstrumentStatus; reason: LinkReason | null; kind: DiagKind; message: string } {
  if (frozen && !gone) return { status: 'frozen', reason: 'stuck', kind: 'frozen', message: 'Its port is still there but did not close within 2 s: its USB interface is stuck.' };
  if (leaving) return { status: 'disconnected', reason: null, kind: 'disconnect', message: 'Closed by the visitor.' };
  if (gone) return { status: 'lost', reason: 'unplugged', kind: 'lost', message: 'Its USB port went away (a cable, the hub or its power): waiting for it to come back.' };
  if (faulted && !lost) return { status: 'notAnswering', reason: 'noAnswer', kind: 'notAnswering', message: 'It stopped answering: the link was closed and is tried again.' };
  return { status: 'lost', reason: 'linkLost', kind: 'lost', message: 'The link ended: waiting for it to come back.' };
}

/** The remembered instruments in `file` of the bench root; none when there is no such file yet. */
export async function readRemembered(root: DirLike, file: string): Promise<Remembered[]> {
  let list: unknown = null;
  try {
    list = JSON.parse(await (await (await root.getFileHandle(file)).getFile()).text());
  } catch {
    return [];
  }
  if (!Array.isArray(list)) return [];
  const out: Remembered[] = [];
  for (const r of list as Remembered[]) {
    if (r && typeof r.key === 'string' && typeof r.model === 'string' && typeof r.serial === 'string') {
      const rec: Remembered = { key: r.key, model: r.model, serial: r.serial, firmware: String(r.firmware ?? ''), driver: r.driver ?? 'generic', usb: String(r.usb ?? ''), lastSeen: Number(r.lastSeen) || 0 };
      if (typeof r.name === 'string' && r.name !== '') rec.name = r.name;
      // C6: left out by a file of before C6 (nothing hidden); only `true` counts.
      if (r.hidden === true) rec.hidden = true;
      if (r.simulated === true) rec.simulated = true;
      if (r.forgetPort === true) rec.forgetPort = true;
      if (r.gone === true) rec.gone = true;
      out.push(rec);
    }
  }
  return out;
}

export async function writeRemembered(root: DirLike, file: string, list: Remembered[]): Promise<void> {
  const w = await (await root.getFileHandle(file, { create: true })).createWritable();
  await w.write(new TextEncoder().encode(JSON.stringify(list)));
  await w.close();
}

/** Whether a log of it can be started now (the page's Start button; "Start all" takes exactly these). */
export function loggable(i: Inst): boolean {
  const s = i.status;
  return i.log !== null && (s === 'connected' || s === 'starting' || s === 'paused' || s === 'lost' || s === 'notAnswering');
}

export function newInst(key: string, identity: Instrument, rec: PortRec, now: number): Inst {
  return {
    key, identity, simulated: rec.handle.simulated, status: 'absent', message: '', reason: null, raw: '', rec, port: null, usb: '', session: null, meterDrv: null, supplyDrv: null,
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

/** BL526: each driver's console list in its own order, made once (the page offers it as "Which queries?"). */
const QUERIES = new Map<DriverId, readonly string[]>();
export function queriesOf(driver: DriverId): readonly string[] {
  let q = QUERIES.get(driver);
  if (q === undefined) {
    q = Object.freeze([...policyFor(driver).console]);
    QUERIES.set(driver, q);
  }
  return q;
}

/** `wallNow`: Unix ms now; `diag` its diagnostic summary. Takes the drivers' newest state into the record on the way. */
export function instrumentView(i: Inst, wallNow: number, diag: DiagSummary, nickname = '', nextTry: number | null = null): InstrumentView {
  if (i.meterDrv !== null && i.meterDrv.state !== null) i.meter = i.meterDrv.state;
  if (i.supplyDrv !== null && i.supplyDrv.state !== null) i.supply = i.supplyDrv.state;
  if (i.session !== null && i.session.open) i.lastSeen = wallNow;
  const id = i.identity;
  return {
    key: i.key, model: id.model, serial: id.serial, firmware: id.firmware, driver: id.driver, simulated: i.simulated, status: i.status, message: i.message,
    reason: i.reason, raw: i.raw, diag,
    port: i.port, usb: i.usb, logging: i.logging, loggable: loggable(i), file: i.file === null ? null : i.file.name, since: i.since, lastSeen: i.lastSeen, losses: i.losses, nextTry,
    meter: i.meter, supply: i.supply, estimateBytesPerHour: estimate(i), nickname, plan: DEFAULT_PLAN, logPlan: null, stopAt: null, clock: null, queries: queriesOf(id.driver),
  };
}

export function absentView(r: Remembered, nickname = ''): InstrumentView {
  return {
    key: r.key, model: r.model, serial: r.serial, firmware: r.firmware, driver: r.driver, simulated: false, status: 'absent', message: '', reason: null, raw: '',
    diag: { total: 0, warnings: 0, unseen: 0, last: 0, acked: 0 }, port: null, usb: r.usb,
    logging: false, loggable: false, file: null, since: r.lastSeen, lastSeen: r.lastSeen, losses: 0, nextTry: null, meter: null, supply: null, estimateBytesPerHour: 0, nickname, plan: DEFAULT_PLAN, logPlan: null, stopAt: null, clock: null, queries: queriesOf(r.driver),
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
    const { found: _found, ...f } = r;
    files.push({ ...f, current: false });
  }
  return files;
}

/** A file of this session (once the journal has released it, D49) or of an earlier one, as a Blob: BL552 its plain
 * bytes, or with `gz` as gzip named `<name>.gz`. */
export async function fileBlob(store: BenchStore, recovered: RecoveredFile[], session: string, id: string, gz = false): Promise<{ blob: Blob; name: string }> {
  if (session === store.session) {
    const entry = store.find(id);
    if (entry === undefined) throw new Error('No such file.');
    if (entry.state === 'open') throw new Error(`${entry.name} is still being written: stop its log first.`);
    await store.released(entry);
    return gz ? { blob: await store.gzBlob(entry), name: `${entry.name}.gz` } : { blob: await store.blob(entry), name: entry.name };
  }
  const f = recovered.find((r) => r.session === session && r.id === id);
  if (f === undefined) throw new Error('No such file.');
  if (!gz) return { blob: await store.recoveredBlob(f), name: f.name };
  await store.gate(`${f.session}/${f.id}`);
  return { blob: await recoveredGz(f), name: `${f.name}.gz` };
}

/** Deletes a released file of this session or a recovered one (taken out of `recovered`). */
export async function removeFile(store: BenchStore, recovered: RecoveredFile[], session: string, id: string, wallNow: number): Promise<void> {
  if (session === store.session) {
    const entry = store.find(id);
    if (entry === undefined) throw new Error('No such file.');
    if (!(await store.remove(entry))) throw new Error(`${entry.name} is still being written.`);
    return;
  }
  const at = recovered.findIndex((r) => r.session === session && r.id === id);
  if (at < 0) throw new Error('No such file.');
  await removeRecovered(recovered[at], wallNow);
  recovered.splice(at, 1);
}
