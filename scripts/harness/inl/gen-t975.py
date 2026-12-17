"""The 97.5 % point of Student's t, t975(df), for the INL & DNL analyser (BL513; docs/inl-dnl/notes-A3-steps.md).

Python's standard library only (decimal, fractions): no mpmath, no scipy.

  python gen-t975.py ref DF...         t975 of each df to 40 digits (the reference alone)
  python gen-t975.py selftest          the reference at its closed forms (df 1, 2, 4, the normal) and its two tail
                                       formulas against each other
  python gen-t975.py table             writes lib/inl/t975.ts (the coefficients) and lib/inl/t975.test.ts (reference
                                       values for the unit test)
  python gen-t975.py grid FILE         writes the verification grid (df and t975 to 40 digits, one per line) to FILE:
                                       log-spaced over [1, 1e9], every integer 1-3000, the half-integers 1-200, both
                                       sides of every segment join and random reals; check it with t975-grid.mjs

The reference: P(|T| > t) = I_x(df/2, 1/2) with x = df/(df + t^2), by the continued fraction of the regularised
incomplete beta below df 30 and by the hypergeometric series of 1 - I_(1-x)(1/2, df/2) from 30 on (both are checked
against each other where they meet), ln Gamma by Stirling's series with exact Bernoulli numbers; the root of
P(|T| > t) = 0.05 by safeguarded Newton in 80-digit decimals, to 1e-50.

The approximation: u = 1/df on (0, 1] in NSEG equal segments; on segment i, s = 2 (u NSEG - i) - 1 in [-1, 1] and
t = c0 + s (c1 + s (c2 + ...)), the Chebyshev interpolant of degree DEG at DEG + 1 Chebyshev points, turned into powers
of s in exact arithmetic and rounded once to double.
"""
import json
import math
import os
import random
import sys
from decimal import Decimal as D, getcontext, localcontext
from fractions import Fraction as F

getcontext().prec = 80

NSEG = int(os.environ.get("T975_NSEG", "16"))  # segments of u = 1/df on (0, 1]
DEG = int(os.environ.get("T975_DEG", "11"))  # polynomial degree per segment


def pi():
    """pi to the context's precision (the decimal module's own recipe)."""
    with localcontext() as ctx:
        ctx.prec += 2
        three = D(3)
        lasts, t, s, n, na, d, da = 0, three, 3, 1, 0, 0, 24
        while s != lasts:
            lasts = s
            n, na = n + na, na + 8
            d, da = d + da, da + 32
            t = (t * n) / d
            s += t
    return +s


PI = pi()


def bernoulli(nmax):
    """B_0 … B_nmax as Fractions (Akiyama–Tanigawa), B_1 = +1/2 (unused)."""
    out = []
    a = [F(0)] * (nmax + 1)
    for m in range(nmax + 1):
        a[m] = F(1, m + 1)
        for j in range(m, 0, -1):
            a[j - 1] = j * (a[j - 1] - a[j])
        out.append(a[0])
    return out


B2K = [D(b.numerator) / D(b.denominator) for b in bernoulli(64)[2::2]]  # B_2, B_4, …, B_64


def ln_gamma(x):
    """ln Gamma(x) for Decimal x > 0: shifted up to 60 or more, then Stirling's series to x^-63 (below 1e-70)."""
    shift = D(1)
    z = x
    while z < 60:
        shift *= z
        z += 1
    s = (z - D('0.5')) * z.ln() - z + (2 * PI).ln() / 2
    zz = z * z
    zp = z
    for k, b in enumerate(B2K, start=1):
        s += b / (2 * k * (2 * k - 1) * zp)
        zp *= zz
    return s - shift.ln()


