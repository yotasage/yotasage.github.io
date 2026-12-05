/**
 * The data worker's message protocol (P3b2; designed in docs/plotter/notes-P3a.md §2) and its checks (M1, M2 in
 * docs/plotter/security.md). Every message is `{ v, type, ... }`. `checkRequest` is what the worker (and the page's
 * fallback core) runs on every message before acting on it; `checkReply` is what the page runs on every reply.
 * Both follow `validate.ts`'s `Checker` style, but strictly: anything a `Checker` would have to repair makes the
 * message rejected, except the document's figure and traces, which are cleaned as a workspace's are (the same rules
 * `checkFigure` and `checkTrace` apply when a file is opened). Unknown types are ignored, never answered.
 */

import type { CsvMappingConfig } from '../csvMapper';
import type { PlotDataset } from '../data/dataset';
import type { DatasetShell } from '../data/shell';
import { PRECISION_SETTINGS, type PrecisionSetting } from '../data/precision';
import type { FigureView } from '../figureView';
import type { LayoutSnapshot } from '../render/snapshot';
import type { CursorSnapMode, CursorState, FigureConfig, TraceConfig } from '../types';
import { Checker, WORKSPACE_LIMITS, checkDataset, isPlainObject, own, type Obj } from '../validate';
import { checkCursors, checkFigure, checkTrace, checkView } from '../validateFigure';
import { MAX_HANDOFF_SAMPLES, type FftHandoffBuild } from '../../waveforms/handoff';
import type { BadLinePolicy, Delimiter } from '../../waveforms/stream';

const DELIMITERS: readonly Delimiter[] = [',', ';', '\t', 'ws'];
const BAD_LINES: readonly BadLinePolicy[] = ['skip', 'error'];

export const PROTOCOL_VERSION = 1;

/** M1/M2 caps. Screen frames: CSS sides 1–8192 px, DPR 0.5–3, at most 32 M device pixels (also at export). */
export const PROTOCOL_LIMITS = Object.freeze({
  maxSide: 8192,
  minDpr: 0.5,
  maxDpr: 3,
  maxDevicePixels: 32 * 1024 * 1024,
  maxColumns: 8192,
  maxSlice: 2 ** 24,
  maxId: 200,
  maxExpression: WORKSPACE_LIMITS.maxText,
  maxParamsJson: 20_000,
  /** `store.save`'s workspace JSON (no sample arrays: a few kB) and each legacy text `store.restore` carries. */
  maxStoreJson: 8_000_000,
  maxLegacyTexts: 2,
  maxSeriesTraces: 64,
});

export type AnalysisKind = 'measurements' | 'delay' | 'eye' | 'stats' | 'fit' | 'rangeY' | 'matrixRow' | 'edge' | 'extremum' | 'peaks' | 'riseNote';
export const ANALYSIS_KINDS: readonly AnalysisKind[] = ['measurements', 'delay', 'eye', 'stats', 'fit', 'rangeY', 'matrixRow', 'edge', 'extremum', 'peaks', 'riseNote'];

/**
 * Where a search starts (P3c3a): `edge` looks right of `x` for the next `edge` crossing of the range's mid level,
 * `extremum` for the next `extremum` (peak or pit) towards `dir`.
 */
export interface SearchAt {
  x: number;
  edge?: 'rising' | 'falling';
  dir?: 'left' | 'right';
  extremum?: 'peak' | 'pit';
}

/**
 * What an analysis job computes. `dataRev` is the trace's dataset revision when the page asked: a key whose
 * revision is not the current one is answered with the error `stale`, so a cached result is always exact.
 * `params` holds the figure parts the kind reads (`eye`, `regression`), cleaned as a figure's.
 */
export interface AnalysisKey {
  kind: AnalysisKind;
  traceId: string;
  /** The delay's reference trace. */
  refTraceId?: string;
  dataRev: number;
  params?: { eye?: FigureConfig['eye']; regression?: FigureConfig['regression']; at?: SearchAt };
  /** The measured X range (`null` ends: open); `null`: the whole record. */
  range: [number | null, number | null] | null;
}

export interface HoverWant {
  samples: boolean;
  snap: boolean;
  hit: boolean;
}

