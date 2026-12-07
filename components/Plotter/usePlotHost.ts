/**
 * The page's data host (P3c1; notes-P3a.md §2, §4, §5; notes-P3c.md): opens the data worker (`WorkerHost`) or the
 * page's own core (`LocalHost`: no `OffscreenCanvas`, or `?plotterHost=local`), keeps the core's datasets and
 * document in step with the page and runs the frame loop: at most one `frame` in flight, the newest request waiting
 * replaces older ones, and each reply is handed to the presenter (the stage), which draws the base bitmap and the
 * overlay in the same task. Worker bitmaps are presented in the next animation frame (the newest one; older ones are
 * closed unseen); `LocalHost` frames are its reused canvas, so they are presented as they arrive.
 * `whenIdle()` (also `window.__plotter.whenIdle()` for the harness) resolves once the core is idle and the newest
 * requested frame is on the screen.
 */
import type { PacketPage, PacketQuery } from '../../lib/plotter/packetView';
import { useEffect, useMemo } from 'react';
import type { CsvMappingConfig } from '../../lib/plotter/csvMapper';
import type { PlotDataset } from '../../lib/plotter/data/dataset';
import { shellOf, withArrays, type DatasetShell } from '../../lib/plotter/data/shell';
import type { FftHandoffBuild } from '../../lib/waveforms/handoff';
import type { RawSampleOptions } from '../../lib/waveforms/stream';
import type { PrecisionSetting } from '../../lib/plotter/data/precision';
import { splitFigureView, type FigureView } from '../../lib/plotter/figureView';
import { movedFrames, sameViewLimits } from '../../lib/plotter/render/present';
import { animSource, domainsOf, easeOut, framesMatch, lerpDomains, limitsOf } from '../../lib/plotter/render/viewAnim';
import type { LayoutSnapshot } from '../../lib/plotter/render/snapshot';
import type { SiteShade, CursorState, FigureConfig, TraceConfig } from '../../lib/plotter/types';
import type { DataHost } from '../../lib/plotter/worker/host';
import { LEGACY_LS_KEYS } from '../../lib/plotter/storage/migrate';
import { limitErrorFrom } from '../../lib/waveforms/limits';
import { PROTOCOL_VERSION, type AnalysisKey, type DatasetMeta, type ExportFormat, type ExportOpts, type Reply, type ReplyType } from '../../lib/plotter/worker/protocol';
import { openDataHost } from '../../lib/plotter/worker/spawn';
import { QueryLane } from './hostQuery';
import { HostEyePrep } from './hostEyePrep';
import { finiteCursors, finiteView, sameDocFigure } from './hostFinite';
import { analysisWhat, withWait } from './hostWaits';
import { waits, type WaitHandle, type WaitWhat } from '../../lib/plotter/waits';

/** What the stage asks a frame for; the view and the document come from the page's latest inputs. */
export interface FrameAsk {
  size: { w: number; h: number }; // CSS pixels
  dpr: number;
  hoveredTraceId: string | null;
  cursors?: CursorState;
}

export type FrameImage = CanvasImageSource & { width: number; height: number };

/**
 * Draws a frame on the base canvas. With `moved`, the frame was drawn for the view `from`: the presenter moves it
 * (`movedFrames`, X and Y, linear or log: U4a) to show `to` until the frame of that view arrives (P3c2, notes-P3a.md §4).
 */
export type Presenter = (image: FrameImage, layout: LayoutSnapshot, moved?: { from: FigureView; to: FigureView }) => void;

interface DocInputs {
  figure: FigureConfig;
  traces: TraceConfig[];
  waterfallOffset: number | undefined;
  isSiteDark: SiteShade;
  lang: 'en' | 'nb'; // O4b: the day marks' weekdays
}

/** No reply to a frame in this long (a refused or lost reply) frees the slot for the next request. */
const FRAME_LOST_MS = 3000;
/** Rounds of `whenIdle` (core idle, then the newest frame presented) before it gives up. */
const IDLE_ROUNDS = 40;

/** Reader options of a streaming load: the precision, an import error's fixes (D29), the dataset a re-read replaces. */
export interface StreamLoadOptions {
  precision: PrecisionSetting;
  decimalComma?: boolean;
  delimiter?: ',' | ';' | '	';
  badLines?: 'skip' | 'error';
  replaceId?: string;
  /** N1r-b: the data file of an RTB2000 header (or the header of a data file), read with it as one dataset. */
  companion?: { name: string; data: Blob };
  /** N1b-1: the import error card's "Read as raw samples" settings. */
  raw?: RawSampleOptions;
}
/** Lines a text file skipped: bad lines, empty lines, the first bad line (1-based; 0 when none). */
export interface SkippedNote {
  malformed: number;
  empty: number;
  firstLine: number;
}
export interface LoadedFile {
  dataset: DatasetShell;
  skipped?: SkippedNote;
}
export interface LoadWatch {
  onJob?(job: number): void;
  onProgress?(p: Extract<Reply, { type: 'loadProgress' }>): void;
  onPreview?(p: Extract<Reply, { type: 'loadPreview' }>): void;
}

