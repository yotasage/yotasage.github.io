/**
 * The data worker's message protocol (P3b2; designed in docs/plotter/notes-P3a.md §2) and its checks (M1, M2 in
 * docs/plotter/security.md). Every message is `{ v, type, ... }`. `checkRequest` (checkRequest.ts, apart so the page
 * does not load the figure checks it never runs; P5) is what the worker (and the page's fallback core) runs on every
 * message before acting on it; `checkReply` is what the page runs on every reply.
 * Both follow `validate.ts`'s `Checker` style, but strictly: anything a `Checker` would have to repair makes the
 * message rejected, except the document's figure and traces, which are cleaned as a workspace's are (the same rules
 * `checkFigure` and `checkTrace` apply when a file is opened). Unknown types are ignored, never answered.
 */

import type { SpectrogramParams } from '../spectrogram';
import type { HarmonicParams } from '../harmonics';
import type { PacketQuery } from '../packetView';
import type { EdgeThreshold } from '../edges';
import type { AlignEdgeParams } from '../alignEdge';
import type { CsvMappingConfig } from '../csvMapper';
import type { PlotDataset } from '../data/dataset';
import type { DatasetShell } from '../data/shell';
import type { PrecisionSetting } from '../data/precision';
import type { FigureView } from '../figureView';
import type { LayoutSnapshot } from '../render/snapshot';
import type { SiteShade, CursorSnapMode, CursorState, FigureConfig, TraceConfig } from '../types';
import { Checker, WORKSPACE_LIMITS, isPlainObject, own, type Obj } from '../validate';
import { MAX_HANDOFF_COLUMNS, MAX_HANDOFF_SAMPLES, type FftHandoffBuild } from '../../waveforms/handoffBase';
import { RECENT_LIMITS, checkRecentInfos, type RecentInfo } from '../storage/recent';
import type { BadLinePolicy, Delimiter, RawSampleOptions } from '../../waveforms/stream';
import type { ProgressCount } from './sliced';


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

/**
 * O1a: `yFit` / `yFitLog` the Y bounds a Fit Y reads (log: smallest positive), `timing` how the trace's times are spaced; O1b: `sendPlan` what Send to FFT sends over the range.
 * N4a: `alignEdge` / `alignXcorr` the X shift that puts `traceId` on the reference `refTraceId` (alignEdge.ts, xcorr.ts).
 * N7a: `spectrogram` the STFT raster of the range (spectrogram.ts, `params.spectrogram`), `harmonics` the harmonic and peak
 * table of the range's spectrum (harmonics.ts, `params.harmonics`).
 * N2a: `sweepEnvelope` the min and max across the runs of a stepped trace (sweep.ts `Envelope`), `sweepTable` each run's
 * measurements against its parameter values (`SweepRow[]`); `params.sweep.runs` the runs chosen (absent: every run). BL769: `stats` with `params.sweep` is over the shown runs.
 */
export type AnalysisKind = 'measurements' | 'delay' | 'eye' | 'stats' | 'fit' | 'rangeY' | 'matrixRow' | 'edge' | 'extremum' | 'peaks' | 'riseNote' | 'yFit' | 'yFitLog' | 'timing' | 'sendPlan' | 'bodeMargins' | 'edges' | 'alignEdge' | 'alignXcorr' | 'spectrogram' | 'harmonics' | 'sweepEnvelope' | 'sweepTable';
export const ANALYSIS_KINDS: readonly AnalysisKind[] = ['measurements', 'delay', 'eye', 'stats', 'fit', 'rangeY', 'matrixRow', 'edge', 'extremum', 'peaks', 'riseNote', 'yFit', 'yFitLog', 'timing', 'sendPlan', 'bodeMargins', 'edges', 'alignEdge', 'alignXcorr', 'spectrogram', 'harmonics', 'sweepEnvelope', 'sweepTable'];

/**
 * Where a search starts (P3c3a): `edge` looks right of `x` for the next `edge` crossing of the range's mid level,
 * `extremum` for the next `extremum` (peak or pit) towards `dir`.
 */
export interface SearchAt {
  x: number;
  edge?: 'rising' | 'falling';
  dir?: 'left' | 'right';
  extremum?: 'peak' | 'pit';
  /** BL765: the marker's Y, which says which run of a family it stands on. */
  y?: number;
}

