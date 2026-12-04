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
import { useEffect, useMemo } from 'react';
import type { CsvMappingConfig } from '../../lib/plotter/csvMapper';
import type { PlotDataset } from '../../lib/plotter/data/dataset';
import type { PrecisionSetting } from '../../lib/plotter/data/precision';
import { splitFigureView, type FigureView } from '../../lib/plotter/figureView';
import type { LayoutSnapshot } from '../../lib/plotter/render/snapshot';
import type { CursorState, FigureConfig, TraceConfig } from '../../lib/plotter/types';
import type { DataHost } from '../../lib/plotter/worker/host';
import { LEGACY_LS_KEYS } from '../../lib/plotter/storage/migrate';
import { limitErrorFrom } from '../../lib/waveforms/limits';
import { PROTOCOL_VERSION, type Reply, type ReplyType } from '../../lib/plotter/worker/protocol';
import { openDataHost } from '../../lib/plotter/worker/spawn';

/** What the stage asks a frame for; the view and the document come from the page's latest inputs. */
export interface FrameAsk {
  /** CSS pixels. */
  size: { w: number; h: number };
  dpr: number;
  hoveredTraceId: string | null;
  cursors?: CursorState;
}

export type FrameImage = CanvasImageSource & { width: number; height: number };

/** Draws one frame (base bitmap, then the overlay on its layout). */
export type Presenter = (image: FrameImage, layout: LayoutSnapshot) => void;

interface DocInputs {
  figure: FigureConfig;
  traces: TraceConfig[];
  waterfallOffset: number | undefined;
  isSiteDark: boolean;
}

/** No reply to a frame in this long (a refused or lost reply) frees the slot for the next request. */
const FRAME_LOST_MS = 3000;
/** Rounds of `whenIdle` (core idle, then the newest frame presented) before it gives up. */
const IDLE_ROUNDS = 40;

/** Same document figure: every key the same object, `subplotConfigs` (rebuilt when the view strips limits) by value. */
function sameDocFigure(a: FigureConfig, b: FigureConfig): boolean {
  if (a === b) return true;
  const ka = Object.keys(a) as Array<keyof FigureConfig>;
  if (ka.length !== Object.keys(b).length) return false;
  for (const k of ka) {
    if (a[k] === b[k]) continue;
    if (k === 'subplotConfigs' && JSON.stringify(a[k]) === JSON.stringify(b[k])) continue;
    return false;
  }
  return true;
}

type Lim = [number, number] | null | undefined;
const finiteLim = (l: Lim): [number, number] | null => (l && Number.isFinite(l[0]) && Number.isFinite(l[1]) ? l : null);
function finiteLims(m: Record<number, Lim> | undefined): Record<number, [number, number]> | undefined {
  if (!m) return m;
  const out: Record<number, [number, number]> = {};
  for (const [k, l] of Object.entries(m)) {
    const f = finiteLim(l);
    if (f) out[Number(k)] = f;
  }
  return out;
}

/**
 * The view as the protocol takes it: a limit that is not finite (a file whose X values are all NaN, F44) is left
 * out, so the frame is drawn as autoscaled, as the page drew it, instead of being refused by `checkRequest`.
 */
function finiteView(v: FigureView): FigureView {
  return {
    ...v,
    xLim: finiteLim(v.xLim),
    yLeftLim: finiteLim(v.yLeftLim),
    yRightLim: finiteLim(v.yRightLim),
    subplotYLimits: finiteLims(v.subplotYLimits as Record<number, Lim> | undefined),
    subplotYRightLimits: finiteLims(v.subplotYRightLimits as Record<number, Lim> | undefined),
  } as FigureView;
}

/** Cursors at a position that is not finite (placed on a NaN axis, F44) are left out of the frame, as the check would refuse it. */
function finiteCursors(c: CursorState | undefined): CursorState | undefined {
  if (!c) return c;
  for (const v of Object.values(c)) if (typeof v === 'number' && !Number.isFinite(v)) return undefined;
  return c;
}

export class PlotHostLink {
  host: DataHost | null = null;
  private datasets: PlotDataset[] = [];
  private inputs: DocInputs | null = null;
  private view: FigureView | null = null;
  private readonly posted = new Map<string, PlotDataset>();
  /** Page copies of datasets the core read or restored (`datasetCopy`): adopted by `syncDatasets` without a post. */
  private readonly fromCore = new Map<string, PlotDataset>();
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
  private presentWaits: Array<() => void> = [];
  private readonly offs: Array<() => void> = [];
  private settleHost!: () => void;
  private hostOpen = this.newHostOpen();
  private disposed = false;

  private newHostOpen(): Promise<void> {
    return new Promise<void>((resolve) => (this.settleHost = resolve));
  }

  /** The page's latest datasets and document (called on every render; posts happen in a microtask). */
  setInputs(datasets: PlotDataset[], traces: TraceConfig[], figure: FigureConfig, isSiteDark: boolean): void {
    this.datasets = datasets;
    const split = splitFigureView(figure);
    this.view = finiteView(split.view);
    this.inputs = { figure: split.figure, traces, waterfallOffset: figure.waterfallOffset, isSiteDark };
    this.schedule();
  }

  attach(host: DataHost): void {
    this.disposed = false;
    this.host = host;
    this.offs.push(host.on('frame', (m) => this.onFrame(m)));
    this.settleHost();
    this.schedule();
  }

  /** Asks for a base frame of the current view; replaces a request not yet sent. */
  requestFrame(ask: FrameAsk): void {
    this.ask = ask;
    this.schedule();
  }

