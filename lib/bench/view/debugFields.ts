// Instrument control, step G9b (docs/debug-log/plan.md G9): the debug log card's number fields as data, and the
// words its retention lines are made of, framework-free. Each field edits one value of `DebugSettings`
// (lib/debuglog/settings.ts) in the unit the visitor types (MB for the caps, seconds or minutes for the times, ms for a
// trigger's threshold) with the range `readDebugSettings` keeps, so a value the card takes is never dropped on its way
// to the worker (debugFields.test.ts checks each end of each range against the reader).

import { type DebugSettings, RING_MAX_MS, TRIGGERS, type TriggerId } from '../../debuglog';
import { MB } from '../../debuglog/sink';

export type FieldUnit = 'MB' | 's' | 'min' | 'ms' | 'x';
export type FieldGroup = 'caps' | 'windows' | 'episodes' | 'triggers';

export interface DebugField {
  /** `caps.events`, `windows.beforeMs`, `episodes.quietMs`, `trigger.worker-late`. */
  id: string;
  group: FieldGroup;
  unit: FieldUnit;
  /** The range in the field's unit, both ends allowed. */
  min: number;
  max: number;
  get(s: DebugSettings): number;
  /** The settings with this value (in the field's unit), or null when it is out of range or not a number. */
  set(s: DebugSettings, v: number): DebugSettings | null;
}

const PER: Readonly<Record<FieldUnit, number>> = { MB, s: 1000, min: 60_000, ms: 1, x: 1 };
const DAY_MS = 86_400_000;

/** A value in the field's unit, rounded as the setting keeps it (whole bytes, whole ms). */
const toStored = (unit: FieldUnit, v: number): number => (unit === 'x' ? v : Math.round(v * PER[unit]));
const fromStored = (unit: FieldUnit, v: number): number => (unit === 'x' ? v : v / PER[unit]);
const inRange = (f: { min: number; max: number }, v: number): boolean => Number.isFinite(v) && v >= f.min && v <= f.max;

function capField(k: keyof DebugSettings['caps']): DebugField {
  const f: DebugField = {
    id: `caps.${k}`, group: 'caps', unit: 'MB', min: 1, max: 1024 * 1024,
    get: (s) => fromStored('MB', s.caps[k]),
    set: (s, v) => (inRange(f, v) ? { ...s, caps: { ...s.caps, [k]: toStored('MB', v) } } : null),
  };
  return f;
}

function windowField(k: keyof DebugSettings['windows'], unit: FieldUnit, minMs: number, maxMs: number): DebugField {
  const f: DebugField = {
    id: `windows.${k}`, group: 'windows', unit, min: minMs / PER[unit], max: maxMs / PER[unit],
    get: (s) => fromStored(unit, s.windows[k]),
    set: (s, v) => (inRange(f, v) ? { ...s, windows: { ...s.windows, [k]: toStored(unit, v) } } : null),
  };
  return f;
}

type EpisodeMs = 'openingMs' | 'quietMs' | 'closingMs' | 'sampleMs' | 'sampleEveryMs' | 'sampleFastMs' | 'sampleLaterMs' | 'foldMs' | 'changeMs';

function episodeField(k: EpisodeMs, unit: FieldUnit, maxMs = 30 * DAY_MS): DebugField {
  const f: DebugField = {
    id: `episodes.${k}`, group: 'episodes', unit, min: unit === 'min' ? 1 : 1000 / PER[unit], max: maxMs / PER[unit],
    get: (s) => fromStored(unit, s.episodes[k]),
    set: (s, v) => (inRange(f, v) ? { ...s, episodes: { ...s.episodes, [k]: toStored(unit, v) } } : null),
  };
  return f;
}

const riseField: DebugField = {
  id: 'episodes.riseFactor', group: 'episodes', unit: 'x', min: 1.1, max: 1000,
  get: (s) => s.episodes.riseFactor,
  set: (s, v) => (inRange(riseField, v) ? { ...s, episodes: { ...s.episodes, riseFactor: v } } : null),
};

/** The caps, in the card's order (events, trace, captures). */
export const CAP_FIELDS: readonly DebugField[] = [capField('events'), capField('trace'), capField('captures')];

/** Advanced: the capture windows (the ranges of settings.ts's WINDOW_RANGES). */
export const WINDOW_FIELDS: readonly DebugField[] = [
  windowField('beforeMs', 's', 1000, RING_MAX_MS),
  windowField('afterMs', 's', 1000, RING_MAX_MS),
  windowField('markMs', 's', 10_000, RING_MAX_MS),
  windowField('maxMs', 's', 10_000, DAY_MS),
];

