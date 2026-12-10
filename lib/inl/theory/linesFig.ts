/**
 * Step T1a (notes-T0.md §2, topic 1): the data of Figures `anatomy`, `lines`, `sum` (interactive) and `offsetGain`.
 * A 3-bit DAC with fixed level errors e = [0, 0.10, 0.35, 0.20, 0.55, 0.40, 0.25, 0] LSB (end points on the line, so
 * the terminal LSB is exactly 1); levels are built from hundredths so the slider's positions land on exact values
 * (δ = −1.35 makes code 4's step exactly flat: DNL = −1, not monotonic, as the analyser counts it). Every number is
 * synth.ts `linearityTruth`'s, which the tests compare with linearity.ts `linearityTable`.
 */

import { linearityTruth, type LinearityTruth } from '../synth';
import {
  arrowItems, barsPath, bracePath, circle, codeAxis, guidePath, heldPath, keysOf, linAxis, linePath, PLOT, pathItem, polyPath, text, val, xScale, yScale,
  type FigData, type Item, type Panel, type Rect,
} from './frame';

/** Level errors of the 3-bit DAC, in hundredths of an LSB. */
export const ANATOMY_E100: readonly number[] = Object.freeze([0, 10, 35, 20, 55, 40, 25, 0]);
const CODES = 8;
const CODE_LIST = Array.from({ length: CODES }, (_, k) => k);

/** The levels (LSB) with code 4 moved by `i` slider steps of 0.05 LSB. */
export function anatomyLevels(i = 0): Float64Array {
  return Float64Array.from(CODE_LIST, (k) => (100 * k + ANATOMY_E100[k] + (k === 4 ? 5 * i : 0)) / 100);
}

const sxCodes = (r: Rect = PLOT) => xScale(-0.5, CODES - 0.5, r);

/** The levels as held steps with dots (colour 0). */
function levelItems(sx: ReturnType<typeof xScale>, sy: ReturnType<typeof yScale>, v: ArrayLike<number>): Item[] {
  const items: Item[] = [pathItem(heldPath(sx, sy, CODE_LIST, v), 'line', { c: 0 })];
  for (let k = 0; k < CODES; k++) items.push(circle(sx.at(k), sy.at(v[k]), 2.6, 'dot', { c: 0 }));
  return items;
}

const lineAcross = (sx: ReturnType<typeof xScale>, sy: ReturnType<typeof yScale>, a: number, b: number) =>
  linePath(sx.at(sx.lo), sy.at(a + b * sx.lo), sx.at(sx.hi), sy.at(a + b * sx.hi));

// ---- Figure 2: anatomy ----

let anatomyMemo: FigData | null = null;

/** One step braced against the ideal 1 LSB (DNL[4]) and code 4's distance to the end-point line (INL[4]). */
export function anatomyFig(): FigData {
  if (anatomyMemo) return anatomyMemo;
  const v = anatomyLevels();
  const tr = linearityTruth(v);
  const sx = sxCodes();
  const sy = yScale(-0.6, 7.6);
  const items: Item[] = [pathItem(lineAcross(sx, sy, tr.offset, tr.lsb), 'dash', { c: 1 }), ...levelItems(sx, sy, v)];
  // The step 3 → 4 on its riser (x = 3.5): braced right of it, the ideal 1 LSB braced left of it.
  const xr = sx.at(3.5);
  items.push(pathItem(bracePath(xr + 3, sy.at(v[3]), sy.at(v[4]), 1, 6), 'brace', { tone: 'accent' }));
  items.push(pathItem(bracePath(xr - 3, sy.at(v[3]), sy.at(v[3] + tr.lsb), -1, 6), 'brace', { tone: 'muted' }));
  items.push(text(xr - 11, sy.at(v[3] + tr.lsb / 2) + 4, 'end', 'num', { key: 'ideal' }, { tone: 'muted' }));
  // INL[4]: from the line up to the level, at code 4.
  const x4 = sx.at(4);
  items.push(...arrowItems(x4, sy.at(tr.offset + 4 * tr.lsb), x4, sy.at(v[4]), { tone: 'accent' }));
  // Labels: the step's top-left, INL's bottom-right, with leaders.
  items.push(text(54, 26, 'start', 'num', { key: 'step' }), text(54, 40, 'start', 'num', { key: 'dnl' }));
  items.push(pathItem(linePath(110, 44, xr + 9, sy.at((v[3] + v[4]) / 2)), 'leader'));
  const yl = sy.at(2.1);
  items.push(text(sx.at(4.35), yl, 'start', 'num', { key: 'inl' }));
  items.push(pathItem(linePath(sx.at(4.5), yl - 11, x4 + 2, sy.at((tr.offset + 4 * tr.lsb + v[4]) / 2)), 'leader'));
  const panels: Panel[] = [{ id: 'a', plots: [{ rect: PLOT, x: codeAxis(sx, 0, 7, 1, 'code'), y: linAxis(sy, true, 'level') }], items }];
  anatomyMemo = {
    id: 'anatomy', panels,
    series: { levels: Array.from(v), dnl: Array.from(tr.dnl), inl: Array.from(tr.inl) },
    values: { step: val(v[4] - v[3], 2), dnl: val(tr.dnl[4], 2, { plus: true }), inl: val(tr.inl[4], 2, { plus: true }), lsb: val(tr.lsb, 2, { few: true }) },
    keys: keysOf(panels),
  };
  return anatomyMemo;
}

