// Scale-invariant numerical quadrature (adaptive Gauss-Kronrod G7-K15)
// and scale-invariant 1D real root finding (log-grid bracketing + Brent-Dekker).
// Framework-free; zero external dependencies; no node:* imports.

import { CalcError } from './value';

// ---------------------------------------------------------------------------
// Adaptive Gauss-Kronrod G7-K15 Numerical Quadrature
// ---------------------------------------------------------------------------

// Abscissae on [0, 1] (symmetric about 0; index 0 is x=0, even indices > 0 are G7+K15, odd are K15-only)
const GK_X = [
  0.0,
  0.20778495500789848,
  0.4058451513773972,
  0.5860872354676911,
  0.7415311855993945,
  0.8648644233597691,
  0.9491079123427585,
  0.9914553711208126,
] as const;

// 15-point Kronrod weights
const GK_W15 = [
  0.20948214108472782,
  0.20443294007529889,
  0.19035057806478541,
  0.1690047266392679,
  0.14065325971552592,
  0.10479001032225018,
  0.06309209262997856,
  0.022935322010529224,
] as const;

// 7-point Gauss weights (applied at indices 0, 2, 4, 6)
const GK_W7 = [
  0.41795918367346939,
  0.38183005050511894,
  0.27970539148927667,
  0.12948496616886969,
] as const;

interface QuadPanel {
  a: number;
  b: number;
  val: number;
  err: number;
  absVal: number;
  depth: number;
}

function gk15Panel(fn: (x: number) => number, a: number, b: number, depth: number): QuadPanel {
  const mid = 0.5 * (a + b);
  const half = 0.5 * (b - a);
  const f0 = fn(mid);
  let k15 = GK_W15[0] * f0;
  let g7 = GK_W7[0] * f0;
  let k15Abs = GK_W15[0] * Math.abs(f0);

  for (let j = 1; j < GK_X.length; j++) {
    const dx = half * GK_X[j];
    const fl = fn(mid - dx);
    const fr = fn(mid + dx);
    const fSum = fl + fr;
    k15 += GK_W15[j] * fSum;
    k15Abs += GK_W15[j] * (Math.abs(fl) + Math.abs(fr));
    if (j % 2 === 0) {
      g7 += GK_W7[j / 2] * fSum;
    }
  }

  const val = k15 * half;
  const gVal = g7 * half;
  const absVal = k15Abs * half;
  if (!Number.isFinite(val) || !Number.isFinite(gVal) || !Number.isFinite(absVal)) {
    throw new CalcError('Integrand is undefined or singular on the integration interval');
  }
  return { a, b, val, err: Math.abs(val - gVal), absVal, depth };
}

function heapPush(heap: QuadPanel[], item: QuadPanel): void {
  heap.push(item);
  let i = heap.length - 1;
  while (i > 0) {
    const parent = (i - 1) >> 1;
    if (heap[parent].err >= heap[i].err) break;
    const tmp = heap[parent];
    heap[parent] = heap[i];
    heap[i] = tmp;
    i = parent;
  }
}

function heapPop(heap: QuadPanel[]): QuadPanel {
  const top = heap[0];
  const last = heap.pop()!;
  if (heap.length > 0) {
    heap[0] = last;
    let i = 0;
    const n = heap.length;
    while (true) {
      const l = 2 * i + 1;
      const r = l + 1;
      let best = i;
      if (l < n && heap[l].err > heap[best].err) best = l;
      if (r < n && heap[r].err > heap[best].err) best = r;
      if (best === i) break;
      const tmp = heap[i];
      heap[i] = heap[best];
      heap[best] = tmp;
      i = best;
    }
  }
  return top;
}

export interface NumericIntegralResult {
  value: number;
  error: number;
  /** L1 integral estimate ∫|f(x)| dx over the interval, used for scale-invariant comparisons. */
  scale: number;
}

/**
 * Scale-invariant globally adaptive Gauss-Kronrod G7-K15 numerical integrator over `[a, b]`.
 * Uses an L1 estimate of `|f|` for relative tolerances (never absolute tolerances or absolute
 * zero-snaps) and throws `CalcError` when the integrand is singular or fails to converge.
 */
