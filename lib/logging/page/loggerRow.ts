// V4 (R29, R32, D504, D505; feedback-2.md "What a logger writes"; D600–D609): the logger editor's "Values and row" as
// data. What one row holds: CSV and JSON columns as chips in order (the time, the device time, the port, the whole
// line, each picked value) with their header names; a text log's whole line or template, with names put in at the
// caret; and "when a row is written" as one choice in words over the spec's `when`, throttle `every` and `keepLast`,
// old specs' combinations included. The engine's spec stays what it was (columns name values and fields; headers are
// LoggerEntry.headers, D547), so an old logger nobody edits writes the same bytes. Framework-free.

import type { LoggerSpec } from '../logger';
import { escapeTemplate, parseTemplate, templateNames, TEMPLATE_FIELDS } from '../template';
import { captureValues, valueMap, type ListCapture } from './captureList';
import { ROW_FIELDS } from './capturePlan';
import type { LoggerEntry } from './loggers';
/** The engine's header of each field column (logger.ts HEADER). */
export const FIELD_HEADER: Readonly<Record<string, string>> = { time: 'time', deviceTime: 'device_time', source: 'source', line: 'line' };

// --- the values a logger picks --------------------------------------------------------------------------------------

/**
 * The entry with `names` picked (on) or not (off), V2a's tick (D562) with V4's row: a logger with columns of its own
 * gains a picked value at their end and loses an unpicked one there, in "only when changed" and in its headers.
 */
export function pickValues<E extends Pick<LoggerEntry, 'values' | 'headers' | 'spec'>>(e: E, names: readonly string[], on = true): E {
  const vs = e.values ?? [];
  const values = on ? [...vs, ...names.filter((n, i) => !vs.includes(n) && names.indexOf(n) === i)] : vs.filter((v) => !names.includes(v));
  let spec = e.spec;
  const cols = spec.columns;
  if (cols) spec = { ...spec, columns: on ? [...cols, ...names.filter((n) => !cols.includes(n) && values.includes(n))] : cols.filter((c) => !names.includes(c)) };
  const oc = spec.throttle?.onChange;
  if (!on && Array.isArray(oc)) {
    const left = (oc as readonly string[]).filter((n) => !names.includes(n));
    spec = { ...spec, throttle: { ...spec.throttle, onChange: left.length > 0 ? left : undefined } };
  }
  const out: E = { ...e, values, spec };
  if (!on && e.headers) {
    const hs = { ...e.headers };
    for (const n of names) delete hs[n];
    if (Object.keys(hs).length > 0) out.headers = hs;
    else delete out.headers;
  }
  return out;
}

/**
 * V4 (D601): a logger's draft that waits for a capture ("New capture…": `waitFor`, the list's ids then) once the list has one
 * more: its values are picked and the draft waits no longer. The same draft while there is none.
 */
export function pickAwaited<D extends { entry: LoggerEntry; waitFor?: readonly string[] }>(draft: D, captures: readonly ListCapture[]): D {
  const { waitFor, ...rest } = draft;
  const fresh = waitFor ? captures.filter((c) => !waitFor.includes(c.id)) : [];
  if (fresh.length === 0) return draft;
  return { ...rest, entry: pickValues(draft.entry, fresh.flatMap((c) => captureValues(c).map((v) => v.name))) } as D;
}

// --- the columns (CSV and JSON) ---------------------------------------------------------------------------------------

/**
 * The names a logger's row can hold besides the fields: a values logger's picked values (in the order the engine
 * makes their captures' columns: captures by their first pick, each capture's picks in pick order, as capturePlan.ts
 * `pickCaptures`), or an inline logger's capture columns (`inline`).
 */
export function rowValues(values: readonly string[] | undefined, list: readonly ListCapture[], inline: readonly string[] = []): string[] {
  if (!values) return [...inline];
  const vm = valueMap(list);
  const groups = new Map<string, string[]>();
  const lost: string[] = [];
  for (const v of values) {
    const info = vm.get(v);
    if (!info) {
      lost.push(v);
      continue;
    }
    const g = groups.get(info.captureId);
    if (g) g.push(v);
    else groups.set(info.captureId, [v]);
  }
  return [...[...groups.values()].flat(), ...lost];
}

