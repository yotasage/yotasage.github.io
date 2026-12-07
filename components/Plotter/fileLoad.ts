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
 *
 * N1r-b: when a name among the files opened together is that of a Rohde & Schwarz RTB2000 file (.BXM/.BIN/.FXM/.FLT),
 * `rtbFiles.ts` is loaded and pairs each header with its data file, which then load as one dataset (the data file as
 * the load request's `companion`). A header or data file alone is refused by the core with the name of the file it
 * needs; the error card offers to pick that file (`pickNeeded`), which reads the pair.
 *
 * O3b: each read is a wait of the page's registry (lib/plotter/waits.ts): "Reading WFMSS16.FLT (40 MB)", a pair
 * "Reading WFMSS16 (2 files, 80 MB)", several files "File 2 of 3: reading …", its share by the bytes read (what the
 * status line, the card and the Data tab show, with the time left), cancelled from the status line as by the card.
 */

import type { TFunc } from '../../lib/ui/i18n';
import { getPrecisionSetting, resolvePrecision, type PrecisionSetting } from '../../lib/plotter/data/precision';
import { shellLength, type DatasetShell } from '../../lib/plotter/data/shell';
import { WaveformLimitError } from '../../lib/waveforms/limits';
import { loadErrorText } from './loadErrors';
import type { RawSampleOptions } from '../../lib/waveforms/stream';
import type { LoadedFile, PlotHostLink, StreamLoadOptions } from './usePlotHost';
import type * as RtbFiles from './rtbFiles';
import { waits, type WaitProgress } from '../../lib/plotter/waits';

/** Names of RTB2000 header and data files (headers are also found by content, once one of these is among the files). */
// N1d-2, N1d-3: Tektronix `.siqh`/`.siqd` and `.r3h`/`.r3a` pairs go through the same pairing and card.
const RTB_NAME = /\.(bxm|bin|fxm|flt|siqh|siqd|r3h|r3a)$/i;
/** N2b: an LTspice `.log` (a stepped `.raw`'s parameter values), paired with its `.raw` by `rtbFiles.ts`. */
const RAW_LOG = /\.log$/i;
let rtbFiles: Promise<typeof RtbFiles> | null = null;
/** The RTB pairing and its words (`plotter.rsRtb.*`), loaded on first use. */
function loadRtb(): Promise<typeof RtbFiles> {
  // @ts-expect-error TS2835: with "module": "node16" our own files want an extension in import() (CLAUDE.md).
  return (rtbFiles ??= import('./rtbFiles') as Promise<typeof RtbFiles>);
}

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
  /** O3b: the read's wait (share by bytes; the card's time left). */
  progress: WaitProgress;
}

