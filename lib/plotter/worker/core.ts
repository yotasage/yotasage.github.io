/**
 * The data core (P3b2; notes-P3a.md §1, §2, §5): the datasets with their revisions, the document snapshot, the
 * trace resolver, the base-layer frames, the pointer queries and the analysis jobs, behind the message protocol of
 * protocol.ts. It knows no global: `CoreEnv` gives it a surface to draw on, a way to post replies and a way to run
 * its drain as a new task. The worker (entry.ts) gives it an `OffscreenCanvas` and posts `ImageBitmap`s; the page's
 * fallback (host.ts `LocalHost`) gives it a canvas; Node tests give it the recording context.
 *
 * Messages only store themselves and schedule the drain. The drain answers, in this order: the newest `hover`, the
 * newest `cursors`, the newest `frame` (older ones are dropped: newest wins), then one slice of the oldest job, and
 * schedules itself again while work is left; `idle` is answered once nothing is.
 */

import { datasetBytes, type PlotDataset } from '../data/dataset';
import { cachedPyramid, getPyramid, minPositiveAll, progressiveBuilder, rangeMinMax, type PyramidBuilder } from '../data/pyramid';
import { axisLength, axisRange, axisSorted, timeAt } from '../data/timeAxis';
import { withView } from '../figureView';
import type { EyeNeeds, PlotLayout } from '../layout';
import { pxToFigureX } from '../layoutMap';
import { PacketTable } from '../packets';
import { canvasFigure, renderPlotBaseCanvas } from '../render/base';
import { renderMinimap } from '../render/minimap';
import type { Ctx2D } from '../render/ctx';
import { snapshotOf } from '../render/snapshot';
import { traceSampleAt } from '../traceData';
import { TraceResolver } from '../traceResolve';
import { styleTraceConfigs } from '../traceStyle';
import { resolvePlotTheme, type ResolvedTrace } from '../types';
import type { KvStore } from '../storage/kv';
import { WorkspaceStore, checkStored } from '../storage/workspace';
import { analysisJob } from './analysis';
import { eyeFoldKey, eyeFoldSl, eyeImageFor, eyeMaskFor } from './eyeFold';
import { SpecPrep } from './specPrep';
import { specHoverSamples } from '../specLookup';
import { scaledProgress } from './sliced';
import type { Steps } from '../scene/steps';
import { fftHandoffJob, seriesJob, sliceJob } from './exportJobs';
import { JobQueue, PROGRESS_STEP, type JobGen } from './jobs';
import { loadDataset } from './load';
import { LoadPreviewer, takePlaceOf } from './loadPreview';
import { waveformLimits, withWaveformLimits } from '../../waveforms/limits';
import { LoadCancelledError } from '../../waveforms/stream';
import { exportJob, type ExportOut } from './exportRun';
import { shellOf } from '../data/shell';
import { formulaOutcome, joinedDataset, slicedDigitalDataset, type FormulaOutcome } from './studioJobs';
import { checkRequest } from './checkRequest';
import { runRecent, type RecentCore } from './recentJobs';
import { PROTOCOL_VERSION, type AnalysisKey, type DatasetMeta, type Reply, type Request, type SeriesPart } from './protocol';
import type { FftHandoffBuild } from '../../waveforms/handoff';
import { hitTestTrace, resolveCursorSample, sampleAllVisibleAtX, snapPointToTrace } from './queries';
import { setDayMarkLang } from '../dayMarks';

/** A drawing surface of a frame's device size. `frame()` is what the reply carries (an `ImageBitmap`, a canvas). */
export interface Surface {
  ctx: Ctx2D;
  frame(): { width: number; height: number };
}

export interface CoreEnv {
  post(msg: Reply, transfer?: Transferable[]): void;
  /** A surface of `width × height` device pixels (it may be reused between frames). */
  surface(width: number, height: number): Surface;
  /** The minimap's surface, when frames must not share one (`LocalHost` reuses its frame canvas); else `surface`. */
  minimapSurface?(width: number, height: number): Surface;
  /** Runs `fn` as a new task (a `MessageChannel` post; not `setTimeout`, which is clamped after nesting). */
  schedule(fn: () => void): void;
  now?: () => number;
  /** Whether frames are bitmaps made off the page (the `ready` reply says so). */
  offscreen?: boolean;
  /** Notes about ignored or refused messages (dev only). */
  log?: (why: string) => void;
  /** Opens the autosave database (`openIdbKv`; a `MemoryKv` in tests). Without it, `store.*` answer `error`. */
  storage?: () => Promise<KvStore | null>;
  /** Waits before each chunk write (the page's idle period on `LocalHost`). */
  pause?: () => Promise<void>;
}

type Msg<T extends Request['type']> = Extract<Request, { type: T }>;

interface Stored {
  ds: PlotDataset;
  rev: number;
}

/** Samples a pyramid step covers (about 2–4 ms with the first touch of new level arrays). */
const PYRAMID_CHUNK = 1 << 19;
/** Time one step of the pyramid build may take before it yields (F52, U4a). */
const PYRAMID_STEP_MS = 2;

const isBitmap = (x: unknown): x is ImageBitmap => typeof ImageBitmap !== 'undefined' && x instanceof ImageBitmap;

