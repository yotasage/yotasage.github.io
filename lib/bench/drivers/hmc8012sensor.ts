// HMC8012 SENSOR (temperature with a PT100/PT500/PT1000), BL566a (docs/bench/notes-BL566-R0.md D-S1, D-S4; the
// replies as measured in docs/bench/hmc8012.md "SENSOR, temperature with a PT100"). Framework-free, kept out of
// hmc8012.ts (at the 40 kB budget): the SENSOR questions, their replies read, and the SENSOR? watch.
//
// `CONF?` names the PT type and the connection (`TEMP, PT100, RTD` is 2-wire, `FRTD` 4-wire), `UNIT:TEMP?` the unit
// (`C`, `F`, `K`). With no valid reading the meter shows SENSOR?, but `FETC?` answers a plain 0 °C in the unit set
// (0, 32, 273.15); only the statistics count `CALC:AVER:COUN?` tells it: it stops, while it rises with every
// conversion of a valid reading. The watch asks the count only while the reading is that value, and takes the reading
// as invalid once the count has stood still for `holdMs` (at least 1 s, or three conversion periods).

import type { ScpiSession } from '../scpi/session';

export type TempUnit = 'C' | 'F' | 'K';

/** A meter's SENSOR set-up, in `MeterState.sensor` while its function is SENS. */
export interface SensorSetup {
  /** `PT100`, `PT500`, `PT1000` (an unknown word is kept as it came). */
  pt: string;
  /** 2 for `RTD`, 4 for `FRTD`. */
  wires: 2 | 4;
  unit: TempUnit;
}

/** The reading's text while the meter shows SENSOR? (value NaN): the HMC file writes it as `Invalid` (nanRow), the
 * plain CSV as a blank, and the page can show it as the meter does. */
export const SENSOR_TEXT = 'SENSOR?';

/** The diagnostics' sentences when SENSOR? starts and ends (worker/diagnostics.ts); the page shows them in its own
 * language (view/sensorView.ts `sensorNoteKey`). */
export const SENSOR_START_NOTE = 'SENSOR? on the meter: no valid reading (check the sensor and its PT type and 2W/4W settings). FETC? answers 0 °C and the statistics count stopped; the readings are written as Invalid until it ends.';
export const SENSOR_END_NOTE = 'SENSOR? ended: the meter gives valid readings again.';

/** The unit in `UNIT:TEMP?`'s reply; °C when it is none of C, F, K (D-S3: °C while unknown). */
export function tempUnit(reply: string): TempUnit {
  const u = reply.trim().replace(/^"|"$/g, '').toUpperCase();
  return u === 'F' || u === 'K' ? u : 'C';
}

/** `CONF?` without quotes is the SENSOR function's (`TEMP, PT100, RTD`). */
export function isTempConf(conf: string): boolean {
  const comma = conf.indexOf(',');
  return (comma < 0 ? conf : conf.slice(0, comma)).trim().toUpperCase() === 'TEMP';
}

/** The set-up from `CONF?` (without quotes) and the unit. */
export function sensorOf(conf: string, unit: TempUnit): SensorSetup {
  const f = conf.split(',');
  const pt = (f[1] ?? '').trim().toUpperCase();
  const conn = (f[2] ?? '').trim().toUpperCase();
  return { pt: pt === '' ? '?' : pt, wires: conn === 'FRTD' ? 4 : 2, unit };
}

/** What `settingsKey` adds for a sensor (D-S2): a change of any of them starts a new file. */
export const sensorKey = (s: SensorSetup): string => `|${s.pt}|${s.wires}|${s.unit}`;

export function sameSensor(a: SensorSetup | null | undefined, b: SensorSetup | null | undefined): boolean {
  if (a === null || a === undefined || b === null || b === undefined) return (a ?? null) === (b ?? null);
  return a.pt === b.pt && a.wires === b.wires && a.unit === b.unit;
}

/** 0 °C in the unit: what `FETC?` answers in the SENSOR? state. */
export function zeroIn(unit: TempUnit): number {
  return unit === 'F' ? 32 : unit === 'K' ? 273.15 : 0;
}

/** The unit's ASCII name in the log files (D-S5, like `Ohm`): `degC`, `degF`, `K`. */
export function tempAscii(unit: TempUnit | string): string {
  return unit === 'F' ? 'degF' : unit === 'K' ? 'K' : 'degC';
}

/** How long the count must stand still before a 0 °C reading is taken as SENSOR? (D-S4). */
export const sensorHoldMs = (periodMs: number): number => (3 * periodMs > 1000 ? 3 * periodMs : 1000);

/**
 * The SENSOR? watch of one set-up (a new one for every new `settingsKey`). The driver calls `reading` for each poll's
 * reply and, when it says so, asks `CALC:AVER:COUN?` and gives the reply to `counted`; both return `'start'` or
 * `'end'` when the invalid state begins or ends (one event each, not one a reading).
 */
export class SensorWatch {
  invalid = false;
  /** A count question is out. */
  asking = false;
  /** When the last one went out. */
  askedAt = -Infinity;
  /** The count last seen and when it was first seen at that value (NaN: none since the reading became 0 °C). */
  private count = Number.NaN;
  private since = Number.NaN;
  /** The count rose while the reading was 0 °C: the 0 is real, and a count that stops later is HOLD at the panel
   * (which stops the count and freezes FETC?, measured 2026-12-18), not a missing sensor. */
  private rose = false;
  private readonly zero: number;

  constructor(
    readonly unit: TempUnit,
    readonly holdMs: number,
    /** Least time between two count questions (one per conversion is plenty). */
    readonly gapMs: number,
  ) {
    this.zero = zeroIn(unit);
  }

