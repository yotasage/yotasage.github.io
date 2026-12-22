"""K27a (BL581): a typed time correction worked out here from the raw stamps, by numpy alone.

    python ref_k27a.py <in.json> <out.json>

In: per log `t` (the stamps, ms), `v` (the readings), `factor`, `offsetMs` and the `visits` found (start, end, settled
range, code). Out: the corrected first and last reading, each visit's start, end and drift rate (V/s, least squares over
its settled readings) and the drift model of the visit means against corrected hours (ref.py's design matrix).
"""
import json
import sys

import numpy as np

from ref import drift_fit

data = json.load(open(sys.argv[1], encoding="utf-8"))
out = []
for g in data["logs"]:
    t = np.asarray(g["t"], dtype=np.longdouble)
    v = np.asarray(g["v"], dtype=float)
    tc = t[0] + (t - t[0]) * np.longdouble(repr(g["factor"])) + g["offsetMs"]
    vis = []
    for a, b, s, e, _ in g["visits"]:
        x = np.asarray((tc[s:e] - tc[s]) / 1000, dtype=float)
        vis.append([float(tc[a]), float(tc[b - 1]), float(np.polyfit(x - x.mean(), v[s:e], 1)[0])])
    d = g["drift"]
    mid = [(vis[i][0] + vis[i][1]) / 2 for i in d["visit"]]
    fit = drift_fit({**d, "tMs": mid})
    hours = d["half"] / 3.6e6
    out.append({"first": float(tc[0]), "last": float(tc[-1]), "visits": vis, "coef": fit["coef"], "perHour": [c / hours ** (j + 1) for j, c in enumerate(fit["coef"][: d["dO"]])]})
json.dump({"logs": out}, open(sys.argv[2], "w", encoding="utf-8"))