/**
 * What an analysis job computes. `dataRev` is the trace's dataset revision when the page asked: a key whose
 * revision is not the current one is answered with the error `stale`, so a cached result is always exact.
 * `params` holds the figure parts the kind reads (`eye`, `regression`), cleaned as a figure's.
 */
export interface AnalysisKey {
  kind: AnalysisKind;
  traceId: string;
  /** The delay's reference trace; the phase trace of `bodeMargins` (N6). */
  refTraceId?: string;
  dataRev: number;
  /** `send`: the Send to FFT options a `sendPlan` counts with (O1d-2: `reduceTo` samples by decimation, the uniform grid's `rate` per X unit for an uneven axis; O1e: `others`, further traces sent as columns; BL758: `run`, the run of a family sent, absent: the first shown). */
  /** O2a `edges`: the counter's threshold mode and the most edge times of each direction returned (edges.ts). */
  /** N4a `align`: the edge alignment's rule (alignEdge.ts); `xcorr`: the largest lag searched (X units; null: half the range). */
  params?: { eye?: FigureConfig['eye']; regression?: FigureConfig['regression']; at?: SearchAt; send?: { reduceTo: number | null; rate: number | null; others?: string[]; run?: number }; edges?: { threshold: EdgeThreshold; cap?: number }; align?: AlignEdgeParams; xcorr?: { maxLag: number | null }; spectrogram?: Partial<SpectrogramParams>; harmonics?: Partial<HarmonicParams>; sweep?: { runs?: number[] } };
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
      isSiteDark: SiteShade;
      /** O4b: the page's language (the day marks' weekdays); absent: English. */
      lang?: 'en' | 'nb';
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
      /** BL769: the runs the cursors snapped to (`CursorState.aRun`). */
      aRun?: number;
      bRun?: number;
      snapMode: CursorSnapMode;
      activeTraceId: string | null;
      /** Rows of the cursor table (every visible analog trace), as the Measurements tab shows them. */
      rows: boolean;
    }
  | { v: number; type: 'analyse'; job: number; key: AnalysisKey }
  | { v: number; type: 'cancel'; job: number }
  /** O3b: the harness's slow machine (`window.__plotter.slow`): each job step and each pause of a read takes `ms` more (0 to 50). */
  | { v: number; type: 'slow'; ms: number }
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
      /** N1r: the other file of an R&S RTB2000 header and data pair (`pairRtbFiles`), bytes or a file. */
      companion?: { name: string; data: ArrayBuffer | Blob };
      /** N1b-1: read as raw samples with the import error card's settings. */
      raw?: RawSampleOptions;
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
      /**
       * Keep the result as this channel of the dataset (replaced in place when it exists; raises its `rev`). N4a: a
       * result with its own X (`xcorr`, `tfmag`, `tfphase`, `tfcoh`: lag or frequency) is kept as this channel of the
       * dataset `axisDatasetId` instead (made or replaced, its time axis the result's X); without one it is refused.
       */
      store?: { channelId: string; name: string; unit: string; axisDatasetId?: string };
      /** N4a: the target's times shifted by this (the formula trace's own X offset), so the result sits on the samples it is drawn at. */
      gridOffset?: number;
    }
  /** The 1-bit digital dataset sliced from an analog trace, added as `datasetId` (P3c3a); replies `result { datasetId }`. */
  | { v: number; type: 'sliceDigital'; job: number; traceId: string; datasetId: string; channelId: string }
  /** N2b: several datasets of one circuit joined as one family (`joinRuns`), added as `datasetId`; replies `result { datasetId }`. */
  | { v: number; type: 'joinRuns'; job: number; datasetIds: string[]; datasetId: string; name: string }
  /** A small picture of every visible analog trace over the whole X range (the overview minimap, P3c3a). */
  | { v: number; type: 'minimap'; seq: number; size: { w: number; h: number }; dpr: number }
  | { v: number; type: 'dataset'; dataset: PlotDataset }
  | { v: number; type: 'remove'; datasetId: string }
  | { v: number; type: 'idle'; seq: number }
  /** The points to draw of each trace over `[xMin, xMax]` in `columns` columns (`traceSeries`): SVG, PDF, code export. */
  | { v: number; type: 'series'; job: number; traceIds: string[]; xMin: number; xMax: number; columns: number }
  /** The FFT tool's payload of a trace over `range` (`fftHandoffSteps`: every sample, or decimated to `reduceTo`; an uneven axis on a grid of `resampleRate` per X unit, null: its average). */
  | { v: number; type: 'fftHandoff'; job: number; traceId: string; range: [number | null, number | null]; xUnit: string; reduceTo: number | null; resampleRate: number | null; others?: string[]; pair?: boolean; run?: number }
  /** Saves the workspace JSON (without sample arrays) and the datasets it names, in this order. */
  | { v: number; type: 'store.save'; job: number; json: string; datasetIds: string[] }
  /** Restores the autosave; `legacy`: the page's `localStorage` copies, newest first (a worker cannot read them). */
  | { v: number; type: 'store.restore'; job: number; legacy: string[] }
  /** Recent files (X1, storage/recent.ts): the list; a file just read added; one opened again; one or all (`null`) removed. */
  | { v: number; type: 'recent.list'; job: number }
  | { v: number; type: 'recent.add'; job: number; datasetId: string; name: string; size: number; format: string }
  | { v: number; type: 'recent.open'; job: number; id: string }
  | { v: number; type: 'recent.remove'; job: number; id: string | null }
  /** What the page keeps of a dataset the core read, restored or changed (`shellOf`: no sample arrays, P3c3b). */
  | { v: number; type: 'datasetShell'; job: number; datasetId: string }
  /**
   * An export of the document's traces (P3c3b; `runExport`): the figure as frames send it (`figure` without the view,
   * `view`), the cursors and the format's options. Answered by `exported`.
   */
  | { v: number; type: 'export'; job: number; format: ExportFormat; figure: FigureConfig; view: FigureView; cursors: CursorState; opts: ExportOpts }
  /**
   * N10: a page of the packet table (lib/plotter/packets.ts) of the document's enabled decoders, filtered; with `find`
   * (a click on a decoder's ribbon) or `row`, the page holding that row. Answered by `result` with a `PacketPage`.
   */
  | ({ v: number; type: 'packets'; job: number } & PacketQuery);