// ---- Figure 3: lines ----

let linesMemo: FigData | null = null;

function maxAbs(a: ArrayLike<number>): { k: number; v: number } {
  let k = 0;
  for (let i = 1; i < a.length; i++) if (Math.abs(a[i]) > Math.abs(a[k])) k = i;
  return { k, v: a[k] };
}

/** Panel A: the levels with the end-point (dashed) and best-fit (solid) lines; panel B: INL against each line. */
export function linesFig(): FigData {
  if (linesMemo) return linesMemo;
  const v = anatomyLevels();
  const tr = linearityTruth(v);
  const sx = sxCodes();
  const sy = yScale(-0.6, 7.6);
  const a: Item[] = [
    pathItem(lineAcross(sx, sy, tr.offset, tr.lsb), 'dash', { c: 1 }),
    pathItem(lineAcross(sx, sy, tr.bestOffset, tr.bestLsb), 'line', { c: 2 }),
    ...levelItems(sx, sy, v),
    pathItem(linePath(54, 22, 72, 22), 'dash', { c: 1 }), text(77, 26, 'start', 'text', { key: 'endLine' }),
    pathItem(linePath(54, 36, 72, 36), 'line', { c: 2 }), text(77, 40, 'start', 'text', { key: 'bestLine' }),
  ];
  const sb = yScale(-0.5, 1.0);
  const xs = CODE_LIST.map((k) => sx.at(k));
  const endMax = maxAbs(tr.inl);
  const bestMax = maxAbs(tr.inlBest);
  const b: Item[] = [pathItem(guidePath(sb, PLOT, [-0.5, 0.5]), 'guide')];
  for (const [inl, c] of [[tr.inl, 1], [tr.inlBest, 2]] as const) {
    b.push(pathItem(polyPath(xs, Array.from(inl, (y) => sb.at(y))), c === 1 ? 'dash' : 'line', { c }));
    for (let k = 0; k < CODES; k++) b.push(circle(xs[k], sb.at(inl[k]), 2.6, 'dot', { c }));
  }
  b.push(circle(sx.at(endMax.k), sb.at(endMax.v), 6, 'ring', { c: 1 }), circle(sx.at(bestMax.k), sb.at(bestMax.v), 6, 'ring', { c: 2 }));
  // T2: the labels in ink with a swatch of their line (text in a data colour would not read 4.5:1 in every theme).
  b.push(pathItem(linePath(54, 22, 72, 22), 'dash', { c: 1 }), text(77, 26, 'start', 'num', { key: 'endMax' }));
  b.push(pathItem(linePath(54, 36, 72, 36), 'line', { c: 2 }), text(77, 40, 'start', 'num', { key: 'bestMax' }));
  const panels: Panel[] = [
    { id: 'a', key: 'titleA', plots: [{ rect: PLOT, x: codeAxis(sx, 0, 7, 1, 'code'), y: linAxis(sy, true, 'level') }], items: a },
    { id: 'b', key: 'titleB', plots: [{ rect: PLOT, x: codeAxis(sx, 0, 7, 1, 'code'), y: linAxis(sb, true, 'inlAxis'), zeroAt: sb.at(0) }], items: b },
  ];
  linesMemo = {
    id: 'lines', panels,
    series: { levels: Array.from(v), inlEnd: Array.from(tr.inl), inlBest: Array.from(tr.inlBest) },
    values: {
      endMax: val(Math.abs(endMax.v), 2, { few: true }), endMaxAt: val(endMax.k, 0), bestMax: val(Math.abs(bestMax.v), 2, { few: true }), bestMaxAt: val(bestMax.k, 0),
      bestLsb: val(tr.bestLsb, 4, { few: true }), bestOffset: val(tr.bestOffset, 3, { few: true }),
    },
    keys: keysOf(panels),
  };
  return linesMemo;
}

