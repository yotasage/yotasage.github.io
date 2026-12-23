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


KINDS = {"sinefit": case_sinefit, "known": case_known, "file": case_file, "stepped": case_stepped}

if __name__ == "__main__":
    data = json.load(open(sys.argv[1], encoding="utf-8"))
    json.dump({"cases": [KINDS[c["kind"]](c) for c in data["cases"]]}, open(sys.argv[2], "w", encoding="utf-8"))