export class PlotHostLink {
  host: DataHost | null = null;
  private datasets: DatasetShell[] = [];
  private inputs: DocInputs | null = null;
  private view: FigureView | null = null;
  private readonly posted = new Map<string, DatasetShell>();
  /** Datasets made on the page (examples, a workspace file) by their shells, posted once when the shell shows up. */
  private readonly pending = new WeakMap<DatasetShell, PlotDataset>();
  private jobSeq = 0;
  private doc: DocInputs | null = null;
  private docRev = 0;
  private ask: FrameAsk | null = null;
  private inFlight = 0;
  private lostTimer: ReturnType<typeof setTimeout> | null = null;
  private seq = 0;
  private queued = false;
  private waiting: { image: FrameImage; layout: LayoutSnapshot } | null = null;
  private raf = 0;
  private presenter: Presenter | null = null;
  /** The last presented frame, kept to be moved during a gesture until the next frame arrives. */
  private last: { image: FrameImage; layout: LayoutSnapshot; fromView: FigureView | null } | null = null;
  /** The X view each frame in flight was asked for. */
  private inFlightView: FigureView | null = null;
  private waitingView: FigureView | null = null;
  private movedRaf = 0;
  /** A view change before this time (performance.now) is animated (`animateNext`). */
  private animArm = 0;
  /** The running view animation (design.md §8): the frame on screen `a`, the new view's frame `b` once it arrived. */
  private anim: { a: { image: FrameImage; layout: LayoutSnapshot }; b: { image: FrameImage; layout: LayoutSnapshot; view: FigureView | null } | null; start: number; dur: number; raf: number } | null = null;
  /** The last view animation for the harness (`window.__plotter.anim()`): its ticks, length and how it ended. */
  animStats = { started: 0, ticks: 0, ms: 0, cancelled: false, skipped: '' };
  /** The animation's length in ms (the page reads `--pl-dur`, 0 with reduced motion). */
  animDuration: () => number = () => 0;
  private presentWaits: Array<() => void> = [];
  private readonly offs: Array<() => void> = [];
  private settleHost!: () => void;
  private hostOpen = this.newHostOpen();
  private disposed = false;
  /** The core's revision of each dataset (from `meta`); absent while a posted dataset's `meta` is on its way. */
  private readonly revs = new Map<string, number>();
  private revWaits: Array<() => void> = [];
  /** Page-side tokens of the datasets' objects, for the page's result caches (a new object: a new token). */
  private readonly tokens = new WeakMap<DatasetShell, number>();
  private tokenSeq = 0;
  /** Other parts of the page that still wait on the core (queries, analysis), for `whenIdle`. */
  private readonly busyProbes = new Set<() => boolean>();
  private openAnalyses = 0;
  private hoverLane: QueryLane<'hover'> | null = null;
  private cursorLane: QueryLane<'cursors'> | null = null;
  private minimapLane: QueryLane<'minimap'> | null = null;
  /** The core's newest description of each dataset (counts, bounds once built), replaced as a whole on each `meta`. */
  private metaMap: ReadonlyMap<string, DatasetMeta> = new Map();
  private readonly metaListeners = new Set<() => void>();
  private readonly progressListeners = new Set<() => void>();
  /** O2d: called when a frame is presented (`onPresent`); the document revision the in-flight, waiting and last presented frames were drawn from. */
  private readonly presentListeners = new Set<() => void>();
  private inFlightDocRev = 0;
  private waitingDocRev = 0;
  private shownDocRev = 0;
  /** The last frame asked for, asked again when the core's eye for it is ready (O2e, hostEyePrep.ts). */
  private lastAsk: FrameAsk | null = null;
  readonly eyePrep = new HostEyePrep(() => {
    if (!this.ask && this.lastAsk) this.requestFrame(this.lastAsk);
  });

  /** The `hover` queries (HUD samples, snap, hit tests), one in flight (hostQuery.ts). */
  get hover(): QueryLane<'hover'> {
    return (this.hoverLane ??= new QueryLane(this, 'hover'));
  }

  /** The overview minimap's pictures (P3c3a), one in flight. */
  get minimap(): QueryLane<'minimap'> {
    return (this.minimapLane ??= new QueryLane(this, 'minimap'));
  }

  /** The core's dataset descriptions by id (a new map whenever one changes; `useHostMetas`). */
  get metas(): ReadonlyMap<string, DatasetMeta> {
    return this.metaMap;
  }

  /** Calls `fn` whenever a dataset description changes; returns the unsubscribe function. */
  onMeta(fn: () => void): () => void {
    this.metaListeners.add(fn);
    return () => this.metaListeners.delete(fn);
  }

  /** Calls `fn` on each pyramid progress step of the core; returns the unsubscribe function. */
  onProgress(fn: () => void): () => void {
    this.progressListeners.add(fn);
    return () => this.progressListeners.delete(fn);
  }

  /**
   * O2d: the revision of the document last posted to the core, and of the one the presented frame was drawn from, so
   * a part of the page can say a slow frame is coming (EyeUiStage.tsx: the eye being folded) until it is shown.
   */
  get docRevPosted(): number {
    return this.docRev;
  }
  get docRevShown(): number {
    return this.shownDocRev;
  }
  /** O2e: whether the presented frame's eye is complete (false while the core still makes part of it). */
  get eyeShownComplete(): boolean {
    return !this.last?.layout.eyePending;
  }
  /** N7b: the presented frame's layout. */
  get shownLayout(): LayoutSnapshot | null {
    return this.last?.layout ?? null;
  }

