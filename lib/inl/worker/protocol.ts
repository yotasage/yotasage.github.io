/**
 * The INL & DNL analyser's worker protocol (L5; docs/inl-dnl/architecture.md §4, security.md S4): versioned messages
 * between the page's client (client.ts) and the analysis core (core.ts behind serve.ts, in the worker or on the page).
 * Every request is checked by `checkRequest` before the core sees it and every reply by `checkReply` before the client
 * does: strict (a field of the wrong type, out of range or not in the protocol refuses the whole message), so neither
 * side ever acts on a message it did not expect.
 *
 * Requests: `open` (files to read: `File`/`Blob` objects, cloned cheaply and read in the worker, or bytes, transferred),
 * `group` (grouping edits), `close` (parts to drop), `analyse` (`InlSettingsV1`), `cancel` (a running or queued request),
 * `overview` (L6b: min/max per pixel of logs over a span, answered at once, also while an analysis runs), `fixture`
 * (L6b: a synthetic 1M or 10M log added as a part, for the harness's timings; the page sends it only with `?inlFixture=`)
 * and `adc` (L11a: an ADC test of one log, queued like `analyse`, `AdcRequestSettings` of lib/inl/adc/analyse.ts).
 * Replies: `ready`, `progress` (throttled), `result` (`open`/`group`/`close`/`fixture` → `LogsPayload` under the stage
 * `open` for a fixture, `analyse` → `AnalysePayload`, `overview` → `OverviewPayload` with its arrays transferred, `adc` →
 * `AdcPayload`),
 * `error`, `cancelled`.
 */

import type { AdcPayload, AdcRequestSettings } from '../adc/analyse';
import type { ArchResult, ArchSettings } from '../arch';
import type { BitWeightResult, BitWeightSettings } from '../bitweights';
import type { CodeShape } from '../codeKind';
import type { CodeLogSpec } from '../codelog';
import type { DriftResult, DriftSettings } from '../drift';
import type { IdealTyped } from '../fullscale';
import type { LevelSettings, LevelsResult } from '../levelTypes';
import type { LinearityResult, PairLinearity, PairLinearitySettings } from '../linearityTypes';
import type { OverviewLane } from '../overview';
import type { PairResult, PairSettings } from '../pairTypes';
import type { AuxResult, AuxSpec, ReferenceGap, ReferenceReport, ReferenceSpec } from '../reference';
import { FACTOR_RANGE, OFFSET_MAX_MS, type AppliedTime, type TimeCorrection } from '../timeCorrection';
import type { GroupReason, LogClock, PartSource, SampleMask, Selection, SettlingProfile, StepSettings, StepsResult, VisitEdit } from '../types';

export const PROTOCOL_VERSION = 1;

export const PROTOCOL_LIMITS = Object.freeze({
  /** Files per `open`. */
  files: 256,
  /** Characters of a file name, a part id or a log id. */
  name: 512,
  /** Logs named in one settings object, pairs, edits, parts per `close`. */
  logs: 256,
  /** Excluded ranges per selection, typed codes, run numbers. */
  list: 1 << 20,
  /** Request ids. */
  id: 2 ** 31,
  /** Columns of an overview (pixels across, device pixels included). */
  columns: 8192,
  /** Gaps listed per log in an overview (overviewLane.ts `MAX_GAPS`). */
  gaps: 4096,
});

// ── Settings ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** One log's settings for the stages that run per log; each field falls back to `InlSettingsV1.defaults`, then to the stage's defaults. */
export interface LogSettings {
  selection?: Partial<Selection>;
  steps?: Partial<StepSettings>;
  levels?: Partial<LevelSettings>;
  /** L7b: hand edits of the log's visits, in order (`VisitEdit`, keyed by time on the log's own clock); the `visits` stage. */
  visits?: VisitEdit[];
  /** L12a: another open log as reference by clock time (the log becomes V/Vref or V − Vref; the `reference` stage). K24b
   *  (BL293): in `defaults`, the reference, code and auxiliary logs hold for every log but themselves; null gives none. */
  reference?: ReferenceSpec | null;
  /** L12a (D6): an open log of codes by clock time that overrides the inferred codes (in the `levels` stage). */
  codeLog?: CodeLogSpec | null;
  /** L12a: an open log (temperature or any value) whose value per visit the levels are fitted against. */
  auxiliary?: AuxSpec | null;
  /** BL299 (K5): this log's own typed ideal values (its own codes), in place of `linearity.typed`; per log, as the
   *  reference is (`defaults` does not carry it). As a pair's N side it is the pair's `nTyped`, as P side its `typed`. */
  typed?: IdealTyped | null;
}

/** A P/N pair (D18): N's clock is fitted onto P's unless `settings.useClock` is typed. */
export interface PairSpec {
  p: string;
  n: string;
  settings?: Partial<PairSettings>;
}

