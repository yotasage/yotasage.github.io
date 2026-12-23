/**
 * L9b (F31): a standalone Python script that recomputes the per-code table from the exported visit CSV
 * (`<logs>_visits.csv`, header in tables.ts `visitsText`) with numpy alone: per log, each code's pooled level (D8: the
 * mean of its visits' means weighted by readings used, or equal weights per visit), the end-point and best-fit lines
 * with their LSB, DNL per step (its span counted) and INL per code, RMS DNL and the largest |DNL| and |INL| with their
 * codes, printed as a table and a summary, and optionally written as a CSV. The analyser's own choices (the weights,
 * the line, the runs that count per log) are written into the script as its defaults. Written from the definitions of
 * research-methods.md §2 as scripts/harness/inl/ref.py is, not from lib/inl/linearity.ts.
 * K18 (BL280): the script also gives the 95 % bars as the analyser does: D23's (the run-to-run terms by the method of
 * moments, the steps' by carry order), the run model's INL bars (K6c) with two or more runs, D9's normalised combining
 * and the pooled − normalised term; Student t without scipy (the incomplete beta function, Hill's expansion from 1e5
 * degrees of freedom); and the shown pair's matched differential from its paired visits (Role "matched" in the CSV).
 * A port of ref.py's `levels`, `step_terms`, `normalise`, `run_model`, `rm_var` and `lines` without the ideal line and
 * the drift model.
 *
 * Every text from the visitor (log names) goes in only as a Python string literal (`pyStr`); comments carry fixed
 * text, a date and the page's commit only.
 */
import { pyStr } from '../../plotter/escape';

export interface ScriptLog {
  name: string;
  /** The counted runs (1-based, as the CSV's Run column); null: every run. */
  runs: number[] | null;
  /** K18 (BL280): the levels' code step (the carry order of the DNL bars) and the run model's bit design. */
  codeStep?: number;
  bitModel?: { bits: number | null; thermometerMsbs: number } | null;
  /** K18 (BL280): the shown pair's matched differential (its rows in the visits CSV), with the differential shown. */
  pair?: { differential: 'matched' | 'pooled' };
  /** K24b (BL297): its levels are a ratio to a reference (V/V), not volts. */
  unit?: 'V/V';
}

/** K17 (BL298): what the analyser did to a log beyond pooling its visits (names are the visitor's: written as data). */
export interface ScriptLink {
  log: string;
  /** The joint drift model: its degrees and whether its corrected table was the one shown. */
  drift: { offset: number; gain: number; shown: boolean; runChange?: boolean } | null;
  /** The reference log the readings were divided by (ratio) or had subtracted (difference). */
  reference: { log: string; mode: 'ratio' | 'difference' } | null;
  /** The auxiliary log the levels were fitted against. */
  auxiliary: string | null;
}

export interface ScriptInput {
  logs: ScriptLog[];
  /** K17 (BL298): per log, the drift model, reference and auxiliary log the analyser used (absent: none). */
  links?: ScriptLink[];
  weights: 'readings' | 'visits';
  line: 'terminal' | 'best' | 'ideal';
  combine: 'pooled' | 'normalised';
  /** ISO date and time of writing, the page's commit (hex), the page's address and the visits file's name. */
  written: string;
  commit: string;
  url: string;
  visitsFile: string;
}

const clean = (s: string, re: RegExp): string => (re.test(s) ? s : '');

