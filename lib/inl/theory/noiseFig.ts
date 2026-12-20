/**
 * Step T1a (notes-T0.md §2, topic 5): the data of Figure `allan`. Two seeded series of 4096 readings (synth.ts `rng`,
 * `normal`): white noise of σ = 30 µV, and the same white noise plus a random walk (slow noise). Their curves are
 * arch.ts `allanCurve` on `allanGrid`, the analyser's own; check-theoryfig.mjs compares them with ref.py's numpy.
 */

import { allanCurve, allanGrid, NOISE_FREE_FACTOR } from '../allanCore';
import { normal, rng } from '../synthBase';
import {
  arrowItems, circle, codeAxis, keysOf, linAxis, linePath, linScale, logAxis, logScale, n2, PLOT, pathItem, polyPath, text, val, yScale,
  type FigData, type Item, type Panel, type Scale, type Tone,
} from './frame';

export const ALLAN_SPEC = Object.freeze({ n: 4096, sigmaUv: 30, walkUv: 1.2, seed: 14 });

export interface AllanInput {
  white: Float64Array;
  slow: Float64Array;
  ms: Int32Array;
}

let inputMemo: AllanInput | null = null;

/** The two series (µV) and the averaging factors. */
export function allanInput(): AllanInput {
  if (inputMemo) return inputMemo;
  const s = ALLAN_SPEC;
  const g = normal(rng(s.seed));
  const white = new Float64Array(s.n);
  const slow = new Float64Array(s.n);
  let walk = 0;
  for (let i = 0; i < s.n; i++) {
    white[i] = s.sigmaUv * g();
    walk += s.walkUv * g();
    slow[i] = s.sigmaUv * g() + walk;
  }
  inputMemo = { white, slow, ms: allanGrid(s.n) };
  return inputMemo;
}

export interface AllanCurves {
  white: ReturnType<typeof allanCurve>;
  slow: ReturnType<typeof allanCurve>;
}

let curvesMemo: AllanCurves | null = null;

export function allanCurves(): AllanCurves {
  if (curvesMemo) return curvesMemo;
  const inp = allanInput();
  curvesMemo = { white: allanCurve(inp.white, inp.ms), slow: allanCurve(inp.slow, inp.ms) };
  return curvesMemo;
}

let figMemo: FigData | null = null;

const curveItems = (sx: Scale, sy: Scale, ms: ArrayLike<number>, ys: ArrayLike<number>, c: number): Item[] => {
  const xs: number[] = [];
  const yv: number[] = [];
  const out: Item[] = [];
  for (let q = 0; q < ms.length; q++) {
    if (sy.log ? !(ys[q] > 0) : !Number.isFinite(ys[q])) {
      xs.push(NaN);
      yv.push(NaN);
      continue;
    }
    xs.push(sx.at(ms[q]));
    yv.push(sy.at(ys[q]));
  }
  out.push(pathItem(polyPath(xs, yv), 'line', { c }));
  for (let q = 0; q < xs.length; q++) if (Number.isFinite(yv[q])) out.push(circle(xs[q], yv[q], 1.8, 'dot', { c }));
  return out;
};

/** A legend swatch from x = 54 to 72 at height `y`: a short line of the curve's look, with its dot when `dot`. */
const swatch = (y: number, role: 'line' | 'dotted' | 'guide', o: { c?: number; tone?: Tone }, dot: boolean): Item[] => {
  const out: Item[] = [pathItem(linePath(54, y, 72, y), role, o)];
  if (dot) out.push(circle(63, y, 1.8, 'dot', o));
  return out;
};

/** Panel A (log–log): σ(τ) of white noise along the dotted 1/√τ guide and of white plus slow noise, its minimum ringed;
 *  panel B: the batch-means ratio against m, the line at 1. τ in readings (τ₀ = 1). */