  /** Calls `fn` whenever a frame is presented; returns the unsubscribe function. */
  onPresent = (fn: () => void): (() => void) => {
    this.presentListeners.add(fn);
    return () => this.presentListeners.delete(fn);
  };

  /** Posts the page's datasets and document now (before a query that reads them). */
  sync(): void {
    this.pump();
  }

  /** The `cursors` queries (snap dots, the cursor readout and table), one in flight. */
  get cursorQuery(): QueryLane<'cursors'> {
    return (this.cursorLane ??= new QueryLane(this, 'cursors'));
  }

  private newHostOpen(): Promise<void> {
    return new Promise<void>((resolve) => (this.settleHost = resolve));
  }

  /** The page's latest datasets and document (called on every render; posts happen in a microtask). */
  setInputs(datasets: DatasetShell[], traces: TraceConfig[], figure: FigureConfig, isSiteDark: SiteShade, lang: 'en' | 'nb'): void {
    const prev = this.inputs;
    const sameData = this.datasets === datasets && !!prev && prev.traces === traces && prev.isSiteDark === isSiteDark;
    this.datasets = datasets;
    const split = splitFigureView(figure);
    const prevView = this.view;
    this.view = finiteView(split.view);
    this.inputs = { figure: split.figure, traces, waterfallOffset: figure.waterfallOffset, isSiteDark, lang };
    if (prevView && this.view && !sameViewLimits(prevView, this.view)) {
      // Any other view change (a pan, a wheel) ends a running animation at once; an armed jump starts one.
      if (this.anim) this.cancelAnimation();
      if (this.animArm > performance.now()) {
        // Not when the data changed with the view (a file opened and fitted): that is a new picture, not a jump.
        if (sameData) this.startAnimation();
        else this.animStats.skipped = 'data changed';
      }
      this.animArm = 0;
    }
    this.schedule();
    if (this.anim) return;
    if (this.needsMove() && !this.movedRaf && typeof requestAnimationFrame !== 'undefined') {
      this.movedRaf = requestAnimationFrame(() => {
        this.movedRaf = 0;
        const last = this.last;
        const to = this.needsMove();
        if (last?.fromView && to) this.presenter?.(last.image, last.layout, { from: last.fromView, to });
      });
    }
  }

  /**
   * The current view when the last presented frame was drawn for another one and some lane of it can be moved there
   * (X and Y, linear or log: `movedFrames`, U4a), else null.
   */
  private needsMove(): FigureView | null {
    const to = this.view;
    const last = this.last;
    const from = last?.fromView;
    if (!to || !from || !last || sameViewLimits(from, to)) return null;
    return movedFrames(last.layout, from, to).moved ? to : null;
  }


  attach(host: DataHost): void {
    this.disposed = false;
    this.host = host;
    this.offs.push(host.on('frame', (m) => this.onFrame(m)));
    this.offs.push(
      host.on('meta', (m) => {
        this.revs.set(m.meta.id, m.meta.rev);
        const metas = new Map(this.metaMap);
        metas.set(m.meta.id, m.meta);
        this.metaMap = metas;
        for (const fn of [...this.metaListeners]) fn();
        const waits = this.revWaits;
        this.revWaits = [];
        for (const w of waits) w();
      })
    );
    this.offs.push(host.on('progress', () => { for (const fn of [...this.progressListeners]) fn(); }));
    this.offs.push(...this.eyePrep.attach(host));
    this.settleHost();
    this.schedule();
  }

  /** Asks for a base frame of the current view; replaces a request not yet sent. */
  requestFrame(ask: FrameAsk): void {
    this.ask = ask;
    this.lastAsk = ask;
    this.schedule();
  }

  setPresenter(fn: Presenter | null): void {
    this.presenter = fn;
  }

  /**
   * Animates the next view change (within 200 ms) over `animDuration()` (design.md §8, D19): fit, zoom-box release,
   * bookmark jumps, zoom back and forward. Not on the local host, whose one canvas the next frame draws over.
   */
  animateNext(): void {
    this.animArm = performance.now() + 200;
  }

  /** Ends a running view animation at once and shows the new view's frame when it is there (a gesture never waits). */
  cancelAnimation(): void {
    if (!this.anim) return;
    this.animStats.cancelled = true;
    this.endAnimation();
  }

  private startAnimation(): void {
    const dur = this.animDuration();
    const last = this.last;
    if (!(dur > 0) || !last || this.host?.kind !== 'worker' || typeof requestAnimationFrame === 'undefined') {
      this.animStats.skipped = !(dur > 0) ? 'duration 0' : !last ? 'no frame' : 'local host';
      return;
    }
    const an = { a: { image: last.image, layout: last.layout }, b: null, start: 0, dur, raf: 0 };
    this.anim = an;
    this.animStats = { started: performance.now(), ticks: 0, ms: 0, cancelled: false, skipped: '' };
    // A frame that never comes (lost, refused) must not hold the picture: the animation gives up after a second.
    setTimeout(() => {
      if (this.anim === an && !an.b) this.anim = null;
    }, 1000);
  }

