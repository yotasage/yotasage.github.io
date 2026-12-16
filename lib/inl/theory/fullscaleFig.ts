/**
 * Step T1b (notes-T0.md §2, topic 7): the data of Figures `bit0` and `lsbDef`. `bit0`: a 6-bit DAC of 6.25 V full
 * scale (synth.ts `dacLevels` with bit errors and a little random error); every step in mV, the bit-0 steps (even →
 * odd code: no carry) against the others, their median Q₀ and the full scale 2⁶·Q₀ snapped to a common value, all as
 * fullscale.ts `guessFullScale` gives them (the tests compare). `lsbDef`: a 2-bit converter's levels by IEEE 1241
 * (Q = FSR/2^N, the last level 1 LSB below FSR) and by the datasheet convention of levels at both ends
 * (Q = FSR/(2^N − 1)); analytical.
 */

import { guessFullScale } from '../fullscale';
import { dacLevels, type DacSpec } from '../synthBase';
import {
  bracePath, circle, codeAxis, keysOf, linAxis, linePath, n2, PLOT, pathItem, text, val, xScale, yScale,
  type Axis, type FigData, type Item, type Panel,
} from './frame';

// ---- Figure 19: bit0 ----

/** Bit errors in V (bit 0 heavier by 0.14 mV, so Q₀ reads 97.8 mV against the nominal 97.66). */
export const BIT0_SPEC: Readonly<DacSpec> = Object.freeze({
  codes: 64, zeroV: 0, lsbV: 6.25 / 64, bitErrorsV: [0.00014, -0.0003, 0.0005, -0.0008, 0.0012, -0.002], randomLsb: 0.002, seed: 5,
});

export interface Bit0Data {
  levels: Float64Array;
  /** Step k = V[k] − V[k − 1] (mV), k = 1 … 63; `bit0` marks the even → odd steps. */
  steps: number[];
  bit0: boolean[];
  q0Mv: number;
  rawV: number;
  fullScaleV: number;
  snapPct: number;
}

let bit0Memo: Bit0Data | null = null;

export function bit0Data(): Bit0Data {
  if (bit0Memo) return bit0Memo;
  const levels = dacLevels(BIT0_SPEC);
  const steps: number[] = [];
  const bit0: boolean[] = [];
  for (let k = 1; k < levels.length; k++) {
    steps.push(1000 * (levels[k] - levels[k - 1]));
    bit0.push(k % 2 === 1);
  }
  const g = guessFullScale(Array.from(levels, (value, code) => ({ code, value })));
  if (!g || g.reason.key !== 'levels') throw new Error('bit0: no full-scale guess');
  bit0Memo = { levels, steps, bit0, q0Mv: 1000 * g.reason.lsbV, rawV: g.reason.rawV, fullScaleV: g.fullScaleV, snapPct: g.reason.snapPct };
  return bit0Memo;
}

let bit0FigMemo: FigData | null = null;

/** Every step against its code: the bit-0 steps as accent dots on their median line Q₀, the others hollow and muted;
 *  the words and the legend in the strip left free above the steps. */
export function bit0Fig(): FigData {
  if (bit0FigMemo) return bit0FigMemo;
  const d = bit0Data();
  let lo = Infinity;
  let hi = -Infinity;
  for (const s of d.steps) (lo = Math.min(lo, s)), (hi = Math.max(hi, s));
  const sx = xScale(0, 64);
  // T5: whole mV at both ends and the top on a multiple of 5, so the ticks are 95, 100, 105 (short enough to stay clear
  // of the axis word) and the top grid line is the frame's, leaving the three rows of words between grid lines.
  const sy = yScale(Math.floor(lo - 0.4), 5 * Math.ceil((hi + 0.4) / 5));
  const items: Item[] = [pathItem(linePath(PLOT.x, sy.at(d.q0Mv), PLOT.x + PLOT.w, sy.at(d.q0Mv)), 'line', { tone: 'accent' })];
  d.steps.forEach((s, i) => {
    if (!d.bit0[i]) items.push(circle(sx.at(i + 1), sy.at(s), 2, 'hollow', { tone: 'muted' }));
  });
  d.steps.forEach((s, i) => {
    if (d.bit0[i]) items.push(circle(sx.at(i + 1), sy.at(s), 2.2, 'dot', { tone: 'accent' }));
  });
  const r = [PLOT.y + 12, PLOT.y + 26, PLOT.y + 40];
  items.push(text(54, r[0], 'start', 'num', { key: 'q0' }, { size: 10 }), text(54, r[1], 'start', 'num', { key: 'fs' }, { size: 10 }));
  // The legend in a third row, its two entries side by side (the steps lie in the lower half, below about y = 90).
  items.push(circle(57, r[2] - 3.5, 2.2, 'dot', { tone: 'accent' }), text(64, r[2], 'start', 'text', { key: 'even' }, { size: 10 }));
  items.push(circle(sx.at(34) + 3, r[2] - 3.5, 2, 'hollow', { tone: 'muted' }), text(sx.at(34) + 10, r[2], 'start', 'text', { key: 'others' }, { size: 10 }));
  const panels: Panel[] = [{ id: 'a', plots: [{ rect: PLOT, x: codeAxis(sx, 0, 64, 16, 'code'), y: linAxis(sy, true, 'stepAxis') }], items }];
  bit0FigMemo = {
    id: 'bit0', panels,
    series: { steps: d.steps, levels: Array.from(d.levels) },
    values: {
      q0: val(d.q0Mv, 1), bits: val(6, 0), raw: val(d.rawV, 2), fs: val(d.fullScaleV, 2), pct: val(Math.abs(d.snapPct), 1), n0: val(d.bit0.filter(Boolean).length, 0),
      nominal: val((1000 * BIT0_SPEC.lsbV), 2),
    },
    keys: keysOf(panels),
  };
  return bit0FigMemo;
}