export class DataCore {
  private readonly datasets = new Map<string, Stored>();
  private doc: Msg<'doc'> | null = null;
  private readonly resolver = new TraceResolver();
  private readonly exportResolver = new TraceResolver();
  private readonly packetTable = new PacketTable();
  private layout: PlotLayout | null = null;
  private pendingFrame: Msg<'frame'> | null = null;
  /** A frame whose document revision has not arrived yet (only after a restart: messages are ordered). */
  private waitingFrame: Msg<'frame'> | null = null;
  private pendingHover: Msg<'hover'> | null = null;
  private pendingCursors: Msg<'cursors'> | null = null;
  private pendingMinimap: Msg<'minimap'> | null = null;
  private idles: number[] = [];
  private scheduled = false;
  private readonly now: () => number;
  readonly jobs: JobQueue;
  /** Counters for the checks. */
  readonly counts = { frames: 0, hovers: 0, cursors: 0, minimaps: 0, ignored: 0, refused: 0 };
  private fonts = 0;
  private nextInternalJob = -1;
  /**
   * O2e: the job making what the frame's eye still needs (its fold, mask, picture), the newest needs it works for and
   * the fold it makes; the frame drawn last (its request and surface), which it lays out again to learn the picture's
   * size once the fold is there.
   */
  private eyePrep: { job: number; needs: EyeNeeds; foldKey: string } | null = null;
  /** N7a: makes the frame's spectrogram. */
  private readonly spec: SpecPrep;
  /** O2e: the longest drain since the last `idle` reply, ms (the harness checks a switch to the Eye with it). */
  private longestDrain = 0;
  private lastFrame: { f: Msg<'frame'>; ctx: Ctx2D } | null = null;
  /** Revisions are unique over every dataset, so a removed and re-added id never meets an old cached result. */
  private revs = 0;
  private store: WorkspaceStore | null = null;
  /** Streaming loads in progress, by job: setting `aborted` cancels one at its next slice (P4a). */
  private readonly loads = new Map<number, { aborted: boolean }>();
  /** The last load's slices: count and the longest, ms (for the checks). */
  readonly loadStats = { slices: 0, maxSliceMs: 0 };

  constructor(private readonly env: CoreEnv) {
    this.now = env.now ?? (() => performance.now());
    this.jobs = new JobQueue(this.now);
    this.spec = new SpecPrep(this.jobs, (m) => this.post(m), (m) => this.error(undefined, 'spectrogram', m), () => this.kick(), () => this.nextInternalJob--);
    this.jobs.wake = () => this.kick();
    // O2b: a page job's share done (internal jobs have negative numbers and no listener).
    this.jobs.onProgress = (job, done, count) => {
      if (job > 0) this.post({ v: PROTOCOL_VERSION, type: 'jobProgress', job, done, count });
      else if (job === this.eyePrep?.job) this.post({ v: PROTOCOL_VERSION, type: 'eyePrep', done, ready: false });
      else this.spec.progress(job, done);
    };
  }

  private post(msg: Reply, transfer: Transferable[] = []): void {
    this.env.post(msg, transfer);
  }

  private error(job: number | undefined, code: string, message: string, params?: Record<string, string>): void {
    const msg: Reply = { v: PROTOCOL_VERSION, type: 'error', code, message };
    if (job !== undefined) msg.job = job;
    if (params) msg.params = params;
    this.post(msg);
  }

  /** Posts `ready` (entry.ts once the fonts are loaded; again on `hello`). */
  ready(fonts: number): void {
    this.fonts = fonts;
    this.post({ v: PROTOCOL_VERSION, type: 'ready', offscreen: this.env.offscreen === true, fonts });
  }

  /** One message from the page. */
  handle(raw: unknown): void {
    const r = checkRequest(raw);
    if (!r.ok) {
      if (r.unknown) this.counts.ignored++;
      else this.counts.refused++;
      this.env.log?.(r.why);
      const job = (raw as { job?: unknown } | null)?.job;
      if (!r.unknown && typeof job === 'number' && Number.isSafeInteger(job)) this.error(job, 'invalid', r.why);
      return;
    }
    const m = r.msg as Request;
    switch (m.type) {
      case 'hello':
        this.ready(this.fonts);
        return;
      case 'doc':
        this.doc = m;
        setDayMarkLang(m.lang ?? 'en');
        if (this.waitingFrame && this.waitingFrame.docRev === m.rev) {
          this.pendingFrame = this.waitingFrame;
          this.waitingFrame = null;
        }
        break;
      case 'frame':
        if (!this.doc || this.doc.rev !== m.docRev) this.waitingFrame = m;
        else this.pendingFrame = m;
        break;
      case 'hover':
        this.pendingHover = m;
        break;
      case 'cursors':
        this.pendingCursors = m;
        break;
      case 'minimap':
        this.pendingMinimap = m;
        break;
      case 'sliceDigital':
        this.sliceDigital(m);
        return;
      case 'joinRuns':
        return this.joinRuns(m);
      case 'idle':
        this.idles.push(m.seq);
        break;
      case 'analyse':
        this.analyse(m);
        break;
      case 'slow':
        this.jobs.testStepMs = m.ms;
        return;
      case 'cancel': {
        // A streaming load stops at its next slice and answers `cancelled` itself, having dropped what it read.
        const loading = this.loads.get(m.job);
        if (loading) loading.aborted = true;
        else if (this.jobs.cancel(m.job)) this.post({ v: PROTOCOL_VERSION, type: 'cancelled', job: m.job });
        return;
      }
      case 'slice':
        this.slice(m);
        break;
      case 'series':
        this.series(m);
        break;
      case 'fftHandoff':
        this.fftHandoff(m);
        break;
      case 'store.save':
        this.storeSave(m);
        return;
      case 'store.restore':
        void this.storeRestore(m);
        return;
      case 'recent.list':
      case 'recent.add':
      case 'recent.open':
      case 'recent.remove':
        void runRecent(this.recentCore, m);
        return;
      case 'load':
        void this.load(m);
        return;
      case 'formula':
        this.formula(m);
        return;
      case 'dataset':
        this.addDataset(m.dataset, 0);
        break;
      case 'remove':
        this.datasets.delete(m.datasetId);
        break;
      case 'datasetShell': {
        const ds = this.dataset(m.datasetId);
        if (!ds) return this.error(m.job, 'unknown', `no dataset ${m.datasetId}`);
        this.post({ v: PROTOCOL_VERSION, type: 'datasetShell', job: m.job, dataset: shellOf(ds) });
        return;
      }
      case 'export':
        this.runExport(m);
        return;
      case 'packets':
        this.packets(m);
        return;
    }
    this.kick();
  }