export type Request =
  | { v: number; type: 'hello'; offscreen: boolean }
  | {
      v: number;
      type: 'doc';
      rev: number;
      figure: FigureConfig;
      traces: TraceConfig[];
      waterfallOffset?: number;
      isSiteDark: boolean;
    }
  | {
      v: number;
      type: 'frame';
      seq: number;
      docRev: number;
      view: FigureView;
      /** CSS pixels. */
      size: { w: number; h: number };
      dpr: number;
      hoveredTraceId: string | null;
      /** What the base layer draws of the cursors. */
      cursors?: CursorState;
    }
  | {
      v: number;
      type: 'hover';
      seq: number;
      px: number;
      py: number;
      snapMode: CursorSnapMode;
      selectedTraceId: string | null;
      want: HoverWant;
    }
  | {
      v: number;
      type: 'cursors';
      seq: number;
      a: number;
      b: number;
      aTraceId: string | null;
      bTraceId: string | null;
      snapMode: CursorSnapMode;
      activeTraceId: string | null;
      /** Rows of the cursor table (every visible analog trace), as the Measurements tab shows them. */
      rows: boolean;
    }
  | { v: number; type: 'analyse'; job: number; key: AnalysisKey }
  | { v: number; type: 'cancel'; job: number }
  | { v: number; type: 'slice'; job: number; datasetId: string; channelId: string | null; i0: number; i1: number }
  | {
      v: number;
      type: 'load';
      job: number;
      name: string;
      data: ArrayBuffer | Blob | string;
      precision: PrecisionSetting;
      csvMapping?: CsvMappingConfig;
      runLabel?: string;
      /** P4a: post `loadProgress` while the file streams in. */
      progress?: boolean;
      /** P4a: the reader options an import error's fixes set (D29). */
      decimalComma?: boolean;
      delimiter?: Delimiter;
      badLines?: BadLinePolicy;
      /** P4b: the dataset this read replaces (a re-read at another precision): its id and channel ids are kept. */
      replaceId?: string;
      /** P4b: a lower byte cap for this read (the harness); never raises `maxArrayBytes`. */
      maxArrayBytes?: number;
    }
  | {
      v: number;
      type: 'formula';
      job: number;
      expression: string;
      /** The dataset whose times the result has (every other signal is aligned to them). */
      datasetId: string;
      /** The page's datasets in its order: the catalog's `c<n>` names and name clashes follow it (P3c3a). */
      datasetIds: string[];
      /** Keep the result as this channel of the dataset (replaced in place when it exists; raises its `rev`). */
      store?: { channelId: string; name: string; unit: string };
    }
  /** The 1-bit digital dataset sliced from an analog trace, added as `datasetId` (P3c3a); replies `result { datasetId }`. */
  | { v: number; type: 'sliceDigital'; job: number; traceId: string; datasetId: string; channelId: string }
  /** A small picture of every visible analog trace over the whole X range (the overview minimap, P3c3a). */
  | { v: number; type: 'minimap'; seq: number; size: { w: number; h: number }; dpr: number }
  | { v: number; type: 'dataset'; dataset: PlotDataset }
  | { v: number; type: 'remove'; datasetId: string }
  | { v: number; type: 'idle'; seq: number }
  /** The points to draw of each trace over `[xMin, xMax]` in `columns` columns (`traceSeries`): SVG, PDF, code export. */
  | { v: number; type: 'series'; job: number; traceIds: string[]; xMin: number; xMax: number; columns: number }
  /** The FFT tool's payload of a trace over `range` (`buildFftHandoff`); the page writes it to `sessionStorage`. */
  | { v: number; type: 'fftHandoff'; job: number; traceId: string; range: [number | null, number | null]; xUnit: string }
  /** Saves the workspace JSON (without sample arrays) and the datasets it names, in this order. */
  | { v: number; type: 'store.save'; job: number; json: string; datasetIds: string[] }
  /** Restores the autosave; `legacy`: the page's `localStorage` copies, newest first (a worker cannot read them). */
  | { v: number; type: 'store.restore'; job: number; legacy: string[] }
  /** What the page keeps of a dataset the core read, restored or changed (`shellOf`: no sample arrays, P3c3b). */
  | { v: number; type: 'datasetShell'; job: number; datasetId: string }
  /**
   * An export of the document's traces (P3c3b; `runExport`): the figure as frames send it (`figure` without the view,
   * `view`), the cursors and the format's options. Answered by `exported`.
   */
  | { v: number; type: 'export'; job: number; format: ExportFormat; figure: FigureConfig; view: FigureView; cursors: CursorState; opts: ExportOpts };

export type ExportFormat = 'png' | 'svg' | 'pdf' | 'tikz' | 'python' | 'zip' | 'csv' | 'tsv' | 'preview';
export const EXPORT_FORMATS: readonly ExportFormat[] = ['png', 'svg', 'pdf', 'tikz', 'python', 'zip', 'csv', 'tsv', 'preview'];

/** Options of an export; each format reads its own (exporters.ts, ExportModal.tsx). */
export interface ExportOpts {
  isSiteDark: boolean;
  transparentBg: boolean;
  /** PNG: dots per inch (150, 300 or 600); `widthPx`: its base width (960 when left out). */
  dpi?: number;
  widthPx?: number;
  /** PDF: the page width in points. */
  widthPt?: number;
  /** ZIP: the files' base name. */
  name?: string;
  /** Text formats: at most this many characters are sent (`length` gives the whole length). */
  limit?: number;
  /** `preview`: the picture's CSS size and device pixel ratio, and the X unit it labels. */
  size?: { w: number; h: number };
  dpr?: number;
  xUnit?: string;
}

export type RequestType = Request['type'];

export interface ChannelMeta {
  id: string;
  name: string;
  unit: string;
  kind: 'analog' | 'digital';
  precision: 'f64' | 'f32';
  length: number;
  /** Raw bounds and smallest positive value, once the pyramid is complete. */
  min?: number;
  max?: number;
  minPositive?: number;
}

export interface DatasetMeta {
  id: string;
  name: string;
  runLabel: string;
  rev: number;
  xName: string;
  xUnit: string;
  /** `first`, `last`: the times of the first and last sample (NaN when there is none). */
  time: { kind: 'uniform' | 'samples'; n: number; t0?: number; dt?: number; sorted: boolean; min: number; max: number; first: number; last: number; maxError: number };
  channels: ChannelMeta[];
  bytes: number;
  warnings: string[];
  precision: 'f64' | 'f32';
  precisionSetting: PrecisionSetting;
}

