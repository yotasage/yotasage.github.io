/**
 * The data exports as steps (E2d): the delimited text (CSV, TSV) in chunks of rows, read straight from each trace's
 * time axis and stored values with its transform (the arithmetic of `tr.x`/`tr.y`, so no 10M-sample copies are made),
 * and the matplotlib ZIP bundle streamed through fflate's `Zip`, so neither the CSV text nor the archive is built in
 * one step. `exportTracesDelimited` and `exportMatplotlibZipBundle` (exporters.ts) run these to the end.
 */

import { Zip, ZipDeflate, strToU8 } from 'fflate';
import type { SweepInfo } from '../waveforms/spiceSweep';
import { runsMatch, sameRows, seekFrom } from './alignRuns';
import { axisSorted } from './data/timeAxis';
import { csvCell } from './escape';
import { generateMatplotlibCode } from './exportCode';
import { exportDisplayListSteps } from './scene/export';
import { type Steps, runSteps } from './scene/steps';
import { countItems, itemsCounted } from './scene/stepsProgress';
import { reportProgress, scaledProgress } from './worker/sliced';
import { displayListSvgSteps } from './scene/svg';
import { isFamily, shownRuns } from './sweepView';
import { makeTrace, traceAxis, traceLength, traceRunView, traceXf } from './traceData';
import type { CursorState, FigureConfig, ResolvedTrace } from './types';

/** Rows per step (5 numbers per row on 4 traces: about 1–2 ms in Node). */
const ROWS = 1 << 11;

/** One column of a trace: its length, a value by index and a run of values into `out` (from index `s`). */
interface Column {
  n: number;
  at(i: number): number;
  fill(out: Float64Array, s: number, e: number): void;
}

function xColumn(tr: ResolvedTrace): Column {
  const axis = tr.axis;
  const t = tr.transform;
  if (!axis || !tr.values || !t) {
    const x = tr.x;
    return { n: x.length, at: (i) => x[i], fill: (out, s, e) => { for (let i = s; i < e; i++) out[i - s] = x[i]; } };
  }
  const off = t.xOffset;
  if (axis.kind === 'uniform') {
    const { t0, dt, n } = axis;
    return { n, at: (i) => t0 + i * dt + off, fill: (out, s, e) => { for (let i = s; i < e; i++) out[i - s] = t0 + i * dt + off; } };
  }
  const v = axis.values;
  return { n: v.length, at: (i) => v[i] + off, fill: (out, s, e) => { for (let i = s; i < e; i++) out[i - s] = v[i] + off; } };
}

function yColumn(tr: ResolvedTrace): Column {
  const t = tr.transform;
  const values = tr.values;
  if (!tr.axis || !values || !t) {
    const y = tr.y;
    return { n: y.length, at: (i) => y[i], fill: (out, s, e) => { for (let i = s; i < e; i++) out[i - s] = y[i]; } };
  }
  const { gain, offset } = t;
  if (gain === 1 && offset === 0) return { n: values.length, at: (i) => values[i], fill: (out, s, e) => { for (let i = s; i < e; i++) out[i - s] = values[i]; } };
  return { n: values.length, at: (i) => values[i] * gain + offset, fill: (out, s, e) => { for (let i = s; i < e; i++) out[i - s] = values[i] * gain + offset; } };
}

/**
 * A record's Y on the reference X, as `alignChannelToX` makes it: linear interpolation with a cursor kept across chunks
 * (`fill` must be called in order), searched again where the reference goes back (a family of runs, BL752) when the
 * record's own X rises (`rises`, asked only then).
 */
