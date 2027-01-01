// V2a (feedback-2.md "The model", D560–D569): the page's model part, loaded on first use (components/Serial/model.ts
// loads it once the page is up, before the kept setup is read), so V1b's checks, the steps' compiler, the plan, the
// migration of old setups and the logger entries' helpers stay off the page's first load (B-JS). It reads the kept
// captures, loggers and tiles together and migrates them (D506), plans the worker's loggers with one hidden watch per
// port and capture (D561), and makes the changes that span the three parts (an example's setup, "Log this value",
// the strip's offer, a logger saved with new captures, a rename), each the parts after it for one undo entry.
// Framework-free.

import { capturesOf } from '../../logging/capture';
import type { LegacyLoggerSpec, LoggerSpec } from '../../logging/logger';
import { compilePattern, compileSteps } from '../../logging/stepsCompile';
import { suggestRule, suggestSteps, suggestValues } from '../../logging/suggest';
import type { TFunc } from '../../ui/i18n';
import type { DeviceEntry, LoggerPreset, TilePreset } from '../devices';
import { simPortName } from '../simPorts';
import type { PartCodecs, Settings, SettingsHub } from '../settings';
import { capturesCodec, readCaptures, uniqueValueName } from '../../logging/page/captureCheck';
import {
  captureValues, newCaptureId, valueMap, valuesOf,
  type ListCapture, type PairsListCapture, type StepsListCapture,
} from '../../logging/page/captureList';
import { plannedSpec } from '../../logging/page/capturePlan';
import { cleanSpec, newLoggerId, uniqueName, type LoggerEntry, type PortRef } from '../../logging/page/loggers';
import { planCaptures, renameValue, type CapturePlan } from './modelPlan';
import { CAPTURES_KEY, LOGGERS_KEY } from './modelParts';
import { migrate } from './captureMigrate';
import { checkRules, ruleFromPreset } from './colorRules';
import { exampleModel } from './exampleSeed';
import { EXAMPLES_SEEN_KEY, readSeen, writeSeen } from './examplesSeen';
import { macroFromPreset, type Macro } from './macros';
import { newFilterId, type FilterSpec } from './readingSettings';
import { writeLoggerEntries } from '../../logging/page/loggerValues';
import { readLoggerEntries } from './modelRead';
import { moveTile, portTile } from './portTiles';
import { readAnyTiles, TILES_CODEC, TILES_KEY } from './tilesCodec';
import { MAX_TILES, type PortTileSpec, type StripTileSpec, type TileSpec } from './tiles';
import type { UndoHistory } from './undo';

export { compileSteps, renameValue, moveTile, portTile, suggestValues, valuesOf, valueMap };
export {
  cleanSpec, effectiveDest, moveLogger, newLoggerId, nextColour, placedSpec, planLoggers, recordEntry, uniqueName,
} from '../../logging/page/loggers';
export { stepsWords } from '../../logging/steps';
export { pickAwaited } from '../../logging/page/loggerRow';

export type ModelPart = 'captures' | 'loggers' | 'tiles';
type Parts = Pick<Settings, ModelPart>;

/** The kept forms of the three parts from V2a on (the hub's codecs after `adopt`). */
export const CODECS: PartCodecs = {
  captures: capturesCodec(CAPTURES_KEY, compilePattern),
  loggers: { key: LOGGERS_KEY, read: (raw) => ({ list: readLoggerEntries(raw) }), write: (v) => writeLoggerEntries(v.list) },
  tiles: TILES_CODEC,
};

/** The kept captures, loggers and tiles read together and migrated (D506): old forms become the list's, new pass. */
export function keptParts(read: (key: string) => string | null): Parts {
  const t = readAnyTiles(read(TILES_KEY));
  const m = migrate({ captures: readCaptures(read(CAPTURES_KEY), compilePattern).list, loggers: readLoggerEntries(read(LOGGERS_KEY)), tiles: t.list });
  return { captures: { list: m.captures }, loggers: { list: m.loggers }, tiles: { list: m.tiles, collapsed: t.collapsed, ...(t.meter ? { meter: true as const } : {}) } };
}