export function integrateNumeric(
  fn: (x: number) => number,
  a: number,
  b: number,
  relTol = 1e-11,
  maxDepth = 45,
): NumericIntegralResult {
  if (!Number.isFinite(a) || !Number.isFinite(b)) {
    throw new CalcError('Definite integration requires finite bounds');
  }
  if (a === b) return { value: 0, error: 0, scale: 0 };

  const sign = b < a ? -1 : 1;
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  const span = hi - lo;
  const maxPanels = 2500;
  const panelDepthCap = Math.max(18, Math.min(maxDepth, 50));

  const root = gk15Panel(fn, lo, hi, 0);
  const heap: QuadPanel[] = [root];
  const finished: QuadPanel[] = [];

  let totalVal = root.val;
  let totalErr = root.err;
  let totalAbs = root.absVal;
  let splits = 0;

  while (heap.length > 0 && splits < maxPanels) {
    const scale = Math.max(totalAbs, Math.abs(totalVal));
    if (totalErr <= relTol * scale) break;

    const p = heapPop(heap);
    const mid = 0.5 * (p.a + p.b);
    if (
      p.depth >= panelDepthCap ||
      mid === p.a ||
      mid === p.b ||
      p.b - p.a <= 1e-14 * Math.max(Math.abs(p.a), Math.abs(p.b), span)
    ) {
      finished.push(p);
      continue;
    }

    const left = gk15Panel(fn, p.a, mid, p.depth + 1);
    const right = gk15Panel(fn, mid, p.b, p.depth + 1);

    totalVal += left.val + right.val - p.val;
    totalErr += left.err + right.err - p.err;
    totalAbs += left.absVal + right.absVal - p.absVal;
    splits++;

    heapPush(heap, left);
    heapPush(heap, right);
  }

  // Re-sum all panels accurately to avoid drift from incremental updates
  let exactVal = 0;
  let exactErr = 0;
  let exactAbs = 0;
  for (const p of finished) {
    exactVal += p.val;
    exactErr += p.err;
    exactAbs += p.absVal;
  }
  for (const p of heap) {
    exactVal += p.val;
    exactErr += p.err;
    exactAbs += p.absVal;
  }

  const scale = Math.max(exactAbs, Math.abs(exactVal));
  const failThreshold = Math.max(1e-5, relTol * 1e4);
  if (scale > 0 && exactErr > failThreshold * scale) {
    throw new CalcError('Definite integral did not converge (possible singularity or divergence)');
  }

  // Snap to 0 only relative to the L1 scale (e.g. exact cancellation in oscillatory integrals)
  const cleanVal = exactAbs > 0 && Math.abs(exactVal) < 1e-14 * exactAbs ? 0 : exactVal;
  return { value: cleanVal * sign, error: exactErr, scale: exactAbs };
}

// ---------------------------------------------------------------------------
// Scale-Invariant 1D Real Root Finding (Log-Grid Bracketing + Brent-Dekker)
// ---------------------------------------------------------------------------

export interface ResidualSample {
  /** Signed residual `lhs.re - rhs.re`. */
  f: number;
  /** Magnitude scale `max(|lhs.re|, |rhs.re|)` at this sample point. */
  sideScale: number;
}

const PROBE_MANTISSAS = [1, 1.5, 2, 3, 5, 7] as const;

function isExactHit(s: ResidualSample): boolean {
  return s.f === 0 || (s.sideScale > 0 && Math.abs(s.f) <= 1e-12 * s.sideScale);
}

/**
 * Refine a sign-change bracket `[x0, x1]` with Brent-Dekker and verify that the
 * converged point is a genuine root rather than a pole or jump discontinuity.
 */