function alignedColumn(sx: Column, sy: Column, ref: Column, rises: () => boolean): Column {
  const m = sx.n;
  const n = ref.n;
  if (m === 0) return { n, at: () => 0, fill: (out, s, e) => out.fill(0, 0, e - s) };
  const y0 = sy.at(0);
  if (m === 1) return { n, at: () => y0, fill: (out, s, e) => out.fill(y0, 0, e - s) };
  const xFirst = sx.at(0);
  const xLast = sx.at(m - 1);
  const yLast = sy.at(m - 1);
  let j = 0;
  let back: boolean | null = null;
  return {
    n,
    at: () => NaN, // not used: rows read the aligned columns through `fill`
    fill(out, s, e) {
      for (let i = s; i < e; i++) {
        const tx = ref.at(i);
        if (tx <= xFirst) {
          out[i - s] = y0;
          continue;
        }
        if (tx >= xLast) {
          out[i - s] = yLast;
          continue;
        }
        if (back) j = seekFrom(sx.at, j, m - 2, tx);
        else while (j + 1 < m - 1 && sx.at(j + 1) < tx) j++;
        let x0 = sx.at(j);
        if (tx < x0 && (back ??= rises())) {
          j = seekFrom(sx.at, 0, m - 2, tx);
          x0 = sx.at(j);
        }
        const x1 = sx.at(j + 1);
        const alpha = x1 > x0 ? (tx - x0) / (x1 - x0) : 0;
        const ya = sy.at(j);
        out[i - s] = ya + (sy.at(j + 1) - ya) * alpha;
      }
    },
  };
}

/** Most columns a family is given beside another X, and most cells of them (fewer runs on a very long X, at least 4). */
const RUN_COLUMNS = 200;
const RUN_CELLS = 20_000_000;

/** A family on a reference with the same runs, `rows`: its run `k` alone is read on the rows of the reference's run `k`. */
function pairedColumn(tr: ResolvedTrace, ref: Column, rows: SweepInfo): Column {
  let k = 0;
  let col: Column | null = null;
  const sub = (start: number, n: number): Column => ({ n, at: (i) => ref.at(start + i), fill: () => undefined });
  return {
    n: ref.n,
    at: () => NaN,
    fill(out, s, e) {
      out.fill(NaN, 0, e - s);
      for (let i = s; i < e && k < rows.runs.length; ) {
        const r = rows.runs[k];
        const end = Math.min(e, r.start + r.count);
        const from = Math.max(i, r.start);
        if (from < end) {
          if (!col) {
            const run = runTrace(tr, k);
            col = traceLength(run) > 0 ? alignedColumn(xColumn(run), yColumn(run), sub(r.start, r.count), () => true) : null;
          }
          col?.fill(out.subarray(from - s), from - r.start, end - r.start);
        }
        if (r.start + r.count > e) return;
        i = Math.max(i, r.start + r.count);
        k++;
        col = null;
      }
    },
  };
}

/** Run `k` of a family as a trace of its own. */
function runTrace(tr: ResolvedTrace, k: number): ResolvedTrace {
  const v = traceRunView(tr, k)!;
  return makeTrace(tr.config, v.axis, v.values, traceXf(tr), tr.kind, undefined, tr.runLabel);
}

/**
 * A visible trace's columns beside the reference: its own samples where the rows are its own, its values on the
 * reference's X (a plain trace has one at every row, also of a family), run by run for a family with the reference's
 * runs. Any other family has no single value at a row: it gets a column per shown run, named by the run, or in the
 * script's data file, whose columns are counted, one empty column (the script brings the family's own points).
 */
function columnsOf(tr: ResolvedTrace, name: string, first: ResolvedTrace, ref: Column, script: boolean): { name: string; col: Column }[] {
  const sx = xColumn(tr);
  const sy = yColumn(tr);
  if (tr === first || sameRows(ref, sx, first.sweep, tr.sweep)) return [{ name, col: sy }];
  const sw = tr.sweep;
  if (!isFamily(sw)) return [{ name, col: alignedColumn(sx, sy, ref, () => axisSorted(traceAxis(tr))) }];
  if (runsMatch(first.sweep, sw)) return [{ name, col: pairedColumn(tr, ref, first.sweep!) }];
  if (script) return [{ name, col: { n: 0, at: () => NaN, fill: () => undefined } }];
  const shown = shownRuns(sw, tr.config.sweepView);
  const most = Math.min(RUN_COLUMNS, Math.max(4, Math.floor(RUN_CELLS / Math.max(1, ref.n))));
  // Past the cap, runs evenly spaced from the first to the last; the first column's name says so.
  const runs = shown.length > most ? Array.from({ length: most }, (_, i) => shown[Math.round((i * (shown.length - 1)) / (most - 1))]) : shown;
  return runs.map((k, i) => {
    const run = runTrace(tr, k);
    const rx = xColumn(run);
    const ry = yColumn(run);
    const note = i === 0 && runs.length < shown.length ? ` (${runs.length} of ${shown.length} runs)` : '';
    return {
      name: `${name} ${sw.runs[k].label}${note}`,
      col: rx.n === 0 ? { n: 0, at: () => NaN, fill: () => undefined } : !isFamily(first.sweep) && sameRows(ref, rx) ? ry : alignedColumn(rx, ry, ref, () => true),
    };
  });
}

