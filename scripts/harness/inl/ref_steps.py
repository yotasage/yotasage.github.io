"""K31 (BL587): the run-to-run term of a step between neighbouring codes and the 95 % half-width of the step, for ref.py;
written from docs/inl-dnl/notes-K31.md, not from lib/inl/stepBars.ts. The steps that switch the same bits share one change
per run and have a residual each; the half-width is the h that a normal error of the variance
w + g·(max(0, D² − (S²/Y)/n)/X + max(0, S²/Y − m)) passes in 5 %, over X ~ χ²(R − 1)/(R − 1) and Y ~ χ²(ν)/ν, here
by a dense sum over the densities of ln X and ln Y from scipy and a bracketing root search."""
import math

import numpy as np
from scipy.optimize import brentq
from scipy.stats import chi2, norm, t as student_t

T975 = 1.959963984540054


def carry_order(code, step):
    k = code / step
    if k != int(k) or k <= 0:
        return -1
    k, j = int(k), 0
    while k % 2 == 0 and j < 52:
        k //= 2
        j += 1
    return j


_grids = {}


def grid(df, n):
    """Values of χ²(df)/df and their weights: an even grid in the logarithm."""
    if (df, n) not in _grids:
        lo = math.log(chi2.ppf(1e-9, df) / df)
        hi = math.log(chi2.isf(1e-12, df) / df)
        u = np.linspace(lo, hi, n)
        x = np.exp(u)
        w = chi2.pdf(x * df, df) * x * df
        _grids[(df, n)] = (x, w / w.sum())
    return _grids[(df, n)]


def half_width(D2, S2, dfS, m, n, R, w, g):
    """A group of one step (n = 1): max(0, D²/X − S²/Y) in place of the first part."""
    x, px = grid(R - 1, 1501)
    if math.isinf(dfS):
        y, py = np.array([1.0]), np.array([1.0])
    else:
        y, py = grid(dfS, 301)
    s = S2 / y
    shared = np.maximum(0.0, D2 - s / n)[:, None] / x[None, :] if n > 1 else np.maximum(0.0, D2 / x[None, :] - s[:, None])
    v = w + g * (shared + np.maximum(0.0, s - m)[:, None])
    p = (py[:, None] * px[None, :]).ravel()
    root = np.sqrt(v.ravel())
    miss = lambda h: float(p @ (2 * norm.sf(h / root))) - 0.05
    return brentq(miss, 0.0, 60 * math.sqrt(root @ root / len(root)) + 1e-30, xtol=1e-18, rtol=1e-10)


def step_terms(codes, run_levels, lv, code_step, bit_model=None):
    """Per step (a, b): the run-to-run variance of its pooled value, its degrees of freedom, and the 95 % half-width of
    the whole step (None where no two runs hold a step of its group)."""
    bm = bit_model or {}
    top = max(codes)
    bits = bm.get("bits") or max(1, math.ceil(math.log2(top + 1)))
    msbs = max(0, min(int(bm.get("thermometerMsbs") or 0), 8, bits))
    unit = 2 ** (bits - msbs) if msbs else 0
    items = {}
    for a, b in zip(codes[:-1], codes[1:]):
        held = tuple(r for r, rl in enumerate(run_levels) if a in rl and b in rl)
        d = np.array([run_levels[r][b][0] - run_levels[r][a][0] for r in held])
        m = sum(run_levels[r][a][1] + run_levels[r][b][1] for r in held)
        v = len(held)
        at = max(abs(a), abs(b))
        order = carry_order(at, max(1, abs(code_step)))
        key = ("seg", at // unit) if unit and at % unit == 0 else ("carry", order)
        items[(a, b)] = {"v": v, "d": d, "m": m / v if v else 0.0, "own": np.var(d, ddof=1) - m / v if v >= 2 else math.nan, "order": order, "key": key, "held": held}
    if not any(s["v"] >= 2 for s in items.values()):
        return {}
    # Each group's analysis of variance over the largest set of steps that the most runs, the same ones, hold.
    found = {}
    for key in {s["key"] for s in items.values()}:
        sets = {}
        for s in items.values():
            if s["key"] == key and s["v"] >= 2:
                sets.setdefault(s["held"], []).append(s)
        if not sets:
            continue
        mine = max(sets.values(), key=lambda q: (q[0]["v"], len(q)))
        Y = np.array([s["d"] for s in mine])
        n, R = Y.shape
        E = Y - Y.mean(axis=1, keepdims=True)
        D = E.mean(axis=0)
        found[key] = {"n": n, "R": R, "D2": float(D @ D) / (R - 1), "ss": float(((E - D) ** 2).sum()), "dfS": (n - 1) * (R - 1), "m": float(np.mean([s["m"] for s in mine]))}
    many = [f for f in found.values() if f["dfS"] and f["m"] > 0]
    df_all = sum(f["dfS"] for f in many)
    ratio = sum(f["ss"] / f["m"] for f in many) / df_all if df_all else 1.0
    # For a step whose group no two runs hold: the second smallest of the carry orders' estimates.
    est, dfs = {}, {}
    for o in {s["order"] for s in items.values()}:
        mine = [s for s in items.values() if s["order"] == o and s["v"] >= 2]
        if mine:
            dfs[o] = max(s["v"] for s in mine) - 1
            est[o] = max(0.0, sum((s["v"] - 1) * s["own"] for s in mine) / sum(s["v"] - 1 for s in mine))
    floor = sorted(est.values())[min(1, len(est) - 1)]
    out = {}
    for (a, b), s in items.items():
        if not s["v"]:
            continue
        g = (lv[a]["g"] + lv[b]["g"]) / 2
        f = found.get(s["key"])
        if f is None:
            o = s["order"]
            own = o in est and est[o] >= floor
            out[(a, b)] = ((est[o] if own else floor) * g, dfs[o] if own else max(dfs.values()), None)
            continue
        S2, dfS = (f["ss"] / f["dfS"], f["dfS"]) if f["dfS"] else (f["m"] * ratio, df_all or math.inf)
        w = lv[a]["w"] + lv[b]["w"]
        den = lv[a]["w"] ** 2 / lv[a]["wDf"] + lv[b]["w"] ** 2 / lv[b]["wDf"]
        k = float(student_t.ppf(0.975, max(1.0, w * w / den))) / T975 if den > 0 else 1.0
        tau2 = max(0.0, f["D2"] - S2 / f["n"]) + max(0.0, S2 - f["m"])
        out[(a, b)] = (tau2 * g, f["R"] - 1, half_width(f["D2"], S2, dfS, f["m"], f["n"], f["R"], w * k * k, g))
    return out
