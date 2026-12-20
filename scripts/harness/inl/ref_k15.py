"""K15 (BL264, BL273): an independent numpy reference for the units and the datasheet limits of the INL & DNL
analyser. Input: per case a linearity table's lines (each line's LSB, DNL, INL and their u and k), its full scale, the
step codes and level codes, the bars (95 or u) and a list of limit specs. Output: the DNL, INL and bars of every line in
V and % FS, the INL in % FS against the core's own `inlPctFs`, and each limit spec's per-code pass/fail.
Usage: python ref_k15.py in.json out.json"""
import json
import sys

import numpy as np


def scale(unit, lsb, fs):
    q = abs(lsb)
    return {"lsb": 1.0, "v": q, "pctfs": 100.0 * q / abs(fs)}[unit]


def to_lsb(v, unit, lsb, fs):
    q = abs(lsb)
    if unit is None:
        return v
    return v / q if unit == "v" else v * abs(fs) / (100.0 * q)


def limit_at(spec, kind, code):
    form = spec.get(kind + "Form") or {}
    rows = form.get("rows") or []
    base = spec.get(kind)
    if rows and form.get("curve"):
        xs = np.array(sorted(r["from"] for r in rows), dtype=float)
        ys = np.array([r["v"] for r in sorted(rows, key=lambda r: r["from"])], dtype=float)
        if xs[0] <= code <= xs[-1]:
            return float(np.interp(code, xs, ys))
        return base
    for r in rows:
        if r["from"] <= code <= r["to"]:
            return r["v"]
    return base


def check(case, spec):
    ch = case["lines"][case["chosen"]]
    lsb, fs = ch["lsb"], case["fs"]
    alone = spec.get("check") == "value"
    out = {"inl": [], "dnl": []}
    step_of = {c: j for j, c in enumerate(case["stepCodes"])}
    for i, code in enumerate(case["codes"]):
        for kind, j in (("inl", i), ("dnl", step_of.get(code))):
            if j is None:
                out[kind].append(None)
                continue
            lim = limit_at(spec, kind, code)
            v = ch[kind][j]
            if lim is None or v is None:
                out[kind].append(None)
                continue
            lim = to_lsb(lim, (spec.get(kind + "Form") or {}).get("unit"), lsb, fs)
            if not (lim > 0):
                out[kind].append(None)
                continue
            bar = 0.0 if alone else ch[kind + "K"][j] * ch[kind + "U"][j]
            out[kind].append("pass" if abs(v) + bar <= lim else "fail")
    return out


def main():
    data = json.load(open(sys.argv[1], encoding="utf-8"))
    res = []
    for case in data:
        fs = case["fs"]
        units = {}
        for name, L in case["lines"].items():
            for u in ("v", "pctfs"):
                k = scale(u, L["lsb"], fs)
                bar = lambda f: (np.array(L[f + "K"], dtype=float) * np.array(L[f + "U"], dtype=float) if case["bars"] == "95" else np.array(L[f + "U"], dtype=float)) * k
                units[f"{name} {u}"] = {
                    "dnl": (np.array(L["dnl"], dtype=float) * k).tolist(), "dnlBar": bar("dnl").tolist(),
                    "inl": (np.array(L["inl"], dtype=float) * k).tolist(), "inlBar": bar("inl").tolist(),
                }
            units[f"{name} core pctfs"] = (np.array(L["inl"], dtype=float) * 100.0 * abs(L["lsb"]) / abs(fs)).tolist()
        res.append({"units": units, "checks": [check(case, s) for s in case["limits"]]})
    json.dump(res, open(sys.argv[2], "w", encoding="utf-8"))


if __name__ == "__main__":
    main()
