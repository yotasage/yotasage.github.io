/**
 * L6a: number and time words of the INL & DNL analyser's page (framework-free). Minus signs are U+2212, thousands
 * are split by a narrow space, volts get the prefix that keeps three to four figures before the point.
 */
import type { TFunc } from '../../lib/ui/i18n';

export const MINUS = '−';

/** A signed number with U+2212 for minus and `d` decimals. */
export function signed(v: number, d: number, plus = false): string {
  if (!Number.isFinite(v)) return '–';
  const s = Math.abs(v).toFixed(d);
  if (v < 0 && Number(s) !== 0) return MINUS + s;
  return plus && Number(s) !== 0 ? `+${s}` : s;
}

/** A count with narrow spaces between thousands ("141 046"). */
export function countText(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ' ');
}

/** Bytes as kB or MB with three figures. */
export function bytesText(n: number): string {
  if (n < 1e3) return `${Math.round(n)} B`;
  const [v, u] = n < 1e6 ? [n / 1e3, 'kB'] : n < 1e9 ? [n / 1e6, 'MB'] : [n / 1e9, 'GB'];
  return `${v.toFixed(v < 10 ? 2 : v < 100 ? 1 : 0)} ${u}`;
}

/** A voltage with an SI prefix and `digits` significant figures ("96.1762 mV", "−3.0299 V"). */
export function voltText(v: number, digits = 6): string {
  if (!Number.isFinite(v)) return '–';
  const a = Math.abs(v);
  const [scale, unit] = a >= 1 || a === 0 ? [1, 'V'] : a >= 1e-3 ? [1e3, 'mV'] : [1e6, 'µV'];
  const x = v * scale;
  const intDigits = Math.max(1, Math.floor(Math.log10(Math.max(Math.abs(x), 1))) + 1);
  return `${signed(x, Math.max(0, digits - intDigits))} ${unit}`;
}

/** A length of time as "8 h 02 min 53 s" (no sign; whole seconds, or ms below 10 s). */
export function durationText(ms: number): string {
  const a = Math.abs(ms);
  if (a < 10_000) return a < 1000 ? `${Math.round(a)} ms` : `${(a / 1000).toFixed(a < 2000 ? 3 : 2)} s`;
  const total = Math.round(a / 1000);
  const d = Math.floor(total / 86_400);
  const h = Math.floor(total / 3600) % 24;
  const m = Math.floor(total / 60) % 60;
  const s = total % 60;
  const p2 = (x: number) => String(x).padStart(2, '0');
  if (d > 0) return `${d} d ${h} h ${p2(m)} min ${p2(s)} s`;
  if (h > 0) return `${h} h ${p2(m)} min ${p2(s)} s`;
  return `${m} min ${p2(s)} s`;
}

/** A local date and clock time ("2026-12-05 14:59:33"). */
export function stampText(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return '–';
  const d = new Date(ms);
  const p2 = (x: number) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
}

/**
 * A typed clock offset in ms: "8:02:53", "8:02:53.5", "-0:00:01", "28973 s", "28973.5", "8 h 2 min 53 s"; null when it
 * cannot be read.
 */
export function parseOffset(text: string): number | null {
  const s = text.trim().replace(/−/g, '-');
  if (!s) return null;
  const sign = s.startsWith('-') ? -1 : 1;
  const body = s.replace(/^[-+]/, '').trim();
  let m = /^(\d+):(\d{1,2}):(\d{1,2}(?:\.\d+)?)$/.exec(body);
  if (m) return sign * ((Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])) * 1000);
  m = /^(\d+(?:\.\d+)?)\s*s?$/.exec(body);
  if (m) return sign * Number(m[1]) * 1000;
  m = /^(?:(\d+)\s*h)?\s*(?:(\d+)\s*min)?\s*(?:(\d+(?:\.\d+)?)\s*s)?$/.exec(body);
  if (m && (m[1] || m[2] || m[3])) return sign * ((Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0)) * 1000);
  return null;
}