def tail_cf(t, nu, lnb):
    """P(|T| > t) = I_x(nu/2, 1/2) by the continued fraction (modified Lentz), on the side where it converges."""
    a, b = nu / 2, D('0.5')
    x = nu / (nu + t * t)
    swap = x > (a + 1) / (a + b + 2)
    if swap:
        a, b, x = b, a, 1 - x
    front = (a * x.ln() + b * (1 - x).ln() - lnb).exp()
    tiny = D('1e-200')
    eps = D('1e-75')
    c = D(1)
    d = 1 - (a + b) * x / (a + 1)
    d = 1 / (tiny if abs(d) < tiny else d)
    f = d
    m = 1
    while True:
        for half in (0, 1):
            if half == 0:
                num = m * (b - m) * x / ((a + 2 * m - 1) * (a + 2 * m))
            else:
                num = -(a + m) * (a + b + m) * x / ((a + 2 * m) * (a + 2 * m + 1))
            d = 1 + num * d
            d = 1 / (tiny if abs(d) < tiny else d)
            c = 1 + num / c
            if abs(c) < tiny:
                c = tiny
            f *= c * d
            if half == 1 and abs(c * d - 1) < eps:
                r = front * f / a
                return 1 - r if swap else r
        m += 1
        if m > 200000:
            raise RuntimeError('continued fraction did not converge')


def tail_series(t, nu, lnb):
    """P(|T| > t) = 1 - I_y(1/2, nu/2), y = t^2/(nu + t^2), by I_y(p, q) = y^p (1-y)^q / (p B(p, q)) 2F1(p+q, 1; p+1; y)."""
    p, q = D('0.5'), nu / 2
    y = t * t / (nu + t * t)
    front = (p * y.ln() + q * ln1m(y) - lnb).exp()
    s = D(1)
    term = D(1)
    n = 0
    eps = D('1e-78')
    while True:
        term *= (p + q + n) * y / (p + 1 + n)
        s += term
        n += 1
        if term < eps * s:
            break
        if n > 2000000:
            raise RuntimeError('series did not converge')
    return 1 - front * s / p


def ln1m(y):
    """ln(1 - y) for small y without losing digits (Decimal's ln of 1 - y is exact to prec digits of 1 - y)."""
    if y < D('1e-3'):
        s = D(0)
        term = y
        k = 1
        while True:
            s -= term / k
            term *= y
            k += 1
            if term < D('1e-90'):
                return s
    return (1 - y).ln()


def t975_ref(nu, method=None):
    """t975(nu) for Decimal nu >= 1, to about 1e-50 relative."""
    nu = D(nu)
    half = nu / 2
    lg_h = ln_gamma(half)
    lg_h5 = ln_gamma(half + D('0.5'))
    lg_5 = PI.ln() / 2  # ln Gamma(1/2)
    lnb = lg_h + lg_5 - lg_h5  # ln B(nu/2, 1/2)
    lnc = lg_h5 - lg_h - (nu * PI).ln() / 2  # ln of the density's constant
    use = method or ('cf' if nu < 30 else 'series')
    tail = tail_cf if use == 'cf' else tail_series
    target = D('0.05')
    lo, hi = D('1.95996'), D('12.7063')
    # A start from Cornish-Fisher (any start in the bracket works; this one saves a few steps).
    z = D('1.959963984540054')
    t = z + (z ** 3 + z) / (4 * nu) + (5 * z ** 5 + 16 * z ** 3 + 3 * z) / (96 * nu * nu)
    if not (lo < t < hi):
        t = (lo + hi) / 2
    for _ in range(200):
        g = tail(t, nu, lnb) - target
        if g > 0:
            lo = t
        else:
            hi = t
        pdf = (lnc - (nu + 1) / 2 * (1 + t * t / nu).ln()).exp()
        nxt = t + g / (2 * pdf)
        if not (lo < nxt < hi):
            nxt = (lo + hi) / 2
        if abs(nxt - t) < D('1e-55') * t:
            return nxt
        t = nxt
    raise RuntimeError('Newton did not converge at df %s' % nu)