export interface LoadFailure {
  name: string;
  file: File;
  opts: StreamLoadOptions;
  /**
   * `import`: a line that cannot be read (with `params` and `fixes`); `limit`: a cap; `format` (N1b-1): refused by its
   * content (`params.problem`, `fixes` `raw-samples` where the bytes may be read as samples); `other`: the reader's words.
   */
  kind: 'import' | 'limit' | 'format' | 'other';
  message: string;
  params: Record<string, string>;
  fixes: string[];
  /** The file was refused at the byte cap and would fit at 32-bit. */
  f32: boolean;
  /** Files opened together after this one, opened once it is read. */
  rest: File[];
  /** N1r-b: the RTB header or data file this one needs (the card offers to pick it). */
  need?: string;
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
  /** A file read: added to recent files (X1). */
  remember?(shell: DatasetShell, name: string, size: number): void;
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
  /** The file each dataset of this visit was read from (with its RTB data file). */
  private readonly files = new Map<string, { file: File; companion?: StreamLoadOptions['companion']; raw?: RawSampleOptions }>();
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
    const units: RtbFiles.OpenUnit[] = files.some((f) => RTB_NAME.test(f.name) || RAW_LOG.test(f.name)) ? await (await loadRtb()).pairFiles(files) : files.map((file) => ({ file }));
    try {
      for (let i = 0; i < units.length; i++) {
        const { file, companion } = units[i];
        const rest = units.slice(i + 1).flatMap((u) => (u.companion ? [u.file, u.companion.data] : [u.file]));
        // Bad lines stop the first read, so the error panel can say where they are and offer to skip them (D29).
        const r = await this.read(file, { precision: getPrecisionSetting(), badLines: 'error', companion }, i + 1, units.length, rest);
        if (!r) break;
        shells.push(r.dataset);
        const note = this.skippedNote(file.name, r);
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

  /** Reads the refused file as raw samples with the settings of the error card's form (N1b-1). */
  readRaw(raw: RawSampleOptions): Promise<void> {
    const f = this.state.failure;
    return f ? this.retry(f, { ...f.opts, raw }) : Promise.resolve();
  }

  /** Reads the refused RTB header or data file again with the file it needed, picked on the error card. */
  pickNeeded(file: File): Promise<void> {
    const f = this.state.failure;
    return f?.need ? this.retry(f, { ...f.opts, companion: { name: file.name, data: file } }) : Promise.resolve();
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
        const { file, companion, raw } = this.files.get(ids[i]) as { file: File; companion?: StreamLoadOptions['companion']; raw?: RawSampleOptions };
        const r = await this.read(file, { precision: offer.setting, replaceId: ids[i], companion, raw }, i + 1, ids.length, []);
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
    // X4: lines too short and lines without a value that reads (an error value in every cell) both count.
    const k = r.skipped;
    const n = k ? k.malformed + k.empty : 0;
    if (!k || n <= 0) return null;
    return this.deps.t(n === 1 ? 'plotter.load.skippedOne' : 'plotter.load.skipped', { count: n.toLocaleString(), name, line: k.firstLine });
  }

  /** One file through the core with progress; null when it was refused (the failure is set) or cancelled. */
  private async read(file: File, opts: StreamLoadOptions, index: number, count: number, rest: File[]): Promise<LoadedFile | null> {
    const { t, host } = this.deps;
    const total = file.size + (opts.companion?.data.size ?? 0);
    // A pair is named without its extension (both files have the same name).
    const name = opts.companion ? file.name.replace(/\.[^.]*$/, '') : file.name;
    const wait = waits.begin({ kind: 'load', name, bytes: total, files: opts.companion ? 2 : 1, index, count }, { cancel: () => this.cancel() });
    const loading: LoadingState = { name: file.name, index, count, bytes: 0, total, rows: 0, preview: null, progress: wait.current };
    this.set({ loading });
    this.deps.setBusy(true);
    try {
      const r = await host.loadFile(file, file.name, opts, {
        onJob: (j) => (this.job = j),
        onProgress: (p) => {
          wait.progress(p.total > 0 ? p.bytes / p.total : null, { n: p.bytes, of: p.total, unit: 'bytes' });
          this.set({ loading: { ...(this.state.loading ?? loading), bytes: p.bytes, total: p.total, rows: p.rows, progress: wait.current } });
        },
        onPreview: (p) => this.set({ loading: { ...(this.state.loading ?? loading), preview: { rows: p.rows, estRows: p.estRows, width: p.width, lanes: p.lanes } } }),
      });
      this.files.set(r.dataset.id, { file, companion: opts.companion, raw: opts.raw });
      this.deps.remember?.(r.dataset, file.name, loading.total);
      return r;
    } catch (err) {
      const e = err as { code?: unknown; params?: unknown };
      if (e.code === 'cancelled') {
        this.deps.toast(t('plotter.load.cancelled', { name: file.name }));
        return null;
      }
      const params = e.params && typeof e.params === 'object' ? (e.params as Record<string, string>) : {};
      const failure: LoadFailure = { name: file.name, file, opts, kind: 'other', message: loadErrorText(err, t, 'Failed to parse file.'), params, fixes: [], f32: false, rest };
      if (e.code === 'importLine' || e.code === 'format') {
        failure.kind = e.code === 'format' ? 'format' : 'import';
        failure.fixes = String(params.fixes ?? '').split(',').filter(Boolean);
      } else if (e.code === 'rsRtb') {
        // An RTB file refused by the core: its words (and the file it needs) come with the pairing, loaded once.
        await loadRtb().then((m) => m.rtbFailure(failure, t), () => undefined);
      } else if (err instanceof WaveformLimitError) {
        failure.kind = 'limit';
        failure.f32 = err.code === 'values' && params.f32 === 'yes' && opts.precision !== 'f32';
      }
      this.set({ failure });
      return null;
    } finally {
      wait.end();
      this.job = -1;
      this.set({ loading: null });
      this.deps.setBusy(false);
    }
  }
}