  setPresenter(fn: Presenter | null): void {
    this.presenter = fn;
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
      host.post({ v: PROTOCOL_VERSION, type: 'frame', seq: this.inFlight, docRev: this.docRev, view: this.view, size: a.size, dpr: a.dpr, hoveredTraceId: a.hoveredTraceId, cursors: finiteCursors(a.cursors) });
      this.lostTimer = setTimeout(() => this.release(), FRAME_LOST_MS);
    }
  }

  /** New dataset objects go to the core (the page keeps its own until P3c2/P3c3 move the readers); gone ids are removed. */
  private syncDatasets(host: DataHost): void {
    if (this.datasets.length === this.posted.size && this.datasets.every((ds) => this.posted.get(ds.id) === ds)) return;
    const seen = new Set<string>();
    for (const ds of this.datasets) {
      seen.add(ds.id);
      if (this.posted.get(ds.id) === ds) continue;
      this.posted.set(ds.id, ds);
      if (this.fromCore.get(ds.id) === ds) {
        this.fromCore.delete(ds.id);
        continue;
      }
      host.post({ v: PROTOCOL_VERSION, type: 'dataset', dataset: ds });
    }
    for (const id of [...this.posted.keys()]) {
      if (seen.has(id)) continue;
      this.posted.delete(id);
      host.post({ v: PROTOCOL_VERSION, type: 'remove', datasetId: id });
    }
  }

  private syncDoc(host: DataHost): void {
    const n = this.inputs;
    const d = this.doc;
    if (!n) return;
    if (d && d.traces === n.traces && d.waterfallOffset === n.waterfallOffset && d.isSiteDark === n.isSiteDark && sameDocFigure(d.figure, n.figure)) return;
    this.doc = n;
    this.docRev++;
    host.post({ v: PROTOCOL_VERSION, type: 'doc', rev: this.docRev, figure: n.figure, traces: n.traces, waterfallOffset: n.waterfallOffset, isSiteDark: n.isSiteDark });
  }

  // ---- Jobs: load, storage and the temporary dataset copies ----------------------------------------------------

  /** Posts a job (after the datasets and document it may name) and resolves with its reply of `type`. */
  private async job<T extends ReplyType>(msg: Record<string, unknown>, type: T): Promise<Extract<Reply, { type: T }>> {
    if (!this.host) await this.hostOpen;
    const host = this.host;
    if (!host) throw new Error('The data host is closed.');
    this.pump();
    const job = ++this.jobSeq;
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
          reject(limitErrorFrom(m) ?? Object.assign(new Error(m.message), { code: m.code }));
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

  /** Temporary (P3c1 → P3c3): the page's copy of a dataset in the core, for the readers still on the page. */
  private async copyOf(datasetId: string): Promise<PlotDataset> {
    const { dataset } = await this.job({ type: 'datasetCopy', datasetId }, 'datasetCopy');
    this.fromCore.set(dataset.id, dataset);
    return dataset;
  }

  /** Reads a file or pasted text in the core (`load`); throws the reader's error (a limit as `WaveformLimitError`). */
  async load(name: string, data: Blob | string, opts: { precision: PrecisionSetting; csvMapping?: CsvMappingConfig; runLabel?: string }): Promise<PlotDataset> {
    const r = await this.job({ type: 'load', name, data, precision: opts.precision, csvMapping: opts.csvMapping, runLabel: opts.runLabel }, 'result');
    return this.copyOf((r.value as { datasetId: string }).datasetId);
  }

  /**
   * The autosave (`store.restore`), with the old `localStorage` forms posted for the core to read; null when nothing
   * is stored. Throws when it is damaged or there is no storage (`code` 'store': the caller reads `localStorage`).
   */
  async restore(): Promise<{ json: string; datasets: PlotDataset[] } | null> {
    const legacy: string[] = [];
    for (const key of LEGACY_LS_KEYS) {
      try {
        const text = window.localStorage.getItem(key);
        if (text) legacy.push(text);
      } catch {
        // Storage refused: nothing to post.
      }
    }
    const r = await this.job({ type: 'store.restore', legacy: legacy.slice(0, 2) }, 'restored');
    if (r.json === null) return null;
    const datasets: PlotDataset[] = [];
    for (const id of r.datasetIds) datasets.push(await this.copyOf(id));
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

  private release(): void {
    if (this.lostTimer) clearTimeout(this.lostTimer);
    this.lostTimer = null;
    this.inFlight = 0;
    this.schedule();
  }

  private onFrame(m: Extract<Reply, { type: 'frame' }>): void {
    if (m.seq !== this.inFlight) return;
    this.release();
    const image = m.bitmap as unknown as FrameImage;
    if (this.host?.kind === 'local') {
      // The core's canvas, drawn over by the next frame: present it now.
      this.present(image, m.layout);
      return;
    }
    if (this.waiting) (this.waiting.image as ImageBitmap).close();
    this.waiting = { image, layout: m.layout };
    if (!this.raf) {
      this.raf = requestAnimationFrame(() => {
        this.raf = 0;
        const w = this.waiting;
        this.waiting = null;
        if (w) {
          this.present(w.image, w.layout);
          (w.image as ImageBitmap).close();
        }
      });
    }
  }

  private present(image: FrameImage, layout: LayoutSnapshot): void {
    this.presenter?.(image, layout);
    const waits = this.presentWaits;
    this.presentWaits = [];
    for (const done of waits) done();
  }

  private busy(): boolean {
    return this.queued || !!this.ask || !!this.inFlight || !!this.waiting;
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
    if (this.raf) cancelAnimationFrame(this.raf);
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
    this.fromCore.clear();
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
    __plotter?: { kind: 'worker' | 'local'; whenIdle: () => Promise<void> };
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
      window.__plotter = { kind: host.kind, whenIdle: () => link.whenIdle() };
    });
    return () => {
      live = false;
      link.detach();
      delete window.__plotter;
    };
  }, [link]);
  return link;
}
