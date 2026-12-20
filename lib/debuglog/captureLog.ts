// The capture windows wired to the debug log (G7b, docs/debug-log/plan.md "Keeping faults on long runs"; the engine is
// capture.ts, G7a): which categories' probes the triggers need, and how a probe's line is read as an observation for
// the trigger table. A probe reports what it saw as the line it writes anyway (`late`, `slow-flush`, `clock-jump`, …);
// the recorder hands every line, ticked or not, to `observationOf` while captures are on, and the trigger table
// decides (thresholds, on or off, a hidden page). Lines relayed from the page arrive with their details as text and
// are read the same way. Framework-free; nothing here runs on import.

import type { TraceMode } from './bus';
import { SELF, type CategoryId, type LineCategory } from './categories';
import { TRIGGERS, type Observation, type TriggerId, type TriggerSettings } from './captureTriggers';
import type { CaptureOptions, CaptureSink } from './captureTypes';
import type { DetailValue, Details } from './format';
import { parseDetails } from './trace2';

/** The categories whose probes the triggers need (`TriggerDef.category`), but the log's own (always on). */
export const CAPTURE_CATEGORIES: readonly CategoryId[] = [...new Set(TRIGGERS.map((d) => d.category))].filter((c): c is CategoryId => c !== SELF);

/** Captures run while the SCPI trace is ticked and its mode is not `off` (each of `faults`, `folded` and `every` keeps
 * the ring: in `every` the rolling trace has it all, but its cap may drop a fault's part, while a capture is kept by
 * the captures' own budget). */
export function capturesOn(categories: Iterable<LineCategory>, mode: TraceMode): boolean {
  if (mode === 'off') return false;
  for (const c of categories) if (c === 'scpi') return true;
  return false;
}

/** The categories a page's relay watches besides its ticks, so its probes report to the worker's triggers (lag,
 * page, errors): all the triggers' when captures run, else none. */
export function captureWatch(categories: Iterable<LineCategory>, mode: TraceMode): CategoryId[] {
  return capturesOn(categories, mode) ? CAPTURE_CATEGORIES.slice() : [];
}

/** What the debug log takes for its capture windows (G7b). */
export interface DebugCaptureOptions {
  /** Where captures are written (the bench: files of their own in the session's debug folder). */
  sink: CaptureSink;
  /** Changes of the trigger table from its defaults (G9's settings). */
  triggers?: TriggerSettings;
  /** The engine's windows, slices, budget and scheduler (tests; defaults as capture.ts). */
  engine?: Omit<Partial<CaptureOptions>, 'clock' | 'sink' | 'events' | 'timeText' | 'header' | 'triggers'>;
}

type Read = Record<string, DetailValue>;

const read = (details: Details | undefined): Read => (details === undefined ? {} : typeof details === 'string' ? parseDetails(details) : (details as Read));

function num(d: Read, key: string): number | undefined {
  const v = d[key];
  const n = typeof v === 'number' ? v : typeof v === 'string' && v !== '' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : undefined;
}

const yes = (v: DetailValue): boolean => v === true || v === 'yes' || v === 'true';

function obs(trigger: TriggerId, source: string, t: number, d: Read, value?: number, hidden?: boolean): Observation {
  const o: Observation = { trigger, source, t };
  if (value !== undefined) o.value = value;
  if (hidden !== undefined) o.hidden = hidden;
  const details: Record<string, DetailValue> = {};
  for (const k of ['code', 'command', 'file', 'error', 'usb', 'reason']) if (d[k] !== undefined) details[k] = d[k];
  if (Object.keys(details).length > 0) o.details = details;
  return o;
}

/** A probe's line as an observation for the trigger table, or null when it is none. `t` is the line's time (the
 * lag probe's: when the late tick was due). The SCPI trace's timeouts come from the trace's own tuples (the log's bus
 * listener), so a driver's `timeout` fault is not counted twice. */
export function observationOf(t: number, source: string, category: LineCategory, kind: string, details: Details | undefined): Observation | null {
  switch (category) {
    case 'lag': {
      if (kind === 'late') {
        const d = read(details);
        if (source === 'page') return obs('page-late', source, t, d, num(d, 'late_ms'), yes(d.hidden));
        return obs('worker-late', source, t, d, num(d, 'late_ms'));
      }
      if (kind === 'held-up') return obs('worker-held', source, t, read(details));
      return null;
    }
    case 'links': {
      if (kind === 'fault') {
        const d = read(details);
        return d.code === 'timeout' ? null : obs('link-fault', source, t, d);
      }
      if (kind === 'rx-error') return obs('link-receive', source, t, read(details));
      if (kind === 'port-added' || kind === 'port-removed') return obs('port', source, t, read(details));
      return null;
    }
    case 'storage': {
      if (!kind.startsWith('slow-')) return null;
      const d = read(details);
      return obs('storage-slow', source, t, d, num(d, 'ms'));
    }
    case SELF: {
      if (kind === 'slow-write' || kind === 'slow-flush') {
        const d = read(details);
        return obs('log-slow', typeof d.file === 'string' ? `log-${d.file}` : 'log', t, d, num(d, 'ms'));
      }
      if (kind === 'write-failed' || kind === 'flush-failed') {
        const d = read(details);
        return obs('log-failed', typeof d.file === 'string' ? `log-${d.file}` : 'log', t, d);
      }
      return null;
    }
    case 'clocks': {
      if (kind !== 'clock-jump') return null;
      const d = read(details);
      return obs('clock-jump', source, t, d, num(d, 'jump_ms'));
    }
    case 'errors':
      return kind === 'error' || kind === 'rejection' ? obs('error', source, t, read(details)) : null;
    case 'page': {
      if (kind === 'freeze') return obs('page-frozen', source, t, read(details));
      if (kind === 'page-start') {
        const d = read(details);
        return yes(d.discarded) ? obs('page-discarded', source, t, d) : null;
      }
      return null;
    }
    default:
      return null;
  }
}
