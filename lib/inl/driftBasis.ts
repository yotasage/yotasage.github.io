// The time bases and the per-run change term of the INL & DNL analyser's drift model (step K24a, BL292; drift.ts fits
// them, docs/inl-dnl/notes-K24a.md has the study that decided what is here). A model is a part for o(t), a part for
// g(t) and, if asked for, a change of the levels per run:
//
//   level(code, t) = L(code) + o(t) + g(t)·(code − c0) + x(code)·β_run
//
// Each part gives its columns at s = (t − tRef)/halfSpan, all 0 at s = 0:
//   poly    s, s², … sⁿ;
//   linear  piecewise linear on n + 1 knots (the span's ends and runs' starts): the hat functions h_j(s) − h_j(0) of all
//           knots but the last (the hats sum to 1, so one of the shifted ones follows from the rest);
//   spline  the natural cubic spline on the same knots, its cardinal functions in place of the hats.
// One segment is a line, the polynomial of degree 1. Beyond the outer knots both go on as lines.
//
// x(code) holds columns of the bit-weight design (bitweights.ts `activeColumns`: 0 the offset, then the binary bits, then
// the thermometer segments); β_run sums to 0 over the runs, so L(code) is the levels averaged over the runs, each run
// counted once, also for codes a partial run did not reach. Framework-free.
import { activeColumns } from './bitweights';

export type DriftBasis = 'poly' | 'linear' | 'spline';

export interface TimePart {
  basis: DriftBasis;
  /** Columns: the polynomial's degree, or the segments between knots. */
  n: number;
  /** Knots in s, ascending (n + 1 of them), for `linear` and `spline`. */
  knots: number[];
  /** Cardinal splines' second derivatives at the knots, row j the function of knot j; null for hats. */
  m2: Float64Array | null;
  /** Every cardinal function at s = 0. */
  at0: Float64Array;
}

export interface RunTerm {
  /** Columns of the bit-weight design whose change per run is fitted (0 the offset, 1 + b bit b, then segments). */
  columns: number[];
  /** Runs that hold visits in the fit, ascending; the last one's change is minus the sum of the others'. */
  runs: number[];
  /** Binary bits and thermometer MSBs of the design. */
  binary: number;
  segments: number;
}

export interface DriftSpec {
  o: TimePart;
  g: TimePart;
  term: RunTerm | null;
  p: number;
}

export const NO_PART: TimePart = Object.freeze({ basis: 'poly', n: 0, knots: [], m2: null, at0: new Float64Array(0) }) as TimePart;

export const polyPart = (n: number): TimePart => ({ basis: 'poly', n, knots: [], m2: null, at0: new Float64Array(0) });

/** The columns of the per-run term's coefficients: (runs − 1) × columns. */
export const termSize = (t: RunTerm | null): number => (t ? (t.runs.length - 1) * t.columns.length : 0);

export function driftSpec(o: TimePart, g: TimePart, term: RunTerm | null = null): DriftSpec {
  return { o, g, term, p: o.n + g.n + termSize(term) };
}

/** The knots of `n` segments in s: the span's ends (−1, 1) and, of the later runs' starts, n − 1 evenly picked. */
export function pickKnots(starts: ReadonlyArray<number>, n: number): number[] {
  const inner = [...new Set(starts)].filter((s) => s > -1 && s < 1).sort((a, b) => a - b);
  if (inner.length <= n - 1) return [-1, ...inner, 1];
  const out = [-1];
  for (let j = 1; j < n; j++) out.push(inner[Math.min(inner.length - 1, Math.round((j * (inner.length + 1)) / n) - 1)]);
  out.push(1);
  return out;
}

export function knotPart(basis: 'linear' | 'spline', starts: ReadonlyArray<number>, n: number): TimePart {
  if (n < 2) return polyPart(n);
  const knots = pickKnots(starts, n);
  const K = knots.length;
  const part: TimePart = { basis, n: K - 1, knots, m2: basis === 'spline' && K > 2 ? cardinalSecond(knots) : null, at0: new Float64Array(K) };
  cardinals(part, 0, part.at0);
  return part;
}

