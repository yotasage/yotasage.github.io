"""K24a (BL292): the drift model with a change of every bit weight per run, by numpy alone.

    python ref_k24a.py <in.json> <out.json>

In: per case the unique included visits (code, tMs, mean, se, n the readings, run), the bit model (binary,
thermometerMsbs), the largest degrees and c0, tRef, half. Out, from a dense design of its own (dummy columns for the
codes, powers of time, one column per run and weight): the PRESS of every pair of degrees without and with the changes
and the pair chosen, and for that model the coefficients, their covariance, L(code), tau, every run's changes with their
uncertainty and covariance, and the variance (V^2) that the coefficients and the runs' scatter give the corrected
table's terminal INL, best-fit INL and DNL.
"""
import json
import math
import sys

import numpy as np

SLACK = 0.01
ALIAS = 1e-6


def design_bits(code, binary, seg):
    """Rows of 1, the binary bits, then the thermometer segments."""
    code = np.asarray(code, dtype=int)
    cols = [np.ones(len(code))] + [((code >> b) & 1).astype(float) for b in range(binary)]
    cols += [(code // 2 ** binary >= j).astype(float) for j in range(1, 2 ** seg)]
    return np.column_stack(cols)


def fit(c, d_o, d_g, changes, bends=0):
    code = np.asarray(c["code"])
    y, se = np.asarray(c["mean"]), np.asarray(c["se"])
    s = (np.asarray(c["tMs"]) - c["tRef"]) / c["half"]
    run = np.asarray(c["run"])
    codes = np.unique(code)
    D = (code[:, None] == codes[None, :]).astype(float)
    powers = [s ** (j + 1) for j in range(d_o)] + [s ** (j + 1) * (code - c["c0"]) for j in range(d_g)]
    if bends:
        # K31 (BL734): o and g as straight lines in time that bend at every later run's start (1), and halfway to the next (2).
        starts = sorted(s[run == r].min() for r in set(run.tolist()) if r >= 0)
        knots = starts[1:] if bends == 1 else starts[1:] + [(a + b) / 2 for a, b in zip(starts, starts[1:] + [1.0])]
        ramps = [s] + [np.maximum(0, s - k) for k in knots]
        powers = [v for r in ramps for v in (r, r * (code - c["c0"]))]
    T = np.column_stack(powers) if powers else np.zeros((len(y), 0))
    q = 0
    B = np.zeros((len(y), 0))
    keep = list(range(T.shape[1]))
    if changes or bends:
        X = design_bits(code, c["binary"], c["thermometerMsbs"])
        if bends:
            X = X[:, :0]
        q = X.shape[1]
        runs = sorted(r for r in set(run.tolist()) if r >= 0)
        B = np.column_stack([X * ((run == r).astype(float) - (run == runs[-1]).astype(float))[:, None] for r in runs[:-1]])
        # A power of time that the codes, the changes and the powers kept before it nearly make up is left out.
        keep = []
        for j in range(T.shape[1]):
            base = np.column_stack([D, B] + [T[:, k] for k in keep])
            left = T[:, j] - base @ np.linalg.lstsq(base, T[:, j], rcond=None)[0]
            own = T[:, j] - D @ np.linalg.lstsq(D, T[:, j], rcond=None)[0]
            if left @ left > ALIAS * (own @ own):
                keep.append(j)
    M = np.column_stack([D, T[:, keep], B])
    g, p = len(codes), len(keep) + B.shape[1]
    dof = len(y) - g - p

    def tau2(r):
        return max(0.0, float(r @ r) / dof - float(np.mean(se * se))) if dof > 0 else 0.0

    # Columns scaled to unit length, so lstsq's cut-off is on collinearity alone.
    norm = np.linalg.norm(M, axis=0)
    Q, R = np.linalg.qr(M / norm)
    if dof < 2 and p > 0 or abs(np.diag(R)).min() < 1e-7:
        return {"press": None}
    r1 = y - Q @ (Q.T @ y)
    r1 -= Q @ (Q.T @ r1)
    h = np.sum(Q * Q, axis=1)
    k = h < 1 - 1e-9
    press = float(np.sum((r1[k] / (1 - h[k])) ** 2))
    w = 1 / np.maximum(se * se + tau2(r1), 1e-30)
    sw = np.sqrt(w)
    b = np.linalg.lstsq(M * sw[:, None], y * sw, rcond=None)[0]
    # Once more on what is left: the levels are volts, their residuals microvolts.
    b += np.linalg.lstsq(M * sw[:, None], (y - M @ b) * sw, rcond=None)[0]
    Rw = np.linalg.qr(M * sw[:, None] / norm)[1]
    Ri = np.linalg.solve(Rw, np.eye(M.shape[1])) / norm[:, None]
    cov = (Ri @ Ri.T)[g:, g:]
    return {"press": press, "cond": float(np.linalg.cond(M / norm)), "free": float(np.min(1 - h[k])), "p": p, "q": q, "keep": keep, "b": b, "cov": cov, "tau": math.sqrt(tau2(y - M @ b)), "codes": codes, "M": M, "g": g, "nt": T.shape[1]}


def case(c):
    pairs = []
    for ch in (False, True):
        for d_o in range(c["maxO"] + 1):
            for d_g in range(c["maxG"] + 1):
                f = fit(c, d_o, d_g, ch)
                width = d_o + d_g + ((len({r for r in c["run"] if r >= 0}) - 1) * (c["binary"] + 2 ** c["thermometerMsbs"]) if ch else 0)
                pairs.append((width, d_g, ch, d_o, f))
    pairs.sort(key=lambda x: (x[0], x[1]))
    best = None
    for x in pairs:
        if x[4]["press"] is not None and (best is None or x[4]["press"] < best[4]["press"] * (1 - SLACK)):
            best = x
    witness = None
    if best[2] and len(set(r for r in c["run"] if r >= 0)) >= 3:
        # From three runs on, a change per run stands only when it predicts the visits better than a drift that bends with the runs.
        witness = min((w for w in (fit(c, 0, 0, False, b)["press"] for b in (1, 2)) if w is not None), default=None)
        if witness is not None and witness < best[4]["press"]:
            best = None
            for x in pairs:
                if not x[2] and x[4]["press"] is not None and (best is None or x[4]["press"] < best[4]["press"] * (1 - SLACK)):
                    best = x
    _, d_g, ch, d_o, f = best
    g, b, cov, codes, n = f["g"], f["b"], f["cov"], f["codes"], np.asarray(c["n"], dtype=float)
    full = [*f["keep"], *range(f["nt"], f["nt"] + f["p"] - len(f["keep"]))]
    p = f["nt"] + f["p"] - len(f["keep"])
    coef = np.zeros(p)
    coef[full] = b[g:]
    big = np.zeros((p, p))
    big[np.ix_(full, full)] = cov
    out = {
        "models": [{"dO": x[3], "dG": x[1], "changes": x[2], "press": x[4]["press"], "cond": x[4].get("cond"), "free": x[4].get("free")} for x in pairs], "dO": d_o, "dG": d_g, "changes": ch, "witness": witness,
        "coef": coef.tolist(), "cov": big.ravel().tolist(), "levels": b[:g].tolist(), "tau": f["tau"],
    }
    # Each corrected level's mean model row, weighted by the readings, and the runs' mean change on its bits.
    code = np.asarray(c["code"])
    A = np.array([np.average(f["M"][code == k][:, g:], axis=0, weights=n[code == k]) for k in codes])
    V = A @ cov @ A.T
    if ch:
        q = f["q"]
        R = b[g + len(f["keep"]):].reshape(-1, q)
        beta = np.vstack([R, -R.sum(axis=0)])
        m = len(beta)
        cb = cov[len(f["keep"]):, len(f["keep"]):]
        S = np.vstack([np.eye((m - 1) * q), -np.tile(np.eye(q), m - 1)])
        sigma = beta.T @ beta / (m - 1)
        out.update(beta=beta.ravel().tolist(), u=np.sqrt(np.diag(S @ cb @ S.T)).tolist(), sigma=sigma.ravel().tolist())
        X = design_bits(codes, c["binary"], c["thermometerMsbs"])
        V = V + X @ sigma @ X.T / m
    L = len(codes)
    k = codes.astype(float)
    f1 = (k - k[0]) / (k[-1] - k[0])
    T = np.eye(L)
    T[:, 0] -= 1 - f1
    T[:, -1] -= f1
    P = np.column_stack([np.ones(L), k])
    best_line = np.eye(L) - P @ np.linalg.pinv(P)
    step = np.eye(L)[1:] - np.eye(L)[:-1]
    out.update(terminal=np.diag(T @ V @ T.T).tolist(), best=np.diag(best_line @ V @ best_line.T).tolist(), dnl=np.diag(step @ V @ step.T).tolist())
    return out


data = json.load(open(sys.argv[1], encoding="utf-8"))
json.dump({"cases": [case(c) for c in data["cases"]]}, open(sys.argv[2], "w", encoding="utf-8"))
