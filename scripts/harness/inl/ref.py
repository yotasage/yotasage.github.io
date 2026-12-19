"""Independent reference for the INL & DNL analyser's linearity stage and bit weights (steps L4a and L4b of
docs/inl-dnl/milestones.md).

Written from the definitions in docs/inl-dnl/research-methods.md §2 (lines, LSB, DNL, INL, RMS DNL, offset and gain
error), §4 and §6 (bit weights) with D8, D9 and D23 of decisions.md (pooling, combining runs, the run-to-run terms of
the error bars), not from lib/inl/linearity.ts or bitweights.ts: full matrices where the engine uses O(L) sums, numpy's
least squares for the bit weights, scipy's Student t for the coverage factors. It reads the per-visit table the harness
writes (JSON) and writes its numbers (JSON) for check-linearity.mjs to compare.

    python ref.py <in.json> <out.json>
    python ref.py arch <in.json> <out.json>

The second form (step L13a, check-arch.mjs) checks the architecture view: polynomial INL by numpy's least squares on
the Vandermonde matrix of x = (code − centre)/half, and per reading series the overlapping Allan deviation from moving
means (np.convolve) and the batch-means standard error from reshaped blocks, straight from their definitions (not the
engine's cumulative sums). Input: {"poly": [{"codes", "inl"}], "series": [{"y", "m"}]}.

    python ref.py drift <in.json> <out.json>

The third form (step L12a, check-drift.mjs) fits the joint drift model level = L(code) + o(t) + g(t)·(code − c0) with
the codes as dummy columns of one full design matrix (numpy least squares and an explicit inverse, not the engine's
per-code centring and Cholesky): equal weights for PRESS (hat matrix diagonal) and τ², then weights 1/(se² + τ²).
Input: {"tables": [{"code", "tMs", "mean", "se", "dO", "dG", "c0", "tRef", "half"}]}.

    python ref.py adc <in.json> <out.json>

The fourth form (step L11a, check-adc.mjs) is the code density test of IEEE 1241: transition levels from the counts by
eq. 20 (ramp: T[k] = C + A·Hc[k − 1], A = 1/H_ideal with the end bins left out) and eq. 27 (sine: T[k] = C − A·cos(π·
Hc[k − 1]/S)), A and C put T[1] at 0.5 and T[M − 1] at M − 1.5; DNL and INL on the line through the end transitions and
on numpy's least-squares line; and the INL's standard uncertainty from the full multinomial covariance of the counts
(dense Jacobian J of T with respect to the counts, Σ_T = J·(diag(p) − p·pᵀ)·n·Jᵀ, residual operator R = I − H, diag of
R·Σ_T·Rᵀ), not the engine's running sums. Input: {"cases": [{"name", "kind": "ramp"|"sine", "counts": [int]}]}.

Input: {"records": [{"code", "visit", "run", "n", "mean", "se"}], "runs": [{"dominant": bool}], "combine":
"pooled"|"normalised", "weights": "readings"|"visits", "codeStep": int, "ideal": null | {"bits", "fullScaleV",
"divisor": "codes"|"codes-1", "zeroV", "sign"}, "bitweights": null | {"bits": int|null, "thermometerMsbs": int},
"model": null | {"dO", "dG", "c0", "tRef", "half", "cov": [p·p], "df"}, "bitModel": null | {"bits", "thermometerMsbs"}}. One
table per file.

The run model (step K6c, BL247 and BL244; notes-K6a.md), with two or more runs: each run's levels after its own line
(the shape observations) deviate from the mean over the runs holding a code; per run numpy's least squares of the
deviations on the bit design (the columns the shared codes can tell apart, by matrix rank) gives β_r, Σβ their sample
covariance (R − 1 df) and ψ the residuals' Σe² over (N − R·p)(R − 1)/R; W the dense groups × codes matrix of each run's
(or off-run visit's) share of a pooled level, η per entry ψ or the group's own within variance when larger. For any
rows C (terminal, I − H, a bit weight's error against the terminal line):
Var = Σ_g diag((C·diag(W_g)·X)·Σβ·(C·diag(W_g)·X)ᵀ) + (C²)·(Σ_g W_g²·η_g), with t(R − 1) when the first part is the
larger, else Welch–Satterthwaite. These replace the measured lines' INL bars ("…D23" keep D23's); DNL keeps D23's
variance. The pooled − normalised term d joins both: (k·u)² = (t·√a)² + (1.96·d)². With
the drift model (its "dO", "dG"), Legendre columns of degree 2 … max(dO, dG + 1) in the scaled code join the design.

With "model" (step K6b, BL291; the records are a drift model's corrected visits and carry their "tMs"), the model's
coefficient uncertainty joins every bar: each code's mean model row a_k over its pooled visits (weighted as the levels),
M = A·Cov·Aᵀ in full, and per line diag(R·M·Rᵀ) with R the line's residual rows (terminal, I − H, identity for the
ideal line and the levels, the first difference for DNL), with the model's df in Welch–Satterthwaite.
"""
import json
import math
import sys

import numpy as np
from scipy.stats import t as student_t


def visit_df(n):
    b = math.ceil(math.sqrt(n))
    m = n // b
    return m - 1 if m >= 4 else max(1, n - 1)  # batch means from four batches up, else sigma/sqrt(n)


def k95(df):
    return 1.959963984540054 if not math.isfinite(df) or df >= 1e9 else float(student_t.ppf(0.975, max(1.0, df)))


def ws(var, den):
    """Welch–Satterthwaite: var² / Σ(var_i²/df_i)."""
    return var * var / den if den > 0 else math.inf