/** Second derivatives at the knots of each cardinal natural cubic spline (value 1 at its own knot, 0 at the others). */
function cardinalSecond(k: number[]): Float64Array {
  const K = k.length;
  const out = new Float64Array(K * K);
  const h = Array.from({ length: K - 1 }, (_, i) => k[i + 1] - k[i]);
  for (let j = 0; j < K; j++) {
    const y = (i: number) => (i === j ? 1 : 0);
    // h[i−1]·M[i−1] + 2(h[i−1] + h[i])·M[i] + h[i]·M[i+1] = 6·(slope i − slope i−1), M = 0 at both ends (Thomas).
    const c = new Float64Array(K);
    const d = new Float64Array(K);
    for (let i = 1; i < K - 1; i++) {
      const b = 2 * (h[i - 1] + h[i]) - h[i - 1] * c[i - 1];
      c[i] = h[i] / b;
      d[i] = (6 * ((y(i + 1) - y(i)) / h[i] - (y(i) - y(i - 1)) / h[i - 1]) - h[i - 1] * d[i - 1]) / b;
    }
    for (let i = K - 2; i > 0; i--) out[j * K + i] = d[i] - c[i] * out[j * K + i + 1];
  }
  return out;
}

/** Every knot's cardinal function (hat or natural spline) at s. */
function cardinals(t: TimePart, s: number, out: Float64Array): void {
  const k = t.knots;
  const K = k.length;
  out.fill(0);
  let i = 0;
  while (i < K - 2 && s >= k[i + 1]) i++;
  const h = k[i + 1] - k[i];
  const b = (s - k[i]) / h;
  const a = 1 - b;
  out[i] = a;
  out[i + 1] = b;
  if (!t.m2) return;
  // Inside: a·y0 + b·y1 + ((a³ − a)·M0 + (b³ − b)·M1)·h²/6; beyond an end the tangent there.
  for (let j = 0; j < K; j++) {
    const m0 = t.m2[j * K + i];
    const m1 = t.m2[j * K + i + 1];
    if (a > 1) out[j] += ((s - k[0]) * -h * m1) / 6;
    else if (b > 1) out[j] += ((s - k[K - 1]) * h * m0) / 6;
    else out[j] += (((a * a * a - a) * m0 + (b * b * b - b) * m1) * h * h) / 6;
  }
}

const buf = new Float64Array(64);

/** The part's columns at s, into out[off …]. */
export function partColumns(t: TimePart, s: number, out: Float64Array, off: number): void {
  if (t.basis === 'poly') {
    let sj = 1;
    for (let j = 0; j < t.n; j++) out[off + j] = sj *= s;
    return;
  }
  const v = buf.subarray(0, t.knots.length);
  cardinals(t, s, v);
  for (let j = 0; j < t.n; j++) out[off + j] = v[j] - t.at0[j];
}

const act: number[] = [];

/** The term's active columns at a code: 1 for the columns of the design the code switches on. */
export function termColumns(t: RunTerm, code: number, out: Float64Array): void {
  const n = activeColumns(code, t.binary, t.segments, act);
  for (let c = 0; c < t.columns.length; c++) {
    out[c] = 0;
    for (let a = 0; a < n; a++) if (act[a] === t.columns[c]) out[c] = 1;
  }
}

/** A visit's model row: o's columns, g's times (code − c0), then the per-run changes (run by run). */
export function modelRow(m: DriftSpec, s: number, code: number, c0: number, run: number, out: Float64Array): void {
  partColumns(m.o, s, out, 0);
  partColumns(m.g, s, out, m.o.n);
  for (let j = 0; j < m.g.n; j++) out[m.o.n + j] *= code - c0;
  const t = m.term;
  if (!t) return;
  const off = m.o.n + m.g.n;
  const q = t.columns.length;
  const R = t.runs.length;
  out.fill(0, off, m.p);
  const r = t.runs.indexOf(run);
  if (r < 0) return;
  const x = new Float64Array(q);
  termColumns(t, code, x);
  for (let c = 0; c < q; c++) {
    if (!x[c]) continue;
    if (r < R - 1) out[off + r * q + c] = 1;
    else for (let i = 0; i < R - 1; i++) out[off + i * q + c] = -1;
  }
}
