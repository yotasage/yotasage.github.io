/**
 * The INL & DNL analyser's analysis core (L5; docs/inl-dnl/architecture.md §3–4): files → parts and logs (L1) →
 * selection → steps (L2) → levels, runs and codes (L3a) → clocks and pairs (L3b) → linearity and bit weights (L4a/b).
 * The same core runs in the worker (inl.worker.ts through serve.ts) and, when no worker can be made, on the page
 * (local.ts); framework-free and without `self`, `window` or `document`.
 *
 * Caching: every stage's result is kept under a key made from the key of the stage before it and the stage's own
 * resolved settings (a short hash; `stageKey`), one result per log (or pair) and stage. Keys depend on settings only,
 * so they are known before anything runs: a changed setting reruns its stage and those after it, never one before it.
 * Parts (stage `read`) are kept by their id (file name + size + last modified) for the session.
 *
 * Slicing: each request runs as a generator of `Tick`s driven by `drive`, which runs steps until `budgetMs` has passed
 * (8 ms by default), then yields to the event loop (`pause`: `setImmediate` in Node, a `MessageChannel` task in a
 * browser), so a `cancel` is seen within one slice. The steps stage yields after at most 65 536 readings of work, the
 * pairs stage (BL514) after 2²⁰ comparisons of the clock vote, each refined peak and 65 536 readings paired; since K4
 * (BL248) the selection mask yields every 2¹⁸ readings and the linearity stage (linearity, bit weights, Allan series,
 * architecture, drift model: coreTicks.ts over lib/inl/work.ts) every 4 096 records or one run's table, with the
 * same results to the last bit. The levels stage is still one step and starts a fresh slice. Progress goes
 * to `JobControl.onProgress` at most every `PROGRESS_MS` and whenever the stage or log changes, with the request's share
 * done weighted by the readings each stage still has to go through. Reading a file is sliced by `lib/waveforms`.
 */

import { analyseAdcColumns, analyseAdcLog, type AdcPayload, type AdcRequestSettings } from '../adc/analyse';
import { joinColumn, keepColumns, pickColumns } from '../adc/columns';
import { AdcError } from '../adc/transitions';
import { logCodes } from '../codeKind';
import type { CodeLogSpec } from '../codelog';
import { DEFAULT_DRIFT_SETTINGS, type DriftSettings } from '../drift';
import { ReferenceError, type AuxSpec, type ReferenceReport, type ReferenceSpec } from '../reference';
import { DEFAULT_BIT_WEIGHT_SETTINGS, type BitWeightSettings } from '../bitweights';
import type { LevelSettings, LevelsResult } from '../levelTypes';
import { DEFAULT_LEVEL_SETTINGS } from '../levels';
import { DEFAULT_PAIR_LINEARITY_SETTINGS } from '../linearity';
import type { LinearitySettings, PairLinearitySettings } from '../linearityTypes';
import type { LinkClockReport } from '../linkClock';
import { groupHeld, joinLog, readPart } from '../logs';
import type { PairResult, PairSettings } from '../pairTypes';
import { DEFAULT_CLOCK_SETTINGS, DEFAULT_PAIR_SETTINGS } from '../pairs';
import { defaultSelection, normalizeSelection, selectionMask, selectionMaskJob } from '../selection';
import { visitSettling } from '../settlingBands';
import { DEFAULT_STEP_SETTINGS } from '../steps';
import { correctedView, correctTime, typedTimes, type TimeCorrections } from '../timeCorrection';
import { applyVisitEdits } from '../visitEdits';
import type * as SynthModule from '../synth';
import type * as AdcSynth from '../adc/synth';
import type { Log, LogClock, LogView, Part, SampleMask, Selection, StepSettings, StepsResult, VisitEdit } from '../types';
import { byteSource, LoadCancelledError, type ByteSource, type StreamControl } from '../../waveforms/stream/index';
import { StreamHash } from './sha256';
import {
  STAGES, type AnalysePayload, type ErrorCode, type FileInput, type FixtureRequestName, type GroupEdit, type OverviewPayload, type InlSettingsV1, type JobStats, type LogAnalysis, type LogInfo,
  type LogSettings, type LogsPayload, type PairAnalysis, type PartInfo, type ProgressUnit, type SettlingPayload, type StageName, type StageStats,
} from './protocol';
import { linearityTicks, once, pairLinearityTicks, pairTicks, stepTicks, ticksOf, type Tick } from './coreTicks';
import { OverviewServer } from './coreOverview';
import { clockTicks, codedLevelTicks, linkFor, referenceTicks } from './linkTicks';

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