/** "8:02:53" for a typed field's first value. */
export function offsetFieldText(ms: number): string {
  const a = Math.abs(ms) / 1000;
  const h = Math.floor(a / 3600);
  const m = Math.floor(a / 60) % 60;
  const s = a - h * 3600 - m * 60;
  const st = Number.isInteger(Math.round(s * 1000) / 1000) ? String(Math.round(s)).padStart(2, '0') : s.toFixed(3).padStart(6, '0');
  return `${ms < 0 ? '-' : ''}${h}:${String(m).padStart(2, '0')}:${st}`;
}

/** K27a (BL581): a time correction in short: "× 1.002342, + 0:00:03". */
export function timeText(c: { factor: number; offsetMs: number }): string {
  return [c.factor !== 1 ? `× ${c.factor}` : '', c.offsetMs ? `${c.offsetMs < 0 ? '−' : '+'} ${offsetFieldText(Math.abs(c.offsetMs))}` : ''].filter(Boolean).join(', ');
}

/** The Okabe–Ito palette in the plotter's order: data colours (drawn inline, not page styles). A colour kept as a number
 *  (older sessions) is its place here, so the list stays as it is. */
export const LOG_COLOURS = ['#0072B2', '#D55E00', '#009E73', '#CC79A7', '#E69F00', '#56B4E9', '#F0E442', '#7F7F7F'] as const;
/** K32 (BL726): the third log's own colour, in place of the green the first differential has: at least 10 ΔE00 from every
 *  other log, differential and common mode, also with the three colour blindnesses, and 3:1 on every canvas. */
export const THIRD_LOG = '#8878F8';

/** L6b: a time on the overview's axis: "HH:MM:SS" (with the date when `withDate`), or seconds for logs without times. */
export function clockText(ms: number, timed: boolean, withDate: boolean): string {
  if (!Number.isFinite(ms)) return '';
  if (!timed) return `${Number((ms / 1000).toFixed(3))} s`;
  const full = stampText(ms);
  const frac = ms % 1000;
  const sub = frac ? `.${String(Math.round(frac)).padStart(3, '0').replace(/0+$/, '')}` : '';
  return (withDate ? full : full.slice(11)) + sub;
}

/**
 * L6b: a typed time on the overview's clock: "14:05:30", "14:05", "14:05:30.25" on the day of `startMs` (the next day
 * when that is more than 6 h before the start), "2026-12-01 14:05:30", or seconds for logs without times; null when
 * it cannot be read.
 */
export function parseClock(text: string, startMs: number, timed: boolean): number | null {
  const s = text.trim();
  if (!timed) {
    const v = Number(s.replace(/\s*s$/, '').replace(',', '.'));
    return s && Number.isFinite(v) ? v * 1000 : null;
  }
  const full = /^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}(?:[.,]\d+)?))?$/.exec(s);
  if (full) {
    const sec = Number((full[6] ?? '0').replace(',', '.'));
    const d = new Date(+full[1], +full[2] - 1, +full[3], +full[4], +full[5], Math.floor(sec), Math.round((sec % 1) * 1000));
    return Number.isNaN(d.getTime()) ? null : d.getTime();
  }
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}(?:[.,]\d+)?))?$/.exec(s);
  if (!m || !Number.isFinite(startMs)) return null;
  const sec = Number((m[3] ?? '0').replace(',', '.'));
  if (+m[1] > 23 || +m[2] > 59 || sec >= 60) return null;
  const day = new Date(startMs);
  let t = new Date(day.getFullYear(), day.getMonth(), day.getDate(), +m[1], +m[2], Math.floor(sec), Math.round((sec % 1) * 1000)).getTime();
  if (t < startMs - 6 * 3600e3) t = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1, +m[1], +m[2], Math.floor(sec), Math.round((sec % 1) * 1000)).getTime();
  return t;
}

/** "B's clock is 8 h 02 min ahead of A's" (the clock chip, the Inspector and the status line; here so the status line
 *  does not pull the clock chip into the first load, K13a). */
export function aheadWords(t: TFunc, pName: string, nName: string, aheadMs: number): string {
  if (Math.abs(aheadMs) < 500) return t('inl.clock.same', { n: nName, p: pName });
  return t(aheadMs > 0 ? 'inl.clock.ahead' : 'inl.clock.behind', { n: nName, p: pName, time: durationText(aheadMs) });
}
