// Timestamp text for rows and copies (S2b, D8, D74). Framework-free; fast enough for every row of a 1 M-line save.
//
// Forms: 'absolute' local clock time `HH:MM:SS.mmm` (optionally with the date `YYYY-MM-DD `), 'relative' to a start
// `H:MM:SS.mmm`, 'delta' to the previous line `+S.mmm` (seconds), 'device' D8's device time `H:MM:SS.mmm`, 'off' none.
// Digits after the point: `decimals` (0–6, default 3; Edge's clock steps 0.1 ms). Times are D8's ms on the
// `performance.timeOrigin + performance.now()` clock, which is close to `Date.now()`. Values are truncated, as Date's
// fields are. The time zone offset is looked up once per quarter hour of time (DST changes stay exact).

import type { RowSource } from './source';

export type TimeForm = 'off' | 'absolute' | 'relative' | 'delta' | 'device';

export interface TimeStyle {
  form: TimeForm;
  /** Zero of 'relative' (ms, D8 clock): the session's start. */
  start?: number;
  /** Digits after the point (0–6, default 3). */
  decimals?: number;
  /** 'absolute' with the date. */
  date?: boolean;
}

const PAD2: string[] = [];
for (let i = 0; i < 100; i++) PAD2.push(i < 10 ? `0${i}` : String(i));

const QUARTER = 900_000;
const DIV = [1000, 100, 10, 1];
const MUL = [0, 0, 0, 0, 10, 100, 1000];

export class TimeFormatter {
  readonly form: TimeForm;
  readonly start: number;
  readonly decimals: number;
  readonly date: boolean;
  private readonly scale: number;
  private tzBucket = NaN;
  private tzMs = 0;

  constructor(style: TimeStyle) {
    this.form = style.form;
    this.start = style.start ?? 0;
    this.decimals = Math.max(0, Math.min(6, Math.floor(style.decimals ?? 3)));
    this.date = !!style.date;
    this.scale = 10 ** this.decimals;
  }

  /** The time text of line n (has(n) must be true); `prev` is the line before it in the view (for 'delta'; −1 or a
   * line not loaded gives ''). */
  row(src: RowSource, n: number, prev: number): string {
    // S5d3 (D251): a line of a saved log without a time has NaN, shown as no time
    if (this.form !== 'device' && this.form !== 'off' && !(src.time(n) === src.time(n))) return '';
    switch (this.form) {
      case 'absolute':
        return this.absolute(src.time(n));
      case 'relative':
        return this.duration(src.time(n) - this.start, '');
      case 'delta':
        return prev >= 0 && src.has(prev) && src.time(prev) === src.time(prev) ? this.seconds(src.time(n) - src.time(prev), '+') : '';
      case 'device': {
        const d = src.deviceTime(n);
        return d === d ? this.duration(d, '') : '';
      }
      default:
        return '';
    }
  }

  /** Local clock time of `t` (ms since the epoch). */
  absolute(t: number): string {
    const b = Math.floor(t / QUARTER);
    if (b !== this.tzBucket) {
      this.tzBucket = b;
      this.tzMs = -new Date(b * QUARTER + QUARTER / 2).getTimezoneOffset() * 60_000;
    }
    const local = t + this.tzMs;
    const days = Math.floor(local / 86_400_000);
    const s = this.clock(local - days * 86_400_000, true);
    return this.date ? `${civil(days)} ${s}` : s;
  }

  /** `H:MM:SS.fff` of a span in ms (sign first when negative). */
  duration(ms: number, plus: string): string {
    return ms < 0 ? `-${this.clock(-ms, false)}` : plus + this.clock(ms, false);
  }

  /** `S.fff` seconds with the sign. */
  seconds(ms: number, plus: string): string {
    const neg = ms < 0;
    const u = this.units(neg ? -ms : ms);
    const s = Math.floor(u / this.scale);
    const t = this.decimals ? `${s}.${String(u - s * this.scale).padStart(this.decimals, '0')}` : String(s);
    return neg ? `-${t}` : plus + t;
  }

  /** ms in units of the last digit, truncated (exact: an integer divisor up to ms, an integer factor below). */
  private units(ms: number): number {
    const d = this.decimals;
    return Math.floor(d <= 3 ? ms / DIV[d] : ms * MUL[d]);
  }

  private clock(ms: number, padHours: boolean): string {
    const sc = this.scale;
    const u = this.units(ms);
    const secs = Math.floor(u / sc);
    const h = Math.floor(secs / 3600);
    const m = Math.floor(secs / 60) - h * 60;
    const s = secs - Math.floor(secs / 60) * 60;
    const hh = padHours || h >= 100 ? (h < 100 ? PAD2[h] : String(h)) : String(h);
    const base = `${hh}:${PAD2[m]}:${PAD2[s]}`;
    if (!this.decimals) return base;
    const f = u - secs * sc;
    return `${base}.${this.decimals === 3 ? (f < 10 ? `00${f}` : f < 100 ? `0${f}` : String(f)) : String(f).padStart(this.decimals, '0')}`;
  }
}

/** `YYYY-MM-DD` of a day number since 1970-01-01 (H. Hinnant's civil_from_days). */
export function civil(days: number): string {
  const z = days + 719_468;
  const era = Math.floor(z / 146_097);
  const doe = z - era * 146_097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36_524) - Math.floor(doe / 146_096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const mo = mp < 10 ? mp + 3 : mp - 9;
  const y = yoe + era * 400 + (mo <= 2 ? 1 : 0);
  return `${y}-${PAD2[mo]}-${PAD2[d]}`;
}
