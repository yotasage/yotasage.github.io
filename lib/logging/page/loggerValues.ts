// A logger's V1b parts from outside (D541, D542, D543, D547): the values it picks, its own headers, its text template
// and "all of them", checked in loggerCheck.ts's style (checkLoggerSpec reads the rest of the spec and drops these, so
// the kept form's readers before V1b are unchanged); and the kept list read and written with them, in place of
// loggers.ts's readLoggers/writeLoggers. A tool that keeps some names for itself says which (`Refuse`; the serial
// monitor's: lib/serial/page/modelRead.ts, the Log hub's D125). Framework-free.

import type { LoggerSpec } from '../logger';
import { nameProblem } from '../steps';
import { MAX_TEMPLATE, parseTemplate, TEMPLATE_FIELDS, templateNames } from '../template';
import { regexColumns } from './captureList';
import { ROW_FIELDS } from './capturePlan';
import { MAX_COLUMNS, MAX_LOGGERS, type Checked } from './loggerCheck';
import { readLoggers, type LoggerEntry } from './loggers';

/** Names a header must not have: the engine's own columns and the template's fields (D547). */
export const HEADER_TAKEN: ReadonlySet<string> = new Set([...ROW_FIELDS, 'port']);
// eslint-disable-next-line no-control-regex
const HEADER_BAD = /[{}\u0000-\u001f]/;
export const headerProblem = (h: string): boolean => h === '' || h.length > 64 || HEADER_TAKEN.has(h) || HEADER_BAD.test(h);

/** Why a tool does not take a logger of this name (the reason in words), or null when it does. */
export type Refuse = (name: string) => string | null;

/** What a logger entry adds to the spec checkLoggerSpec reads. */
export interface LoggerValues {
  values?: string[];
  headers?: Record<string, string>;
  template?: string;
  when?: 'all';
}

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);

/** An inline spec's column names (a logger from before V1b), for its template. */
function inlineColumns(spec: LoggerSpec): string[] {
  const out: string[] = [];
  for (const c of spec.captures ?? []) {
    if (c.kind === 'regex') for (const col of regexColumns(c.pattern, c.columns)) out.push(col.name);
    else out.push(...(c.as ?? c.names ?? []));
  }
  return out;
}

/**
 * A logger's V1b parts (`x` the entry from outside, `spec` its checked spec): values (unique value names, and in
 * `names` when the list is given), headers (of picked values; not a logger's own column or field, no braces), the
 * template (text logs only; every name a picked value or a field) and `when`. A logger that picks values has no
 * captures of its own, and its columns name picked values or fields. Its name is not one the tool refuses.
 */