/** The analyser's settings (`INL_SETTINGS_VERSION`), as the page sends them with `analyse`. */
export interface InlSettingsV1 {
  v: 1;
  /** The logs to analyse by id; null or left out: every log. Logs of a pair are always analysed. */
  only?: string[] | null;
  defaults?: LogSettings;
  logs?: Record<string, LogSettings>;
  pairs?: PairSpec[];
  linearity?: Partial<PairLinearitySettings>;
  bitWeights?: Partial<BitWeightSettings>;
  /** L12a: the joint drift model's degrees (`drift.ts`). */
  drift?: Partial<DriftSettings>;
  /** K7p (BL286, BL287): the Allan series' clipping and the weighted polynomial's order rule and ends (`arch.ts`). */
  arch?: ArchSettings;
}

/**
 * Grouping edits (D5), applied in order to the automatic grouping (logs.ts `applyEdits`: `movePart`, `splitLog`,
 * `joinLogs`); D59: a `remove` (one part or more, at most `PROTOCOL_LIMITS.files`) is applied after every move, split
 * and join (`removeParts`), and its parts stay held until `close`, so dropping the edit brings them back at once.
 * W5d (D65): a remove's `open` names the other parts held when it was made, so parts opened after it are grouped as if
 * its parts were not open (logs.ts `groupHeld`); a remove without it (W3's, older sessions) groups as before.
 */
export type GroupEdit =
  | { kind: 'move'; part: string; to: string | null }
  | { kind: 'split'; log: string; at: string }
  | { kind: 'join'; logs: string[] }
  | { kind: 'remove'; parts: string[]; open?: string[] };

/** A file to read: a `File` (its name and `lastModified` are taken when left out) or bytes. */
export interface FileInput {
  name: string;
  data: Blob | ArrayBuffer | Uint8Array;
  lastModified: number | null;
}

// ── Requests ─────────────────────────────────────────────────────────────────────────────────────────────────────

export type Request =
  | { v: 1; id: number; type: 'open'; files: FileInput[]; times?: Record<string, TimeCorrection> }
  | { v: 1; id: number; type: 'group'; edits: GroupEdit[]; times?: Record<string, TimeCorrection> }
  | { v: 1; id: number; type: 'close'; parts: string[] | null }
  | { v: 1; id: number; type: 'analyse'; settings: InlSettingsV1 }
  | { v: 1; id: number; type: 'cancel'; target: number }
  | { v: 1; id: number; type: 'overview'; fromMs: number; toMs: number; width: number; lanes: OverviewLaneSpec[] }
  | { v: 1; id: number; type: 'fixture'; name: FixtureRequestName }
  | { v: 1; id: number; type: 'adc'; log: string; settings: AdcRequestSettings }
  | { v: 1; id: number; type: 'settling'; log: string; key: string; visit: number };

/** A log in an overview request and the clock that moves its times onto the reference clock (null: its own). */
export interface OverviewLaneSpec {
  log: string;
  clock: LogClock | null;
}

export type FixtureRequestName = '1M' | '10M' | 'flags' | 'drift' | 'adc';

/** K27a (BL591): one visit's own settling (`visitSettling`), of the steps result kept under `key`; null for a visit of under 4 readings. */
export interface SettlingPayload {
  log: string;
  visit: number;
  profile: SettlingProfile | null;
}

/** The overview of each requested log (lib/inl/overview.ts). */
export interface OverviewPayload {
  lanes: OverviewLane[];
}

export type RequestType = Request['type'];

// ── Replies ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** The core's stages (architecture.md §3); bit weights and the architecture view (L13a) run in `linearity`. */
export const STAGES = ['read', 'group', 'select', 'reference', 'steps', 'visits', 'levels', 'pairs', 'linearity'] as const;
export type StageName = (typeof STAGES)[number];

/** `edges`: the pairs stage's clock vote, reference edges voted (BL514; the page shows it as a wait of kind `clock`). */
export const PROGRESS_UNITS = ['bytes', 'readings', 'visits', 'items', 'edges'] as const;
export type ProgressUnit = (typeof PROGRESS_UNITS)[number];

/** A part as the page sees it: everything but its arrays. */
export interface PartInfo {
  id: string;
  fileName: string;
  bytes: number;
  lastModified: number | null;
  channel: string;
  unit: string;
  otherChannels: string[];
  /** K21 (BL401): the other columns an ADC test can take from the file; absent when it holds no code column. */
  columns?: Array<{ name: string; unit: string; kind: 'code' | 'input' }>;
  n: number;
  flagNames: string[];
  flagged: number;
  nanCount: number;
  startMs: number | null;
  endMs: number | null;
  intervalS: number;
  source: PartSource;
  stem: string;
  index: number | null;
  /** L9b: SHA-256 of the file's bytes (hex), null when not computed (over 512 MB, or a synthetic part). */
  sha256: string | null;
}

/** A log as the page sees it (the grouping stage's output with the parts' sums). */
export interface LogInfo {
  id: string;
  name: string;
  parts: string[];
  reasons: GroupReason[];
  clock: LogClock;
  n: number;
  startMs: number | null;
  endMs: number | null;
  flagged: number;
  /** K27a (BL581): the typed time correction `startMs` and `endMs` (and every result) are given with; absent without one. */
  time?: AppliedTime;
  /** K24b (BL296): the log holds whole numbers by clock time: codes, of a code log or of an ADC (lib/inl/codeKind.ts). */
  codes?: CodeShape;
}