/** Parts from outside (a session, a link, an example) in the model (D506). */
export function imported(captures: readonly ListCapture[], loggers: readonly LoggerEntry[], tiles: readonly (TileSpec | StripTileSpec)[]): { captures: ListCapture[]; loggers: LoggerEntry[]; tiles: StripTileSpec[] } {
  const m = migrate({ captures: [...captures], loggers: [...loggers], tiles: [...tiles] });
  return { captures: m.captures, loggers: m.loggers, tiles: m.tiles };
}

/** The worker's plan of the page's parts (D501, D561). */
export const plan = (s: Parts): CapturePlan => planCaptures(s.captures.list, s.loggers.list, s.tiles.list, compileSteps);

/** Changes several hub parts as one undo entry (a rename, an example's setup, a logger saved with its tiles). */
export function commitParts(hub: SettingsHub, history: UndoHistory, after: Partial<Settings>, label: string): void {
  const now = hub.get();
  const keys = (Object.keys(after) as (keyof Settings)[]).filter((k) => JSON.stringify(after[k]) !== JSON.stringify(now[k]));
  if (keys.length === 0) return;
  const before = Object.fromEntries(keys.map((k) => [k, now[k]])) as Partial<Settings>;
  const put = (v: Partial<Settings>) => {
    for (const k of keys) hub.restore(k, v[k] as never);
  };
  put(after);
  history.push({ label, undo: () => put(before), redo: () => put(after) });
  history.seal();
}

// --- examples (S6c1, D280; D506) ---------------------------------------------------------------------------------------

/**
 * An example's loggers and tiles added to the page's parts, in the model; null when it has none. V2b (D572): its values
 * are the presets' captures made of steps (exampleSeed.ts `exampleModel`); what has none passes through `migrate`.
 */
export function exampleParts(dev: { loggers: readonly LoggerPreset[]; tiles: readonly TilePreset[] }, port: PortRef, s: Parts, palette: readonly string[]): Parts | null {
  const r = exampleModel(dev, port, { captures: s.captures.list, loggers: s.loggers.list, tiles: s.tiles.list }, palette);
  if (!r) return null;
  const m = imported(r.captures, r.loggers, r.tiles);
  return { captures: { list: m.captures }, loggers: { list: m.loggers }, tiles: { ...s.tiles, list: m.tiles } };
}

/**
 * An example's macros, colour rules and view filters, the first time it opens (not an undo entry for macros), and on its
 * very first open its loggers and tiles (S6c1, D280; examples.md "Opens with"): the rules, loggers and tiles it adds are
 * one undo entry. `here`: the examples set up in this page, for a browser that keeps nothing.
 */
export function openExample(hub: SettingsHub, history: UndoHistory, here: Set<string>, id: string, dev: DeviceEntry, palette: readonly string[], t: TFunc): void {
  const s = hub.get();
  const key = `device:${dev.id}`;
  if (dev.macros.length && !s.macros.sets[key]) {
    const list: Macro[] = [];
    for (const p of dev.macros) list.push(macroFromPreset(p, list));
    list.forEach((m, i) => {
      if (i < 11) m.key = i + 2; // F2, F3, F4…: F1 is the browser's help
    });
    hub.restore('macros', { sets: { ...s.macros.sets, [key]: list } });
  }
  if (dev.viewExclude.length && !s.filters.by[id]) {
    const list: FilterSpec[] = [];
    for (const text of dev.viewExclude) list.push({ id: newFilterId(list), text, regex: true, caseSensitive: true, mode: 'hide', on: true });
    hub.restore('filters', { by: { ...s.filters.by, [id]: list } });
  }
  const name = t(`serial.dev.${dev.id}`);
  const before = { rules: s.rules, loggers: s.loggers, tiles: s.tiles, captures: s.captures };
  const after = { ...before };
  const have = new Set(s.rules.list.map((r) => r.text));
  const add = dev.colourRules.filter((p) => !have.has(p.pattern));
  if (add.length) {
    const list = [...s.rules.list];
    for (const p of add) list.push(ruleFromPreset(p, list));
    after.rules = { list: checkRules(list) };
  }
  let seen: Set<string> | null = null;
  try {
    seen = readSeen(localStorage.getItem(EXAMPLES_SEEN_KEY));
  } catch {
    seen = null; // no storage: an example is set up only once a page anyway (the hub is not kept either)
  }
  const first = seen ? !seen.has(dev.id) : !here.has(dev.id);
  here.add(dev.id);
  if (first) {
    // V2a (D506, D560): the example's loggers and tiles in the model: its captures join the list, its tiles are port tiles
    const r = exampleParts(dev, { key, name: simPortName(dev.id) }, s, palette);
    if (r) {
      after.loggers = r.loggers;
      after.tiles = r.tiles;
      after.captures = r.captures;
    }
    if (seen) {
      seen.add(dev.id);
      try {
        localStorage.setItem(EXAMPLES_SEEN_KEY, writeSeen(seen));
      } catch {
        // full or private: only not kept
      }
    }
  }
  const parts = (['rules', 'loggers', 'tiles', 'captures'] as const).filter((p) => after[p] !== before[p]);
  if (parts.length === 0) return;
  const put = (v: typeof before) => {
    for (const p of parts) hub.restore(p, v[p] as never);
  };
  put(after);
  const label = parts.length === 1 && parts[0] === 'rules' ? t('serialSend.undo.exampleRules', { name }) : t('serialSend.undo.exampleSetup', { name });
  history.push({ label, undo: () => put(before), redo: () => put(after) });
}

