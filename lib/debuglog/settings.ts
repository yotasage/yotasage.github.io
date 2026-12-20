// The debug log's settings as one shape (G9a, docs/debug-log/plan.md "Keeping faults on long runs"): what the page's
// Settings card edits and keeps, and what the worker's log is started with (`debugStart`'s `settings`) and changed to
// while on. Framework-free; nothing here runs on import.
//
//   trace     the SCPI trace's mode (bus.ts): `off`, `faults` (around faults only), `folded` (folded + around faults,
//             the default when the trace is ticked), `every` (every exchange).
//   caps      the three files' caps in stored bytes: events 1 GB, trace 200 MB, captures 500 MB (sink.ts).
//   triggers  the trigger table's changes from its defaults (captureTriggers.ts: on, threshold, severity per row).
//   windows   the capture windows: before and after a trigger (30 s each), Mark now (5 min), and how far a trigger
//             window is extended while triggers keep coming (10 min; with episodes on, the episode's opening,
//             `episodes.openingMs`, is that limit instead).
//   episodes  long faults as episodes (episode.ts), on, with their timings.
//
// `readDebugSettings` reads what was saved by any earlier page (fields missing: their defaults) and drops what does not
// fit (an unknown mode, a cap or a time out of its range, a field of the wrong kind), each on its own.

import { DEFAULT_TRACE_MODE, isTraceMode, type TraceMode } from './bus';
import { readTriggerSettings, type TriggerSettings } from './captureTriggers';
import type { CaptureOptions } from './captureTypes';
import { EPISODE_DEFAULTS, readEpisodeSettings, type EpisodeSettings } from './episode';
import { CAPTURES_CAP_BYTES, EVENTS_CAP_BYTES, MB, TRACE_CAP_BYTES } from './sink';

export interface DebugCaps {
  events: number;
  trace: number;
  captures: number;
}

export interface DebugWindows {
  /** Before and after a trigger. */
  beforeMs: number;
  afterMs: number;
  /** Mark now: the last this long. */
  markMs: number;
  /** A trigger window is extended while triggers keep coming, up to this long after its first (episodes off). */
  maxMs: number;
}

export interface DebugSettings {
  trace: TraceMode;
  caps: DebugCaps;
  triggers: TriggerSettings;
  windows: DebugWindows;
  episodes: EpisodeSettings;
}

/** The shape's version, kept with it (`v`); a saved shape without one is read the same way. */
export const DEBUG_SETTINGS_VERSION = 1;
export const DEFAULT_CAPS: Readonly<DebugCaps> = { events: EVENTS_CAP_BYTES, trace: TRACE_CAP_BYTES, captures: CAPTURES_CAP_BYTES };
export const WINDOW_DEFAULTS: Readonly<DebugWindows> = { beforeMs: 30_000, afterMs: 30_000, markMs: 300_000, maxMs: 600_000 };
/** A cap from 1 MB to 1 TB, whole bytes. */
export const CAP_MIN = MB;
export const CAP_MAX = 1024 * 1024 * MB;
/** The capture ring keeps the longest window's time (TupleRing grows to about 29 minutes of R4's four meters): windows
 * that read the ring (before, Mark now, an episode's closing and change) are at most 30 minutes. */
export const RING_MAX_MS = 30 * 60_000;
const WINDOW_RANGES: Readonly<Record<keyof DebugWindows, [number, number]>> = {
  beforeMs: [1000, RING_MAX_MS],
  afterMs: [1000, RING_MAX_MS],
  markMs: [10_000, RING_MAX_MS],
  maxMs: [10_000, 86_400_000],
};
const RING_EPISODE_KEYS = ['closingMs', 'changeMs', 'sampleMs'] as const;

/** The defaults, a new object each call. */
export function debugSettings(): DebugSettings {
  return { trace: DEFAULT_TRACE_MODE, caps: { ...DEFAULT_CAPS }, triggers: {}, windows: { ...WINDOW_DEFAULTS }, episodes: { ...EPISODE_DEFAULTS } };
}

const obj = (x: unknown): Record<string, unknown> | null => (x !== null && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : null);
const wholeIn = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;

