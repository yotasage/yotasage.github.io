/**
 * The data exports as steps (E2d): the delimited text (CSV, TSV) in chunks of rows, read straight from each trace's
 * time axis and stored values with its transform (the arithmetic of `tr.x`/`tr.y`, so no 10M-sample copies are made),
 * and the matplotlib ZIP bundle streamed through fflate's `Zip`, so neither the CSV text nor the archive is built in
 * one step. `exportTracesDelimited` and `exportMatplotlibZipBundle` (exporters.ts) run these to the end.
 */

import { Zip, ZipDeflate, strToU8 } from 'fflate';
import { csvCell } from './escape';
import { generateMatplotlibCode } from './exportCode';
import { exportDisplayListSteps } from './scene/export';
import { type Steps, runSteps } from './scene/steps';
import { countItems, itemsCounted } from './scene/stepsProgress';
import { reportProgress, scaledProgress } from './worker/sliced';
import { displayListSvgSteps } from './scene/svg';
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
 * A trace's Y on the reference X, as `alignChannelToX` makes it: its own samples when its X has the reference's
 * length and ends, else linear interpolation with a cursor kept across chunks (`fill` must be called in order).
 */
function alignedColumn(tr: ResolvedTrace, ref: Column): Column {
  const sx = xColumn(tr);
  const sy = yColumn(tr);
  const m = sx.n;
  const n = ref.n;
  if (m === n && m > 0 && sx.at(0) === ref.at(0) && sx.at(m - 1) === ref.at(n - 1)) return sy;
  if (m === 0) return { n, at: () => 0, fill: (out, s, e) => out.fill(0, 0, e - s) };
  const y0 = sy.at(0);
  if (m === 1) return { n, at: () => y0, fill: (out, s, e) => out.fill(y0, 0, e - s) };
  const xFirst = sx.at(0);
  const xLast = sx.at(m - 1);
  const yLast = sy.at(m - 1);
  let j = 0;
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
        while (j + 1 < m - 1 && sx.at(j + 1) < tx) j++;
        const x0 = sx.at(j);
        const x1 = sx.at(j + 1);
        const alpha = x1 > x0 ? (tx - x0) / (x1 - x0) : 0;
        const ya = sy.at(j);
        out[i - s] = ya + (sy.at(j + 1) - ya) * alpha;
      }
    },
  };
}

/**
 * The visible traces as delimited text, handed to `sink` in pieces whose concatenation is the file: the header,
 * then each chunk of rows with its leading newline. X is the first visible trace's; the others are aligned to it
 * (`exportTracesDelimited`).
 */
export function* delimitedSteps(traces: ResolvedTrace[], delimiter: ',' | '\t', useScriptHeaders: boolean, sink: (piece: string) => Steps<void>): Steps<void> {
  const visible = traces.filter((t) => t.config.visible);
  if (visible.length === 0) return;
  const ref = xColumn(visible[0]);
  const cols = visible.map((tr) => alignedColumn(tr, ref));
  yield* sink(
    [
      useScriptHeaders ? 'x' : 'X',
      ...visible.map((t, i) => (useScriptHeaders ? `y_${i + 1}` : csvCell(String(t.config.label ?? '').replace(/[\r\n]+/g, ' '), delimiter))),
    ].join(delimiter)
  );
  const n = ref.n;
  const xs = new Float64Array(ROWS);
  const ys = cols.map(() => new Float64Array(ROWS));
  const rows: string[] = [];
  for (let s = 0; s < n; s += ROWS) {
    const e = Math.min(n, s + ROWS);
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