// --- tiles (D500, D509) ------------------------------------------------------------------------------------------------

/** A new tile of `port` for a value of the list: the first the port has no tile of yet, else the first; null with no values. */
export function newTile(s: Parts, port: PortRef): PortTileSpec | null {
  const all = valuesOf(s.captures.list);
  if (all.length === 0 || s.tiles.list.length >= MAX_TILES) return null;
  const v = all.find((x) => !s.tiles.list.some((t) => t.kind === 'value' && t.port === port.key && t.value === x.name)) ?? all[0];
  return portTile(v, port, s.tiles.list);
}

/** A tile set to another value of the list (its label follows when it was the value's name, its unit when it was the value's unit). */
export function withValue(tile: PortTileSpec, value: string, list: readonly ListCapture[]): PortTileSpec {
  const vm = valueMap(list);
  const was = vm.get(tile.value), v = vm.get(value);
  if (!v) return tile;
  return { ...tile, value, label: !tile.label || tile.label === tile.value ? value : tile.label, unit: !was || tile.unit === was.unit ? v.unit : tile.unit };
}

/** The values the strip's offer names that the port's tiles already show (by value name or pairs label). */
function shown(s: Parts, port: string, names: readonly string[]): boolean {
  const labels = new Map<string, string>();
  for (const c of s.captures.list) if (c.kind === 'pairs') for (const v of c.values) labels.set(v.label ?? v.name, v.name);
  const vm = valueMap(s.captures.list);
  return names.every((n) => {
    const v = labels.get(n) ?? (vm.has(n) ? n : null);
    return !!v && (s.tiles.list.some((t) => t.kind === 'value' && t.port === port && t.value === v)
      || s.loggers.list.some((e) => e.port === port && (e.values?.includes(v) ?? capturesOf(e.spec).length > 0)));
  });
}

/** Whether the strip offers these labels on `port` (D170): not when its tiles or a logger already take them. */
export const offers = (s: Parts, port: string, names: readonly string[]): boolean => !shown(s, port, names);

/** The strip's offer taken (D509): a pairs capture of the labels (or the list's own, when one has them) and a tile per value; no logger. */
export function offerParts(s: Parts, port: PortRef, labels: readonly string[]): Parts {
  const list = [...s.captures.list];
  const key = labels.join('\u0000');
  let c = list.find((x): x is PairsListCapture => x.kind === 'pairs' && !x.lines && x.values.map((v) => v.label ?? v.name).join('\u0000') === key);
  if (!c) {
    const taken = new Set(valuesOf(list).map((v) => v.name));
    c = { id: newCaptureId(list), kind: 'pairs', values: labels.map((l) => {
      const name = uniqueValueName(l, taken);
      taken.add(name);
      return name === l ? { name } : { name, label: l };
    }) };
    list.push(c);
  }
  const tiles = [...s.tiles.list];
  for (const v of c.values) {
    if (tiles.length >= MAX_TILES) break;
    // labelled as on the line (a value renamed to stay unique keeps its label)
    if (!tiles.some((t) => t.kind === 'value' && t.port === port.key && t.value === v.name)) tiles.push({ ...portTile({ name: v.name, unit: v.unit ?? '' }, port, tiles), label: v.label ?? v.name });
  }
  return { captures: { list }, loggers: s.loggers, tiles: { ...s.tiles, list: tiles } };
}

