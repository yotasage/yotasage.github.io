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