export interface HoverSample {
  traceId: string;
  y: number;
  digitalValue?: string;
}

export interface SnapAnswer {
  x: number;
  y: number;
  px: number;
  py: number;
  traceId: string | null;
  subplot: number;
  yAxis: 'left' | 'right';
}

export interface CursorRow {
  traceId: string;
  ya: number;
  yb: number;
  dy: number;
  slope: number;
}

export type Reply =
  | { v: number; type: 'ready'; offscreen: boolean; fonts: number }
  | {
      v: number;
      type: 'frame';
      seq: number;
      docRev: number;
      /** `ImageBitmap` from the worker; the canvas itself from the page's fallback core. */
      bitmap: { width: number; height: number };
      layout: LayoutSnapshot;
      ms: number;
      /** Pyramid progress over every dataset, 0–1. */
      built: number;
    }
  /** `range`: the whole X range drawn, null when there is none (the minimap is then hidden). */
  | { v: number; type: 'minimap'; seq: number; bitmap: { width: number; height: number }; range: [number, number] | null; built: number }
  | { v: number; type: 'hover'; seq: number; x: number; samples: HoverSample[] | null; snap: SnapAnswer | null; hit: { traceId: string; dist: number } | null }
  | {
      v: number;
      type: 'cursorSamples';
      seq: number;
      a: { traceId: string | null; y: number };
      b: { traceId: string | null; y: number };
      rows: CursorRow[];
    }
  | { v: number; type: 'result'; job: number; key: AnalysisKey | null; value: unknown }
  | { v: number; type: 'cancelled'; job: number }
  | { v: number; type: 'progress'; job: number; datasetId: string; built: number; n: number }
  /** P4a: a streaming load's bytes read of `total`, data rows so far and the share of their pyramids built. */
  | { v: number; type: 'loadProgress'; job: number; bytes: number; total: number; rows: number; built: number }
  /**
   * P4b: the early overview of a streaming load: `lanes` holds min and max of `width` columns over `estRows` rows for
   * each of up to four channels (`lanes.length / (2 · width)`), NaN where no row is read yet.
   */
  | { v: number; type: 'loadPreview'; job: number; rows: number; estRows: number; width: number; lanes: Float32Array }
  | { v: number; type: 'meta'; job: number; meta: DatasetMeta }
  | { v: number; type: 'slice'; job: number; values: Float64Array | Float32Array }
  | { v: number; type: 'error'; job?: number; code: string; message: string; params?: Record<string, string> }
  | { v: number; type: 'idle'; seq: number }
  | { v: number; type: 'series'; job: number; series: SeriesPart[] }
  | { v: number; type: 'fftHandoff'; job: number; value: FftHandoffBuild }
  | { v: number; type: 'stored'; job: number; ms: number; bytes: number; written: number; clearedLegacy: boolean }
  | { v: number; type: 'datasetShell'; job: number; dataset: DatasetShell }
  /** An export: `text` (cut at `opts.limit`, `length` the whole), `bytes` (PDF, ZIP), `blob` (PNG) or `image` (preview). */
  | { v: number; type: 'exported'; job: number; text?: string; length?: number; bytes?: Uint8Array; blob?: Blob; image?: { width: number; height: number } }
  | {
      v: number;
      type: 'restored';
      job: number;
      /** `none` when nothing is stored. */
      form: 'native' | 'legacy' | 'none';
      /** The workspace without sample arrays (`datasets: []`), for `checkWorkspace` with the metadata; null when none. */
      json: string | null;
      /** The restored datasets in the workspace's order (each also announced by `meta`). */
      datasetIds: string[];
      metas: DatasetMeta[];
      /** Datasets left out or values reset by the checks. */
      repairs: number;
    };

/** One trace's points of a `series` reply (copies, transferred). */
export interface SeriesPart {
  traceId: string;
  xs: Float64Array;
  ys: Float64Array;
  mode: 'raw' | 'columns';
}

export type ReplyType = Reply['type'];

/** A checked message: `msg` when `ok`; otherwise why, and whether only its type was unknown (then it is ignored). */
export interface Checked<T> {
  ok: boolean;
  msg: T | null;
  why: string;
  unknown: boolean;
}

const refuse = <T = never>(why: string, unknown = false): Checked<T> => ({ ok: false, msg: null as T | null, why, unknown });

const REQUEST_TYPES: readonly RequestType[] = [
  'hello', 'doc', 'frame', 'hover', 'cursors', 'analyse', 'cancel', 'slice', 'load', 'formula', 'dataset', 'remove', 'idle', 'series', 'fftHandoff', 'store.save', 'store.restore', 'datasetShell', 'sliceDigital', 'minimap', 'export',
];
const REPLY_TYPES: readonly ReplyType[] = [
  'ready', 'frame', 'hover', 'cursorSamples', 'result', 'cancelled', 'progress', 'loadProgress', 'loadPreview', 'meta', 'slice', 'error', 'idle', 'series', 'fftHandoff', 'stored', 'restored', 'datasetShell', 'minimap', 'exported',
];
const SNAP_MODES: readonly CursorSnapMode[] = ['free', 'selected', 'closest'];
const L = PROTOCOL_LIMITS;