def t975_normal():
    """The normal 97.5 % point by Newton on erfc's series: Phi(z) = 1/2 + phi(z) sum z^(2n+1)/(1·3·…·(2n+1))."""
    def cdf(z):
        s = D(0)
        term = z
        n = 0
        while abs(term) > D('1e-90'):
            s += term
            n += 1
            term = term * z * z / (2 * n + 1)
        return D('0.5') + (-(z * z) / 2).exp() / (2 * PI).sqrt() * s

    z = D('1.96')
    for _ in range(50):
        g = cdf(z) - D('0.975')
        nz = z - g / ((-(z * z) / 2).exp() / (2 * PI).sqrt())
        if abs(nz - z) < D('1e-60'):
            return nz
        z = nz
    return z


def selftest():
    ok = True

    def rel(a, b):
        return abs(a / b - 1)

    p = D('0.05')
    # df 1: Cauchy, t = tan(0.475 pi) = 1/tan(0.025 pi).
    xx = PI / 40
    # tan by sin/cos series in Decimal.
    def sin(v):
        s, term, n = D(0), v, 1
        while abs(term) > D('1e-90'):
            s += term
            term = -term * v * v / ((n + 1) * (n + 2))
            n += 2
        return s

    def cos(v):
        s, term, n = D(0), D(1), 0
        while abs(term) > D('1e-90'):
            s += term
            term = -term * v * v / ((n + 1) * (n + 2))
            n += 2
        return s

    def acos(c):
        # Newton on cos(v) = c from math.acos.
        v = D(math.acos(float(c)))
        for _ in range(20):
            v = v + (cos(v) - c) / sin(v)
        return v

    closed = {}
    closed[1] = cos(xx) / sin(xx)
    closed[2] = (2 / (p * (2 - p)) - 2).sqrt()
    # df 4 (Hill 1970): alpha = 4 p' (1 - p') with p' = 0.025, q = cos(acos(sqrt(alpha)) / 3) / sqrt(alpha),
    # t = 2 sqrt(q - 1).
    alpha = 4 * D('0.025') * D('0.975')
    q = cos(acos(alpha.sqrt()) / 3) / alpha.sqrt()
    closed[4] = 2 * (q - 1).sqrt()
    for nu, want in closed.items():
        got = t975_ref(D(nu))
        r = rel(got, want)
        print('df %d: %s  closed form %s  rel %.2e' % (nu, fmt(got, 30), fmt(want, 30), r))
        ok &= r < D('1e-45')
    zn = t975_normal()
    print('normal: %s (scipy 1.959963984540054)' % fmt(zn, 30))
    ok &= rel(zn, D('1.959963984540054')) < D('1e-15')
    for nu in ('1e9', '1e12', '1e15'):
        got = t975_ref(D(nu))
        # t975(nu) - z ~ (z^3 + z) / (4 nu): the gap to the normal must match it.
        cf1 = (zn ** 3 + zn) / (4 * D(nu))
        print('df %s: %s  (t - z) / CF1 - 1 = %.3e' % (nu, fmt(got, 30), (got - zn) / cf1 - 1))
        ok &= abs((got - zn) / cf1 - 1) < 10 / D(nu)
    # The two tail formulas against each other on the same df.
    worst = D(0)
    for nu in ('3', '7.5', '12.25', '29.9', '30', '55.5', '100', '333.3'):
        a = t975_ref(D(nu), 'cf')
        b = t975_ref(D(nu), 'series')
        worst = max(worst, rel(a, b))
    print('continued fraction vs series on 8 df from 3 to 333.3: max rel %.2e' % worst)
    ok &= worst < D('1e-45')
    print('selftest', 'passed' if ok else 'FAILED')
    return ok


def fmt(d, digits=40):
    with localcontext() as ctx:
        ctx.prec = digits
        return str(+d)


# ── The table ─────────────────────────────────────────────────────────────────────────────────────────────────────


def cheb_nodes(n):
    """The n Chebyshev points of the first kind on [-1, 1], exactly as Decimals (cos by series)."""
    out = []
    for k in range(n):
        v = PI * (2 * k + 1) / (2 * n)
        s, term, j = D(0), D(1), 0
        while abs(term) > D('1e-90'):
            s += term
            term = -term * v * v / ((j + 1) * (j + 2))
            j += 2
        out.append(s)
    return out


