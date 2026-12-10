/**
 * Step T1a (notes-T0.md §2, topic 5): the data of Figure `allan`. Two seeded series of 4096 readings (synth.ts `rng`,
 * `normal`): white noise of σ = 30 µV, and the same white noise plus a random walk (slow noise). Their curves are
 * arch.ts `allanCurve` on `allanGrid`, the analyser's own; check-theoryfig.mjs compares them with ref.py's numpy.
 */

import { allanCurve, allanGrid } from '../arch';
import { normal, rng } from '../synth';
import {
  circle, keysOf, linAxis, linePath, logAxis, logScale, PLOT, pathItem, polyPath, text, val, yScale,
  type FigData, type Item, type Panel, type Scale,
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
  const ly = PLOT.y + PLOT.h - 22;
  a.push(text(54, ly, 'start', 'text', { key: 'min1' }, { tone: 'accent', size: 10 }), text(54, ly + 12, 'start', 'text', { key: 'min2' }, { tone: 'accent', size: 10 }));
  a.push(pathItem(linePath(92, ly - 10, xm - 4.5, ym + 4.5), 'leader'));
  const rx = PLOT.x + PLOT.w - 6;
  a.push(text(rx, PLOT.y + 14, 'end', 'text', { key: 'white' }, { c: 0, size: 10 }), text(rx, PLOT.y + 27, 'end', 'text', { key: 'slow' }, { c: 1, size: 10 }));
  a.push(text(rx, PLOT.y + 40, 'end', 'text', { key: 'guide' }, { tone: 'muted', size: 10 }));
  let rHi = 1;
  for (const r of [cv.white.bmRatio, cv.slow.bmRatio]) for (let q = 0; q < r.length; q++) if (r[q] > rHi) rHi = r[q];
  const by = yScale(0, rHi * 1.12);
  const b: Item[] = [
    pathItem(linePath(PLOT.x, by.at(1), PLOT.x + PLOT.w, by.at(1)), 'guide'),
    ...curveItems(sx, by, ms, cv.white.bmRatio, 0),
    ...curveItems(sx, by, ms, cv.slow.bmRatio, 1),
    text(54, by.at(1) - 5, 'start', 'text', { key: 'one' }, { tone: 'muted', size: 10 }),
    text(54, PLOT.y + 14, 'start', 'text', { key: 'white' }, { c: 0, size: 10 }), text(54, PLOT.y + 27, 'start', 'text', { key: 'slow' }, { c: 1, size: 10 }),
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
