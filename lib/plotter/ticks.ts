/**
 * Axis ticks and their labels (U4a, design.md §7, D17): framework-free, shared by the layout (and so the canvas
 * renderer, the SVG and PDF exports and the overlay) through `AxisDomain`.
 *
 * - Linear axes: steps of 1, 2, 2.5 and 5 × 10^k, the finest whose labels keep apart at the axis length (labels that
 *   would overlap are thinned by taking the next step, never drawn on top of each other); with the SI format the
 *   values are divided by one engineering power for the whole axis, whose prefix goes in the axis label ("Time [µs]",
 *   `prefixedAxisLabel`) when the label ends in a unit in brackets, else on every label ("2.5µ"); every label has the
 *   fewest decimals that show each tick exactly, the same for the whole axis, which also tells adjacent ticks apart.
 * - Minor ticks between majors (4 for a step of 2, else 5; 2 or none when they would be closer than 4 px).
 * - Log axes: decades (every 1, 2, 3, 5, 10 … decades as room allows), labelled minors (2–9, or 2, 3, 5, or 2, 5, or
 *   5) when they fit, and nice linear values when the axis spans less than about one decade.
 * - Absolute timestamps (`timeOrigin`, epoch seconds of the value 0): steps of seconds, minutes, hours and days,
 *   "HH:MM", "HH:MM:SS" or "HH:MM:SS.fff", with the date on the first tick and wherever the day changes.
 *
 * Widths are measured with `measure` (default: JetBrains Mono, whose every glyph advances 0.6 em, so the default is
 * the renderer's exact width for its tick font).
 */
import type { TickFormatMode } from './types';

export interface TickMark {
  value: number;
  label: string;
  /** A labelled minor tick of a log axis (its grid line is a minor one). */
  minor?: boolean;
}

export interface TickSet {
  ticks: TickMark[];
  minorTicks: number[];
  /** The power of ten (a multiple of 3) the labels are divided by and whose SI prefix belongs in the axis label; 0 when none. */
  exp: number;
}

export interface TickOptions {
  fmt?: TickFormatMode;
  /** Axis length in CSS px. */
  lengthPx: number;
  /** A Y axis (labels stacked: their height is what must fit). */
  vertical?: boolean;
  /** Tick label font size in CSS px. */
  fontPx?: number;
  /** Label width in CSS px; default `monoWidth`. */
  measure?: (label: string, fontPx: number) => number;
  /** The axis label can carry the SI prefix (`canCarryPrefix`); else the labels carry it. */
  prefixInLabel?: boolean;
  /** Epoch seconds of the value 0: the axis shows absolute timestamps. */
  timeOrigin?: number | null;
  /** Timestamps in UTC rather than the device's time zone. */
  utc?: boolean;
}

/** Advance of every JetBrains Mono glyph, in em. */
export const MONO_ADVANCE = 0.6;
/** Smallest distance between major ticks in CSS px (X, Y). */
export const MIN_PITCH_X = 80;
export const MIN_PITCH_Y = 40;

/** Width of `label` in JetBrains Mono at `fontPx`. */
export function monoWidth(label: string, fontPx: number): number {
  let n = 0;
  for (const _ of label) n++;
  return n * MONO_ADVANCE * fontPx;
}

/** The tick label font size the renderer uses for a figure's font size. */
export function tickFontPx(fontSize: number | undefined): number {
  return Math.max(9, Math.max(9, Math.min(16, fontSize ?? 11.5)) - 0.5);
}

const SI: Array<{ exp: number; sym: string }> = [
  { exp: 12, sym: 'T' },
  { exp: 9, sym: 'G' },
  { exp: 6, sym: 'M' },
  { exp: 3, sym: 'k' },
  { exp: 0, sym: '' },
  { exp: -3, sym: 'm' },
  { exp: -6, sym: 'µ' },
  { exp: -9, sym: 'n' },
  { exp: -12, sym: 'p' },
  { exp: -15, sym: 'f' },
];