/** A strict reader: every problem is noted; the message is refused when there is any. */
class Strict {
  readonly c = new Checker();
  constructor(readonly o: Obj) {}
  get bad(): boolean {
    return this.c.count > 0;
  }
  why(): string {
    return this.c.notes.join('; ');
  }
  miss(k: string): boolean {
    if (own(this.o, k) !== undefined) return false;
    this.c.fix(k, 'missing');
    return true;
  }
  num(k: string, min: number, max: number): number {
    return this.miss(k) ? NaN : this.c.num(k, own(this.o, k), NaN, min, max);
  }
  /** A safe integer ≥ 0 (seq, job, rev). */
  count(k: string): number {
    const v = own(this.o, k);
    if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0) this.c.fix(k, 'not a safe integer ≥ 0');
    return v as number;
  }
  bool(k: string): boolean {
    const v = own(this.o, k);
    if (typeof v !== 'boolean') this.c.fix(k, 'not a boolean');
    return v === true;
  }
  /** A string id of at most 200 characters, or `null` when `nullable` and null. */
  id(k: string, nullable = false): string | null {
    const v = own(this.o, k);
    if (nullable && (v === null || v === undefined)) return null;
    if (typeof v !== 'string' || v.length === 0 || v.length > L.maxId) this.c.fix(k, 'not an id');
    return typeof v === 'string' ? v : null;
  }
  str(k: string, max: number): string {
    const v = own(this.o, k);
    if (typeof v !== 'string' || v.length > max) this.c.fix(k, `not text of at most ${max}`);
    return typeof v === 'string' ? v : '';
  }
  pick<T extends string>(k: string, list: readonly T[]): T {
    const v = own(this.o, k);
    if (!list.includes(v as T)) this.c.fix(k, 'not one of the choices');
    return v as T;
  }
  /** A list of at most `max` ids. */
  ids(k: string, max: number): string[] {
    const v = own(this.o, k);
    if (!Array.isArray(v) || v.length > max || !v.every((x) => typeof x === 'string' && x.length > 0 && x.length <= L.maxId)) {
      this.c.fix(k, `not a list of at most ${max} ids`);
      return [];
    }
    return v.slice() as string[];
  }
  sub(k: string): Strict | null {
    const v = own(this.o, k);
    if (!isPlainObject(v)) {
      this.c.fix(k, 'not an object');
      return null;
    }
    const s = new Strict(v);
    return s;
  }
  /** Joins a nested reader's problems into this one. */
  join(s: Strict | null, prefix: string): void {
    if (s) for (const n of s.c.notes) this.c.fix(prefix, n);
  }
}

function head(raw: unknown, types: readonly string[]): Checked<Obj> {
  if (!isPlainObject(raw)) return refuse('not an object');
  if (own(raw, 'v') !== PROTOCOL_VERSION) return refuse(`protocol version is not ${PROTOCOL_VERSION}`);
  const type = own(raw, 'type');
  if (typeof type !== 'string' || !types.includes(type)) return refuse(`unknown type ${String(type).slice(0, 40)}`, true);
  return { ok: true, msg: raw, why: '', unknown: false };
}

const done = <T>(s: Strict, msg: T): Checked<T> => (s.bad ? refuse(s.why()) : { ok: true, msg, why: '', unknown: false });

function checkKey(s: Strict, k: string): AnalysisKey | null {
  const o = s.sub(k);
  if (!o) return null;
  const key: AnalysisKey = {
    kind: o.pick('kind', ANALYSIS_KINDS),
    traceId: o.id('traceId') ?? '',
    dataRev: o.count('dataRev'),
    range: null,
  };
  const ref = own(o.o, 'refTraceId');
  if (ref !== undefined) key.refTraceId = o.id('refTraceId') ?? undefined;
  const range = own(o.o, 'range');
  if (range !== null && range !== undefined) {
    const ok = Array.isArray(range) && range.length === 2 && range.every((x) => x === null || (typeof x === 'number' && Number.isFinite(x)));
    if (!ok) o.c.fix('range', 'not [number | null, number | null]');
    else key.range = [range[0] as number | null, range[1] as number | null];
  }
  const params = own(o.o, 'params');
  if (params !== undefined) {
    let json = '';
    try {
      json = JSON.stringify(params) ?? '';
    } catch {
      json = '';
    }
    if (!isPlainObject(params) || json.length > L.maxParamsJson) o.c.fix('params', 'not a small object');
    else {
      // Cleaned as a figure's parts are (a repair here is fine: the page sends its own figure's parts).
      const f = checkFigure(new Checker(), 'params', { eye: own(params, 'eye'), regression: own(params, 'regression') });
      key.params = {};
      if (own(params, 'eye') !== undefined) key.params.eye = f.eye;
      if (own(params, 'regression') !== undefined) key.params.regression = f.regression;
      const at = own(params, 'at');
      if (at !== undefined) {
        const a = isPlainObject(at) ? (at as Obj) : null;
        const x = a ? own(a, 'x') : undefined;
        const edge = a ? own(a, 'edge') : undefined;
        const dir = a ? own(a, 'dir') : undefined;
        const ext = a ? own(a, 'extremum') : undefined;
        const ok =
          !!a &&
          typeof x === 'number' &&
          Number.isFinite(x) &&
          (edge === undefined || edge === 'rising' || edge === 'falling') &&
          (dir === undefined || dir === 'left' || dir === 'right') &&
          (ext === undefined || ext === 'peak' || ext === 'pit');
        if (!ok) o.c.fix('params', 'at: not { x, edge?, dir?, extremum? }');
        else {
          key.params.at = { x: x as number };
          if (edge !== undefined) key.params.at.edge = edge as 'rising' | 'falling';
          if (dir !== undefined) key.params.at.dir = dir as 'left' | 'right';
          if (ext !== undefined) key.params.at.extremum = ext as 'peak' | 'pit';
        }
      }
    }
  }
  s.join(o, k);
  return key;
}