def segment_coeffs(i, deg, nodes, cache):
    """Powers of s for segment i: interpolate at deg + 1 Chebyshev points of u in segment i."""
    n = deg + 1
    vals = []
    for x in nodes:
        u = (D(i) + (x + 1) / 2) / NSEG
        key = str(u)
        if key not in cache:
            cache[key] = t975_ref(1 / u) if u > 0 else None
        vals.append(cache[key])
    # u = 0 never is a node (first-kind nodes are interior); i = 0's lowest node is u ≈ 1e-4 / NSEG.
    # Chebyshev coefficients c_j = (2/n) sum f(x_k) T_j(x_k), c_0 halved.
    c = []
    for j in range(n):
        s = D(0)
        for k, x in enumerate(nodes):
            s += vals[k] * cheb_t(j, x)
        c.append(s * 2 / n)
    c[0] /= 2
    # T_j to powers of s.
    p = [D(0)] * n
    tprev, tcur = [D(1)], [D(0), D(1)]
    polys = [tprev, tcur]
    for j in range(2, n):
        nxt = [D(0)] * (j + 1)
        for k, v in enumerate(polys[j - 1]):
            nxt[k + 1] += 2 * v
        for k, v in enumerate(polys[j - 2]):
            nxt[k] -= v
        polys.append(nxt)
    for j in range(n):
        for k, v in enumerate(polys[j]):
            p[k] += c[j] * v
    return c, p


def cheb_t(j, x):
    a, b = D(1), x
    if j == 0:
        return a
    for _ in range(j - 1):
        a, b = b, 2 * x * b - a
    return b


def eval_double(p, s):
    """The evaluation the TypeScript does, in doubles (Horner; Python floats and V8 both round every step, no FMA)."""
    r = p[-1]
    for c in reversed(p[:-1]):
        r = c + s * r
    return r


def s_of(df, i=None):
    """Segment and s for a double df in (1, 1e9), as the TypeScript computes them."""
    v = NSEG / df
    if i is None:
        i = int(v)
    return i, 2 * (v - i) - 1


def nudge(x, k):
    """x moved by k units in the last place."""
    for _ in range(abs(k)):
        x = math.nextafter(x, math.inf if k > 0 else -math.inf)
    return x


def match_ends(row, left, right):
    """Move c0 by a few ulp and c1 by up to 256 of its ulp so that the double evaluation at s = -1 and s = +1 gives the
    correctly rounded reference at the segment's ends (left None: no constraint), so neighbouring segments give the same
    double at their join and t975 cannot step up there."""
    best = None
    for k0 in range(-4, 5):
        for k1 in range(-256, 257):
            r = list(row)
            r[0] = nudge(row[0], k0)
            r[1] = nudge(row[1], k1)
            if eval_double(r, 1.0) != right:
                continue
            if left is not None and eval_double(r, -1.0) != left:
                continue
            cost = abs(k0) * 1000 + abs(k1)
            if best is None or cost < best[0]:
                best = (cost, r, k0, k1)
    if best is None:
        raise RuntimeError('no nudge of c0 and c1 matches both ends')
    return best[1], best[2], best[3]


