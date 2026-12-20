/**
 * K15 (BL273): a limit per code range or a curve as the ± path a chart draws (results.ts `Guides.inlPath`), in LSB of
 * the table's chosen line. Split from limits.ts so the page's first load carries none of it: the page loads it (the
 * part `limitPath`) only when a limit has rows.
 */
import { formOf, limitHasRows, limitLsbAt, limitNumbers, type LimitGuides, type LimitKind, type LimitPath, type Limits } from './limits';
import type { LinearityTable } from './linearityTypes';
import type { DisplayItem } from '../plotter/scene/list';
import { LIMIT_DASH } from './chart/results';

/** K15 (BL273): a limit path drawn ± about zero (its pieces at `breaks`), in a unit `k` times LSB. */
function pathItem(p: LimitPath, X: (v: number) => number, Y: (v: number) => number, k: number, color: string): DisplayItem {
  const xy: number[] = [];
  const starts: number[] = [];
  for (const sg of [1, -1]) {
    for (let i = 0; i < p.x.length; i++) {
      if (i === 0 || p.breaks.includes(i)) starts.push(xy.length / 2);
      xy.push(X(p.x[i]), Y(sg * p.y[i] * k));
    }
  }
  return { k: 'path', xy: Float64Array.from(xy), starts, stroke: { color, width: 1.5, dash: LIMIT_DASH } };
}


/**
 * The path of a limit with rows over `codes` (ascending): steps one code wide for ranges, straight pieces through
 * every code for a curve (points on one straight line merged), a break where no limit applies. Null without rows.
 */
export function limitPath(l: Limits, k: LimitKind, codes: ArrayLike<number>, q: number, fs: number): LimitPath | null {
  if (!limitHasRows(l, k)) return null;
  const curve = !!formOf(l, k).curve;
  const x: number[] = [];
  const y: number[] = [];
  const breaks: number[] = [];
  let start = 0;
  let open = false;
  let prev = NaN;
  for (let i = 0; i < codes.length; i++) {
    const c = codes[i];
    if (c === prev) continue;
    const near = c - prev === 1;
    prev = c;
    const v = limitLsbAt(l, k, c, q, fs);
    if (v === null) {
      open = false;
      continue;
    }
    if (!open || (!curve && !near)) {
      if (x.length) breaks.push(x.length);
      start = x.length;
      open = true;
    }
    if (curve) {
      const n = x.length - start;
      if (n >= 2) {
        const x0 = x[x.length - 2];
        const y0 = y[y.length - 2];
        const x1 = x[x.length - 1];
        const y1 = y[y.length - 1];
        if (Math.abs((y1 - y0) * (c - x1) - (v - y1) * (x1 - x0)) <= 1e-12 * Math.max(Math.abs(v), Math.abs(y1), 1e-300) * Math.max(1, c - x0)) {
          x[x.length - 1] = c;
          y[y.length - 1] = v;
          continue;
        }
      }
      x.push(c);
      y.push(v);
    } else if (x.length > start && y[y.length - 1] === v && x[x.length - 1] === c - 0.5) {
      x[x.length - 1] = c + 0.5;
    } else {
      x.push(c - 0.5, c + 0.5);
      y.push(v, v);
    }
  }
  if (!x.length) return null;
  const p: LimitPath = { x, y, breaks, max: y.reduce((a, b) => Math.max(a, b), 0) };
  p.draw = (X, Y, k, color) => pathItem(p, X, Y, k, color);
  return p;
}

/** The limits as a chart's guides over `table`: one number as a number, rows as a path over its codes. */
export function limitGuides(l: Limits, table: LinearityTable | null | undefined, name?: (k: LimitKind) => string): LimitGuides {
  const q = table?.chosen?.lsb ?? NaN;
  const fs = table?.fullScaleV ?? NaN;
  const out: LimitGuides = limitNumbers(l, table);
  const named = (k: LimitKind, p: LimitPath | null) => (p && name ? { ...p, name: name(k) } : p);
  if (table && limitHasRows(l, 'inl')) out.inlPath = named('inl', limitPath(l, 'inl', Float64Array.from(table.levels, (v) => v.code).sort(), q, fs));
  if (table && limitHasRows(l, 'dnl')) out.dnlPath = named('dnl', limitPath(l, 'dnl', Float64Array.from(table.steps, (s) => s.code).sort(), q, fs));
  return out;
}
