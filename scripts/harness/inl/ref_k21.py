"""K21: the ADC tests' later parts worked out here from the raw readings, by numpy alone, with dense matrices.

    python ref_k21.py <in.json> <out.json>

In: {"cases": [{"kind": ..., ...}]}, one of the functions of `KINDS` each. Out: {"cases": [...]} in the same order.
Levels are arrays over k = 1 … M − 1 (NaN as null).
"""
import json
import sys

import numpy as np


def nn(a):
    return [None if not np.isfinite(v) else float(v) for v in np.asarray(a, dtype=float).ravel()]


def steps_of(x, tol):
    """Cut where the input moves by more than tol (None: 8 × the lower median of the moves)."""
    d = np.abs(np.diff(x))
    if tol is None:
        tol = 8 * np.sort(d)[(len(d) - 1) // 2]
    cut = np.flatnonzero(d > tol) + 1
    return np.split(np.arange(len(x)), cut)


def shares(x, codes, m, tol):
    """The steps in time order: mean input, readings and the share of codes ≥ k for k = 1 … m − 1 (dense)."""
    g = steps_of(x, tol)
    xs = np.array([x[i].mean() for i in g])
    n = np.array([len(i) for i in g], dtype=float)
    p = np.array([[np.count_nonzero(codes[i] >= k) for k in range(1, m)] for i in g]) / n[:, None]
    return xs, n, p


def mean_levels(xs, n, p):
    """T = x_last − ∫ share dx as a linear map of the shares; its rows, the steps' spacing part, the transitions not found."""
    o = np.argsort(xs, kind="stable")
    xs, n, p = xs[o], n[o], p[o]
    G, K = p.shape
    w = np.zeros(G)
    w[:-1] += np.diff(xs) / 2
    w[1:] += np.diff(xs) / 2
    t = xs[-1] - w @ p
    dx = np.sort(np.diff(xs))[(G - 2) // 2]
    coarse = np.count_nonzero((p > 0) & (p < 1), axis=0) < 3
    below = np.count_nonzero(p < 0.5, axis=0)
    t[(below <= 0) | (below >= G)] = np.nan
    W = np.repeat(-w[:, None], K, axis=1)
    return t, xs, n, p, W, np.where(coarse, dx * dx / 12, 0.0)


def cov_levels(n, p, W, extra, correlated):
    """Cov(T_a, T_b) = Σ_steps W_a W_b · Cov(share_a, share_b), with nested shares: p_hi (1 − p_lo)/n, hi the higher code."""
    K = p.shape[1]
    c = np.zeros((K, K))
    for j in range(len(n)):
        i = np.flatnonzero((p[j] > 0) & (p[j] < 1))
        a, b = np.meshgrid(i, i, indexing="ij")
        c[np.ix_(i, i)] += np.outer(W[j, i], W[j, i]) * p[j, np.maximum(a, b)] * (1 - p[j, np.minimum(a, b)]) / n[j]
    if not correlated:
        c = np.diag(np.diag(c))
    return c + np.diag(extra)


def half_levels(xs, n, p):
    """BL403: the ½ crossing of a logistic curve fitted by maximum likelihood (Fisher scoring on numpy's solve, in x
    itself rather than a scaled one) in the window of crossing.ts; as `mean_levels`."""
    o = np.argsort(xs, kind="stable")
    xs, n, p = xs[o], n[o], p[o]
    G, K = p.shape
    dx = np.sort(np.diff(xs))[(G - 2) // 2]
    rank = {q: np.count_nonzero(p < q, axis=0) for q in (0.16, 0.5, 1 - 0.16)}
    c = rank[0.5]
    ok = (c > 0) & (c < G)
    own = np.where(ok, (xs[np.clip(rank[1 - 0.16] - 1, 0, G - 1)] - xs[np.clip(rank[0.16], 0, G - 1)]) / 2, np.nan)
    t, W, extra, var = np.full(K, np.nan), np.zeros((G, K)), np.zeros(K), np.zeros(K)
    for k in np.flatnonzero(ok):
        near = own[max(0, k - 5):k + 6]
        near = np.sort(near[np.isfinite(near)])
        h = 2 * near[len(near) // 2]
        xc = (xs[c[k] - 1] + xs[c[k]]) / 2
        i = np.flatnonzero(np.abs(xs - xc) <= h * (1 + 1e-9))
        i = np.arange(min(i.min(), c[k]) if len(i) else c[k], (i.max() if len(i) else c[k] - 1) + 1)
        fit = None
        if len(i) >= 6:
            fit = logistic(xs[i] - xc, p[i, k], n[i], 2, h)
        coarse = fit is None
        if fit is None and len(i) >= 3:
            fit = logistic(xs[i] - xc, p[i, k], n[i], 1, h)
        if fit is None:
            i = np.array([c[k] - 1, c[k]])
            (xa, xb), (pa, pb) = xs[i], p[i, k]
            if not (pa < 0.5 <= pb):
                t[k] = xc
            else:
                t[k] = np.interp(0.5, [pa, pb], [xa, xb])
                W[i, k] = -(xb - xa) * np.array([pb - 0.5, 0.5 - pa]) / (pb - pa) ** 2
            var[k] = np.sum(W[:, k] ** 2 * p[:, k] * (1 - p[:, k]) / n)
        else:
            t[k], W[i, k], var[k] = xc + fit[0], fit[1], fit[2]
        if coarse or np.count_nonzero((p[:, k] > 0) & (p[:, k] < 1)) < 3:
            extra[k] = dx * dx / 12
    return t, xs, n, p, W, extra, var


def logistic(x, p, n, deg, h):
    """p = 1/(1 + e^−(a + b x + c x²)): the crossing nearest 0, its derivative by each share, its variance."""
    X = np.vander(x, deg + 1, increasing=True)
    a = np.zeros(deg + 1)
    a[1] = 3.4 / h
    for _ in range(40):
        q = 1 / (1 + np.exp(-X @ a))
        w = np.maximum(1e-12, q * (1 - q)) * n
        F = (X * w[:, None]).T @ X
        step = np.linalg.solve(F, X.T @ (n * (p - q)))
        a = a + step
        if not np.all(np.isfinite(a)) or np.max(np.abs(step) * h ** np.arange(deg + 1)) > 1e3:
            return None
        if np.max(np.abs(step) * h ** np.arange(deg + 1)) < 1e-11 * max(1, np.max(np.abs(a) * h ** np.arange(deg + 1))):
            break
    else:
        return None
    r = np.roots(a[::-1]) if deg == 2 else np.array([-a[0] / a[1]])
    r = np.real(r[np.abs(np.imag(r)) < 1e-12 * h])
    r = [v for v in r if a[1] + 2 * (a[2] if deg == 2 else 0) * v > 0]
    if a[1] <= 0 or not r or abs(r[0]) > h:
        return None
    x0 = r[0]
    slope = a[1] + 2 * (a[2] if deg == 2 else 0) * x0
    e = x0 ** np.arange(deg + 1)
    l = np.linalg.solve(F, e)
    return x0, -n * (X @ l) / slope, e @ l / slope ** 2


def lines(t, cov):
    """Both lines over the levels found: LSB, offset, INL, DNL and their u from the dense covariance."""
    K = len(t)
    f = np.flatnonzero(np.isfinite(t))
    k = np.arange(1, K + 1, dtype=float)
    kf, tf, cf = k[f], t[f], cov[np.ix_(f, f)]
    out = {}
    for name in ("terminal", "bestFit"):
        if name == "terminal":
            R = np.zeros((2, len(f)))  # rows: offset at k = 0, slope
            R[1, 0], R[1, -1] = -1 / (kf[-1] - kf[0]), 1 / (kf[-1] - kf[0])
            R[0] = -kf[0] * R[1]
            R[0, 0] += 1
        else:
            X = np.column_stack([np.ones(len(f)), kf])
            R = np.linalg.pinv(X)
        off, lsb = R @ tf
        L = np.column_stack([np.ones(len(f)), kf]) @ R
        res = np.eye(len(f)) - L
        inl, inl_u = np.full(K, np.nan), np.full(K, np.nan)
        inl[f] = (res @ tf) / lsb
        inl_u[f] = np.sqrt(np.maximum(0, np.einsum("ij,jk,ik->i", res, cf, res))) / abs(lsb)
        dnl = (t[1:] - t[:-1]) / lsb - 1
        dv = np.diag(cov)[1:] + np.diag(cov)[:-1] - 2 * np.diag(cov, 1)
        dnl_u = np.where(np.isfinite(dnl), np.sqrt(np.maximum(0, dv)) / abs(lsb), np.nan)
        out[name] = {"lsb": float(lsb), "lsbU": float(np.sqrt(max(0, R[1] @ cf @ R[1]))), "inl": nn(inl), "inlU": nn(inl_u), "dnl": nn(dnl), "dnlU": nn(dnl_u)}
    return out


def levels_out(t, cov):
    return {"t": nn(t), "tU": nn(np.where(np.isfinite(t), np.sqrt(np.diag(cov)), np.nan)), **lines(t, cov)}


def errors(t, cov, fs, low):
    """Gain and offset errors of an M-code ADC with full scale fs from `low` (all levels found), each a map of the
    levels: (M − 2)(|b| − Q)/Q, L(1) − T1, G = Q/|b| and V_os = T1 − G·L(1), u by the gradient through the covariance."""
    m = len(t) + 1
    q = fs / m
    k = np.arange(1, m, dtype=float)
    end = np.zeros((2, m - 1))
    end[0, 0], end[1, 0], end[1, -1] = 1, -1 / (m - 2), 1 / (m - 2)
    fit = np.linalg.pinv(np.column_stack([np.ones(m - 1), k - 1]))
    out = {}
    for name, R in (("terminal", end), ("bestFit", fit)):
        first, b = R @ t
        s = np.sign(b)
        t1 = low + s * q / 2
        g = q / abs(b)
        rows = {"gainLsb": ((m - 2) * (abs(b) - q) / q, (m - 2) * R[1] / q), "offset": (first - t1, R[0]), "g": (g, -g * R[1] / b), "vos": (t1 - g * first, -g * (R[0] - first * R[1] / b))}
        out[name] = {n: [float(v), float(np.sqrt(d @ cov @ d))] for n, (v, d) in rows.items()}
    return out


def verdict(out, lim, m):
    """BL443: 1 pass, 0 fail, None not checked, per transition and per code 1 … M − 2: |v| + 1.96·u inside the limit, a
    curve over the codes (numpy's interp) in % of the full scale or in the input's unit."""
    res = {}
    for k in ("inl", "dnl"):
        o, f = out[lim["line"]], lim[k]
        v, u = (np.array(o[n], dtype=float) for n in (k, k + "U"))
        code = lim["codeMin"] + np.arange(1, len(v) + 1)
        q = lim["fs"] / 100 if f["unit"] == "pctfs" else 1.0
        at = np.interp(code, f["x"], f["y"]) * q / abs(o["lsb"])
        res[k] = [None if not np.isfinite(a) else int(abs(a) + 1.96 * b <= c) for a, b, c in zip(v, u, at)]
    return res


def case_file(c):
    """BL401: a file with the input and the codes as two columns, read here by numpy."""
    d = np.genfromtxt(c["path"], delimiter=",", names=True, deletechars="", encoding="utf-8")
    x, codes = d[c["input"]], d[c["codes"]]
    t, _, n, p, W, extra = mean_levels(*shares(x, codes, c["m"], None))
    return levels_out(t, cov_levels(n, p, W, extra, False))


def case_stepped(c):
    """BL444: a stepped test from its raw readings, with the gain and offset errors against the typed range."""
    x, codes = np.array(c["x"]), np.array(c["codes"])
    s = -1.0 if np.cov(x, codes)[0, 1] < 0 else 1.0
    t, _, n, p, W, extra = mean_levels(*shares(s * x, codes, c["m"], None))
    cov = cov_levels(n, p, W, extra, False)
    out = levels_out(s * t, cov)
    if "fs" in c:
        out["errors"] = errors(s * t, cov, c["fs"], c["low"])
    if "limits" in c:
        out["limits"] = verdict(out, c["limits"], c["m"])
    return out


def sweep_levels(x, codes, m, tol, level, correlated, pick=None):
    """Levels and covariance of the steps chosen by `pick` (all without one)."""
    xs, n, p = shares(x, codes, m, tol)
    if pick is not None:
        xs, n, p = xs[pick], n[pick], p[pick]
    if level == "half":
        t, _, n, p, W, extra, var = half_levels(xs, n, p)
        cov = cov_levels(n, p, W, 0 * extra, correlated)
        np.fill_diagonal(cov, var + extra)  # the fit's own variance (from its curve, not the shares)
        return t, cov
    t, _, n, p, W, extra = mean_levels(xs, n, p)
    return t, cov_levels(n, p, W, extra, correlated)


def case_sweeps(c):
    """BL403: sweeps up and down: the levels by either definition with their covariance, H = T_up − T_down."""
    x, codes, m = np.array(c["x"]), np.array(c["codes"]), c["m"]
    t, cov = sweep_levels(x, codes, m, None, c["level"], c["correlated"])
    out = levels_out(t, cov)
    xs, _, _ = shares(x, codes, m, None)
    d = np.sign(np.diff(xs))
    d = np.concatenate([[d[0]], d])
    (a, ca), (b, cb) = (sweep_levels(x, codes, m, None, c["level"], True, d == s) for s in (1, -1))
    h = a - b
    f = np.flatnonzero(np.isfinite(h))
    ch = (ca + cb)[np.ix_(f, f)]
    out["h"] = nn(h)
    out["hU"] = nn(np.where(np.isfinite(h), np.sqrt(np.diag(ca + cb)), np.nan))
    out["mean"] = [float(h[f].mean()), float(np.sqrt(ch.sum()) / len(f))]
    return out


def case_known(c):
    """BL445: a code density test with a typed sine or ramp, from the codes: levels in volts, their covariance from the
    multinomial one of the bin counts through the Jacobian, plus the typed amplitude's own variance."""
    codes = np.array(c["codes"], dtype=int)
    m = c["m"]
    h = np.bincount(codes, minlength=m).astype(float)
    s = h.sum()
    pr = h / s
    F = np.cumsum(pr)[:-1]
    below = np.tril(np.ones((m - 1, m)))  # F_k = sum of the shares of codes < k
    if c["input"] == "sine":
        about, scale = c["centre"], c["amplitude"]
        tau, dtau = -np.cos(np.pi * F), np.pi * np.sin(np.pi * F)
    else:
        about, scale = c["from"], c["to"] - c["from"]
        tau, dtau = F, np.ones(m - 1)
    t = about + scale * tau
    J = (scale * dtau)[:, None] * below
    cov = J @ ((np.diag(pr) - np.outer(pr, pr)) / s) @ J.T + np.outer(tau, tau) * c["u"] ** 2
    return {**levels_out(t, cov), "errors": errors(t, cov, c["fs"], c["low"])}


def gauss_newton(x, keep, cycles):
    """The four-parameter sine fit of x[keep] by Gauss–Newton (numpy's lstsq), time from the first reading of x."""
    i = np.flatnonzero(keep)
    tn = i / len(x)
    y = x[i]

    def start(c):
        w = 2 * np.pi * c * tn
        A = np.column_stack([np.cos(w), np.sin(w), np.ones(len(i))])
        p = np.linalg.lstsq(A, y, rcond=None)[0]
        return p, float(np.sum((y - A @ p) ** 2))

    p, _ = start(cycles)
    for _ in range(50):
        w = 2 * np.pi * cycles * tn
        cs, sn = np.cos(w), np.sin(w)
        J = np.column_stack([cs, sn, np.ones(len(i)), tn * (p[1] * cs - p[0] * sn)])
        r = y - J[:, :3] @ p
        d = np.linalg.lstsq(J, r, rcond=None)[0]
        p = p + d[:3]
        cycles += d[3] / (2 * np.pi)
        if abs(d[3]) < 1e-11 * cycles:
            break
    w = 2 * np.pi * cycles * tn
    J = np.column_stack([np.cos(w), np.sin(w), np.ones(len(i)), tn * (p[1] * np.cos(w) - p[0] * np.sin(w))])
    r = y - J[:, :3] @ p
    return p, cycles, J, r


def case_sinefit(c):
    """BL402: the sine of the codes in time. Readings of the end codes out for the first fit (the first 2^14 readings);
    then twice the parts where the fit lies within half a code and four residuals of an end code."""
    x = np.array(c["codes"], dtype=float)
    m = c["m"]
    head = x[: 1 << 14]
    h = np.hanning(len(head) + 1)[:-1]
    X = np.abs(np.fft.rfft((head - head.mean()) * h, 8 * len(head)))
    c0 = np.argmax(X[8:]) / 8 + 1
    p, cyc, _, r = gauss_newton(head, (head > 0) & (head < m - 1), c0)
    cyc *= len(x) / len(head)
    for _ in range(2):
        w = 2 * np.pi * cyc * np.arange(len(x)) / len(x)
        v = p[0] * np.cos(w) + p[1] * np.sin(w) + p[2]
        lim = 0.5 + 4 * np.sqrt(np.mean(r * r))
        p, cyc, J, r = gauss_newton(x, (v >= lim) & (v <= m - 1 - lim), cyc)
    cov = np.linalg.inv(J.T @ J) * (r @ r) / (len(r) - 4)
    amp = float(np.hypot(p[0], p[1]))
    d = np.array([p[0] / amp, p[1] / amp, 0, 0])
    return {"amplitude": amp, "amplitudeU": float(np.sqrt(d @ cov @ d)), "offset": float(p[2] - (m - 1) / 2), "offsetU": float(np.sqrt(cov[2, 2])), "cycles": float(cyc), "residual": float(np.sqrt(np.mean(r * r))), "used": len(r)}


KINDS = {"sweeps": case_sweeps, "sinefit": case_sinefit, "known": case_known, "file": case_file, "stepped": case_stepped}

if __name__ == "__main__":
    data = json.load(open(sys.argv[1], encoding="utf-8"))
    json.dump({"cases": [KINDS[c["kind"]](c) for c in data["cases"]]}, open(sys.argv[2], "w", encoding="utf-8"))