  // ---- Datasets -------------------------------------------------------------------------------------------------

  /** The dataset store, for the checks and the storage of P3b3. */
  dataset(id: string): PlotDataset | undefined {
    return this.datasets.get(id)?.ds;
  }

  rev(id: string): number {
    return this.datasets.get(id)?.rev ?? 0;
  }

  /** Stores a dataset (a new revision), posts its `meta` and builds its pyramids in slices. */
  addDataset(ds: PlotDataset, job: number): void {
    const rev = ++this.revs;
    this.datasets.set(ds.id, { ds, rev });
    this.post({ v: PROTOCOL_VERSION, type: 'meta', job, meta: this.meta(ds.id, false) as DatasetMeta });
    this.buildPyramids(ds.id, job);
    this.kick();
  }

  /** The dataset's description; with `bounds`, each channel's raw bounds from its (complete) pyramid. */
  meta(id: string, bounds: boolean): DatasetMeta | null {
    const s = this.datasets.get(id);
    if (!s) return null;
    const { ds, rev } = s;
    const t = ds.time;
    const n = axisLength(t);
    const r = axisRange(t);
    const meta: DatasetMeta = {
      id: ds.id,
      name: ds.name,
      runLabel: ds.runLabel,
      rev,
      xName: ds.xName,
      xUnit: ds.xUnit,
      time: { kind: t.kind, n, sorted: axisSorted(t), min: r.min, max: r.max, first: n > 0 ? timeAt(t, 0) : Number.NaN, last: n > 0 ? timeAt(t, n - 1) : Number.NaN, maxError: ds.maxError },
      channels: ds.channels.map((c) => {
        const cm: DatasetMeta['channels'][number] = { id: c.id, name: c.name, unit: c.unit, kind: c.kind, precision: c.precision, length: c.values.length };
        if (bounds && c.kind === 'analog') {
          const p = getPyramid(c.values);
          const mm = rangeMinMax(p, c.values, 0, p.n - 1);
          cm.min = mm.min;
          cm.max = mm.max;
          cm.minPositive = minPositiveAll(p, c.values, { gain: 1, offset: 0 });
        }
        return cm;
      }),
      bytes: datasetBytes(ds).total,
      warnings: ds.warnings.slice(0, 100),
      precision: ds.precision,
      precisionSetting: ds.precisionSetting,
    };
    if (t.kind === 'uniform') {
      meta.time.t0 = t.t0;
      meta.time.dt = t.dt;
    }
    return meta;
  }

  /** Builds the dataset's pyramids in slices, posting `progress { built }`, then `meta` with the bounds. */
  private buildPyramids(id: string, job: number): void {
    const s = this.datasets.get(id);
    if (!s) return;
    const builders: PyramidBuilder[] = [];
    let total = 0;
    for (const c of s.ds.channels) {
      if (c.kind !== 'analog') continue;
      const b = progressiveBuilder(c.values);
      total += c.values.length;
      if (b) builders.push(b);
    }
    const self = this;
    function* run(): JobGen {
      let doneBefore = total - builders.reduce((a, b) => a + (b.pyramid.n - b.pyramid.built), 0);
      for (const b of builders) {
        while (!b.complete) {
          const before = b.pyramid.built;
          b.advanceUntil(before + PYRAMID_CHUNK, performance.now() + PYRAMID_STEP_MS);
          doneBefore += b.pyramid.built - before;
          self.post({ v: PROTOCOL_VERSION, type: 'progress', job, datasetId: id, built: total > 0 ? doneBefore / total : 1, n: total });
          yield;
        }
      }
      // A streamed file's pyramids are mostly built while it arrives (P4a): say they are complete all the same.
      if (builders.length === 0) self.post({ v: PROTOCOL_VERSION, type: 'progress', job, datasetId: id, built: 1, n: total });
      if (self.datasets.get(id) === s) self.post({ v: PROTOCOL_VERSION, type: 'meta', job, meta: self.meta(id, true) as DatasetMeta });
      return null;
    }
    this.jobs.start(this.nextInternalJob--, null, run(), () => {}, (err) => this.error(job, 'pyramid', String(err)));
  }

  /** Pyramid progress over every analog channel, 0–1. */
  private built(): number {
    let n = 0;
    let built = 0;
    for (const { ds } of this.datasets.values()) {
      for (const c of ds.channels) {
        if (c.kind !== 'analog') continue;
        n += c.values.length;
        built += cachedPyramid(c.values)?.built ?? 0;
      }
    }
    return n > 0 ? built / n : 1;
  }