export function allanFig(): FigData {
  if (figMemo) return figMemo;
  const inp = allanInput();
  const cv = allanCurves();
  const ms = inp.ms;
  const mTop = ms[ms.length - 1];
  const sx = logScale(0.8, mTop * 1.25, PLOT.x, PLOT.x + PLOT.w);
  let lo = Infinity;
  let hi = 0;
  for (const a of [cv.white.adev, cv.slow.adev]) for (let q = 0; q < a.length; q++) {
    lo = Math.min(lo, a[q]);
    hi = Math.max(hi, a[q]);
  }
  const sy = logScale(lo / 1.6, hi * 2.2, PLOT.y + PLOT.h, PLOT.y);
  let qMin = 0;
  for (let q = 1; q < ms.length; q++) if (cv.slow.adev[q] < cv.slow.adev[qMin]) qMin = q;
  const a0 = cv.white.adev[0];
  const a: Item[] = [
    pathItem(linePath(sx.at(1), sy.at(a0), sx.at(mTop), sy.at(a0 / Math.sqrt(mTop))), 'dotted', { tone: 'muted' }),
    ...curveItems(sx, sy, ms, cv.white.adev, 0),
    ...curveItems(sx, sy, ms, cv.slow.adev, 1),
  ];
  const xm = sx.at(ms[qMin]);
  const ym = sy.at(cv.slow.adev[qMin]);
  a.push(circle(xm, ym, 6.5, 'ring', { tone: 'accent' }));
  // T3: the minimum's words centred above its ring (the curves lie below them there), the legend in the empty lower
  // left, each name in ink beside a swatch of its line (notes-T2.md: a data colour as text fails 4.5:1).
  a.push(text(xm, ym - 33, 'middle', 'text', { key: 'min1' }, { size: 10 }), text(xm, ym - 20, 'middle', 'text', { key: 'min2' }, { size: 10 }));
  a.push(pathItem(linePath(xm, ym - 16, xm, ym - 7.5), 'leader'));
  // K20 (BL480): 2.5 units higher than T3's, so no legend word sits on the log grid's lines at 1, 2 and 3 (figCheck.ts).
  const ly = PLOT.y + PLOT.h - 36.5;
  a.push(...swatch(ly, 'line', { c: 0 }, true), text(77, ly + 3.5, 'start', 'text', { key: 'white' }, { size: 10 }));
  a.push(...swatch(ly + 13, 'line', { c: 1 }, true), text(77, ly + 16.5, 'start', 'text', { key: 'slow' }, { size: 10 }));
  a.push(...swatch(ly + 26, 'dotted', { tone: 'muted' }, false), text(77, ly + 29.5, 'start', 'text', { key: 'guide' }, { size: 10 }));
  let rHi = 1;
  for (const r of [cv.white.bmRatio, cv.slow.bmRatio]) for (let q = 0; q < r.length; q++) if (r[q] > rHi) rHi = r[q];
  const by = yScale(0, rHi * 1.12);
  const b: Item[] = [
    pathItem(linePath(PLOT.x, by.at(1), PLOT.x + PLOT.w, by.at(1)), 'guide'),
    ...curveItems(sx, by, ms, cv.white.bmRatio, 0),
    ...curveItems(sx, by, ms, cv.slow.bmRatio, 1),
    ...swatch(PLOT.y + 10, 'line', { c: 0 }, true), text(77, PLOT.y + 13.5, 'start', 'text', { key: 'white' }, { size: 10 }),
    ...swatch(PLOT.y + 23, 'line', { c: 1 }, true), text(77, PLOT.y + 26.5, 'start', 'text', { key: 'slow' }, { size: 10 }),
    ...swatch(PLOT.y + 36, 'guide', {}, false), text(77, PLOT.y + 39.5, 'start', 'text', { key: 'one' }, { size: 10 }),
  ];
  let qr = 0;
  for (let q = 1; q < ms.length; q++) if (cv.slow.bmRatio[q] > cv.slow.bmRatio[qr]) qr = q;
  const panels: Panel[] = [
    { id: 'a', key: 'titleA', plots: [{ rect: PLOT, x: logAxis(sx, false, 'tau'), y: logAxis(sy, true, 'adevAxis') }], items: a },
    { id: 'b', key: 'titleB', plots: [{ rect: PLOT, x: logAxis(sx, false, 'mAxis'), y: linAxis(by, true, 'ratioAxis'), zeroAt: by.at(0) }], items: b },
  ];
  figMemo = {
    id: 'allan', panels,
    series: { m: Array.from(ms), white: Array.from(cv.white.adev), slow: Array.from(cv.slow.adev), whiteRatio: Array.from(cv.white.bmRatio), slowRatio: Array.from(cv.slow.bmRatio) },
    values: {
      n: val(ALLAN_SPEC.n, 0), sigma: val(ALLAN_SPEC.sigmaUv, 0), minM: val(ms[qMin], 0), minAdev: val(cv.slow.adev[qMin], 1),
      whiteSigma: val(cv.white.sigma, 1), slowSigma: val(cv.slow.sigma, 1), ratioMax: val(cv.slow.bmRatio[qr], 1), ratioMaxM: val(ms[qr], 0),
    },
    keys: keysOf(panels),
  };
  return figMemo;
}

