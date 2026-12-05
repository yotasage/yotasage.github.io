/**
 * Opening files in the plotter (P4b): each file streams into the data core (`PlotHostLink.loadFile`) while the load
 * panel (`LoadPanel.tsx`) shows its name, bytes, rows, the early overview and Cancel; a file that cannot be read
 * leaves the error panel with its line, column and fixes (D29), each of which reads it again with that fix; a file
 * refused at the byte cap is offered at 32-bit when it would fit then. The `File` of every dataset opened in this
 * visit is kept, so a change of the precision setting can offer to read those files again (the dataset keeps its id,
 * so its traces stay). State lives outside React (`subscribe`/`get`): progress arrives about every 1 MiB and only the
 * panel renders it.
 *
 * Every file takes the streaming path (a small file is one slice, so there is no threshold); pasted text and the CSV
 * mapper's import are read whole by `PlotHostLink.load` as before.
 */

import type { TFunc } from '../../lib/ui/i18n';
import { getPrecisionSetting, resolvePrecision, type PrecisionSetting } from '../../lib/plotter/data/precision';
import { shellLength, type DatasetShell } from '../../lib/plotter/data/shell';
import { WaveformLimitError } from '../../lib/waveforms/limits';
import { loadErrorText } from './loadErrors';
import type { LoadedFile, PlotHostLink, StreamLoadOptions } from './usePlotHost';

export interface LoadPreview {
  rows: number;
  estRows: number;
  width: number;
  lanes: Float32Array;
}

export interface LoadingState {
  name: string;
  /** 1-based place of the file in what was opened together, and their count. */
  index: number;
  count: number;
  bytes: number;
  total: number;
  rows: number;
  preview: LoadPreview | null;
}

export interface LoadFailure {
  name: string;
  file: File;
  opts: StreamLoadOptions;
  /** `import`: a line that cannot be read (with `params` and `fixes`); `limit`: a cap; `other`: the reader's words. */
  kind: 'import' | 'limit' | 'other';
  message: string;
  params: Record<string, string>;
  fixes: string[];
  /** The file was refused at the byte cap and would fit at 32-bit. */
  f32: boolean;
  /** Files opened together after this one, opened once it is read. */
  rest: File[];
}

export interface RereadOffer {
  setting: PrecisionSetting;
  /** Open datasets read at another precision whose file is at hand, and those whose file is not. */
  ids: string[];
  missing: number;
}

export interface LoaderState {
  loading: LoadingState | null;
  failure: LoadFailure | null;
  note: string | null;
  offer: RereadOffer | null;
}

export interface LoaderDeps {
  host: PlotHostLink;
  t: TFunc;
  datasets(): DatasetShell[];
  /** New datasets (the page adds traces and says "Loaded …"). */
  ingest(shells: DatasetShell[]): void;
  /** Datasets read again under their own ids. */
  replace(shells: DatasetShell[]): void;
  setBusy(busy: boolean): void;
  toast(text: string): void;
}

/** The reader options a fix of an import error sets (as `fixOptions` of lib/waveforms/stream/csv.ts). */
export function fixPatch(fix: string): Partial<StreamLoadOptions> {
  switch (fix) {
    case 'skip-bad-lines': return { badLines: 'skip' };
    case 'decimal-comma': return { decimalComma: true };
    case 'delimiter-semicolon': return { delimiter: ';' };
    case 'delimiter-tab': return { delimiter: '\t' };
    case 'delimiter-comma': return { delimiter: ',' };
    default: return {};
  }
}

const EMPTY: LoaderState = { loading: null, failure: null, note: null, offer: null };

export class FileLoader {
  deps!: LoaderDeps;
  private state: LoaderState = EMPTY;
  private readonly listeners = new Set<() => void>();
  /** The file each dataset of this visit was read from. */
  private readonly files = new Map<string, File>();
  private job = -1;

  readonly subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  readonly get = (): LoaderState => this.state;

  private set(patch: Partial<LoaderState>): void {
    this.state = { ...this.state, ...patch };
    for (const fn of [...this.listeners]) fn();
  }

  /** Whether the dataset's file is at hand (opened in this visit). */
  hasFile(id: string): boolean {
    return this.files.has(id);
  }

  /** Opens files one after the other; stops at the first that is refused or cancelled (the panel says which). */
  async open(files: File[]): Promise<void> {
    this.set({ failure: null, note: null });
    const shells: DatasetShell[] = [];
    const notes: string[] = [];
    try {
      for (let i = 0; i < files.length; i++) {
        // Bad lines stop the first read, so the error panel can say where they are and offer to skip them (D29).
        const r = await this.read(files[i], { precision: getPrecisionSetting(), badLines: 'error' }, i + 1, files.length, files.slice(i + 1));
        if (!r) break;
        shells.push(r.dataset);
        const note = this.skippedNote(files[i].name, r);
        if (note) notes.push(note);
      }
    } finally {
      if (shells.length > 0) this.deps.ingest(shells);
      if (notes.length > 0) this.set({ note: notes.join(' ') });
    }
  }