/** The reply to `open`, `group` and `close`: every part held, the files that could not be read, the logs. */
export interface LogsPayload {
  parts: PartInfo[];
  failed: Array<{ name: string; message: string }>;
  logs: LogInfo[];
  /** D59: ids of the logs that `remove` edits took out whole (their parts stay in `parts` until `close`). */
  removed: string[];
  stats: JobStats;
}

/**
 * A stage result under its cache key. `value` is null when this client already holds the result under `key` from an
 * earlier reply (the client fills it in), so a later stage's change does not post the earlier stages' results again.
 */
export interface Keyed<T> {
  key: string;
  value: T | null;
}

export interface LogAnalysis {
  log: string;
  name: string;
  n: number;
  mask: Keyed<SampleMask>;
  steps: Keyed<StepsResult>;
  levels: Keyed<LevelsResult>;
  /** Linearity, bit weights and the architecture view (L13a: carries, resolution, Allan curves, polynomial INL, hints). */
  linearity: Keyed<{ linearity: LinearityResult; bitWeights: BitWeightResult; arch: ArchResult; drift: DriftResult | null; aux: AuxResult | null }>;
  /** L12a: what the reference log did (null without one); the code log's report is `levels.value.codeLog`. */
  reference: ReferenceReport | null;
}

export interface PairAnalysis {
  p: string;
  n: string;
  pair: Keyed<PairResult>;
  /** The pair's linearity (P, N, N on P's codes, differential, common mode) and the matched differential's bit weights. */
  linearity: Keyed<{ linearity: PairLinearity; bitWeights: BitWeightResult | null; arch: ArchResult | null; drift: DriftResult | null }>;
}

/** Per stage in one request: results computed and taken from the cache, time, steps and the longest step. */
export interface StageStats {
  runs: number;
  hits: number;
  ms: number;
  steps: number;
  longestStepMs: number;
}

export interface JobStats {
  stages: Record<StageName, StageStats>;
  /** Slices the request ran in, the longest, and the request's whole time (ms). */
  slices: number;
  longestSliceMs: number;
  ms: number;
}

/** K30: a log its reference log (`ref`) cannot serve: it has no results, nor has a pair with it; the others have theirs. */
export interface LeftOutLog extends ReferenceGap {
  log: string;
  ref: string;
}

export interface AnalysePayload {
  logs: LogAnalysis[];
  pairs: PairAnalysis[];
  /** Absent when every log could be analysed. */
  leftOut?: LeftOutLog[];
  stats: JobStats;
}

export interface ProgressReply {
  v: 1;
  type: 'progress';
  id: number;
  stage: StageName;
  /** The log's (or pair's `p|n`) id, null for the request as a whole. */
  log: string | null;
  /** The stage's count for this log. */
  done: number;
  of: number;
  unit: ProgressUnit;
  /** The request's share done, 0–1 (never going back). */
  share: number;
}

export type ErrorCode = 'malformed' | 'unknown-log' | 'unknown-part' | 'no-data' | 'failed';

export type Reply =
  | { v: 1; type: 'ready' }
  | ProgressReply
  | { v: 1; type: 'result'; id: number; stage: 'open' | 'group' | 'close'; payload: LogsPayload }
  | { v: 1; type: 'result'; id: number; stage: 'analyse'; payload: AnalysePayload }
  | { v: 1; type: 'result'; id: number; stage: 'overview'; payload: OverviewPayload }
  | { v: 1; type: 'result'; id: number; stage: 'adc'; payload: AdcPayload }
  | { v: 1; type: 'result'; id: number; stage: 'settling'; payload: SettlingPayload }
  | { v: 1; type: 'error'; id: number; code: ErrorCode; detail: string }
  | { v: 1; type: 'cancelled'; id: number };

export const ERROR_CODES: readonly ErrorCode[] = ['malformed', 'unknown-log', 'unknown-part', 'no-data', 'failed'];

// ── Checks ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** A check: null when `v` fits, else why not (with the path). */
type Check = (v: unknown, path: string) => string | null;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v) && !ArrayBuffer.isView(v);

const num = (min = -Infinity, max = Infinity, finite = true): Check => (v, p) =>
  typeof v !== 'number' || Number.isNaN(v) || (finite && !Number.isFinite(v)) || v < min || v > max ? `${p}: a number in [${min}, ${max}] expected` : null;
