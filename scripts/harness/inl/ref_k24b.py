"""K24b (BL293): the clock of a linked log found without the page's code, by its own way (check-k24b.mjs).

Usage: python ref_k24b.py in.json out.json. Per case the readings a(t) less their levels and the linked log b(t'), and
the clock the engine found. No FFT and no grid: b is interpolated at a's own times for one trial offset at a time, both
have their mean over a window taken out, and the mean product of the two is maximised. First over every whole
interval in a span about the truth (so a better offset elsewhere would be found), then finely; with a rate, the same in
eight parts of the log, and a straight line through their offsets.
"""
import json
import sys

import numpy as np


def highpass(t, v, win):
    """v less its mean over +-win/2 (ms) around each reading."""
    c = np.concatenate([[0.0], np.cumsum(v)])
    lo = np.searchsorted(t, t - win / 2)
    hi = np.searchsorted(t, t + win / 2, side="right")
    return v - (c[hi] - c[lo]) / (hi - lo)


def corr(ta, a, tb, b, off, idx=None):
    """Mean product of a with b read `off` ms later on a's clock (b's time + off = a's), over a's and b's own spreads.

    Not the correlation coefficient: b read between two of its readings has half their noise, which raises the coefficient
    half an interval away from the true offset. The product's mean does not see b's noise.
    """
    x = np.interp(ta - off, tb, b, left=np.nan, right=np.nan)
    m = np.isfinite(x)
    if idx is not None:
        m &= idx
    if m.sum() < 100:
        return -1.0
    p, q = a[m] - a[m].mean(), x[m] - x[m].mean()
    return float(p @ q / m.sum() / (a.std() * b.std()))


def best(ta, a, tb, b, about, span, step, idx=None):
    """The offset of the largest correlation, a coarse scan and then a parabola through a fine one."""
    for w, h in ((span, step), (2 * step, step / 5), (step, step / 5)):
        o = np.arange(about - w, about + w + h / 2, h)
        r = np.array([corr(ta, a, tb, b, x, idx) for x in o])
        about = o[int(np.argmax(r))]
    k = int(np.argmax(r))
    if 3 <= k < len(o) - 3:
        p = np.polyfit(o[k - 3:k + 4] - o[k], r[k - 3:k + 4], 2)
        if p[0] < 0:
            about = o[k] - p[1] / (2 * p[0])
    return float(about), float(r.max())


def case(c):
    ta, a = np.array(c["ta"]), np.array(c["a"])
    tb, b = np.array(c["tb"]), np.array(c["b"])
    win = c["windowMs"]
    a, b = highpass(ta, a, win), highpass(tb, b, win)
    lim = 5 * 1.4826 * np.median(np.abs(a))
    a = np.clip(a, -lim, lim)
    truth = c["offsetMs"]
    if not c["ppm"]:
        off, r = best(ta, a, tb, b, truth, c["spanMs"], c["intervalMs"])
        return {"offset": off, "r": r, "ppm": 0.0}
    edges = np.linspace(ta[0], ta[-1], 9)
    mids, offs = [], []
    for lo, hi in zip(edges[:-1], edges[1:]):
        idx = (ta >= lo) & (ta < hi)
        mid = (lo + hi) / 2
        o, r = best(ta, a, tb, b, truth - c["ppm"] * 1e-6 * mid, 60 * c["intervalMs"], c["intervalMs"], idx)
        mids.append(mid)
        offs.append(o)
    k, at0 = np.polyfit(mids, offs, 1)
    # a = b + at0 + k a: b runs 1 - k fast on a's clock.
    return {"offset": float(at0), "r": r, "ppm": float(-k * 1e6), "atMs": [float(ta[0]), float(ta[-1])]}


with open(sys.argv[1], encoding="utf8") as f:
    cases = json.load(f)["cases"]
with open(sys.argv[2], "w", encoding="utf8") as f:
    json.dump({"cases": [case(c) for c in cases]}, f)