  /** One animation frame: the frame that shows more, moved to the domains between the two (no core frame per tick). */
  private readonly animTick = (): void => {
    const an = this.anim;
    if (!an?.b) return;
    an.raf = 0;
    const now = performance.now();
    if (!an.start) an.start = now;
    const t = (now - an.start) / an.dur;
    if (t >= 1 || !framesMatch(an.a.layout, an.b.layout)) {
      this.endAnimation();
      return;
    }
    const da = domainsOf(an.a.layout);
    const db = domainsOf(an.b.layout);
    const src = animSource(da, db) === 'b' ? an.b : an.a;
    const to = limitsOf(lerpDomains(da, db, easeOut(t)));
    this.presenter?.(src.image, src.layout, { from: limitsOf(domainsOf(src.layout)), to });
    this.animStats.ticks++;
    an.raf = requestAnimationFrame(this.animTick);
  };

  /** Ends the animation: the new view's frame is presented as drawn (crisp), or the next frame will be. */
  private endAnimation(): void {
    const an = this.anim;
    if (!an) return;
    this.anim = null;
    this.animStats.ms = performance.now() - this.animStats.started;
    if (an.raf) cancelAnimationFrame(an.raf);
    if (an.b) this.presentSoon(an.b.image, an.b.layout, an.b.view);
  }

  private schedule(): void {
    if (this.queued || this.disposed) return;
    this.queued = true;
    // A microtask: after every effect of the commit, so datasets and the document go before the frame they draw.
    queueMicrotask(() => {
      this.queued = false;
      this.pump();
    });
  }

  private pump(): void {
    const host = this.host;
    if (!host || this.disposed) return;
    this.syncDatasets(host);
    this.syncDoc(host);
    if (this.ask && !this.inFlight && this.doc && this.view) {
      const a = this.ask;
      this.ask = null;
      this.inFlight = ++this.seq;
      this.inFlightView = this.view;
      this.inFlightDocRev = this.docRev;
      host.post({ v: PROTOCOL_VERSION, type: 'frame', seq: this.inFlight, docRev: this.docRev, view: this.view, size: a.size, dpr: a.dpr, hoveredTraceId: a.hoveredTraceId, cursors: finiteCursors(a.cursors) });
      this.lostTimer = setTimeout(() => this.release(), FRAME_LOST_MS);
    }
  }

  /**
   * A dataset made on the page goes to the core when its shell (what the page keeps, P3c3b) first shows up in the
   * page's datasets; shells of datasets the core made are already there. Gone ids are removed.
   */
  private syncDatasets(host: DataHost): void {
    if (this.datasets.length === this.posted.size && this.datasets.every((ds) => this.posted.get(ds.id) === ds)) return;
    const seen = new Set<string>();
    for (const ds of this.datasets) {
      seen.add(ds.id);
      if (this.posted.get(ds.id) === ds) continue;
      this.posted.set(ds.id, ds);
      const full = this.pending.get(ds);
      if (!full) continue;
      this.pending.delete(ds);
      this.revs.delete(ds.id);
      host.post({ v: PROTOCOL_VERSION, type: 'dataset', dataset: full });
    }
    for (const id of [...this.posted.keys()]) {
      if (seen.has(id)) continue;
      this.posted.delete(id);
      this.revs.delete(id);
      host.post({ v: PROTOCOL_VERSION, type: 'remove', datasetId: id });
    }
  }

  private syncDoc(host: DataHost): void {
    const n = this.inputs;
    const d = this.doc;
    if (!n) return;
    if (d && d.traces === n.traces && d.waterfallOffset === n.waterfallOffset && d.isSiteDark === n.isSiteDark && d.lang === n.lang && sameDocFigure(d.figure, n.figure)) return;
    this.doc = n;
    this.docRev++;
    host.post({ v: PROTOCOL_VERSION, type: 'doc', rev: this.docRev, figure: n.figure, traces: n.traces, waterfallOffset: n.waterfallOffset, isSiteDark: n.isSiteDark, lang: n.lang });
  }

  // ---- Jobs: load, storage and the temporary dataset copies ----------------------------------------------------

  /** Posts a job (after the datasets and document it may name) and resolves with its reply of `type`. */
  async job<T extends ReplyType>(msg: Record<string, unknown>, type: T, onJob?: (job: number) => void): Promise<Extract<Reply, { type: T }>> {
    if (!this.host) await this.hostOpen;
    const host = this.host;
    if (!host) throw new Error('The data host is closed.');
    this.pump();
    const job = ++this.jobSeq;
    onJob?.(job);
    return new Promise((resolve, reject) => {
      const offs = [
        host.on(type, (m) => {
          if ((m as { job?: number }).job !== job) return;
          done();
          resolve(m);
        }),
        host.on('error', (m) => {
          if (m.job !== job && m.code !== 'broken') return;
          done();
          reject(limitErrorFrom(m) ?? Object.assign(new Error(m.message), { code: m.code, params: m.params }));
        }),
        host.on('cancelled', (m) => {
          if (m.job !== job) return;
          done();
          reject(Object.assign(new Error('cancelled'), { code: 'cancelled' }));
        }),
      ];
      const done = () => offs.forEach((off) => off());
      host.post({ ...msg, v: PROTOCOL_VERSION, job });
    });
  }

