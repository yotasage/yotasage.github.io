"""Independent reference for the INL & DNL analyser's linearity stage (step L4a of docs/inl-dnl/milestones.md).

Written from the definitions in docs/inl-dnl/research-methods.md §2 (lines, LSB, DNL, INL, RMS DNL, offset and gain
error) and §4 with D8 and D9 of decisions.md (pooling and uncertainties), not from lib/inl/linearity.ts. It reads the
per-visit table the harness writes (JSON) and writes its numbers (JSON) for check-linearity.mjs to compare.

    python ref.py <in.json> <out.json>

Input: {"records": [{"code", "visit", "run", "n", "mean", "se"}], "runs": [{"dominant": bool}], "combine":
"pooled"|"normalised", "weights": "readings"|"visits", "codeStep": int, "ideal": null | {"bits", "fullScaleV",
"divisor": "codes"|"codes-1", "zeroV", "sign"}}. One table per file.
"""
import json
import math
import sys

import numpy as np


def visit_df(n):
    b = math.ceil(math.sqrt(n))
    m = n // b
    return m - 1 if m >= 2 else max(1, n - 1)


def pool(obs, weights):
    """D8: weighted mean of the visit means; within SE from the visits' SEs; between SE from their spread."""
    n = np.array([o["n"] for o in obs], dtype=float)
    x = np.array([o["mean"] for o in obs], dtype=float)
    se = np.array([o["se"] for o in obs], dtype=float)
    w = n if weights == "readings" else np.ones_like(n)
    W = w.sum()
    xbar = (w * x).sum() / W
    se_w = math.sqrt(((w * se) ** 2).sum()) / W
    v = len(obs)
    se_b = math.sqrt(v / (v - 1) * ((w * (x - xbar)) ** 2).sum()) / W if v >= 2 else float("nan")
    u = se_b if (v >= 3 and se_b > se_w) else se_w
    return xbar, u, se_w


def select(records, include, fits=None):
    """Each (visit, code) once, taken from the first record whose run is included."""
    by_code, seen = {}, set()
    for r in records:
        if not include(r["run"]):
            continue
        key = (r["visit"], r["code"])
        if key in seen:
            continue
        seen.add(key)
        o = dict(r)
        if fits is not None and r["run"] >= 0 and fits.get(r["run"]) is not None:
            a, b = fits[r["run"]]
            o["mean"] = (r["mean"] - a) / b
            o["se"] = r["se"] / abs(b)
        by_code.setdefault(r["code"], []).append(o)
    return by_code


def levels_of(by_code, weights):
    codes = sorted(by_code)
    vals = [pool(by_code[c], weights) for c in codes]
    return np.array(codes, dtype=float), np.array([v[0] for v in vals]), np.array([v[1] for v in vals]), np.array([v[2] for v in vals])


def line_numbers(c, V, u, q, a, inl_cov_rows, fs):
    """DNL per step (spread over the codes a step spans), INL, their uncertainties, RMS DNL weighted per code."""
    span = np.diff(c)
    dnl = np.diff(V) / (span * q) - 1
    dnl_u = np.sqrt(u[1:] ** 2 + u[:-1] ** 2) / (span * abs(q))
    inl = (V - (a + c * q)) / q
    # INL[k] = (row_k · V) / Q with row_k = e_k − (the line's weights on the levels): variance Σ row² u².
    inl_u = np.sqrt(np.maximum(0.0, (inl_cov_rows ** 2) @ (u ** 2))) / abs(q)
    rms = math.sqrt((span * dnl ** 2).sum() / span.sum())
    return {"lsb": q, "offsetV": a, "dnl": dnl.tolist(), "dnlU": dnl_u.tolist(), "inl": inl.tolist(), "inlU": inl_u.tolist(),
            "inlPctFs": (100 * inl * abs(q) / fs).tolist(), "rmsDnl": rms}


def table(c, V, u, ideal):
    L = len(c)
    eye = np.eye(L)
    fs = abs(ideal["fullScaleV"]) if ideal else abs(V[-1] - V[0])
    out = {"codes": c.tolist(), "value": V.tolist(), "u": u.tolist()}
    # Terminal based: L_T[k] = V[0] + (c_k − c_0)·Q_T, the line's weights on V[0] and V[last].
    qT = (V[-1] - V[0]) / (c[-1] - c[0])
    f = (c - c[0]) / (c[-1] - c[0])
    rowsT = eye.copy()
    rowsT[:, 0] -= 1 - f
    rowsT[:, -1] -= f
    out["terminal"] = line_numbers(c, V, u, qT, V[0] - c[0] * qT, rowsT, fs)
    # Independently based: least squares; the line is H·V with the hat matrix H of the design [1, c].
    X = np.column_stack([np.ones(L), c])
    coef, *_ = np.linalg.lstsq(X, V, rcond=None)
    H = X @ np.linalg.inv(X.T @ X) @ X.T
    out["best"] = line_numbers(c, V, u, coef[1], coef[0], eye - H, fs)
    if ideal:
        m = 2 ** ideal["bits"]
        sign = ideal["sign"] if ideal.get("sign") else (1 if qT >= 0 else -1)
        q0 = sign * abs(ideal["fullScaleV"]) / (m if ideal["divisor"] == "codes" else m - 1)
        out["ideal"] = line_numbers(c, V, u, q0, ideal["zeroV"], eye, fs)
        off = V[0] - (ideal["zeroV"] + c[0] * q0)
        gain = sign * ((V[-1] - V[0]) - (c[-1] - c[0]) * q0)
        out["idealErrors"] = {"offsetV": off, "offsetLsb": off / abs(q0), "gainV": gain, "gainLsb": gain / abs(q0), "gainPctFs": 100 * gain / fs}
    return out


def main():
    data = json.load(open(sys.argv[1], encoding="utf-8"))
    recs, runs = data["records"], data["runs"]
    include = lambda r: r < 0 or runs[r]["dominant"]
    c, V, u, _ = levels_of(select(recs, include), data["weights"])
    if data["combine"] == "normalised":
        pooled = dict(zip(c.tolist(), V.tolist()))
        fits = {}
        for run in range(len(runs)):
            rc, rV, _, _ = levels_of(select(recs, lambda r, run=run: r == run), data["weights"])
            common = [(pooled[k], v) for k, v in zip(rc.tolist(), rV.tolist()) if k in pooled]
            if len(common) >= 3:
                x = np.array([p[0] for p in common])
                y = np.array([p[1] for p in common])
                # Least squares y = a + b·x in centred form (np.polyfit rounds differently by ~1e-16, which the
                # µV spread of normalised visit means about 6 V levels magnifies to ~1e-9).
                dx = x - x.mean()
                b = (dx * (y - y.mean())).sum() / (dx * dx).sum()
                a = y.mean() - b * x.mean()
                fits[run] = (a, b)
        c, V, u, _ = levels_of(select(recs, include, fits), data["weights"])
    json.dump(table(c, V, u, data.get("ideal")), open(sys.argv[2], "w", encoding="utf-8"))


if __name__ == "__main__":
    main()