const int = (min: number, max: number): Check => (v, p) => (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max ? `${p}: an integer in [${min}, ${max}] expected` : null);
const bool: Check = (v, p) => (typeof v === 'boolean' ? null : `${p}: true or false expected`);
const str = (max: number = PROTOCOL_LIMITS.name): Check => (v, p) => (typeof v === 'string' && v.length <= max ? null : `${p}: a string of at most ${max} characters expected`);
const lit = (...values: ReadonlyArray<string | number | null>): Check => (v, p) => (values.includes(v as string) ? null : `${p}: one of ${values.map(String).join(', ')} expected`);
const nullable = (c: Check): Check => (v, p) => (v === null ? null : c(v, p));
const anyOf = (...cs: Check[]): Check => (v, p) => {
  let first: string | null = null;
  for (const c of cs) {
    const e = c(v, p);
    if (!e) return null;
    first ??= e;
  }
  return first;
};
const arr = (item: Check, max: number): Check => (v, p) => {
  if (!Array.isArray(v) || v.length > max) return `${p}: a list of at most ${max} items expected`;
  for (let i = 0; i < v.length; i++) {
    const e = item(v[i], `${p}[${i}]`);
    if (e) return e;
  }
  return null;
};
/** An object with these fields (all optional when `partial`), nothing else. */
const obj = (fields: Record<string, Check>, partial = false): Check => (v, p) => {
  if (!isObj(v)) return `${p}: an object expected`;
  for (const k of Object.keys(v)) if (!Object.prototype.hasOwnProperty.call(fields, k)) return `${p}.${k}: not a field of this message`;
  for (const [k, c] of Object.entries(fields)) {
    if (!(k in v) || v[k] === undefined) {
      if (partial) continue;
      return `${p}.${k}: missing`;
    }
    const e = c(v[k], `${p}.${k}`);
    if (e) return e;
  }
  return null;
};
const record = (item: Check, max: number): Check => (v, p) => {
  if (!isObj(v)) return `${p}: an object expected`;
  const keys = Object.keys(v);
  if (keys.length > max) return `${p}: at most ${max} entries expected`;
  for (const k of keys) {
    const e = str()(k, `${p} key`) ?? item(v[k], `${p}[${JSON.stringify(k.slice(0, 40))}]`);
    if (e) return e;
  }
  return null;
};

const finite = num();
const BIG = 2 ** 31;
const code = int(-BIG, BIG);
const idealSpec = obj({ bits: int(1, 32), fullScaleV: finite, divisor: lit('codes', 'codes-1'), zeroV: finite, sign: lit(1, -1, null) });
// L13c (D25): the values typed in place of the assumed ones.
const nonZero: Check = (v, p) => finite(v, p) ?? (v === 0 ? `${p}: not 0 expected` : null);
const idealTyped = obj({ bits: int(1, 32), fullScaleV: nonZero, divisor: lit('codes', 'codes-1'), zeroV: finite }, true);
const logClock = obj({ offsetMs: finite, ratePpm: num(-1e6, 1e6), refMs: nullable(finite), auto: bool });

const selectionCheck = obj({
  fromMs: num(-Infinity, Infinity, false), toMs: num(-Infinity, Infinity, false),
  exclusions: arr((v, p) => (Array.isArray(v) && v.length === 2 ? finite(v[0], `${p}[0]`) ?? finite(v[1], `${p}[1]`) : `${p}: [from, to] expected`), PROTOCOL_LIMITS.list),
  flagMask: int(0, 255),
}, true);
const stepCheck = obj({
  w: anyOf(lit('auto'), int(2, 32)), k: num(0.5, 1000), minStep: anyOf(lit('auto'), num(0)),
  settling: anyOf(obj({ mode: lit('auto'), tolLsb: num(1e-9, 1e6) }), obj({ mode: lit('fixed'), leadS: num(0), trailS: num(0) })),
  clipSigma: num(1, 1000), gapFactor: num(1, 1e9), placeOnSchedule: bool,
}, true);
const levelCheck = obj({
  threshold: anyOf(lit('auto'), num(0)), longFactor: num(0, 100), dwellFactor: num(1, 1000), align: lit('auto', 'value', 'position'),
  firstCode: code, codeStep: int(1, BIG), direction: lit('up', 'down'), codes: nullable(arr(code, PROTOCOL_LIMITS.list)), fillGaps: bool, expectedCodes: nullable(int(1, BIG)), useNoisy: bool, allClasses: bool,
}, true);
const visitEditCheck = obj({ kind: lit('exclude', 'split', 'merge'), atMs: finite });
// K24b (BL293): `fit` may be left out.
const withFit = (fields: Record<string, Check>): Check => nullable(anyOf(obj(fields), obj({ ...fields, fit: bool })));
const referenceCheck = withFit({ log: str(), mode: lit('ratio', 'difference'), match: lit('interpolate', 'nearest'), clock: nullable(logClock), maxGapS: anyOf(lit('auto'), num(0)) });
const fittedLog = withFit({ log: str(), clock: nullable(logClock) });
const logSettings = obj({
  selection: selectionCheck, steps: stepCheck, levels: levelCheck, visits: arr(visitEditCheck, PROTOCOL_LIMITS.list), reference: referenceCheck, codeLog: fittedLog, auxiliary: fittedLog,
  typed: nullable(idealTyped),
}, true);
const driftCheck = obj({ offsetDegree: anyOf(lit('auto'), int(0, 6)), gainDegree: anyOf(lit('auto'), int(0, 6)), maxOffsetDegree: int(0, 6), maxGainDegree: int(0, 6), runChange: lit('none', 'auto', 'bits') }, true);
const clockCheck = obj({
  maxVoteEdges: int(1, 1e6), candidates: int(1, 256), matchIntervals: num(1e-6, 1e6), minMatchShare: num(0, 1), rate: lit('auto', 'never'), fallbackOffsetMs: finite,
}, true);
const pairSettings = obj({
  clock: clockCheck, useClock: nullable(logClock), relation: anyOf(lit('auto'), obj({ kind: lit('mirror', 'follow'), constant: code })),
  pairWithin: num(0, 1000), minPaired: int(1, BIG), clipSigma: num(1, 1000),
}, true);
const linearityCheck = obj({
  combine: lit('pooled', 'normalised'), weights: lit('readings', 'visits'), runs: anyOf(lit('dominant', 'all'), arr(int(0, BIG), PROTOCOL_LIMITS.list)),
  line: lit('terminal', 'best', 'ideal'), ideal: nullable(idealSpec), differential: lit('matched', 'pooled'), diffIdeal: nullable(idealSpec),
  assume: bool, typed: nullable(idealTyped), diffTyped: nullable(obj({ fullScaleV: nonZero, zeroV: finite }, true)), nTyped: nullable(idealTyped),
}, true);
const bitWeightCheck = obj({ bits: nullable(int(1, 32)), thermometerMsbs: int(0, 16) }, true);
const archCheck = obj({ allanClip: bool, polySelect: lit('ftest', 'aic'), polyEnds: bool }, true);
// K21 (BL445): a histogram's typed input.
const wide = num(-1e12, 1e12);
const inputU = nullable(num(0, 1e12));
const rampRange: Check = (v, p) => obj({ from: wide, to: wide, u: inputU })(v, p) ?? (isObj(v) && (v.to as number) > (v.from as number) ? null : `${p}.to: more than from expected`);
const adcSettingsCheck = obj({
  mode: lit('auto', 'histogram', 'stepped'), input: lit('auto', 'ramp', 'sine'), bits: nullable(int(2, 24)), codeMin: nullable(code), line: lit('terminal', 'best-fit'),
  groupTol: anyOf(lit('auto'), num(0)), selection: selectionCheck, codes: fittedLog, columns: nullable(obj({ input: str(), codes: str() })), fullScale: nullable(num(1e-12, 1e12)), rangeLow: nullable(wide), sine: nullable(obj({ amplitude: num(1e-12, 1e12), centre: nullable(wide), u: inputU })), ramp: nullable(rampRange), sineFit: bool, level: lit('mean', 'half'), correlated: bool,
}, true);

