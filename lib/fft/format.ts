// The FFT tool's one number formatter (U4a, findings P19 and P7; rules in docs/fft/notes-U4a.md §2). Every number the
// page, the hover, the badges, the chips, the dock tables and the figure's labels show goes through these functions;
// data exports (CSV, JSON) keep full precision and do not. Framework-free and locale-free: "." is the decimal point,
// a thin space (U+2009, as the plotter's counts) groups thousands from five digits on ("1 048 576", "4096";
// the figure's text, which the PDF's standard fonts must draw, a plain space: FIGURE_GROUP), "-" is the minus, in
// English and Norwegian alike.
//
// Rules:
// - quantities in volts, hertz, seconds, watts, samples per second, bytes and densities take an SI prefix and
//   significant figures with no padded zeros ("940 mVpk", "-596 nV", "1.25 GS/s"); a rounding that reaches 1000
//   moves up a prefix (999.96 mV at 4 figures is "1 V");
// - the dB family (dB, dBc, dBFS, dBV, dBm, dBFS/Hz, …) takes no prefix and a fixed number of decimals chosen per
//   kind (DB_DECIMALS), so a column of levels lines up;
// - percentages and plain ratios take significant figures ("0.0122 %");
// - counts (N, bins, segments, cycles when coherent) are integers, grouped by three from five digits on;
// - a value that is not a finite number is "—".

import { WINDOW_CATALOGUE } from '../dsp/windows';

/** The thousands separator of the page's text (thin space, as the plotter's) and of the figure's text (plain space). */
export const GROUP = '\u2009';
export const FIGURE_GROUP = ' ';

/** What a value that is not a finite number shows. */
export const NONE = '—';

/** Decimals of a dB value by kind: levels and ratios in Results and the tables, and the short notes (figure lines, checks). */
export const DB_DECIMALS = { level: 2, note: 1 } as const;

const PREFIXES: readonly (readonly [number, string])[] = [
  [1e12, 'T'],
  [1e9, 'G'],
  [1e6, 'M'],
  [1e3, 'k'],
  [1, ''],
  [1e-3, 'm'],
  [1e-6, 'µ'],
  [1e-9, 'n'],
  [1e-12, 'p'],
  [1e-15, 'f'],
];

const NO_PREFIX = new Set(['%', 'deg', '°', '°C', 'bit', 'bits', 'bin', 'bins', 'FS', 'cycles', 'cyc', '×']);

/** Whether `unit` takes an SI prefix: not the dB family, %, bits, bins or a squared unit ((mV)² is not m(V²)). */
export function takesPrefix(unit: string): boolean {
  return unit !== '' && !unit.startsWith('dB') && !unit.includes('²') && !NO_PREFIX.has(unit);
}

/** "-0" and "-0.00" read as zero. */
const noNegativeZero = (s: string): string => (/^-0(\.0*)?$/.test(s) ? s.slice(1) : s);

/** A mantissa's padded zeros dropped: "1.2300" → "1.23", "4.000" → "4". */
const trimZeros = (s: string): string => (s.includes('.') ? s.replace(/\.?0+$/, '') : s);

const join = (num: string, unit: string): string => (unit ? `${num} ${unit}` : num);

/**
 * `v` to `sig` significant figures without padded zeros and without a prefix: "1752.66", "0.0122", "3". Beyond
 * 1e-4 … 1e9 in size an exponent: "1.5e-7", "2.35e12".
 */
export function fmtSig(v: number, sig = 4): string {
  if (!Number.isFinite(v)) return NONE;
  if (v === 0) return '0';
  const a = Math.abs(v);
  if (a < 1e-4 || a >= 1e9) {
    const [m, e] = v.toExponential(Math.max(0, sig - 1)).split('e');
    return noNegativeZero(`${trimZeros(m)}e${e.replace('+', '')}`);
  }
  return noNegativeZero(String(Number(v.toPrecision(sig))));
}

/**
 * U7g (BL326): a band's edges in an undo label ("0–100770", lib/fft/state/history.ts labelValue) in hertz with the
 * upper edge's prefix, "0–100.77 kHz", "10–80 kHz", "500 Hz–2 kHz"; any other text as it is.
 */
export function fmtBandLabel(v: string): string {
  const m = /^(-?[\d.e+-]+)–(-?[\d.e+-]+)$/.exec(v);
  if (!m) return v;
  const hi = fmtSi(Number(m[2]), 'Hz', 7);
  const lo = Number(m[1]) === 0 ? '0' : fmtSi(Number(m[1]), 'Hz', 7);
  const unit = hi.slice(hi.lastIndexOf(' '));
  return `${lo.endsWith(unit) ? lo.slice(0, -unit.length) : lo}–${hi}`;
}

/**
 * A quantity with an SI prefix and `sig` significant figures, no padded zeros: fmtSi(0.94, 'Vpk') = "940 mVpk",
 * fmtSi(-5.96e-7, 'V') = "-596 nV". A dB unit gets fmtDb's fixed decimals instead, a unit without prefixes
 * (takesPrefix) fmtSig's figures.
 */