  private async load(m: Msg<'load'>): Promise<void> {
    let ds: PlotDataset;
    const ctl = { aborted: false };
    this.loads.set(m.job, ctl);
    // P4b: the early overview while the file arrives, and the lines skipped (said in the `result`).
    const preview = m.progress ? new LoadPreviewer(m.job, this.now, (msg, tr) => this.post(msg, tr), (fn) => this.env.schedule(fn)) : null;
    let skipped: { malformed: number; empty: number; firstLine: number } | undefined;
    const read = () =>
      loadDataset(m, {
        signal: ctl,
        pause: () => new Promise<void>((resolve) => (this.jobs.testStepMs ? setTimeout(resolve, this.jobs.testStepMs) : this.env.schedule(resolve))),
        now: this.now,
        // 5 ms of reading per slice leaves room for the pyramid step and a hover in the 10 ms budget.
        budgetMs: 5,
        stats: this.loadStats,
        onProgress: m.progress
          ? (p) => {
              preview?.progress(p.bytes, p.total);
              this.post({ v: PROTOCOL_VERSION, type: 'loadProgress', job: m.job, bytes: p.bytes, total: p.total, rows: p.rows, built: p.built });
            }
          : undefined,
        onRows: preview ? (cols, builders) => preview.rows(cols, builders) : undefined,
        onSkipped: (k) => (skipped = { malformed: k.malformed, empty: k.empty, firstLine: k.first?.line ?? 0 }),
      });
    try {
      // A lower byte cap for this read only (the harness's check of the 32-bit offer); never a higher one.
      const cap = m.maxArrayBytes;
      ds = cap !== undefined && cap < waveformLimits().maxArrayBytes ? await withWaveformLimits({ maxArrayBytes: cap }, read) : await read();
      this.loads.delete(m.job);
    } catch (err) {
      this.loads.delete(m.job);
      if (err instanceof LoadCancelledError) {
        this.post({ v: PROTOCOL_VERSION, type: 'cancelled', job: m.job });
        return;
      }
      const e = err as { code?: unknown; params?: unknown; message?: unknown };
      const limit = typeof e.code === 'string' && e.params && typeof e.params === 'object';
      this.error(m.job, limit ? (e.code as string) : 'read', typeof e.message === 'string' ? e.message : 'The file could not be read.', limit ? (e.params as Record<string, string>) : undefined);
      return;
    }
    if (m.replaceId !== undefined) {
      const old = this.datasets.get(m.replaceId);
      if (!old || !takePlaceOf(ds, old.ds)) return this.error(m.job, 'read', 'The file no longer has the channels of the open dataset.');
    }
    this.addDataset(ds, m.job);
    this.post({ v: PROTOCOL_VERSION, type: 'result', job: m.job, key: null, value: { datasetId: ds.id, skipped } });
    this.kick();
  }

  /** A formula over every dataset (the page's order) and the traces, on `datasetId`'s times (P3c3a; N4a: `formulaOutcome`). */
  private formula(m: Msg<'formula'>): void {
    const s = this.datasets.get(m.datasetId);
    if (!s) return this.error(m.job, 'unknown', `no dataset ${m.datasetId}`);
    const list: PlotDataset[] = [];
    for (const id of m.datasetIds) {
      const d = this.datasets.get(id);
      if (!d) return this.error(m.job, 'unknown', `no dataset ${id}`);
      list.push(d.ds);
    }
    let out: FormulaOutcome;
    try {
      // O3: one call (not resumable); its share by the expression's tokens is posted as it goes.
      let sent = 0;
      out = formulaOutcome(m, s.ds, list, this.traces(), (done) => {
        if (done < 1 && done - sent >= PROGRESS_STEP) {
          sent = done;
          this.post({ v: PROTOCOL_VERSION, type: 'jobProgress', job: m.job, done });
        }
      });
    } catch (err) {
      return this.error(m.job, 'formula', err instanceof Error ? err.message : 'The formula failed.');
    }
    if (out.dataset) this.addDataset(out.dataset, m.job);
    this.post({ v: PROTOCOL_VERSION, type: 'result', job: m.job, key: null, value: out.value }, out.transfer);
    if (out.dataset) this.kick();
  }

  /** Adds the digital dataset sliced from an analog trace (P3c3a). */
  /** N10: a page of the packet table of the document's decoders (decoded once per source and setting, then kept). */
  private packets(m: Msg<'packets'>): void {
    this.packetTable.update(this.doc?.figure.decoders ?? [], this.traces());
    this.post({ v: PROTOCOL_VERSION, type: 'result', job: m.job, key: null, value: this.packetTable.query(m) });
  }

  private sliceDigital(m: Msg<'sliceDigital'>): void {
    const tr = this.traces().find((t) => t.config.id === m.traceId && t.kind === 'analog');
    if (!tr) return this.error(m.job, 'unknown', `no analog trace ${m.traceId}`);
    let ds: PlotDataset;
    try {
      ds = slicedDigitalDataset(tr, { datasetId: m.datasetId, channelId: m.channelId });
    } catch (err) {
      return this.error(m.job, 'slice', err instanceof Error ? err.message : String(err));
    }
    this.added(m.job, ds);
  }

  private added(job: number, ds: PlotDataset): void {
    this.addDataset(ds, job);
    this.post({ v: PROTOCOL_VERSION, type: 'result', job, key: null, value: { datasetId: ds.id } });
    this.kick();
  }