  /** The value is 0 °C in the unit (within 0.01). */
  isZero(v: number): boolean {
    const d = v - this.zero;
    return d <= 0.01 && d >= -0.01;
  }

  /** A poll's reply at `t`: whether to ask the count now (at most one out, one per `gapMs`), or `'end'` when a value
   * that is not 0 °C ends the invalid state. A value that is not 0 °C costs nothing more. */
  reading(v: number, t: number): boolean | 'end' {
    if (!this.isZero(v)) {
      this.count = Number.NaN;
      this.since = Number.NaN;
      this.rose = false;
      if (!this.invalid) return false;
      this.invalid = false;
      return 'end';
    }
    if (this.asking || t - this.askedAt < this.gapMs) return false;
    this.asking = true;
    this.askedAt = t;
    return true;
  }

  /** The count's reply at `t`. A count that rose says the 0 °C is real (and ends the invalid state); one that fell
   * was reset (a setting changed, or Reset at the panel) and starts the watch again; one that stood still for
   * `holdMs` starts the invalid state. */
  counted(n: number, t: number): 'start' | 'end' | null {
    this.asking = false;
    if (n !== n) return null;
    const c = this.count;
    if (c !== c || n < c) {
      // A fall is a reset (a setting changed, or Reset at the panel): watch again from here.
      if (c === c) this.rose = false;
      this.count = n;
      this.since = t;
      return null;
    }
    if (n > c) {
      this.count = n;
      this.since = t;
      this.rose = true;
      if (!this.invalid) return null;
      this.invalid = false;
      return 'end';
    }
    if (this.invalid || this.rose || t - this.since < this.holdMs) return null;
    this.invalid = true;
    return 'start';
  }

  /** Polling starts again (after a pause): the count is compared from the next reply on; the state is kept. */
  rebase(): void {
    this.count = Number.NaN;
    this.since = Number.NaN;
    this.rose = false;
    this.asking = false;
    this.askedAt = -Infinity;
  }
}

/** The settings (function, range, rate, trigger mode, null) are read again this often while polling. */
export const REFRESH_MS = 10_000;
/** On SENSOR they (with the PT type, 2W/4W and unit) are read every 1.5 s, so a change at the panel shows within about
 * 1.5 s (owner, 2026-12-18: "at least 2 seconds later"). Not on the other functions: a DC V refresh is five queries in
 * a row, and every 1.5 s at FAST they cost the poller about one row in 120 s (hmc8012.test.ts, D34 and D45). */
export const SENSOR_REFRESH_MS = 1500;

/** How often a meter's state is read again: the driver's option (0: never) if given, else by its function. */
export function refreshMsFor(state: { func: string } | null, option: number | undefined): number {
  if (option !== undefined) return option;
  return state !== null && state.func === 'SENS' ? SENSOR_REFRESH_MS : REFRESH_MS;
}

// --- what the driver sends -------------------------------------------------------------------------------------

/** The driver's queries for SENSOR (sent only while the function is SENS) and the count of a 0 °C reading. */
export const SENSOR_ALLOW = ['UNIT:TEMP?', 'TEMP:NULL?', 'TEMP:NULL:VAL?', 'CALC:AVER:COUN?'];
/** The console's too: the read-only SENSOR queries of hmc8012.md. */
export const SENSOR_CONSOLE = [...SENSOR_ALLOW, 'TEMP:TRAN:TYPE?', 'TEMP:TRAN:RTD:TYPE?', 'TEMP:TRAN:FRTD:TYPE?'];

/** The state poll: the unit is added only while the last `CONF?` was SENSOR's (D-S1; the leading colon is needed, or
 * the meter reads `TRIG:UNIT:TEMP?`). */
export const stateLine = (lastConf: string): string => (isTempConf(lastConf) ? 'CONF?;ADCR?;TRIG:MODE?;:UNIT:TEMP?' : 'CONF?;ADCR?;TRIG:MODE?');

/** The set-up and the null of a meter on SENS: one compound question, the unit in it unless `unit` (the state
 * poll's reply) already is. */
export async function readSensor(
  s: ScpiSession, conf: string, unit: string | null, o: { timeoutMs: number },
): Promise<{ sensor: SensorSetup; nullOn: boolean; nullValue: number }> {
  const line = unit === null ? 'UNIT:TEMP?;:TEMP:NULL?;:TEMP:NULL:VAL?' : 'TEMP:NULL?;:TEMP:NULL:VAL?';
  const g = (await s.query(line, o)).split(';');
  const n = g.length;
  if (n !== (unit === null ? 3 : 2)) throw new Error(`The meter answered "${g.join(';')}" to ${line}.`);
  return { sensor: sensorOf(conf, tempUnit(unit ?? g[0])), nullOn: g[n - 2].trim() === '1', nullValue: Number(g[n - 1]) };
}

/** Asks the count for `w` (after `w.reading` said so); the watch's change, or null (none, or no answer: asked again
 * at the next 0 °C). */
export async function askCount(s: ScpiSession, w: SensorWatch, timeoutMs: number, now: () => number): Promise<{ e: 'start' | 'end'; n: number; t: number } | null> {
  let reply: string;
  try {
    reply = await s.query('CALC:AVER:COUN?', { timeoutMs });
  } catch {
    w.asking = false;
    return null;
  }
  const t = now();
  const n = reply.trim() === '' ? Number.NaN : Number(reply);
  const e = w.counted(n, t);
  return e === null ? null : { e, n, t };
}