  /** Stops the file being read (the core drops what it read; nothing is added). */
  cancel(): void {
    if (this.job >= 0) this.deps.host.cancelJob(this.job);
  }

  /** Reads the refused file again with a fix of its error. */
  fix(fix: string): Promise<void> {
    const f = this.state.failure;
    return f ? this.retry(f, { ...f.opts, ...fixPatch(fix) }) : Promise.resolve();
  }

  /** Reads the file refused at the byte cap again at 32-bit. */
  readF32(): Promise<void> {
    const f = this.state.failure;
    return f ? this.retry(f, { ...f.opts, precision: 'f32' }) : Promise.resolve();
  }

  dismiss(): void {
    this.set({ failure: null, note: null });
  }

  /** The precision setting changed: offers to read again the open datasets it would store otherwise. */
  precisionChanged(setting: PrecisionSetting): void {
    const ids: string[] = [];
    let missing = 0;
    for (const ds of this.deps.datasets()) {
      if (!ds.channels.some((c) => c.kind === 'analog')) continue;
      if (resolvePrecision(setting, shellLength(ds)) === ds.precision) continue;
      if (this.files.has(ds.id)) ids.push(ds.id);
      else missing++;
    }
    this.set({ offer: ids.length + missing > 0 ? { setting, ids, missing } : null });
  }

  keep(): void {
    this.set({ offer: null });
  }

  /** Reads the offered files again at the new setting; each dataset keeps its id, so its traces stay. */
  async reread(): Promise<void> {
    const offer = this.state.offer;
    if (!offer) return;
    this.set({ offer: null, failure: null, note: null });
    const ids = offer.ids.filter((id) => this.files.has(id) && this.deps.datasets().some((d) => d.id === id));
    const shells: DatasetShell[] = [];
    try {
      for (let i = 0; i < ids.length; i++) {
        const file = this.files.get(ids[i]) as File;
        const r = await this.read(file, { precision: offer.setting, replaceId: ids[i] }, i + 1, ids.length, []);
        if (!r) break;
        shells.push(r.dataset);
      }
    } finally {
      if (shells.length > 0) {
        this.deps.replace(shells);
        this.deps.toast(this.deps.t('plotter.load.rereadDone', { count: shells.length }));
      }
    }
  }

  private async retry(f: LoadFailure, opts: StreamLoadOptions): Promise<void> {
    this.set({ failure: null, note: null });
    const r = await this.read(f.file, opts, 1, 1 + f.rest.length, f.rest);
    if (!r) return;
    if (opts.replaceId) this.deps.replace([r.dataset]);
    else this.deps.ingest([r.dataset]);
    const note = this.skippedNote(f.name, r);
    if (note) this.set({ note });
    if (f.rest.length > 0) await this.open(f.rest);
  }

  private skippedNote(name: string, r: LoadedFile): string | null {
    const k = r.skipped;
    if (!k || k.malformed <= 0) return null;
    return this.deps.t(k.malformed === 1 ? 'plotter.load.skippedOne' : 'plotter.load.skipped', { count: k.malformed.toLocaleString(), name, line: k.firstLine });
  }

  /** One file through the core with progress; null when it was refused (the failure is set) or cancelled. */
  private async read(file: File, opts: StreamLoadOptions, index: number, count: number, rest: File[]): Promise<LoadedFile | null> {
    const { t, host } = this.deps;
    const loading: LoadingState = { name: file.name, index, count, bytes: 0, total: file.size, rows: 0, preview: null };
    this.set({ loading });
    this.deps.setBusy(true);
    try {
      const r = await host.loadFile(file, file.name, opts, {
        onJob: (j) => (this.job = j),
        onProgress: (p) => this.set({ loading: { ...(this.state.loading ?? loading), bytes: p.bytes, total: p.total, rows: p.rows } }),
        onPreview: (p) => this.set({ loading: { ...(this.state.loading ?? loading), preview: { rows: p.rows, estRows: p.estRows, width: p.width, lanes: p.lanes } } }),
      });
      this.files.set(r.dataset.id, file);
      return r;
    } catch (err) {
      const e = err as { code?: unknown; params?: unknown };
      if (e.code === 'cancelled') {
        this.deps.toast(t('plotter.load.cancelled', { name: file.name }));
        return null;
      }
      const params = e.params && typeof e.params === 'object' ? (e.params as Record<string, string>) : {};
      const failure: LoadFailure = { name: file.name, file, opts, kind: 'other', message: loadErrorText(err, t, 'Failed to parse file.'), params, fixes: [], f32: false, rest };
      if (e.code === 'importLine') {
        failure.kind = 'import';
        failure.fixes = String(params.fixes ?? '').split(',').filter(Boolean);
      } else if (err instanceof WaveformLimitError) {
        failure.kind = 'limit';
        failure.f32 = err.code === 'values' && params.f32 === 'yes' && opts.precision !== 'f32';
      }
      this.set({ failure });
      return null;
    } finally {
      this.job = -1;
      this.set({ loading: null });
      this.deps.setBusy(false);
    }
  }
}