def moments(obs, weights):
    """D8 and D23 for one code: weighted mean, within SE and its Welch–Satterthwaite df, Σw²/(Σw)², and the equal-weight
    run-to-run variance per visit by the method of moments (sample variance of the visit means less their mean SE²)."""
    n = np.array([o["n"] for o in obs], dtype=float)
    x = np.array([o["mean"] for o in obs], dtype=float)
    se = np.array([o["se"] for o in obs], dtype=float)
    w = n if weights == "readings" else np.ones_like(n)
    W = w.sum()
    ci = (w * se) ** 2
    dfs = np.array([visit_df(int(k)) for k in n], dtype=float)
    v = len(obs)
    return {
        "value": (w * x).sum() / W, "seW": math.sqrt(ci.sum()) / W,
        "dfW": ci.sum() ** 2 / (ci ** 2 / dfs).sum() if (ci ** 2).sum() > 0 else dfs.sum(),
        "g": (w ** 2).sum() / W ** 2, "v": v, "own": x.var(ddof=1) - (se ** 2).mean() if v >= 2 else math.nan,
    }


def pooled(items):
    """Run-to-run variance pooled over items with two or more observations: Σ(v−1)·own / Σ(v−1), at least 0."""
    num = sum((s["v"] - 1) * s["own"] for s in items if s["v"] >= 2)
    den = sum(s["v"] - 1 for s in items if s["v"] >= 2)
    return (max(0.0, num / den), den) if den > 0 else (0.0, 0)


def run_term(v, own, pool):
    """The item's own estimate when it is at least the pooled one, else the pooled one, else none."""
    if v >= 2 and not own < pool[0]:
        return max(0.0, own), v - 1, "between"
    if pool[1] > 0:
        return pool[0], pool[1], "pooled"
    return 0.0, math.inf, "within"


def select(records, include, fits=None):
    """Each (visit, code) once, taken from the first record whose run is included; `fits` maps a run onto the pooled levels."""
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


def levels(by_x, by_z, weights):
    """Levels with u (run-to-run on the combined values) and the shape parts (on the values after each run's line)."""
    codes = sorted(by_x)
    mx = [moments(by_x[c], weights) for c in codes]
    mz = [moments(by_z[c], weights) for c in codes]
    px, pz = pooled(mx), pooled(mz)
    out = []
    for c, x, z in zip(codes, mx, mz):
        tx, dfx, fx = run_term(x["v"], x["own"], px)
        tz, dfz, fz = run_term(z["v"], z["own"], pz)
        rx, rz = tx * x["g"], tz * z["g"]
        u2 = x["seW"] ** 2 + rx
        den = x["seW"] ** 4 / x["dfW"] + (rx * rx / dfx if rx > 0 and math.isfinite(dfx) else 0)
        out.append({
            "code": c, "value": x["value"], "u": math.sqrt(u2), "df": ws(u2, den), "seW": x["seW"],
            "w": z["seW"] ** 2, "wDf": z["dfW"], "o": rz if fz == "between" else 0.0, "oDf": dfz, "p": rz if fz == "pooled" else 0.0, "g": z["g"],
        })
    return out, pz[1]


def carry_order(code, step):
    k = code / step
    if k != int(k) or k <= 0:
        return -1
    k, j = int(k), 0
    while k % 2 == 0 and j < 52:
        k //= 2
        j += 1
    return j


def step_terms(codes, run_levels, lv_by_code, code_step):
    """Per step between neighbouring codes: the runs' own steps after their fits; the largest of its own estimate, the
    carry order's pooled one (df: the most runs holding one of its steps, less one) and the second smallest of the
    orders' estimates (df: Σ of the orders')."""
    items = {}
    for a, b in zip(codes[:-1], codes[1:]):
        d, m = [], 0.0
        for rl in run_levels:
            if a in rl and b in rl:
                d.append(rl[b][0] - rl[a][0])
                m += rl[a][1] + rl[b][1]
        v = len(d)
        own = np.var(d, ddof=1) - m / v if v >= 2 else math.nan
        items[(a, b)] = {"v": v, "own": own, "order": carry_order(max(abs(a), abs(b)), max(1, abs(code_step)))}
    groups, gdf = {}, 0
    for o in set(s["order"] for s in items.values()):
        mine = [s for s in items.values() if s["order"] == o]
        t2, df = pooled(mine)
        df = max(s["v"] - 1 for s in mine) if df > 0 else 0
        groups[o] = (t2, df)
        gdf += df
    overall = (pooled(list(items.values()))[0], gdf)
    est = sorted(g[0] for g in groups.values() if g[1] > 0)
    floor = (est[min(1, len(est) - 1)], gdf) if est else overall
    out = {}
    for (a, b), s in items.items():
        if s["v"] < 1 or overall[1] == 0:
            continue
        grp = groups[s["order"]]
        t2, df, _ = run_term(s["v"], s["own"], grp if grp[1] > 0 and grp[0] >= floor[0] else floor)
        out[(a, b)] = (t2 * (lv_by_code[a]["g"] + lv_by_code[b]["g"]) / 2, df)
    return out


def den_with(v, den, m, df):
    """K6b: Σ v²/df once the model's variance m (df) joins v, never below what keeps v's own df (the 95 % interval never
    narrows by adding the term)."""
    v, den, m = np.atleast_1d(np.asarray(v, float)), np.atleast_1d(np.asarray(den, float)), np.atleast_1d(np.asarray(m, float))
    plain = den + m ** 2 / df
    keep = np.where((v > 0) & (den > 0), den * (v + m) ** 2 / np.where(v > 0, v, 1) ** 2, plain)
    return np.where(m > 0, np.maximum(plain, keep), den)


