// "Copy debug" (step X2, the owner's W2 after R1): everything the worker knows at one moment as one plain object,
// to paste to a person or an AI. A pure function of the core's state: the snapshot the page gets, what the core
// keeps per instrument beyond it (drivers' counters, the session's, the reason a link ended) and the diagnostic
// history. Nothing of the visitor's files goes in, only their names, sizes and row counts.

import type { Diagnostics } from './diagnostics';
import type { DebugInstrument, DebugReport, InstrumentView, LiveView, Snapshot } from './protocol';
import type { Inst } from './state';

/** Diagnostic entries per instrument in a report unless asked otherwise. */
export const DEBUG_ENTRIES = 200;

/** What the core knows of an instrument beyond its `InstrumentView` and `LiveView`. */
export interface InstrumentExtra {
  paused: boolean;
  driverStats: Record<string, number> | null;
  link: DebugInstrument['link'];
}

export function instrumentExtra(i: Inst): InstrumentExtra {
  const drv = i.meterDrv ?? i.supplyDrv;
  const s = i.session;
  return {
    paused: i.paused,
    driverStats: drv === null ? null : { ...drv.stats },
    link: s === null ? null : { status: s.status, ...s.counters },
  };
}

export interface DebugInput {
  snapshot: Snapshot;
  /** The worker's clock pair, read together. */
  pair: { wall: number; stamp: number };
  offsetMs: number;
  protocol: number;
  extras: ReadonlyMap<string, InstrumentExtra>;
  diag: Diagnostics;
  /** Diagnostic entries per instrument, newest. */
  entries?: number;
}

const finite = (v: number): number | null => (Number.isFinite(v) ? v : null);

function instrument(v: InstrumentView, l: LiveView | undefined, x: InstrumentExtra | undefined, input: DebugInput): DebugInstrument {
  const t = input.snapshot.t;
  const d = input.diag.instrument(v.key, 0, input.entries ?? DEBUG_ENTRIES);
  const { key: _key, ...diagnostics } = d;
  return {
    key: v.key, nickname: v.nickname, model: v.model, serial: v.serial, firmware: v.firmware, driver: v.driver, simulated: v.simulated, port: v.port, usb: v.usb, status: v.status,
    reason: v.reason, message: v.message, raw: v.raw, since: v.since, lastSeen: v.lastSeen, losses: v.losses, paused: x !== undefined && x.paused,
    state: v.meter ?? v.supply,
    reading: l === undefined || l.t === 0 ? null : { t: l.t, ageMs: Math.max(0, t - l.t), text: l.text, value: finite(l.value), channels: l.channels, anyLive: l.anyLive },
    counters: {
      readings: l?.readings ?? 0, perSecond: l?.perSecond ?? 0, polls: l?.polls ?? 0, held: l?.held ?? 0, missed: l?.timeouts ?? 0, faults: l?.faults ?? 0,
      relocks: l?.relocks ?? 0, skipped: l?.skipped ?? 0,
    },
    latency: { lastMs: l?.latencyMs ?? 0, maxMs: l?.latencyMaxMs ?? 0 },
    driverStats: x?.driverStats ?? null,
    link: x?.link ?? null,
    logging: {
      on: v.logging, file: v.file, rows: l?.rows ?? 0, bytes: l?.bytes ?? 0, fileRows: l?.fileRows ?? 0, fileBytes: l?.fileBytes ?? 0, rowsPerSecond: l?.rowsPerSecond ?? 0,
      bytesPerHour: l?.bytesPerHour ?? 0,
    },
    diagnostics,
  };
}

/** The report, as plain data: `JSON.parse(JSON.stringify(report))` gives it back unchanged. */
export function debugReport(input: DebugInput): DebugReport {
  const s = input.snapshot;
  const live = new Map<string, LiveView>();
  for (const l of s.live) live.set(l.key, l);
  const report: DebugReport = {
    kind: 'bench-debug', format: 1, protocol: input.protocol, t: s.t, iso: new Date(s.t).toISOString(),
    clock: { wall: input.pair.wall, stamp: input.pair.stamp, offsetMs: input.offsetMs },
    session: {
      id: s.session, boot: s.boot, serial: s.serial, simulated: s.simulated, armed: s.armed, logging: s.logging, logSince: s.logSince, runAll: s.runAll,
      busy: s.busy, problems: s.problems, files: s.files,
    },
    ports: s.ports,
    instruments: s.instruments.map((v) => instrument(v, live.get(v.key), input.extras.get(v.key), input)),
  };
  // Through JSON once: what is copied is exactly what the report holds (no undefined, NaN or shared objects).
  return JSON.parse(JSON.stringify(report)) as DebugReport;
}