// ---- Figure 20: lsbDef ----

/** Two bits, the full-scale range FSR = 1: IEEE 1241's Q = FSR/2^N (levels 0 … FSR − Q) and the both-ends
 *  convention's Q = FSR/(2^N − 1) (levels 0 … FSR). */
export const LSB_DEF = Object.freeze({ bits: 2 });

let lsbDefMemo: FigData | null = null;

/** Each panel: the four levels as held steps with dots, the FSR line dashed, Q braced on the first step; panel A also
 *  braces the gap of 1 LSB between the last level and FSR. Levels rise, so the words go in the empty upper left. */
export function lsbDefFig(): FigData {
  if (lsbDefMemo) return lsbDefMemo;
  const n = 2 ** LSB_DEF.bits;
  const qs = [1 / n, 1 / (n - 1)];
  const sx = xScale(-0.5, n - 0.5);
  const sy = yScale(-0.08, 1.14);
  const panel = (id: 'a' | 'b', q: number): Panel => {
    const lv = Array.from({ length: n }, (_, k) => k * q);
    let d = `M${n2(sx.at(-0.5))} ${n2(sy.at(lv[0]))}H${n2(sx.at(0.5))}`;
    for (let k = 1; k < n; k++) d += `V${n2(sy.at(lv[k]))}H${n2(sx.at(k + 0.5))}`;
    const items: Item[] = [
      pathItem(linePath(PLOT.x, sy.at(1), PLOT.x + PLOT.w, sy.at(1)), 'dash', { tone: 'muted' }),
      pathItem(d, 'line', { c: 0 }),
      ...lv.map((v, k) => circle(sx.at(k), sy.at(v), 2.8, 'dot', { c: 0 })),
      text(PLOT.x + PLOT.w - 4, sy.at(1) - 5, 'end', 'text', { key: 'fsr' }, { size: 10 }),
      // Q on the first riser (x = ½), braced right of it.
      pathItem(bracePath(sx.at(0.5) + 4, sy.at(0), sy.at(q), 1, 5), 'brace', { tone: 'accent' }),
      text(sx.at(0.5) + 13, sy.at(q / 2) + 4, 'start', 'num', { key: id === 'a' ? 'qA' : 'qB' }, { size: 10 }),
      text(54, PLOT.y + 34, 'start', 'num', { key: id === 'a' ? 'ruleA' : 'ruleB' }, { size: 10 }),
      text(54, PLOT.y + 47, 'start', 'text', { key: id === 'a' ? 'lastA' : 'lastB' }, { size: 10 }),
    ];
    if (id === 'a') {
      const x3 = sx.at(n - 1) - 8;
      items.push(pathItem(bracePath(x3, sy.at(lv[n - 1]), sy.at(1), -1, 5), 'brace', { tone: 'accent' }));
      items.push(text(x3 - 9, sy.at((lv[n - 1] + 1) / 2) + 4, 'end', 'num', { key: 'gap' }, { size: 10 }));
    }
    const y: Axis = { ticks: lv.concat(1).filter((v, i, a) => a.indexOf(v) === i).map((v) => ({ v, at: sy.at(v), d: v === 0 || v === 1 ? 0 : 2 })), minor: [], key: 'levelAxis', log: false };
    return { id, key: id === 'a' ? 'titleA' : 'titleB', plots: [{ rect: PLOT, x: codeAxis(sx, 0, n - 1, 1, 'code'), y }], items };
  };
  const panels = [panel('a', qs[0]), panel('b', qs[1])];
  lsbDefMemo = {
    id: 'lsbDef', panels,
    series: { qA: [qs[0]], qB: [qs[1]] },
    values: { bits: val(LSB_DEF.bits, 0), n: val(n, 0), nm1: val(n - 1, 0), qA: val(qs[0], 2), qB: val(qs[1], 3) },
    keys: keysOf(panels),
  };
  return lsbDefMemo;
}