/** SI prefix of a multiple of 3 in [-15, 12] ('u' for micro with `si-ascii`). */
export function siPrefix(exp: number, fmt: TickFormatMode = 'si'): string {
  const sym = SI.find((p) => p.exp === exp)?.sym ?? '';
  return fmt === 'si-ascii' && sym === 'µ' ? 'u' : sym;
}

const SUP: Record<string, string> = { '-': '⁻', '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };

export function toSuperscript(n: number): string {
  return String(n)
    .split('')
    .map((ch) => SUP[ch] ?? ch)
    .join('');
}

/** One value on its own (log decades, readouts): SI with up to 4 significant digits, plain, or scientific. */
export function formatTickValue(val: number, fmt: TickFormatMode = 'si'): string {
  if (!Number.isFinite(val)) return '';
  if (Math.abs(val) < 1e-18) return '0';
  const abs = Math.abs(val);
  if (fmt === 'plain') {
    if (abs >= 1e-4 && abs < 1e7) return String(Number(val.toPrecision(4)));
    return val.toExponential(2);
  }
  if (fmt === 'sci') {
    const exp = Math.floor(Math.log10(abs));
    const mant = Number((val / exp10(exp)).toPrecision(3));
    if (exp === 0) return String(mant);
    return `${mant}e${exp}`;
  }
  if (abs >= 1e-2 && abs < 1e3) return String(Number(val.toPrecision(4)));
  if (abs >= 1e-15 && abs < 1e15) {
    const exp3 = Math.floor(Math.log10(abs) / 3) * 3;
    const entry = SI.find((p) => p.exp === exp3);
    if (entry) {
      const clean = Number((val / exp10(entry.exp)).toPrecision(4));
      return `${clean}${siPrefix(entry.exp, fmt)}`;
    }
  }
  const exp = Math.floor(Math.log10(abs));
  const mantClean = Number((val / exp10(exp)).toPrecision(3));
  if (Math.abs(mantClean - 1) < 1e-6) return `10${toSuperscript(exp)}`;
  if (Math.abs(mantClean + 1) < 1e-6) return `-10${toSuperscript(exp)}`;
  return `${mantClean}×10${toSuperscript(exp)}`;
}

/** The fewest decimals that write `step` (and so every multiple of it) exactly. */
export function decimalsFor(step: number): number {
  for (let d = 0; d < 15; d++) {
    const x = step * exp10(d);
    if (Math.abs(x - Math.round(x)) <= 1e-6 * Math.max(1, Math.abs(x))) return d;
  }
  return 15;
}

/** `v.toFixed(d)` without a negative zero. */
function fixed(v: number, d: number): string {
  const s = v.toFixed(d);
  return s.charCodeAt(0) === 45 && Number(s) === 0 ? s.slice(1) : s;
}

/** The engineering exponent of a value's magnitude, within the SI prefixes. */
export function engExponent(maxAbs: number): number {
  if (!(maxAbs > 0) || !Number.isFinite(maxAbs)) return 0;
  const e = Math.floor(Math.log10(maxAbs) + 1e-9);
  return Math.max(-15, Math.min(12, Math.floor(e / 3) * 3));
}

/** Units that take an SI prefix in an axis label ("V" → "mV"); anything else keeps the prefix on the tick labels. */
const PREFIXABLE = new Set([
  'V', 'A', 'W', 'Ω', 'ohm', 'Ohm', 's', 'Hz', 'F', 'H', 'S', 'J', 'C', 'T', 'Wb', 'Pa', 'N', 'm', 'g', 'K', 'VA',
  'var', 'Wh', 'eV', 'lm', 'lx', 'cd', 'mol', 'Bq', 'Gy', 'Sv', 'bit', 'B', 'Sa/s', 'S/s', 'V/s', 'A/s', 'b/s', 'bit/s',
  'rad', 'sr', 'L', 'l', 'V/m', 'A/m', 'W/m²', 'Ω/sq',
]);

const LABEL_UNIT = /^(.*?)([[(])\s*([^[\]()]+?)\s*([\])])\s*$/;

/** True when `label` ends in a unit in brackets that takes an SI prefix ("Time [s]", "V(out) (V)"). */
export function canCarryPrefix(label: string | null | undefined): boolean {
  if (!label) return false;
  const m = LABEL_UNIT.exec(label);
  return !!m && (m[2] === '[' ? m[4] === ']' : m[4] === ')') && PREFIXABLE.has(m[3]);
}

/** `label` with the SI prefix of `exp` on its unit ("Time [s]", -6 → "Time [µs]"); unchanged when it cannot carry one. */
export function prefixedAxisLabel(label: string, exp: number, fmt: TickFormatMode = 'si'): string {
  if (!exp || !canCarryPrefix(label)) return label;
  const m = LABEL_UNIT.exec(label) as RegExpExecArray;
  return `${m[1]}${m[2]}${siPrefix(exp, fmt)}${m[3]}${m[4]}`;
}

/** Labels at `px` (sorted, CSS px along the axis) keep apart. */
export function labelsFit(px: readonly number[], labels: readonly string[], o: TickOptions): boolean {
  const font = o.fontPx ?? 11;
  if (o.vertical) {
    const need = font * 1.5;
    for (let i = 1; i < px.length; i++) if (Math.abs(px[i] - px[i - 1]) < need) return false;
    return true;
  }
  const measure = o.measure ?? monoWidth;
  const gap = Math.max(6, font * 0.8);
  let prevW = px.length ? measure(labels[0], font) : 0;
  for (let i = 1; i < px.length; i++) {
    const w = measure(labels[i], font);
    if (Math.abs(px[i] - px[i - 1]) < (w + prevW) / 2 + gap) return false;
    prevW = w;
  }
  return true;
}

/** 10^k for an integer k in ±22 as its literal (correctly rounded on every engine: V8 12's Math.pow(10, -4) and
 * Math.pow(10, -5) are a bit low, which moved ticks on a narrow axis by 1e-10 px between Node 22 and 26). */
const POW10 = Array.from({ length: 45 }, (_, i) => Number(`1e${i - 22}`));
export function exp10(k: number): number {
  return k >= -22 && k <= 22 && Number.isInteger(k) ? POW10[k + 22] : Math.pow(10, k);
}

const NICE = [1, 2, 2.5, 5];

/** Steps of 1, 2, 2.5, 5 × 10^k from the first ≥ `min`. */
function* niceSteps(min: number): Generator<number> {
  let k = Math.floor(Math.log10(min));
  for (let n = 0; n < 200; k++) {
    const p = exp10(k);
    for (const m of NICE) {
      const s = m * p;
      if (s >= min * (1 - 1e-9)) {
        n++;
        yield s;
      }
    }
  }
}

function mantissa(step: number): number {
  return step / exp10(Math.floor(Math.log10(step) + 1e-9));
}

/** Multiples of `minorStep` in [lo, hi] that are not majors (every `div`-th), when at least 4 px apart. */
function minorsOf(lo: number, hi: number, step: number, div: number, pxPerUnit: number): number[] {
  for (const d of div === 4 ? [4, 2] : [5, 2]) {
    const ms = step / d;
    if (ms * pxPerUnit < 4) continue;
    const out: number[] = [];
    const j0 = Math.ceil(lo / ms - 1e-9);
    const j1 = Math.floor(hi / ms + 1e-9);
    if (j1 - j0 > 4000) return [];
    for (let j = j0; j <= j1; j++) if (((j % d) + d) % d !== 0) out.push(j * ms);
    return out;
  }
  return [];
}

/** Multiples of `step` in [lo, hi]. */
function multiples(lo: number, hi: number, step: number, max = 400): number[] | null {
  const k0 = Math.ceil(lo / step - 1e-9);
  const k1 = Math.floor(hi / step + 1e-9);
  if (k1 - k0 + 1 > max) return null;
  const out: number[] = [];
  for (let k = k0; k <= k1; k++) out.push(k === 0 ? 0 : k * step);
  return out;
}

/** Labels of linear ticks: the shared exponent and the fewest exact decimals. */
function linearLabels(values: readonly number[], step: number, exp: number, o: TickOptions): string[] {
  const fmt = o.fmt ?? 'si';
  if (fmt === 'sci') return values.map((v) => formatTickValue(v, 'sci'));
  const scale = exp10(-exp);
  const d = decimalsFor(step * scale);
  if (fmt === 'plain') {
    const maxAbs = Math.max(...values.map(Math.abs));
    if (d > 8 || maxAbs >= 1e9) return values.map((v) => formatTickValue(v, 'plain'));
  }
  const suffix = fmt !== 'plain' && !o.prefixInLabel ? siPrefix(exp, fmt) : '';
  return values.map((v) => fixed(v * scale, d) + suffix);
}

/** Linear ticks of [lo, hi] laid out on `pos` (CSS px along the axis for a value). */
function linearOn(lo: number, hi: number, o: TickOptions, pos: (v: number) => number): TickSet {
  const span = hi - lo;
  const length = Math.max(1, o.lengthPx);
  const fmt = o.fmt ?? 'si';
  const exp = fmt === 'si' || fmt === 'si-ascii' ? engExponent(Math.max(Math.abs(lo), Math.abs(hi))) : 0;
  const pitch = o.vertical ? MIN_PITCH_Y : MIN_PITCH_X;
  let best: { values: number[]; labels: string[]; step: number } | null = null;
  for (const step of niceSteps((span * pitch) / length)) {
    const values = multiples(lo, hi, step);
    if (!values) continue;
    const labels = linearLabels(values, step, exp, o);
    best = { values, labels, step };
    if (values.length <= 1 || labelsFit(values.map(pos), labels, o)) break;
    if (step > span * 4) break;
  }
  if (!best) return { ticks: [], minorTicks: [], exp };
  let { values, labels } = best;
  // A last resort (two ticks of an axis too short for both labels): keep the first.
  if (values.length > 1 && !labelsFit(values.map(pos), labels, o)) {
    values = values.slice(0, 1);
    labels = labels.slice(0, 1);
  }
  const div = mantissa(best.step) > 1.9 && mantissa(best.step) < 2.1 ? 4 : 5;
  return {
    ticks: values.map((value, i) => ({ value, label: labels[i] })),
    minorTicks: minorsOf(lo, hi, best.step, div, length / span),
    exp: fmt === 'si' || fmt === 'si-ascii' ? (o.prefixInLabel ? exp : 0) : 0,
  };
}

/** Ticks of a linear axis [lo, hi]. */
export function linearTicks(lo: number, hi: number, o: TickOptions): TickSet {
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || !(hi > lo)) return { ticks: [], minorTicks: [], exp: 0 };
  if (o.timeOrigin != null && Number.isFinite(o.timeOrigin)) return timeTicks(lo, hi, o.timeOrigin, o);
  const k = Math.max(1, o.lengthPx) / (hi - lo);
  return linearOn(lo, hi, o, (v) => (v - lo) * k);
}