/** The script's text. */
export function scriptText(s: ScriptInput): string {
  const logs = s.logs.map((l) => `    ${pyStr(l.name)}: ${l.runs ? `[${l.runs.filter((r) => Number.isInteger(r) && r > 0).join(', ')}]` : 'None'},`).join('\n');
  const whole = (n: number | null | undefined, lo: number, hi: number, d: number) => (Number.isInteger(n) && n! >= lo && n! <= hi ? n! : d);
  const analysis = s.logs.map((l) => {
    const bm = l.bitModel ? `{"bits": ${l.bitModel.bits === null ? 'None' : whole(l.bitModel.bits, 1, 52, 0) || 'None'}, "thermometer_msbs": ${whole(l.bitModel.thermometerMsbs, 0, 8, 0)}}` : 'None';
    const pair = l.pair ? `, "pair": True, "differential": ${pyStr(l.pair.differential === 'pooled' ? 'pooled' : 'matched')}` : '';
    return `    ${pyStr(l.name)}: {"code_step": ${whole(l.codeStep, -1e6, 1e6, 1) || 1}, "bit_model": ${bm}${pair}${l.unit ? ', "unit": "V/V"' : ''}},`;
  }).join('\n');
  const written = clean(s.written, /^[0-9T:.Z -]{1,40}$/);
  const commit = clean(s.commit, /^[0-9a-f]{1,40}$/);
  const head = `#!/usr/bin/env python3
# INL and DNL per code from the visit CSV of the INL & DNL analyser (written ${written}, page commit ${commit || 'unknown'}).
# Needs Python 3 and numpy only. Usage:
#     python inl_from_visits.py [visits.csv] [--log NAME] [--line terminal|best] [--weights readings|visits]
#         [--combine pooled|normalised] [--all-runs] [--out codes.csv]
`;
  const settings = `
# The analyser's choices when this script was written (change them here or with the options).
VISITS_FILE = ${pyStr(s.visitsFile)}
PAGE = ${pyStr(s.url)}
WEIGHTS = ${pyStr(s.weights)}
LINE = ${pyStr(s.line === 'best' ? 'best' : 'terminal')}
COMBINE = ${pyStr(s.combine === 'normalised' ? 'normalised' : 'pooled')}
# The runs that count per log (the CSV's Run numbers); None: every run. Only visits whose Role is "run" (a pair's
# "matched") make levels.
COUNTED_RUNS = {
${logs}
}
# Per log: the code step of its levels (the DNL bars pool the runs' steps by carry order) and the bit design of the run
# model (None: binary, with the bits of the largest code); "pair": the rows are a pair's matched visits.
ANALYSIS = {
${analysis}
}
`;
  // K17 (BL298): the drift model, the reference and the auxiliary log per log, as data the script reports on.
  const pyBool = (b: boolean) => (b ? 'True' : 'False');
  const int = (n: number) => (Number.isInteger(n) && n >= 0 && n < 100 ? String(n) : '0');
  const links = (s.links ?? []).filter((l) => l.drift || l.reference || l.auxiliary).map((l) => {
    const d = l.drift ? `{"offset_degree": ${int(l.drift.offset)}, "gain_degree": ${int(l.drift.gain)}, ${l.drift.runChange ? '"run_change": True, ' : ''}"shown": ${pyBool(l.drift.shown)}}` : 'None';
    const r = l.reference ? `{"log": ${pyStr(l.reference.log)}, "mode": ${pyStr(l.reference.mode === 'difference' ? 'difference' : 'ratio')}}` : 'None';
    return `    ${pyStr(l.log)}: {"drift": ${d}, "reference": ${r}, "auxiliary": ${l.auxiliary === null ? 'None' : pyStr(l.auxiliary)}},`;
  }).join('\n');
  const linkPart = `
# What the analyser did beyond pooling the visits, per log. "drift": its joint drift model o(t), g(t) (fitted on the
# visits' times); with "shown" True its corrected table was the one shown, and this script's numbers are its pooled
# table (the faint comparison), not the corrected one. "reference": the visits' means in the CSV are already the
# readings divided by (ratio) or less (difference) that log, as the analyser's levels are. "auxiliary": the levels'
# fit against that log is not repeated here.
ANALYSER_LINKS = {
${links}
}
`;
  const notes: string[] = [];
  if (s.line === 'ideal') notes.push('# The analyser showed the ideal line; this script prints the end-point and best-fit lines (the ideal needs the typed bits and full scale).');
  return head + BODY_DOC + settings + linkPart + (notes.length ? `${notes.join('\n')}\n` : '') + BODY;
}