  /**
   * Evaluates a formula in the core over every dataset (in the page's order) aligned to the times of `datasetId`,
   * kept as channel `store.channelId` of that dataset (P3c3a); resolves with the page's copy of the new revision.
   * Throws the evaluator's error. N4b: `gridOffset` shifts the target's times; an own-X result is the dataset
   * `store.axisDatasetId`, whose shell is returned.
   */
  async formula(expression: string, datasetId: string, datasetIds: string[], store: { channelId: string; name: string; unit: string; axisDatasetId?: string }, gridOffset = 0): Promise<DatasetShell> {
    await withWait(() => this.host, { kind: 'formula', name: store.name }, (on) => this.job({ type: 'formula', expression, datasetId, datasetIds, store, ...(gridOffset ? { gridOffset } : {}) }, 'result', on));
    return this.shell(store.axisDatasetId ?? datasetId);
  }

  /** Adds the digital dataset sliced from analog trace `traceId` in the core (P3c3a); resolves with the page's copy. */
  async sliceDigital(traceId: string, datasetId: string, channelId: string): Promise<DatasetShell> {
    await withWait(() => this.host, analysisWhat(this.doc?.traces, { kind: 'slice', traceId }), (on) => this.job({ type: 'sliceDigital', traceId, datasetId, channelId }, 'result', on));
    return this.shell(datasetId);
  }

  /** N10: a page of the packet table of the document's decoders (lib/plotter/packets.ts), decoded in the core. */
  async packets(q: PacketQuery): Promise<PacketPage> {
    return (await this.job({ type: 'packets', ...q }, 'result')).value as PacketPage;
  }

  /** What the page keeps of a dataset in the core (no samples, P3c3b). */
  private async shell(datasetId: string): Promise<DatasetShell> {
    return (await this.job({ type: 'datasetShell', datasetId }, 'datasetShell')).dataset;
  }

  /** A dataset made on the page (an example, a workspace file): its shell, which posts it once it is in the page's datasets. */
  adopt(ds: PlotDataset): DatasetShell {
    const sh = shellOf(ds);
    this.pending.set(sh, ds);
    return sh;
  }

  /** Samples `i0..i1` of a dataset's times (`channelId` null) or a channel's stored values (a `slice` job). */
  async slice(datasetId: string, channelId: string | null, i0: number, i1: number): Promise<Float64Array | Float32Array> {
    return (await this.job({ type: 'slice', datasetId, channelId, i0, i1 }, 'slice')).values;
  }

  /** The whole dataset again, its arrays copied from the core in slices (the workspace file). */
  async fullDataset(sh: DatasetShell): Promise<PlotDataset> {
    const n = sh.time.n;
    const times = sh.time.kind === 'samples' ? ((await this.slice(sh.id, null, 0, n)) as Float64Array) : null;
    const values = new Map<string, Float64Array | Float32Array>();
    for (const ch of sh.channels) values.set(ch.id, await this.slice(sh.id, ch.id, 0, ch.length));
    return withArrays(sh, times, values);
  }

  /** An export run by the core over its traces (`export`): the figure with its view, as the page shows it. */
  async exportRun(format: ExportFormat, figure: FigureConfig, cursors: CursorState, opts: ExportOpts): Promise<Extract<Reply, { type: 'exported' }>> {
    const split = splitFigureView(figure);
    // O3b: a wait with its share and count; an export to a file can be cancelled (the preview is asked again instead).
    const msg = { type: 'export', format, figure: split.figure, view: finiteView(split.view), cursors, opts };
    return withWait(() => this.host, { kind: format === 'preview' ? 'preview' : 'export', format }, (on) => this.job(msg, 'exported', on), format === 'preview' ? undefined : (j) => this.cancelJob(j));
  }

  /** The FFT tool's payload (`fftHandoff`; O1e: `others`, `pair`); O3c: a cancellable wait naming the plan's `samples`. */
  async fftHandoff(traceId: string, range: [number | null, number | null], xUnit: string, reduceTo: number | null = null, resampleRate: number | null = null, others: string[] = [], pair = false, samples?: number): Promise<FftHandoffBuild> {
    const what: WaitWhat = { ...analysisWhat(this.doc?.traces, { kind: 'sendFft', traceId }), samples };
    return (await withWait(() => this.host, what, (on) => this.job({ type: 'fftHandoff', traceId, range, xUnit, reduceTo, resampleRate, others, pair }, 'fftHandoff', on), (j) => this.cancelJob(j))).value;
  }

  /** Reads a file or pasted text in the core (`load`); throws the reader's error (a limit as `WaveformLimitError`). */
  async load(name: string, data: Blob | string, opts: { precision: PrecisionSetting; csvMapping?: CsvMappingConfig; runLabel?: string }): Promise<DatasetShell> {
    const r = await this.job({ type: 'load', name, data, precision: opts.precision, csvMapping: opts.csvMapping, runLabel: opts.runLabel }, 'result');
    return this.shell((r.value as { datasetId: string }).datasetId);
  }

  /** A lower byte cap for every read (the harness's `window.__plotter.lowerCap`, the 32-bit offer's check). */
  testCap: number | undefined;