  // N2b (studioJobs.ts)
  private joinRuns(m: Msg<'joinRuns'>): void {
    const ds = joinedDataset(m.datasetIds.map((id) => this.datasets.get(id)?.ds), m.datasetId, m.name);
    if (typeof ds === 'string') return this.error(m.job, 'join', ds);
    this.added(m.job, ds);
  }

  private slice(m: Msg<'slice'>): void {
    const s = this.datasets.get(m.datasetId);
    if (!s) return this.error(m.job, 'unknown', `no dataset ${m.datasetId}`);
    if (m.channelId !== null && !s.ds.channels.some((c) => c.id === m.channelId)) return this.error(m.job, 'unknown', `no channel ${m.channelId}`);
    this.jobs.start(
      m.job,
      null,
      sliceJob(s.ds, m.channelId, m.i0, m.i1),
      (out) => {
        const values = out as Float64Array | Float32Array;
        this.post({ v: PROTOCOL_VERSION, type: 'slice', job: m.job, values }, [values.buffer as ArrayBuffer]);
      },
      (err) => this.error(m.job, 'slice', String(err))
    );
  }

  private series(m: Msg<'series'>): void {
    const traces = this.traces();
    const picked: ResolvedTrace[] = [];
    for (const id of m.traceIds) {
      const tr = traces.find((t) => t.config.id === id);
      if (!tr) return this.error(m.job, 'unknown', `no trace ${id}`);
      picked.push(tr);
    }
    this.jobs.start(
      m.job,
      null,
      seriesJob(picked, m.xMin, m.xMax, m.columns),
      (out) => {
        const series = out as SeriesPart[];
        const transfer: ArrayBuffer[] = [];
        for (const p of series) transfer.push(p.xs.buffer as ArrayBuffer, p.ys.buffer as ArrayBuffer);
        this.post({ v: PROTOCOL_VERSION, type: 'series', job: m.job, series }, transfer);
      },
      (err) => this.error(m.job, 'series', String(err))
    );
  }

  private fftHandoff(m: Msg<'fftHandoff'>): void {
    const traces = this.traces();
    const tr = traces.find((t) => t.config.id === m.traceId);
    if (!tr) return this.error(m.job, 'unknown', `no trace ${m.traceId}`);
    // O1e: further traces as columns on the first one's grid.
    const others: ResolvedTrace[] = [];
    for (const id of m.others ?? []) {
      const o = traces.find((t) => t.config.id === id);
      if (!o || o.kind !== 'analog') return this.error(m.job, 'unknown', `no trace ${id}`);
      others.push(o);
    }
    this.jobs.start(
      m.job,
      null,
      fftHandoffJob(tr, m.range, m.xUnit, m.reduceTo, m.resampleRate, others, !!m.pair),
      (value) => {
        // The samples move to the page (no copy of 10 M samples), every column's buffer.
        const b = value as FftHandoffBuild;
        const pl = b.payload;
        this.post({ v: PROTOCOL_VERSION, type: 'fftHandoff', job: m.job, value: b }, pl ? [pl.samples.buffer as ArrayBuffer, ...(pl.more ?? []).map((c) => c.buffer as ArrayBuffer)] : []);
      },
      (err) => this.error(m.job, 'fftHandoff', String(err))
    );
  }

  /** An export over the core's traces (P3c3b), as a sliced job (E2d, exportRun.ts). */
  private runExport(m: Msg<'export'>): void {
    const figure = withView(m.figure, m.view);
    // An export keeps the figure's own theme (never High Contrast), so its traces are styled for that canvas.
    const list: PlotDataset[] = [];
    for (const s of this.datasets.values()) list.push(s.ds);
    const docTraces = this.doc?.traces ?? [];
    const traces = this.exportResolver.resolve(list, styleTraceConfigs(docTraces, resolvePlotTheme(figure.theme, m.opts.isSiteDark)), this.doc?.waterfallOffset);
    const fail = (err: unknown) => this.error(m.job, 'export', err instanceof Error ? err.message : String(err));
    const done = (value: unknown) => {
      const out = value as ExportOut;
      const transfer: Transferable[] = [];
      if (out.bytes) transfer.push(out.bytes.buffer as ArrayBuffer);
      if (isBitmap(out.image)) transfer.push(out.image);
      this.post({ v: PROTOCOL_VERSION, type: 'exported', job: m.job, ...out }, transfer);
    };
    this.jobs.start(m.job, null, exportJob(traces, figure, m.cursors, m.format, m.opts), done, fail);
    this.kick();
  }

  // ---- Storage --------------------------------------------------------------------------------------------------

  /** The recent-files jobs' view of the core (X1, recentJobs.ts). */
  private readonly recentCore: RecentCore = {
    storage: () => this.storage(),
    stored: (id) => this.datasets.get(id),
    add: (ds, job) => {
      this.addDataset(ds, job);
      return this.rev(ds.id);
    },
    post: (msg) => this.post(msg),
    error: (job, code, message) => this.error(job, code, message),
  };

  private storage(): WorkspaceStore | null {
    if (!this.store && this.env.storage) this.store = new WorkspaceStore(this.env.storage, this.env.pause, this.now);
    return this.store;
  }