/**
 * The visible traces as delimited text, handed to `sink` in pieces whose concatenation is the file: the header,
 * then each chunk of rows with its leading newline. X is the first visible trace's; the others are read on it (`columnsOf`)
 * (`exportTracesDelimited`).
 */
export function* delimitedSteps(traces: ResolvedTrace[], delimiter: ',' | '\t', useScriptHeaders: boolean, sink: (piece: string) => Steps<void>): Steps<void> {
  const visible = traces.filter((t) => t.config.visible);
  if (visible.length === 0) return;
  const ref = xColumn(visible[0]);
  const named = visible.flatMap((tr, i) => columnsOf(tr, useScriptHeaders ? `y_${i + 1}` : String(tr.config.label ?? ''), visible[0], ref, useScriptHeaders));
  const cols = named.map((c) => c.col);
  yield* sink(
    [
      useScriptHeaders ? 'x' : 'X',
      ...named.map((c) => (useScriptHeaders ? c.name : csvCell(c.name.replace(/[\r\n]+/g, ' '), delimiter))),
    ].join(delimiter)
  );
  const n = ref.n;
  // Fewer rows per step beside the many columns of a family's runs.
  const chunk = cols.length > visible.length ? Math.max(32, Math.min(ROWS, Math.floor((8 * ROWS) / cols.length))) : ROWS;
  const xs = new Float64Array(ROWS);
  const ys = cols.map(() => new Float64Array(ROWS));
  const rows: string[] = [];
  for (let s = 0; s < n; s += chunk) {
    const e = Math.min(n, s + chunk);
    ref.fill(xs, s, e);
    for (let j = 0; j < cols.length; j++) {
      const c = cols[j];
      // A column shorter than X leaves its cells empty from its end on.
      const ce = Math.min(e, c.n);
      if (ce > s) c.fill(ys[j], s, ce);
      if (ce < e) ys[j].fill(NaN, Math.max(0, ce - s), e - s);
    }
    rows.length = 0;
    for (let k = 0; k < e - s; k++) {
      let row = String(xs[k]);
      for (let j = 0; j < ys.length; j++) {
        const v = ys[j][k];
        row += delimiter + (Number.isFinite(v) ? String(v) : '');
      }
      rows.push(row);
    }
    yield* sink(`\n${rows.join('\n')}`);
    // O3b: the share by the rows written ("rows 2.1 M of 10 M").
    reportProgress(e / n, { n: e, of: n, unit: 'rows' });
    if (e < n) yield;
  }
}

/** The whole delimited text, in steps (pieces concatenated as they come: no step copies the whole text). */
export function* delimitedTextSteps(traces: ResolvedTrace[], delimiter: ',' | '\t', useScriptHeaders = false): Steps<string> {
  let text = '';
  yield* delimitedSteps(traces, delimiter, useScriptHeaders, function* (p) {
    text += p;
  });
  return text;
}

/**
 * The delimited text cut at `limit` characters (the dialog's preview) with the whole text's length: the rows are
 * still all formatted (the length counts them), but only the first `limit` characters are kept.
 */
export function* delimitedCutSteps(traces: ResolvedTrace[], delimiter: ',' | '\t', limit: number | undefined): Steps<{ text: string; length: number }> {
  if (limit === undefined) {
    const text = yield* delimitedTextSteps(traces, delimiter);
    return { text, length: text.length };
  }
  let text = '';
  let length = 0;
  yield* delimitedSteps(traces, delimiter, false, function* (p) {
    if (length < limit) text += p.slice(0, limit - length);
    length += p.length;
  });
  return { text, length };
}