  /**
   * Reads a file in the core as a stream (P4b): `watch` hears the job id (for `cancelJob`), the progress and the early
   * overview. Throws the reader's error: a limit as `WaveformLimitError`, a bad line with `code` 'importLine' and its
   * `params`, `code` 'cancelled' after `cancelJob`.
   */
  async loadFile(file: Blob, name: string, opts: StreamLoadOptions, watch: LoadWatch = {}): Promise<LoadedFile> {
    await this.whenHost();
    const host = this.host;
    if (!host) throw new Error('The data host is closed.');
    let job = -1;
    const offs = [
      host.on('loadProgress', (m) => { if (m.job === job) watch.onProgress?.(m); }),
      host.on('loadPreview', (m) => { if (m.job === job) watch.onPreview?.(m); }),
    ];
    try {
      const msg: Record<string, unknown> = { type: 'load', name, data: file, progress: true, ...opts };
      if (this.testCap !== undefined) msg.maxArrayBytes = this.testCap;
      const r = await this.job(msg, 'result', (j) => {
        job = j;
        watch.onJob?.(j);
      });
      const v = r.value as { datasetId: string; skipped?: SkippedNote };
      return { dataset: await this.shell(v.datasetId), skipped: v.skipped };
    } finally {
      offs.forEach((off) => off());
    }
  }

  /** Cancels a job (a streaming load stops at its next slice and keeps nothing). */
  cancelJob(job: number): void {
    this.host?.post({ v: PROTOCOL_VERSION, type: 'cancel', job });
  }

  /**
   * The autosave (`store.restore`), with the old `localStorage` forms posted for the core to read; null when nothing
   * is stored. Throws when it is damaged or there is no storage (`code` 'store': the caller reads `localStorage`).
   */
  async restore(): Promise<{ json: string; datasets: DatasetShell[] } | null> {
    const legacy: string[] = [];
    for (const key of LEGACY_LS_KEYS) {
      try {
        const text = window.localStorage.getItem(key);
        if (text) legacy.push(text);
      } catch {
        // Storage refused: nothing to post.
      }
    }
    const r = await withWait(() => this.host, { kind: 'restore' }, (on) => this.job({ type: 'store.restore', legacy: legacy.slice(0, 2) }, 'restored', on));
    if (r.json === null) return null;
    const datasets: DatasetShell[] = [];
    for (const id of r.datasetIds) datasets.push(await this.shell(id));
    // The harness's slow restore (`window.__plotterRestoreDelay`, ms, at most 5 s): widens the moment after a reload in
    // which the visitor may already act (the reload race, F53). Never set on the site.
    const delay = window.__plotterRestoreDelay;
    if (typeof delay === 'number' && delay > 0) await new Promise((res) => window.setTimeout(res, Math.min(delay, 5000)));
    return { json: r.json, datasets };
  }

  /**
   * Saves the workspace JSON (without samples) and the datasets it names, which the core writes when new (`store.save`).
   * Resolves false when there is no storage or the write failed; true when stored or superseded by a newer save.
   */
  async save(json: string, datasetIds: string[]): Promise<boolean> {
    try {
      const r = await this.job({ type: 'store.save', json, datasetIds }, 'stored');
      if (r.clearedLegacy) {
        for (const key of LEGACY_LS_KEYS) {
          try {
            window.localStorage.removeItem(key);
          } catch {
            // Nothing to clear.
          }
        }
      }
      return true;
    } catch (err) {
      return (err as { code?: string }).code === 'cancelled';
    }
  }

  /** A token of the page's dataset object `id` (changes when the page's dataset is replaced); 0 when unknown. */
  dataToken(id: string): number {
    const ds = this.datasets.find((d) => d.id === id);
    if (!ds) return 0;
    let t = this.tokens.get(ds);
    if (t === undefined) {
      t = ++this.tokenSeq;
      this.tokens.set(ds, t);
    }
    return t;
  }

  /** The core's revision of dataset `id`, once the core has the page's latest copy (10 s at most). */
  private async revOf(id: string): Promise<number> {
    if (!this.host) await this.hostOpen;
    this.pump();
    const limit = Date.now() + 10_000;
    while (!this.revs.has(id)) {
      if (this.disposed || Date.now() > limit) throw Object.assign(new Error(`no dataset ${id}`), { code: 'unknown' });
      await new Promise<void>((resolve) => {
        this.revWaits.push(resolve);
        setTimeout(resolve, 500);
      });
    }
    return this.revs.get(id) as number;
  }

