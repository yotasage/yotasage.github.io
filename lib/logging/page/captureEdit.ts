// The logger editor's edits of a spec's captures (U2b, R19, D401; shared since L9a): a regex capture's new pattern or
// unit, the list of captures with the CSV columns that follow from it, each capture's columns as the engine makes them,
// and which capture a trial's `where` names. Loaded with the editor only. Framework-free (Node tests in
// lib/serial/page/captureEdit.test.ts).

import { createCapture, regexGroups, type CaptureSpec, type ColumnSpec, type RegexCaptureSpec } from '../capture';
import type { LoggerSpec } from '../logger';

/** The capture index a trial's `where` names (`capture` 0, `capture.2` 2), or -1. */
export const captureAt = (where: string): number => (where === 'capture' ? 0 : where.startsWith('capture.') ? Number(where.slice(8)) : -1);

/** The CSV columns that are not captures (kept in their order when the captures change). */
const FIXED = new Set(['time', 'deviceTime', 'source', 'line']);

/** The named groups of a pattern, or null when it does not parse yet. */
function groupsOf(pattern: string): (string | null)[] | null {
  try {
    new RegExp(pattern); // only made, never run: a pattern that does not parse keeps the columns it had
    return regexGroups(pattern);
  } catch {
    return null;
  }
}

/** The columns a regex capture has without `columns` (as RegexCapture makes them). */
function defaultCols(g: readonly (string | null)[]): ColumnSpec[] {
  const out: ColumnSpec[] = [];
  for (let i = 1; i < g.length; i++) if (g[i] !== null && g[i] !== 'devtime') out.push({ name: g[i] as string });
  if (out.length === 0) for (let i = 1; i < g.length; i++) if (g[i] !== 'devtime') out.push({ name: `g${i}`, group: i });
  if (out.length === 0) out.push({ name: 'match', group: 0 });
  return out;
}

const tidy = (cols: ColumnSpec[], g: readonly (string | null)[]): ColumnSpec[] | undefined =>
  cols.length === 0 || JSON.stringify(cols) === JSON.stringify(defaultCols(g)) ? undefined : cols;

/**
 * A regex capture with a new pattern (D401): without `columns` the columns follow the groups by themselves; with
 * them (units, or a mapping a link or session brought), each column whose group is still there is kept as it is and a
 * new named group is added, so editing the pattern never drops a unit or a mapping that still applies.
 */
export function withPattern(c: RegexCaptureSpec, pattern: string): RegexCaptureSpec {
  const { columns: old, ...rest } = c;
  const out: RegexCaptureSpec = { ...rest, pattern };
  const g = groupsOf(pattern);
  if (!old?.length) return out;
  if (!g) return { ...out, columns: old };
  const keep = old.filter((x) => {
    const gr = x.group ?? x.name;
    return typeof gr === 'number' ? gr < g.length : g.includes(gr);
  });
  for (const d of defaultCols(g)) if (d.group === undefined && !keep.some((x) => x.name === d.name || x.group === d.name)) keep.push(d);
  const cols = tidy(keep, g);
  return cols ? { ...out, columns: cols } : out;
}

/** A regex capture with column `name`'s unit set ('' removes it). */
export function withUnit(c: RegexCaptureSpec, name: string, unit: string): RegexCaptureSpec {
  const g = groupsOf(c.pattern) ?? [null];
  const base = c.columns?.length ? c.columns : defaultCols(g);
  const cols = base.map((x) => {
    if (x.name !== name) return x;
    const { unit: _u, ...y } = x;
    return unit ? { ...y, unit } : y;
  });
  const { columns: _c, ...rest } = c;
  const t = tidy(cols, g);
  return t ? { ...rest, columns: t } : rest;
}

/** A capture's columns as the engine makes them (none while its regex does not parse or is empty). */
export function colsOf(c: CaptureSpec): { name: string; unit: string }[] {
  if (c.kind === 'regex' && !c.pattern) return [];
  try {
    return createCapture(c).columns.map((x) => ({ name: x.name, unit: x.unit }));
  } catch {
    return [];
  }
}

/**
 * The spec with new captures (D401): `captures` replaces the old single `capture`; the CSV columns are the fixed
 * columns the spec had (time by default) and then every capture's columns, a shared name once (D363). A values capture
 * without names learns them from its first line, so then the columns are left to the engine.
 */
export function withCaptures(spec: LoggerSpec, caps: readonly CaptureSpec[]): LoggerSpec {
  const { captures: _c, columns: oldCols, ...rest } = spec as LoggerSpec & { capture?: CaptureSpec };
  delete (rest as { capture?: CaptureSpec }).capture;
  // the editor's one empty row is no capture (D404), so a logger left as it was stays unchanged
  if (caps.length === 0 || (caps.length === 1 && caps[0].kind === 'regex' && caps[0].pattern === '' && !caps[0].columns)) return rest;
  const lead = oldCols ? oldCols.filter((x) => FIXED.has(x)) : ['time'];
  const names: string[] = [];
  for (const c of caps) for (const col of colsOf(c)) if (!names.includes(col.name)) names.push(col.name);
  const unnamed = caps.some((c) => c.kind === 'values' && !c.names?.length);
  if (unnamed) return lead.length === 1 && lead[0] === 'time' ? { ...rest, captures: caps } : { ...rest, captures: caps, ...(oldCols ? { columns: oldCols } : {}) };
  return { ...rest, captures: caps, ...(names.length > 0 ? { columns: [...(lead.length ? lead : ['time']), ...names] } : {}) };
}
