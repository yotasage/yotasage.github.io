// File names of the bench's logs (D50): `HMC8012_<serial>_<n>.CSV` and `HMC8042_<serial>_<n>.CSV`, with no date, so
// the INL & DNL analyser (lib/inl/logs.ts `nameParts`: a stem and a trailing number) joins the files of one
// instrument across midnight, settings changes and reloads. `<n>` counts up per instrument and is never used twice:
// the next one is one past the highest found in the bench root (every session's manifest) and in the root's own
// `names.json`, which remembers the highest ever given, also for files deleted since. The events file has the
// session's start in its name and no trailing number.
//
// M1 (D71): a plain CSV file of the same instrument takes the same counter, `HMC8012_<serial>_<n>.csv` for every
// reading and `HMC8012_<serial>_<n>_avg10s.csv` for a mean over 10 s, so no two files share a number; L1:
// `HMC8012_<serial>_<n>_every10s.csv` (or `_every0.5s.csv`) for one reading every 10 s as plain CSV.

const clean = (s: string): string => s.replace(/[^A-Za-z0-9]+/g, '');

/** `HMC8012_029970603`: the model in capitals and the serial number, letters and digits only. */
export function instrumentStem(model: string, serial: string): string {
  return `${clean(model).toUpperCase() || 'INSTRUMENT'}_${clean(serial) || 'NOSERIAL'}`;
}

/** `HMC8012_029970603_3.CSV`. */
export function dataName(model: string, serial: string, n: number): string {
  return `${instrumentStem(model, serial)}_${n}.CSV`;
}

export interface DataName {
  /** `HMC8012_029970603`. */
  stem: string;
  model: string;
  serial: string;
  n: number;
}

const DATA_NAME = /^([A-Za-z0-9]+)_([A-Za-z0-9]+)_(\d{1,9})(?:_avg(\d{1,4})s|_every(\d{1,4}(?:\.5)?)s)?\.CSV$/i;

/** The parts of a data file's name, or null for any other name (the events file). */
export function parseDataName(name: string): DataName | null {
  const m = DATA_NAME.exec(name);
  if (!m) return null;
  const model = m[1].toUpperCase();
  return { stem: `${model}_${m[2]}`, model, serial: m[2], n: Number(m[3]) };
}

/** M1: what a data file of the bench holds, from its name: `hmc` (`.CSV`) or plain `csv` (`.csv`), and the seconds
 * of its mean (0: none); L1: `everyS` the seconds of a plain CSV file of one reading every x s (0: none; an HMC file
 * of an interval says it in its header only); null for any other name. */
export function dataKind(name: string): { format: 'hmc' | 'csv'; avgS: number; everyS: number } | null {
  const m = DATA_NAME.exec(name);
  if (!m) return null;
  return { format: name.endsWith('.CSV') && m[4] === undefined && m[5] === undefined ? 'hmc' : 'csv', avgS: m[4] === undefined ? 0 : Number(m[4]), everyS: m[5] === undefined ? 0 : Number(m[5]) };
}

const p2 = (n: number): string => (n < 10 ? `0${n}` : `${n}`);

/** `InstrumentControl_events_2026-12-15_093000.txt` from the session's start as local fields (a Date whose UTC
 * fields are the local ones, `localFields` of lib/serial/logger/format.ts). */
export function eventsName(local: Date): string {
  const date = `${local.getUTCFullYear()}-${p2(local.getUTCMonth() + 1)}-${p2(local.getUTCDate())}`;
  return `InstrumentControl_events_${date}_${p2(local.getUTCHours())}${p2(local.getUTCMinutes())}${p2(local.getUTCSeconds())}.txt`;
}

export const isEventsName = (name: string): boolean => /^InstrumentControl_events_/i.test(name);

/** M3 (D73): `Combined_2026-12-16_093000.csv`, the combined file made at that local time (a Date whose UTC fields
 * are the local ones); `n` > 1 adds `-<n>` for a second one in the same second. */
export function combinedName(local: Date, n = 1): string {
  const date = `${local.getUTCFullYear()}-${p2(local.getUTCMonth() + 1)}-${p2(local.getUTCDate())}`;
  return `Combined_${date}_${p2(local.getUTCHours())}${p2(local.getUTCMinutes())}${p2(local.getUTCSeconds())}${n > 1 ? `-${n}` : ''}.csv`;
}

export const isCombinedName = (name: string): boolean => /^Combined_\d{4}-\d\d-\d\d_\d{6}(?:-\d+)?\.csv$/i.test(name);

/** The highest `<n>` given per instrument. */
export class NameCounter {
  private readonly highest = new Map<string, number>();
  /** Called when a new number was given (the store saves `names.json`). */
  onChange: (() => void) | null = null;

  /** Takes note of a name that exists. */
  seen(name: string): void {
    const p = parseDataName(name);
    if (p !== null && p.n > (this.highest.get(p.stem) ?? 0)) this.highest.set(p.stem, p.n);
  }

  /** Takes the counts of a saved `names.json` (anything else is ignored). */
  load(json: unknown): void {
    if (json === null || typeof json !== 'object') return;
    for (const [stem, n] of Object.entries(json as Record<string, unknown>)) {
      if (typeof n === 'number' && Number.isSafeInteger(n) && n > (this.highest.get(stem) ?? 0)) this.highest.set(stem, n);
    }
  }

  /** The number the next file of this instrument gets, without taking it. */
  peek(model: string, serial: string): number {
    return (this.highest.get(instrumentStem(model, serial)) ?? 0) + 1;
  }

  /** The next free name of this instrument; `tail` after `_<n>` (plan.ts `dataTail`), `.CSV` by default. */
  next(model: string, serial: string, tail = '.CSV'): string {
    const stem = instrumentStem(model, serial);
    const n = (this.highest.get(stem) ?? 0) + 1;
    this.highest.set(stem, n);
    this.onChange?.();
    return `${stem}_${n}${tail}`;
  }

  toJSON(): Record<string, number> {
    return Object.fromEntries(this.highest);
  }
}
