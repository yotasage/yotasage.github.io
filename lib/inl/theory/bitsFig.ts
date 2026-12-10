/**
 * Step T1a (notes-T0.md §2, topic 4): the data of Figures `weights` and `carry`. Both DACs come from synth.ts
 * `dacLevels` (binary weights with errors, no random part); the DNL is synth.ts `linearityTruth`'s on the end-point
 * line. The tests recover `weights` exactly with bitweights.ts `fitBitWeights` and find `carry`'s steps with arch.ts
 * `carrySteps`.
 */

import { dacLevels, linearityTruth, type DacSpec } from '../synthBase';
import {
  barsPath, circle, codeAxis, heldPath, keysOf, linAxis, linePath, PLOT, pathItem, text, val, xScale, yScale,
  type FigData, type Item, type Panel, type Rect,
} from './frame';

// ---- Figure 12: weights ----

/** A 3-bit DAC whose bits weigh w₀ = 1.08, w₁ = 1.94 and w₂ = 4.10 LSB. */
export const WEIGHTS_SPEC: Readonly<DacSpec> = Object.freeze({ codes: 8, zeroV: 0, lsbV: 1, bitErrorsV: [0.08, -0.06, 0.1] });

const W_RECT: Rect = { x: 48, y: 12, w: 282, h: 156 };
let weightsMemo: FigData | null = null;

const pattern = (k: number, bits: number): string => k.toString(2).padStart(bits, '0');

/** Per code a stacked bar of the weights of its set bits (one colour per bit), its bit pattern under it, and the ideal
 *  staircase as a dashed outline. */
export function weightsFig(): FigData {
  if (weightsMemo) return weightsMemo;
  const v = dacLevels(WEIGHTS_SPEC);
  const w = [v[1] - v[0], v[2] - v[0], v[4] - v[0]];
  const sx = xScale(-0.5, 7.5, W_RECT);
  const sy = yScale(0, 7.8, W_RECT);
  const codes = Array.from({ length: 8 }, (_, k) => k);
  const items: Item[] = [pathItem(heldPath(sx, sy, codes, codes, 0.5), 'dash', { tone: 'muted' })];
  const hw = 0.3 * sx.k;
  for (let b = 0; b < 3; b++) {
    const xs: number[] = [];
    const y0: number[] = [];
    const y1: number[] = [];
    for (const k of codes) {
      if (!((k >> b) & 1)) continue;
      let below = v[0];
      for (let j = 0; j < b; j++) if ((k >> j) & 1) below += w[j];
      xs.push(sx.at(k));
      y0.push(sy.at(below));
      y1.push(sy.at(below + w[b]));
    }
    items.push(pathItem(barsPath(xs, y0, y1, hw), 'fill', { c: b }));
  }
  for (const k of codes) {
    items.push(circle(sx.at(k), sy.at(v[k]), 2.2, 'dot', { tone: 'ink' }));
    items.push(text(sx.at(k), W_RECT.y + W_RECT.h + 29, 'middle', 'mono', { text: pattern(k, 3) }, { size: 10 }));
  }
  // T4: the axis word under the bit patterns (where Axes would draw it, it lay on them), in the axis words' ink.
  items.push(text(W_RECT.x + W_RECT.w / 2, W_RECT.y + W_RECT.h + 43, 'middle', 'text', { key: 'code' }, { size: 10, tone: 'muted' }));
  for (let b = 0; b < 3; b++) {
    // T4: between the grid lines at 4 and 6 (High Contrast draws them bright), at size 10.
    const y = W_RECT.y + 46 + 12 * (2 - b);
    items.push(pathItem(barsPath([58], y - 7.5, [y + 0.5], 4), 'fill', { c: b }), text(66, y, 'start', 'num', { key: `w${b}` }, { c: b, size: 10 }));
  }
  const panels: Panel[] = [{ id: 'a', plots: [{ rect: W_RECT, x: codeAxis(sx, 0, 7, 1), y: linAxis(sy, true, 'level') }], items }];
  weightsMemo = { id: 'weights', panels, series: { levels: Array.from(v), w }, values: { w0: val(w[0], 2), w1: val(w[1], 2), w2: val(w[2], 2), v7: val(v[7], 2) }, keys: keysOf(panels) };
  return weightsMemo;
}

// ---- Figure 13: carry ----

/** A 4-bit DAC with the top bit 0.45 LSB short (and small errors in the others). */
export const CARRY_SPEC: Readonly<DacSpec> = Object.freeze({ codes: 16, zeroV: 0, lsbV: 1, bitErrorsV: [0.02, -0.04, -0.1, -0.45] });

let carryMemo: FigData | null = null;

/** DNL bars per code on the end-point line; the major carry 7 → 8 in the accent ("0111 → 1000"), the quarter carries
 *  3 → 4 and 11 → 12 labelled lighter. */
export function carryFig(): FigData {
  if (carryMemo) return carryMemo;
  const v = dacLevels(CARRY_SPEC);
  const tr = linearityTruth(v);
  const sx = xScale(-0.5, 15.5);
  const sy = yScale(-0.45, 0.3);
  const plain: number[] = [];
  for (let k = 1; k < 16; k++) if (k !== 8 && k !== 4 && k !== 12) plain.push(k);
  const bars = (ks: number[]) => barsPath(ks.map((k) => sx.at(k)), sy.at(0), ks.map((k) => sy.at(tr.dnl[k])), 5);
  const items: Item[] = [
    pathItem(bars(plain), 'fill', { c: 0 }),
    pathItem(bars([4, 12]), 'fill', { c: 0 }),
    pathItem(bars([8]), 'fill', { tone: 'accent' }),
  ];
  const yTop = PLOT.y + 13;
  for (const k of [4, 12]) {
    items.push(text(sx.at(k), yTop, 'middle', 'mono', { text: `${pattern(k - 1, 4)} → ${pattern(k, 4)}` }, { size: 10, tone: 'muted' }));
    items.push(pathItem(linePath(sx.at(k), yTop + 3, sx.at(k), Math.min(sy.at(0), sy.at(tr.dnl[k])) - 3), 'leader'));
  }
  items.push(text(sx.at(8), sy.at(tr.dnl[8]) + 15, 'middle', 'mono', { text: `${pattern(7, 4)} → ${pattern(8, 4)}` }, { size: 10, tone: 'accent' }));
  items.push(text(sx.at(8), sy.at(tr.dnl[8]) + 28, 'middle', 'num', { key: 'major' }, { size: 10, tone: 'accent' }));
  const panels: Panel[] = [{ id: 'a', plots: [{ rect: PLOT, x: codeAxis(sx, 0, 15, 1, 'code'), y: linAxis(sy, true, 'dnlAxis'), zeroAt: sy.at(0) }], items }];
  carryMemo = {
    id: 'carry', panels,
    series: { levels: Array.from(v), dnl: Array.from(tr.dnl) },
    values: {
      dnl8: val(tr.dnl[8], 2, { plus: true }), dnl4: val(tr.dnl[4], 2, { plus: true }), dnl12: val(tr.dnl[12], 2, { plus: true }),
      maxDnl: val(Math.abs(tr.maxDnl[1]), 2), maxDnlAt: val(tr.maxDnl[0], 0), topBit: val(CARRY_SPEC.bitErrorsV![3], 2, { plus: true }), lsb: val(tr.lsb, 3),
    },
    keys: keysOf(panels),
  };
  return carryMemo;
}