// --- loggers (D541) ------------------------------------------------------------------------------------------------------

/** A logger's draft with captures that join the list when it is saved. */
export interface DraftParts {
  entry: LoggerEntry;
  /** List captures made for it ("Log this value"), joined at save. */
  add?: readonly ListCapture[];
  /** Values whose tiles (of its port) come with it. */
  pin?: readonly string[];
}

/**
 * "Log this value" (D46, D150; V2a): a capture made of steps (V1a's suggestSteps; a regex from suggestRule when no
 * steps find it), the list's own when it has the same recipe, and a CSV logger of the port picking its value, with its
 * tile pinned. Null when the click is on no value.
 */
export function logValueDraft(s: Parts, pick: { text: string; start: number; end: number }, port: PortRef, colour: string): (DraftParts & { value: string }) | null {
  const list = s.captures.list;
  const taken = new Set(valuesOf(list).map((v) => v.name));
  const st = suggestSteps(pick.text, pick.start, pick.end);
  let c: ListCapture | null = null;
  if (st) {
    const same = list.find((x): x is StepsListCapture => x.kind === 'steps' && JSON.stringify(x.steps) === JSON.stringify(st.steps) && !x.mods?.length);
    c = same ?? { id: newCaptureId(list), kind: 'steps', steps: st.steps, name: uniqueValueName(st.name, taken), ...(st.unit ? { unit: st.unit } : {}) };
  } else {
    const r = suggestRule(pick.text, pick.start, pick.end);
    if (!r) return null;
    const name = uniqueValueName(r.name, taken);
    c = { id: newCaptureId(list), kind: 'regex', pattern: r.pattern, columns: [{ name, group: r.name, ...(r.unit ? { unit: r.unit } : {}) }] };
  }
  const value = captureValues(c)[0].name;
  const all = s.loggers.list;
  const entry: LoggerEntry = {
    id: newLoggerId(all), port: port.key, portName: port.name, spec: { name: uniqueName(all, value), format: 'csv', columns: ['time', value] },
    on: true, colour, dest: 'browser', values: [value],
  };
  return { entry, add: list.some((x) => x.id === c.id) ? [] : [c], pin: [value], value };
}

/** A draft's spec without its own captures (the rows typed in the editor, which join the list). */
function bare(spec: LoggerSpec): LoggerSpec {
  const { captures: _c, capture: _o, ...rest } = spec as LegacyLoggerSpec;
  return rest;
}

/**
 * A draft as it is saved (D562): its new captures in the list (the "Log this value" capture, then the regex and pairs
 * rows typed in the editor, joined as D506 joins an old logger's: a capture with the same recipe is the list's own, a
 * taken name gets the logger's name in front) and their values picked; a logger of the inline kind (D551) as it is.
 */
export function joinDraft(list: readonly ListCapture[], d: DraftParts): { list: ListCapture[]; entry: LoggerEntry } {
  let out = [...list];
  for (const c of d.add ?? []) if (!out.some((x) => x.id === c.id)) out.push(c);
  const e = { ...d.entry, spec: cleanSpec(d.entry.spec) };
  if (!e.values) return { list: out, entry: e };
  const rows = capturesOf(e.spec);
  if (rows.length === 0) return { list: out, entry: { ...e, spec: bare(e.spec) } };
  const m = migrate({ captures: out, loggers: [{ ...e, values: undefined, headers: undefined, spec: { name: e.spec.name, format: 'csv', captures: rows } }], tiles: [] });
  const j = m.loggers[0];
  if (!j?.values) return { list: out, entry: { ...e, spec: bare(e.spec) } };
  out = m.captures;
  const added = j.values.filter((v) => !e.values?.includes(v));
  const spec = bare(e.spec);
  if (spec.columns) spec.columns = [...spec.columns, ...added.filter((v) => !spec.columns?.includes(v))];
  const headers = { ...e.headers, ...j.headers };
  return { list: out, entry: { ...e, spec, values: [...e.values, ...added], ...(Object.keys(headers).length ? { headers } : {}) } };
}

/** The spec the editor's preview runs: a values logger's planned spec (with its new captures joined), else its own. */
export function draftSpec(list: readonly ListCapture[], d: DraftParts): LoggerSpec {
  const j = joinDraft(list, d);
  return j.entry.values ? plannedSpec(j.entry, j.list, compileSteps).spec : j.entry.spec;
}