const settingsCheck = obj({
  v: lit(1), only: nullable(arr(str(), PROTOCOL_LIMITS.logs)), defaults: logSettings, logs: record(logSettings, PROTOCOL_LIMITS.logs),
  pairs: arr(obj({ p: str(), n: str(), settings: pairSettings }, true), PROTOCOL_LIMITS.logs), linearity: linearityCheck, bitWeights: bitWeightCheck, drift: driftCheck, arch: archCheck,
}, true);
// `v` must be there even though the object's other fields are optional.
const settingsV1: Check = (v, p) => (isObj(v) && v.v === 1 ? settingsCheck(v, p) : `${p}.v: 1 expected`);

const isBlob = (v: unknown): boolean => typeof Blob === 'function' && v instanceof Blob;
const fileData: Check = (v, p) => (isBlob(v) || v instanceof ArrayBuffer || v instanceof Uint8Array ? null : `${p}: a File, Blob or bytes expected`);
const fileInput = obj({ name: str(), data: fileData, lastModified: nullable(finite) });
// Checked by kind, so a malformed edit is told its own wrong field.
const EDITS: Record<GroupEdit['kind'], Check> = {
  move: obj({ kind: lit('move'), part: str(), to: nullable(str()) }),
  split: obj({ kind: lit('split'), log: str(), at: str() }),
  join: obj({ kind: lit('join'), logs: arr(str(), PROTOCOL_LIMITS.logs) }),
  remove: (v, p) => obj({
    kind: lit('remove'), parts: (w, q) => (Array.isArray(w) && !w.length ? `${q}: at least one part expected` : arr(str(), PROTOCOL_LIMITS.files)(w, q)),
    ...(isObj(v) && v.open !== undefined ? { open: arr(str(), 1 << 16) } : {}),
  })(v, p),
};
const edit: Check = (v, p) => (isObj(v) && typeof v.kind === 'string' && Object.prototype.hasOwnProperty.call(EDITS, v.kind)
  ? EDITS[v.kind as GroupEdit['kind']](v, p) : `${p}.kind: one of ${Object.keys(EDITS).join(', ')} expected`);
const reqId = int(0, PROTOCOL_LIMITS.id);
// K27a (BL581): the typed time corrections by log id.
const timeFields = { factor: num(...FACTOR_RANGE), offsetMs: num(-OFFSET_MAX_MS, OFFSET_MAX_MS) };
const timesOf = (v: unknown): Record<string, Check> => (isObj(v) && v.times !== undefined ? { times: record(obj(timeFields), PROTOCOL_LIMITS.logs) } : {});

