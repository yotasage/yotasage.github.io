// Instrument control: how a reading is written on the page (step U2). Framework-free, on the hot path (a meter
// gives up to 50 readings a second): a formatter is made once per (unit, range, setting) and then only calls
// `toFixed` and slices. The log files never pass through here: they stay in base units, as the instruments write them.

export type Units = 'si' | 'base';

const NBSP = ' ';

const UNITS: Readonly<Record<string, string>> = {
  VOLT: 'V', 'VOLT:AC': 'V', CURR: 'A', 'CURR:AC': 'A', RES: 'Ω', FRES: 'Ω', CONT: 'Ω', DIOD: 'V', FREQ: 'Hz',
  CAP: 'F', TEMP: '°C', SENS: '°C',
};

/** The unit of a meter function (`FUNC?` without quotes); '' where it is not known. SENS/TEMP: °C, whatever the
 * meter is set to: use `meterUnit` where the state is known. */
export function unitOf(func: string): string {
  return UNITS[func.toUpperCase()] ?? '';
}

const TEMP_UNITS: Readonly<Record<string, string>> = { C: '°C', F: '°F', K: 'K' };

/** BL566a (D-S3): the unit of a meter's reading from its state: on SENS the unit it is set to (`°C`, `°F`, `K`;
 * °C while unknown), else its function's (`unitOf`); '' for no state. */
export function meterUnit(m: { func: string; sensor?: { unit: string } | null } | null): string {
  if (m === null) return '';
  const f = m.func.toUpperCase();
  if (f === 'SENS' || f === 'TEMP') return TEMP_UNITS[m.sensor?.unit ?? 'C'] ?? '°C';
  return unitOf(f);
}

/** Prefixes by exponent / 3 + 4. */
const PREFIX = ['p', 'n', 'µ', 'm', '', 'k', 'M', 'G'];
/** 10^(3 n) for n = 0..4, as literals (`Math.pow(10, n)` is a bit off for some n on CI's V8). */
const K = [1, 1e3, 1e6, 1e9, 1e12];
/** Where a prefix begins: 10^e for e = -12, -9 … 9. */
const AT = [1e-12, 1e-9, 1e-6, 1e-3, 1, 1e3, 1e6, 1e9];
/** The smallest and largest prefix a unit takes (exponents): no kV or kA (a 1000 V range reads in volts, as on the
 * instrument), no prefix on a temperature or on a number without a unit. */
const SPAN: Readonly<Record<string, readonly [number, number]>> = {
  V: [-9, 0], A: [-12, 0], 'Ω': [-3, 9], Hz: [-3, 9], F: [-12, 0], W: [-3, 0],
};
const NO_SPAN: readonly [number, number] = [0, 0];

export function prefixOf(e: number): string {
  return PREFIX[e / 3 + 4] ?? '';
}

/** The prefix (exponent, a multiple of 3) a magnitude reads best in, within the unit's span. */
export function prefixFor(a: number, unit: string): number {
  const span = SPAN[unit] ?? NO_SPAN;
  let e = span[1];
  while (e > span[0] && a < AT[e / 3 + 4]) e -= 3;
  return e;
}

/** `v` in units of 10^e. */
const scaled = (v: number, e: number): number => (e < 0 ? v * K[-e / 3] : e > 0 ? v / K[e / 3] : v);

/** floor(log10(x)) for x > 0, right at the powers of ten too. */
export function magnitude(x: number): number {
  let m = Math.floor(Math.log10(x));
  if (x >= Number(`1e${m + 1}`)) m++;
  else if (x < Number(`1e${m}`)) m--;
  return m;
}

/**
 * An unsigned plain decimal (`0.47999700`) in units of 10^e: the same digits with the point moved, none invented
 * and none dropped (`479.99700` for e = -3). A text with fewer decimals than the move is filled with zeros; the
 * callers never ask for that.
 */