  /** Writes the datasets the workspace names that the database lacks, then the workspace (`stored` when done). */
  private storeSave(m: Msg<'store.save'>): void {
    const store = this.storage();
    if (!store) return this.error(m.job, 'store', 'no storage');
    const items = [];
    for (const id of m.datasetIds) {
      const s = this.datasets.get(id);
      if (!s) return this.error(m.job, 'unknown', `no dataset ${id}`);
      items.push(s);
    }
    void store.save(m.json, items).then((r) => {
      if (r.superseded) this.post({ v: PROTOCOL_VERSION, type: 'cancelled', job: m.job });
      else if (!r.ok) this.error(m.job, 'store', r.error ?? 'the autosave could not be written');
      else this.post({ v: PROTOCOL_VERSION, type: 'stored', job: m.job, ms: r.ms, bytes: r.bytes, written: r.written, clearedLegacy: r.clearedLegacy });
    });
  }

  /**
   * Reads the autosave, checks its datasets, adds them (each posts `meta`) and posts `restored`. A damaged autosave
   * (missing or wrong-sized chunk, unreadable workspace, over the caps) adds nothing and answers `error { restore }`.
   */
  private async storeRestore(m: Msg<'store.restore'>): Promise<void> {
    const store = this.storage();
    if (!store) return this.error(m.job, 'store', 'no storage');
    let ids: string[];
    let repairs: number;
    let stored;
    try {
      // O3b: the share read by bytes, with the datasets' count and size.
      stored = await store.restore(m.legacy, (count) => this.post({ v: PROTOCOL_VERSION, type: 'jobProgress', job: m.job, done: count.n / Math.max(1, count.of), count }));
      if (!stored) {
        this.post({ v: PROTOCOL_VERSION, type: 'restored', job: m.job, form: 'none', json: null, datasetIds: [], metas: [], repairs: 0 });
        return;
      }
      const checked = checkStored(stored, store);
      repairs = checked.repairs;
      ids = checked.datasets.map((ds) => ds.id);
      checked.datasets.forEach((ds, i) => {
        this.addDataset(ds, m.job);
        const key = checked.keys[i];
        if (key) store.adopt(this.rev(ds.id), key);
      });
    } catch (err) {
      const e = err as { code?: unknown; params?: unknown; message?: unknown };
      const code = typeof e.code === 'string' ? e.code : 'restore';
      return this.error(m.job, code, typeof e.message === 'string' ? e.message : 'The autosave could not be read.', code !== 'restore' ? (e.params as Record<string, string>) : undefined);
    }
    const metas = ids.map((id) => this.meta(id, false) as DatasetMeta);
    this.post({ v: PROTOCOL_VERSION, type: 'restored', job: m.job, form: stored.form, json: JSON.stringify(stored.value), datasetIds: ids, metas, repairs });
  }

  // ---- Traces, frames and queries -------------------------------------------------------------------------------

  /** The document's traces resolved over the datasets (the same objects while nothing they use changed). */
  traces(): ResolvedTrace[] {
    if (!this.doc) return [];
    const list: PlotDataset[] = [];
    for (const s of this.datasets.values()) list.push(s.ds);
    const theme = resolvePlotTheme(this.doc.figure.theme, this.doc.isSiteDark);
    return this.resolver.resolve(list, styleTraceConfigs(this.doc.traces, theme), this.doc.waterfallOffset);
  }

  private analyse(m: Msg<'analyse'>): void {
    const { key, job } = m;
    const traces = this.traces();
    const find = (id: string | undefined) => (id === undefined ? null : (traces.find((t) => t.config.id === id) ?? null));
    const tr = find(key.traceId);
    if (!tr) return this.error(job, 'unknown', `no trace ${key.traceId}`);
    if (this.rev(tr.config.datasetId) !== key.dataRev) return this.error(job, 'stale', 'the data changed');
    const ref = find(key.refTraceId);
    if (key.refTraceId !== undefined && !ref) return this.error(job, 'unknown', `no trace ${key.refTraceId}`);
    // O1e: a send's further traces (their data and transforms are part of the key).
    const others: ResolvedTrace[] = [];
    for (const id of key.params?.send?.others ?? []) {
      const o = find(id);
      if (!o) return this.error(job, 'unknown', `no trace ${id}`);
      others.push(o);
    }
    // The transforms are part of the key (they do not change the revision), and so is the channel a trace reads.
    const keyStr = `${keyString(key)}|${traceKey(tr)}|${ref ? traceKey(ref) : ''}${others.map((o) => `|${traceKey(o)}@${this.rev(o.config.datasetId)}`).join('')}`;
    const hit = this.jobs.cached(keyStr);
    if (hit !== undefined) {
      this.post({ v: PROTOCOL_VERSION, type: 'result', job, key, value: hit });
      return;
    }
    this.jobs.start(
      job,
      keyStr,
      analysisJob({ key, trace: tr, ref, others }),
      (value) => this.post({ v: PROTOCOL_VERSION, type: 'result', job, key, value }),
      (err) => this.error(job, 'analysis', err instanceof Error ? err.message : String(err))
    );
  }

