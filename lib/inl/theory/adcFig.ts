/**
 * Step T1a (notes-T0.md §2, topic 6): the data of Figure `ramp` (interactive). A 5-bit ADC from adc/synth.ts
 * `adcLevels` (seeded, code 11 missing, one wide code), a ramp of uniform inputs over −0.5 … 31.5 LSB drawn exactly as
 * adc/synth.ts `rampCodes` draws it, so the first n samples of every slider position are the same; the histogram is
 * counted on as the slider moves up and kept per position. Levels and the ideal count by adc/histogram.ts `rampLevels`,
 * β₉₉ = Z99/√H_ideal as `analyseHistogram` gives it; the tests compare every position with `analyseHistogram` and
 * check-theoryfig.mjs with ref.py's numpy.
 */

import { exp10 } from '../../plotter/ticks';
import { idealCounts, rampLevels, sineLevels, Z99 } from '../adc/density';
import { adcLevels, adcTruth, quantise, sineCodes, steppedAdc, type AdcSpec } from '../adc/synthCore';
import type { AdcSine } from '../adc/types';
import { rng } from '../synthBase';
import {
  barsPath, circle, codeAxis, keysOf, linAxis, linePath, n2, PLOT, pathItem, polyPath, text, trianglePath, val, xScale, yScale,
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

// The ramp drawn on as far as asked; a copy of the counts kept at every position it passes.
const counts: Array<Float64Array | undefined> = new Array(RAMP_SAMPLES.length);
let gen: { r: () => number; h: Float64Array; n: number } | null = null;

/** T6: samples drawn between two looks at the clock in `rampCount` (about 0.1 ms each at full speed). */
const RAMP_CHUNK = 1 << 13;

/**
 * T6: counts the ramp on towards position `pos` for about `budgetMs` (Infinity: to the end) and returns how many of its
 * samples are counted, so the page can count in slices with a frame between them and show its progress (CLAUDE.md
 * "Every wait is shown"). Every position passed on the way is kept; the samples are the same in any slicing.
 */
export function rampCount(pos: number, budgetMs = Infinity): number {
  const p = Math.max(0, Math.min(RAMP_SAMPLES.length - 1, Math.round(pos)));
  const want = RAMP_SAMPLES[p];
  if (counts[p]) return want;
  const t = rampTruth().t;
  if (!gen || gen.n > want) {
    // Positions are counted upwards; a lower one after a higher one starts again (only when the cache was cleared).
    gen = { r: rng(RAMP_INPUT.seed), h: new Float64Array(t.length), n: 0 };
  }
  const g = gen;
  const { r, h } = g;
  const from = RAMP_INPUT.fromLsb;
  const span = RAMP_INPUT.toLsb - RAMP_INPUT.fromLsb;
  const end = budgetMs === Infinity ? 0 : performance.now() + budgetMs;
  let q = 0;
  while (q < p && RAMP_SAMPLES[q] <= g.n) q++;
  while (g.n < want) {
    // Up to the next position, the end of this chunk or the asked count, whichever is first.
    const stop = Math.min(RAMP_SAMPLES[q], g.n + RAMP_CHUNK);
    for (let i = g.n; i < stop; i++) h[quantise(t, from + span * r())]++;
    g.n = stop;
    if (stop === RAMP_SAMPLES[q]) {
      counts[q] ??= Float64Array.from(h);
      q++;
    }
    if (end && g.n < want && performance.now() >= end) break;
  }
  return g.n;
}

/** The histogram of the first `RAMP_SAMPLES[pos]` samples. */
export function rampCounts(pos: number): Float64Array {
  const p = Math.max(0, Math.min(RAMP_SAMPLES.length - 1, Math.round(pos)));
  rampCount(p);
  return counts[p]!;
}

const figs: Array<FigData | undefined> = new Array(RAMP_SAMPLES.length);

/** T3: whether position `pos` is counted already (its figure is then drawn at once, the rest is cheap; else the page
 *  counts in slices with `rampCount` and shows the wait, CLAUDE.md "Every wait is shown"). */
export const rampReady = (pos: number): boolean => counts[Math.max(0, Math.min(RAMP_SAMPLES.length - 1, Math.round(pos)))] !== undefined;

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
  // K20 (BL480): the counts' plot starts 10 units further right, so a six-character tick word ("25 000" at 10⁶ samples)
  // keeps clear of the rotated axis word, and the bars' baseline is its zero line (no grid line under the words).
  const rb = { ...PLOT, x: PLOT.x + 10, w: PLOT.w - 10 };
  const bx = xScale(-0.5, m - 0.5, rb);
  const by = yScale(0, top * 1.8);
  const inner: number[] = [];
  for (let k = 1; k < m - 1; k++) if (k !== w) inner.push(k);
  const bars = (ks: number[]) => barsPath(ks.map((k) => bx.at(k)), by.at(0), ks.map((k) => by.at(h[k])), 0.36 * bx.k);
  const b: Item[] = [
    pathItem(bars(inner), 'fill', { c: 0 }),
    pathItem(bars([0, m - 1]), 'fill', { tone: 'muted' }),
    pathItem(bars([w]), 'fill', { tone: 'accent' }),
    pathItem(linePath(rb.x, by.at(lv.hIdeal), rb.x + rb.w, by.at(lv.hIdeal)), 'dash', { tone: 'ink' }),
  ];
  const rows = [PLOT.y + 12, PLOT.y + 25, PLOT.y + 38, PLOT.y + 51];
  b.push(text(rb.x + 6, rows[0], 'start', 'text', { key: 'endBins' }, { size: 10, tone: 'muted' }));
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
    { id: 'b', key: 'titleB', plots: [{ rect: rb, x: codeAxis(bx, 0, 31, 4, 'code'), y: linAxis(by, true, 'countAxis'), zeroAt: by.at(0) }], items: b },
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

// ---- Figure 17: sine (T1b) ----

/** A 6-bit ADC (seeded) and a sine that overdrives it a little at both ends, 10⁵ random phases (adc/synth.ts
 *  `sineCodes`). The levels and the sine's amplitude and centre are adc/histogram.ts `sineLevels`'s, the ideal counts
 *  chart/adc.ts `idealCounts`'s (both in adc/density.ts). */
export const SINE_ADC: Readonly<AdcSpec> = Object.freeze({ bits: 6, seed: 21, dnlSigma: 0.1 });
export const SINE_INPUT = Object.freeze({ n: 100_000, amplitudeLsb: 33.5, centreLsb: 31.7, seed: 22 });

export interface SineData {
  t: Float64Array;
  counts: Float64Array;
  /** IEEE 1241 eq. 27's levels from the counts, the sine found, and the ideal count per code for that sine. */
  levels: Float64Array;
  amplitude: number;
  centre: number;
  sine: AdcSine;
  ideal: Float64Array;
}

let sineMemo: SineData | null = null;

export function sineData(): SineData {
  if (sineMemo) return sineMemo;
  const t = adcLevels(SINE_ADC);
  const m = t.length;
  const codes = sineCodes(t, SINE_INPUT);
  const counts = new Float64Array(m);
  for (let i = 0; i < codes.length; i++) counts[codes[i]]++;
  const lv = sineLevels(counts);
  const ideal = idealCounts({ input: 'sine', sine: lv.sine, hIdeal: NaN, total: codes.length }, m);
  sineMemo = { t, counts, levels: lv.t, amplitude: lv.sine.amplitudeLsb, centre: lv.sine.centreLsb, sine: lv.sine, ideal };
  return sineMemo;
}

let sineFigMemo: FigData | null = null;

/** Panel A: one period of the input against phase, its codes as a held line, the range's end transitions T[1] and
 *  T[M − 1] as guides, the flat tops ringed; panel B: the bathtub histogram, the ideal arcsine count over the inner
 *  codes dashed, the end codes (clipped samples) cut at the top with their counts written beside them. */
export function sineFig(): FigData {
  if (sineFigMemo) return sineFigMemo;
  const sd = sineData();
  const { t, counts: h, ideal } = sd;
  const m = t.length;
  const { amplitudeLsb: A, centreLsb: C } = SINE_INPUT;
  const ax = xScale(0, 360);
  const ay = yScale(-2.5, m + 1.5);
  const P = 180;
  const xs: number[] = [];
  const ys: number[] = [];
  let d = '';
  let prev = -1;
  for (let i = 0; i <= P; i++) {
    const deg = (360 * i) / P;
    const x = C + A * Math.sin((2 * Math.PI * i) / P);
    xs.push(ax.at(deg));
    ys.push(ay.at(x));
    const k = quantise(t, x);
    d += i === 0 ? `M${n2(ax.at(deg))} ${n2(ay.at(k))}` : k !== prev ? `H${n2(ax.at(deg))}V${n2(ay.at(k))}` : '';
    prev = k;
  }
  d += `H${n2(ax.at(360))}`;
  const a: Item[] = [
    pathItem(`M${n2(PLOT.x)} ${n2(ay.at(t[1]))}H${n2(PLOT.x + PLOT.w)}M${n2(PLOT.x)} ${n2(ay.at(t[m - 1]))}H${n2(PLOT.x + PLOT.w)}`, 'guide'),
    pathItem(polyPath(xs, ys), 'dash', { tone: 'muted' }),
    pathItem(d, 'line', { c: 0 }),
    circle(ax.at(90), ay.at(m - 1), 7, 'ring', { tone: 'accent' }),
    circle(ax.at(270), ay.at(0), 7, 'ring', { tone: 'accent' }),
  ];
  // The sine is low from 180° to 360°: the upper right is empty for the legend. T4: the rings' words are its third row
  // (at the top right they lay on the end transition's guide).
  const r0 = PLOT.y + 12;
  a.push(circle(ax.at(205) + 9, r0 + 36.5, 4, 'ring', { tone: 'accent' }), text(ax.at(205) + 23, r0 + 40, 'start', 'text', { key: 'flat' }, { size: 10 }));
  a.push(pathItem(linePath(ax.at(205), r0 + 10.5, ax.at(205) + 18, r0 + 10.5), 'line', { c: 0 }), text(ax.at(205) + 23, r0 + 14, 'start', 'text', { key: 'codes' }, { size: 10 }));
  a.push(pathItem(linePath(ax.at(205), r0 + 23.5, ax.at(205) + 18, r0 + 23.5), 'dash', { tone: 'muted' }), text(ax.at(205) + 23, r0 + 27, 'start', 'text', { key: 'input' }, { size: 10 }));
  // Panel B: the inner codes' tallest count sets the scale; the end codes run past it.
  let top = 0;
  for (let k = 1; k < m - 1; k++) top = Math.max(top, h[k], ideal[k]);
  const bx = xScale(-1, m);
  const by = yScale(0, top * 1.3);
  const inner = Array.from({ length: m - 2 }, (_, i) => i + 1);
  const hw = 0.36 * bx.k;
  const b: Item[] = [
    pathItem(barsPath(inner.map((k) => bx.at(k)), by.at(0), inner.map((k) => by.at(h[k])), hw), 'fill', { c: 0 }),
    pathItem(barsPath([bx.at(0), bx.at(m - 1)], by.at(0), [PLOT.y, PLOT.y], hw), 'fill', { tone: 'muted' }),
    pathItem(polyPath(inner.map((k) => bx.at(k)), inner.map((k) => by.at(ideal[k]))), 'dash', { c: 1 }),
  ];
  // The bath's floor is low in the middle: the end codes' counts and the legend sit there, above it.
  const mid = bx.at((m - 1) / 2);
  // T4: 10 units lower, clear of the grid line at 3000 (High Contrast draws it bright).
  const rb = r0 + 10;
  b.push(text(mid, rb, 'middle', 'num', { key: 'ends' }, { size: 10 }));
  b.push(pathItem(linePath(mid - 52, rb + 10.5, mid - 34, rb + 10.5), 'dash', { c: 1 }), text(mid - 29, rb + 14, 'start', 'text', { key: 'ideal' }, { size: 10 }));
  const panels: Panel[] = [
    { id: 'a', key: 'titleA', plots: [{ rect: PLOT, x: codeAxis(ax, 0, 360, 90, 'phase'), y: codeAxis(ay, 0, m - 1, 16, 'codeOut') }], items: a },
    { id: 'b', key: 'titleB', plots: [{ rect: PLOT, x: codeAxis(bx, 0, m - 1, 16, 'code'), y: linAxis(by, true, 'countAxis') }], items: b },
  ];
  sineFigMemo = {
    id: 'sine', panels,
    series: { counts: Array.from(h), ideal: Array.from(ideal), t: Array.from(t), levels: Array.from(sd.levels) },
    values: {
      n: val(SINE_INPUT.n, 0), h0: val(h[0], 0), hLast: val(h[m - 1], 0), mid: val(h[(m >> 1)], 0), amp: val(sd.amplitude, 1), centre: val(sd.centre, 1),
      over: val(Math.max(sd.sine.overdriveLowLsb, sd.sine.overdriveHighLsb), 1),
    },
    keys: keysOf(panels),
  };
  return sineFigMemo;
}

// ---- Figure 18: stepped (T1b) ----

/** One transition of a 4-bit ADC (seeded) under input noise σ = 0.25 LSB, the input stepped by 0.05 LSB over ±1.2 LSB
 *  around it with 40 readings a step (adc/synth.ts `steppedAdc`, input in LSB). */
export const STEPPED_ADC: Readonly<AdcSpec> = Object.freeze({ bits: 4, seed: 31, dnlSigma: 0.1 });
export const STEPPED_SPEC = Object.freeze({ k: 8, half: 1.2, stepLsb: 0.05, perStep: 40, noiseLsb: 0.25, seed: 32 });

/** The standard normal CDF by erfc (W. J. Cody's rational form as Numerical Recipes' erfcc, |error| < 1.2e-7). */
export function normCdf(z: number): number {
  const x = Math.abs(z) / Math.SQRT2;
  const q = 1 / (1 + 0.5 * x);
  const e = q * Math.exp(-x * x - 1.26551223 + q * (1.00002368 + q * (0.37409196 + q * (0.09678418 + q * (-0.18628806 + q * (0.27886807 + q * (-1.13520398 + q * (1.48851587 + q * (-0.82215223 + q * 0.17087277)))))))));
  return z >= 0 ? 1 - e / 2 : e / 2;
}

export interface SteppedData {
  t: Float64Array;
  input: Float64Array;
  codes: Float64Array;
  /** Per step: its input and the share of its readings with code ≥ k; T[k] as `steppedLevels` takes it (the balance
   *  point x_last − Σ w_j·p_j with trapezoid weights). */
  x: number[];
  p: number[];
  tk: number;
}

let steppedMemo: SteppedData | null = null;

export function steppedData(): SteppedData {
  if (steppedMemo) return steppedMemo;
  const s = STEPPED_SPEC;
  const t = adcLevels(STEPPED_ADC);
  const from = Math.round((t[s.k] - s.half) / s.stepLsb) * s.stepLsb;
  const st = steppedAdc(t, { fromLsb: from, toLsb: from + 2 * s.half + 1e-9, stepLsb: s.stepLsb, perStep: s.perStep, noiseLsb: s.noiseLsb, seed: s.seed, lsbV: 1, zeroV: 0 });
  const x: number[] = [];
  const p: number[] = [];
  for (let i = 0; i < st.input.length; i += s.perStep) {
    let on = 0;
    for (let j = i; j < i + s.perStep; j++) if (st.codes[j] >= s.k) on++;
    x.push(st.input[i]);
    p.push(on / s.perStep);
  }
  const G = x.length;
  let sum = 0;
  for (let j = 0; j < G; j++) sum += (((j + 1 < G ? x[j + 1] : x[j]) - (j > 0 ? x[j - 1] : x[j])) / 2) * p[j];
  steppedMemo = { t, input: st.input, codes: st.codes, x, p, tk: x[G - 1] - sum };
  return steppedMemo;
}

let steppedFigMemo: FigData | null = null;

/** The share of readings at code ≥ k against the input (dots), the ideal noise curve Φ((x − T)/σ) of the true T
 *  (dashed), the ½ line, and T[k] found where the shares balance (ringed, dotted down to the input axis). */
export function steppedFig(): FigData {
  if (steppedFigMemo) return steppedFigMemo;
  const s = STEPPED_SPEC;
  const sd = steppedData();
  const tTrue = sd.t[s.k];
  const sx = xScale(sd.x[0] - 0.08, sd.x[sd.x.length - 1] + 0.08);
  const sy = yScale(-0.06, 1.06);
  const cx: number[] = [];
  const cy: number[] = [];
  for (let i = 0; i <= 120; i++) {
    const x = sx.lo + ((sx.hi - sx.lo) * i) / 120;
    cx.push(sx.at(x));
    cy.push(sy.at(normCdf((x - tTrue) / s.noiseLsb)));
  }
  const items: Item[] = [
    pathItem(linePath(PLOT.x, sy.at(0.5), PLOT.x + PLOT.w, sy.at(0.5)), 'guide'),
    pathItem(polyPath(cx, cy), 'dash', { tone: 'muted' }),
  ];
  for (let j = 0; j < sd.x.length; j++) items.push(circle(sx.at(sd.x[j]), sy.at(sd.p[j]), 2.2, 'dot', { c: 0 }));
  const xt = sx.at(sd.tk);
  items.push(pathItem(linePath(xt, sy.at(0.5) + 6, xt, PLOT.y + PLOT.h), 'dotted', { tone: 'accent' }), circle(xt, sy.at(0.5), 6, 'ring', { tone: 'accent' }));
  // Shares rise left to right: the legend in the empty upper left, T[k]'s words in the empty lower right.
  // T4: under the grid line at 1 (High Contrast draws it bright).
  const r0 = PLOT.y + 26;
  items.push(circle(63, r0 - 3.5, 2.2, 'dot', { c: 0 }), text(77, r0, 'start', 'num', { key: 'share' }, { size: 10 }));
  items.push(pathItem(linePath(54, r0 + 9.5, 72, r0 + 9.5), 'dash', { tone: 'muted' }), text(77, r0 + 13, 'start', 'num', { key: 'noise' }, { size: 10 }));
  const yb = sy.at(0.3);
  items.push(text(xt + 8, yb, 'start', 'num', { key: 'tk' }, { size: 10 }), text(xt + 8, yb + 13, 'start', 'num', { key: 'tTrue' }, { size: 10 }));
  const panels: Panel[] = [{ id: 'a', plots: [{ rect: PLOT, x: linAxis(sx, false, 'input'), y: linAxis(sy, true, 'shareAxis') }], items }];
  steppedFigMemo = {
    id: 'stepped', panels,
    series: { x: sd.x, p: sd.p },
    values: {
      k: val(s.k, 0), km1: val(s.k - 1, 0), tk: val(sd.tk, 2), tTrue: val(tTrue, 2), sigma: val(s.noiseLsb, 2), step: val(s.stepLsb, 2), perStep: val(s.perStep, 0),
    },
    keys: keysOf(panels),
  };
  return steppedFigMemo;
}