/**
 * The columns a CSV or JSON logger writes, by value and field names: its own `columns`, else the engine's default
 * (logger.ts `resolveColumns`): the time, the port when the rule listens to several, then the values (or the line
 * when it has none). `names`: rowValues' result.
 */
export function rowColumns(spec: LoggerSpec, names: readonly string[]): string[] {
  if (spec.columns && spec.columns.length > 0) return [...spec.columns];
  const sources = spec.rule?.sources;
  return ['time', ...(sources && sources.length > 1 ? ['source'] : []), ...(names.length > 0 ? names : ['line'])];
}

/** The spec with its columns set (the chips' order). */
export const withColumns = (spec: LoggerSpec, columns: readonly string[]): LoggerSpec => ({ ...spec, columns: [...columns] });

/** `cols` with the column at `at` moved by `by` places (kept inside the list). */
export function moveColumn(cols: readonly string[], at: number, by: number): string[] {
  const to = Math.max(0, Math.min(cols.length - 1, at + by));
  if (at < 0 || at >= cols.length || to === at) return [...cols];
  const out = [...cols];
  const [one] = out.splice(at, 1);
  out.splice(to, 0, one);
  return out;
}

/** What the "+" menu offers: the fields and the names not in the row yet, fields first. */
export function columnChoices(cols: readonly string[], names: readonly string[]): string[] {
  return [...ROW_FIELDS, ...names].filter((n, i, a) => !cols.includes(n) && a.indexOf(n) === i);
}

/**
 * A column's header as the file writes it (before CSV adds a unit): a field's fixed header, a picked value's own
 * header (D547) or its name.
 */
export function columnHeader(e: Pick<LoggerEntry, 'headers' | 'values'>, name: string): string {
  if (Object.hasOwn(FIELD_HEADER, name)) return FIELD_HEADER[name];
  return e.values ? e.headers?.[name] ?? name : name;
}

/** The entry with the header of value `name` set (its own name again removes the entry's header). */
export function withHeader<E extends Pick<LoggerEntry, 'headers'>>(e: E, name: string, header: string): E {
  const hs = { ...e.headers };
  if (header === name) delete hs[name];
  else hs[name] = header;
  const out = { ...e };
  if (Object.keys(hs).length > 0) out.headers = hs;
  else delete out.headers;
  return out;
}

/** The headers two or more columns share (they are written as one column, D547's shared name). */
export function sharedHeaders(e: Pick<LoggerEntry, 'headers' | 'values'>, cols: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const c of cols) {
    const h = columnHeader(e, c);
    if (seen.has(h) && !out.includes(h)) out.push(h);
    seen.add(h);
  }
  return out;
}

// --- the text row ------------------------------------------------------------------------------------------------------

/** A template's place-holder for a name (a field or a value): `{name}`. */
export const templateChip = (name: string): string => `{${name}}`;

/**
 * The template after `{name}` is put in at the caret (`start`…`end` replaced, as a typed text would be), and where
 * the caret goes (after it).
 */
export function insertAtCaret(text: string, start: number, end: number, name: string): { text: string; caret: number } {
  const a = Math.max(0, Math.min(text.length, Math.min(start, end)));
  const b = Math.max(a, Math.min(text.length, Math.max(start, end)));
  const chip = templateChip(name);
  return { text: text.slice(0, a) + chip + text.slice(b), caret: a + chip.length };
}

/** A first template for a logger: the time, then each value (or the line when it picks none), a space apart. */
export function seedTemplate(names: readonly string[]): string {
  return ['{time}', ...(names.length > 0 ? names.map(templateChip) : ['{line}'])].join('  ');
}

/** The names a template's "+" menu offers: the fields, then the logger's values. */
export const templateChoices = (names: readonly string[]): string[] => [...TEMPLATE_FIELDS, ...names.filter((n) => !TEMPLATE_FIELDS.includes(n))];