const REQUESTS: Record<RequestType, Check> = {
  open: (v, p) => obj({ v: lit(1), id: reqId, type: lit('open'), files: arr(fileInput, PROTOCOL_LIMITS.files), ...timesOf(v) })(v, p),
  group: (v, p) => obj({ v: lit(1), id: reqId, type: lit('group'), edits: arr(edit, PROTOCOL_LIMITS.logs), ...timesOf(v) })(v, p),
  close: obj({ v: lit(1), id: reqId, type: lit('close'), parts: nullable(arr(str(), PROTOCOL_LIMITS.files)) }),
  analyse: obj({ v: lit(1), id: reqId, type: lit('analyse'), settings: settingsV1 }),
  cancel: obj({ v: lit(1), id: reqId, type: lit('cancel'), target: reqId }),
  overview: obj({
    v: lit(1), id: reqId, type: lit('overview'), fromMs: finite, toMs: finite, width: int(1, PROTOCOL_LIMITS.columns),
    lanes: arr(obj({ log: str(), clock: nullable(logClock) }), PROTOCOL_LIMITS.logs),
  }),
  fixture: obj({ v: lit(1), id: reqId, type: lit('fixture'), name: lit('1M', '10M', 'flags', 'drift', 'adc') }),
  adc: obj({ v: lit(1), id: reqId, type: lit('adc'), log: str(), settings: adcSettingsCheck }),
  settling: obj({ v: lit(1), id: reqId, type: lit('settling'), log: str(), key: str(), visit: int(0, 2 ** 31) }),
};

export type Checked<T> = { ok: true; msg: T } | { ok: false; why: string; id: number | null };

function head(raw: unknown): { type: string; id: number | null } | string {
  if (!isObj(raw)) return 'message: an object expected';
  if (raw.v !== PROTOCOL_VERSION) return `message.v: version ${PROTOCOL_VERSION} expected`;
  const id = typeof raw.id === 'number' && Number.isInteger(raw.id) && raw.id >= 0 && raw.id <= PROTOCOL_LIMITS.id ? raw.id : null;
  return typeof raw.type === 'string' ? { type: raw.type, id } : 'message.type: missing';
}

/** The worker's check of every page → worker message. */
export function checkRequest(raw: unknown): Checked<Request> {
  const h = head(raw);
  if (typeof h === 'string') return { ok: false, why: h, id: null };
  const c = REQUESTS[h.type as RequestType];
  if (!c || !Object.prototype.hasOwnProperty.call(REQUESTS, h.type)) return { ok: false, why: `message.type: ${h.type.slice(0, 40)} is not a request`, id: h.id };
  const e = c(raw, 'message');
  return e ? { ok: false, why: e, id: h.id } : { ok: true, msg: raw as Request };
}

const stageName = lit(...STAGES);
const stageStats = obj({ runs: int(0, BIG), hits: int(0, BIG), ms: num(0), steps: int(0, 2 ** 52), longestStepMs: num(0) });
const jobStats = obj({ stages: obj(Object.fromEntries(STAGES.map((s) => [s, stageStats]))), slices: int(0, 2 ** 52), longestSliceMs: num(0), ms: num(0) });
/** A keyed result: the key, and an object or null (the stages' own results are the core's, not checked field by field). */
const keyed = (inner: Check): Check => obj({ key: str(64), value: nullable(inner) });
const anyObj: Check = (v, p) => (isObj(v) ? null : `${p}: an object expected`);
const maskCheck: Check = (v, p) => (isObj(v) && v.starts instanceof Int32Array && v.ends instanceof Int32Array && v.starts.length === v.ends.length && typeof v.kept === 'number' ? null : `${p}: a sample mask expected`);
const stepsCheck: Check = (v, p) => (isObj(v) && Array.isArray(v.visits) && Array.isArray(v.edges) && isObj(v.noise) && (v.noise as Record<string, unknown>).sigma instanceof Float64Array ? null : `${p}: a steps result expected`);
const levelsCheck: Check = (v, p) => (isObj(v) && Array.isArray(v.levels) && Array.isArray(v.runs) && Array.isArray(v.visits) ? null : `${p}: a levels result expected`);
/** The architecture view (L13a): its parts present, hints an array of keyed facts. */
const archOk = (a: unknown): boolean => a === null || (isObj(a) && isObj(a.carries) && Array.isArray(a.carries.groups) && isObj(a.resolution) && isObj(a.poly)
  && (a.allan === null || (isObj(a.allan) && Array.isArray(a.allan.codes)))
  && Array.isArray(a.hints) && a.hints.every((h: unknown) => isObj(h) && typeof h.key === 'string' && h.severity === 'fact' && isObj(h.params)));