/**
 * A `PlotDataset` in the form `checkDataset` reads (a workspace's: a uniform `time` or the times as `x`, the format
 * at the top), so a dataset the page hands over is checked by the same rules as one in a file.
 */
function workspaceForm(v: unknown): unknown {
  if (!isPlainObject(v)) return v;
  const time = own(v, 'time') as { kind?: unknown; values?: unknown } | undefined;
  const source = own(v, 'source') as { format?: unknown } | undefined;
  const out: Obj = { ...v, format: source?.format };
  if (time && time.kind === 'samples') {
    out.x = time.values;
    delete out.time;
  } else if (!time || time.kind !== 'uniform') delete out.time;
  return out;
}

/** Checks a page → worker message (M1, M2). Unknown types come back with `unknown: true` and are ignored. */
export function checkRequest(raw: unknown): Checked<Request> {
  const h = head(raw, REQUEST_TYPES);
  if (!h.ok) return h as Checked<never>;
  const o = h.msg as Obj;
  const s = new Strict(o);
  const v = PROTOCOL_VERSION;
  const type = own(o, 'type') as RequestType;
  switch (type) {
    case 'hello':
      return done(s, { v, type, offscreen: own(o, 'offscreen') === true });
    case 'idle':
      return done(s, { v, type, seq: s.count('seq') });
    case 'datasetShell':
      return done(s, { v, type, job: s.count('job'), datasetId: s.id('datasetId') ?? '' });
    case 'export': {
      const job = s.count('job');
      const format = s.pick('format', EXPORT_FORMATS);
      if (!isPlainObject(own(o, 'figure'))) s.c.fix('figure', 'not an object');
      const oo = s.sub('opts');
      if (s.bad || !oo) return done(s, null as never);
      const c = new Checker();
      const figure = checkFigure(c, 'figure', own(o, 'figure'));
      const view = checkView(c, 'view', own(o, 'view'));
      const cursors = checkCursors(c, 'cursors', own(o, 'cursors'));
      if (!view || c.count > 0) s.c.fix('figure', 'not a figure, view and cursors');
      const opts: ExportOpts = { isSiteDark: oo.bool('isSiteDark'), transparentBg: oo.bool('transparentBg') };
      const optNum = (k: 'dpi' | 'widthPx' | 'widthPt' | 'limit' | 'dpr', min: number, max: number) => {
        if (own(oo.o, k) !== undefined) opts[k] = oo.num(k, min, max);
      };
      optNum('dpi', 72, 600);
      optNum('widthPx', 1, L.maxSide);
      optNum('widthPt', 1, 14400);
      optNum('limit', 0, WORKSPACE_LIMITS.maxText);
      optNum('dpr', L.minDpr, L.maxDpr);
      if (own(oo.o, 'name') !== undefined) opts.name = oo.str('name', WORKSPACE_LIMITS.maxLabel);
      if (own(oo.o, 'xUnit') !== undefined) opts.xUnit = oo.str('xUnit', WORKSPACE_LIMITS.maxLabel);
      const size = own(oo.o, 'size') !== undefined ? oo.sub('size') : null;
      if (size) opts.size = { w: size.num('w', 1, L.maxSide), h: size.num('h', 1, L.maxSide) };
      oo.join(size, 'size');
      s.join(oo, 'opts');
      return done(s, { v, type, job, format, figure, view: view as FigureView, cursors, opts });
    }
    case 'doc': {
      const rev = s.count('rev');
      const tracesRaw = own(o, 'traces');
      if (!Array.isArray(tracesRaw) || tracesRaw.length > WORKSPACE_LIMITS.maxTraces) s.c.fix('traces', 'not a list of traces');
      if (!isPlainObject(own(o, 'figure'))) s.c.fix('figure', 'not an object');
      if (s.bad) return done(s, null as never);
      const c = new Checker();
      const figure = checkFigure(c, 'figure', own(o, 'figure'));
      const traces: TraceConfig[] = [];
      (tracesRaw as unknown[]).forEach((t, i) => {
        const tr = checkTrace(c, `traces[${i}]`, t);
        if (tr) traces.push(tr);
      });
      const wf = own(o, 'waterfallOffset');
      const msg: Request = { v, type, rev, figure, traces, isSiteDark: own(o, 'isSiteDark') === true };
      if (wf !== undefined) msg.waterfallOffset = s.num('waterfallOffset', -Number.MAX_VALUE, Number.MAX_VALUE);
      return done(s, msg);
    }
    case 'frame': {
      const seq = s.count('seq');
      const docRev = s.count('docRev');
      const size = s.sub('size');
      const w = size ? size.num('w', 1, L.maxSide) : NaN;
      const hh = size ? size.num('h', 1, L.maxSide) : NaN;
      s.join(size, 'size');
      const dpr = s.num('dpr', L.minDpr, L.maxDpr);
      if (!s.bad && Math.round(w * dpr) * Math.round(hh * dpr) > L.maxDevicePixels) s.c.fix('size', 'more than 32 M device pixels');
      const vc = new Checker();
      const view = checkView(vc, 'view', own(o, 'view'));
      if (!view || vc.count > 0) s.c.fix('view', 'not a view');
      const msg: Request = { v, type, seq, docRev, view: view as FigureView, size: { w, h: hh }, dpr, hoveredTraceId: s.id('hoveredTraceId', true) };
      if (own(o, 'cursors') !== undefined) {
        const cc = new Checker();
        msg.cursors = checkCursors(cc, 'cursors', own(o, 'cursors'));
        if (cc.count > 0) s.c.fix('cursors', 'not cursors');
      }
      return done(s, msg);
    }
    case 'hover': {
      const want = s.sub('want');
      const msg: Request = {
        v,
        type,
        seq: s.count('seq'),
        px: s.num('px', -L.maxSide, 2 * L.maxSide),
        py: s.num('py', -L.maxSide, 2 * L.maxSide),
        snapMode: s.pick('snapMode', SNAP_MODES),
        selectedTraceId: s.id('selectedTraceId', true),
        want: { samples: want?.bool('samples') ?? false, snap: want?.bool('snap') ?? false, hit: want?.bool('hit') ?? false },
      };
      s.join(want, 'want');
      return done(s, msg);
    }
    case 'cursors':
      return done(s, {
        v,
        type,
        seq: s.count('seq'),
        a: s.num('a', -Number.MAX_VALUE, Number.MAX_VALUE),
        b: s.num('b', -Number.MAX_VALUE, Number.MAX_VALUE),
        aTraceId: s.id('aTraceId', true),
        bTraceId: s.id('bTraceId', true),
        snapMode: s.pick('snapMode', SNAP_MODES),
        activeTraceId: s.id('activeTraceId', true),
        rows: own(o, 'rows') === true,
      });
    case 'analyse': {
      const job = s.count('job');
      const key = checkKey(s, 'key');
      return done(s, { v, type, job, key: key as AnalysisKey });
    }
    case 'cancel':
      return done(s, { v, type, job: s.count('job') });
    case 'slice': {
      const msg: Request = {
        v,
        type,
        job: s.count('job'),
        datasetId: s.id('datasetId') ?? '',
        channelId: s.id('channelId', true),
        i0: s.count('i0'),
        i1: s.count('i1'),
      };
      if (!s.bad && !(msg.i1 >= msg.i0 && msg.i1 - msg.i0 <= L.maxSlice)) s.c.fix('i1', 'not in i0..i0 + 2^24');
      return done(s, msg);
    }
    case 'load': {
      const data = own(o, 'data');
      const isBlob = typeof Blob !== 'undefined' && data instanceof Blob;
      if (!(data instanceof ArrayBuffer) && typeof data !== 'string' && !isBlob) s.c.fix('data', 'not bytes, a file or text');
      const msg: Request = {
        v,
        type,
        job: s.count('job'),
        name: s.str('name', WORKSPACE_LIMITS.maxLabel),
        data: data as ArrayBuffer,
        precision: s.pick('precision', PRECISION_SETTINGS),
      };
      if (own(o, 'runLabel') !== undefined) msg.runLabel = s.str('runLabel', WORKSPACE_LIMITS.maxLabel);
      if (own(o, 'csvMapping') !== undefined) {
        if (!isPlainObject(own(o, 'csvMapping'))) s.c.fix('csvMapping', 'not an object');
        else msg.csvMapping = own(o, 'csvMapping') as CsvMappingConfig;
      }
      if (msg.type === 'load') {
        if (own(o, 'progress') !== undefined) msg.progress = s.bool('progress');
        if (own(o, 'decimalComma') !== undefined) msg.decimalComma = s.bool('decimalComma');
        if (own(o, 'delimiter') !== undefined) msg.delimiter = s.pick('delimiter', DELIMITERS);
        if (own(o, 'badLines') !== undefined) msg.badLines = s.pick('badLines', BAD_LINES);
        if (own(o, 'replaceId') !== undefined) msg.replaceId = s.id('replaceId') ?? undefined;
        if (own(o, 'maxArrayBytes') !== undefined) msg.maxArrayBytes = s.count('maxArrayBytes');
      }
      return done(s, msg);
    }
    case 'formula': {
      const msg: Request = {
        v,
        type,
        job: s.count('job'),
        expression: s.str('expression', L.maxExpression),
        datasetId: s.id('datasetId') ?? '',
        datasetIds: s.ids('datasetIds', WORKSPACE_LIMITS.maxDatasets),
      };
      if (own(o, 'store') !== undefined) {
        const st = s.sub('store');
        if (st) msg.store = { channelId: st.id('channelId') ?? '', name: st.str('name', WORKSPACE_LIMITS.maxLabel), unit: st.str('unit', WORKSPACE_LIMITS.maxLabel) };
        s.join(st, 'store');
      }
      return done(s, msg);
    }
    case 'sliceDigital':
      return done(s, { v, type, job: s.count('job'), traceId: s.id('traceId') ?? '', datasetId: s.id('datasetId') ?? '', channelId: s.id('channelId') ?? '' });
    case 'minimap': {
      const size = s.sub('size');
      const w = size ? size.num('w', 1, L.maxSide) : NaN;
      const hh = size ? size.num('h', 1, L.maxSide) : NaN;
      s.join(size, 'size');
      return done(s, { v, type, seq: s.count('seq'), size: { w, h: hh }, dpr: s.num('dpr', L.minDpr, L.maxDpr) });
    }
    case 'dataset': {
      const c = new Checker();
      let ds: PlotDataset | null = null;
      try {
        ds = checkDataset(c, 'dataset', workspaceForm(own(o, 'dataset')));
        const src = own(o, 'dataset') as { source?: { filename?: unknown; bytes?: unknown } };
        if (ds && typeof src.source?.filename === 'string' && src.source.filename.length <= WORKSPACE_LIMITS.maxLabel) ds.source.filename = src.source.filename;
        if (ds && typeof src.source?.bytes === 'number' && Number.isSafeInteger(src.source.bytes) && src.source.bytes >= 0) ds.source.bytes = src.source.bytes;
      } catch (err) {
        s.c.fix('dataset', err instanceof Error ? err.message : 'too large');
      }
      if (!ds || c.count > 0) s.c.fix('dataset', `not a dataset${c.notes.length ? `: ${c.notes.slice(0, 3).join('; ')}` : ''}`);
      return done(s, { v, type, dataset: ds as PlotDataset });
    }
    case 'remove':
      return done(s, { v, type, datasetId: s.id('datasetId') ?? '' });
    case 'series': {
      const traceIds = s.ids('traceIds', L.maxSeriesTraces);
      const xMin = s.num('xMin', -Number.MAX_VALUE, Number.MAX_VALUE);
      const xMax = s.num('xMax', -Number.MAX_VALUE, Number.MAX_VALUE);
      const columns = s.num('columns', 1, L.maxColumns);
      return done(s, { v, type, job: s.count('job'), traceIds, xMin, xMax, columns });
    }
    case 'fftHandoff': {
      const range = own(o, 'range');
      const ok = Array.isArray(range) && range.length === 2 && range.every((x) => x === null || (typeof x === 'number' && Number.isFinite(x)));
      if (!ok) s.c.fix('range', 'not [number | null, number | null]');
      const msg: Request = {
        v,
        type,
        job: s.count('job'),
        traceId: s.id('traceId') ?? '',
        range: ok ? [range[0] as number | null, range[1] as number | null] : [null, null],
        xUnit: s.str('xUnit', WORKSPACE_LIMITS.maxLabel),
      };
      return done(s, msg);
    }
    case 'store.save':
      return done(s, { v, type, job: s.count('job'), json: s.str('json', L.maxStoreJson), datasetIds: s.ids('datasetIds', WORKSPACE_LIMITS.maxDatasets) });
    case 'store.restore': {
      const list = own(o, 'legacy');
      const legacy: string[] = [];
      if (list !== undefined) {
        if (!Array.isArray(list) || list.length > L.maxLegacyTexts || !list.every((t) => typeof t === 'string' && t.length <= L.maxStoreJson)) s.c.fix('legacy', 'not a short list of texts');
        else legacy.push(...(list as string[]));
      }
      return done(s, { v, type, job: s.count('job'), legacy });
    }
  }
}

