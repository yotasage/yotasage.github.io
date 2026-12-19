"""Step K7 of docs/inl-dnl/backlog-sweep.md: an independent numpy/scipy reference for the Allan deviation's bounds
(BL286: the steps stage's clipping, gaps, noise type by the lag-1 autocorrelation, NIST SP 1065 Table 5's degrees of
freedom, scipy's chi2.ppf), the weighted polynomial INL with its order (BL287: numpy lstsq, scipy's f.ppf, AICc) and
up against down (BL271: numpy fits per run, scipy's t.ppf). python ref_k7.py in.json out.json; check-k7.mjs compares.
"""
import json
import math
import sys

import numpy as np
from scipy import stats


def med_sigma(a):
    m = float(np.median(a))
    return m, 1.4826 * float(np.median(np.abs(a - m)))


def clip_keep(y, clip):
    m1, s1 = med_sigma(y)
    first = y[np.abs(y - m1) <= clip * s1]
    m2, s2 = med_sigma(first) if len(first) else (m1, s1)
    return np.abs(y - m2) <= clip * s2


def noise_alpha(avg):
    if len(avg) < 32:
        return None
    a = np.array(avg, dtype=float)
    d = 0
    while True:
        mu = a.mean()
        dev = a - mu
        den = float(np.sum(dev * dev))
        r1 = float(np.sum(dev[:-1] * dev[1:])) / den if den > 0 else 0.0
        delta = r1 / (1 + r1)
        if delta < 0.25 or d >= 2 or len(a) < 4:
            return int(max(-2, min(2, -round_half_away(2 * delta) - 2 * d)))
        a = np.diff(a)
        d += 1


def round_half_away(v):
    # JavaScript's Math.round: halves go up (towards +infinity).
    return math.floor(v + 0.5)


def edf_sp1065(N, m, alpha):
    if alpha == 2:
        e = (N + 1) * (N - 2 * m) / (2 * (N - m))
    elif alpha == 1:
        e = math.exp(math.sqrt(math.log((N - 1) / (2 * m)) * math.log((2 * m + 1) * (N - 1) / 4)))
    elif alpha == 0:
        e = (3 * (N - 1) / (2 * m) - 2 * (N - 2) / N) * (4 * m * m / (4 * m * m + 5))
    elif alpha == -1:
        e = 2 * (N - 2) ** 2 / (2.3 * N - 4.9) if m == 1 else 5 * N * N / (4 * m * (N + 3 * m))
    else:
        e = (N - 2) / (m * (N - 3) ** 2) * ((N - 1) ** 2 - 3 * m * (N - 1) + 4 * m * m)
    return e if e > 0 else float("nan")


def allan_series(sr):
    y = np.asarray(sr["y"], dtype=float)
    n = len(y)
    keep = clip_keep(y, sr["clipSigma"]) if sr["clip"] else np.ones(n, dtype=bool)
    beyond = int(np.sum(~clip_keep(y, sr["clipSigma"])))
    if sr["clip"] and beyond == 0:
        keep = np.ones(n, dtype=bool)
    yk = y[keep]
    mean = yk.mean()
    sigma = float(np.std(yk, ddof=1))
    out = {"sigma": sigma, "beyond": beyond, "adev": [], "bmSe": [], "alpha": [], "edf": [], "lo": [], "hi": []}
    last = 0
    tail = (1 - sr["level"]) / 2
    for m in sr["m"]:
        # Windows of 2m readings with no reading left out: the Allan terms.
        ok = np.convolve((~keep).astype(float), np.ones(2 * m), mode="valid") == 0
        dev = np.where(keep, y - mean, 0.0)
        a = np.convolve(dev, np.ones(m) / m, mode="valid")
        dl = (a[m:] - a[:-m])[ok]
        terms = len(dl)
        adev = math.sqrt(float(np.mean(dl * dl)) / 2) if terms else float("nan")
        out["adev"].append(adev)
        b = n // m
        blocks = y[: b * m].reshape(b, m)
        good = keep[: b * m].reshape(b, m).all(axis=1)
        bm = blocks[good].mean(axis=1)
        out["bmSe"].append(float(np.std(bm, ddof=1)) / math.sqrt(len(bm)) if len(bm) >= 2 else float("nan"))
        al = noise_alpha(bm)
        if al is not None:
            last = al
        out["alpha"].append(last)
        e = edf_sp1065(terms + 2 * m, m, last)
        out["edf"].append(e)
        out["lo"].append(adev * math.sqrt(e / stats.chi2.ppf(1 - tail, e)))
        out["hi"].append(adev * math.sqrt(e / stats.chi2.ppf(tail, e)))
    return out