def table():
    nodes = cheb_nodes(DEG + 1)
    cache = {}
    coefs = []
    exact = []
    for i in range(NSEG):
        c, p = segment_coeffs(i, DEG, nodes, cache)
        row = [float(v) for v in p]
        left = float(t975_ref(D(NSEG) / i)) if i > 0 else None
        right = float(t975_ref(D(NSEG) / (i + 1)))
        row, k0, k1 = match_ends(row, left, right)
        coefs.append(row)
        exact.append(p)
        print('segment %2d: |c%d/c0| %.1e, |c%d/c0| %.1e; ends matched with c0 %+d ulp, c1 %+d ulp'
              % (i, DEG - 1, abs(c[-2] / c[0]), DEG, abs(c[-1] / c[0]), k0, k1), file=sys.stderr)
    # A quick estimate on 4000 df per segment against the exact interpolant (itself within 1e-19 of the reference); the
    # real check is `grid` against the reference.
    worst, total, count = 0.0, 0.0, 0
    rng = random.Random(1)
    for i in range(NSEG):
        for _ in range(4000):
            v = i + rng.random()
            if v <= 0:
                continue
            df = NSEG / v
            if not (1 < df < 1e9):
                continue
            j, sv = s_of(df)
            if j != i:
                continue
            got = eval_double(coefs[j], sv)
            sx = 2 * (D(NSEG) / D(df) - j) - 1
            want = sum(pk * sx ** k for k, pk in enumerate(exact[j]))
            ulp = math.ulp(float(want))
            e = float(abs(D(got) - want)) / ulp
            worst = max(worst, e)
            total += e
            count += 1
    print('estimate: max %.2f ulp, mean %.3f ulp over %d df' % (worst, total / count, count), file=sys.stderr)
    here = os.path.dirname(os.path.abspath(__file__))
    root = os.path.join(here, '..', '..', '..')
    write_table(root, coefs)
    write_test(root)


def write_table(root, coefs):
    lines = ['  ' + ', '.join(repr(v) for v in row) + ',' for row in coefs]
    n = DEG + 1
    horner = '  let r = C[b + %d];\n' % DEG
    for k in range(DEG - 1, 0, -1):
        horner += '  r = C[b + %d] + s * r;\n' % k
    body = '\n'.join(lines)
    ts = f'''/**
 * t975(df), the 97.5 % point of Student's t, for lib/inl/robust.ts's studentT975 (BL513). Written by
 * scripts/harness/inl/gen-t975.py from a 50-digit reference in Python's decimal module; do not edit by hand.
 * u = 1/df on (0, 1] in {NSEG} equal segments; on segment i, s = 2 ({NSEG}/df - i) - 1 in [-1, 1] and
 * t = c0 + s (c1 + s (… c{DEG})): row i holds the Chebyshev interpolant of degree {DEG} at {n} Chebyshev points of u, in
 * powers of s, rounded to doubles; c0 and c1 then moved by a few ulp so that neighbouring rows give the same double at
 * their join.
 */
const C = new Float64Array([
{body}
]);

/** t975(df) for 1 < df < 1e9 (the caller handles the rest). */
export function t975Table(df: number): number {{
  const v = {NSEG} / df;
  const i = v | 0;
  const s = 2 * (v - i) - 1;
  const b = i * {n};
{horner}  return C[b] + s * r;
}}
'''
    with open(os.path.join(root, 'lib', 'inl', 't975.ts'), 'w', newline='\n', encoding='utf-8') as fh:
        fh.write(ts)


def test_points():
    """A few hundred df for the unit test: every segment's ends and middle, small integers and halves, a log sweep."""
    pts = set()
    for i in range(NSEG):
        for f in ('0', '0.25', '0.5', '0.75', '1'):
            u = (D(i) + D(f)) / NSEG
            if u > 0:
                pts.add(1 / u)
    for n in range(1, 41):
        pts.add(D(n))
        pts.add(D(n) + D('0.5'))
    for k in range(0, 91):
        pts.add(D(10) ** (D(k) / 10))
    rng = random.Random(513)
    for _ in range(60):
        pts.add(D(repr(rng.uniform(1, 200))))
    # df as the double the test will pass: round-trip each through float.
    return sorted({D(repr(float(p))) for p in pts if p < D('1e9')})