export interface ReplyExpect {
  /** The device size of the frame request in flight: a frame of another size is refused (M2). */
  device?: { width: number; height: number };
  /** Require an `ImageBitmap` (worker host); the fallback core sends its canvas. */
  imageBitmap?: boolean;
  /** The length of the slice asked for: a longer array is refused. */
  sliceLength?: number;
}

const isTyped = (x: unknown): x is Float64Array | Float32Array => x instanceof Float64Array || x instanceof Float32Array;

/** Checks a worker → page message: version, known type, ids and sequence numbers, frame bitmaps and slice arrays. */
export function checkReply(raw: unknown, expect: ReplyExpect = {}): Checked<Reply> {
  const h = head(raw, REPLY_TYPES);
  if (!h.ok) return h as Checked<never>;
  const o = h.msg as Obj;
  const s = new Strict(o);
  const type = own(o, 'type') as ReplyType;
  switch (type) {
    case 'frame': {
      s.count('seq');
      s.count('docRev');
      const bm = own(o, 'bitmap') as { width?: unknown; height?: unknown } | null;
      if (expect.imageBitmap && !(typeof ImageBitmap !== 'undefined' && bm instanceof ImageBitmap)) s.c.fix('bitmap', 'not an ImageBitmap');
      else if (!bm || typeof bm !== 'object' || !Number.isSafeInteger(bm.width) || !Number.isSafeInteger(bm.height)) s.c.fix('bitmap', 'no size');
      if (bm && expect.device && (bm.width !== expect.device.width || bm.height !== expect.device.height)) s.c.fix('bitmap', 'not the requested device size');
      if (!isPlainObject(own(o, 'layout'))) s.c.fix('layout', 'not a layout');
      s.num('ms', 0, Number.MAX_VALUE);
      s.num('built', 0, 1);
      break;
    }
    case 'minimap': {
      s.count('seq');
      const bm = own(o, 'bitmap') as { width?: unknown; height?: unknown } | null;
      if (expect.imageBitmap && !(typeof ImageBitmap !== 'undefined' && bm instanceof ImageBitmap)) s.c.fix('bitmap', 'not an ImageBitmap');
      else if (!bm || typeof bm !== 'object' || !Number.isSafeInteger(bm.width) || !Number.isSafeInteger(bm.height)) s.c.fix('bitmap', 'no size');
      if (bm && expect.device && (bm.width !== expect.device.width || bm.height !== expect.device.height)) s.c.fix('bitmap', 'not the requested device size');
      const range = own(o, 'range');
      if (range !== null && !(Array.isArray(range) && range.length === 2 && range.every((x) => typeof x === 'number' && Number.isFinite(x)))) s.c.fix('range', 'not [number, number] or null');
      s.num('built', 0, 1);
      break;
    }
    case 'hover':
    case 'cursorSamples':
    case 'idle':
      s.count('seq');
      break;
    case 'datasetShell': {
      s.count('job');
      const ds = own(o, 'dataset') as { id?: unknown; channels?: unknown; time?: unknown } | null;
      if (!isPlainObject(ds) || typeof ds?.id !== 'string' || !Array.isArray(ds.channels) || !isPlainObject(ds.time)) s.c.fix('dataset', 'not a dataset');
      break;
    }
    case 'exported': {
      s.count('job');
      const text = own(o, 'text');
      const bytes = own(o, 'bytes');
      const blob = own(o, 'blob');
      const image = own(o, 'image') as { width?: unknown; height?: unknown } | undefined;
      if (text !== undefined && typeof text !== 'string') s.c.fix('text', 'not text');
      if (bytes !== undefined && !(bytes instanceof Uint8Array)) s.c.fix('bytes', 'not bytes');
      if (blob !== undefined && !(typeof Blob !== 'undefined' && blob instanceof Blob)) s.c.fix('blob', 'not a Blob');
      if (image !== undefined && !(image && Number.isSafeInteger(image.width) && Number.isSafeInteger(image.height))) s.c.fix('image', 'no size');
      break;
    }
    case 'result':
    case 'cancelled':
    case 'meta':
      s.count('job');
      break;
    case 'progress':
      s.count('job');
      s.id('datasetId');
      s.num('built', 0, 1);
      break;
    case 'loadProgress':
      s.count('job');
      s.count('bytes');
      s.count('total');
      s.count('rows');
      s.num('built', 0, 1);
      break;
    case 'loadPreview': {
      s.count('job');
      s.count('rows');
      s.count('estRows');
      const width = s.count('width');
      const lanes = own(o, 'lanes');
      if (!(lanes instanceof Float32Array) || width < 1 || width > 2048 || lanes.length % (2 * width) !== 0 || lanes.length > 8 * width) s.c.fix('lanes', 'not a preview');
      break;
    }
    case 'slice': {
      s.count('job');
      const values = own(o, 'values');
      if (!isTyped(values)) s.c.fix('values', 'not a typed array');
      else if (expect.sliceLength !== undefined && values.length > expect.sliceLength) s.c.fix('values', 'longer than asked');
      break;
    }
    case 'error':
      if (own(o, 'job') !== undefined) s.count('job');
      s.str('code', 64);
      s.str('message', WORKSPACE_LIMITS.maxText);
      break;
    case 'ready':
      s.bool('offscreen');
      break;
    case 'series': {
      s.count('job');
      const list = own(o, 'series');
      const ok =
        Array.isArray(list) &&
        list.length <= L.maxSeriesTraces &&
        list.every((p) => isPlainObject(p) && typeof p.traceId === 'string' && p.xs instanceof Float64Array && p.ys instanceof Float64Array && p.xs.length === p.ys.length);
      if (!ok) s.c.fix('series', 'not a list of { traceId, xs, ys } of equal lengths');
      break;
    }
    case 'fftHandoff': {
      s.count('job');
      const value = own(o, 'value');
      const pl = isPlainObject(value) ? own(value, 'payload') : undefined;
      if (!isPlainObject(value) || typeof value.ok !== 'boolean') s.c.fix('value', 'not a handoff result');
      else if (pl !== undefined && !(isPlainObject(pl) && Array.isArray(pl.samples) && pl.samples.length <= MAX_HANDOFF_SAMPLES && typeof pl.sampleRateHz === 'number')) s.c.fix('value', 'payload too large or malformed');
      break;
    }
    case 'stored':
      s.count('job');
      s.count('bytes');
      break;
    case 'restored': {
      s.count('job');
      const json = own(o, 'json');
      if (json !== null && typeof json !== 'string') s.c.fix('json', 'not text or null');
      s.ids('datasetIds', WORKSPACE_LIMITS.maxDatasets);
      if (!Array.isArray(own(o, 'metas'))) s.c.fix('metas', 'not a list');
      break;
    }
  }
  return done(s, o as unknown as Reply);
}