const BODY_DOC = String.raw`
"""Recomputes the analyser's Codes table, with its 95 % error bars, from its visit CSV.

What it does, per log (research-methods.md section 2 and decisions D8, D9, D23 of the analyser's docs):
  level(code) = sum(w * mean) / sum(w) over the code's visits that count (Role "run", in a counted run),
  w = readings used (or 1 per visit); with COMBINE "normalised" each run is first fitted onto the pooled levels;
  end-point line through the first and last measured codes, best-fit line by least squares over every code;
  LSB = the line's slope in V per code; DNL(step) = dV / (span * LSB) - 1 for the step from the code below
  (span = the code difference, larger than 1 across missing codes); INL(code) = (level - line(code)) / LSB,
  exactly 0 at the end-point line's two end codes; RMS DNL = sqrt(sum(span * DNL^2) / sum(span)).

The 95 % bars (U95 = k u): each visit's own standard error, the run-to-run variation by the method of moments on the
codes two or more visits hold (the steps' pooled by carry order for DNL), and, with two or more runs, the run model
for INL: each run's levels after its own line, fitted on the bit design (the code's binary bits), their spread over
the runs and the residual; k is Student's t on Welch-Satterthwaite degrees of freedom (t(R - 1) when the runs' term is
the larger). When the runs hold different codes the pooled - normalised difference joins at 1.96.

A pair (ANALYSIS "pair"): its rows are the paired visits, P - N over the readings paired in time on P's codes and
runs, pooled as a log's (the analyser's matched differential).

What it leaves out: the ideal line, the drift model's corrected table and its uncertainty, the auxiliary fit
(ANALYSER_LINKS below says which logs had them), and the pair's differential pooled separately.
"""
`;

