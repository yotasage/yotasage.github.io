// The serial monitor's share of the plan and the rename (step L9a): the worker's plan with a hidden watch per port and
// capture that value tiles use (D550, D561) after the loggers' own entries, a value's rename that its tiles follow
// (D553), and the name of the port a logger waits for (a simulated one is SCOM1, D661). The loggers' halves are in
// lib/logging/page/ (capturePlan.ts `planEntries`, captureCheck.ts `renameInLists`, loggers.ts `isWaiting`). Loaded
// with the model part (model.ts) and the capture builder. Framework-free.

import { renameInLists, type CaptureProblem } from '../../logging/page/captureCheck';
import { captureValues, valueMap, type ListCapture } from '../../logging/page/captureList';
import { pickCaptures, planEntries, type CompileSteps, type EntriesPlan } from '../../logging/page/capturePlan';
import { isWaiting, type LoggerEntry } from '../../logging/page/loggers';
import { shownPort } from '../simPorts';
import { watchId, watchName, type ModelParts } from './modelParts';
import type { StripTileSpec } from './tiles';

/** The loggers' plan, its `entries` followed by the watches. */
export interface CapturePlan extends EntriesPlan {
  /** Tiles whose value the list does not have (nothing feeds them). */
  unfed: string[];
  /** Each fed tile's watch (its entry id) and column. */
  feeds: Record<string, { id: string; column: string }>;
}

/**
 * The plan (D501, D550, D561): the loggers' specs and a watch per port and capture that value tiles of the port use (id
 * watchId(port, capture), name watchName(port, capture), `save: false`, on), holding the whole capture with every
 * value under its own name. A tile added, moved or removed changes no other capture's watch, so the other tiles keep
 * their tracks and statistics, and each watch's values come from one capture's lines (no kept values counted again).
 */
export function planCaptures(list: readonly ListCapture[], loggers: readonly LoggerEntry[], tiles: readonly StripTileSpec[], compile: CompileSteps): CapturePlan {
  const { entries, blocked } = planEntries(list, loggers, compile);
  const vm = valueMap(list);
  const watches = new Map<string, LoggerEntry>();
  const unfed: string[] = [];
  const feeds: Record<string, { id: string; column: string }> = {};
  for (const t of tiles) {
    if (t.kind !== 'value') continue;
    const v = vm.get(t.value);
    if (!v) {
      unfed.push(t.id);
      continue;
    }
    const id = watchId(t.port, v.captureId);
    feeds[t.id] = { id, column: t.value };
    if (watches.has(id)) continue;
    const c = list.find((x) => x.id === v.captureId) as ListCapture;
    const { captures } = pickCaptures(list, captureValues(c).map((x) => ({ value: x.name, header: x.name })), compile);
    watches.set(id, { id, port: t.port, portName: t.portName, spec: { name: watchName(t.port, c.id), format: 'csv', save: false, captures }, on: true, colour: '#000000', dest: 'browser' });
  }
  entries.push(...watches.values());
  return { entries, blocked, unfed, feeds };
}

/** The tiles that show value `from` show it as `to`; a label equal to the old name follows too (D553). */
export const renameTiles = (tiles: readonly StripTileSpec[], from: string, to: string): StripTileSpec[] =>
  tiles.map((t) => (t.kind === 'value' && t.value === from ? { ...t, value: to, label: t.label === from ? to : t.label } : t));

/**
 * Value `from` renamed `to` across the model (D500, D553): its capture and the loggers that pick it (`renameInLists`)
 * and its tiles. One change of three parts: the page's one undo entry.
 */
export function renameValue(parts: ModelParts, from: string, to: string): { value: ModelParts; problem?: undefined } | { value?: undefined; problem: CaptureProblem } {
  const r = renameInLists(parts, from, to);
  if (r.problem) return { problem: r.problem };
  if (r.value === parts) return { value: parts }; // the same name: nothing changed
  return { value: { captures: r.value.captures, loggers: r.value.loggers, tiles: renameTiles(parts.tiles, from, to) } };
}

/** The port an "on" logger waits for (its name, else its key), or null when its port is open or it is off (D153). */
export const waitingFor = (e: LoggerEntry, sourceOf: (port: string) => string | null): string | null =>
  isWaiting(e, sourceOf) ? shownPort(e.port, e.portName) : null;