export type { Tick } from './coreTicks';

export interface CoreEnv {
  now?(): number;
  /** Ends a slice: resolves in a new task. */
  pause?(): Promise<void>;
  /** A slice's budget in ms (8); `Infinity` runs a request in one go (tests). */
  budgetMs?: number;
}

/** What a request reports to and is stopped by. */
export interface JobControl {
  signal?: { readonly aborted: boolean };
  onProgress?(p: { stage: StageName; log: string | null; done: number; of: number; unit: ProgressUnit; share: number }): void;
}

export const DEFAULT_BUDGET_MS = 8;
/** Progress reports of one stage and log are at least this far apart (ms). */
export const PROGRESS_MS = 50;

/** A new task: `setImmediate` where there is one (Node), else a `MessageChannel` message (no 4 ms clamp of timers). */
export function defaultPause(): () => Promise<void> {
  if (typeof setImmediate === 'function') return () => new Promise<void>((resolve) => setImmediate(resolve));
  const channel = new MessageChannel();
  const waiting: Array<() => void> = [];
  channel.port1.onmessage = () => waiting.shift()?.();
  return () => new Promise<void>((resolve) => {
    waiting.push(resolve);
    channel.port2.postMessage(0);
  });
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

interface LogPlan {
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

interface PairPlan {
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

function emptyStats(): JobStats {
  const stages = {} as Record<StageName, StageStats>;
  for (const s of STAGES) stages[s] = { runs: 0, hits: 0, ms: 0, steps: 0, longestStepMs: 0 };
  return { stages, slices: 0, longestSliceMs: 0, ms: 0 };
}

/** The request's progress bookkeeping. */
interface JobState {
  stats: JobStats;
  total: number;
  doneWeight: number;
  weight: number;
  share: number;
}

/** Share done of the steps stage from its own report (passes of the scan take halves of what is left of 0.1–0.7). */
function partInfo(p: Part): PartInfo {
  return {
    id: p.id, fileName: p.fileName, bytes: p.bytes, lastModified: p.lastModified, channel: p.channel, unit: p.unit, otherChannels: p.otherChannels.slice(),
    n: p.values.length, flagNames: p.flagNames.slice(), flagged: p.flagged, nanCount: p.nanCount, startMs: p.startMs, endMs: p.endMs, intervalS: p.intervalS,
    source: p.source, stem: p.stem, index: p.index, sha256: p.sha256 ?? null, ...(p.columns ? { columns: p.columns.map((c) => ({ name: c.name, unit: c.unit, kind: c.kind })) } : {}),
  };
}

/** Files up to this size are hashed by Web Crypto (the whole file is held once more while it digests it); K12
 *  (BL281): larger ones by worker/sha256.ts as they stream. */
export const HASH_MAX_BYTES = 512 * 1024 * 1024;

/** SHA-256 of a file's bytes as lower-case hex; null over HASH_MAX_BYTES or without Web Crypto. */
export async function sha256Hex(data: FileInput['data']): Promise<string | null> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle || sizeOf(data) > HASH_MAX_BYTES) return null;
  const buf: BufferSource = data instanceof ArrayBuffer ? data : data instanceof Uint8Array ? (data as Uint8Array<ArrayBuffer>) : await (data as Blob).arrayBuffer();
  const d = new Uint8Array(await subtle.digest('SHA-256', buf));
  let out = '';
  for (const b of d) out += b.toString(16).padStart(2, '0');
  return out;
}

/** Relative weights of the stages per reading (for the share done; the steps stage is about 90 % of a fresh analysis). */
const WEIGHT: Record<StageName, number> = { read: 1, group: 0.02, select: 0.03, reference: 0.02, steps: 1, visits: 0.01, levels: 0.03, pairs: 0.06, linearity: 0.02 };

// ── The core ─────────────────────────────────────────────────────────────────────────────────────────────────────

export class InlCore {
  /** Stage results computed over the core's life (the tests count reruns with it). */
  readonly runs: Record<StageName, number> = Object.fromEntries(STAGES.map((s) => [s, 0])) as Record<StageName, number>;
  private readonly parts = new Map<string, Part>();
  private failed: Array<{ name: string; message: string }> = [];
  private edits: GroupEdit[] = [];
  private removed: string[] = [];
  /** K27a (BL581): the typed time corrections by log id. */
  private times: TimeCorrections = {};
  private logs: Log[] = [];
  /** `stage:slot` → the last result and its key. */
  private readonly cache = new Map<string, { key: string; value: unknown }>();
  /** K27a (BL591): per log, the steps result of the last analysis with the readings it was made from. */
  private readonly stepped = new Map<string, { key: string; view: LogView; steps: StepsResult; tolLsb: number }>();
  private readonly now: () => number;
  private readonly pause: () => Promise<void>;
  readonly budgetMs: number;

  constructor(env: CoreEnv = {}) {
    this.now = env.now ?? (() => performance.now());
    this.pause = env.pause ?? defaultPause();
    this.budgetMs = env.budgetMs ?? DEFAULT_BUDGET_MS;
  }

  // ── Stages 1–2: files, parts and logs ──

  /** Reads files into parts (parts already held by id are not read again), then groups every part into logs. */
  async open(files: readonly FileInput[], ctl: JobControl = {}, times?: TimeCorrections): Promise<LogsPayload> {
    const t0 = this.now();
    const stats = emptyStats();
    const todo = files.filter((f) => !this.parts.has(partId(f)));
    stats.stages.read.hits = files.length - todo.length;
    const sizes = todo.map((f) => sizeOf(f.data));
    const total = sizes.reduce((a, b) => a + b, 0) || 1;
    let before = 0;
    let lastPost = -Infinity;
    this.failed = [];
    for (let i = 0; i < todo.length; i++) {
      const f = todo[i];
      if (ctl.signal?.aborted) throw new InlCancelled();
      const control: StreamControl = {
        signal: ctl.signal, pause: this.pause, now: this.now, budgetMs: this.budgetMs, stats: { slices: 0, maxSliceMs: 0 },
        onProgress: (p) => {
          const t = this.now();
          if (t - lastPost < PROGRESS_MS && p.bytes < p.total) return;
          lastPost = t;
          ctl.onProgress?.({ stage: 'read', log: f.name, done: p.bytes, of: p.total, unit: 'bytes', share: Math.min(1, (before + p.bytes) / total) });
        },
      };
      const tr = this.now();
      try {
        // K12 (BL281): a file over HASH_MAX_BYTES is hashed by our own SHA-256 as it streams through the reader.
        const big = sizes[i] > HASH_MAX_BYTES ? new StreamHash() : null;
        const part = await readPart({ name: f.name, data: f.data, lastModified: f.lastModified }, { control, keep: keepColumns, ...(big ? { wrap: (s: ByteSource) => big.wrap(s) } : {}) });
        // L9b: the file's SHA-256 (Web Crypto, in the worker) for the report and the Logs panel; K12: a big file's
        // rest the reader did not read in order is read once more, its wait shown as reading.
        part.sha256 = big ? await big.finish(byteSource(f.data), control, (done, of) => control.onProgress?.({ bytes: done, total: of, rows: 0 })) : (await sha256Hex(f.data)) ?? undefined;
        this.parts.set(part.id, part);
        this.runs.read++;
        stats.stages.read.runs++;
      } catch (e) {
        if (e instanceof LoadCancelledError || ctl.signal?.aborted) throw new InlCancelled();
        this.failed.push({ name: f.name, message: e instanceof Error ? e.message.slice(0, 2000) : String(e).slice(0, 2000) });
      }
      const st = stats.stages.read;
      st.ms += this.now() - tr;
      st.steps += control.stats!.slices;
      st.longestStepMs = Math.max(st.longestStepMs, control.stats!.maxSliceMs);
      stats.slices += control.stats!.slices;
      stats.longestSliceMs = Math.max(stats.longestSliceMs, control.stats!.maxSliceMs);
      before += sizes[i];
    }
    if (times) this.times = typedTimes(times) ?? {};
    this.regroup(stats, true);
    stats.ms = this.now() - t0;
    return this.logsPayload(stats);
  }

  /** Adds parts made elsewhere (the harness's and tests' synthetic logs) as if their files had been read. */
  addParts(parts: readonly Part[]): LogsPayload {
    for (const p of parts) this.parts.set(p.id, p);
    const stats = emptyStats();
    this.regroup(stats, true);
    return this.logsPayload(stats);
  }

  /** Replaces the grouping edits (in order over the automatic grouping, D59 removes last, their parts kept until `close`); an edit naming what is not there fails the request. K27a: `times` replaces the time corrections (kept when left out). */
  group(edits: readonly GroupEdit[], times?: TimeCorrections): LogsPayload {
    const stats = emptyStats();
    const t0 = this.now();
    const prev = this.edits;
    this.edits = edits.slice();
    try {
      this.regroup(stats, false);
    } catch (e) {
      this.edits = prev;
      this.regroup(emptyStats(), true);
      throw e;
    }
    if (times) this.times = typedTimes(times) ?? {};
    stats.ms = this.now() - t0;
    return this.logsPayload(stats);
  }

  /** Drops parts (null: all of them) and regroups. */
  close(ids: readonly string[] | null): LogsPayload {
    if (ids === null) this.parts.clear();
    else for (const id of ids) this.parts.delete(id);
    if (ids === null) {
      this.edits = [];
      this.times = {};
    }
    const stats = emptyStats();
    this.regroup(stats, true);
    return this.logsPayload(stats);
  }

  /** The logs as they are grouped now. */
  currentLogs(): readonly Log[] {
    return this.logs;
  }

  /** L6b: the overview of each lane (a log, or V2a's pair sweep; coreOverview.ts). */
  overview(req: { fromMs: number; toMs: number; width: number; lanes: ReadonlyArray<{ log: string; clock: LogClock | null }> }): OverviewPayload {
    return this.ov.overview(req);
  }

  readonly ov = new OverviewServer({
    logOf: (id) => this.logOf(id),
    groupView: (log) => this.groupView(log),
    pairResult: (p, n) => (this.cache.get(`pairs:${p.id}\u0000${n.id}`)?.value as PairResult | undefined) ?? null,
    fail: (code, message) => new InlError(code, message),
  }, () => this.now());

  private logOf(id: string): Log {
    const log = this.logs.find((l) => l.id === id);
    if (!log) throw new InlError('unknown-log', `No log ${id.slice(0, 80)} is open.`);
    return log;
  }

  /** The group stage's key: the parts and (K27a) the time correction; without one it is what it always was. */
  private groupKey(log: Log): string {
    return stageKey('group', log.parts, this.times[log.id] ?? null);
  }

  /** K27a (BL581): the one place a log's times are corrected; every stage reads the view made here. */
  private joined(log: Log): LogView {
    return correctedView(joinLog(log, this.parts), this.times[log.id]);
  }

  /** The group stage's view of a log, joined and kept under its key when missing. */
  private groupView(log: Log): LogView {
    const key = this.groupKey(log);
    const slot = `group:${log.id}`;
    let kept = this.cache.get(slot);
    if (!kept || kept.key !== key) {
      kept = { key, value: this.joined(log) };
      this.cache.set(slot, kept);
    }
    return kept.value as LogView;
  }

  /**
   * L11a: an ADC test of one log (lib/inl/adc): the mode detected from its column (and a linked code log's), then the
   * code density or stepped test, kept per log under a key of the logs' parts and the settings.
   */
  adc(req: { log: string; settings: AdcRequestSettings }): AdcPayload {
    const log = this.logOf(req.log);
    const { selection, codes: link, columns: named, ...typed } = req.settings;
    const codeLog = link ? this.logOf(link.log) : null;
    if (codeLog === log) throw new InlError('unknown-log', 'A code log must be another log.');
    const sel = normalizeSelection(selection ?? {});
    const key = stageKey('adc', [this.groupKey(log), codeLog ? this.groupKey(codeLog) : ''], { typed, sel, link, ...(named ? { named } : {}) });
    const kept = this.cache.get(`adc:${log.id}`);
    if (kept?.key === key) return kept.value as AdcPayload;
    const col = (l: Log, clock: LogClock | null) => {
      const part = this.parts.get(l.parts[0]);
      return { view: this.groupView(l), clock: clock ?? l.clock, name: part?.channel ?? l.name, unit: part?.unit ?? '' };
    };
    const input = col(log, null);
    try {
      // K21 (BL401): the input and the codes as two columns of the log's own files: typed, or found when no code log is linked.
      const pair = typed.mode === 'stepped' && (named || !codeLog) ? pickColumns(log.parts.map((id) => this.parts.get(id)!), named ?? null) : null;
      if (pair) {
        const [x, c] = [pair.input, pair.codes].map((name) => joinColumn(log, (id) => this.parts.get(id), name));
        const value: AdcPayload = { log: log.id, key, columns: { input: x.name, codes: c.name, inputUnit: x.unit, typed: !!named }, ...analyseAdcColumns(x, c, selectionMask(input.view, sel), typed) };
        this.cache.set(`adc:${log.id}`, { key, value });
        return value;
      }
      const value: AdcPayload = { log: log.id, key, ...analyseAdcLog(input, selectionMask(input.view, sel), codeLog ? col(codeLog, link!.clock) : null, typed) };
      this.cache.set(`adc:${log.id}`, { key, value });
      return value;
    } catch (e) {
      throw e instanceof AdcError ? new InlError('no-data', e.message) : e;
    }
  }

  /** K27a (BL591): one visit's own settling, on the readings its steps result was made from. */
  settling(req: { log: string; key: string; visit: number }): SettlingPayload {
    const s = this.stepped.get(req.log);
    if (!s || s.key !== req.key) throw new InlError('no-data', 'The log has been analysed again since.');
    return { log: req.log, visit: req.visit, profile: visitSettling(s.view.values, s.steps, req.visit, s.view.intervalMs, s.tolLsb) };
  }

  /** L6b: a synthetic fixture log added as a part (the harness's 10M log for B-PAN; synth.ts loaded on first use). */
  async fixture(name: FixtureRequestName): Promise<LogsPayload> {
    // @ts-expect-error -- module: node16 wants a .js extension, which Turbopack does not resolve (CLAUDE.md)
    const S = (await import('../synth')) as typeof SynthModule;
    // L12b: the linked-logs fixture (a drift log with its reference, code, conflicting code and temperature logs).
    if (name === 'drift') return this.addParts(S.linkedFixtureParts());
    // @ts-expect-error -- as above
    if (name === 'adc') return this.addParts(((await import('../adc/synth')) as typeof AdcSynth).adcFixtureParts());
    const { truth } = S.synthLog(S.fixtureSpec(name));
    return this.addParts([S.synthPart(truth)]);
  }

  private regroup(stats: JobStats, lenient: boolean): void {
    const t = this.now();
    // D59: removes go after the other edits; their parts stay held, so dropping the edit brings them back (W5d: D65).
    const r = groupHeld([...this.parts.values()], this.edits, this.parts);
    if (r.bad && !lenient) throw new InlError(r.bad.code, r.bad.why);
    const logs = r.logs;
    this.edits = r.kept;
    this.removed = r.removed;
    this.logs = logs;
    this.ov.prune(logs);
    // Results of logs that are gone are dropped; the others stay under their keys.
    const ids = new Set(logs.map((l) => l.id));
    for (const slot of [...this.cache.keys()]) {
      const id = slot.slice(slot.indexOf(':') + 1);
      if (!id.split('\u0000').every((x) => ids.has(x))) this.cache.delete(slot);
    }
    for (const id of [...this.stepped.keys()]) if (!ids.has(id)) this.stepped.delete(id);
    this.runs.group++;
    const st = stats.stages.group;
    st.runs++;
    st.steps++;
    const dt = this.now() - t;
    st.ms += dt;
    st.longestStepMs = Math.max(st.longestStepMs, dt);
  }

  private logsPayload(stats: JobStats): LogsPayload {
    const parts = [...this.parts.values()];
    return {
      parts: parts.map(partInfo),
      failed: this.failed.slice(),
      logs: this.logs.map((l): LogInfo => {
        const ps = l.parts.map((id) => this.parts.get(id)!).filter(Boolean);
        const starts = ps.map((p) => p.startMs);
        const ends = ps.map((p) => p.endMs);
        const startMs = starts.every((s) => s !== null) && starts.length ? Math.min(...(starts as number[])) : null;
        const endMs = ends.every((s) => s !== null) && ends.length ? Math.max(...(ends as number[])) : null;
        const c = this.times[l.id];
        const codes = logCodes(ps);
        // The first reading as stamped: the first part's (joinLog), or 0 when a part has no times.
        const t0Ms = startMs === null ? 0 : (starts[0] as number);
        return {
          id: l.id, name: l.name, parts: l.parts.slice(), reasons: l.reasons.slice(), clock: { ...l.clock },
          n: ps.reduce((a, p) => a + p.values.length, 0), flagged: ps.reduce((a, p) => a + p.flagged, 0),
          startMs: startMs === null ? null : correctTime(startMs, c, t0Ms), endMs: endMs === null ? null : correctTime(endMs, c, t0Ms),
          ...(c ? { time: { ...c, t0Ms } } : {}), ...(codes ? { codes } : {}),
        };
      }),
      removed: this.removed.slice(),
      stats,
    };
  }

  // ── Stages 3–7: the analysis ──

  /** Runs every stage whose key changed for the chosen logs and pairs, sliced, and returns every result. */
  async analyse(settings: InlSettingsV1, ctl: JobControl = {}): Promise<AnalysePayload> {
    const t0 = this.now();
    const st: JobState = { stats: emptyStats(), total: 0, doneWeight: 0, weight: 0, share: 0 };
    const { logs, pairs } = this.plan(settings);
    // Weights of the work still to do, for the share done.
    for (const lp of logs) {
      for (const s of ['group', 'select', 'steps', 'levels', 'linearity'] as const) if (!this.has(s, lp.log.id, lp.keys[s])) st.total += WEIGHT[s] * lp.n;
      if (lp.visits.length && !this.has('visits', lp.log.id, lp.keys.visits)) st.total += WEIGHT.visits * lp.n;
      if (lp.reference?.spec.fit && !this.has('reference', lp.log.id, lp.keys.reference)) st.total += WEIGHT.steps * lp.n;
    }
    for (const pp of pairs) {
      const slot = pairSlot(pp);
      if (!this.has('pairs', slot, pp.keys.pairs)) st.total += WEIGHT.pairs * (pp.p.n + pp.n.n);
      if (!this.has('linearity', slot, pp.keys.linearity)) st.total += WEIGHT.linearity * (pp.p.n + pp.n.n);
    }
    const payload = await this.drive(this.analyseJob(logs, pairs, settings, st), st, ctl);
    st.stats.ms = this.now() - t0;
    payload.stats = st.stats;
    return payload;
  }

  private has(stage: StageName, slot: string, key: string): boolean {
    return this.cache.get(`${stage}:${slot}`)?.key === key;
  }

  private plan(s: InlSettingsV1): { logs: LogPlan[]; pairs: PairPlan[] } {
    const byId = new Map(this.logs.map((l) => [l.id, l]));
    const want: string[] = [];
    const add = (id: string) => {
      if (!byId.has(id)) throw new InlError('unknown-log', `No log ${id.slice(0, 80)} is open.`);
      if (!want.includes(id)) want.push(id);
    };
    for (const id of s.only ?? this.logs.map((l) => l.id)) add(id);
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
      const group = this.groupKey(log);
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
      const groupOf = (l: { log: Log } | null) => (l ? this.groupKey(l.log) : null);
      const reference = ref ? stageKey('reference', [select, groupOf(ref)!], ref.spec) : select;
      const steps = stageKey('steps', [reference], set.steps);
      const visits = set.visits.length ? stageKey('visits', [steps], set.visits) : steps;
      const levels = codeLog ? stageKey('levels', [visits, groupOf(codeLog)!], { levels: set.levels, codeLog: codeLog.spec }) : stageKey('levels', [visits], set.levels);
      // BL299: the log's own typed ideal values in place of the shared ones.
      const ownLin: LinearitySettings = set.typed ? { ...logLin, typed: set.typed } : logLin;
      const linearity = auxiliary ? stageKey('linearity', [levels, groupOf(auxiliary)!], { logLin: ownLin, bw, drift, aux: auxiliary.spec, ...ak }) : stageKey('linearity', [levels], { logLin: ownLin, bw, drift, ...ak });
      const n = log.parts.reduce((a, p) => a + (this.parts.get(p)?.values.length ?? 0), 0);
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

  /** L12a: the log on its reference (`ReferenceError` becomes a request error naming what is not covered). */
  private *referenced(lp: LogPlan, view: LogView, mask: SampleMask): Generator<Tick, { view: LogView; report: ReferenceReport }, void> {
    try {
      return yield* referenceTicks(lp.log.id, view, mask, this.joined(lp.reference!.log), lp.reference!.spec);
    } catch (e) {
      if (e instanceof ReferenceError) throw new InlError('no-data', e.message);
      throw e;
    }
  }

  /** K24b (BL293): an auxiliary log's fitted clock, kept in a slot of its own so a linearity setting does not fit it again. */
  private auxClock(st: JobState, lp: LogPlan, side: { view: LogView; steps: StepsResult; levels: LevelsResult }): Generator<Tick, LinkClockReport, void> {
    const aux = lp.auxiliary!;
    const id = lp.log.id;
    const of = side.levels.levels.length;
    return this.stage(st, 'linearity', `${id}\u0000${aux.log.id}\u0000${aux.log.id}`, stageKey('linearity', [lp.keys.levels, this.groupKey(aux.log)], aux.spec), 0,
      () => clockTicks(side, this.joined(aux.log), 'auxiliary', aux.spec.clock, { stage: 'linearity', log: id, of, unit: 'items', from: 0, to: 1 }));
  }

  /** A stage for one slot: the kept result when its key matches, else `run`, kept under the key once it ends. */
  private *stage<T>(st: JobState, stage: StageName, slot: string, key: string, weight: number, run: () => Generator<Tick, T, void>): Generator<Tick, T, void> {
    const kept = this.cache.get(`${stage}:${slot}`);
    if (kept && kept.key === key) {
      st.stats.stages[stage].hits++;
      return kept.value as T;
    }
    st.weight = weight;
    const value = yield* run();
    this.cache.set(`${stage}:${slot}`, { key, value });
    this.runs[stage]++;
    st.stats.stages[stage].runs++;
    st.doneWeight += weight;
    st.weight = 0;
    return value;
  }

  private *analyseJob(logs: LogPlan[], pairs: PairPlan[], s: InlSettingsV1, st: JobState): Generator<Tick, AnalysePayload, void> {
    const sides = new Map<string, { view: LogView; mask: SampleMask; steps: StepsResult; levels: LevelsResult }>();
    const out: LogAnalysis[] = [];
    const bw: BitWeightSettings = { ...DEFAULT_BIT_WEIGHT_SETTINGS, ...s.bitWeights };
    const driftSet: DriftSettings = { ...DEFAULT_DRIFT_SETTINGS, ...s.drift };
    for (const lp of logs) {
      const id = lp.log.id;
      const n = lp.n;
      const view0 = yield* this.stage(st, 'group', id, lp.keys.group, WEIGHT.group * n, () => once('group', id, n, 'readings', () => this.joined(lp.log)));
      const mask = yield* this.stage(st, 'select', id, lp.keys.select, WEIGHT.select * n, () => ticksOf('select', id, n, 'readings', selectionMaskJob(view0, lp.selection)));
      const refd = lp.reference ? yield* this.stage(st, 'reference', id, lp.keys.reference, (lp.reference.spec.fit ? WEIGHT.steps : WEIGHT.reference) * n, () => this.referenced(lp, view0, mask)) : null;
      const view = refd ? refd.view : view0;
      const raw = yield* this.stage(st, 'steps', id, lp.keys.steps, WEIGHT.steps * n, () => stepTicks(view, mask, lp.steps, id));
      const steps = lp.visits.length
        ? yield* this.stage(st, 'visits', id, lp.keys.visits, WEIGHT.visits * n, () => once('visits', id, raw.visits.length, 'visits', () => applyVisitEdits(view, mask, raw, lp.steps, lp.visits)))
        : raw;
      const levels = yield* this.stage(st, 'levels', id, lp.keys.levels, WEIGHT.levels * n, () => codedLevelTicks(id, view, steps, lp.levels, lp.codeLog && { spec: lp.codeLog.spec, view: this.joined(lp.codeLog.log) }));
      const auxClock = lp.auxiliary?.spec.fit && !this.has('linearity', id, lp.keys.linearity) ? yield* this.auxClock(st, lp, { view, steps, levels }) : undefined;
      const linearity = yield* this.stage(st, 'linearity', id, lp.keys.linearity, WEIGHT.linearity * n, () => linearityTicks(id, view, mask, steps, levels, lp.linearity, bw, driftSet, lp.auxiliary ? {
        spec: auxClock ? { ...lp.auxiliary.spec, clock: auxClock.clock } : lp.auxiliary.spec, view: this.joined(lp.auxiliary.log), unit: this.parts.get(lp.auxiliary.log.parts[0])?.unit ?? '', clock: auxClock,
      } : null, s.arch));
      sides.set(id, { view, mask, steps, levels });
      const set = lp.steps.settling;
      this.stepped.set(id, { key: lp.keys.visits, view, steps, tolLsb: set.mode === 'auto' ? set.tolLsb : 0.1 });
      out.push({
        log: id, name: lp.log.name, n: view.n,
        mask: { key: lp.keys.select, value: mask }, steps: { key: lp.keys.visits, value: steps }, levels: { key: lp.keys.levels, value: levels },
        linearity: { key: lp.keys.linearity, value: linearity }, reference: refd ? refd.report : null,
      });
    }
    const outPairs: PairAnalysis[] = [];
    for (const pp of pairs) {
      const slot = pairSlot(pp);
      const p = sides.get(pp.p.log.id)!;
      const n = sides.get(pp.n.log.id)!;
      const w = pp.p.n + pp.n.n;
      const pair = yield* this.stage(st, 'pairs', slot, pp.keys.pairs, WEIGHT.pairs * w, () => pairTicks(p, n, pp.settings, slot));
      const linearity = yield* this.stage(st, 'linearity', slot, pp.keys.linearity, WEIGHT.linearity * w, () => pairLinearityTicks(slot, p, n, pair as PairResult, pp.lin, bw, driftSet, s.arch));
      outPairs.push({ p: pp.p.log.id, n: pp.n.log.id, pair: { key: pp.keys.pairs, value: pair }, linearity: { key: pp.keys.linearity, value: linearity } });
    }
    return { logs: out, pairs: outPairs, stats: st.stats };
  }

  /** Runs a job in slices of `budgetMs`, reporting progress and stopping at the first pause after a cancel. */
  private async drive<T>(gen: Generator<Tick, T, void>, st: JobState, ctl: JobControl): Promise<T> {
    const stats = st.stats;
    let sliceStart = this.now();
    let lastPost = -Infinity;
    let lastWhere = '';
    let lastStage: StageName = 'group';
    if (ctl.signal?.aborted) throw new InlCancelled();
    for (;;) {
      const t0 = this.now();
      const r = gen.next();
      const t1 = this.now();
      const dt = t1 - t0;
      const stage = r.done ? lastStage : (r.value as Tick).stage;
      const ss = stats.stages[stage];
      ss.steps++;
      ss.ms += dt;
      if (dt > ss.longestStepMs) ss.longestStepMs = dt;
      const used = t1 - sliceStart;
      if (r.done) {
        stats.slices++;
        stats.longestSliceMs = Math.max(stats.longestSliceMs, used);
        return r.value as T;
      }
      const tick = r.value as Tick;
      lastStage = tick.stage;
      const share = st.total > 0 ? Math.min(1, (st.doneWeight + st.weight * tick.frac) / st.total) : 1;
      if (share > st.share) st.share = share;
      const where = `${tick.stage}\u0000${tick.log}`;
      if (ctl.onProgress && (where !== lastWhere || t1 - lastPost >= PROGRESS_MS)) {
        lastPost = t1;
        lastWhere = where;
        ctl.onProgress({ stage: tick.stage, log: tick.log, done: tick.done, of: tick.of, unit: tick.unit, share: st.share });
      }
      if (used >= this.budgetMs || (tick.heavy && used >= 1 && this.budgetMs < Infinity)) {
        stats.slices++;
        stats.longestSliceMs = Math.max(stats.longestSliceMs, used);
        await this.pause();
        if (ctl.signal?.aborted) throw new InlCancelled();
        sliceStart = this.now();
      }
    }
  }
}

const pairSlot = (pp: PairPlan): string => `${pp.p.log.id}\u0000${pp.n.log.id}`;

function sizeOf(d: FileInput['data']): number {
  return d instanceof ArrayBuffer ? d.byteLength : d instanceof Uint8Array ? d.byteLength : (d as Blob).size;
}

/** The read stage's key: what logs.ts makes a part's id from (file name, size, last modified). */
function partId(f: FileInput): string {
  return `${f.name}:${sizeOf(f.data)}:${f.lastModified ?? ''}`;
}