def write_test(root):
    pts = test_points()
    rows = []
    for p in pts:
        r = t975_ref(p)
        rows.append("  ['%s', '%s']," % (repr(float(p)), fmt(r, 21)))
    ts = f'''// Generated by scripts/harness/inl/gen-t975.py (python gen-t975.py table); do not edit by hand.
import {{ test }} from 'node:test';
import assert from 'node:assert/strict';
import {{ studentT975 }} from './robust';

/** [df, t975(df) to 21 digits from the 50-digit decimal reference]: segment ends and middles, df 1-40 and halves, a
 *  log sweep to 1e9 and random reals in [1, 200]. */
const REF: [string, string][] = [
{chr(10).join(rows)}
];

test('studentT975 matches the 50-digit reference to 1e-15 relative ({len(rows)} df)', () => {{
  let worst = 0;
  let at = '';
  for (const [df, want] of REF) {{
    const w = Number(want);
    const r = Math.abs(studentT975(Number(df)) - w) / w;
    if (r > worst) {{
      worst = r;
      at = df;
    }}
  }}
  assert.ok(worst <= 1e-15, `max relative error ${{worst}} at df ${{at}}`);
}});

test('studentT975 keeps its edges', () => {{
  assert.equal(studentT975(1), 12.706204736174705);
  assert.equal(studentT975(0.5), 12.706204736174705);
  assert.equal(studentT975(-3), 12.706204736174705);
  assert.equal(studentT975(1e9), 1.959963984540054);
  assert.equal(studentT975(Infinity), 1.959963984540054);
  assert.equal(studentT975(NaN), 1.959963984540054);
}});

test('studentT975 decreases with df, across every segment join', () => {{
  let prev = studentT975(1);
  for (let i = 1; i <= 200000; i++) {{
    const df = 1 + (i / 200000) ** 4 * 2e6;
    const t = studentT975(df);
    assert.ok(t <= prev, `t975 rises at df ${{df}}`);
    prev = t;
  }}
  for (let i = 1; i < {NSEG}; i++) {{
    const df = {NSEG} / i;
    assert.ok(studentT975(df * (1 - 2e-16)) >= studentT975(df) && studentT975(df) >= studentT975(df * (1 + 2e-16)), `join at df ${{df}}`);
  }}
}});
'''
    with open(os.path.join(root, 'lib', 'inl', 't975.test.ts'), 'w', newline='\n', encoding='utf-8') as fh:
        fh.write(ts)


def grid(path):
    rng = random.Random(20261216)
    pts = set()
    for k in range(12001):
        pts.add(10 ** (9 * k / 12000))
    for n in range(1, 3001):
        pts.add(float(n))
    for n in range(2, 401):
        pts.add(n / 2)
    for i in range(1, NSEG):
        df = NSEG / i
        for e in (-4, -2, -1, 0, 1, 2, 4):
            pts.add(df * (1 + e * 2.220446049250313e-16))
    for _ in range(3000):
        pts.add(rng.uniform(1, 200))
    for _ in range(2000):
        pts.add(1 / rng.uniform(1e-9, 1))
    for _ in range(1000):
        pts.add(rng.uniform(1, 3))
    pts = sorted(p for p in pts if 1 <= p < 1e9)
    jobs = int(os.environ.get('T975_JOBS', '8'))
    if jobs > 1:
        from multiprocessing import Pool
        with Pool(jobs) as pool:
            refs = pool.map(_ref_str, pts, chunksize=64)
    else:
        refs = [_ref_str(p) for p in pts]
    with open(path, 'w', newline='\n') as fh:
        for p, r in zip(pts, refs):
            fh.write('%r %s\n' % (p, r))
    print('%d df written to %s' % (len(pts), path))


def _ref_str(p):
    return fmt(t975_ref(D(repr(p))), 40)


if __name__ == '__main__':
    cmd = sys.argv[1] if len(sys.argv) > 1 else 'selftest'
    if cmd == 'ref':
        for a in sys.argv[2:]:
            print(a, fmt(t975_ref(D(a)), 40))
    elif cmd == 'selftest':
        sys.exit(0 if selftest() else 1)
    elif cmd == 'table':
        table()
    elif cmd == 'grid':
        grid(sys.argv[2])
    else:
        print(__doc__)
        sys.exit(2)