/** The parts after a draft is saved: its captures joined, the entry put in (or replaced), its pinned tiles added. */
export function savedParts(s: Parts, d: DraftParts, entry: LoggerEntry, list: readonly LoggerEntry[]): Parts {
  const j = joinDraft(s.captures.list, { ...d, entry });
  const tiles = [...s.tiles.list];
  const port = { key: j.entry.port, name: j.entry.portName };
  const vm = valueMap(j.list);
  for (const name of d.pin ?? []) {
    const v = vm.get(name);
    if (!v || tiles.length >= MAX_TILES || tiles.some((t) => t.kind === 'value' && t.port === port.key && t.value === name)) continue;
    tiles.push(portTile(v, port, tiles));
  }
  // a logger kept with captures of its own is in the model at once, as at the next load (D506)
  const m = imported(j.list, list.map((x) => (x.id === entry.id ? j.entry : x)), tiles);
  return { captures: { list: m.captures }, loggers: { list: m.loggers }, tiles: { ...s.tiles, list: m.tiles } };
}

/** A tile of the logger's port and `value` toggled (the editor's pin, D166): the tiles after it. */
export function togglePin(tiles: readonly StripTileSpec[], port: PortRef, value: string, list: readonly ListCapture[]): StripTileSpec[] {
  const have = tiles.find((t) => t.kind === 'value' && t.port === port.key && t.value === value);
  if (have) return tiles.filter((t) => t !== have);
  const v = valueMap(list).get(value);
  return v && tiles.length < MAX_TILES ? [...tiles, portTile(v, port, tiles)] : [...tiles];
}

/** The logger whose editor "Edit the capture" opens for a tile (V3 brings the capture editor): one of its port picking the value, else any picking it. */
export function loggerOfTile(loggers: readonly LoggerEntry[], tile: PortTileSpec): LoggerEntry | null {
  const picks = loggers.filter((e) => e.values?.includes(tile.value));
  return picks.find((e) => e.port === tile.port) ?? picks[0] ?? null;
}

// --- deleting a capture (V2b, BL622, D574) --------------------------------------------------------------------------

/**
 * The parts after capture `id` is deleted (D574): the capture leaves the list, the tiles of its values go, and the
 * loggers that pick its values stop picking them (their columns and "on change" lose them, their own headers for them
 * go). A logger that would pick nothing else keeps its picks and waits, saying "Not started: no value … in the
 * captures" (D567), rather than turning into a logger of whole lines; a template that names a value makes it wait the
 * same way. `tiles` and `loggers` in `gone` say who was touched, for the question and the undo label. Null when the list
 * has no such capture.
 */
export function deleteCapture(s: Parts, id: string): (Parts & { gone: { tiles: string[]; loggers: string[] } }) | null {
  const c = s.captures.list.find((x) => x.id === id);
  if (!c) return null;
  const values = new Set(captureValues(c).map((v) => v.name));
  const tiles = s.tiles.list.filter((t) => !(t.kind === 'value' && values.has(t.value)));
  const gone = { tiles: s.tiles.list.filter((t) => !tiles.includes(t)).map((t) => t.id), loggers: [] as string[] };
  const loggers = s.loggers.list.map((e) => {
    if (!e.values?.some((v) => values.has(v))) return e;
    gone.loggers.push(e.id);
    const keep = e.values.filter((v) => !values.has(v));
    if (keep.length === 0) return e;
    const spec: LoggerSpec = { ...e.spec };
    if (spec.columns) spec.columns = spec.columns.filter((n) => !values.has(n));
    const oc = spec.throttle?.onChange;
    if (spec.throttle && Array.isArray(oc)) spec.throttle = { ...spec.throttle, onChange: (oc as readonly string[]).filter((n) => !values.has(n)) };
    const { headers: h, ...rest } = e;
    const headers = h ? Object.fromEntries(Object.entries(h).filter(([k]) => !values.has(k))) : {};
    return { ...rest, spec, values: keep, ...(Object.keys(headers).length > 0 ? { headers } : {}) };
  });
  return { captures: { list: s.captures.list.filter((x) => x !== c) }, loggers: { list: loggers }, tiles: { ...s.tiles, list: tiles }, gone };
}