export function fmtSi(v: number, unit: string, sig = 4): string {
  if (!Number.isFinite(v)) return NONE;
  if (unit.startsWith('dB')) return fmtDb(v, DB_DECIMALS.level, unit);
  if (!takesPrefix(unit) || v === 0) return join(fmtSig(v, sig), unit);
  const r = Number(Math.abs(v).toPrecision(sig));
  for (const [scale, p] of PREFIXES) {
    if (r >= scale) {
      if (r >= scale * 1000) break; // beyond T
      const m = Number((r / scale).toPrecision(sig));
      return `${v < 0 ? '-' : ''}${m} ${p}${unit}`;
    }
  }
  return join(fmtSig(v, sig), unit);
}

/** A dB value at a fixed number of decimals, no prefix: fmtDb(-0.5, 2, 'dBFS') = "-0.50 dBFS". Unit '' for the number alone. */
export function fmtDb(v: number, decimals: number = DB_DECIMALS.level, unit = 'dB'): string {
  if (!Number.isFinite(v)) return NONE;
  return join(noNegativeZero(v.toFixed(decimals)), unit);
}

/** A percentage to `sig` significant figures: "0.0122 %", "12.3 %", "0 %". */
export function fmtPct(v: number, sig = 3): string {
  return Number.isFinite(v) ? `${fmtSig(v, sig)} %` : NONE;
}

/**
 * An integer grouped by three with `sep` from five digits on (ISO 80000-1: "1024", "65 536", "-12 345"). Rounded
 * when it is not whole.
 */
export function fmtInt(v: number, sep: string = GROUP): string {
  if (!Number.isFinite(v)) return NONE;
  const n = Math.round(v);
  const a = String(Math.abs(n));
  const s = a.length < 5 ? a : a.replace(/\B(?=(\d{3})+$)/g, sep);
  return n < 0 ? `-${s}` : s;
}

/** A number at fixed decimals where the decimals are the point (an index, a parameter such as Kaiser's β 19.1). */
export function fmtFixed(v: number, decimals: number): string {
  return Number.isFinite(v) ? noNegativeZero(v.toFixed(decimals)) : NONE;
}

/** A number in a sentence: integers grouped (fmtInt), others to `sig` significant figures (fmtSig). */
export function fmtNumber(v: number, sig = 6): string {
  if (!Number.isFinite(v)) return NONE;
  return Number.isInteger(v) && Math.abs(v) < 1e15 ? fmtInt(v) : fmtSig(v, sig);
}

/** A sentence's parameters with every number written by fmtNumber (a check's, a note's, an undo label's). */
export function fmtParams<T extends Record<string, string | number> | undefined>(params: T): T {
  if (!params) return params;
  const out: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(params)) out[k] = typeof v === 'number' ? fmtNumber(v) : v;
  return out as T;
}

/** A field's text when not being edited: plain digits that the field's parser and Number() both read back. */
export function fmtField(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return '';
  return String(Number(v.toPrecision(12)));
}

/** Bytes with three figures and a prefix: "40 MB", "1.5 kB", "512 B". */
export function fmtBytes(n: number): string {
  return fmtSi(n, 'B', 3);
}

/** A count in words: "4 800" (grouped), from 1 M on "2.1 M" (three figures). */
export function fmtCount(n: number): string {
  return n >= 1e6 ? `${fmtSig(n / 1e6, 3)} M` : fmtInt(n);
}

/** The cycles of the tone in the record: a whole number when coherent ("1 753"), else six figures ("1752.66"). */
export function fmtCycles(cycles: number, coherent: boolean): string {
  return coherent ? fmtInt(cycles) : fmtSig(cycles, 6);
}

/** The page's words for a key (U6a-1): `fft.wname.<id>` gives the catalogue's names in the visitor's language. */
export type NameWords = (key: string) => string;

/** A window's catalogue name ("4-term Blackman–Harris", "Flat-Top (ISO 18431)"), in `words` when given (U6a-1, D25). */
export function windowLabel(kind: string, words?: NameWords): string {
  const w = WINDOW_CATALOGUE.find((x) => x.id === kind);
  return w ? (words ? words(`fft.wname.${kind}`) : w.label) : kind;
}

/**
 * A window's one name everywhere (P7): the catalogue's, short (no bracketed alias), with Kaiser's β: "Kaiser β 19.1";
 * in the page's words when `words` is given (U6a-1), in English for the exports and the engine.
 */
export function windowShortName(kind: string, kaiserBeta: number | null, words?: NameWords): string {
  const label = windowLabel(kind, words).replace(/\s*\([^)]*\)\s*$/, '');
  return kaiserBeta !== null && Number.isFinite(kaiserBeta) ? `${label} β ${fmtSig(Number(kaiserBeta.toFixed(1)), 6)}` : label;
}

/** A frequency with enough significant figures to tell neighbouring bins `df` apart (at least six, as the hover). */
export function fmtFreqAt(f: number, df: number): string {
  const sig = Math.max(6, Math.min(10, Math.ceil(Math.log10(Math.max(Math.abs(f), df) / df)) + 1));
  return fmtSi(f, 'Hz', sig);
}

/** A width in bins (ENBW, −3 dB, null, sidelobe place), four significant figures: "1.5", "2.004". */
export function fmtBins(v: number): string {
  return fmtSig(v, 4);
}
