// The FFT tool's one way in for files and pasted text (step A3, D12): every file is read by the plotter's readers in
// lib/waveforms (`streamWaveform`, streamed where the format allows, recognised by content), pasted text by the same
// readers (the whole-text formats through `parseWaveformText` of lib/waveforms/loaders.ts), header and data pairs (Rohde & Schwarz RTB, Tektronix SIQ and R3,
// an LTspice .raw with its .log) are put together by `pairFiles` (BL225), and the plotter's dataset is mapped to the
// FFT tool's columns. Errors keep their line, column and the fixes the readers offer (`readProblem`). The readers are
// loaded with `await import` on the first file, so none of them is in the page's first load.

import type * as StreamTypes from '../../waveforms/stream/index';
import type * as RtbTypes from '../../waveforms/rsRtb';
import type { BadLinePolicy, Delimiter, ImportFixId, ImportIssue } from '../../waveforms/stream/csv';
import type { WaveformDataset } from '../../waveforms/types';
import type { RawSampleOptions } from '../../waveforms/stream/raw';
import type { ParsedDataset, ReadNote } from '../types';
import { datasetFromColumns, MAX_COLS, type ColumnSpec } from './signal';

type StreamModule = typeof StreamTypes;
type RtbModule = typeof RtbTypes;

/** The file names the picker offers: every format the plotter's readers read (the content decides, not the name). */
export const OPEN_ACCEPT =
  '.csv,.tsv,.txt,.dat,.raw,.log,.npy,.npz,.wav,.json,.bxm,.bin,.fxm,.flt,.tiq,.siq,.siqh,.siqd,.r3f,.r3h,.r3a,.wfm,.isf,.trc,.mat,.h5,.hdf5,.tdms,.parquet,.s1p,.s2p,.s3p,.s4p,.ts';

/** What a file's read reports (`onBytes` after every chunk) and whether it was cancelled (checked between slices). */
export interface ReadWatch {
  onBytes?(read: number, total: number): void;
  signal?: { readonly aborted: boolean };
}

/**
 * The reader options a fix sets (the plotter's `fixOptions`): decimal comma, delimiter, skipping bad lines; X1a: `raw`,
 * the "Read as raw samples" form's settings (`StreamOptions.raw`), checked by lib/fft/data/readFix.ts where it crosses
 * into the worker or comes back from storage.
 */
export interface ReadFix {
  decimalComma?: boolean;
  delimiter?: Delimiter;
  badLines?: BadLinePolicy;
  raw?: RawSampleOptions;
}

/** The reader options of one of the readers' fixes (as `fixOptions` in lib/waveforms/stream/csv.ts). */
export function fixFor(fix: ImportFixId): ReadFix {
  switch (fix) {
    case 'skip-bad-lines': return { badLines: 'skip' };
    case 'decimal-comma': return { decimalComma: true };
    case 'delimiter-semicolon': return { delimiter: ';' };
    case 'delimiter-tab': return { delimiter: '\t' };
    case 'delimiter-comma': return { delimiter: ',' };
    default: return {};
  }
}

/** One read: a file, or a header with its data file (or an LTspice .raw with its .log) as the reader's companion. */
export interface OpenUnit {
  file: File;
  companion?: File;
}

let streamModule: Promise<StreamModule> | null = null;
let rtbModule: Promise<RtbModule> | null = null;

function streamReaders(): Promise<StreamModule> {
  // @ts-expect-error TS2835: TypeScript wants an extension that the bundler does not resolve (see CLAUDE.md).
  streamModule ??= import('../../waveforms/stream/index') as Promise<StreamModule>;
  return streamModule;
}

function rtbNames(): Promise<RtbModule> {
  // @ts-expect-error TS2835: TypeScript wants an extension that the bundler does not resolve (see CLAUDE.md).
  rtbModule ??= import('../../waveforms/rsRtb') as Promise<RtbModule>;
  return rtbModule;
}

const SIQ_HEADER = /\.siqh$/i;
const SIQ_DATA = /\.siqd$/i;
const R3_HEADER = /\.r3h$/i;
const R3_DATA = /\.r3a$/i;

/** The data file's name of a Tektronix header (`.siqh` → `.siqd`, `.r3h` → `.r3a`), as lib/waveforms/tekIqNames.ts. */
function tekData(name: string): string {
  return name.replace(/\.siqh$/i, '.siqd').replace(/\.r3h$/i, '.r3a');
}