def run_model(by_z, weights, bit_model, smooth=0):
    """K6c: the run model of the shape observations (see the module's text), or None below two fitted runs; `smooth`
    adds Legendre columns of degree 2 … smooth in the code scaled to −1 … 1 (the drift-corrected path, BL584)."""
    codes = sorted(by_z)
    L = len(codes)
    if L < 2 or any(c < 0 or c != int(c) for c in codes):
        return None
    bits = (bit_model or {}).get("bits") or max(1, math.ceil(math.log2(max(codes) + 1)))
    if max(codes) >= 2 ** bits:
        return None
    s = max(0, min(int((bit_model or {}).get("thermometerMsbs", 0)), 8, bits))
    B = bits - s
    ca = np.array(codes, dtype=int)
    Xf = np.column_stack([np.ones(L)] + [((ca >> i) & 1).astype(float) for i in range(B)] + [(ca // 2 ** B >= j).astype(float) for j in range(1, 2 ** s)])
    keys, cells = [], {}
    for k, c in enumerate(codes):
        for o in by_z[c]:
            g = o["run"] if o["run"] >= 0 else -1 - o["visit"]
            if g not in cells:
                cells[g] = {}
                keys.append(g)
            w = o["n"] if weights == "readings" else 1.0
            e = cells[g].setdefault(k, [0.0, 0.0, 0.0, 0.0, 0.0])
            ci = (w * o["se"]) ** 2
            e[0] += w
            e[1] += w * o["mean"]
            e[2] += ci
            e[3] += ci * ci / visit_df(int(o["n"]))
            e[4] += visit_df(int(o["n"]))
    G = len(keys)
    Wn = np.zeros((G, L))
    Z = np.full((G, L), np.nan)
    S2 = np.zeros((G, L))
    DF = np.zeros((G, L))
    for gi, g in enumerate(keys):
        for k, e in cells[g].items():
            Wn[gi, k] = e[0]
            Z[gi, k] = e[1] / e[0]
            S2[gi, k] = e[2] / e[0] ** 2
            DF[gi, k] = e[2] ** 2 / e[3] if e[3] > 0 else e[4]
    W = Wn / Wn.sum(axis=0)
    real = np.array([g >= 0 for g in keys])
    held = ~np.isnan(Z) & real[:, None]
    holds = held.sum(axis=0)
    zbar = np.where(holds > 0, np.nansum(np.where(held, Z, 0.0), axis=0) / np.maximum(holds, 1), 0.0)
    shared = held & (holds >= 2)[None, :]
    if not shared.any():
        return None
    Xbits = Xf
    if smooth >= 2:
        # Legendre columns over the codes two or more runs hold, held at ±1 beyond them.
        sc = ca[holds >= 2]
        lo, hi = sc.min(), sc.max()
        mid, half = ((lo + hi) / 2, (hi - lo) / 2) if hi > lo else (0.0, 1.0)
        u = np.clip((ca - mid) / half, -1, 1)
        Xf = np.column_stack([Xf] + [np.polynomial.legendre.legval(u, [0] * d + [1]) for d in range(2, smooth + 1)])
    rows = np.vstack([Xf[shared[gi]] for gi in range(G) if shared[gi].any()])
    kept = []
    for j in range(Xf.shape[1]):
        if np.linalg.matrix_rank(rows[:, kept + [j]]) == len(kept) + 1:
            kept.append(j)
    X = Xf[:, kept]
    p = len(kept)
    betas, ee, ne = [], 0.0, 0
    for gi in range(G):
        m = shared[gi]
        if not real[gi] or m.sum() < p or np.linalg.matrix_rank(X[m]) < p:
            continue
        d = Z[gi, m] - zbar[m]
        beta, *_ = np.linalg.lstsq(X[m], d, rcond=None)
        ee += ((d - X[m] @ beta) ** 2).sum()
        ne += int(m.sum())
        betas.append(beta)
    R = len(betas)
    if R < 2:
        return None
    Sig = np.cov(np.array(betas).T, ddof=1).reshape(p, p)
    df_res = (ne - R * p) * (R - 1) / R
    psi = ee / df_res if df_res > 0 else 0.0
    df_psi = df_res if df_res > 0 else 0.0
    present = Wn > 0
    use_psi = present & ((psi >= S2) | ~(S2 > 0))
    eta = np.where(use_psi, psi, S2) * present
    eta_df = np.where(use_psi, df_psi, DF)
    return {"W": W, "X": X, "Sig": Sig, "R": R, "psi": psi, "dfPsi": df_psi, "eta": eta, "etaDf": eta_df, "usePsi": use_psi, "present": present,
            "codes": codes, "bits": bits, "s": s, "B": B, "Xf": Xbits}


def rm_var(rm, C):
    """Rows C (n × L): the run model's variance per row and Σ var²/df of its terms (see the module's text)."""
    vs = np.zeros(C.shape[0])
    for gi in range(rm["W"].shape[0]):
        Ag = (C * rm["W"][gi][None, :]) @ rm["X"]
        vs += ((Ag @ rm["Sig"]) * Ag).sum(axis=1)
    vs = np.maximum(0.0, vs)
    T = (C[:, None, :] * rm["W"][None, :, :]) ** 2 * rm["eta"][None, :, :]
    vp = (T * rm["usePsi"][None]).sum(axis=(1, 2))
    tw = T * (~rm["usePsi"] & rm["present"])[None]
    vw = tw.sum(axis=(1, 2))
    dw = (tw ** 2 / np.where(rm["etaDf"] > 0, rm["etaDf"], 1)[None]).sum(axis=(1, 2))
    v = vs + vp + vw
    den = np.zeros_like(v)
    for i in range(len(v)):
        if not v[i] > 0:
            continue
        if vs[i] >= vp[i] + vw[i]:
            df = rm["R"] - 1
        else:
            dd = vs[i] ** 2 / (rm["R"] - 1) + (vp[i] ** 2 / rm["dfPsi"] if rm["dfPsi"] > 0 else 0) + dw[i]
            df = v[i] ** 2 / dd if dd > 0 else math.inf
        den[i] = v[i] ** 2 / df if math.isfinite(df) else 0.0
    return v, den


def line_numbers(c, V, q, a, rows, T, A, P, pool_df, dnl_var, dnl_den, fs, drift=None, model=None, rm=None):
    """DNL per step (spread over the codes a step spans), INL with INL[k] = (row_k · V)/Q, variance Σ row² · var and the
    Welch–Satterthwaite df from Σ row⁴ · a and (Σ row² · p)² / df_pool, RMS DNL weighted per code; `model` (M, df):
    the drift model's diag(rows·M·rowsᵀ) added (BL291)."""
    span = np.diff(c)
    dnl = np.diff(V) / (span * q) - 1
    inl = (V - (a + c * q)) / q
    R2 = rows ** 2
    var = R2 @ T
    pp = R2 @ P
    den = (R2 ** 2) @ A + (pp ** 2 / pool_df if pool_df and math.isfinite(pool_df) else 0)
    if rm is not None:
        var, den = rm
    if model is not None:
        mv = np.maximum(0.0, np.diag(rows @ model[0] @ rows.T))
        den = den_with(var, den, mv, model[1])
        var = var + mv
    inl_a = np.maximum(0.0, var) / q ** 2
    dnl_a = dnl_var / (span * q) ** 2
    di = drift[0] if drift else np.zeros_like(inl)
    dd = drift[1] if drift else np.zeros_like(dnl)
    inl_u = np.sqrt(inl_a + di ** 2)
    dnl_u = np.sqrt(dnl_a + dd ** 2)
    if rm is None:
        inl_k = [k95(ws(inl_a[i] + di[i] ** 2, den[i] / q ** 4)) for i in range(len(c))]
        dnl_k = [k95(ws(dnl_a[i] + dd[i] ** 2, dnl_den[i] / (span[i] * q) ** 4)) for i in range(len(span))]
    else:
        # K6c: the pooled − normalised difference joins the run model's interval: (k·u)² = (t·√a)² + (1.96·d)².
        lin = lambda a_, d_, den_: math.sqrt(k95(ws(a_, den_)) ** 2 * a_ + k95(math.inf) ** 2 * d_ ** 2) / math.sqrt(a_ + d_ ** 2) if d_ and a_ + d_ ** 2 > 0 else k95(ws(a_, den_))
        inl_k = [lin(inl_a[i], di[i], den[i] / q ** 4) for i in range(len(c))]
        dnl_k = [lin(dnl_a[i], dd[i], dnl_den[i] / (span[i] * q) ** 4) for i in range(len(span))]
    rms = math.sqrt((span * dnl ** 2).sum() / span.sum())
    return {"lsb": q, "offsetV": a, "dnl": dnl.tolist(), "dnlU": dnl_u.tolist(), "dnlK": dnl_k, "inl": inl.tolist(), "inlU": inl_u.tolist(),
            "inlK": inl_k, "inlPctFs": (100 * inl * abs(q) / fs).tolist(), "rmsDnl": rms}


def lines(lv, pool_df, steps, ideal, against=None, model=None, rm=None):
    c = np.array([l["code"] for l in lv], dtype=float)
    V = np.array([l["value"] for l in lv])
    L = len(c)
    eye = np.eye(L)
    fs = abs(ideal["fullScaleV"]) if ideal else abs(V[-1] - V[0])
    T = np.array([l["w"] + l["o"] + l["p"] for l in lv])
    A = np.array([l["w"] ** 2 / l["wDf"] + (l["o"] ** 2 / l["oDf"] if l["o"] > 0 else 0) for l in lv])
    P = np.array([l["p"] for l in lv])
    dv, dd = np.zeros(L - 1), np.zeros(L - 1)
    for i in range(1, L):
        a, b = lv[i - 1], lv[i]
        st = steps.get((a["code"], b["code"])) if steps is not None else None
        if st is not None:
            dv[i - 1] = a["w"] + b["w"] + st[0]
            dd[i - 1] = a["w"] ** 2 / a["wDf"] + b["w"] ** 2 / b["wDf"] + (st[0] ** 2 / st[1] if st[0] > 0 else 0)
        else:
            dv[i - 1] = T[i] + T[i - 1]
            dd[i - 1] = A[i] + A[i - 1] + ((P[i] + P[i - 1]) ** 2 / pool_df if pool_df and P[i] + P[i - 1] > 0 else 0)
    mod = None
    u_lv = np.array([l["u"] for l in lv])
    df_lv = np.array([l["df"] for l in lv])
    if model is not None:
        Am = np.array([model["rows"][l["code"]] for l in lv])
        M = Am @ model["cov"] @ Am.T
        mod = (M, model["df"])
        Dm = np.diff(np.eye(L), axis=0)
        mdnl = np.maximum(0.0, np.diag(Dm @ M @ Dm.T))
        dd = den_with(dv, dd, mdnl, model["df"])
        dv = dv + mdnl
        ml = np.maximum(0.0, np.diag(M))
        u2l = u_lv ** 2 + ml
        base_den = np.array([u_lv[i] ** 4 / df_lv[i] if math.isfinite(df_lv[i]) else 0.0 for i in range(L)])
        lv_den = den_with(u_lv ** 2, base_den, ml, model["df"])
        df_lv = np.array([ws(u2l[i], lv_den[i]) for i in range(L)])
        u_base = u_lv
        u_lv = np.sqrt(u2l)
    out = {"codes": c.tolist(), "value": V.tolist(), "u": u_lv.tolist(), "uK": [k95(d) for d in df_lv]}
    qT = (V[-1] - V[0]) / (c[-1] - c[0])
    f = (c - c[0]) / (c[-1] - c[0])
    rowsT = eye.copy()
    rowsT[:, 0] -= 1 - f
    rowsT[:, -1] -= f
    X = np.column_stack([np.ones(L), c])
    coef, *_ = np.linalg.lstsq(X, V, rcond=None)
    H = X @ np.linalg.inv(X.T @ X) @ X.T
    drift = {}
    if against is not None:
        for k in ("terminal", "best"):
            ai = dict(zip(against["codes"], against[k]["inl"]))
            ad = dict(zip(zip(against["codes"][:-1], against["codes"][1:]), against[k]["dnl"]))
            drift[k] = (np.array([0.0] * L), np.array([0.0] * (L - 1)), ai, ad)
    def dr(kind, numbers_inl, numbers_dnl):
        if kind not in drift:
            return None
        _, _, ai, ad = drift[kind]
        di = np.array([numbers_inl[i] - ai.get(c[i], numbers_inl[i]) for i in range(L)])
        dd_ = np.array([numbers_dnl[i] - ad.get((c[i], c[i + 1]), numbers_dnl[i]) for i in range(L - 1)])
        return di, dd_
    for kind, q, a0, rows in (("terminal", qT, V[0] - c[0] * qT, rowsT), ("best", coef[1], coef[0], eye - H)):
        if kind == "terminal":
            rows = rows.copy()
            rows[0, :] = 0.0
            rows[-1, :] = 0.0
        base = line_numbers(c, V, q, a0, rows, T, A, P, pool_df, dv, dd, fs, model=mod)
        if kind == "terminal":
            base["inl"][0] = base["inl"][-1] = 0.0
        d = dr(kind, base["inl"], base["dnl"])
        out[kind] = line_numbers(c, V, q, a0, rows, T, A, P, pool_df, dv, dd, fs, d, mod) if d else base
        if kind == "terminal":
            out[kind]["inl"][0] = out[kind]["inl"][-1] = 0.0
        if rm is not None:
            out[kind + "D23"] = out[kind]
            r = line_numbers(c, V, q, a0, rows, T, A, P, pool_df, dv, dd, fs, d, mod, rm_var(rm, rows))
            if kind == "terminal":
                r["inl"][0] = r["inl"][-1] = 0.0
            # DNL keeps D23's variance (dv, dd); its factor joins the drift term as the INL's.
            out[kind] = r
    if ideal:
        m = 2 ** ideal["bits"]
        sign = ideal["sign"] if ideal.get("sign") else (1 if qT >= 0 else -1)
        q0 = sign * abs(ideal["fullScaleV"]) / (m if ideal["divisor"] == "codes" else m - 1)
        u2 = u_lv ** 2
        a2 = np.array([u2[i] ** 2 / df_lv[i] if math.isfinite(df_lv[i]) else 0 for i in range(L)])
        if model is None:
            ub2, ua2 = u2, a2
        else:
            # The level bars carry the model's diag(M); a step against the ideal line carries its difference's.
            ub2 = u_base ** 2
            ua2 = np.array([ub2[i] ** 2 / l["df"] if math.isfinite(l["df"]) else 0 for i, l in enumerate(lv)])
            Dm = np.diff(np.eye(L), axis=0)
            mdnl = np.maximum(0.0, np.diag(Dm @ M @ Dm.T))
        idv = ub2[1:] + ub2[:-1]
        idd = ua2[1:] + ua2[:-1]
        if model is not None:
            idd = den_with(idv, idd, mdnl, model["df"])
            idv = idv + mdnl
        out["ideal"] = line_numbers(c, V, q0, ideal["zeroV"], eye, u2, a2, np.zeros(L), None, idv, idd, fs)
        off = V[0] - (ideal["zeroV"] + c[0] * q0)
        gain = sign * ((V[-1] - V[0]) - (c[-1] - c[0]) * q0)
        gm = (M[-1, -1] + M[0, 0] - 2 * M[0, -1]) if model is not None else 0.0
        out["idealErrors"] = {"offsetV": off, "offsetLsb": off / abs(q0), "gainV": gain, "gainLsb": gain / abs(q0), "gainPctFs": 100 * gain / fs,
                              "offsetU": float(u_lv[0]), "gainU": math.sqrt((u_base if model is not None else u_lv)[0] ** 2 + (u_base if model is not None else u_lv)[-1] ** 2 + gm)}
    return out


def bit_weights(lv, q, line_off, bits, s):
    """research-methods.md §6: V = V0 + Σ b_i(k)·w_i (+ Σ_j [k div 2^B ≥ j]·W_j) by numpy's least squares on the levels."""
    codes = np.array([l["code"] for l in lv], dtype=int)
    V = np.array([l["value"] for l in lv])
    B = bits - s
    cols = [np.ones(len(codes))] + [((codes >> i) & 1).astype(float) for i in range(B)] + [(codes // 2 ** B >= j).astype(float) for j in range(1, 2 ** s)]
    X = np.column_stack(cols)
    nominal = np.array([2.0 ** i for i in range(B)] + [2.0 ** B] * (2 ** s - 1))
    # Least squares on the INL in volts (the levels less the line; the line is a combination of the columns, so this
    # only moves nominal·Q into the weights) keeps the µV residuals of 6 V levels at full precision.
    inl_v = V - (line_off + codes * q)
    coef, *_ = np.linalg.lstsq(X, inl_v, rcond=None)
    w = coef + np.concatenate([[line_off], nominal * q])
    Ainv = np.linalg.inv(X.T @ X)
    u2 = np.array([l["w"] + l["o"] + l["p"] for l in lv])
    cov = Ainv @ X.T @ np.diag(u2) @ X @ Ainv
    res = inl_v - X @ coef
    inl = inl_v / q
    rr = math.sqrt(((res / q) ** 2).mean())
    ri = math.sqrt((inl ** 2).mean())
    return {"weightV": w[1:].tolist(), "errorLsb": (w[1:] / q - nominal).tolist(), "uLevelsV": np.sqrt(np.diag(cov)[1:]).tolist(),
            "residualLsb": (res / q).tolist(), "rmsResidualLsb": rr, "rmsInlLsb": ri, "explained": 1 - rr / ri}


def line_fit(x, y):
    """Least squares y = a + b·x in centred form (np.polyfit rounds differently by ~1e-16, which the µV spread of
    normalised visit means about 6 V levels magnifies to ~1e-9); None below 3 points or without spread."""
    if len(x) < 3:
        return None
    dx = x - x.mean()
    sxx = (dx * dx).sum()
    if not sxx > 0:
        return None
    b = (dx * (y - y.mean())).sum() / sxx
    return (y.mean() - b * x.mean(), b)


def normalise(by_x, own_runs, weights, max_passes=200, tol=1e-13):
    """D9 normalised with BL270 (step K5): every run fitted by least squares onto the pool (≥ 3 common codes), its
    visits mapped back by z = (v − a)/b and pooled again, alternated until no level moves more than tol × the largest
    |level|. Each pass puts the new pool back in the frame of the raw pool P0 (its least-squares line onto P0 over the
    codes, Pt ≈ α + β·P0, taken into every fitted run as a + b·α, b·β). Written from that description with per-visit
    sums, not the engine's per-run sums. Returns {run: (a, b)} for the fitted runs."""
    codes = sorted(by_x)
    w = {c: np.array([o["n"] if weights == "readings" else 1.0 for o in by_x[c]], dtype=float) for c in codes}
    m = {c: np.array([o["mean"] for o in by_x[c]], dtype=float) for c in codes}
    rr = {c: [o["run"] for o in by_x[c]] for c in codes}

    def pool(fits):
        out = []
        for c in codes:
            ab = [fits.get(r, (0.0, 1.0)) if r >= 0 else (0.0, 1.0) for r in rr[c]]
            a = np.array([x[0] for x in ab])
            b = np.array([x[1] for x in ab])
            out.append((w[c] * (m[c] - a) / b).sum() / w[c].sum())
        return np.array(out)

    def fit_all(P):
        at = dict(zip(codes, P))
        fits = {}
        for run, (lvr, _) in own_runs.items():
            common = [(at[l["code"]], l["value"]) for l in lvr if l["code"] in at]
            f = line_fit(np.array([p[0] for p in common]), np.array([p[1] for p in common])) if common else None
            if f is not None:
                fits[run] = f
        return fits

    P0 = pool({})
    tol = tol * np.abs(P0).max()
    d0 = P0 - P0.mean()
    P, fits = P0, fit_all(P0)
    for _ in range(max_passes):
        Pt = pool(fits)
        beta = (d0 * (Pt - Pt.mean())).sum() / (d0 * d0).sum() if (d0 * d0).sum() > 0 else 1.0
        alpha = Pt.mean() - beta * P0.mean() if (d0 * d0).sum() > 0 else 0.0
        fits = {r: (a + b * alpha, b * beta) for r, (a, b) in fits.items()}
        Pn = pool(fits)
        moved = np.abs(Pn - P).max()
        P = Pn
        if moved <= tol:
            break
        fits = fit_all(P)
    return fits


def main():
    data = json.load(open(sys.argv[1], encoding="utf-8"))
    recs, runs, weights = data["records"], data["runs"], data["weights"]
    include = lambda r: r < 0 or runs[r]["dominant"]
    by_x = select(recs, include)
    pooled_at = {c: moments(o, weights)["value"] for c, o in by_x.items()}
    # Every run on its own: levels, and its table for the bit weights.
    own_runs = {}
    for run in range(len(runs)):
        mine = select(recs, lambda r, run=run: r == run)
        if mine:
            own_runs[run] = levels(mine, mine, weights)
    fits = normalise(by_x, own_runs, weights)
    by_z = select(recs, include, fits)
    lv, pool_df = levels(by_z if data["combine"] == "normalised" else by_x, by_z, weights)
    in_runs = [r for r in own_runs if include(r) and r >= 0]
    run_levels = []
    for r in in_runs:
        a, b = fits.get(r, (0.0, 1.0))
        run_levels.append({l["code"]: ((l["value"] - a) / b, (l["seW"] / b) ** 2) for l in own_runs[r][0]})
    codes = [l["code"] for l in lv]
    steps = step_terms(codes, run_levels, {l["code"]: l for l in lv}, data["codeStep"])
    sets = set(tuple(l["code"] for l in own_runs[r][0]) for r in in_runs)
    against = None
    if data["combine"] == "pooled" and len(in_runs) >= 2 and any(r in fits for r in in_runs) and len(sets) > 1:
        lz, zdf = levels(by_z, by_z, weights)
        against = lines(lz, zdf, None, None)
    model = data.get("model")
    if model is not None:
        # BL291: each code's mean model row over the same visits and weights as its level.
        p = model["dO"] + model["dG"]
        rows = {}
        for code, obs in by_x.items():
            w = np.array([o["n"] if weights == "readings" else 1.0 for o in obs], dtype=float)
            s = np.array([(o["tMs"] - model["tRef"]) / model["half"] for o in obs])
            X = np.column_stack([s ** (j + 1) for j in range(model["dO"])] + [s ** (j + 1) * (code - model["c0"]) for j in range(model["dG"])])
            rows[code] = (w @ X) / w.sum()
        model = {"rows": rows, "cov": np.array(model["cov"], dtype=float).reshape(p, p), "df": model["df"]}
    md = data.get("model")
    smooth = max(md["dO"], md["dG"] + 1) if md is not None and md["dO"] + md["dG"] > 0 else 0
    rm = run_model(by_z, weights, data.get("bitModel"), smooth) if len(in_runs) >= 2 else None
    out = lines(lv, pool_df, steps, data.get("ideal"), against, model, rm)
    if rm is not None:
        out["runModel"] = {"runs": rm["R"], "psiSdV": math.sqrt(rm["psi"]), "dfPsi": rm["dfPsi"], "columnSdV": np.sqrt(np.maximum(0.0, np.diag(rm["Sig"]))).tolist()}
    bw = data.get("bitweights")
    if bw is not None:
        q, off = out["terminal"]["lsb"], out["terminal"]["offsetV"]
        bits = bw["bits"] or max(1, math.ceil(math.log2(max(codes) + 1)))
        s = bw.get("thermometerMsbs", 0)
        out["bitweights"] = bit_weights(lv, q, off, bits, s)
        per_run = {r: bit_weights(own_runs[r][0], q, off, bits, s) for r in in_runs}
        out["bitweights"]["runs"] = {str(r): v["errorLsb"] for r, v in per_run.items()}
        if len(per_run) >= 2:
            W = np.array([v["weightV"] for v in per_run.values()])
            u_runs = W.std(axis=0, ddof=1) / math.sqrt(len(per_run))
            out["bitweights"]["uV"] = np.maximum(out["bitweights"]["uLevelsV"], u_runs).tolist()
        else:
            out["bitweights"]["uV"] = out["bitweights"]["uLevelsV"]
        if rm is not None and rm["bits"] == bits and rm["s"] == s:
            # K6c: each weight's error against the terminal line, row j of (XᵀX)⁻¹Xᵀ less nominal_j·(e_last − e_first)/span.
            Xf = rm["Xf"]
            rowsB = np.linalg.inv(Xf.T @ Xf) @ Xf.T
            nominal = np.array([0.0] + [2.0 ** i for i in range(rm["B"])] + [2.0 ** rm["B"]] * (2 ** s - 1))
            e = np.zeros(len(codes))
            e[-1], e[0] = 1.0, -1.0
            Cb = (rowsB - nominal[:, None] * e[None, :] / (max(codes) - min(codes)))[1:]
            v, den = rm_var(rm, Cb)
            out["bitweights"]["uModelV"] = np.sqrt(v).tolist()
            out["bitweights"]["k95"] = [k95(v[i] ** 2 / den[i] if den[i] > 0 else math.inf) for i in range(len(v))]
    json.dump(out, open(sys.argv[2], "w", encoding="utf-8"))



def arch_main(inp, outp):
    data = json.load(open(inp, encoding="utf-8"))
    out = {"poly": [], "series": []}
    for p in data["poly"]:
        c = np.asarray(p["codes"], dtype=float)
        y = np.asarray(p["inl"], dtype=float)
        centre = (c.min() + c.max()) / 2
        half = (c.max() - c.min()) / 2 or 1.0
        x = (c - centre) / half
        rms = math.sqrt(float(np.mean(y * y)))
        fits = []
        for d in (2, 3):
            if len(y) < d + 2:
                continue
            V = np.vander(x, d + 1, increasing=True)
            coef = np.linalg.lstsq(V, y, rcond=None)[0]
            res = y - V @ coef
            rr = math.sqrt(float(np.mean(res * res)))
            fits.append({"degree": d, "coef": coef.tolist(), "rmsResidual": rr, "explained": 1 - rr / rms if rms > 0 else float("nan")})
        out["poly"].append(fits)
    for sr in data["series"]:
        y = np.asarray(sr["y"], dtype=float)
        y = y - y.mean()
        n = len(y)
        sigma = float(np.std(y, ddof=1))
        adev, se, ratio = [], [], []
        for m in sr["m"]:
            a = np.convolve(y, np.ones(m) / m, mode="valid")  # means of m readings starting at every j
            dlt = a[m:] - a[:-m]  # N − 2m + 1 differences of neighbouring means
            adev.append(math.sqrt(float(np.mean(dlt * dlt)) / 2))
            b = n // m
            if b >= 2:
                bm = y[: b * m].reshape(b, m).mean(axis=1)
                e = float(np.std(bm, ddof=1)) / math.sqrt(b)
                se.append(e)
                ratio.append(e / (sigma / math.sqrt(n)))
            else:
                se.append(float("nan"))
                ratio.append(float("nan"))
        out["series"].append({"sigma": sigma, "adev": adev, "bmSe": se, "bmRatio": ratio})
    json.dump(out, open(outp, "w", encoding="utf-8"))


def drift_fit(tb):
    """L12a: the joint drift model with the codes as dummy columns (full design matrix, numpy least squares)."""
    c = np.asarray(tb["code"], dtype=float)
    t = np.asarray(tb["tMs"], dtype=float)
    y = np.asarray(tb["mean"], dtype=float)
    se = np.asarray(tb["se"], dtype=float)
    d_o, d_g, c0, t_ref, half = tb["dO"], tb["dG"], tb["c0"], tb["tRef"], tb["half"]
    codes = sorted(set(c.tolist()))
    n, g = len(y), len(codes)
    s = (t - t_ref) / half
    cols = [s ** (j + 1) for j in range(d_o)] + [s ** (j + 1) * (c - c0) for j in range(d_g)]
    dummies = (c[:, None] == np.asarray(codes)[None, :]).astype(float)
    X = np.column_stack([dummies] + cols) if cols else dummies
    p = d_o + d_g
    dof = n - g - p

    def tau2(res):
        return max(0.0, float(np.sum(res * res)) / dof - float(np.mean(se * se))) if dof > 0 else 0.0

    b1 = np.linalg.lstsq(X, y, rcond=None)[0]
    r1 = y - X @ b1
    H = X @ np.linalg.pinv(X.T @ X) @ X.T
    h = np.diag(H)
    keep = h < 1 - 1e-9
    press = float(np.sum((r1[keep] / (1 - h[keep])) ** 2))
    w = 1 / np.maximum(se * se + tau2(r1), 1e-30)
    sw = np.sqrt(w)
    b2 = np.linalg.lstsq(X * sw[:, None], y * sw, rcond=None)[0]
    r2 = y - X @ b2
    cov = np.linalg.inv((X * w[:, None]).T @ X)
    return {"levels": b2[:g].tolist(), "coef": b2[g:].tolist(), "cov": cov[g:, g:].ravel().tolist(), "tau": math.sqrt(tau2(r2)), "press": press}


def drift_main(inp, outp):
    data = json.load(open(inp, encoding="utf-8"))
    json.dump({"fits": [drift_fit(tb) for tb in data["tables"]]}, open(outp, "w", encoding="utf-8"))


COMMON_FS = [1, 1.024, 1.2, 1.25, 1.5, 1.8, 2, 2.048, 2.4, 2.5, 3, 3.3, 3.6, 4, 4.096, 4.5, 5, 6, 6.25, 6.4, 8, 8.192]


def snap_fs(raw):
    """D25: the nearest common full scale (× 10^e) within 0.5 %, else None."""
    e = math.floor(math.log10(raw))
    best = min((float(f"{b * 10.0 ** x:.12g}") for x in (e - 1, e, e + 1) for b in COMMON_FS), key=lambda v: abs(v - raw))
    return best if abs(best - raw) / raw <= 0.005 else None


def slope_u(R, cov_t):
    """The standard uncertainty of the slope row R (a linear map of the levels) from the dense covariance."""
    return float(math.sqrt(max(0.0, R @ cov_t @ R)))


def adc_gain(m, lines, stepped):
    """H1b (D48): (M − 2)(|b| − Q)/Q LSB and 100 × that / M % FS against Q = FS/M, FS = M × |terminal LSB| snapped."""
    if not stepped:
        return None
    fs = snap_fs(m * abs(lines["terminal"]["lsb"]))
    if fs is None:
        return None
    q = fs / m
    out = {"fullScale": fs, "q": q}
    for name in ("terminal", "bestFit"):
        g = (m - 2) * (abs(lines[name]["lsb"]) - q) / q
        u = (m - 2) * lines[name]["lsbU"] / q
        out[name] = {"gainLsb": g, "gainU": u, "pctFs": 100 * g / m, "pctFsU": 100 * u / m}
    return out


def adc_stepped_case(c):
    """H1b: a stepped test's levels (independent u per level, all found) → both lines' LSB, its u and the gain."""
    t = np.asarray(c["t"], dtype=float)
    u = np.asarray(c["u"], dtype=float)
    m = len(t) + 1
    k = np.arange(1, m).astype(float)
    cov_t = np.diag(u * u)
    r_t = np.zeros(len(t))
    r_t[0], r_t[-1] = -1 / (m - 2), 1 / (m - 2)
    X = np.column_stack([np.ones(len(t)), k])
    r_b = (np.linalg.inv(X.T @ X) @ X.T)[1]
    lines = {"terminal": {"lsb": float(r_t @ t), "lsbU": slope_u(r_t, cov_t)}, "bestFit": {"lsb": float(r_b @ t), "lsbU": slope_u(r_b, cov_t)}}
    return {"name": c["name"], **lines, "gain": adc_gain(m, lines, True)}


def adc_case(c):
    """L11a: IEEE 1241 eq. 20 (ramp) or 27 (sine) from the counts, both lines, INL uncertainty from the dense covariance."""
    if c["kind"] == "stepped":
        return adc_stepped_case(c)
    h = np.asarray(c["counts"], dtype=float)
    m = len(h)
    s = h.sum()
    k = np.arange(1, m)  # transitions 1 … M − 1
    hc = np.cumsum(h)[:-1]  # Hc[k − 1] for k = 1 … M − 1
    if c["kind"] == "ramp":
        # Eq. 20; the ramp's levels depend on the inner counts only, so the covariance is the inner bins' multinomial.
        inner = h[1:-1].sum()
        a = (m - 2) / inner
        cc = 0.5 - a * h[0]
        t = cc + a * hc
        # dT_k/dH_j = a for 1 ≤ j ≤ k − 1 (H_0 enters through C and cancels).
        idx = np.arange(1, m - 1)
        J = np.array([[a if 1 <= j <= kk - 1 else 0.0 for j in idx] for kk in k])
        p = h[1:-1] / inner
        cov_h = inner * (np.diag(p) - np.outer(p, p))
        sine = None
    else:
        tp = -np.cos(np.pi * hc / s)
        a = (m - 2) / (tp[-1] - tp[0])
        cc = 0.5 - a * tp[0]
        t = cc + a * tp
        # Linearised with A and C fixed: dT_k/dH_j = a·π·sin(π·Hc[k − 1]/S)/S for j ≤ k − 1 (S held).
        g = a * np.pi * np.sin(np.pi * hc / s) / s
        J = np.array([[g[i] if j <= kk - 1 else 0.0 for j in range(m)] for i, kk in enumerate(k)])
        p = h / s
        cov_h = s * (np.diag(p) - np.outer(p, p))
        sine = {"amplitude": a, "centre": cc}
    cov_t = J @ cov_h @ J.T
    out = {"name": c["name"], "t": t.tolist(), "sine": sine}
    n = len(t)
    # Terminal line through T[1] and T[M − 1].
    q_t = (t[-1] - t[0]) / (m - 2)
    w = (k - 1) / (m - 2)
    r_t = np.eye(n)
    r_t[:, 0] -= 1 - w
    r_t[:, -1] -= w
    # Least squares T ≈ a0 + a1·k.
    X = np.column_stack([np.ones(n), k.astype(float)])
    coef = np.linalg.lstsq(X, t, rcond=None)[0]
    r_b = np.eye(n) - X @ np.linalg.inv(X.T @ X) @ X.T
    for name, lsb, line, R in (("terminal", q_t, t[0] + (k - 1) * q_t, r_t), ("bestFit", coef[1], X @ coef, r_b)):
        inl = (t - line) / lsb
        dnl = np.diff(t) / lsb - 1  # codes 1 … M − 2
        u = np.sqrt(np.maximum(0, np.diag(R @ cov_t @ R.T))) / abs(lsb)
        out[name] = {"lsb": float(lsb), "inl": inl.tolist(), "dnl": dnl.tolist(), "inlU": u.tolist()}
    # H1b: the slopes' uncertainties (the terminal's (T[M − 1] − T[1])/(M − 2), the least-squares slope row).
    r_term = np.zeros(n)
    r_term[0], r_term[-1] = -1 / (m - 2), 1 / (m - 2)
    out["terminal"]["lsbU"] = slope_u(r_term, cov_t)
    out["bestFit"]["lsbU"] = slope_u((np.linalg.inv(X.T @ X) @ X.T)[1], cov_t)
    out["gain"] = adc_gain(m, out, False)
    return out


def adc_main(inp, outp):
    data = json.load(open(inp, encoding="utf-8"))
    json.dump({"cases": [adc_case(c) for c in data["cases"]]}, open(outp, "w", encoding="utf-8"))


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "arch":
        arch_main(sys.argv[2], sys.argv[3])
    elif len(sys.argv) > 1 and sys.argv[1] == "drift":
        drift_main(sys.argv[2], sys.argv[3])
    elif len(sys.argv) > 1 and sys.argv[1] == "adc":
        adc_main(sys.argv[2], sys.argv[3])
    else:
        main()
