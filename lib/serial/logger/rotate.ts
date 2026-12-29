// Rotation and file names (D10, D43). A logger's file is closed and the next one opened when the next record would
// pass its size (records are never split; a file holds at least one), after `every` seconds of the line clock since
// the file opened (not aligned to the clock: aligned files come from the midnight rotation), and at each local
// midnight, found in the zone's own rules so 23- and 25-hour days end at the right instant. Names are
// `<logger>-<YYYY-MM-DD>-<HHmmss>.<ext>` in local time of the file's start; a name already used gets `-2`, `-3`….

import { clockText, dateText, EXTENSION, localFields, type LogFormat, type TimeZone } from './format';

export interface RotateSpec {
  /** Bytes. */
  size?: number;
  /** Seconds. */
  every?: number;
  midnight?: boolean;
}

/** A logger name made safe for a file name (Windows' reserved characters and controls become `_`). */
export function safeName(name: string): string {
  // eslint-disable-next-line no-control-regex
  const s = name.replace(/[\u0000-\u001f<>:"/\\|?*\u007f]/g, '_').replace(/^[\s.]+|[\s.]+$/g, '');
  return s === '' ? 'log' : s;
}

/** D10's name of a file starting at clock time `wall`; `seq` > 0 adds `-<seq + 1>`. */
export function fileName(logger: string, wall: number, zone: TimeZone, format: LogFormat, seq = 0): string {
  const d = localFields(wall, zone);
  return `${safeName(logger)}-${dateText(d)}-${clockText(d, '')}${seq > 0 ? `-${seq + 1}` : ''}.${EXTENSION[format]}`;
}

/** The first local midnight after clock time `wall`. */
export function nextLocalMidnight(wall: number, zone: TimeZone): number {
  const d = localFields(wall, zone);
  const day = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
  let off = zone.offset(wall);
  let t = day - off * 60_000;
  for (let k = 0; k < 4; k++) {
    const o = zone.offset(t);
    if (o === off) break;
    off = o;
    t = day - off * 60_000;
  }
  return t;
}

export class Rotation {
  /** Line-clock time of the next timed rotation (Infinity: none) and the clock time the next file is named after. */
  dueStamp = Infinity;
  dueWall = Infinity;
  private readonly size: number;
  private readonly every: number;

  constructor(
    readonly spec: RotateSpec,
    private readonly zone: TimeZone,
  ) {
    this.size = spec.size ?? 0;
    this.every = (spec.every ?? 0) * 1000;
  }

  get active(): boolean {
    return this.size > 0 || this.every > 0 || !!this.spec.midnight;
  }

  get bySize(): boolean {
    return this.size > 0;
  }

  /** A file opened at line-clock `stamp`, clock time `wall`; `toStamp` turns a clock time into the line clock. */
  plan(stamp: number, wall: number, toStamp: (wall: number) => number): void {
    this.dueStamp = Infinity;
    this.dueWall = Infinity;
    if (this.every > 0) {
      this.dueStamp = stamp + this.every;
      this.dueWall = wall + this.every;
    }
    if (this.spec.midnight) {
      const w = nextLocalMidnight(wall, this.zone);
      const s = toStamp(w);
      if (s < this.dueStamp) {
        this.dueStamp = s;
        this.dueWall = w;
      }
    }
  }

  /** The next timed rotation by the clock as it is now. */
  retime(toStamp: (wall: number) => number): void {
    if (this.dueWall < Infinity) this.dueStamp = toStamp(this.dueWall);
  }

  /** Would `add` more bytes pass the size of a file holding `bytes` and `records` records? */
  full(bytes: number, records: number, add: number): boolean {
    return this.size > 0 && records > 0 && bytes + add > this.size;
  }
}
