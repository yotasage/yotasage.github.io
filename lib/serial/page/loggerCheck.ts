// A logger's setup read from outside (a session file, a link: S5p, D106): every field of LoggerSpec checked and
// rebuilt from known parts only (unknown fields dropped, numbers bounded), the regexes compiled with the engine's own
// checks (patternError, captureError). A spec that passes can still run away on a line (D45): the page tries its
// regexes on the preview lines in the throwaway worker with the 1 s limit before it runs. Framework-free.

import type { LoggerSpec } from '../../logging/logger';
import { captureError, capturesError, type CaptureSpec, type ColumnSpec, type DeviceTimeFormat } from '../../logging/capture';
import { patternError, type PatternSpec, type RuleStep } from '../../logging/rule';
import type { StartSpec, StopSpec } from '../../logging/gate';
import type { LogFormat, TimeKind } from '../../logging/format';

export const MAX_LOGGERS = 32;
export const MAX_PATTERN = 1024;
export const MAX_STEPS = 32;
export const MAX_COLUMNS = 64;
/** Captures of one logger (U2a, R19, D365). */
export const MAX_CAPTURES = 16;
export const MAX_LOGGER_NAME = 64;

/** Why a part was left out (the page words it). */
export type ProblemCode = 'shape' | 'regex' | 'duplicate' | 'limit' | 'unknown';

export type Checked<T> = { value: T; problem?: undefined } | { value?: undefined; problem: { code: ProblemCode; detail?: string } };

const FORMATS: readonly LogFormat[] = ['raw', 'text', 'csv', 'json'];
const TIMES: readonly TimeKind[] = ['iso', 'utc', 'since', 'unix', 'none'];
const DEV_TIMES: readonly DeviceTimeFormat[] = ['seconds', 'ms', 'hms'];
const DELIMS = [',', ';', '\t', '|'];

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const num = (v: unknown, lo: number, hi: number): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : undefined;
const int = (v: unknown, lo: number, hi: number): number | undefined => (Number.isInteger(v) ? num(v, lo, hi) : undefined);
const text = (v: unknown, max: number): string | undefined => (typeof v === 'string' && v.length <= max ? v : undefined);

class Bad extends Error {
  constructor(readonly code: ProblemCode, readonly detail?: string) {
    super(detail ?? code);
  }
}

function pattern(x: unknown): PatternSpec {
  if (!isObj(x)) throw new Bad('shape', 'pattern');
  const t = text(x.text, MAX_PATTERN);
  if (t === undefined || t === '') throw new Bad('shape', 'pattern');
  const p: PatternSpec = { text: t };
  if (x.regex === true) p.regex = true;
  if (x.caseSensitive === false) p.caseSensitive = false;
  const err = patternError(p);
  if (err) throw new Bad('regex', err);
  return p;
}

/** Include and exclude steps from outside, rebuilt (a rule's, or a capture's own lines, BL666); throws when refused. */
export function ruleSteps(x: unknown): RuleStep[] {
  if (!Array.isArray(x) || x.length > MAX_STEPS) throw new Bad('shape', 'rule');
  return x.map((s) => {
    if (!isObj(s) || (s.kind !== 'include' && s.kind !== 'exclude')) throw new Bad('shape', 'rule');
    return { kind: s.kind, ...pattern(s) };
  });
}

function gate(x: unknown, start: boolean): StartSpec | StopSpec | undefined {
  if (x === undefined) return undefined;
  if (!isObj(x)) throw new Bad('shape', start ? 'start' : 'stop');
  switch (x.kind) {
    case 'now':
      if (start) return { kind: 'now' };
      break;
    case 'manual':
      return { kind: 'manual' };
    case 'at': {
      const wall = num(x.wall, 0, 8.64e15);
      if (wall !== undefined) return { kind: 'at', wall };
      break;
    }
    case 'after': {
      const seconds = num(x.seconds, 0, 3.2e8);
      if (seconds !== undefined) return { kind: 'after', seconds };
      break;
    }
    case 'lines': {
      const count = int(x.count, 0, Number.MAX_SAFE_INTEGER);
      if (count !== undefined) return { kind: 'lines', count };
      break;
    }
    case 'pattern': {
      const g: { kind: 'pattern'; pattern: PatternSpec; include?: boolean } = { kind: 'pattern', pattern: pattern(x.pattern) };
      if (x.include === false) g.include = false;
      return g;
    }
  }
  throw new Bad('shape', start ? 'start' : 'stop');
}

function capture(x: unknown): CaptureSpec | undefined {
  if (x === undefined) return undefined;
  if (!isObj(x)) throw new Bad('shape', 'capture');
  if (x.kind === 'values') {
    if (x.names === undefined) return { kind: 'values' };
    if (!Array.isArray(x.names) || x.names.length > MAX_COLUMNS || !x.names.every((n) => text(n, 64))) throw new Bad('shape', 'capture');
    return { kind: 'values', names: x.names as string[] };
  }
  if (x.kind !== 'regex') throw new Bad('shape', 'capture');
  const pat = text(x.pattern, MAX_PATTERN);
  if (!pat) throw new Bad('shape', 'capture');
  const c: { kind: 'regex'; pattern: string; caseSensitive?: boolean; columns?: ColumnSpec[]; deviceTime?: DeviceTimeFormat } = { kind: 'regex', pattern: pat };
  if (x.caseSensitive === false) c.caseSensitive = false;
  if (x.deviceTime !== undefined) {
    if (!DEV_TIMES.includes(x.deviceTime as DeviceTimeFormat)) throw new Bad('shape', 'deviceTime');
    c.deviceTime = x.deviceTime as DeviceTimeFormat;
  }
  if (x.columns !== undefined) {
    if (!Array.isArray(x.columns) || x.columns.length > MAX_COLUMNS) throw new Bad('shape', 'columns');
    c.columns = x.columns.map((col) => {
      if (!isObj(col)) throw new Bad('shape', 'columns');
      const name = text(col.name, 64);
      if (!name) throw new Bad('shape', 'columns');
      const out: ColumnSpec = { name };
      if (typeof col.group === 'string' && col.group.length <= 64) out.group = col.group;
      else if (int(col.group, 0, 999) !== undefined) out.group = col.group as number;
      if (col.type === 'auto' || col.type === 'number' || col.type === 'text') out.type = col.type;
      const unit = text(col.unit, 16);
      if (unit) out.unit = unit;
      return out;
    });
  }
  const err = captureError(c);
  if (err) throw new Bad('regex', err);
  return c;
}

