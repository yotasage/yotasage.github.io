// O4a: typed clock time back to X, apart from clock.ts so the page's first load does not carry the timestamp reader
// (only the cursor fields of the dock, ClockTimeInput.tsx, use it).
import { parseTimestampMs, timestampKind } from '../waveforms/timestamp';

/**
 * Typed clock time back to X (seconds after `origin`): a date and time as the CSV reader takes them, or a bare time
 * of day on the date of `near` (the current value). Null when it cannot be read.
 */
export function parseClockTime(text: string, origin: number, near: number): number | null {
  const s = text.trim();
  if (!s) return null;
  const ms = parseTimestampMs(s);
  if (!Number.isFinite(ms)) return null;
  if (timestampKind(s) === 'time') {
    const at = new Date(Math.round((origin + (Number.isFinite(near) ? near : 0)) * 1000));
    const midnight = new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime();
    return (midnight + ms) / 1000 - origin;
  }
  return ms / 1000 - origin;
}

const TIME_OF_DAY = /^(\d{1,2}):(\d{2})(?::(\d{2}(?:\.\d+)?))?$/;
const SECONDS = /^([+-])\s*((?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*s?$/i;

/**
 * O4b: an X limit typed while X shows clock time (the Inspector's X min and X max): empty is automatic (null); a signed
 * number ("+3600", "-60 s") is seconds from the origin; else a date and time, or a bare time of day ("00:00") on the
 * date of `near` (the first day in view). Undefined when it cannot be read.
 */
export function parseClockLimit(text: string, origin: number, near: number): number | null | undefined {
  const s = text.trim();
  if (!s) return null;
  const m = SECONDS.exec(s);
  if (m) {
    const v = Number(m[2]) * (m[1] === '-' ? -1 : 1);
    return Number.isFinite(v) ? v : undefined;
  }
  const t = TIME_OF_DAY.exec(s);
  if (t) {
    const h = Number(t[1]);
    const mi = Number(t[2]);
    const se = t[3] !== undefined ? Number(t[3]) : 0;
    if (h > 23 || mi > 59 || !(se < 60)) return undefined;
    const at = new Date(Math.round((origin + (Number.isFinite(near) ? near : 0)) * 1000));
    const midnight = new Date(at.getFullYear(), at.getMonth(), at.getDate(), h, mi).getTime() / 1000;
    return midnight + se - origin;
  }
  return parseClockTime(s, origin, near) ?? undefined;
}