/** The drift model (L12a): its corrected linearity and curve present. */
const driftOk = (d: unknown): boolean => d === null || (isObj(d) && isObj(d.linearity) && isObj(d.curve) && (d.curve as Record<string, unknown>).o instanceof Float64Array && Array.isArray(d.levels));
/** L13c (D25): the ideal line in use (null, or its values and where each comes from) and the full scale's origin. */
const FROM = ['typed', 'assumed'];
const idealOk = (r: unknown): boolean => r === null || (isObj(r) && isObj(r.spec) && isObj(r.from) && Object.values(r.from).every((f) => FROM.includes(f as string)) && (r.guess === null || isObj(r.guess)));
const tableOk = (t: unknown): boolean => t === null || (isObj(t) && ['typed', 'measured', 'assumed'].includes(t.fullScaleFrom as string) && (t.idealFrom === null || isObj(t.idealFrom)));
const linIdealOk = (l: Record<string, unknown>): boolean => ('p' in l
  ? idealOk(l.diffIdealUsed) && tableOk(l.differential) && isObj(l.p) && idealOk((l.p as Record<string, unknown>).idealUsed)
  : idealOk(l.idealUsed) && tableOk(l.table));
const linCheck: Check = (v, p) => (isObj(v) && isObj(v.linearity) && (v.bitWeights === null || isObj(v.bitWeights))
  ? (!archOk(v.arch) ? `${p}.arch: an architecture view expected` : !driftOk(v.drift) ? `${p}.drift: a drift model expected`
    : !linIdealOk(v.linearity as Record<string, unknown>) ? `${p}.linearity: the ideal line's origin expected` : null)
  : `${p}: a linearity result expected`);
const pairCheck: Check = (v, p) => (isObj(v) && Array.isArray(v.pairs) && Array.isArray(v.codes) && isObj(v.clock) ? null : `${p}: a pair result expected`);
const partInfo: Check = (v, p) => obj({
  id: str(), fileName: str(), bytes: num(0), lastModified: nullable(finite), channel: str(), unit: str(), otherChannels: arr(str(), 4096), n: int(0, 2 ** 52),
  flagNames: arr(str(), 64), flagged: int(0, 2 ** 52), nanCount: int(0, 2 ** 52), startMs: nullable(finite), endMs: nullable(finite), intervalS: num(0),
  source: anyObj, stem: str(), index: nullable(int(0, 2 ** 52)), sha256: nullable(str(64)),
  ...(isObj(v) && v.columns !== undefined ? { columns: arr(obj({ name: str(), unit: str(), kind: lit('code', 'input') }), 16) } : {}),
})(v, p);
const logInfo: Check = (v, p) => obj({
  id: str(), name: str(), parts: arr(str(), PROTOCOL_LIMITS.files), reasons: arr(anyObj, PROTOCOL_LIMITS.files), clock: logClock, n: int(0, 2 ** 52),
  startMs: nullable(finite), endMs: nullable(finite), flagged: int(0, 2 ** 52), ...(isObj(v) && v.time !== undefined ? { time: obj({ ...timeFields, t0Ms: finite }) } : {}),
  ...(isObj(v) && v.codes !== undefined ? { codes: obj({ entries: int(0, 2 ** 52), changes: int(0, 2 ** 52), distinct: int(0, 2 ** 52) }) } : {}),
})(v, p);
const logsPayload = obj({
  parts: arr(partInfo, 1 << 16), failed: arr(obj({ name: str(), message: str(4096) }), PROTOCOL_LIMITS.files), logs: arr(logInfo, 1 << 16), removed: arr(str(), 1 << 16), stats: jobStats,
});
const orNaN: Check = (v, p) => (typeof v === 'number' ? null : `${p}: a number expected`);
const leftOutLog: Check = (v, p) => obj({
  log: str(), ref: str(), why: lit('uncovered', 'short', 'zero'), uncovered: int(0, 2 ** 52), firstMs: orNaN, lastMs: orNaN, fromMs: orNaN, toMs: orNaN, maxGapMs: orNaN,
  ...(isObj(v) && v.unfitted !== undefined ? { unfitted: bool } : {}),
})(v, p);
const analysePayload: Check = (v0, p0) => obj({
  logs: arr(obj({ log: str(), name: str(), n: int(0, 2 ** 52), mask: keyed(maskCheck), steps: keyed(stepsCheck), levels: keyed(levelsCheck), linearity: keyed(linCheck), reference: (v, p) => (v === null || isObj(v) ? null : `${p}: a reference report expected`) }), 1 << 16),
  pairs: arr(obj({ p: str(), n: str(), pair: keyed(pairCheck), linearity: keyed(linCheck) }), PROTOCOL_LIMITS.logs),
  ...(isObj(v0) && v0.leftOut !== undefined ? { leftOut: arr(leftOutLog, PROTOCOL_LIMITS.logs) } : {}),
  stats: jobStats,
})(v0, p0);
const share = num(0, 1);
const typed = (C: new (length: number) => ArrayLike<number>, max: number): Check => (v, p) => (v instanceof C && (v as ArrayLike<number>).length <= max ? null : `${p}: a ${C.name} of at most ${max} items expected`);
const COLS = PROTOCOL_LIMITS.columns;
const overviewLane = obj({
  log: str(), fromMs: finite, toMs: finite, width: int(1, COLS), kind: lit('envelope', 'points'), min: typed(Float32Array, COLS), max: typed(Float32Array, COLS),
  flagged: typed(Uint32Array, 4 * COLS), t: typed(Float64Array, 4 * COLS), v: typed(Float64Array, 4 * COLS), startMs: num(-Infinity, Infinity, false),
  endMs: num(-Infinity, Infinity, false), lo: num(-Infinity, Infinity, false), hi: num(-Infinity, Infinity, false), gaps: typed(Float64Array, 2 * PROTOCOL_LIMITS.gaps),
  parts: typed(Float64Array, PROTOCOL_LIMITS.list), readings: int(0, 2 ** 52),
});
const overviewPayload = obj({ lanes: arr(overviewLane, PROTOCOL_LIMITS.logs) });
// L11a: an ADC result's arrays are Float64Arrays of 2^bits items; the detected mode is one of three.
const f64 = (v: unknown, m: number): boolean => v instanceof Float64Array && v.length === m;
const adcLineOk = (l: unknown, m: number): boolean => isObj(l) && ['dnl', 'dnlU', 'inl', 'inlU'].every((k) => f64(l[k], m));
const adcResultOk = (r: Record<string, unknown>): boolean => {
  const t = r.transitions;
  if (!isObj(t) || typeof t.m !== 'number' || t.m !== 2 ** (t.bits as number) || !f64(t.t, t.m) || !f64(t.tU, t.m) || !adcLineOk(t.terminal, t.m) || !adcLineOk(t.bestFit, t.m)) return false;
  const h = r.histogram;
  return ['histogram', 'stepped'].includes(r.mode as string) && Array.isArray(t.missing) && (h === null || (isObj(h) && f64(h.counts, t.m))) && (r.stepped === null || isObj(r.stepped)) && Array.isArray(r.notes);
};
const settlingOk = (v: unknown): boolean => isObj(v) && Number.isInteger(v.J) && [v.lead, v.trail].every((r) => isObj(r) && r.median instanceof Float64Array && r.p10 instanceof Float64Array && r.p90 instanceof Float64Array);
const settlingPayload = obj({ log: str(), visit: int(0, 2 ** 31), profile: (v, p) => (v === null || settlingOk(v) ? null : `${p}: a settling profile expected`) });
const adcPayload: Check = (v0, p0) => obj({
  ...(isObj(v0) && v0.columns !== undefined ? { columns: obj({ input: str(), codes: str(), inputUnit: str(), typed: bool }) } : {}),
  ...(isObj(v0) && v0.codeClock !== undefined ? { codeClock: (v, p) => (isObj(v) && ['pc-clock', 'steps', 'wander', 'typed'].includes(v.method as string) && (v.clock === null || isObj(v.clock)) && typeof v.seMs === 'number' ? null : `${p}: a clock report expected`) } : {}),
  log: str(), key: str(64), result: (v, p) => (v === null || (isObj(v) && adcResultOk(v)) ? null : `${p}: an ADC result expected`),
  detected: (v, p) => (isObj(v) && ['dac-staircase', 'adc-histogram', 'adc-stepped'].includes(v.mode as string) && isObj(v.reason) && Array.isArray(v.columns) ? null : `${p}: a detected mode expected`),
})(v0, p0);