  /**
   * Runs an analysis job (`analyse`) on the trace of dataset `datasetId` at the core's current revision; `cancel()`
   * sends `cancel` for a job still running (its promise then rejects with code 'cancelled'). A key that went stale
   * while it was sent is asked again at the new revision. `onProgress` (O2b) hears the job's share done (0–1) when the
   * job reports it (`jobProgress`; jobs that do not report never call it). O3: the job is a wait of the page's registry
   * (`wait`, lib/plotter/waits.ts) while it runs; cancelled from there (the status line) it rejects with `byUser`.
   */
  analyse(key: Omit<AnalysisKey, 'dataRev'>, datasetId: string, onProgress?: (done: number) => void): { result: Promise<unknown>; cancel: () => void; wait: WaitHandle } {
    let jobNo = 0;
    let cancelled = false;
    let byUser = false;
    this.openAnalyses++;
    const cancel = () => {
      if (cancelled) return;
      cancelled = true;
      if (jobNo && this.host) this.host.post({ v: PROTOCOL_VERSION, type: 'cancel', job: jobNo });
    };
    const wait = waits.begin(analysisWhat(this.doc?.traces, key), { cancel: () => ((byUser = true), cancel()) });
    const result = (async () => {
      let off: (() => void) | null = null;
      try {
        for (let attempt = 0; ; attempt++) {
          const dataRev = await this.revOf(datasetId);
          if (cancelled) throw Object.assign(new Error('cancelled'), { code: 'cancelled', byUser });
          if (!off && this.host) off = this.host.on('jobProgress', (m) => { if (m.job === jobNo) (wait.progress(m.done), onProgress?.(m.done)); });
          try {
            const r = await this.job({ type: 'analyse', key: { ...key, dataRev } }, 'result', (j) => (jobNo = j));
            return r.value;
          } catch (err) {
            if ((err as { code?: string }).code !== 'stale' || attempt >= 2) throw byUser ? Object.assign(err as object, { byUser }) : err;
          }
        }
      } finally {
        off?.();
        wait.end();
        this.openAnalyses--;
      }
    })();
    return { result, cancel, wait };
  }

  /** Resolves once a host is attached (at once when one is). */
  whenHost(): Promise<void> {
    return this.host ? Promise.resolve() : this.hostOpen;
  }

  /** Registers a part of the page that waits on the core, for `whenIdle`; returns the unregister function. */
  addBusy(probe: () => boolean): () => void {
    this.busyProbes.add(probe);
    return () => this.busyProbes.delete(probe);
  }

  private release(): void {
    if (this.lostTimer) clearTimeout(this.lostTimer);
    this.lostTimer = null;
    this.inFlight = 0;
    this.schedule();
  }

  /** The last presented frame's limits (the harness's `window.__plotter.domains`). */
  shownDomains(): { x: [number, number]; y: Array<[number, number] | null>; yRight: Array<[number, number] | null>; boxes: Array<[number, number, number, number]> } | null {
    const l = this.last?.layout;
    return l
      ? {
          x: [l.xDomain.min, l.xDomain.max],
          y: l.subplots.map((sp) => (sp.kind === 'analog' ? [sp.yLeft.min, sp.yLeft.max] : null)),
          yRight: l.subplots.map((sp) => (sp.kind === 'analog' && sp.yRight ? [sp.yRight.min, sp.yRight.max] : null)),
          boxes: l.subplots.map((sp) => [sp.x, sp.y, sp.width, sp.height]),
        }
      : null;
  }

  /** The core's drawing time of each frame (`frame.ms`), the newest 4096, for the harness (`window.__plotter.frameTimes`). */
  readonly frameMs: number[] = [];

  private onFrame(m: Extract<Reply, { type: 'frame' }>): void {
    if (m.seq !== this.inFlight) return;
    if (this.frameMs.push(m.ms) > 4096) this.frameMs.shift();
    this.release();
    const image = m.bitmap as unknown as FrameImage;
    const an = this.anim;
    if (an && this.host?.kind === 'worker') {
      // During a view animation the new view's frame waits for the last tick; a frame of an older view is dropped.
      const forNow = !!this.inFlightView && !!this.view && sameViewLimits(this.inFlightView, this.view);
      if (!forNow) {
        (image as ImageBitmap).close?.();
        return;
      }
      const first = !an.b;
      if (an.b) (an.b.image as ImageBitmap).close?.();
      an.b = { image, layout: m.layout, view: this.inFlightView };
      if (first) an.raf = requestAnimationFrame(this.animTick);
      return;
    }
    if (this.host?.kind === 'local') {
      // The core's canvas, drawn over by the next frame: present it now.
      this.present(image, m.layout, this.inFlightView, this.inFlightDocRev);
      return;
    }
    this.presentSoon(image, m.layout, this.inFlightView, this.inFlightDocRev);
  }

  /** Presents a frame from the next animation frame (the newest one waiting wins). */
  private presentSoon(image: FrameImage, layout: LayoutSnapshot, view: FigureView | null, docRev = 0): void {
    if (this.waiting) (this.waiting.image as ImageBitmap).close();
    this.waiting = { image, layout };
    this.waitingView = view;
    this.waitingDocRev = docRev;
    if (!this.raf) {
      this.raf = requestAnimationFrame(() => {
        this.raf = 0;
        const w = this.waiting;
        this.waiting = null;
        if (w) this.present(w.image, w.layout, this.waitingView, this.waitingDocRev);
      });
    }
  }

  private present(image: FrameImage, layout: LayoutSnapshot, fromView: FigureView | null, docRev = 0): void {
    const prev = this.last;
    if (prev && prev.image !== image && this.host?.kind !== 'local') (prev.image as ImageBitmap).close?.();
    const was = prev?.layout;
    this.last = { image, layout, fromView };
    this.presenter?.(image, layout);
    if (docRev > this.shownDocRev || !was?.eyePending !== !layout.eyePending || !was?.specPending !== !layout.specPending) {
      if (docRev > this.shownDocRev) this.shownDocRev = docRev;
      for (const fn of [...this.presentListeners]) fn();
    }
    const waits = this.presentWaits;
    this.presentWaits = [];
    for (const done of waits) done();
  }