/** Settings read back (JSON, any earlier page's): the defaults where a field is missing or does not fit. */
export function readDebugSettings(x: unknown): DebugSettings {
  const out = debugSettings();
  const s = obj(x);
  if (s === null) return out;
  if (isTraceMode(s.trace)) out.trace = s.trace;
  const caps = obj(s.caps);
  if (caps !== null) for (const k of ['events', 'trace', 'captures'] as const) if (wholeIn(caps[k], CAP_MIN, CAP_MAX)) out.caps[k] = caps[k];
  out.triggers = readTriggerSettings(s.triggers);
  // Rows whose fields were all dropped say nothing.
  for (const k of Object.keys(out.triggers) as (keyof TriggerSettings)[]) if (Object.keys(out.triggers[k]!).length === 0) delete out.triggers[k];
  const w = obj(s.windows);
  if (w !== null) for (const k of Object.keys(WINDOW_RANGES) as (keyof DebugWindows)[]) if (wholeIn(w[k], ...WINDOW_RANGES[k])) out.windows[k] = w[k];
  const e = obj(s.episodes);
  if (e !== null) {
    const r = readEpisodeSettings(e);
    for (const k of RING_EPISODE_KEYS) if (r[k] !== undefined && r[k]! > RING_MAX_MS) delete r[k];
    out.episodes = { ...EPISODE_DEFAULTS, ...r };
  }
  return out;
}

/** What to keep (JSON): the whole shape with its version. */
export function writeDebugSettings(s: DebugSettings): Record<string, unknown> {
  return { v: DEBUG_SETTINGS_VERSION, trace: s.trace, caps: { ...s.caps }, triggers: JSON.parse(JSON.stringify(s.triggers)) as TriggerSettings, windows: { ...s.windows }, episodes: { ...s.episodes } };
}

/** The capture engine's options from the settings (capture.ts `configure` and its constructor): with episodes on the
 * opening is the trigger window's limit, else `windows.maxMs`. */
export function captureConfig(s: DebugSettings): CaptureConfig {
  return {
    beforeMs: s.windows.beforeMs, afterMs: s.windows.afterMs, markMs: s.windows.markMs,
    maxWindowMs: s.episodes.on ? s.episodes.openingMs : s.windows.maxMs,
    capBytes: s.caps.captures, episodes: s.episodes.on ? { ...s.episodes } : false, triggers: s.triggers,
  };
}

/** What `CaptureEngine.configure` changes while on (and its constructor takes). */
export type CaptureConfig = Pick<CaptureOptions, 'beforeMs' | 'afterMs' | 'markMs' | 'maxWindowMs' | 'capBytes' | 'episodes'> & { triggers?: TriggerSettings };

/** One line's details on the settings in force (the debug log's `settings` events line). */
export function settingsDetails(s: DebugSettings): Record<string, string | number> {
  const mb = (b: number): number => Math.round((b / MB) * 10) / 10;
  const trig = Object.entries(s.triggers).map(([id, o]) => `${id}:${o!.on === false ? 'off' : 'on'}${o!.threshold !== undefined ? `@${o!.threshold}` : ''}${o!.severity !== undefined ? `/s${o!.severity}` : ''}`).join(' ');
  const ep = s.episodes;
  const d: Record<string, string | number> = {
    trace: s.trace, events_cap_mb: mb(s.caps.events), trace_cap_mb: mb(s.caps.trace), captures_cap_mb: mb(s.caps.captures),
    before_s: s.windows.beforeMs / 1000, after_s: s.windows.afterMs / 1000, mark_s: s.windows.markMs / 1000, max_s: s.windows.maxMs / 1000,
    triggers: trig === '' ? 'defaults' : trig, episodes: ep.on ? 'on' : 'off',
  };
  if (ep.on) {
    Object.assign(d, {
      opening_s: ep.openingMs / 1000, quiet_s: ep.quietMs / 1000, closing_s: ep.closingMs / 1000, sample_s: ep.sampleMs / 1000,
      sample_every_s: ep.sampleEveryMs / 1000, sample_fast_s: ep.sampleFastMs / 1000, sample_later_s: ep.sampleLaterMs / 1000, fold_s: ep.foldMs / 1000, rise: ep.riseFactor, change_s: ep.changeMs / 1000,
    });
  }
  return d;
}