  private renderFrame(f: Msg<'frame'>): void {
    const doc = this.doc;
    if (!doc) return;
    const t0 = this.now();
    const { w, h } = f.size;
    const surface = this.env.surface(Math.round(w * f.dpr), Math.round(h * f.dpr));
    surface.ctx.setTransform(f.dpr, 0, 0, f.dpr, 0, 0);
    const figure = withView(doc.figure, f.view);
    // O2e: the eye only as kept (eyeFold.ts); what it still needs is made in steps by the `eyePrep` job.
    const layout = renderPlotBaseCanvas(surface.ctx, this.traces(), figure, w, h, {
      isSiteDark: doc.isSiteDark,
      cursors: f.cursors,
      hoveredTraceId: f.hoveredTraceId,
      eyeAsync: true,
    });
    this.layout = layout;
    this.lastFrame = { f, ctx: surface.ctx };
    if (layout.eyeNeeds) this.prepareEye(layout.eyeNeeds);
    else if (!layout.isEye && this.eyePrep) {
      // Out of Eye mode: nothing to make any more (the page's note is cleared by `ready`).
      this.jobs.cancel(this.eyePrep.job);
      this.eyePrep = null;
      this.post({ v: PROTOCOL_VERSION, type: 'eyePrep', done: 1, ready: true });
    }
    this.spec.frame(layout);
    this.counts.frames++;
    const bitmap = surface.frame();
    this.post(
      { v: PROTOCOL_VERSION, type: 'frame', seq: f.seq, docRev: f.docRev, bitmap, layout: snapshotOf(layout), ms: this.now() - t0, built: this.built() },
      isBitmap(bitmap) ? [bitmap] : []
    );
  }

  /**
   * O2e: makes in steps what the frame's eye needs (eyeFold.ts: the fold, shared with the dock's `eye` job, then the
   * mask and the persistence picture), posting its share done (`eyePrep`) and, once all is kept, `ready`, when the page
   * asks for the frame again. It is urgent (jobs.ts: before the others, about 0.8 s on 10 M samples). A running job
   * keeps going for newer needs of the same fold; one for another fold (another trace, UI, offset, span or threshold)
   * is cancelled.
   */
  private prepareEye(needs: EyeNeeds): void {
    const foldKey = `${needs.trace.config.id}|${eyeFoldKey(needs.trace, needs.eye)}`;
    const running = this.eyePrep;
    if (running && running.foldKey === foldKey) {
      running.needs = needs;
      return;
    }
    if (running) this.jobs.cancel(running.job);
    // A new making starts at 0 (the page's time left counts from here).
    this.post({ v: PROTOCOL_VERSION, type: 'eyePrep', done: 0, ready: false });
    const job = this.nextInternalJob--;
    const state = { job, needs, foldKey };
    this.eyePrep = state;
    const end = () => {
      if (this.eyePrep === state) this.eyePrep = null;
    };
    this.jobs.start(
      job,
      null,
      this.eyePrepJob(state),
      () => {
        end();
        this.post({ v: PROTOCOL_VERSION, type: 'eyePrep', done: 1, ready: true });
      },
      (err) => {
        end();
        this.error(undefined, 'eye', err instanceof Error ? err.message : String(err));
      },
      // The plot waits for it: it goes before the other jobs (the dock's eye job waits for its fold anyway).
      true
    );
    this.kick();
  }

  private *eyePrepJob(state: { needs: EyeNeeds }): Steps<void> {
    for (let round = 0; round < 4; round++) {
      const n = state.needs;
      const fold = yield* scaledProgress(eyeFoldSl(n.trace, n.eye), 0, 0.8);
      if (n.mask) yield* scaledProgress(eyeMaskFor(fold, n.eye), 0.8, 0.85);
      // The picture's domain and size follow from the fold's range: lay the last frame out again (no drawing).
      const now = n.image ? null : this.eyeNeedsNow();
      const sameFold = !!now && now.trace.config.id === n.trace.config.id && eyeFoldKey(now.trace, now.eye) === eyeFoldKey(n.trace, n.eye);
      const want = n.image ?? (sameFold ? now.image : null);
      if (want) yield* scaledProgress(eyeImageFor(fold, want), 0.85, 1);
      // Newer needs of the same fold (a frame drawn meanwhile) are made too.
      if (state.needs === n) return;
    }
  }

  /** O2e: what the eye of the last frame drawn would still need now (its layout and scene again, without drawing). */
  private eyeNeedsNow(): EyeNeeds | null {
    const last = this.lastFrame;
    const doc = this.doc;
    if (!last || !doc) return null;
    const { f, ctx } = last;
    const scene = canvasFigure(ctx, this.traces(), withView(doc.figure, f.view), f.size.w, f.size.h, {
      isSiteDark: doc.isSiteDark,
      cursors: f.cursors,
      hoveredTraceId: f.hoveredTraceId,
      eyeAsync: true,
    });
    return scene.layout.eyeNeeds ?? null;
  }

  /** The overview minimap over the whole X range (P3c3a), on a surface of its own when the env has one. */
  private renderMinimapFrame(q: Msg<'minimap'>): void {
    this.counts.minimaps++;
    const { w, h } = q.size;
    const make = this.env.minimapSurface ?? this.env.surface;
    const surface = make.call(this.env, Math.round(w * q.dpr), Math.round(h * q.dpr));
    surface.ctx.setTransform(q.dpr, 0, 0, q.dpr, 0, 0);
    const range = renderMinimap(surface.ctx, this.traces(), w, h, !!this.doc?.isSiteDark);
    const bitmap = surface.frame();
    this.post({ v: PROTOCOL_VERSION, type: 'minimap', seq: q.seq, bitmap, range, built: this.built() }, isBitmap(bitmap) ? [bitmap] : []);
  }

  /** The layout of the last frame (queries are answered against what the page shows). */
  lastLayout(): PlotLayout | null {
    return this.layout;
  }

