"""K27d (BL704): the clock of one log against another when their rates differ, worked out by numpy alone.

    python ref_k27d.py <in.json> <out.json>

In: per pair the edges of the reference `a` and the other log `b` (`t` ms, `s` signed step) and the reading interval
`iv` (ms). Every rate within 2 % is tried on a fine grid over the whole logs, and at each every difference of an edge of
`b` and one of `a`, counted by bins of a reading and the steps' sign relation; the fullest bin's map is then refined by
least squares over the edges that meet within 1.5 readings with that sign relation and the same class (a step of three
median steps or more is a large one, and two large ones are within a quarter in size). Out: the rate (ppm) with its standard error, the clocks' difference at the matched
edges' centre and how many match.
"""
import json
import sys

import numpy as np


def classes(s):
    rel = np.abs(s) / np.median(np.abs(s))
    return np.sign(s) * np.where(rel >= 3, 2, 1)


def same_class(ca, cb, sa, sb, sign):
    """One class under the sign relation; two large steps also within a quarter in size (in median steps)."""
    ra, rb = np.abs(sa), np.abs(sb)
    return (ca == sign * cb) & ((np.abs(ca) < 2) | (np.abs(np.log(ra / rb)) <= np.log(1.25)))


def nearest(ta, tb, tol):
    """One to one: each of `ta` with the nearest of `tb` within `tol`; of two that want one, the closer keeps it."""
    j = np.clip(np.searchsorted(tb, ta), 1, len(tb) - 1)
    j = np.where(np.abs(tb[j - 1] - ta) <= np.abs(tb[j] - ta), j - 1, j)
    best = {}
    for i, k in enumerate(j):
        e = abs(tb[k] - ta[i])
        if e <= tol and (k not in best or e < best[k][0]):
            best[k] = (e, i)
    ib = np.array(sorted(best), dtype=int)
    return np.array([best[k][1] for k in ib], dtype=int), ib


out = []
for g in json.load(open(sys.argv[1], encoding="utf-8"))["pairs"]:
    iv = g["iv"]
    t0 = g["a"]["t"][0]
    ta, tb = np.array(g["a"]["t"]) - t0, np.array(g["b"]["t"]) - t0
    sa, sb = np.array(g["a"]["s"]), np.array(g["b"]["s"])
    ca, cb = classes(sa), classes(sb)
    sa, sb = sa / np.median(np.abs(sa)), sb / np.median(np.abs(sb))
    rel = np.where(np.sign(ca)[:, None] == np.sign(cb)[None, :], 1, -1)
    span = ta[-1] - ta[0]
    grid = 1 + np.linspace(-0.02, 0.02, int(np.ceil(0.02 * span / iv)) + 1)
    best = (0, None)
    for rate in grid:
        d = tb[None, :] - rate * ta[:, None]
        key = np.floor(d / iv).astype(np.int64)
        lo = key.min()
        for sign in (1, -1):
            c = np.bincount((key - lo)[rel == sign])
            two = c[:-1] + c[1:]
            k = int(two.argmax())
            if two[k] > best[0]:
                best = (int(two[k]), (rate, (k + 1 + lo) * iv, sign))
    rate, at, sign = best[1]
    for _ in range(6):
        ia, ib = nearest(at + rate * ta, tb, 1.5 * iv)
        same = same_class(ca[ia], cb[ib], sa[ia], sb[ib], sign)
        ia, ib = ia[same], ib[same]
        xm = ta[ia].mean()
        slope, mid = np.polyfit(ta[ia] - xm, tb[ib] - ta[ia], 1)
        rate, at = 1 + slope, mid - slope * xm
    res = tb[ib] - ta[ia] - mid - slope * (ta[ia] - xm)
    se = np.sqrt((res @ res) / (len(ia) - 2) / ((ta[ia] - xm) @ (ta[ia] - xm)))
    out.append({"ppm": slope * 1e6, "sePpm": se * 1e6, "aheadMs": mid, "matched": len(ia), "votes": best[0]})
json.dump({"pairs": out}, open(sys.argv[2], "w", encoding="utf-8"))