const BODY = String.raw`
import argparse
import csv
import math
import sys

import numpy as np

COLUMNS = ("Log", "Visit", "Run", "Code", "Readings used", "Mean (V)", "u (V)", "Role")
NORMAL_975 = 1.959963984540054


# ── Student t, numpy alone ──────────────────────────────────────────────────────────────────────────────────────

def _betacf(a, b, x):
    """The continued fraction of the regularised incomplete beta function (modified Lentz)."""
    tiny = 1e-300
    qab, qap, qam = a + b, a + 1.0, a - 1.0
    c, d = 1.0, 1.0 - qab * x / qap
    d = 1.0 / (d if abs(d) > tiny else tiny)
    h = d
    for m in range(1, 100000):
        m2 = 2 * m
        aa = m * (b - m) * x / ((qam + m2) * (a + m2))
        d = 1.0 + aa * d
        d = 1.0 / (d if abs(d) > tiny else tiny)
        c = 1.0 + aa / c
        c = c if abs(c) > tiny else tiny
        h *= d * c
        aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2))
        d = 1.0 + aa * d
        d = 1.0 / (d if abs(d) > tiny else tiny)
        c = 1.0 + aa / c
        c = c if abs(c) > tiny else tiny
        e = d * c
        h *= e
        if abs(e - 1.0) < 1e-16:
            break
    return h


def t_upper(t, df):
    """P(T > t) for t >= 0: I_x(df/2, 1/2)/2 with x = df/(df + t^2)."""
    a, b = df / 2.0, 0.5
    x, y = df / (df + t * t), t * t / (df + t * t)
    if y <= 0:
        return 0.5
    front = math.exp(math.lgamma(a + b) - math.lgamma(a) - math.lgamma(b) + a * math.log(x) + b * math.log(y))
    if x < (a + 1) / (a + b + 2):
        return 0.5 * front * _betacf(a, b, x) / a
    return 0.5 * (1.0 - front * _betacf(b, a, y) / b)


def k95(df):
    """The 97.5 % point of Student's t (the 95 % coverage factor) for df >= 1, non-integer allowed (below 1 as 1); the
    normal 1.96 from 1e9 on and for NaN. Newton's method on the tail by the incomplete beta function; from 1e5 degrees of
    freedom Hill's expansion in 1/df (Abramowitz and Stegun 26.7.5), where the log-gammas would cancel."""
    if not math.isfinite(df) or df >= 1e9:
        return NORMAL_975
    v = max(1.0, df)
    z = NORMAL_975
    if v >= 1e5:
        z2 = z * z
        return z + (z2 + 1) * z / (4 * v) + ((5 * z2 + 16) * z2 + 3) * z / (96 * v * v) + (((3 * z2 + 19) * z2 + 17) * z2 - 15) * z / (384 * v ** 3) \
            + ((((79 * z2 + 776) * z2 + 1482) * z2 - 1920) * z2 - 945) * z / (92160 * v ** 4)
    lc = math.lgamma((v + 1) / 2) - math.lgamma(v / 2) - 0.5 * math.log(v * math.pi)
    t = z + (z * z + 1) * z / (4 * v)
    for _ in range(100):
        f = t_upper(t, v) - 0.025
        pdf = math.exp(lc - (v + 1) / 2 * math.log1p(t * t / v))
        step = f / pdf
        t += step
        if abs(step) <= 1e-15 * t:
            break
    return t


# ── The visits ───────────────────────────────────────────────────────────────────────────────────────────────────

def read_visits(path):
    with open(path, newline="", encoding="utf-8-sig") as f:
        rows = list(csv.DictReader(f))
    if not rows:
        sys.exit(f"{path}: no visits")
    # The heads of a log that is a ratio to its reference say V/V; the numbers are used as they are.
    rows = [{k.replace("V or V/V", "V").replace("(V/V", "(V") if k else k: v for k, v in r.items()} for r in rows]
    missing = [c for c in COLUMNS if c not in rows[0]]
    if missing:
        sys.exit(f"{path}: not a visit CSV of the INL & DNL analyser (no column {', '.join(missing)})")
    return rows


def number(text):
    try:
        return float(text)
    except ValueError:
        return math.nan


def records(rows, log):
    """The analyser's observations of one log: per visit that holds a level, once per run it belongs to (the column
    "In runs"; run -1 outside runs): visit, code, run (0-based), readings, mean and its standard error. A pair's rows
    are its matched visits (Role "matched": P - N over the readings paired in time, on P's codes and runs). When no run
    could be aligned the levels are the visits' own clusters (Role "outside-run")."""
    mine = [r for r in rows if r["Log"] == log and r["Code"] != ""]
    roles = ("run", "matched") if any(r["Role"] in ("run", "matched") for r in mine) else ("outside-run",)
    out = []
    for r in mine:
        if r["Role"] not in roles:
            continue
        n, mean, se = int(r["Readings used"] or 0), number(r["Mean (V)"]), number(r["u (V)"])
        if n <= 0 or not math.isfinite(mean) or not math.isfinite(se):
            continue
        runs = (r.get("In runs") or r["Run"] or "").split()
        for run in ([int(k) - 1 for k in runs] or [-1]):
            out.append({"visit": int(r["Visit"]), "code": int(r["Code"]), "run": run, "n": n, "mean": mean, "se": se})
    return out


def select(recs, include, fits=None):
    """Per code its observations, each (visit, code) once from its first included run; "fits" maps a run onto the pool."""
    by_code, seen = {}, set()
    for r in recs:
        if not include(r["run"]) or (r["visit"], r["code"]) in seen:
            continue
        seen.add((r["visit"], r["code"]))
        o = dict(r)
        if fits is not None and r["run"] >= 0 and fits.get(r["run"]) is not None:
            a, b = fits[r["run"]]
            o["mean"] = (r["mean"] - a) / b
            o["se"] = r["se"] / abs(b)
        by_code.setdefault(r["code"], []).append(o)
    return by_code


# ── Levels and the run-to-run terms (D8, D23) ────────────────────────────────────────────────────────────────────

def visit_df(n):
    """A visit's standard error: batch means from four batches of ceil(sqrt(n)) readings up, else sigma/sqrt(n)."""
    b = math.ceil(math.sqrt(n))
    m = n // b
    return m - 1 if m >= 4 else max(1, n - 1)


def ws(var, den):
    """Welch-Satterthwaite: var^2 / sum(var_i^2/df_i)."""
    return var * var / den if den > 0 else math.inf


def moments(obs, weights):
    """One code: the weighted mean, its within SE and df, sum(w^2)/(sum w)^2, and the run-to-run variance per visit by the
    method of moments (the visit means' sample variance less their mean SE^2)."""
    n = np.array([o["n"] for o in obs], dtype=float)
    x = np.array([o["mean"] for o in obs], dtype=float)
    se = np.array([o["se"] for o in obs], dtype=float)
    w = n if weights == "readings" else np.ones_like(n)
    W = w.sum()
    ci = (w * se) ** 2
    dfs = np.array([visit_df(int(k)) for k in n], dtype=float)
    v = len(obs)
    return {"value": (w * x).sum() / W, "seW": math.sqrt(ci.sum()) / W,
            "dfW": ci.sum() ** 2 / (ci ** 2 / dfs).sum() if (ci ** 2).sum() > 0 else dfs.sum(),
            "g": (w ** 2).sum() / W ** 2, "v": v, "own": x.var(ddof=1) - (se ** 2).mean() if v >= 2 else math.nan}


def pooled(items):
    num = sum((s["v"] - 1) * s["own"] for s in items if s["v"] >= 2)
    den = sum(s["v"] - 1 for s in items if s["v"] >= 2)
    return (max(0.0, num / den), den) if den > 0 else (0.0, 0)


def run_term(v, own, pool):
    """A code's own run-to-run estimate when it is at least the pooled one, else the pooled one, else none."""
    if v >= 2 and not own < pool[0]:
        return max(0.0, own), v - 1, "between"
    if pool[1] > 0:
        return pool[0], pool[1], "pooled"
    return 0.0, math.inf, "within"


def levels(by_x, by_z, weights):
    """Levels with u (run-to-run on the combined values) and the shape parts (on the values after each run's line)."""
    codes = sorted(by_x)
    mx = [moments(by_x[c], weights) for c in codes]
    mz = [moments(by_z[c], weights) for c in codes]
    px, pz = pooled(mx), pooled(mz)
    out = []
    for c, x, z in zip(codes, mx, mz):
        tx, dfx, _ = run_term(x["v"], x["own"], px)
        tz, dfz, fz = run_term(z["v"], z["own"], pz)
        rx, rz = tx * x["g"], tz * z["g"]
        u2 = x["seW"] ** 2 + rx
        den = x["seW"] ** 4 / x["dfW"] + (rx * rx / dfx if rx > 0 and math.isfinite(dfx) else 0)
        out.append({"code": c, "value": x["value"], "u": math.sqrt(u2), "df": ws(u2, den), "seW": x["seW"], "readings": int(sum(o["n"] for o in by_x[c])),
                    "visits": len(by_x[c]), "w": z["seW"] ** 2, "wDf": z["dfW"], "o": rz if fz == "between" else 0.0, "oDf": dfz,
                    "p": rz if fz == "pooled" else 0.0, "g": z["g"]})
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
    """Per step: the runs' own steps after their fits; the largest of its own estimate, its carry order's pooled one and
    the second smallest of the orders' estimates (the DNL bars' run-to-run term, D23)."""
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


def line_fit(x, y):
    if len(x) < 3:
        return None
    dx = x - x.mean()
    sxx = (dx * dx).sum()
    if not sxx > 0:
        return None
    b = (dx * (y - y.mean())).sum() / sxx
    return (y.mean() - b * x.mean(), b)


def normalise(by_x, own_runs, weights, max_passes=200, tol=1e-13):
    """D9 normalised: every run fitted by least squares onto the pool (3 or more common codes), its visits mapped back by
    z = (v - a)/b and pooled again until no level moves more than tol times the largest |level|, each pass put back in
    the frame of the first pool. Returns {run: (a, b)}; the error bars use it for the shape observations either way."""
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


# ── The run model (the INL bars with two or more runs) ───────────────────────────────────────────────────────────

def run_model(by_z, weights, bit_model):
    """Each run's levels after its own line deviate from the mean over the runs holding a code; per run least squares of
    the deviations on the bit design (the columns the shared codes tell apart) gives beta_r, Sigma their sample covariance
    (R - 1 df) and psi the residual variance on (N - R p)(R - 1)/R df; W each run's (or lone visit's) share of a pooled
    level. None below two fitted runs."""
    codes = sorted(by_z)
    L = len(codes)
    if L < 2 or any(c < 0 or c != int(c) for c in codes):
        return None
    bits = (bit_model or {}).get("bits") or max(1, math.ceil(math.log2(max(codes) + 1)))
    if max(codes) >= 2 ** bits:
        return None
    s = max(0, min(int((bit_model or {}).get("thermometer_msbs", 0)), 8, bits))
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
    Wn, Z, S2, DF = np.zeros((G, L)), np.full((G, L), np.nan), np.zeros((G, L)), np.zeros((G, L))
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
    present = Wn > 0
    use_psi = present & ((psi >= S2) | ~(S2 > 0))
    return {"W": W, "X": X, "Sig": Sig, "R": R, "psi": psi, "dfPsi": df_res if df_res > 0 else 0.0, "eta": np.where(use_psi, psi, S2) * present,
            "etaDf": np.where(use_psi, df_res if df_res > 0 else 0.0, DF), "usePsi": use_psi, "present": present}


def rm_var(rm, C):
    """Rows C (n x L), each a linear function of the levels: the run model's variance and sum(var^2/df) of its terms
    (t(R - 1) when the runs' term is the larger, else Welch-Satterthwaite)."""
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


# ── Lines, DNL, INL and their 95 % bars ──────────────────────────────────────────────────────────────────────────

def line_numbers(c, V, q, a, rows, T, A, P, pool_df, dnl_var, dnl_den, drift=None, rm=None):
    """DNL per step and INL per code against the line (q, a); INL = rows . V / q. Bars: k u with u from the levels'
    terms (D23) or the run model's ("rm"), and with "drift" the pooled - normalised difference joined at 1.96."""
    span = np.diff(c)
    dnl = np.diff(V) / (span * q) - 1
    inl = (V - (a + c * q)) / q
    R2 = rows ** 2
    var = R2 @ T
    pp = R2 @ P
    den = (R2 ** 2) @ A + (pp ** 2 / pool_df if pool_df and math.isfinite(pool_df) else 0)
    if rm is not None:
        var, den = rm
    inl_a = np.maximum(0.0, var) / q ** 2
    dnl_a = dnl_var / (span * q) ** 2
    di = drift[0] if drift else np.zeros_like(inl)
    dd = drift[1] if drift else np.zeros_like(dnl)
    if rm is None:
        inl_k = [k95(ws(inl_a[i] + di[i] ** 2, den[i] / q ** 4)) for i in range(len(c))]
        dnl_k = [k95(ws(dnl_a[i] + dd[i] ** 2, dnl_den[i] / (span[i] * q) ** 4)) for i in range(len(span))]
    else:
        def join(a_, d_, den_):
            t = k95(ws(a_, den_))
            return math.sqrt(t * t * a_ + NORMAL_975 ** 2 * d_ ** 2) / math.sqrt(a_ + d_ ** 2) if d_ and a_ + d_ ** 2 > 0 else t
        inl_k = [join(inl_a[i], di[i], den[i] / q ** 4) for i in range(len(c))]
        dnl_k = [join(dnl_a[i], dd[i], dnl_den[i] / (span[i] * q) ** 4) for i in range(len(span))]
    rms = math.sqrt((span * dnl ** 2).sum() / span.sum())
    return {"lsb": q, "zero": a, "dnl": dnl, "dnlU95": np.sqrt(dnl_a + dd ** 2) * np.array(dnl_k), "inl": inl,
            "inlU95": np.sqrt(inl_a + di ** 2) * np.array(inl_k), "rms": rms}


def lines(lv, pool_df, steps, against=None, rm=None):
    """The end-point and best-fit lines of the levels with their bars (the run model's INL bars when "rm")."""
    c = np.array([l["code"] for l in lv], dtype=float)
    V = np.array([l["value"] for l in lv])
    L = len(c)
    eye = np.eye(L)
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
    qT = (V[-1] - V[0]) / (c[-1] - c[0])
    f = (c - c[0]) / (c[-1] - c[0])
    rowsT = eye.copy()
    rowsT[:, 0] -= 1 - f
    rowsT[:, -1] -= f
    rowsT[0, :] = 0.0
    rowsT[-1, :] = 0.0
    X = np.column_stack([np.ones(L), c])
    coef, *_ = np.linalg.lstsq(X, V, rcond=None)
    H = X @ np.linalg.inv(X.T @ X) @ X.T
    out = {}
    for kind, q, a0, rows in (("terminal", qT, V[0] - c[0] * qT, rowsT), ("best", coef[1], coef[0], eye - H)):
        base = line_numbers(c, V, q, a0, rows, T, A, P, pool_df, dv, dd)
        if kind == "terminal":
            base["inl"][0] = base["inl"][-1] = 0.0
        d = None
        if against is not None:
            ai = dict(zip(against["codes"], against[kind]["inl"]))
            ad = dict(zip(zip(against["codes"][:-1], against["codes"][1:]), against[kind]["dnl"]))
            d = (np.array([base["inl"][i] - ai.get(c[i], base["inl"][i]) for i in range(L)]),
                 np.array([base["dnl"][i] - ad.get((c[i], c[i + 1]), base["dnl"][i]) for i in range(L - 1)]))
        r = line_numbers(c, V, q, a0, rows, T, A, P, pool_df, dv, dd, d, rm_var(rm, rows) if rm is not None else None)
        if kind == "terminal":
            r["inl"][0] = r["inl"][-1] = 0.0
        out[kind] = r
    out["codes"] = c
    return out


def analyse(recs, counted, weights, combine, code_step, bit_model):
    """The analyser's Codes table of one log (or a pair's matched differential) from its observations: levels (pooled
    or normalised, D8, D9), both lines with DNL, INL and their 95 % bars (D23, the run model K6c)."""
    include = (lambda r: True) if counted is None else (lambda r, s=set(k - 1 for k in counted): r < 0 or r in s)
    by_x = select(recs, include)
    if len(by_x) < 2:
        return None
    runs = sorted(set(r["run"] for r in recs if r["run"] >= 0))
    own_runs = {}
    for run in runs:
        mine = select(recs, lambda r, run=run: r == run)
        if mine:
            own_runs[run] = levels(mine, mine, weights)
    fits = normalise(by_x, own_runs, weights)
    by_z = select(recs, include, fits)
    lv, pool_df = levels(by_z if combine == "normalised" else by_x, by_z, weights)
    in_runs = [r for r in own_runs if include(r)]
    run_levels = []
    for r in in_runs:
        a, b = fits.get(r, (0.0, 1.0))
        run_levels.append({l["code"]: ((l["value"] - a) / b, (l["seW"] / b) ** 2) for l in own_runs[r][0]})
    codes = [l["code"] for l in lv]
    steps = step_terms(codes, run_levels, {l["code"]: l for l in lv}, code_step)
    sets = set(tuple(l["code"] for l in own_runs[r][0]) for r in in_runs)
    against = None
    if combine == "pooled" and len(in_runs) >= 2 and any(r in fits for r in in_runs) and len(sets) > 1:
        lz, zdf = levels(by_z, by_z, weights)
        against = lines(lz, zdf, None)
    rm = run_model(by_z, weights, bit_model) if len(in_runs) >= 2 else None
    out = lines(lv, pool_df, steps, against, rm)
    out["levels"] = lv
    out["runs"] = len(in_runs)
    out["model"] = rm
    return out


def extreme(values):
    """Index of the largest |value| (the first on a tie)."""
    best = -1
    for i, v in enumerate(values):
        if math.isfinite(v) and (best < 0 or abs(v) > abs(values[best])):
            best = i
    return best


def main():
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("visits", nargs="?", default=VISITS_FILE)
    p.add_argument("--log", action="append", help="only this log or pair (repeat for more); default every one in the file")
    p.add_argument("--line", choices=("terminal", "best"), default=LINE)
    p.add_argument("--weights", choices=("readings", "visits"), default=WEIGHTS)
    p.add_argument("--combine", choices=("pooled", "normalised"), default=COMBINE)
    p.add_argument("--all-runs", action="store_true", help="count every run, not only those the analyser counted")
    p.add_argument("--out", help="write the per-code table as CSV here")
    a = p.parse_args()
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(errors="replace")  # a console without the pair's minus sign prints "?" for it
    rows = read_visits(a.visits)
    names = a.log or list(dict.fromkeys(r["Log"] for r in rows))
    out = []
    units = set()
    for log in names:
        counted = None if a.all_runs else COUNTED_RUNS.get(log)
        setup = ANALYSIS.get(log, {})
        unit = setup.get("unit", "V")
        units.add(unit)
        t = analyse(records(rows, log), counted, a.weights, a.combine, setup.get("code_step", 1), setup.get("bit_model"))
        if t is None:
            print(f"{log}: fewer than two codes measured")
            continue
        lv, codes, T, B = t["levels"], t["codes"], t["terminal"], t["best"]
        C = T if a.line == "terminal" else B
        kind = "matched differential" if setup.get("pair") else "log"
        print(f"\n{log} ({kind}): {len(lv)} codes, {sum(l['visits'] for l in lv)} visits, {sum(l['readings'] for l in lv)} readings, weights {a.weights}, {a.combine}, {t['runs']} runs counted")
        link = ANALYSER_LINKS.get(log) or {}
        if link.get("drift") and link["drift"]["shown"]:
            print(f"NOTE {log}: the analyser showed its drift-corrected table; these numbers are its pooled table (without the drift model)")
        if link.get("reference"):
            print(f"NOTE {log}: the means are the readings as {link['reference']['mode']} to the reference log {link['reference']['log']}, as in the analyser")
        if setup.get("pair") and setup.get("differential") == "pooled":
            print(f"NOTE {log}: the analyser showed the differential pooled separately (P's table less N's); these numbers are the matched one")
        rm = t["model"]
        if rm is not None:
            print(f"Run model: {rm['R']} runs, {rm['X'].shape[1]} columns, residual sd {math.sqrt(rm['psi']):.4g} {unit} on {rm['dfPsi']:.4g} df")
        else:
            print("Run model: fewer than two runs fitted; the INL bars are D23's")
        print(f"{'Code':>6} {f'Level ({unit})':>14} {'DNL (LSB)':>10} {'+-95 %':>8} {'INL end-point':>14} {'INL best fit':>13} {'+-95 %':>8} {'Visits':>6}")
        for i, c in enumerate(codes):
            d = f"{C['dnl'][i - 1]:10.4f} {C['dnlU95'][i - 1]:8.4f}" if i else " " * 19
            print(f"{int(c):6d} {lv[i]['value']:14.9f} {d} {T['inl'][i]:14.4f} {B['inl'][i]:13.4f} {C['inlU95'][i]:8.4f} {lv[i]['visits']:6d}")
            out.append((log, int(c), lv[i]["value"], C["dnl"][i - 1] if i else math.nan, C["dnlU95"][i - 1] if i else math.nan, T["inl"][i], B["inl"][i],
                        C["inlU95"][i], lv[i]["visits"], lv[i]["readings"]))
        for name, L in (("end-point", T), ("best-fit", B)):
            di, ii = extreme(L["dnl"]), extreme(L["inl"])
            print(f"SUMMARY {log} {name}: LSB={float(L['lsb'])!r} {unit} zero={float(L['zero'])!r} {unit} maxDNL={float(L['dnl'][di])!r} U95={float(L['dnlU95'][di])!r} "
                  f"step={int(codes[di])}->{int(codes[di + 1])} maxINL={float(L['inl'][ii])!r} U95={float(L['inlU95'][ii])!r} code={int(codes[ii])} rmsDNL={L['rms']!r}")
        chosen = "end-point" if a.line == "terminal" else "best-fit"
        print(f"({chosen} is the line the analyser showed; DNL and the bars in the table are against it)")
    if a.out:
        with open(a.out, "w", newline="", encoding="utf-8") as f:
            w = csv.writer(f)
            w.writerow(["Log", "Code", f"Level ({' or '.join(sorted(units))})", "DNL (LSB)", "DNL U95 (LSB)", "INL end-point (LSB)", "INL best fit (LSB)", "INL U95 (LSB)", "Visits", "Readings"])
            fin = lambda v: repr(float(v)) if math.isfinite(v) else ""
            for r in out:
                w.writerow([r[0], r[1], repr(r[2]), fin(r[3]), fin(r[4]), fin(r[5]), fin(r[6]), fin(r[7]), r[8], r[9]])


if __name__ == "__main__":
    main()
`;