/** Bytes deflated per step of the ZIP bundle. */
const ZIP_PIECE = 1 << 15;

/** `bytes` as a whole file of the archive, `ZIP_PIECE` per step. */
function* pushAll(f: ZipDeflate, bytes: Uint8Array): Steps<void> {
  if (bytes.length === 0) f.push(bytes, true);
  for (let s = 0; s < bytes.length; s += ZIP_PIECE) {
    const e = Math.min(bytes.length, s + ZIP_PIECE);
    f.push(bytes.subarray(s, e), e === bytes.length);
    yield;
  }
}

/** The ZIP bundle's base name: letters, digits, `_` and `-`. */
export const bundleName = (base: string): string => base.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'plotter';

/** A file the publication bundle (E3b) adds to the archive instead of the matplotlib bundle's own SVG. */
export interface BundleFile {
  name: string;
  bytes: Uint8Array;
  /** Stored without compression (PNG and PDF are compressed already). */
  stored?: boolean;
}

/** The matplotlib ZIP bundle (`<name>.py`, `<name>_data.csv`, `<name>.svg`) streamed through fflate in steps; with
 *  `files` (E3b's publication bundle: PDF, SVG, PNG, TikZ of the preset) those are written instead of its SVG. */
export function* zipBundleSteps(traces: ResolvedTrace[], figure: FigureConfig, cursors: CursorState, baseFilename = 'plotter', files?: readonly BundleFile[]): Steps<Uint8Array> {
  const safe = bundleName(baseFilename);
  const out: Uint8Array[] = [];
  let size = 0;
  let failure: Error | null = null;
  const zip = new Zip((err, chunk) => {
    if (err) failure = err;
    else {
      out.push(chunk);
      size += chunk.length;
    }
  });
  const file = (name: string, level: 0 | 1 | 6 = 6): ZipDeflate => {
    const f = new ZipDeflate(name, { level });
    zip.add(f);
    return f;
  };
  const py = generateMatplotlibCode(traces, figure, cursors, { dataFile: `${safe}_data.csv` });
  yield;
  yield* pushAll(file(`${safe}.py`), strToU8(py));
  // The samples at level 1: about 4 times as fast as 6 (a 10M-row file in seconds, not a minute), a little larger.
  const csv = file(`${safe}_data.csv`, 1);
  // Deflate is the slow part: fflate compresses 64 kB at a time, so at most 32 kB are pushed per step.
  // O3b: the samples are most of the bundle's time (their rows counted), then its drawing by items, then the copy.
  yield* scaledProgress(
    delimitedSteps(traces, ',', true, function* (p) {
      const b = strToU8(p);
      for (let s = 0; s < b.length; s += ZIP_PIECE) {
        csv.push(b.subarray(s, Math.min(b.length, s + ZIP_PIECE)));
        yield;
      }
    }),
    0.02,
    0.9
  );
  csv.push(new Uint8Array(0), true);
  yield;
  if (files) {
    for (const f of files) yield* pushAll(file(f.name, f.stored ? 0 : 6), f.bytes);
  } else {
    const { list, measure } = yield* exportDisplayListSteps(traces, figure, cursors, 960, false, false);
    yield;
    yield* pushAll(file(`${safe}.svg`), strToU8(yield* itemsCounted(displayListSvgSteps(list, { measure }), countItems(list.items), 0.9, 0.98)));
  }
  zip.end();
  if (failure) throw failure;
  // The archive is tens of MB for millions of rows: copied into one array 4 MB per step.
  const bytes = new Uint8Array(size);
  let o = 0;
  let mark = 0;
  for (const c of out) {
    bytes.set(c, o);
    o += c.length;
    if (o - mark > 1 << 22) {
      mark = o;
      yield;
    }
  }
  return bytes;
}

/** `zipBundleSteps` at once. */
export const zipBundle = (traces: ResolvedTrace[], figure: FigureConfig, cursors: CursorState, baseFilename = 'plotter', files?: readonly BundleFile[]): Uint8Array =>
  runSteps(zipBundleSteps(traces, figure, cursors, baseFilename, files));