  private answerHover(q: Msg<'hover'>): void {
    this.counts.hovers++;
    const layout = this.layout;
    const reply: Reply = { v: PROTOCOL_VERSION, type: 'hover', seq: q.seq, x: NaN, samples: null, snap: null, hit: null };
    if (layout && layout.subplots.length > 0) {
      // F1: the lane under the pointer (side by side eye lanes share their rows).
      const sub = layout.subplots.find((s) => q.py >= s.y && q.py <= s.y + s.height && q.px >= s.x && q.px <= s.x + s.width) ?? layout.subplots.find((s) => q.py >= s.y && q.py <= s.y + s.height) ?? layout.subplots[0];
      reply.x = pxToFigureX(q.px, layout.xDomain, sub);
      if (q.want.samples) {
        // N7b: in Spectrogram mode the level under the pointer (specLookup.ts).
        reply.samples = layout.isSpectrogram ? specHoverSamples(layout, sub, reply.x, q.py) : sampleAllVisibleAtX(this.traces(), reply.x).map((s) => (s.digitalValue === undefined ? { traceId: s.traceId, y: s.y } : { traceId: s.traceId, y: s.y, digitalValue: s.digitalValue }));
      }
      if (q.want.snap) {
        const p = snapPointToTrace(q.px, q.py, layout, q.snapMode, q.selectedTraceId);
        if (p) reply.snap = { x: p.x, y: p.y, px: p.px, py: p.py, traceId: p.traceId, subplot: p.subplot, yAxis: p.yAxis };
      }
      if (q.want.hit && !layout.isSpectrogram) {
        const hit = hitTestTrace(q.px, q.py, layout);
        if (hit) reply.hit = { traceId: hit.trace.config.id, dist: hit.distPx };
      }
    }
    this.post(reply);
  }

  private answerCursors(q: Msg<'cursors'>): void {
    this.counts.cursors++;
    const traces = this.traces();
    const active = traces.find((t) => t.config.id === q.activeTraceId && t.kind === 'analog') ?? null;
    const sA = resolveCursorSample(q.a, q.aTraceId, q.snapMode, active, traces);
    const sB = resolveCursorSample(q.b, q.bTraceId, q.snapMode, active, traces);
    const dx = q.b - q.a;
    const rows = q.rows
      ? traces
          .filter((tr) => tr.kind === 'analog' && tr.config.visible)
          .map((tr) => {
            const ya = traceSampleAt(tr, q.a);
            const yb = traceSampleAt(tr, q.b);
            const dy = Number.isFinite(ya) && Number.isFinite(yb) ? yb - ya : Number.NaN;
            const slope = Number.isFinite(dy) && Math.abs(dx) > 1e-18 ? dy / dx : Number.NaN;
            return { traceId: tr.config.id, ya, yb, dy, slope };
          })
      : [];
    this.post({
      v: PROTOCOL_VERSION,
      type: 'cursorSamples',
      seq: q.seq,
      a: { traceId: sA.trace?.config.id ?? null, y: sA.y },
      b: { traceId: sB.trace?.config.id ?? null, y: sB.y },
      rows,
    });
  }

  // ---- The drain ------------------------------------------------------------------------------------------------

  private kick(): void {
    if (this.scheduled) return;
    this.scheduled = true;
    this.env.schedule(() => this.drain());
  }

  /** True when frames, queries and jobs are all done (a job waiting for a promise counts as work). */
  get idle(): boolean {
    return !this.runnable && !this.jobs.pending;
  }

  /** Something the drain can do now (a parked job is not: `jobs.wake` kicks the drain when it can run again). */
  private get runnable(): boolean {
    return !!this.pendingFrame || !!this.pendingHover || !!this.pendingCursors || !!this.pendingMinimap || this.jobs.busy;
  }

  drain(): void {
    this.scheduled = false;
    const t0 = this.now();
    try {
      const hover = this.pendingHover;
      this.pendingHover = null;
      if (hover) this.answerHover(hover);
      const cursors = this.pendingCursors;
      this.pendingCursors = null;
      if (cursors) this.answerCursors(cursors);
      const frame = this.pendingFrame;
      this.pendingFrame = null;
      if (frame) this.renderFrame(frame);
      const minimap = this.pendingMinimap;
      this.pendingMinimap = null;
      if (minimap) this.renderMinimapFrame(minimap);
      // Queries and frames that arrived meanwhile go before the next slice (they are served first next drain).
      if (this.jobs.busy && !this.pendingHover && !this.pendingFrame && !this.pendingCursors && !this.pendingMinimap) this.jobs.slice();
    } catch (err) {
      this.error(undefined, 'internal', err instanceof Error ? err.message : String(err));
    }
    const ms = this.now() - t0;
    if (ms > this.longestDrain) this.longestDrain = ms;
    if (this.runnable) this.kick();
    else if (this.idle && this.idles.length > 0) {
      const longestMs = Math.round(this.longestDrain * 100) / 100;
      this.longestDrain = 0;
      for (const seq of this.idles.splice(0)) this.post({ v: PROTOCOL_VERSION, type: 'idle', seq, longestMs });
    }
  }
}

const traceKey = (tr: ResolvedTrace): string => {
  const t = tr.transform;
  return `${tr.config.datasetId}/${tr.config.channelId}/${t ? `${t.xOffset},${t.gain},${t.offset}` : ''}`;
};

/** The cache key of an analysis: its JSON with the members in a fixed order (N2b: and the runs chosen). */
export function keyString(k: AnalysisKey): string {
  return JSON.stringify([k.kind, k.traceId, k.refTraceId ?? null, k.dataRev, k.range, ...(['eye', 'regression', 'at', 'send', 'edges', 'align', 'xcorr', 'sweep'] as const).map((p) => k.params?.[p] ?? null)]);
}