  private busy(): boolean {
    if (this.anim || this.queued || !!this.ask || !!this.inFlight || !!this.waiting || this.openAnalyses > 0) return true;
    for (const probe of this.busyProbes) if (probe()) return true;
    return false;
  }

  /** Resolves once the core has nothing left and the newest requested frame is presented (bounded). */
  async whenIdle(): Promise<void> {
    if (!this.host) await this.hostOpen;
    for (let round = 0; round < IDLE_ROUNDS && !this.disposed; round++) {
      await new Promise<void>((resolve) => queueMicrotask(resolve));
      if (this.busy()) {
        await new Promise<void>((resolve) => {
          this.presentWaits.push(resolve);
          setTimeout(resolve, 250);
        });
        continue;
      }
      await this.host?.whenIdle();
      if (!this.busy()) return;
    }
  }

  /** Drops the host (unmount, or React's double effect in development); a later `attach` starts afresh. */
  detach(): void {
    this.disposed = true;
    if (this.anim?.raf) cancelAnimationFrame(this.anim.raf);
    if (this.anim?.b) (this.anim.b.image as ImageBitmap).close?.();
    this.anim = null;
    if (this.raf) cancelAnimationFrame(this.raf);
    if (this.movedRaf) cancelAnimationFrame(this.movedRaf);
    this.movedRaf = 0;
    if (this.last && this.host?.kind !== 'local') (this.last.image as ImageBitmap).close?.();
    this.last = null;
    if (this.lostTimer) clearTimeout(this.lostTimer);
    if (this.waiting) (this.waiting.image as ImageBitmap).close?.();
    this.waiting = null;
    for (const off of this.offs) off();
    for (const done of this.presentWaits) done();
    this.presentWaits = [];
    this.offs.length = 0;
    this.host?.dispose();
    this.host = null;
    this.posted.clear();
    this.revs.clear();
    this.metaMap = new Map();
    for (const fn of [...this.metaListeners]) fn();
    this.doc = null;
    this.ask = null;
    this.inFlight = 0;
    this.settleHost();
    this.hostOpen = this.newHostOpen();
  }
}

declare global {
  interface Window {
    /** The harness's hook (P3c1): the host's kind and `whenIdle` (scripts/harness/plotter/ui-lib.mjs `frames`). */
    /** The harness's delay of the autosave restore in ms (ui-onehome.mjs, the reload race F53); unset on the site. */
    __plotterRestoreDelay?: number;
    __plotter?: {
      kind: 'worker' | 'local';
      whenIdle: () => Promise<void>;
      frameTimes: () => number[];
      lowerCap: (bytes: number | undefined) => void;
      /** The core's hover answer at a canvas point (ui-readouts.mjs compares the axis badges with it, U4b). */
      hover: (px: number, py: number) => Promise<unknown>;
      /** The last view animation's ticks, length and whether a gesture ended it (U4b). */
      anim: () => { started: number; ticks: number; ms: number; cancelled: boolean; skipped: string };
      /** The shown frame's X limits, each lane's left Y limits (ui-touch.mjs, U5b) and plot boxes in canvas px (X3a). */
      domains: () => { x: [number, number]; y: Array<[number, number] | null>; yRight: Array<[number, number] | null>; boxes: Array<[number, number, number, number]> } | null;
      /** O2d: the document revision last posted and the shown frame's (ui-eye.mjs); O2e: its eye complete. */
      revs: () => { posted: number; shown: number; eyeComplete: boolean };
      /** O2e: the data core's longest drain (ms) since the last call. */
      coreLongest: () => number;
      /** O3b: a slow machine for the waits' checks (every core job step and read pause takes `ms` more). */
      slow: (ms: number) => void;
      /** N4b: a formula's values over a dataset's times, kept nowhere (ui-align.mjs). */
      formula: (expression: string, datasetId: string, ids: string[]) => Promise<unknown>;
    };
  }
}

/** Opens the host once per page; the page hands it its datasets and document with `setInputs` on every render. */
export function usePlotHost(): PlotHostLink {
  const link = useMemo(() => new PlotHostLink(), []);
  useEffect(() => {
    let live = true;
    const forceLocal = new URLSearchParams(window.location.search).get('plotterHost') === 'local';
    void openDataHost({ forceLocal }).then((host) => {
      if (!live) return host.dispose();
      link.attach(host);
      window.__plotter = {
        kind: host.kind,
        whenIdle: () => link.whenIdle(),
        frameTimes: () => link.frameMs.splice(0),
        lowerCap: (b) => { link.testCap = b; },
        hover: (px, py) => link.hover.ask('click', { px, py, snapMode: 'free', selectedTraceId: null, want: { samples: true, snap: false, hit: false } }, false),
        anim: () => ({ ...link.animStats }),
        domains: () => link.shownDomains(),
        revs: () => ({ posted: link.docRevPosted, shown: link.docRevShown, eyeComplete: link.eyeShownComplete }),
        coreLongest: () => link.eyePrep.takeLongest(),
        slow: (ms) => link.host?.post({ v: PROTOCOL_VERSION, type: 'slow', ms }),
        formula: async (expression, datasetId, datasetIds) => (await link.job({ type: 'formula', expression, datasetId, datasetIds }, 'result')).value,
      };
    });
    return () => {
      live = false;
      link.detach();
      delete window.__plotter;
    };
  }, [link]);
  return link;
}