def poly_case(pc):
    codes = np.asarray(pc["codes"], dtype=float)
    y = np.asarray(pc["inl"], dtype=float)
    u = np.asarray(pc["u"], dtype=float)
    centre = (codes.min() + codes.max()) / 2
    half = (codes.max() - codes.min()) / 2 or 1.0
    use = np.isfinite(u) & (u > 0) & np.isfinite(y)
    x = ((codes - centre) / half)[use]
    y = y[use]
    w = 1 / u[use] ** 2
    n = len(y)
    end = pc["endpoints"]
    degs = []
    for d in range(1, pc["maxDegree"] + 1):
        p = d - 1 if end else d + 1
        if n < p + 2:
            break
        if p > 0:
            V = np.vander(x, p, increasing=True)
            if end:
                V = V * (x * x - 1)[:, None]
            c = np.linalg.lstsq(V * np.sqrt(w)[:, None], y * np.sqrt(w), rcond=None)[0]
            coef = np.zeros(d + 1)
            if end:
                coef[2:] += c
                coef[: len(c)] -= c
            else:
                coef[: len(c)] = c
        else:
            coef = np.zeros(d + 1)
        fit = np.polynomial.polynomial.polyval(x, coef)
        chi2 = float(np.sum(w * (y - fit) ** 2))
        dof = n - p
        f = (degs[-1]["chi2"] - chi2) / (chi2 / dof) if degs else float("nan")
        k = p + 1
        aicc = n * math.log(chi2 / n) + 2 * k + 2 * k * (k + 1) / (n - k - 1)
        degs.append({"degree": d, "chi2": chi2, "dof": dof, "f": f, "fCrit": float(stats.f.ppf(0.95, 1, dof)) if degs else float("nan"), "aicc": aicc, "coef": coef.tolist()})
    if pc["select"] == "aic":
        pick = int(np.argmin([g["aicc"] for g in degs]))
    else:
        pick = len(degs) - 1
        while pick > 0 and not degs[pick]["f"] > degs[pick]["fCrit"]:
            pick -= 1
    return {"degree": degs[pick]["degree"], "degrees": degs}


def updown_case(uc):
    codes = np.asarray(uc["codes"], dtype=float)
    P = np.asarray(uc["levels"], dtype=float)
    inl = np.asarray(uc["inl"], dtype=float)
    lsb = uc["lsb"]
    pbar = float(np.mean(P))
    rows, offs = {1: [], -1: []}, {1: [], -1: []}
    for r in uc["runs"]:
        v = np.array([r["values"].get(str(int(c)), float("nan")) for c in codes])
        ok = np.isfinite(v)
        k = int(ok.sum())
        mp, mv = P[ok].mean(), v[ok].mean()
        spp = float(np.sum((P[ok] - mp) ** 2))
        b = float(np.sum((P[ok] - mp) * (v[ok] - mv))) / spp if spp > 0 else 1.0
        if not (k >= 3 and spp > 0 and b > 0):
            b = 1.0
        a = mv - b * mp
        row = inl + ((v - a) / b - P) / lsb
        rows[r["dir"]].append(row)
        offs[r["dir"]].append(a + (b - 1) * pbar)
    allo = offs[1] + offs[-1]
    obar = float(np.mean(allo))
    if uc["keepOffset"]:
        for d in (1, -1):
            rows[d] = [row + (o - obar) / lsb for row, o in zip(rows[d], offs[d])]
    U, D = np.array(rows[1]), np.array(rows[-1])
    mu, md = np.nanmean(U, axis=0), np.nanmean(D, axis=0)
    nu, nd = np.sum(np.isfinite(U), axis=0), np.sum(np.isfinite(D), axis=0)
    su = np.nanstd(U, axis=0, ddof=1) / np.sqrt(nu)
    sd = np.nanstd(D, axis=0, ddof=1) / np.sqrt(nd)
    vu, vd = su ** 2, sd ** 2
    df = (vu + vd) ** 2 / (vu ** 2 / (nu - 1) + vd ** 2 / (nd - 1))
    ou, od = np.array(offs[1]), np.array(offs[-1])
    seu, sed = np.std(ou, ddof=1) / math.sqrt(len(ou)), np.std(od, ddof=1) / math.sqrt(len(od))
    odf = (seu ** 2 + sed ** 2) ** 2 / (seu ** 4 / (len(ou) - 1) + sed ** 4 / (len(od) - 1))
    return {
        "upMean": mu.tolist(), "downMean": md.tolist(), "diff": (mu - md).tolist(), "diffU": np.sqrt(vu + vd).tolist(),
        "diffK": stats.t.ppf(0.975, df).tolist(),
        "offset": [float(ou.mean() - od.mean()), math.sqrt(seu ** 2 + sed ** 2), float(stats.t.ppf(0.975, odf))],
    }


def main():
    data = json.load(open(sys.argv[1], encoding="utf-8"))
    out = {
        "series": [allan_series(s) for s in data.get("series", [])],
        "poly": [poly_case(p) for p in data.get("poly", [])],
        "updown": [updown_case(u) for u in data.get("updown", [])],
        "chi2": [float(stats.chi2.ppf(p, df)) for p, df in data.get("chi2", [])],
    }
    json.dump(out, open(sys.argv[2], "w", encoding="utf-8"))


if __name__ == "__main__":
    main()