function decadeLabel(d: number, fmt: TickFormatMode): string {
  return d >= -15 && d <= 12 ? formatTickValue(exp10(d), fmt) : `10${toSuperscript(d)}`;
}

const LOG_MINOR_LABELS = [[2, 3, 4, 5, 6, 7, 8, 9], [2, 3, 5], [2, 5], [5]];

/** Ticks of a log axis [lo, hi] (both > 0). */
export function logTicks(lo: number, hi: number, o: TickOptions): TickSet {
  if (!(lo > 0) || !(hi > lo) || !Number.isFinite(hi)) return { ticks: [], minorTicks: [], exp: 0 };
  const fmt = o.fmt ?? 'si';
  const L0 = Math.log10(lo);
  const L1 = Math.log10(hi);
  const length = Math.max(1, o.lengthPx);
  const pxPerDec = length / (L1 - L0);
  const pos = (v: number) => (Math.log10(v) - L0) * pxPerDec;
  const dMin = Math.ceil(L0 - 1e-9);
  const dMax = Math.floor(L1 + 1e-9);
  const inside = (v: number) => v >= lo * (1 - 1e-9) && v <= hi * (1 + 1e-9);
  const pitch = (o.vertical ? MIN_PITCH_Y : MIN_PITCH_X) * 0.55;
  let stride = 1;
  let majors: number[] = [];
  if (dMax >= dMin) {
    for (const s of [1, 2, 3, 5, 10, 20, 30, 50, 100]) {
      stride = s;
      majors = [];
      for (let d = Math.ceil(dMin / s) * s; d <= dMax; d += s) majors.push(d);
      if (pxPerDec * s < pitch) continue;
      if (labelsFit(majors.map((d) => pos(exp10(d))), majors.map((d) => decadeLabel(d, fmt)), o)) break;
    }
  }
  const ticks: TickMark[] = majors.map((d) => ({ value: exp10(d), label: decadeLabel(d, fmt) }));
  const minorTicks: number[] = [];
  const dFirst = Math.floor(L0);
  const dLast = Math.ceil(L1);
  if (stride === 1) {
    // 2..9 per decade when the closest pair (9 and 10) is at least 3 px apart, else 2 and 5, else none.
    const ms = pxPerDec * Math.log10(10 / 9) >= 3 ? [2, 3, 4, 5, 6, 7, 8, 9] : pxPerDec * Math.log10(5 / 2) >= 6 ? [2, 5] : [];
    for (let d = dFirst; d <= dLast; d++) for (const m of ms) if (inside(m * exp10(d))) minorTicks.push(m * exp10(d));
    for (const set of LOG_MINOR_LABELS) {
      if (!set.every((m) => ms.includes(m))) continue;
      const extra: TickMark[] = [];
      for (let d = dFirst; d <= dLast; d++) {
        for (const m of set) {
          const v = m * exp10(d);
          if (inside(v)) extra.push({ value: v, label: formatTickValue(v, fmt), minor: true });
        }
      }
      const all = [...ticks, ...extra].sort((a, b) => a.value - b.value);
      if (labelsFit(all.map((t) => pos(t.value)), all.map((t) => t.label), o)) {
        if (all.length >= 2) {
          ticks.length = 0;
          ticks.push(...all);
        }
        break;
      }
    }
  } else {
    for (let d = dFirst; d <= dLast; d++) if (d % stride !== 0 && inside(exp10(d))) minorTicks.push(exp10(d));
  }
  if (ticks.length < 2) {
    // Less than about a decade: nice linear values, placed on the log scale.
    const lin = linearOn(lo, hi, { ...o, prefixInLabel: false }, pos);
    if (lin.ticks.length >= ticks.length) {
      const majorsAt = new Set(lin.ticks.map((t) => t.value));
      return { ticks: lin.ticks, minorTicks: minorTicks.filter((v) => !majorsAt.has(v)), exp: 0 };
    }
  }
  return { ticks, minorTicks, exp: 0 };
}