const REPLIES: Record<Reply['type'], Check> = {
  ready: obj({ v: lit(1), type: lit('ready') }),
  progress: obj({ v: lit(1), type: lit('progress'), id: reqId, stage: stageName, log: nullable(str()), done: num(0), of: num(0), unit: lit(...PROGRESS_UNITS), share }),
  result: (v, p) => {
    const stage = isObj(v) ? v.stage : undefined;
    const payload = stage === 'analyse' ? analysePayload : stage === 'overview' ? overviewPayload : stage === 'adc' ? adcPayload : stage === 'settling' ? settlingPayload : stage === 'open' || stage === 'group' || stage === 'close' ? logsPayload : null;
    if (!payload) return `${p}.stage: open, group, close, analyse, overview or adc expected`;
    return obj({ v: lit(1), type: lit('result'), id: reqId, stage: lit('open', 'group', 'close', 'analyse', 'overview', 'adc', 'settling'), payload })(v, p);
  },
  error: obj({ v: lit(1), type: lit('error'), id: int(-1, PROTOCOL_LIMITS.id), code: lit(...ERROR_CODES), detail: str(4096) }),
  cancelled: obj({ v: lit(1), type: lit('cancelled'), id: reqId }),
};

/** The client's check of every worker → page message. */
export function checkReply(raw: unknown): Checked<Reply> {
  const h = head(raw);
  if (typeof h === 'string') return { ok: false, why: h, id: null };
  if (!Object.prototype.hasOwnProperty.call(REPLIES, h.type)) return { ok: false, why: `message.type: ${h.type.slice(0, 40)} is not a reply`, id: h.id };
  const e = REPLIES[h.type as Reply['type']](raw, 'message');
  return e ? { ok: false, why: e, id: h.id } : { ok: true, msg: raw as Reply };
}

/** The settings check alone (a session file or a link reuses it, S3). */
export function checkSettings(raw: unknown): string | null {
  return settingsV1(raw, 'settings');
}