/**
 * The files in the order given as reads (the plotter's pairing, components/Plotter/rtbFiles.ts): each RTB header with
 * its data file by `pairRtbFiles` (content and base name), each `.siqh`/`.r3h` with its `.siqd`/`.r3a`, each LTspice
 * `.raw` with the `.log` of the same base name, at the place of the first of the two. A header or data file without
 * its partner stays a read of its own, which the reader refuses naming the file it needs.
 */
export async function pairFiles(files: readonly File[]): Promise<OpenUnit[]> {
  const rtb = await rtbNames();
  const probes = await Promise.all(files.map(async (f) => ({ name: f.name, size: f.size, head: new Uint8Array(await f.slice(0, rtb.RTB_SNIFF_BYTES).arrayBuffer()) })));
  const pairs = rtb.pairRtbFiles(probes).pairs.slice();
  const taken = (): Set<number> => new Set(pairs.flatMap((p) => [p.header, p.data]));
  const byName = (test: (n: string) => boolean, key: (n: string) => string): Map<string, number> => {
    const used = taken();
    const m = new Map<string, number>();
    files.forEach((f, i) => {
      if (!used.has(i) && test(f.name) && !m.has(key(f.name))) m.set(key(f.name), i);
    });
    return m;
  };
  const data = byName((n) => SIQ_DATA.test(n) || R3_DATA.test(n), (n) => n.toLowerCase());
  const used0 = taken();
  files.forEach((f, i) => {
    if (used0.has(i) || !(SIQ_HEADER.test(f.name) || R3_HEADER.test(f.name))) return;
    const k = tekData(f.name).toLowerCase();
    const d = data.get(k);
    if (d === undefined) return;
    data.delete(k);
    pairs.push({ header: i, data: d });
  });
  const logs = byName((n) => /\.log$/i.test(n), (n) => n.slice(0, -4).toLowerCase());
  const used1 = taken();
  files.forEach((f, i) => {
    if (used1.has(i) || !/\.raw$/i.test(f.name)) return;
    const k = f.name.slice(0, -4).toLowerCase();
    const d = logs.get(k);
    if (d === undefined) return;
    logs.delete(k);
    pairs.push({ header: i, data: d });
  });
  const at = new Map<number, OpenUnit>();
  const second = new Set<number>();
  for (const { header, data: d } of pairs) {
    at.set(Math.min(header, d), { file: files[header], companion: files[d] });
    second.add(Math.max(header, d));
  }
  const units: OpenUnit[] = [];
  files.forEach((file, i) => {
    if (!second.has(i)) units.push(at.get(i) ?? { file });
  });
  return units;
}

/** A new task, so the page paints between a watched read's slices (a message, not a clamped timer). */
function nextTask(): Promise<void> {
  if (typeof MessageChannel === 'undefined') return new Promise((r) => setTimeout(r, 0));
  return new Promise((r) => {
    const ch = new MessageChannel();
    ch.port1.onmessage = () => {
      ch.port1.close();
      r();
    };
    ch.port2.postMessage(0);
  });
}

const cancelled = (): Error => Object.assign(new Error('cancelled'), { code: 'cancelled' });

/**
 * Reads one file (or pair) into a dataset with the plotter's readers (`streamWaveform`, 64-bit values). A text file
 * stops at its first unreadable line (`ImportLineError`: line, column, fixes) unless `fix` says otherwise.
 */
export async function openUnit(unit: OpenUnit, id: string, watch?: ReadWatch, fix: ReadFix = {}, name = unit.file.name): Promise<ParsedDataset> {
  const stream = await streamReaders();
  // E22: space-separated numbers with decimal commas are taken for comma-separated by the readers' detection (the
  // plotter's too); they read right with the delimiter and the decimal comma given.
  if (!unit.companion && fix.delimiter === undefined && fix.decimalComma === undefined && looksSpacedDecimalComma(await unit.file.slice(0, SNIFF_BYTES).text())) {
    fix = { ...fix, delimiter: 'ws', decimalComma: true };
  }
  const control = watch
    ? { onProgress: (p: { bytes: number; total: number }) => watch.onBytes?.(p.bytes, p.total), pause: nextTask, ...(watch.signal ? { signal: watch.signal } : {}) }
    : {};
  const c = unit.companion;
  let read: Awaited<ReturnType<StreamModule['streamWaveform']>>;
  try {
    read = await stream.streamWaveform(
      stream.byteSource(unit.file),
      unit.file.name,
      {
        precision: 'f64',
        badLines: fix.badLines ?? 'error',
        ...(fix.decimalComma !== undefined ? { decimalComma: fix.decimalComma } : {}),
        ...(fix.delimiter ? { delimiter: fix.delimiter } : {}),
        ...(fix.raw ? { raw: fix.raw } : {}),
        ...(c ? { companion: { name: c.name, source: stream.byteSource(c) } } : {}),
      },
      control,
    );
  } catch (err) {
    if (watch?.signal?.aborted) throw cancelled();
    throw err;
  }
  const skipped = read.skipped.malformed + read.skipped.empty;
  const notes: ReadNote[] = skipped > 0 ? [{ key: 'skipped', params: { count: skipped, line: read.skipped.first?.line ?? 0 } }] : [];
  return datasetFromWaveform(read.ds, id, name, notes);
}

