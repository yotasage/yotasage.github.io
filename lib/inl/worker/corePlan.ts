/**
 * What an analysis request will run (K24c, out of core.ts): the settings of each log and pair resolved over the
 * defaults, and every stage's cache key, made from the key of the stage before it and the stage's own settings, so the
 * keys are known before anything runs. With the core's error classes.
 */

import type { CodeLogSpec } from '../codelog';
import { DEFAULT_DRIFT_SETTINGS, type DriftSettings } from '../drift';
import type { AuxSpec, ReferenceSpec } from '../reference';
import { DEFAULT_BIT_WEIGHT_SETTINGS, type BitWeightSettings } from '../bitweights';
import type { LevelSettings } from '../levelTypes';
import { DEFAULT_LEVEL_SETTINGS } from '../levels';
import { DEFAULT_PAIR_LINEARITY_SETTINGS } from '../linearity';
import type { LinearitySettings, PairLinearitySettings } from '../linearityTypes';
import type { PairSettings } from '../pairTypes';
import { DEFAULT_CLOCK_SETTINGS, DEFAULT_PAIR_SETTINGS } from '../pairs';
import { defaultSelection, normalizeSelection } from '../selection';
import { DEFAULT_STEP_SETTINGS } from '../steps';
import type { Log, Selection, StepSettings, VisitEdit } from '../types';
import type { ErrorCode, InlSettingsV1, LogSettings, StageName } from './protocol';
import { linkFor } from './linkTicks';

/** The request was cancelled (between two slices). */
export class InlCancelled extends Error {
  constructor() {
    super('The analysis was cancelled.');
    this.name = 'InlCancelled';
  }
}

/** A request the core cannot carry out, with the protocol's error code. */
export class InlError extends Error {
  constructor(readonly code: ErrorCode, message: string) {
    super(message);
    this.name = 'InlError';
  }
}

// ── Keys ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** JSON with sorted keys and ±Infinity spelled out, so equal settings give equal text. */
export function stableJson(v: unknown): string {
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : `"${v}"`;
  if (v === null || typeof v !== 'object') return v === undefined ? 'null' : JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(stableJson).join(',')}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stableJson(o[k])}`).join(',')}}`;
}

/** 53-bit string hash (cyrb53) as 14 hex digits. */
function hash53(s: string, seed: number): string {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0');
}

/** A stage's key: the stage, the keys it depends on and its own settings, hashed (`steps.` + 28 hex digits). */
export function stageKey(stage: StageName | 'adc', inputs: readonly string[], settings: unknown): string {
  const text = `${stage}\u0000${inputs.join('\u0000')}\u0000${stableJson(settings)}`;
  return `${stage}.${hash53(text, 1)}${hash53(text, 2)}`;
}

// ── Settings ─────────────────────────────────────────────────────────────────────────────────────────────────────

export interface LogPlan {
  log: Log;
  n: number;
  selection: Selection;
  steps: StepSettings;
  levels: LevelSettings;
  visits: VisitEdit[];
  linearity: LinearitySettings;
  /** L12a: the reference, code and auxiliary logs (their own logs, joined in their stages). */
  reference: { spec: ReferenceSpec; log: Log } | null;
  codeLog: { spec: CodeLogSpec; log: Log } | null;
  auxiliary: { spec: AuxSpec; log: Log } | null;
  /** `visits` is the steps key itself while the log has no hand edits (no stage runs); `reference` is the select key
   *  without a reference log. */
  keys: { group: string; select: string; reference: string; steps: string; visits: string; levels: string; linearity: string };
}

export interface PairPlan {
  p: LogPlan;
  n: LogPlan;
  settings: PairSettings;
  /** The pair's linearity settings with each side's own typed ideal values (BL299). */
  lin: PairLinearitySettings;
  keys: { pairs: string; linearity: string };
}

function logSettingsOf(s: InlSettingsV1, id: string): Required<LogSettings> {
  const d = s.defaults ?? {};
  const l = s.logs?.[id] ?? {};
  return {
    selection: { ...defaultSelection(), ...d.selection, ...l.selection },
    steps: { ...DEFAULT_STEP_SETTINGS, ...d.steps, ...l.steps },
    levels: { ...DEFAULT_LEVEL_SETTINGS, ...d.levels, ...l.levels },
    visits: l.visits ?? d.visits ?? [],
    reference: linkFor(l.reference, d.reference, id),
    codeLog: linkFor(l.codeLog, d.codeLog, id),
    auxiliary: linkFor(l.auxiliary, d.auxiliary, id),
    typed: l.typed ?? null,
  };
}

/** What the plan asks of the core. */
export interface PlanHost {
  logs: readonly Log[];
  /** The group stage's key of a log. */
  groupKey(log: Log): string;
  /** The readings of a part (0 when it is not held). */
  readings(part: string): number;
}

export const pairSlot = (pp: PairPlan): string => `${pp.p.log.id}\u0000${pp.n.log.id}`;