/**
 * A logger's captures (U2a, D360): the list `captures`, or the single `capture` a spec written before U2a holds, read as
 * a list of one; `captures` wins when a spec has both. Each is checked, then the list together (D361).
 */
function captures(list: unknown, one: unknown): CaptureSpec[] {
  let out: CaptureSpec[];
  if (list !== undefined) {
    if (!Array.isArray(list) || list.length > MAX_CAPTURES) throw new Bad('shape', 'captures');
    out = list.map((c) => capture(c) as CaptureSpec);
    if (out.some((c) => c === undefined)) throw new Bad('shape', 'captures');
  } else {
    const c = capture(one);
    out = c ? [c] : [];
  }
  if (out.length > 1) {
    const err = capturesError(out);
    if (err) throw new Bad('regex', err);
  }
  return out;
}

/** The checked spec, or why it was left out. */
export function checkLoggerSpec(x: unknown): Checked<LoggerSpec> {
  try {
    if (!isObj(x)) throw new Bad('shape');
    const name = text(x.name, MAX_LOGGER_NAME)?.trim();
    if (!name) throw new Bad('shape', 'name');
    if (!FORMATS.includes(x.format as LogFormat)) throw new Bad('shape', 'format');
    const spec: LoggerSpec = { name, format: x.format as LogFormat };
    if (x.rule !== undefined) {
      if (!isObj(x.rule)) throw new Bad('shape', 'rule');
      const r = x.rule;
      const rule: { steps?: RuleStep[]; sources?: string[] } = {};
      if (r.steps !== undefined) rule.steps = ruleSteps(r.steps);
      if (r.sources !== undefined) {
        if (!Array.isArray(r.sources) || r.sources.length > 16 || !r.sources.every((s) => text(s, 128))) throw new Bad('shape', 'sources');
        rule.sources = r.sources as string[];
      }
      spec.rule = rule;
    }
    const caps = captures(x.captures, x.capture);
    if (caps.length > 0) spec.captures = caps;
    if (x.keepLast === true) spec.keepLast = true;
    if (x.columns !== undefined) {
      if (!Array.isArray(x.columns) || x.columns.length > MAX_COLUMNS || !x.columns.every((c) => text(c, 64))) throw new Bad('shape', 'columns');
      spec.columns = x.columns as string[];
    }
    if (x.throttle !== undefined) {
      if (!isObj(x.throttle)) throw new Bad('shape', 'throttle');
      const t = x.throttle;
      const th: { every?: number; onChange?: boolean | string[]; nth?: number } = {};
      const every = num(t.every, 0, 86_400);
      if (every) th.every = every;
      if (t.onChange === true) th.onChange = true;
      else if (Array.isArray(t.onChange) && t.onChange.length <= MAX_COLUMNS && t.onChange.every((c) => text(c, 64))) th.onChange = t.onChange as string[];
      const nth = int(t.nth, 1, 1_000_000);
      if (nth && nth > 1) th.nth = nth;
      spec.throttle = th;
    }
    const start = gate(x.start, true);
    if (start) spec.start = start as StartSpec;
    const stop = gate(x.stop, false);
    if (stop) spec.stop = stop as StopSpec;
    if (x.rotate !== undefined) {
      if (!isObj(x.rotate)) throw new Bad('shape', 'rotate');
      const ro: { size?: number; every?: number; midnight?: boolean } = {};
      const size = int(x.rotate.size, 1024, 2 ** 40);
      if (size) ro.size = size;
      const every = num(x.rotate.every, 1, 3.2e7);
      if (every) ro.every = every;
      if (x.rotate.midnight === true) ro.midnight = true;
      spec.rotate = ro;
    }
    if (x.time !== undefined) {
      if (!TIMES.includes(x.time as TimeKind)) throw new Bad('shape', 'time');
      spec.time = x.time as TimeKind;
    }
    if (typeof x.sent === 'boolean') spec.sent = x.sent;
    if (typeof x.clockLine === 'boolean') spec.clockLine = x.clockLine;
    if (x.delimiter !== undefined) {
      if (!DELIMS.includes(x.delimiter as string)) throw new Bad('shape', 'delimiter');
      spec.delimiter = x.delimiter as string;
    }
    if (typeof x.guard === 'boolean') spec.guard = x.guard;
    if (typeof x.save === 'boolean') spec.save = x.save;
    return { value: spec };
  } catch (e) {
    if (e instanceof Bad) return { problem: e.detail === undefined ? { code: e.code } : { code: e.code, detail: e.detail } };
    return { problem: { code: 'shape', detail: e instanceof Error ? e.message : String(e) } };
  }
}