// ---- Absolute timestamps ----

const DAY = 86400;
/** Whole-second steps: seconds, minutes, hours, days, weeks. */
const TIME_STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 21600, 43200, DAY, 2 * DAY, 7 * DAY, 14 * DAY, 28 * DAY, 91 * DAY, 182 * DAY, 364 * DAY];
const TIME_MINOR: Record<number, number> = { 15: 3, 30: 3, 60: 4, 120: 4, 300: 5, 600: 5, 900: 3, 1800: 3, 3600: 4, 7200: 4, 10800: 3, 21600: 6, 43200: 6, [DAY]: 4, [2 * DAY]: 2, [7 * DAY]: 7, [14 * DAY]: 2 };

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/** "YYYY-MM-DD" of shifted-epoch seconds (local time already added). */
function dateOf(sec: number): string {
  const t = new Date(sec * 1000);
  return `${t.getUTCFullYear()}-${pad2(t.getUTCMonth() + 1)}-${pad2(t.getUTCDate())}`;
}

/** Ticks of an axis whose value 0 is the epoch second `origin`. */
export function timeTicks(lo: number, hi: number, origin: number, o: TickOptions): TickSet {
  const length = Math.max(1, o.lengthPx);
  const k = length / (hi - lo);
  const pos = (v: number) => (v - lo) * k;
  const tz = o.utc ? 0 : -new Date((origin + lo) * 1000).getTimezoneOffset() * 60;
  // Local seconds of the value v: anchor + frac + v, anchor a whole second (exact in a double).
  const anchor = Math.floor(origin + tz);
  const frac = origin + tz - anchor;
  const pitch = o.vertical ? MIN_PITCH_Y : MIN_PITCH_X;
  const minStep = ((hi - lo) * pitch) / length;
  const steps: number[] = [];
  if (minStep < 1) for (const s of niceSteps(Math.max(minStep, 1e-6))) {
    if (s >= 1) break;
    if (Math.abs(1 / s - Math.round(1 / s)) < 1e-6) steps.push(s);
  }
  for (const s of TIME_STEPS) if (s >= minStep) steps.push(s);
  let pick: { values: number[]; labels: string[]; step: number } | null = null;
  for (const step of steps) {
    const off = step >= 1 ? ((anchor % step) + step) % step : 0;
    const j0 = Math.ceil((frac + lo + off) / step - 1e-9);
    const j1 = Math.floor((frac + hi + off) / step + 1e-9);
    if (j1 - j0 + 1 > 400) continue;
    const values: number[] = [];
    const labels: string[] = [];
    const d = step < 1 ? decimalsFor(step) : 0;
    let prevDate = '';
    for (let j = j0; j <= j1; j++) {
      const rel = j * step - off;
      values.push(rel - frac);
      const whole = Math.floor(rel + 1e-9);
      const sec = anchor + whole;
      const date = dateOf(sec);
      let label: string;
      if (step >= DAY) label = date;
      else {
        const t = new Date(sec * 1000);
        label = `${pad2(t.getUTCHours())}:${pad2(t.getUTCMinutes())}`;
        if (step % 60 !== 0) label += `:${pad2(t.getUTCSeconds())}`;
        if (d > 0) label += fixed(Math.max(0, rel - whole), d).slice(1);
        if (date !== prevDate) label = `${date} ${label}`;
      }
      prevDate = date;
      labels.push(label);
    }
    pick = { values, labels, step };
    if (values.length <= 1 || labelsFit(values.map(pos), labels, o)) break;
  }
  if (!pick) return { ticks: [], minorTicks: [], exp: 0 };
  const div = pick.step < 1 ? (mantissa(pick.step) > 1.9 && mantissa(pick.step) < 2.1 ? 4 : 5) : TIME_MINOR[pick.step] ?? 5;
  const minorTicks: number[] = [];
  const ms = pick.step / div;
  const off = pick.step >= 1 ? ((anchor % pick.step) + pick.step) % pick.step : 0;
  const m0 = Math.ceil((frac + lo + off) / ms - 1e-9);
  const m1 = Math.floor((frac + hi + off) / ms + 1e-9);
  if (ms * k >= 4 && m1 - m0 < 4000) for (let m = m0; m <= m1; m++) if (((m % div) + div) % div !== 0) minorTicks.push(m * ms - off - frac);
  return { ticks: pick.values.map((value, i) => ({ value, label: pick.labels[i] })), minorTicks, exp: 0 };
}