const SNIFF_BYTES = 1 << 16;
/** A number with a decimal comma or none, no point, no thousands mark. */
const DC_NUMBER = String.raw`[-+]?(?:\d+(?:,\d+)?|,\d+)(?:[eE][-+]?\d+)?`;
const DC_LINE = new RegExp(String.raw`^ *${DC_NUMBER}(?: +${DC_NUMBER})+ *$`);

/**
 * Whether the start of a text holds lines of space-separated numbers whose decimal mark is a comma (an optional
 * header line with letters first): every one of the first 12 data lines, and at least one comma between digits.
 */
export function looksSpacedDecimalComma(head: string): boolean {
  const all = head.split(/\r?\n/);
  // The last line of a cut head may be cut too.
  if (head.length > 4096) all.pop();
  const lines = all.filter((l) => l.trim() !== '' && !/^\s*[#%;]/.test(l));
  if (lines.length > 0 && /[A-Za-z]/.test(lines[0]) && !/^[\s\d,eE+-]+$/.test(lines[0])) lines.shift();
  const probe = lines.slice(0, 12);
  return probe.length >= 2 && probe.every((l) => DC_LINE.test(l)) && probe.some((l) => /\d,\d/.test(l));
}

/** `openUnit` for one file. */
export function openFile(file: File, id: string, watch?: ReadWatch, fix?: ReadFix): Promise<ParsedDataset> {
  return openUnit({ file }, id, watch, fix);
}

/**
 * Pasted text, read by the same readers as a text file (delimited streamed with line-and-column errors; JSON,
 * Touchstone and SPICE text by `parseWaveformText` of lib/waveforms/loaders.ts, which `streamWaveform` calls).
 */
export function openText(text: string, name: string, id: string, fix?: ReadFix): Promise<ParsedDataset> {
  return openUnit({ file: new File([text], 'pasted.txt') }, id, undefined, fix, name);
}

/** Whether X is the reader's own sample index (a file without a time column): 0, 1, 2, … */
function isSampleIndex(ds: WaveformDataset, x: Float64Array): boolean {
  if (ds.xUnit !== '' || !/^sample$/i.test(ds.xName)) return false;
  for (let i = 0; i < x.length; i++) if (x[i] !== i) return false;
  return true;
}

/**
 * The plotter's dataset as the FFT tool's columns: X first (left out when it is only the sample index; never the
 * default time column when it is a frequency), then each analog channel. A stepped record keeps its first run,
 * digital lines are left out, and at most `MAX_COLS` columns are kept; each such choice is a note.
 */
export function datasetFromWaveform(ds: WaveformDataset, id: string, name: string, notes: ReadNote[] = []): ParsedDataset {
  const out = [...notes];
  let analog = ds.channels.filter((ch) => ch.kind === 'analog');
  if (analog.length === 0) throw Object.assign(new Error(`${name} holds only digital lines, which the FFT tool does not analyse.`), { code: 'fftDigitalOnly' });
  const digital = ds.channels.length - analog.length;
  if (digital > 0) out.push({ key: 'digital', params: { count: digital } });
  let x = ds.x;
  let from = 0;
  let to = x.length;
  const runs = ds.sweep?.runs ?? [];
  if (runs.length > 1) {
    from = runs[0].start;
    to = runs[0].start + runs[0].count;
    out.push({ key: 'firstRun', params: { runs: runs.length, label: runs[0].label } });
  }
  const part = (v: Float64Array | Float32Array): Float64Array => {
    const f = v instanceof Float64Array ? v : Float64Array.from(v);
    return from === 0 && to === f.length ? f : f.slice(from, to);
  };
  x = part(x);
  const keepX = !isSampleIndex(ds, x);
  const max = MAX_COLS - (keepX ? 1 : 0);
  if (analog.length > max) {
    out.push({ key: 'columns', params: { kept: max, total: analog.length } });
    analog = analog.slice(0, max);
  }
  const freq = ds.xUnit.toLowerCase() === 'hz' || !!ds.xLogDefault;
  if (keepX && freq) out.push({ key: 'frequency', params: { name: ds.xName } });
  const specs: ColumnSpec[] = [];
  if (keepX) specs.push({ name: ds.xName || 'X', unit: ds.xUnit, values: x, timeCandidate: !freq, isTime: ds.xUnit === 's' });
  for (const ch of analog) specs.push({ name: ch.name, unit: ch.unit, values: part(ch.values) });
  const fs = keepX && ds.xUnit === 's' && ds.sampleRateHz && ds.sampleRateHz > 0 ? ds.sampleRateHz : null;
  return datasetFromColumns(id, name, ds.format, specs, fs, out);
}

/** A read that failed, for the page: a word key (`fft.data.err.<key>`) with its values, and where it went wrong. */
export interface ReadProblem {
  file: string;
  key: string;
  params: Record<string, string>;
  line?: number;
  column?: number;
  /** The reader options that may help, each a one-press re-read (offered as buttons). */
  fixes: ImportFixId[];
  /**
   * X1a: "Read as raw samples" is offered (the readers' `raw-samples` fix, as the plotter's loader offers it for an
   * unknown or refused format). It needs its form (X1c), so it is not one of `fixes`; the form's first guess of the
   * sample type and byte order is in `params.rawType` and `params.rawOrder`.
   */
  raw?: true;
}

const FORMAT_KEYS = new Set(['unsupported', 'unknown', 'ambiguous', 'parquet-encrypted', 'parquet-codec', 'tdms-index', 'damaged', 'not-read']);
const PAIR_KEYS = new Set(['missing-data', 'missing-header', 'siq-missing-data', 'siq-missing-header', 'r3-missing-data', 'r3-missing-header']);

/** What a failed read says: the reader's error kind, values and fixes, by its `code` (the plotter's error kinds). */
export function readProblem(err: unknown, file: string): ReadProblem {
  const e = (err ?? {}) as { code?: unknown; name?: string; message?: string; params?: Record<string, string>; issue?: ImportIssue };
  const detail = typeof e.message === 'string' ? e.message : String(err);
  if (e.code === 'cancelled' || e.name === 'LoadCancelledError') return { file, key: 'cancelled', params: { file }, fixes: [] };
  if (e.code === 'importLine' && e.issue) {
    const i = e.issue;
    return {
      file,
      key: i.problem === 'columns' ? 'lineColumns' : 'lineNumber',
      params: { file, line: String(i.line), column: String(i.column), excerpt: i.excerpt, expected: String(i.expected), found: String(i.found) },
      line: i.line,
      column: i.column,
      fixes: i.fixes.filter((f) => f !== 'raw-samples'), // a line's issue never offers it (csv.ts); a format error does
    };
  }
  if (e.code === 'format' && e.params) {
    const problem = e.params.problem ?? '';
    const raw = /raw-samples/.test(e.params.fixes ?? '') ? { raw: true as const } : {};
    return FORMAT_KEYS.has(problem) ? { file, key: `format.${problem}`, params: { detail, ...e.params, file }, fixes: [], ...raw } : { file, key: 'other', params: { file, detail }, fixes: [], ...raw };
  }
  if (e.code === 'rsRtb' && e.params && PAIR_KEYS.has(e.params.problem ?? '')) return { file, key: 'pair', params: { file, need: e.params.need ?? '' }, fixes: [] };
  if (e.code === 'fftDigitalOnly') return { file, key: 'digital', params: { file }, fixes: [] };
  // X1c: the cap's code (`why`) and values, so the card words it in the page's language (`fft.start.limit.<why>`).
  if (e.name === 'WaveformLimitError') return { file, key: 'limit', params: { ...e.params, file, detail, ...(typeof e.code === 'string' ? { why: e.code } : {}) }, fixes: [] };
  return { file, key: 'other', params: { file, detail }, fixes: [] };
}