export function shiftPoint(text: string, e: number): string {
  if (e === 0) return text;
  const p = text.indexOf('.');
  const int = p < 0 ? text : text.slice(0, p);
  let frac = p < 0 ? '' : text.slice(p + 1);
  if (e < 0) {
    const k = -e;
    while (frac.length < k) frac += '0';
    const whole = int + frac.slice(0, k);
    let i = 0;
    const last = whole.length - 1;
    while (i < last && whole.charCodeAt(i) === 48) i++;
    return frac.length === k ? whole.slice(i) : `${whole.slice(i)}.${frac.slice(k)}`;
  }
  let w = int;
  while (w.length <= e) w = `0${w}`;
  const cut = w.length - e;
  return `${w.slice(0, cut)}.${w.slice(cut)}${frac}`;
}

/** A reading with seven significant digits, plain where that reads well. */
export function fmtValue(v: number): string {
  if (v === 0) return '0.000000';
  const a = Math.abs(v);
  if (a < 1e-3 || a >= 1e9) return v.toExponential(6);
  const digits = 6 - Math.floor(Math.log10(a));
  return v.toFixed(digits < 0 ? 0 : digits > 9 ? 9 : digits);
}

/** Decimals that show a meter's range to eight digits (40 V: 6), so the decimal point stands still within a range. */
export function rangeDecimals(range: number): number {
  const d = 7 - Math.floor(Math.log10(range));
  return d < 0 ? 0 : d > 9 ? 9 : d;
}

/**
 * The live reading in the base unit: a fixed number of decimals where the range is known (else seven significant
 * digits), and a place for the sign that a positive value fills with a no-break space, so the digits do not move
 * when it changes.
 */
export function fmtReading(v: number, range: number | null): string {
  const a = Math.abs(v);
  const body = range !== null && range > 0 && Number.isFinite(range) && a < range * 100 ? a.toFixed(rangeDecimals(range)) : fmtValue(a);
  return (v < 0 ? '-' : NBSP) + body;
}

/** How many characters `fmtReading` needs in a range: sign, whole digits, point, decimals. */
export function readingWidth(range: number | null): number {
  if (range === null || !(range > 0) || !Number.isFinite(range)) return 10;
  const whole = Math.max(1, Math.floor(Math.log10(range)) + 1);
  const d = rangeDecimals(range);
  return 1 + whole + (d > 0 ? 1 + d : 0);
}

/** A range or set value: as short as it can be said (0.0005, not 5.000e-4; below a millionth JavaScript's own 5e-9). */
export function fmtShort(v: number): string {
  const a = Math.abs(v);
  if (a >= 1e9) return v.toExponential(3);
  return String(Number(v.toPrecision(7)));
}

/** A setting with its unit, short: `400 mV` with prefixes, `0.4 V` in base units. */
export function fmtQuantity(v: number, unit: string, units: Units): string {
  if (!Number.isFinite(v)) return String(v);
  if (units === 'base' || v === 0) return unit === '' ? fmtShort(v) : `${fmtShort(v)} ${unit}`;
  const e = prefixFor(Math.abs(v), unit);
  const text = fmtShort(scaled(v, e));
  return unit === '' ? text : `${text} ${prefixOf(e)}${unit}`;
}

/** A prefix is kept while the value, said in it, is within these: no flipping at a boundary. */
const KEEP_LOW = 0.95;
const KEEP_HIGH = 1050;

/** BL566: a temperature is written with the decimals the HMC8012's own screen gives it (`23.2°C`, `73.04°F`,
 * `295.95K`; its `FETC?` has the same steps), never with a prefix. */
const TEMP_DECIMALS: Readonly<Record<string, number>> = { '°C': 1, '°F': 2, K: 2 };

/**
 * A meter's large reading. With prefixes and a known range, the prefix is the range's (a meter on its 400 mV range
 * reads millivolts, on 40 V volts, as the instrument itself) and the text is the base-unit text with the point
 * moved, so the digits are the same ones; the box keeps one width and a place for the sign. Without a range the
 * prefix follows the value, with hysteresis, at seven significant digits. `unit` is what stands after the number
 * (it changes only where the prefix follows the value).
 */
export class ReadingFormat {
  unit: string;
  /** Characters the text needs, for the box's `min-width` in `ch`. */
  readonly width: number;
  private readonly base: string;
  private readonly si: boolean;
  private readonly ranged: boolean;
  private readonly limit: number;
  private readonly decimals: number;
  private e = 0;
  /** BL566: a temperature's fixed decimals; null for every other unit. */
  private fixed: number | null = null;