// ---- Figure 4: sum (interactive) ----

/** The slider: code 4's level moved by −1.6 … +1.0 LSB in steps of 0.05 (D71). */
export const SUM_SLIDER = Object.freeze({ min: -1.6, max: 1.0, step: 0.05, value: 0 });
const SUM_LO = -32;
const SUM_HI = 20;
const sumCache: Array<FigData | undefined> = new Array(SUM_HI - SUM_LO + 1);

/** The slider's position as a whole number of steps, clamped. */
export const sumIndex = (deltaLsb: number): number => Math.max(SUM_LO, Math.min(SUM_HI, Math.round(deltaLsb * 20)));

const SUM_TOP: Rect = { x: 48, y: 10, w: 282, h: 76 };
const SUM_BOT: Rect = { x: 48, y: 104, w: 282, h: 76 };

/** DNL bars (top) and INL per code (bottom) with code 4 moved by δ; arrows show INL[k] = INL[k − 1] + DNL[k]. Cached
 *  per slider position. */
export function sumFig(deltaLsb: number): FigData {
  const i = sumIndex(deltaLsb);
  const hit = sumCache[i - SUM_LO];
  if (hit) return hit;
  const v = anatomyLevels(i);
  const tr: LinearityTruth = linearityTruth(v);
  const sx = sxCodes(SUM_TOP);
  const st = yScale(-1.6, 1.6, SUM_TOP);
  const sb = yScale(-1.6, 1.6, SUM_BOT);
  const top: Item[] = [pathItem(guidePath(st, SUM_TOP, [-1, 1]), 'guide')];
  const xs = CODE_LIST.map((k) => sx.at(k));
  const plain: number[] = [];
  const hot: number[] = [];
  for (let k = 1; k < CODES; k++) (k === 4 || k === 5 ? hot : plain).push(k);
  top.push(pathItem(barsPath(plain.map((k) => xs[k]), st.at(0), plain.map((k) => st.at(tr.dnl[k])), 8), 'fill', { c: 0 }));
  top.push(pathItem(barsPath(hot.map((k) => xs[k]), st.at(0), hot.map((k) => st.at(tr.dnl[k])), 8), 'fill', { tone: 'accent' }));
  const bot: Item[] = [pathItem(guidePath(sb, SUM_BOT, [-1, 1]), 'guide')];
  bot.push(pathItem(polyPath(xs, Array.from(tr.inl, (y) => sb.at(y))), 'line', { c: 0 }));
  for (let k = 1; k < CODES; k++) {
    const y0 = sb.at(tr.inl[k - 1]);
    const y1 = sb.at(tr.inl[k]);
    if (Math.abs(y1 - y0) >= 6) bot.push(...arrowItems(xs[k] - 8, y0, xs[k] - 8, y1, k === 4 || k === 5 ? { tone: 'accent', h: 4 } : { tone: 'muted', h: 4 }));
  }
  for (let k = 0; k < CODES; k++) bot.push(circle(xs[k], sb.at(tr.inl[k]), 2.6, 'dot', k === 4 ? { tone: 'accent' } : { c: 0 }));
  const panels: Panel[] = [{
    id: 'a',
    plots: [
      // T2: ticks at −1, 0, +1 LSB, where the guides are (linear ticks found room for 0 alone in 76 units).
      { rect: SUM_TOP, x: null, y: codeAxis(st, -1, 1, 1, 'dnlAxis'), zeroAt: st.at(0) },
      { rect: SUM_BOT, x: codeAxis(sx, 0, 7, 1, 'code'), y: codeAxis(sb, -1, 1, 1, 'inlAxis'), zeroAt: sb.at(0) },
    ],
    items: [...top, ...bot],
  }];
  const mono = tr.nonMonotonicAt.length === 0;
  const fig: FigData = {
    id: 'sum', panels,
    series: { levels: Array.from(v), dnl: Array.from(tr.dnl), inl: Array.from(tr.inl) },
    values: {
      delta: val(i / 20, 2, { plus: true }), dnl4: val(tr.dnl[4], 2, { plus: true }), dnl5: val(tr.dnl[5], 2, { plus: true }), inl4: val(tr.inl[4], 2, { plus: true }),
      maxDnl: val(Math.abs(tr.maxDnl[1]), 2), maxDnlAt: val(tr.maxDnl[0], 0), maxInl: val(Math.abs(tr.maxInl[1]), 2), maxInlAt: val(tr.maxInl[0], 0),
      rmsDnl: val(tr.rmsDnl, 2), monotonic: val(mono ? 1 : 0, 0), nonMonoAt: val(mono ? -1 : tr.nonMonotonicAt[0], 0),
    },
    keys: keysOf(panels, ['slider', 'readout', mono ? 'mono' : 'nonMono']),
  };
  sumCache[i - SUM_LO] = fig;
  return fig;
}

