// The worker's plan from V1b's model (D501, D550): each logger's picked values become its spec's inline captures
// (steps compiled to one regex, regexes and pairs as they are, only the columns it picks, each named by its header),
// its columns, template and throttle's columns named as the engine names them; and one hidden watch per port that has
// value tiles (`save: false`) holding only the captures those tiles need. The result is today's LoggerEntry list, so
// `planLoggers` (loggers.ts) places it unchanged and the worker, the journal and the file formats keep their paths.
// A logger picking a value the list no longer has is left out (`blocked`) rather than write something else.
// Framework-free; the steps' compiler is passed in (stepsCompile.ts `compileSteps`) so the page chooses where it loads.

import type { CaptureSpec, RegexCaptureSpec, ValuesCaptureSpec } from '../../logging/capture';
import type { LegacyLoggerSpec, LoggerSpec } from '../../logging/logger';
import type { StepCapture } from '../../logging/steps';
import { parseTemplate, TEMPLATE_FIELDS, writeTemplate } from '../../logging/template';
import { captureValues, regexColumns, valueMap, watchId, watchName, type ListCapture } from './captureList';
import type { LoggerEntry } from './loggers';
import type { StripTileSpec } from './tiles';

export type CompileSteps = (c: StepCapture) => RegexCaptureSpec;

/** A logger's columns besides its values (the engine's special columns). */
export const ROW_FIELDS: readonly string[] = ['time', 'deviceTime', 'source', 'line'];

/** A value picked and the name its column has in the engine (its header). */
export interface PickedValue {
  value: string;
  header: string;
}

function engineCapture(c: ListCapture, picks: readonly { index: number; header: string }[], compile: CompileSteps): CaptureSpec {
  if (c.kind === 'steps') {
    const spec = compile(c);
    const h = picks[0].header;
    return h === c.name ? spec : { ...spec, columns: (spec.columns ?? []).map((col) => ({ ...col, name: h })) };
  }
  if (c.kind === 'pairs') {
    const vs = picks.map((p) => ({ v: c.values[p.index], header: p.header, label: c.values[p.index].label ?? c.values[p.index].name }));
    const out: ValuesCaptureSpec = { kind: 'values', names: vs.map((x) => x.label) };
    if (vs.some((x) => x.header !== x.label)) out.as = vs.map((x) => x.header);
    if (vs.some((x) => x.v.unit)) out.units = vs.map((x) => x.v.unit ?? '');
    const mods = vs.filter((x) => x.v.mods && x.v.mods.length > 0).map((x) => ({ name: x.header, mods: x.v.mods ?? [] }));
    if (mods.length > 0) out.mods = mods;
    if (c.lines) out.lines = c.lines;
    return out;
  }
  const all = regexColumns(c.pattern, c.columns);
  const base: RegexCaptureSpec = { kind: 'regex', pattern: c.pattern };
  if (c.caseSensitive === false) base.caseSensitive = false;
  if (c.deviceTime) base.deviceTime = c.deviceTime;
  if (c.lines) base.lines = c.lines;
  // every column in its own order under its own name: the capture as it is kept (an old logger's, byte for byte)
  if (picks.length === all.length && picks.every((p, i) => p.index === i && p.header === all[i].name)) return c.columns ? { ...base, columns: c.columns } : base;
  return { ...base, columns: picks.map((p) => ({ ...all[p.index], name: p.header })) };
}

/**
 * The engine's captures for `picks`: one per capture of the list, in the order of its first pick, with the picked
 * columns in pick order; `missing` holds values the list does not have.
 */
export function pickCaptures(list: readonly ListCapture[], picks: readonly PickedValue[], compile: CompileSteps): { captures: CaptureSpec[]; missing: string[] } {
  const vm = valueMap(list);
  const groups = new Map<string, { capture: ListCapture; picks: { index: number; header: string }[] }>();
  const missing: string[] = [];
  for (const p of picks) {
    const v = vm.get(p.value);
    if (!v) {
      missing.push(p.value);
      continue;
    }
    let g = groups.get(v.captureId);
    if (!g) groups.set(v.captureId, (g = { capture: list.find((c) => c.id === v.captureId) as ListCapture, picks: [] }));
    if (!g.picks.some((q) => q.index === v.index)) g.picks.push({ index: v.index, header: p.header });
  }
  return { captures: [...groups.values()].map((g) => engineCapture(g.capture, g.picks, compile)), missing };
}

/** A column's header in a logger: its own (D547), else the value's name. */
export const headerOf = (e: Pick<LoggerEntry, 'headers'>, value: string): string => e.headers?.[value] ?? value;

/**
 * The engine's spec of a logger that picks values (D501): its captures from the list, its columns, template and
 * throttle's columns by the engine's column names. `missing`: values (or names in its columns or template) it cannot
 * have; the spec is then not to be placed.
 */
export function plannedSpec(e: LoggerEntry, list: readonly ListCapture[], compile: CompileSteps): { spec: LoggerSpec; missing: string[] } {
  const values = e.values ?? [];
  const { captures, missing } = pickCaptures(list, values.map((v) => ({ value: v, header: headerOf(e, v) })), compile);
  const { capture: _one, captures: _many, ...rest } = e.spec as LegacyLoggerSpec;
  const spec: LoggerSpec = { ...rest };
  if (captures.length > 0) spec.captures = captures;
  const picked = new Set(values);
  const col = (n: string, fields: readonly string[]): string | null => (picked.has(n) ? headerOf(e, n) : fields.includes(n) ? n : null);
  // W5 (D692): a template may name a value by the logger's own header as well (it is the engine's column name then)
  const headed = new Set(values.filter((v) => e.headers?.[v] !== undefined).map((v) => headerOf(e, v)));
  if (spec.columns) {
    spec.columns = spec.columns.map((n) => {
      const c = col(n, ROW_FIELDS);
      if (c === null) missing.push(n);
      return c ?? n;
    });
  }
  if (spec.template !== undefined) {
    const t = parseTemplate(spec.template);
    if (!t.parts) missing.push(spec.template);
    else {
      spec.template = writeTemplate(t.parts.map((p) => {
        if (typeof p === 'string') return p;
        const c = col(p.name, TEMPLATE_FIELDS) ?? (headed.has(p.name) ? p.name : null);
        if (c === null) missing.push(p.name);
        return { name: c ?? p.name };
      }));
    }
  }
  const oc = spec.throttle?.onChange;
  if (spec.throttle && Array.isArray(oc)) spec.throttle = { ...spec.throttle, onChange: (oc as readonly string[]).filter((n) => picked.has(n)).map((n) => headerOf(e, n)) };
  return { spec, missing };
}

export interface CapturePlan {
  /** For `planLoggers`: the loggers in the engine's form (those from before V1b as they are), then the watches. */
  entries: LoggerEntry[];
  /** Loggers left out, with the values (or names) they lack. */
  blocked: { id: string; missing: string[] }[];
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
  const entries: LoggerEntry[] = [];
  const blocked: { id: string; missing: string[] }[] = [];
  for (const e of loggers) {
    if (!e.values) {
      entries.push(e);
      continue;
    }
    const r = plannedSpec(e, list, compile);
    if (r.missing.length > 0) {
      blocked.push({ id: e.id, missing: r.missing });
      continue;
    }
    const { values: _v, headers: _h, ...rest } = e;
    entries.push({ ...rest, spec: r.spec });
  }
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
