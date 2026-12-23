"""K30: numpy's own figures for step K30's checks (check-k30.mjs), worked out from the definitions.

    python ref_k30.py <in.json> <out.json>

`evidence` (BL714): two logs' edges (`t` ms, `s` signed step), the time each log covers, a map t_b = at + rate (t − x0),
the sign relation and the places tried. ln of how much likelier the edges are for two meters on the same steps than for
logs that share nothing, over their common time less three readings at each end.
"""
import json
import math
import sys

import numpy as np


def classes(s):
    s = np.asarray(s, float)
    rel = np.abs(s) / np.median(np.abs(s))
    return (np.sign(s) * np.where(rel >= 3, 2, 1)).astype(int), rel


def step_at(t, iv):
    """Half the time between an edge's neighbours, at the ends the one gap; one reading at least."""
    left = np.concatenate([[t[0]], t[:-1]])
    right = np.concatenate([t[1:], [t[-1]]])
    half = np.full(len(t), 2.0)
    half[[0, -1]] = 1
    return np.maximum(1, (right - left) / half / iv)


def evidence(q):
    iv = q["iv"]
    ta, tb = np.array(q["a"]["t"], float), np.array(q["b"]["t"], float)
    ca, ra = classes(q["a"]["s"])
    cb, rb = classes(q["b"]["s"])
    f = lambda t: q["map"]["at"] + q["map"]["rate"] * (t - q["map"]["x0"])
    at = f(ta)
    lo = max(q["sb"][0], f(q["sa"][0])) + 3 * iv
    hi = min(q["sb"][1], f(q["sa"][1])) - 3 * iv
    ina, inb = (at >= lo) & (at <= hi), (tb >= lo) & (tb <= hi)
    # Mutual nearest neighbours within three readings.
    d = np.abs(at[:, None] - tb[None, :])
    j = d.argmin(1)
    pairs = [(i, j[i]) for i in range(len(at)) if d[i, j[i]] <= 3 * iv and d[:, j[i]].argmin() == i and ina[i] and inb[j[i]]]
    i, j = np.array(pairs, dtype=int).reshape(-1, 2).T
    e = (tb[j] - at[i]) / iv
    pdf = lambda s: np.exp(-0.5 * (e / s) ** 2) / (s * math.sqrt(2 * math.pi))
    step = np.minimum(step_at(ta, iv)[i], step_at(tb, iv)[j])
    time = np.log((0.8 * pdf(0.5) + 0.2 * pdf(2.0)) * step).sum()
    share = {c: (0.25 + np.sum(cb[inb] == c)) / (1 + inb.sum()) for c in range(-2, 3)}
    large = (np.abs(ca[i]) == 2) | (np.abs(cb[j]) == 2)
    same = (cb[j] == q["rel"] * ca[i]) & ((np.abs(ca[i]) < 2) | (np.abs(np.log(ra[i] / rb[j])) <= math.log(1.25)))
    wrong = min(0.05, (np.sum(~same & ~large) + 0.5) / (len(i) + 1))
    cls = 0.0
    for k in range(len(i)):
        if same[k]:
            cls += math.log((1 - (0.02 if large[k] else wrong)) / share[cb[j[k]]])
        else:
            cls += math.log(0.02) if large[k] else min(0.0, math.log(wrong / max(1e-9, 1 - share[q["rel"] * ca[i[k]]])))
    met, na, nb = len(i), int(ina.sum()), int(inb.sum())
    ln = cls + max(time + met * math.log(1 - x) + (na + nb - 2 * met) * math.log(x) for x in (0.02, 0.1, 0.3))
    return {"ln": ln, "cls": cls, "need": math.log(3 * max(1, q["trials"]) / 0.05), "met": met, "of": max(na, nb)}


JOBS = {"evidence": evidence}

if __name__ == "__main__":
    with open(sys.argv[1], encoding="utf8") as f:
        jobs = json.load(f)
    out = {k: [JOBS[k](q) for q in v] for k, v in jobs.items()}
    with open(sys.argv[2], "w", encoding="utf8") as f:
        json.dump(out, f, default=float)
