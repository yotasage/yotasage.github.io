"""K30: numpy's own figures for step K30's checks (check-k30.mjs), worked out from the definitions.

    python ref_k30.py <in.json> <out.json>

`evidence` (BL814): two logs' edges (`t` ms, `s` signed step), the stretches each log covers, a map t_b = at + rate (t − x0),
the sign relation and the places tried. ln of how much likelier the edges are for two meters on the same steps than for
logs that share nothing, over the time both cover less three readings at each end of a stretch.

`alias` (BL816): one log's visits as the drift model had them (columns x, weights w, what it leaves r). The bends' part
from whole n × n covariances and the codes' levels from a regression on the codes and x, not the engine's reduced sums.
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
    inside = lambda t: np.any([(t >= max(b[0], f(a[0])) + 3 * iv) & (t <= min(b[1], f(a[1])) - 3 * iv) for a in q["sa"] for b in q["sb"]], axis=0)
    ina, inb = inside(at), inside(tb)
    # Mutual nearest neighbours within three readings.
    d = np.abs(at[:, None] - tb[None, :])
    j = d.argmin(1)
    pairs = [(i, j[i]) for i in range(len(at)) if d[i, j[i]] <= 3 * iv and d[:, j[i]].argmin() == i and ina[i] and inb[j[i]]]
    i, j = np.array(pairs, dtype=int).reshape(-1, 2).T
    e = (tb[j] - at[i]) / iv
    pdf = lambda s: np.exp(-0.5 * (e / s) ** 2) / (s * math.sqrt(2 * math.pi))
    step = np.minimum(step_at(ta, iv)[i], step_at(tb, iv)[j])
    time = np.log((0.8 * pdf(0.5) + 0.2 * pdf(2.0)) * step)
    share = {c: (0.25 + np.sum(cb[inb] == c)) / (1 + inb.sum()) for c in range(-2, 3)}
    large = (np.abs(ca[i]) == 2) | (np.abs(cb[j]) == 2)
    same = (cb[j] == q["rel"] * ca[i]) & ((np.abs(ca[i]) < 2) | (np.abs(np.log(ra[i] / rb[j])) <= math.log(1.25)))
    wrong = min(0.05, (np.sum(~same & ~large) + 0.5) / (len(i) + 1))
    cls = np.zeros(len(i))
    for k in range(len(i)):
        if same[k]:
            cls[k] = math.log((1 - (0.02 if large[k] else wrong)) / share[cb[j[k]]])
        else:
            cls[k] = math.log(0.02) if large[k] else min(0.0, math.log(wrong / max(1e-9, 1 - share[q["rel"] * ca[i[k]]])))
    na, nb = int(ina.sum()), int(inb.sum())
    best = None
    for x in (0.02, 0.1, 0.3):
        one = time + cls + math.log(1 - x)
        met = same | (one >= 2 * math.log(x))
        ln = one[met].sum() + (na + nb - 2 * met.sum()) * math.log(x)
        if best is None or ln > best[0]:
            best = (ln, cls[met].sum(), int(met.sum()))
    ln, cls, met = best
    return {"ln": ln, "cls": cls, "need": math.log(3 * max(1, q["trials"]) / 0.05), "met": met, "of": max(na, nb)}


def alias(q):
    code, t, r = np.array(q["code"]), np.array(q["tMs"], float), np.array(q["resid"], float)
    run, w, n = np.array(q["run"]), np.array(q["w"], float), len(q["code"])
    x = np.array(q["x"], float).reshape(n, q["q"])
    corr, cu = np.array(q["correction"]), np.array(q["correctionU"])
    hi, lo = corr.argmax(), corr.argmin()
    a = np.ptp(corr) / 2
    if (2 * a) ** 2 <= 9 * (cu[hi] ** 2 + cu[lo] ** 2):
        return {"ratio": 0.0, "hiddenV": 0.0, "sizeV": 0.0}
    s, c = (t - q["tRef"]) / q["half"], (code - q["c0"]) / np.abs(code - q["c0"]).max()
    plain = [s**j * f for deg, f in ((q["offsetDegree"], 1), (q["gainDegree"], c)) for j in (1, 2) if j > deg]
    starts = sorted(s[run == k].min() for k in set(run[run >= 0]))[1:]
    kink = [np.maximum(0, s - k) / (1 - k) * f for k in (starts if len(starts) <= 7 else []) for f in (1, c)]
    e = np.array(plain + kink).T
    # Every bend after a weighted regression on one level per code and the model's columns.
    names = np.unique(code)
    base = np.hstack([(code[:, None] == names).astype(float), x / np.abs(x).max(0)])
    rw = np.sqrt(w)[:, None]
    fit = np.linalg.lstsq(base * rw, e * rw, rcond=None)[0]
    left = (e - base @ fit) * rw
    rr = r * rw[:, 0]
    v = rr @ rr / q["df"]
    out, lns = [], []
    grid = (0, 0.25, 0.5, 0.75, 1)
    for f in grid if plain else (0,):
        for g in grid if kink else (0,):
            d = np.diag(np.r_[np.full(len(plain), f * a), np.full(len(kink), g * a)] ** 2)
            k = v * np.eye(n) + left @ d @ left.T
            ki = np.linalg.inv(k)
            out.append(d - d @ left.T @ ki @ left @ d)
            lns.append(-0.5 * np.linalg.slogdet(k / v)[1] - 0.5 * rr @ ki @ rr)
    p = np.exp(np.array(lns) - max(lns))
    mom = np.tensordot(p / p.sum(), np.array(out), 1)
    z = fit[np.searchsorted(names, q["codes"])]
    f = (np.array(q["codes"]) - q["codes"][0]) / (q["codes"][-1] - q["codes"][0])
    z = z - np.outer(1 - f, z[0]) - np.outer(f, z[-1])
    hidden = np.einsum("ij,jk,ik->i", z, mom, z)[1:-1]
    bars = np.array(q["barsV"])[1:-1]
    return {"ratio": math.sqrt(hidden.sum() / (bars**2).sum()), "hiddenV": math.sqrt(hidden.mean()), "sizeV": a}


JOBS = {"evidence": evidence, "alias": alias}

if __name__ == "__main__":
    with open(sys.argv[1], encoding="utf8") as f:
        jobs = json.load(f)
    out = {k: [JOBS[k](q) for q in v] for k, v in jobs.items()}
    with open(sys.argv[2], "w", encoding="utf8") as f:
        json.dump(out, f, default=float)