  constructor(unit: string, range: number | null, units: Units) {
    this.base = unit;
    this.unit = unit;
    this.si = units === 'si';
    this.ranged = range !== null && range > 0 && Number.isFinite(range);
    this.limit = this.ranged ? (range as number) * 100 : 0;
    const temp = TEMP_DECIMALS[unit];
    if (temp !== undefined) {
      // Sign, four whole digits (a PT sensor reaches 1562 °F), the point and the decimals.
      this.fixed = temp;
      this.decimals = temp;
      this.width = 6 + temp;
      return;
    }
    if (!this.ranged) {
      this.decimals = 0;
      this.width = 10;
      return;
    }
    if (!this.si) {
      this.decimals = rangeDecimals(range as number);
      this.width = readingWidth(range);
      return;
    }
    const m = magnitude(range as number);
    const e = prefixFor(range as number, unit);
    // Decimals of the base-unit text, enough for the point to move (a 5 nF range: 16).
    const d = 7 - m < -e ? -e : 7 - m > 20 ? 20 : 7 - m;
    this.e = e;
    this.decimals = d < 0 ? 0 : d;
    this.unit = prefixOf(e) + unit;
    const whole = m - e + 1 < 1 ? 1 : m - e + 1;
    const shown = this.decimals + e;
    this.width = 1 + whole + (shown > 0 ? 1 + shown : 0);
  }

  /** The text for a finite value. */
  format(v: number): string {
    const a = v < 0 ? -v : v;
    const sign = v < 0 ? '-' : NBSP;
    if (this.fixed !== null) return sign + a.toFixed(this.fixed);
    if (this.ranged) {
      if (a < this.limit) {
        const s = a.toFixed(this.decimals);
        return sign + (this.e !== 0 ? shiftPoint(s, this.e) : s);
      }
      return sign + fmtValue(scaled(a, this.e));
    }
    if (!this.si) return sign + fmtValue(a);
    if (a !== 0) {
      const s = scaled(a, this.e);
      if (s < KEEP_LOW || s >= KEEP_HIGH) {
        const e = prefixFor(a, this.base);
        if (e !== this.e) {
          this.e = e;
          this.unit = prefixOf(e) + this.base;
        }
      }
    }
    return sign + fmtValue(scaled(a, this.e));
  }
}

/**
 * A value an instrument sends with a fixed number of decimals (a supply's `6.000E+00` V, `1.070E-02` A), with its
 * unit: `6.000 V`, and `10.7 mA` with prefixes (the prefix follows the value, with hysteresis; the digits are those
 * of the base-unit text, so a prefix that would need more decimals than were sent is never taken). A text that is
 * no number passes through.
 */
export class FixedFormat {
  private readonly unit: string;
  private readonly decimals: number;
  private readonly si: boolean;
  private readonly min: number;
  private e = 0;
  private lastIn = '';
  private lastOut = '';

  constructor(unit: string, decimals: number, units: Units) {
    this.unit = unit;
    this.decimals = decimals;
    this.si = units === 'si';
    this.min = -3 * Math.floor(decimals / 3);
  }

  format(text: string): string {
    if (text === this.lastIn) return this.lastOut;
    this.lastIn = text;
    const v = Number(text);
    if (text === '' || !Number.isFinite(v)) return (this.lastOut = text);
    const a = v < 0 ? -v : v;
    const sign = v < 0 ? '-' : '';
    const plain = a.toFixed(this.decimals);
    if (!this.si) return (this.lastOut = `${sign}${plain} ${this.unit}`);
    if (a !== 0) {
      const s = scaled(a, this.e);
      if (s < KEEP_LOW || s >= KEEP_HIGH) {
        const e = prefixFor(a, this.unit);
        this.e = e < this.min ? this.min : e;
      }
    }
    return (this.lastOut = `${sign}${shiftPoint(plain, this.e)} ${prefixOf(this.e)}${this.unit}`);
  }
}
