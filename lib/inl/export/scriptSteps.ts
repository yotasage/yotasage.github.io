/** K31 (BL587): the exported Python script's part for the DNL bars' run-to-run term (script.ts puts it in its body): a
 *  port of stepBars.ts and of `stepTermsJob` (linearityPool.ts), numpy alone. */
export const STEP_TERMS = String.raw`
def carry_order(code, step):
    k = code / step
    if k != int(k) or k <= 0:
        return -1
    k, j = int(k), 0
    while k % 2 == 0 and j < 52:
        k //= 2
        j += 1
    return j


def chi2_nodes(df):
    """Values of chi2(df)/df and their weights: the trapezoidal rule in the logarithm."""
    if not df < 1000:
        return np.array([1.0]), np.array([1.0])
    s = math.sqrt(2 / df)
    h = min(0.35, 0.5 * s)
    u = h * np.arange(math.floor(min(-23 / df, -6 * s) / h), math.ceil(40 / h))
    p = np.exp(df / 2 * (u - np.exp(np.minimum(u, 6)) + 1))
    keep = (u <= 0) | (p >= 1e-9)
    u, p = u[keep], p[keep]
    r = math.exp(-df / 2 * h)
    p[0] += p[0] * r / (1 - r)
    return np.exp(u), p / p.sum()


def on_grid(at, weight):
    """The same weights on few values of the variance, evenly spaced in its logarithm (cubic, to four values each): a
    half-width moves by under 1e-5 of itself, and the analyser does the same."""
    top = float(at.max())
    if not top > 0 or at.size < 200:
        return at, weight
    grid, nodes = 0.125, 440
    x = np.log(np.maximum(at, 1e-300) / top) / grid + nodes - 3
    on = (at > 0) & (x >= 1)
    k = np.floor(x[on]).astype(int)
    t, w = x[on] - k, weight[on]
    parts = [-t * (t - 1) * (t - 2) / 6, (t + 1) * (t - 1) * (t - 2) / 2, -(t + 1) * t * (t - 2) / 2, (t + 1) * t * (t - 1) / 6]
    total = sum(np.bincount(k - 1 + j, w * q, nodes + 1) for j, q in enumerate(parts))
    return np.append(0.0, top * np.exp((np.arange(nodes + 1) - nodes + 3) * grid)), np.append(weight[~on].sum(), total)


def two_tails(z):
    """2 (1 - Phi(z)) for z >= 0 (Abramowitz and Stegun 7.1.26, within 1.5e-7)."""
    x = z * math.sqrt(0.5)
    t = 1 / (1 + 0.3275911 * x)
    return ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * np.exp(-x * x)


def half_width(at, weight, w, g, tau2):
    """The h that a normal error of the variance w + g * at, at with its weights, passes in 5 %."""
    v = np.maximum(w + g * at, 1e-300)
    if not v.max() > 1e-300:
        return 0.0
    root = np.sqrt(v)
    lo, hi = 0.0, 6 * float(root.max())
    h = 2 * math.sqrt(w + g * tau2) or hi / 2
    for _ in range(60):
        z = h / root
        p = float(weight @ np.where(z > 9, 0.0, two_tails(z)))
        slope = float(weight @ np.where(z > 9, 0.0, math.sqrt(2 / math.pi) * np.exp(-0.5 * z * z) * z))
        lo, hi = (h, hi) if p > 0.05 else (lo, h)
        new = h * math.exp(min(50.0, math.log(p / 0.05) * p / slope)) if p > 0 and slope > 0 else math.nan
        if not lo < new < hi:
            new = (lo + hi) / 2
        if abs(new - h) <= 1e-9 * h:
            return new
        h = new
    return h


def step_terms(codes, run_levels, lv_by_code, code_step, bit_model=None):
    """Per step between neighbouring codes: the run-to-run variance of its pooled value, its degrees of freedom and the
    step's 95 % half-width. The steps that switch the same bits (one carry order, or one thermometer segment) share one
    change per run, D_r, and have a residual each: D2 = sum(D_r^2)/(R - 1) over the R runs, S2 the residuals' variance,
    m the readings' part of it. The half-width counts what R runs leave open in both (X, Y: chi2/df of their df):
    w + g (max(0, D2 - S2/Y/n)/X + max(0, S2/Y - m)), and max(0, D2/X - S2/Y) for a group of one step."""
    bm = bit_model or {}
    bits = bm.get("bits") or max(1, math.ceil(math.log2(max(codes) + 1)))
    msbs = max(0, min(int(bm.get("thermometer_msbs", 0)), 8, bits))
    unit = 2 ** (bits - msbs) if msbs else 0
    items = {}
    for a, b in zip(codes[:-1], codes[1:]):
        held = tuple(r for r, rl in enumerate(run_levels) if a in rl and b in rl)
        d = np.array([run_levels[r][b][0] - run_levels[r][a][0] for r in held])
        v = len(held)
        m = sum(run_levels[r][a][1] + run_levels[r][b][1] for r in held) / max(1, v)
        top = max(abs(a), abs(b))
        order = carry_order(top, max(1, abs(code_step)))
        items[(a, b)] = {"v": v, "d": d, "m": m, "own": np.var(d, ddof=1) - m if v >= 2 else math.nan, "order": order,
                         "key": ("segment", top // unit) if unit and top % unit == 0 else order, "held": held}
    sets, orders = {}, {}
    for s in items.values():
        if s["v"] >= 2:
            sets.setdefault(s["key"], {}).setdefault(s["held"], []).append(s)
            orders.setdefault(s["order"], []).append(s)
    if not sets:
        return {}
    groups, ss_all, df_all = {}, 0.0, 0
    for key, by_runs in sets.items():
        mine = max(by_runs.values(), key=lambda q: (q[0]["v"], len(q)))
        E = np.array([s["d"] - s["d"].mean() for s in mine])
        n, R = E.shape
        D = E.mean(axis=0)
        m, ss, df = float(np.mean([s["m"] for s in mine])), float(((E - D) ** 2).sum()), (n - 1) * (R - 1)
        if df and m > 0:
            ss_all, df_all = ss_all + ss / m, df_all + df
        groups[key] = [n, R, float(D @ D) / (R - 1), ss, df, m]
    ready = {}
    for key, (n, R, D2, ss, df, m) in groups.items():
        S2, dfs = (ss / df, df) if df else (m * ss_all / df_all if df_all else m, df_all or 1000)
        X, px = chi2_nodes(R - 1)
        Y, py = chi2_nodes(dfs)
        S = (S2 / Y)[:, None]
        shared = np.maximum(0.0, D2 - S / n) / X if df else np.maximum(0.0, D2 / X - S)
        ready[key] = (max(0.0, D2 - S2 / n) + max(0.0, S2 - m), R - 1, *on_grid((shared + np.maximum(0.0, S - m)).ravel(), np.outer(py, px).ravel()))
    # A step whose group no two runs hold takes its carry order's estimate, at least the second smallest of the orders'.
    est = {o: (pooled(q)[0], max(s["v"] for s in q) - 1) for o, q in orders.items()}
    floor = (sorted(e[0] for e in est.values())[min(1, len(est) - 1)], max(e[1] for e in est.values()))
    out = {}
    for (a, b), s in items.items():
        if not s["v"]:
            continue
        la, lb = lv_by_code[a], lv_by_code[b]
        g = (la["g"] + lb["g"]) / 2
        if s["key"] not in ready:
            e = est.get(s["order"], floor)
            e = e if e[0] >= floor[0] else floor
            out[(a, b)] = (e[0] * g, e[1], math.nan)
            continue
        tau2, df, at, weight = ready[s["key"]]
        w = la["w"] + lb["w"]
        k = k95(ws(w, la["w"] ** 2 / la["wDf"] + lb["w"] ** 2 / lb["wDf"])) / NORMAL_975
        out[(a, b)] = (tau2 * g, df, half_width(at, weight, w * k * k, g, tau2))
    return out
`.slice(1);