/** The names of a template that are neither a field nor one of `names` (none when it does not parse). */
export function unknownNames(template: string, names: readonly string[], headers: Readonly<Record<string, string>> = {}): string[] {
  const t = parseTemplate(template);
  // W5 (D692): a value may be named by the logger's own header too
  const own = Object.entries(headers).filter(([v]) => names.includes(v)).map(([, h]) => h);
  return t.parts ? templateNames(t.parts).filter((n) => !TEMPLATE_FIELDS.includes(n) && !names.includes(n) && !own.includes(n)) : [];
}

/** The spec writing the whole line (no template) or `template`. */
export function withTemplate(spec: LoggerSpec, template: string | undefined): LoggerSpec {
  const { template: _t, ...rest } = spec;
  return template === undefined ? rest : { ...rest, template };
}

export { escapeTemplate };

// --- when a row is written ------------------------------------------------------------------------------------------

/**
 * D602: the choices of "When a row is written". The first four are offered to every logger that picks values:
 * `any` for each line that gives any of its values (the others empty; today's default), `keep` the same with the
 * others' latest values (D362's "Keep the last value"), `all` only when a line gives all of them (`when: 'all'`),
 * `latest` at most every N seconds with the latest values (throttle `every` with `keepLast`, D544). `every` (every N
 * seconds, only that line's values) and `allEvery` (all of them, at most every N seconds) are what older specs may
 * hold: offered only while the spec has them, so such a logger shows and works as it did. A logger of whole lines has
 * `any` and `latest` (at most one line every N seconds).
 */
export type WhenKind = 'any' | 'keep' | 'all' | 'latest' | 'every' | 'allEvery';

export interface WhenChoice {
  kind: WhenKind;
  /** Seconds, for the kinds with a time. */
  every?: number;
}

export const WHEN_TIMED: readonly WhenKind[] = ['latest', 'every', 'allEvery'];
/** The seconds a timed choice starts with when the spec had none (feedback-2.md F4's "every 5 s"). */
export const WHEN_SECONDS = 5;

/** The choice a spec's `when`, throttle `every` and `keepLast` make (`hasValues`: the logger picks values). */
export function whenOf(spec: LoggerSpec, hasValues: boolean): WhenChoice {
  const every = spec.throttle?.every ?? 0;
  const timed = every > 0;
  if (!hasValues) return timed ? { kind: 'latest', every } : { kind: 'any' };
  if (spec.when === 'all') return timed ? { kind: 'allEvery', every } : { kind: 'all' };
  if (timed) return spec.keepLast ? { kind: 'latest', every } : { kind: 'every', every };
  return spec.keepLast ? { kind: 'keep' } : { kind: 'any' };
}

/** The kinds the select offers: the four (or two) choices, and the spec's own when it is one of the older ones. */
export function whenChoices(current: WhenKind, hasValues: boolean): WhenKind[] {
  const base: WhenKind[] = hasValues ? ['any', 'keep', 'all', 'latest'] : ['any', 'latest'];
  return base.includes(current) ? base : [...base, current];
}

/**
 * The spec with choice `c` (D602): `when`, `keepLast` and throttle `every` set as the choice says; the throttle's other
 * conditions ("only when changed", every nth line) stay; a timed choice without seconds keeps the spec's, else 5.
 */
export function withWhen(spec: LoggerSpec, c: WhenChoice): LoggerSpec {
  const { when: _w, keepLast: _k, throttle, ...rest } = spec;
  const out: LoggerSpec = { ...rest };
  if (c.kind === 'all' || c.kind === 'allEvery') out.when = 'all';
  if (c.kind === 'keep' || c.kind === 'latest') out.keepLast = true;
  const { every: had, ...th } = throttle ?? {};
  const timed = WHEN_TIMED.includes(c.kind);
  const every = timed ? (c.every !== undefined && c.every > 0 ? c.every : had && had > 0 ? had : WHEN_SECONDS) : undefined;
  const next = every !== undefined ? { ...th, every } : th;
  if (Object.keys(next).length > 0) out.throttle = next;
  return out;
}

/** The kind a select's value names (an unknown one is `any`). */
export const whenKind = (v: string): WhenKind => (['any', 'keep', 'all', 'latest', 'every', 'allEvery'] as const).find((k) => k === v) ?? 'any';
