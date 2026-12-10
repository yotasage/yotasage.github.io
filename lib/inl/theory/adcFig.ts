/**
 * Step T1a (notes-T0.md §2, topic 6): the data of Figure `ramp` (interactive). A 5-bit ADC from adc/synth.ts
 * `adcLevels` (seeded, code 11 missing, one wide code), a ramp of uniform inputs over −0.5 … 31.5 LSB drawn exactly as
 * adc/synth.ts `rampCodes` draws it, so the first n samples of every slider position are the same; the histogram is
 * counted on as the slider moves up and kept per position. Levels and the ideal count by adc/histogram.ts `rampLevels`,
 * β₉₉ = Z99/√H_ideal as `analyseHistogram` gives it; the tests compare every position with `analyseHistogram` and
 * check-theoryfig.mjs with ref.py's numpy.
 */

import { exp10 } from '../../plotter/ticks';
import { rampLevels, Z99 } from '../adc/histogram';
import { adcLevels, adcTruth, quantise, type AdcSpec } from '../adc/synth';
import { rng } from '../synth';
import {
  barsPath, codeAxis, keysOf, linAxis, linePath, n2, PLOT, pathItem, text, trianglePath, val, xScale, yScale,
  type FigData, type Item, type Panel,
} from './frame';

export const RAMP_ADC: Readonly<AdcSpec> = Object.freeze({ bits: 5, seed: 156, dnlSigma: 0.12, missing: [11] });
export const RAMP_INPUT = Object.freeze({ fromLsb: -0.5, toLsb: 31.5, seed: 5 });
/** The slider's positions: 10³, 3·10³ … 10⁶ samples; the default 10⁴ (D71). */
export const RAMP_SAMPLES: readonly number[] = Object.freeze([3, 3.5, 4, 4.5, 5, 5.5, 6].map((e) => (Number.isInteger(e) ? exp10(e) : 3 * exp10(e - 0.5))));
export const RAMP_DEFAULT = 2;

export interface RampTruth {
  t: Float64Array;
  dnl: Float64Array;
  missing: number[];
  /** The widest code (largest true DNL). */
  wide: number;
}

let truthMemo: RampTruth | null = null;

export function rampTruth(): RampTruth {
  if (truthMemo) return truthMemo;
  const t = adcLevels(RAMP_ADC);
  const tr = adcTruth(t);
  let wide = 1;
  for (let k = 2; k < t.length - 1; k++) if (tr.terminal.dnl[k] > tr.terminal.dnl[wide]) wide = k;
  truthMemo = { t, dnl: tr.terminal.dnl, missing: tr.missing, wide };
  return truthMemo;
}

// The ramp drawn on as far as asked; a copy of the counts kept per position.
const counts: Array<Float64Array | undefined> = new Array(RAMP_SAMPLES.length);
let gen: { r: () => number; h: Float64Array; n: number } | null = null;

/** The histogram of the first `RAMP_SAMPLES[pos]` samples. */
export function rampCounts(pos: number): Float64Array {
  const p = Math.max(0, Math.min(RAMP_SAMPLES.length - 1, Math.round(pos)));
  const hit = counts[p];
  if (hit) return hit;
  const t = rampTruth().t;
  if (!gen) gen = { r: rng(RAMP_INPUT.seed), h: new Float64Array(t.length), n: 0 };
  const want = RAMP_SAMPLES[p];
  if (gen.n > want) {
    // Positions are counted upwards; a lower one after a higher one starts again (only when the cache was cleared).
    gen = { r: rng(RAMP_INPUT.seed), h: new Float64Array(t.length), n: 0 };
  }
  const { r, h } = gen;
  const from = RAMP_INPUT.fromLsb;
  const span = RAMP_INPUT.toLsb - RAMP_INPUT.fromLsb;
  for (let i = gen.n; i < want; i++) h[quantise(t, from + span * r())]++;
  gen.n = want;
  counts[p] = Float64Array.from(h);
  return counts[p]!;
}

const figs: Array<FigData | undefined> = new Array(RAMP_SAMPLES.length);

/** T3: whether position `pos`'s figure is computed already (the page then draws it at once; else after a frame that
 *  can show the wait, CLAUDE.md "Every wait is shown"). */
export const rampReady = (pos: number): boolean => figs[Math.max(0, Math.min(RAMP_SAMPLES.length - 1, Math.round(pos)))] !== undefined;

/** Panel A: code against input, the staircase with its uneven widths; panel B: the ramp histogram with the ideal count,
 *  the end bins grey ("left out"), the missing code's ▲ and the wide code. Cached per slider position. */