// ---- Figure 15: resolution (T1b) ----

/** A reading's noise σ = 30 µV against a span of 6.25 V: arch.ts `resolution`'s effective log₂(span/σ) and noise-free
 *  log₂(span/(6.6σ)) (NOISE_FREE_FACTOR, ±3.3σ holding 99.9 % of Gaussian noise). */
export const RESOLUTION_SPEC = Object.freeze({ spanV: 6.25, sigmaUv: 30 });

let resolutionMemo: FigData | null = null;

/** The bell curve of one reading's noise (x in σ … µV), ±σ arrowed inside it, the noise-free band of 6.6σ as a strip
 *  under it; the span and the two resolutions in the empty strip above the bell. */
export function resolutionFig(): FigData {
  if (resolutionMemo) return resolutionMemo;
  const s = RESOLUTION_SPEC;
  const sg = s.sigmaUv;
  const sx = linScale(-5 * sg, 5 * sg, PLOT.x, PLOT.x + PLOT.w);
  const sy = yScale(0, 1.8);
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i <= 160; i++) {
    const u = -5 + (10 * i) / 160;
    xs.push(sx.at(u * sg));
    ys.push(sy.at(Math.exp(-0.5 * u * u)));
  }
  const half = NOISE_FREE_FACTOR / 2;
  const yb = sy.at(0) - 3;
  const ya = sy.at(Math.exp(-0.5));
  const items: Item[] = [
    pathItem(`M${n2(sx.at(-half * sg))} ${n2(yb - 4)}H${n2(sx.at(half * sg))}V${n2(yb + 2)}H${n2(sx.at(-half * sg))}Z`, 'band', { tone: 'accent' }),
    pathItem(polyPath(xs, ys), 'line', { c: 0 }),
    // T5: the band arrowed end to end through its middle, so its width shows in every theme (its fill is faint in Dark).
    ...arrowItems(sx.at(0), yb - 1, sx.at(half * sg), yb - 1, { tone: 'accent', h: 4 }),
    ...arrowItems(sx.at(0), yb - 1, sx.at(-half * sg), yb - 1, { tone: 'accent', h: 4 }),
    ...arrowItems(sx.at(0), ya, sx.at(sg), ya, { tone: 'accent', h: 4 }),
    ...arrowItems(sx.at(0), ya, sx.at(-sg), ya, { tone: 'accent', h: 4 }),
    text(sx.at(0), ya + 13, 'middle', 'num', { key: 'sigma' }, { size: 10 }),
    // Right of the bell's tail, above the strip.
    text(PLOT.x + PLOT.w - 4, yb - 22, 'end', 'num', { key: 'band' }, { size: 10 }),
    text(PLOT.x + PLOT.w - 4, yb - 9, 'end', 'text', { key: 'band2' }, { size: 10 }),
  ];
  const rows = [PLOT.y + 12, PLOT.y + 26, PLOT.y + 40];
  items.push(text(54, rows[0], 'start', 'num', { key: 'span' }, { size: 10 }));
  items.push(text(54, rows[1], 'start', 'num', { key: 'eff' }, { size: 10 }));
  items.push(text(54, rows[2], 'start', 'num', { key: 'nf' }, { size: 10 }));
  const ratio = s.spanV / (sg * 1e-6);
  const xAxis = codeAxis(linScale(-5, 5, PLOT.x, PLOT.x + PLOT.w), -4, 4, 2, 'xAxis');
  const panels: Panel[] = [{ id: 'a', plots: [{ rect: PLOT, x: xAxis, y: { ticks: [], minor: [], key: 'density', log: false }, zeroAt: sy.at(0) }], items }];
  resolutionMemo = {
    id: 'resolution', panels,
    series: { x: xs, y: ys },
    values: {
      sigma: val(sg, 0), span: val(s.spanV, 2), ratio: val(ratio, 0), bits: val(Math.log2(ratio), 1), nfBits: val(Math.log2(ratio / NOISE_FREE_FACTOR), 1),
      factor: val(NOISE_FREE_FACTOR, 1), band: val(NOISE_FREE_FACTOR * sg, 0),
    },
    keys: keysOf(panels),
  };
  return resolutionMemo;
}