/** Advanced: the episodes' timings (episode.ts: 1 s to 30 days, those in minutes from 1 min; those that read the
 * capture ring at most 30 min). */
export const EPISODE_FIELDS: readonly DebugField[] = [
  episodeField('openingMs', 'min'),
  episodeField('quietMs', 's'),
  episodeField('closingMs', 's', RING_MAX_MS),
  episodeField('sampleMs', 's', RING_MAX_MS),
  episodeField('sampleEveryMs', 'min'),
  episodeField('sampleFastMs', 'min'),
  episodeField('sampleLaterMs', 'min'),
  episodeField('foldMs', 's'),
  episodeField('changeMs', 's', RING_MAX_MS),
  riseField,
];

/** A trigger's threshold (ms), for the triggers that have one; 0 to 1 hour. */
export function thresholdField(id: TriggerId): DebugField | null {
  const def = TRIGGERS.find((d) => d.id === id);
  if (def === undefined || def.threshold === undefined) return null;
  const f: DebugField = {
    id: `trigger.${id}`, group: 'triggers', unit: 'ms', min: 0, max: 3_600_000,
    get: (s) => s.triggers[id]?.threshold ?? def.threshold!,
    set: (s, v) => {
      if (!inRange(f, v)) return null;
      const row = { ...s.triggers[id] };
      if (v === def.threshold) delete row.threshold;
      else row.threshold = v;
      return withTrigger(s, id, row);
    },
  };
  return f;
}

/** Whether a trigger is ticked in these settings. */
export function triggerOn(s: DebugSettings, id: TriggerId): boolean {
  const def = TRIGGERS.find((d) => d.id === id);
  return s.triggers[id]?.on ?? def?.on ?? true;
}

/** The settings with a trigger ticked or not (a row back at its defaults is removed, so the defaults say nothing). */
export function setTriggerOn(s: DebugSettings, id: TriggerId, on: boolean): DebugSettings {
  const def = TRIGGERS.find((d) => d.id === id);
  const row = { ...s.triggers[id] };
  if (def !== undefined && on === def.on) delete row.on;
  else row.on = on;
  return withTrigger(s, id, row);
}

function withTrigger(s: DebugSettings, id: TriggerId, row: NonNullable<DebugSettings['triggers'][TriggerId]>): DebugSettings {
  const triggers = { ...s.triggers };
  if (Object.keys(row).length === 0) delete triggers[id];
  else triggers[id] = row;
  return { ...s, triggers };
}

/** The settings with this one value changed (`id` as a field's), or null when out of range. */
export function setField(s: DebugSettings, f: DebugField, v: number): DebugSettings | null {
  return f.set(s, v);
}

/** A number as the field shows it: at most three decimals, no trailing zeros. */
export function fieldText(v: number): string {
  return String(Math.round(v * 1000) / 1000);
}

/** Whether any of the Advanced values differs from its default. */
export function advancedChanged(s: DebugSettings, d: DebugSettings): boolean {
  return JSON.stringify([s.triggers, s.windows, s.episodes]) !== JSON.stringify([d.triggers, d.windows, d.episodes]);
}

/** A length of time in a unit that reads well: under 2 min in s, under 2 h in min, under 2 d in h, else in d
 * (whole numbers, a decimal under 10 h or 10 d). */
export function spanOf(ms: number): { n: string; unit: 's' | 'min' | 'h' | 'd' } {
  const s = Math.max(0, ms) / 1000;
  if (s < 120) return { n: String(Math.round(s)), unit: 's' };
  if (s < 7200) return { n: String(Math.round(s / 60)), unit: 'min' };
  const h = s / 3600;
  if (h < 48) return { n: h < 10 ? String(Math.round(h * 10) / 10) : String(Math.round(h)), unit: 'h' };
  const d = h / 24;
  return { n: d < 10 ? String(Math.round(d * 10) / 10) : String(Math.round(d)), unit: 'd' };
}

/** Stored bytes in the caps' own unit (MB of 1 048 576 bytes, GB of 1024 MB), as the fields take them. */
export function capText(bytes: number): string {
  const mb = bytes / MB;
  if (mb >= 1024) return `${fieldText(Math.round((mb / 1024) * 100) / 100)} GB`;
  if (mb >= 10) return `${Math.round(mb)} MB`;
  if (mb < 1) return `${Math.round(bytes / 1024)} kB`;
  return `${fieldText(Math.round(mb * 100) / 100)} MB`;
}