export function rampFig(pos: number = RAMP_DEFAULT): FigData {
  const p = Math.max(0, Math.min(RAMP_SAMPLES.length - 1, Math.round(pos)));
  const hit = figs[p];
  if (hit) return hit;
  const truth = rampTruth();
  const h = rampCounts(p);
  const m = h.length;
  const lv = rampLevels(h);
  const lsb = (lv.t[m - 1] - lv.t[1]) / (m - 2);
  const dnl = new Float64Array(m).fill(NaN);
  for (let k = 1; k < m - 1; k++) dnl[k] = (lv.t[k + 1] - lv.t[k]) / lsb - 1;
  let maxDnl = 0;
  let maxDnlAt = 1;
  let trueMax = 0;
  let maxErr = 0;
  const missing = new Set(truth.missing);
  for (let k = 1; k < m - 1; k++) {
    maxErr = Math.max(maxErr, Math.abs(dnl[k] - truth.dnl[k]));
    if (missing.has(k)) continue;
    if (Math.abs(dnl[k]) > maxDnl) {
      maxDnl = Math.abs(dnl[k]);
      maxDnlAt = k;
    }
    trueMax = Math.max(trueMax, Math.abs(truth.dnl[k]));
  }
  // Panel A: the transfer.
  const ax = xScale(-1, 32);
  const ay = yScale(-1.5, 32.5);
  const t = truth.t;
  let d = `M${n2(ax.at(RAMP_INPUT.fromLsb))} ${n2(ay.at(0))}`;
  for (let k = 1; k < m; k++) d += `H${n2(ax.at(t[k]))}V${n2(ay.at(k))}`;
  d += `H${n2(ax.at(RAMP_INPUT.toLsb))}`;
  const w = truth.wide;
  const a: Item[] = [
    pathItem(d, 'line', { c: 0 }),
    pathItem(linePath(ax.at(t[w]), ay.at(w), ax.at(t[w + 1]), ay.at(w)), 'line', { tone: 'accent' }),
  ];
  for (const k of truth.missing) a.push(pathItem(trianglePath(ax.at(t[k]) + 6, ay.at(k) - 3, 3.5), 'fill', { tone: 'bad' }));
  // Panel B: the histogram.
  let top = 0;
  for (let k = 0; k < m; k++) top = Math.max(top, h[k]);
  const bx = xScale(-0.5, m - 0.5);
  const by = yScale(0, top * 1.8);
  const inner: number[] = [];
  for (let k = 1; k < m - 1; k++) if (k !== w) inner.push(k);
  const bars = (ks: number[]) => barsPath(ks.map((k) => bx.at(k)), by.at(0), ks.map((k) => by.at(h[k])), 0.36 * bx.k);
  const b: Item[] = [
    pathItem(bars(inner), 'fill', { c: 0 }),
    pathItem(bars([0, m - 1]), 'fill', { tone: 'muted' }),
    pathItem(bars([w]), 'fill', { tone: 'accent' }),
    pathItem(linePath(PLOT.x, by.at(lv.hIdeal), PLOT.x + PLOT.w, by.at(lv.hIdeal)), 'dash', { tone: 'ink' }),
  ];
  const rows = [PLOT.y + 12, PLOT.y + 25, PLOT.y + 38, PLOT.y + 51];
  b.push(text(54, rows[0], 'start', 'text', { key: 'endBins' }, { size: 10, tone: 'muted' }));
  b.push(pathItem(linePath(bx.at(0), rows[0] + 3, bx.at(0), by.at(h[0]) - 3), 'leader'));
  for (const k of truth.missing) {
    const x = bx.at(k);
    b.push(pathItem(trianglePath(x, by.at(0) - 10, 3.5), 'fill', { tone: 'bad' }));
    b.push(text(x, rows[1], 'middle', 'text', { key: 'missing' }, { size: 10, tone: 'bad' }));
    b.push(pathItem(linePath(x, rows[1] + 3, x, by.at(0) - 12), 'leader'));
  }
  // T3: the ideal count named beside a swatch of its dashed line (top right), the wide code's words in two rows right
  // of its leader, so no leader crosses a word.
  b.push(pathItem(linePath(200, rows[0] - 3.5, 216, rows[0] - 3.5), 'dash', { tone: 'ink' }));
  b.push(text(220, rows[0], 'start', 'num', { key: 'hIdeal' }, { size: 10 }));
  b.push(text(PLOT.x + PLOT.w - 6, rows[2], 'end', 'text', { key: 'wide' }, { size: 10, tone: 'accent' }));
  b.push(text(PLOT.x + PLOT.w - 6, rows[3], 'end', 'num', { key: 'wide2' }, { size: 10, tone: 'accent' }));
  b.push(pathItem(linePath(bx.at(w), rows[3] + 3, bx.at(w), by.at(h[w]) - 3), 'leader'));
  const panels: Panel[] = [
    { id: 'a', key: 'titleA', plots: [{ rect: PLOT, x: linAxis(ax, false, 'input'), y: codeAxis(ay, 0, 31, 8, 'codeOut') }], items: a },
    { id: 'b', key: 'titleB', plots: [{ rect: PLOT, x: codeAxis(bx, 0, 31, 4, 'code'), y: linAxis(by, true, 'countAxis') }], items: b },
  ];
  const fig: FigData = {
    id: 'ramp', panels,
    series: { counts: Array.from(h), dnl: Array.from(dnl), trueDnl: Array.from(truth.dnl), t: Array.from(truth.t) },
    values: {
      n: val(RAMP_SAMPLES[p], 0), hIdeal: val(lv.hIdeal, 1), maxDnl: val(maxDnl, 2), maxDnlAt: val(maxDnlAt, 0), trueMaxDnl: val(trueMax, 2),
      maxErr: val(maxErr, 2), beta99: val(Z99 / Math.sqrt(lv.hIdeal), 2), wide: val(w, 0), wideDnl: val(dnl[w], 2, { plus: true }),
      wideTrue: val(truth.dnl[w], 2, { plus: true }), missing: val(truth.missing[0] ?? -1, 0),
    },
    keys: keysOf(panels, ['slider', 'readout']),
  };
  figs[p] = fig;
  return fig;
}
