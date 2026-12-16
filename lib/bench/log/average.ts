// D70: the mean, min, max and count of the readings of one interval, for one value (a meter's reading, a supply's
// U1, I1, U2 or I2). No allocation per reading: min and max keep the reply as sent (the text the instrument gave,
// so they are exact), the mean is a sum shifted by the first value (no loss of digits on a large offset).

/** `d.ddd…E±dd` as the Hameg instruments print numbers (lib/bench/sim/hmc8012.ts `sci`), `+` kept when asked. */
function sci(v: number, digits: number, plus: boolean): string {
  const s = v.toExponential(digits);
  const e = s.indexOf('e');
  const exp = s.slice(e + 2);
  return (plus && v >= 0 ? '+' : '') + s.slice(0, e) + 'E' + s.charAt(e + 1) + (exp.length < 2 ? '0' + exp : exp);
}

const SCI = /^([+-]?)\d\.(\d+)[Ee][+-]\d+$/;
const FIXED = /^([+-]?)\d+\.(\d+)$/;
const INT = /^([+-]?)\d+$/;
const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[Ee][+-]?\d+)?$/;

/** The mean written as the readings were, with two more digits than `sample` (a reading of the interval): the
 * mean of n readings is known to about √n times finer, and two digits are enough up to 10 000 readings.
 * `plan.ts` `meanChars` gives its length. */
export function meanText(mean: number, sample: string): string {
  let m = SCI.exec(sample);
  if (m !== null) return sci(mean, Math.min(m[2].length + 2, 20), m[1] === '+');
  m = FIXED.exec(sample);
  if (m !== null) return (m[1] === '+' && mean >= 0 ? '+' : '') + mean.toFixed(Math.min(m[2].length + 2, 20));
  m = INT.exec(sample);
  if (m !== null) return (m[1] === '+' && mean >= 0 ? '+' : '') + mean.toFixed(2);
  return String(mean);
}

export class MeanAcc {
  /** Readings that were numbers (in the mean), and those that were not (over range, no number). */
  n = 0;
  nan = 0;
  min = Infinity;
  max = -Infinity;
  minText = '';
  maxText = '';
  private shift = 0;
  private sum = 0;

  /** One reading: its number (NaN: not one) and its text as sent. */
  add(v: number, text: string): void {
    if (v !== v) {
      this.nan++;
      return;
    }
    if (this.n === 0) this.shift = v;
    this.n++;
    this.sum += v - this.shift;
    if (v < this.min) {
      this.min = v;
      this.minText = text;
    }
    if (v > this.max) {
      this.max = v;
      this.maxText = text;
    }
  }

  get mean(): number {
    return this.n === 0 ? Number.NaN : this.shift + this.sum / this.n;
  }

  /** `,mean,min,max` (`,,,` without a number): the fields of a row after the time. Min and max as sent when they
   * are plain numbers (anything else, as a reply with spaces, is written as JavaScript writes the number). */
  fields(): string {
    if (this.n === 0) return ',,,';
    const lo = NUMBER.test(this.minText) ? this.minText : String(this.min);
    const hi = NUMBER.test(this.maxText) ? this.maxText : String(this.max);
    return `,${meanText(this.mean, hi)},${lo},${hi}`;
  }

  reset(): void {
    this.n = this.nan = this.sum = this.shift = 0;
    this.min = Infinity;
    this.max = -Infinity;
    this.minText = this.maxText = '';
  }
}