export type ExportFormat = 'png' | 'svg' | 'pdf' | 'tikz' | 'python' | 'zip' | 'csv' | 'tsv' | 'preview' | 'bundle';
export const EXPORT_FORMATS: readonly ExportFormat[] = ['png', 'svg', 'pdf', 'tikz', 'python', 'zip', 'csv', 'tsv', 'preview', 'bundle'];

/** Options of an export; each format reads its own (exporters.ts, ExportModal.tsx). */
export interface ExportOpts {
  isSiteDark: boolean;
  transparentBg: boolean;
  /** PNG: dots per inch; `widthPx`: the figure's width in figure units (960 when left out), for every drawn format. */
  dpi?: number;
  widthPx?: number;
  /** E3b (a publication preset, exportPresets.ts): the height in figure units, the points per figure unit (the PDF's
   *  and SVG's printed size, the PNG's pixels per unit with `dpi`), the text size and widest line in figure units. */
  heightPx?: number;
  ptPerUnit?: number;
  textSize?: number;
  lineWidth?: number;
  /** PDF: the page width in points. */
  widthPt?: number;
  /** ZIP: the files' base name. */
  name?: string;
  /** Text formats: at most this many characters are sent (`length` gives the whole length). */
  limit?: number;
  /** `preview`: device pixels per figure unit (the PNG's drawing at that scale); `xUnit`: the X unit readouts label. */
  dpr?: number;
  xUnit?: string;
  /** E3a: PNG, SVG, PDF and the preview set their text in this publication font (fonts/registry.ts `PubFontId`). */
  pubFont?: string;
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
  /** BL769: of a family, the run it is on. */
  run?: number;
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
  /** O2b: a running job's share done (0–1), posted when it moved by at least `PROGRESS_STEP` (jobs.ts) since the last. */
  | { v: number; type: 'jobProgress'; job: number; done: number; count?: ProgressCount }
  /**
   * O2e: the frame's eye is being made in steps (its fold, mask or persistence picture; eyePrep.ts): its share
   * done, and `ready` once it is all there, when the page asks for the frame again.
   */
  | { v: number; type: 'eyePrep'; done: number; ready: boolean }
  /**
   * N7a: the frame's spectrogram is being made in steps (core.ts `specPrep`, worker/specCache.ts): its share done and,
   * once kept, `ready` (the page asks for the frame again; the frame meanwhile shows the last one stretched).
   */
  | { v: number; type: 'specPrep'; done: number; ready: boolean }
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
  /** `longestMs` (O2e): the longest drain of the data core (one task: frames, queries, a job slice) since the last `idle`. */
  | { v: number; type: 'idle'; seq: number; longestMs?: number }
  | { v: number; type: 'series'; job: number; series: SeriesPart[] }
  | { v: number; type: 'fftHandoff'; job: number; value: FftHandoffBuild }
  | { v: number; type: 'stored'; job: number; ms: number; bytes: number; written: number; clearedLegacy: boolean }
  /** The recent files after a `recent.*` request; `opened`: the dataset `recent.open` added (announced by `meta`). */
  | { v: number; type: 'recent'; job: number; entries: RecentInfo[]; added?: boolean; opened?: string }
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

export const refuse = <T = never>(why: string, unknown = false): Checked<T> => ({ ok: false, msg: null as T | null, why, unknown });

const REPLY_TYPES: readonly ReplyType[] = [
  'ready', 'frame', 'hover', 'cursorSamples', 'result', 'cancelled', 'progress', 'jobProgress', 'eyePrep', 'specPrep', 'loadProgress', 'loadPreview', 'meta', 'slice', 'error', 'idle', 'series', 'fftHandoff', 'stored', 'restored', 'datasetShell', 'minimap', 'exported', 'recent',
];
const L = PROTOCOL_LIMITS;

/** A strict reader: every problem is noted; the message is refused when there is any. */
export class Strict {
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

export function head(raw: unknown, types: readonly string[]): Checked<Obj> {
  if (!isPlainObject(raw)) return refuse('not an object');
  if (own(raw, 'v') !== PROTOCOL_VERSION) return refuse(`protocol version is not ${PROTOCOL_VERSION}`);
  const type = own(raw, 'type');
  if (typeof type !== 'string' || !types.includes(type)) return refuse(`unknown type ${String(type).slice(0, 40)}`, true);
  return { ok: true, msg: raw, why: '', unknown: false };
}

export const done = <T>(s: Strict, msg: T): Checked<T> => (s.bad ? refuse(s.why()) : { ok: true, msg, why: '', unknown: false });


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

/** O1e: a payload's further columns: at most MAX_HANDOFF_COLUMNS − 1 typed arrays as long as the first, every column within the budget. */
function moreOk(more: unknown, n: number): boolean {
  if (more === undefined) return true;
  return Array.isArray(more) && more.length < MAX_HANDOFF_COLUMNS && n * (more.length + 1) <= MAX_HANDOFF_SAMPLES && more.every((c) => (c instanceof Float64Array || c instanceof Float32Array) && c.length === n);
}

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
      if (own(o, 'longestMs') !== undefined) s.num('longestMs', 0, 1e9);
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
    case 'jobProgress': {
      s.count('job');
      s.num('done', 0, 1);
      // O3b: what the job counted (rows, items, bytes; an autosave restore's datasets).
      const c = own(o, 'count') === undefined ? null : s.sub('count');
      if (c) {
        c.count('n');
        c.count('of');
        c.pick('unit', ['bytes', 'rows', 'items']);
        if (own(c.o, 'sets') !== undefined) c.count('sets');
        s.join(c, 'count');
      }
      break;
    }
    case 'eyePrep':
    case 'specPrep':
      s.num('done', 0, 1);
      s.bool('ready');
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
      else if (pl !== undefined && !(isPlainObject(pl) && (pl.samples instanceof Float64Array || pl.samples instanceof Float32Array) && pl.samples.length <= MAX_HANDOFF_SAMPLES && typeof pl.sampleRateHz === 'number' && moreOk(pl.more, pl.samples.length))) s.c.fix('value', 'payload too large or malformed');
      break;
    }
    case 'stored':
      s.count('job');
      s.count('bytes');
      break;
    case 'recent': {
      s.count('job');
      const entries = own(o, 'entries');
      if (!Array.isArray(entries) || entries.length > RECENT_LIMITS.maxEntries || checkRecentInfos(entries).length !== entries.length) s.c.fix('entries', 'not a list of recent files');
      const opened = own(o, 'opened');
      if (opened !== undefined && (typeof opened !== 'string' || opened.length === 0 || opened.length > L.maxId)) s.c.fix('opened', 'not an id');
      break;
    }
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