function refineBracket(
  evalResidual: (x: number) => ResidualSample | null,
  x0: number,
  s0: ResidualSample,
  x1: number,
  s1: ResidualSample,
): number | null {
  let a = x0;
  let fa = s0.f;
  let sa = s0.sideScale;

  let b = x1;
  let fb = s1.f;
  let sb = s1.sideScale;

  const initMax = Math.max(Math.abs(fa), Math.abs(fb));
  const initMin = Math.min(Math.abs(fa), Math.abs(fb));

  let c = a;
  let fc = fa;
  let sc = sa;
  let d = b - a;
  let e = d;

  for (let iter = 0; iter < 120; iter++) {
    if ((fb > 0 && fc > 0) || (fb < 0 && fc < 0)) {
      c = a;
      fc = fa;
      sc = sa;
      d = b - a;
      e = d;
    }
    if (Math.abs(fc) < Math.abs(fb)) {
      a = b;
      b = c;
      c = a;
      fa = fb;
      fb = fc;
      fc = fa;
      sa = sb;
      sb = sc;
      sc = sa;
    }

    const tol1 = 2 * Number.EPSILON * Math.abs(b) + 1e-300;
    const xm = 0.5 * (c - b);
    if (fb === 0 || Math.abs(xm) <= tol1) {
      break;
    }

    if (Math.abs(e) >= tol1 && Math.abs(fa) > Math.abs(fb)) {
      const s = fb / fa;
      let p: number;
      let q: number;
      if (a === c) {
        p = 2 * xm * s;
        q = 1 - s;
      } else {
        const q1 = fa / fc;
        const r = fb / fc;
        p = s * (2 * xm * q1 * (q1 - r) - (b - a) * (r - 1));
        q = (q1 - 1) * (r - 1) * (s - 1);
      }
      if (p > 0) q = -q;
      p = Math.abs(p);
      const minBound = Math.min(3 * xm * q - Math.abs(tol1 * q), Math.abs(e * q));
      if (2 * p < minBound) {
        e = d;
        d = p / q;
      } else {
        d = xm;
        e = d;
      }
    } else {
      d = xm;
      e = d;
    }

    a = b;
    fa = fb;
    sa = sb;

    let nextB = Math.abs(d) > tol1 ? b + d : b + (xm >= 0 ? tol1 : -tol1);
    let nextRes = evalResidual(nextB);
    if (!nextRes) {
      // Fall back to midpoint if interpolated step landed in an undefined/complex region
      nextB = b + xm;
      nextRes = evalResidual(nextB);
      if (!nextRes) return null;
      d = xm;
      e = xm;
    }
    b = nextB;
    fb = nextRes.f;
    sb = nextRes.sideScale;
  }

  // Verify root acceptance (reject poles & jump discontinuities)
  if (fb === 0) return b;
  if (sb > 0 && Math.abs(fb) <= 1e-8 * sb) return b;

  // One-sided `F(x) = 0` form where `sb === |fb|`: require strong residual drop vs initial bracket
  if (
    initMax > 0 &&
    Math.abs(fb) <= 1e-7 * initMax &&
    Math.abs(fb) <= Math.max(initMin, 1e-11 * initMax) &&
    Math.abs(fc) <= initMax
  ) {
    return b;
  }

  return null;
}

/**
 * Search for a real root across `[0, 7e20]` first (preferring positive engineering values),
 * then across `[0, -7e20]`, refining every sign-change bracket with Brent-Dekker and skipping
 * false brackets caused by poles or discontinuities.
 */
export function findRealRoot(
  evalResidual: (x: number) => ResidualSample | null,
  targetVar: string,
): number {
  const zeroSample = evalResidual(0);
  if (zeroSample && isExactHit(zeroSample)) return 0;

  const scanDirection = (sign: 1 | -1): number | null => {
    let prevX: number | null = zeroSample ? 0 : null;
    let prevS: ResidualSample | null = zeroSample;

    for (let p = -20; p <= 20; p++) {
      const base = Math.pow(10, p);
      for (const m of PROBE_MANTISSAS) {
        const x = sign * m * base;
        const s = evalResidual(x);
        if (!s) {
          prevX = null;
          prevS = null;
          continue;
        }
        if (isExactHit(s)) return x;
        if (prevX !== null && prevS !== null && prevS.f * s.f < 0) {
          const root = refineBracket(evalResidual, prevX, prevS, x, s);
          if (root !== null) return root;
        }
        prevX = x;
        prevS = s;
      }
    }
    return null;
  };

  const posRoot = scanDirection(1);
  if (posRoot !== null) return posRoot;

  const negRoot = scanDirection(-1);
  if (negRoot !== null) return negRoot;

  throw new CalcError(`Could not find a real numerical solution for "${targetVar}"`);
}