// ---- Figure 5: offsetGain ----

/** Offset +0.6 LSB and span +8 % against the ideal line of 3 bits and a full scale of 8 LSB (zero 0, Q₀ = 1). */
export function offsetGainLevels(): Float64Array {
  return Float64Array.from(CODE_LIST, (k) => (60 + 108 * k) / 100);
}
export const OFFSET_GAIN_IDEAL = Object.freeze({ bits: 3, fullScaleV: 8, divisor: 'codes' as const, zeroV: 0, sign: 1 as const });

let ogMemo: FigData | null = null;

/** The ideal line (dashed), the measured end-point line (solid), the offset arrowed at code 0, a dotted line parallel to
 *  the ideal through the measured code 0 and the gain error arrowed at the last code. */
export function offsetGainFig(): FigData {
  if (ogMemo) return ogMemo;
  const v = offsetGainLevels();
  const id = OFFSET_GAIN_IDEAL;
  const q0 = id.fullScaleV / 2 ** id.bits;
  const last = CODES - 1;
  const offset = v[0] - (id.zeroV + 0 * q0);
  const gain = v[last] - v[0] - last * q0;
  const sx = sxCodes();
  const sy = yScale(-0.8, 9.2);
  const items: Item[] = [
    pathItem(lineAcross(sx, sy, id.zeroV, q0), 'dash', { tone: 'muted' }),
    pathItem(lineAcross(sx, sy, v[0], q0), 'dotted', { tone: 'muted' }),
    pathItem(lineAcross(sx, sy, v[0], (v[last] - v[0]) / last), 'line', { c: 0 }),
  ];
  for (let k = 0; k < CODES; k++) items.push(circle(sx.at(k), sy.at(v[k]), 2.6, 'dot', { c: 0 }));
  const x0 = sx.at(0);
  const xl = sx.at(last);
  items.push(...arrowItems(x0 + 7, sy.at(id.zeroV), x0 + 7, sy.at(v[0]), { tone: 'accent', h: 4 }));
  items.push(...arrowItems(xl + 7, sy.at(v[0] + last * q0), xl + 7, sy.at(v[last]), { tone: 'accent', h: 4 }));
  // Labels: offset bottom-right of code 0, gain top-left, the lines' names beside them.
  // T3: the offset's words in the empty area under the lines, clear of the zero line, with a leader to its arrow.
  const yo = sy.at(0.75);
  items.push(text(sx.at(1.6), yo, 'start', 'num', { key: 'offset' }));
  items.push(pathItem(linePath(sx.at(1.55), yo - 4, x0 + 10, sy.at(v[0] / 2)), 'leader'));
  items.push(text(54, 26, 'start', 'num', { key: 'gain' }));
  items.push(pathItem(linePath(sx.at(4.6), 29, xl + 3, sy.at((v[0] + last * q0 + v[last]) / 2)), 'leader'));
  items.push(text(sx.at(5.9), sy.at(4.9), 'start', 'text', { key: 'idealLine' }, { tone: 'muted' }));
  items.push(text(sx.at(4.0), sy.at(6.3), 'end', 'text', { key: 'measuredLine' }, { c: 0 }));
  const panels: Panel[] = [{ id: 'a', plots: [{ rect: PLOT, x: codeAxis(sx, 0, 7, 1, 'code'), y: linAxis(sy, true, 'level'), zeroAt: sy.at(0) }], items }];
  const fs = id.fullScaleV;
  ogMemo = {
    id: 'offsetGain', panels,
    series: { levels: Array.from(v), ideal: CODE_LIST.map((k) => id.zeroV + k * q0) },
    values: {
      offsetLsb: val(offset / q0, 2, { few: true, plus: true }), offsetPct: val((100 * offset) / fs, 1, { few: true, plus: true }),
      gainLsb: val(gain / q0, 2, { few: true, plus: true }), gainPct: val((100 * gain) / fs, 1, { few: true, plus: true }),
      span: val((100 * (v[last] - v[0])) / (last * q0) - 100, 1, { few: true, plus: true }),
    },
    keys: keysOf(panels),
  };
  return ogMemo;
}