/** The plan of an analysis: the logs wanted and the pairs, each with its resolved settings and every stage's key (BL251: a list of pairs). */
export function planOf(host: PlanHost, s: InlSettingsV1): { logs: LogPlan[]; pairs: PairPlan[] } {
  const byId = new Map(host.logs.map((l) => [l.id, l]));
  const want: string[] = [];
  const add = (id: string) => {
    if (!byId.has(id)) throw new InlError('unknown-log', `No log ${id.slice(0, 80)} is open.`);
    if (!want.includes(id)) want.push(id);
  };
  for (const id of s.only ?? host.logs.map((l) => l.id)) add(id);
  for (const p of s.pairs ?? []) {
    add(p.p);
    add(p.n);
  }
  if (!want.length) throw new InlError('no-data', 'No log to analyse.');
  const lin = { ...DEFAULT_PAIR_LINEARITY_SETTINGS, assume: true, ...s.linearity } as PairLinearitySettings;
  // L13c (D25): the core assumes the ideal line from the data unless it is typed whole; typed values replace guesses.
  const logLin: LinearitySettings = { combine: lin.combine, weights: lin.weights, runs: lin.runs, line: lin.line, ideal: lin.ideal, assume: lin.assume, typed: lin.typed ?? null };
  const bw: BitWeightSettings = { ...DEFAULT_BIT_WEIGHT_SETTINGS, ...s.bitWeights };
  const drift: DriftSettings = { ...DEFAULT_DRIFT_SETTINGS, ...s.drift };
  // K7p: the arch settings join the linearity key only when some are set, so the keys of a default analysis stay.
  const ak = s.arch && Object.keys(s.arch).length ? { arch: s.arch } : {};
  const plans = new Map<string, LogPlan>();
  for (const id of want) {
    const log = byId.get(id)!;
    const set = logSettingsOf(s, id);
    const selection = normalizeSelection(set.selection);
    const group = host.groupKey(log);
    const select = stageKey('select', [group], selection);
    const linked = <T extends { log: string }>(spec: T | null): { spec: T; log: Log } | null => {
      if (!spec) return null;
      const other = byId.get(spec.log);
      if (!other || spec.log === id) throw new InlError('unknown-log', `No other log ${spec.log.slice(0, 80)} is open to link to ${log.name.slice(0, 80)}.`);
      return { spec, log: other };
    };
    const ref = linked(set.reference ? { ...set.reference } : null);
    const codeLog = linked(set.codeLog);
    const auxiliary = linked(set.auxiliary);
    const groupOf = (l: { log: Log } | null) => (l ? host.groupKey(l.log) : null);
    const reference = ref ? stageKey('reference', [select, groupOf(ref)!], ref.spec) : select;
    const steps = stageKey('steps', [reference], set.steps);
    const visits = set.visits.length ? stageKey('visits', [steps], set.visits) : steps;
    const levels = codeLog ? stageKey('levels', [visits, groupOf(codeLog)!], { levels: set.levels, codeLog: codeLog.spec }) : stageKey('levels', [visits], set.levels);
    // BL299: the log's own typed ideal values in place of the shared ones.
    const ownLin: LinearitySettings = set.typed ? { ...logLin, typed: set.typed } : logLin;
    const linearity = auxiliary ? stageKey('linearity', [levels, groupOf(auxiliary)!], { logLin: ownLin, bw, drift, aux: auxiliary.spec, ...ak }) : stageKey('linearity', [levels], { logLin: ownLin, bw, drift, ...ak });
    const n = log.parts.reduce((a, p) => a + host.readings(p), 0);
    plans.set(id, {
      log, n, selection, steps: set.steps as StepSettings, levels: set.levels as LevelSettings, visits: set.visits, linearity: ownLin, reference: ref, codeLog, auxiliary,
      keys: { group, select, reference, steps, visits, levels, linearity },
    });
  }
  const pairs = (s.pairs ?? []).map((spec): PairPlan => {
    if (spec.p === spec.n) throw new InlError('unknown-log', 'A pair needs two different logs.');
    const p = plans.get(spec.p)!;
    const n = plans.get(spec.n)!;
    const settings: PairSettings = { ...DEFAULT_PAIR_SETTINGS, ...spec.settings, clock: { ...DEFAULT_CLOCK_SETTINGS, ...spec.settings?.clock } };
    const pk = stageKey('pairs', [p.keys.levels, n.keys.levels], settings);
    // BL299: each side's own typed ideal values (P's as `typed`, N's as `nTyped`).
    const pairLin: PairLinearitySettings = { ...lin, typed: p.linearity.typed ?? null, nTyped: n.linearity.typed ?? null };
    return { p, n, settings, lin: pairLin, keys: { pairs: pk, linearity: stageKey('linearity', [pk], { lin: pairLin, bw, drift, ...ak }) } };
  });
  return { logs: want.map((id) => plans.get(id)!), pairs };
}