export function checkEntryParts(x: unknown, spec: LoggerSpec, names?: ReadonlySet<string>, refuse?: Refuse): Checked<LoggerValues> {
  const no = (detail: string, code: 'shape' | 'unknown' | 'duplicate' | 'limit' = 'shape'): Checked<LoggerValues> => ({ problem: { code, detail } });
  if (!isObj(x)) return no('The logger is not one.');
  const refused = refuse?.(spec.name);
  if (refused) return no(refused);
  const out: LoggerValues = {};
  const sx = isObj(x.spec) ? x.spec : {};
  if (x.values !== undefined) {
    if (!Array.isArray(x.values) || x.values.length > MAX_COLUMNS) return no(`A logger picks at most ${MAX_COLUMNS} values.`, 'limit');
    const vs: string[] = [];
    for (const v of x.values) {
      if (nameProblem(v)) return no(`“${String(v).slice(0, 40)}” is not a value name.`);
      if (vs.includes(v as string)) return no(`The value “${v}” is picked twice.`, 'duplicate');
      if (names && !names.has(v as string)) return no(`There is no value “${v}” in the captures.`, 'unknown');
      vs.push(v as string);
    }
    if (sx.captures !== undefined || sx.capture !== undefined) return no('A logger picks values or has captures of its own, not both.');
    out.values = vs;
    if (x.headers !== undefined) {
      if (!isObj(x.headers)) return no('The headers are not a list of names.');
      const hs: Record<string, string> = {};
      for (const [k, h] of Object.entries(x.headers)) {
        if (!vs.includes(k)) return no(`The header of “${k.slice(0, 40)}”, which the logger does not pick.`, 'unknown');
        if (typeof h !== 'string' || headerProblem(h)) return no(`The header “${String(h).slice(0, 40)}” is not one.`);
        if (h !== k) hs[k] = h;
      }
      if (Object.keys(hs).length > 0) out.headers = hs;
    }
    for (const c of spec.columns ?? []) if (!vs.includes(c) && !ROW_FIELDS.includes(c)) return no(`The column “${c.slice(0, 40)}” is neither a picked value nor the time, device time, port or line.`, 'unknown');
  } else if (x.headers !== undefined) return no('Headers without values.');
  if (sx.template !== undefined) {
    if (spec.format !== 'text') return no('A template is for text logs only.');
    if (typeof sx.template !== 'string' || sx.template.length > MAX_TEMPLATE) return no(`The template is longer than ${MAX_TEMPLATE} characters.`, 'limit');
    const t = parseTemplate(sx.template);
    if (!t.parts) return no(t.error);
    // W5 (D692): a picked value by its name or by the logger's own header
    const allowed = [...(out.values ?? inlineColumns(spec)), ...Object.values(out.headers ?? {})];
    const bad = templateNames(t.parts).find((n) => !allowed.includes(n) && !TEMPLATE_FIELDS.includes(n));
    if (bad !== undefined) return no(`The template names “${bad.slice(0, 40)}”, which is neither a picked value nor the time, port, line or device time.`, 'unknown');
    out.template = sx.template;
  }
  if (sx.when !== undefined && sx.when !== 'any') {
    if (sx.when !== 'all') return no('“When a row is written” is not one of any or all.');
    out.when = 'all';
  }
  return { value: out };
}

/**
 * The kept list with V1b's parts (D541): each entry as readLoggers reads it, plus its values, headers,
 * template and `when`; an entry whose parts are refused is left out, as readLoggers leaves out a bad spec. `names`:
 * the list's value names, when known (else the plan reports a value the list lacks).
 */
export function readEntries(raw: string | null | undefined, names?: ReadonlySet<string>, refuse?: Refuse): LoggerEntry[] {
  const base = readLoggers(raw);
  if (base.length === 0) return base;
  const rawList = (JSON.parse(raw as string) as { list: unknown[] }).list;
  const byId = new Map<string, unknown>();
  for (const e of rawList) if (isObj(e) && typeof e.id === 'string' && !byId.has(e.id)) byId.set(e.id, e);
  const out: LoggerEntry[] = [];
  for (const e of base) {
    const c = checkEntryParts(byId.get(e.id), e.spec, names, refuse);
    if (!c.value) continue;
    const { values, headers, template, when } = c.value;
    const spec: LoggerSpec = { ...e.spec };
    if (template !== undefined) spec.template = template;
    if (when) spec.when = when;
    const r: LoggerEntry = { ...e, spec };
    if (values) r.values = values;
    if (headers) r.headers = headers;
    out.push(r);
  }
  return out;
}

/** The kept form of the list with V1b's parts (readEntries reads it; readLoggers reads all but those parts). */
export function writeLoggerEntries(list: readonly LoggerEntry[]): string {
  return JSON.stringify({
    v: 1,
    list: list.slice(0, MAX_LOGGERS).map(({ id, port, portName, spec, on, colour, dest, values, headers }) => {
      const { history: _h, ...kept } = spec;
      return { id, port, portName, spec: kept, on, colour, dest, ...(values ? { values } : {}), ...(headers ? { headers } : {}) };
    }),
  });
}
