/**
 * K23 (BL407): the Python of the ADC script (adcScript.ts picks the parts a test uses). Written from the definitions of
 * docs/inl-dnl/research-methods.md §2–3 and not after the engine's code: every standard uncertainty is that of a weighted
 * sum of levels, found from the samples or steps themselves in one pass, where the engine carries a covariance shape
 * through each line. scripts/harness/inl/py-adc.mjs runs it against the engine.
 */

const py = String.raw;

export const P = {
  docSine: py`Recomputes a sine's code density test from the samples per code (IEEE 1241, eq. 27).

The share F[k] of the samples below code k gives level k on a sine of amplitude 1 about 0: tau[k] = -cos(pi F[k]).
On the code scale the first level is at 0.5 and the last at M - 1.5, which gives the sine's amplitude and centre in
LSB; with the amplitude typed the levels are centre + amplitude tau[k] in the input's unit.
The sine that the analyser can also fit to the readings in time is not here: the CSV has no times.
`,
  docRamp: py`Recomputes a ramp's code density test from the samples per code (IEEE 1241, eq. 20).

An ideal ADC gives every code but the first and last the same count. Level k is at 0.5 plus the samples in the codes
1 ... k - 1 over that ideal count, on the code scale; with the ramp's ends typed it lies where the share of all samples
below code k puts it along the ramp, in the input's unit.
`,
  docSteps: py`Recomputes a test with a stepped input from the readings of each code at each input step.

The share of a step's readings at or above code k goes from 0 to 1 as the input passes level k.
`,
  docMean: py`Level k is the balance point of that rise: the shares are joined by straight lines from step to step, and T[k] is
the last input less the area under them (where the share is 1/2, when the noise is symmetric).
`,
  docHalf: py`Level k is where it passes 1/2, on a logistic curve with a quadratic exponent fitted (by maximum likelihood) to the
steps around it.
`,
  docHysteresis: py`A level with too few steps inside its rise gets the width of a step in its uncertainty, dx^2/12.

Hysteresis is the analyser's own definition: each level found from the steps reached with the input rising, less the
same level found from the steps reached with it falling.
`,
  docLines: py`
Line: through the first and last level (terminal) or by least squares over all of them (best-fit). Its slope is the LSB.
DNL[k] = (T[k + 1] - T[k]) / LSB - 1 for code k; INL[k] = (T[k] - the line at k) / LSB for the level into code k.
A code is missing when its DNL on the terminal line is -0.9 LSB or less (IEEE 1241, eq. 44).
Gain error = (M - 2) (|LSB| - Q) / Q with Q = FULL_SCALE / M. Offset error = the line at the first level less that
level's ideal place, RANGE_LOW + Q / 2.
Uncertainties: the readings of a bin or a step are random draws, so the variance of a weighted sum of levels is that of
the weight each reading carries. The LSB that a value is divided by is taken as exact.
`,
  imports: py`import argparse
import csv
import json
import math
import sys

import numpy as np
`,
  readCsv: py`

def read_csv(path, *names):
    """The columns with these names (a unit in brackets may follow), as arrays."""
    with open(path, newline="", encoding="utf-8-sig") as f:
        first = f.readline().rstrip("\r\n")
        sep = "\t" if "\t" in first else ","
        head = next(csv.reader([first], delimiter=sep))
        rows = [r for r in csv.reader(f, delimiter=sep) if r]
    where = []
    for name in names:
        found = [i for i, h in enumerate(head) if h == name or h.startswith(name + " (")]
        if not found:
            raise SystemExit(f"{path} has no column {name}; it has {', '.join(head)}")
        where.append(found[0])
    return [np.array([float(r[i]) for r in rows]) for i in where]


def code_index(code, path):
    k = np.rint(code).astype(int) - CODE_MIN
    if k.min() < 0 or k.max() >= M:
        raise SystemExit(f"{path} has codes outside {CODE_MIN} to {CODE_MIN + M - 1}")
    return k
`,
  readCounts: py`

def read_counts(path):
    """Samples per code."""
    code, samples = read_csv(path, "Code", "Samples")
    return np.bincount(code_index(code, path), weights=samples, minlength=M)
`,
  spreadHist: py`

def spread(c, slope, counts):
    """Standard uncertainty of sum(c[k] T[k]), when T[k] moves by slope[k] per unit of the share of samples below code k:
    a sample in code b moves every level above b, so it carries the sum of c slope over those."""
    weight = np.append(np.cumsum((c * slope)[::-1])[::-1][1:], 0.0)
    p = counts / counts.sum()
    mean = np.sum(p * weight)
    return math.sqrt(np.sum(p * (weight - mean) ** 2) / counts.sum())
`,
  lines: py`

def unit(k):
    e = np.zeros(M)
    e[k] = 1.0
    return e


def fit_line(T, kind):
    """The line's slope and its value at the first level, each with its weights on the levels."""
    k = np.flatnonzero(np.isfinite(T))
    slope_w, first_w = np.zeros(M), np.zeros(M)
    if kind == "terminal":
        a, b = k[0], k[-1]
        slope_w[b], slope_w[a] = 1 / (b - a), -1 / (b - a)
        first_w = unit(a) + (1 - a) * slope_w
    else:
        d = k - k.mean()
        slope_w[k] = d / np.sum(d * d)
        first_w[k] = 1 / len(k) + (1 - k.mean()) * slope_w[k]
    t0 = T[k[0]]  # differences keep the digits
    lsb = np.sum(slope_w[k] * (T[k] - t0))
    first = t0 + np.sum(first_w[k] * (T[k] - t0))
    return {"lsb": lsb, "first": first, "lsb_w": slope_w, "first_w": first_w}


def linearity(T, line):
    dnl = np.full(M, np.nan)
    dnl[1:M - 1] = (T[2:] - T[1:M - 1]) / line["lsb"] - 1
    inl = (T - line["first"]) / line["lsb"] - (np.arange(M) - 1)
    return dnl, inl


def largest(values):
    """The index of the largest magnitude."""
    return int(np.argmax(np.where(np.isfinite(values), np.abs(values), -1.0)))


def results(T, kind, u_of):
    """The largest DNL and INL (value, standard uncertainty, code), the RMS DNL and the missing codes; u_of(c) gives the
    standard uncertainty of sum(c[k] T[k])."""
    line = fit_line(T, kind)
    dnl, inl = linearity(T, line)
    i, j, size = largest(dnl), largest(inl), abs(line["lsb"])
    ends, _ = linearity(T, fit_line(T, "terminal"))
    out = {
        "max_dnl": [dnl[i], u_of(unit(i + 1) - unit(i)) / size, CODE_MIN + i],
        "max_inl": [inl[j], u_of(unit(j) - line["first_w"] - (j - 1) * line["lsb_w"]) / size, CODE_MIN + j],
        "rms_dnl": math.sqrt(np.nanmean(dnl ** 2)),
        "missing": [int(CODE_MIN + k) for k in range(1, M - 1) if ends[k] <= -0.9],
    }
    return out, dnl, inl


def errors(T, kind, u_of):
    """LSB, gain and offset errors in the input's unit, in ideal LSB and in % of the full scale (value, uncertainty)."""
    line = fit_line(T, kind)
    b, first = line["lsb"], line["first"]
    b_u = u_of(line["lsb_w"])
    out = {"lsb": [b, b_u], "gain": None, "offset": None}
    if FULL_SCALE is None or not (np.isfinite(T[1]) and np.isfinite(T[M - 1])):
        return out  # a gain error needs the full scale and both end levels
    q = FULL_SCALE / M
    gain, gain_u = (M - 2) * (abs(b) - q) / q, (M - 2) * b_u / q
    out["gain"] = {"lsb": [gain, gain_u], "pct": [100 * gain / M, 100 * gain_u / M]}
    if RANGE_LOW is not None:
        ideal = RANGE_LOW + math.copysign(q / 2, b)
        off, off_u = first - ideal, u_of(line["first_w"])
        g = q / abs(b)  # IEEE 1241 gives the two as a gain G and an offset V_os (eq. 37, 38)
        out["offset"] = {
            "value": [off, off_u], "lsb": [off / q, off_u / q], "pct": [100 * off / FULL_SCALE, 100 * off_u / FULL_SCALE],
            "G": [g, g * b_u / abs(b)], "V_os": [ideal - g * first, g * u_of(line["first_w"] - first / b * line["lsb_w"])],
        }
    return out
`,
  sine: py`

def analyse(counts, kind):
    share = np.append(np.nan, np.cumsum(counts)[:-1] / counts.sum())
    tau = -np.cos(math.pi * share)
    slope = math.pi * np.sin(math.pi * np.nan_to_num(share))
    # The code scale: T[1] = 0.5 and T[M - 1] = M - 1.5.
    amplitude = (M - 2) / (tau[M - 1] - tau[1])
    centre = 0.5 - amplitude * tau[1]
    T = centre + amplitude * tau
    u_of = lambda c: amplitude * spread(c, slope, counts)
    out, dnl, inl = results(T, kind, u_of)
    # The two end levels set the amplitude and the centre: dA = -A (dT[M - 1] - dT[1]) / (M - 2), dC = -dT[1] - tau[1] dA.
    amplitude_w = amplitude / (M - 2) * (unit(1) - unit(M - 1))
    out["amplitude"] = [amplitude, u_of(amplitude_w)]
    out["sine_offset"] = [centre - (M - 1) / 2, u_of(-unit(1) - tau[1] * amplitude_w)]
    out["overdrive"] = [amplitude * (1 + tau[1]), amplitude * (1 - tau[M - 1])]
    out["known_to"] = 2.5758293035489 * math.sqrt(math.pi * M / 2 / counts.sum())
    volts = None
    if SINE and counts[0] > 0 and counts[M - 1] > 0:
        about = SINE["centre"] or 0.0
        volts = about + SINE["amplitude"] * tau
        rel = SINE["u"] / SINE["amplitude"]
        # The amplitude's own uncertainty moves every level about the centre together.
        out.update(errors(volts, kind, lambda c: math.hypot(SINE["amplitude"] * spread(c, slope, counts), rel * np.nansum(c * (volts - about)))))
        if SINE["centre"] is None:
            out["offset"] = None  # the levels are counted from the sine's centre
    return T, volts, dnl, inl, out
`,
  ramp: py`

def analyse(counts, kind):
    inner = counts.copy()
    inner[[0, M - 1]] = 0  # the end codes also hold what lies outside the range
    share = np.append(np.nan, np.cumsum(inner)[:-1] / inner.sum())
    ones = np.append(0.0, np.ones(M - 1))
    T = 0.5 + (M - 2) * share
    out, dnl, inl = results(T, kind, lambda c: (M - 2) * spread(c, ones, inner))
    ideal = inner.sum() / (M - 2)
    out["range"] = [0.5 - counts[0] / ideal, M - 1.5 + counts[M - 1] / ideal]
    out["known_to"] = 2.5758293035489 / math.sqrt(ideal)
    volts = None
    if RAMP and counts[0] > 0 and counts[M - 1] > 0:
        span = RAMP["to"] - RAMP["from"]
        volts = RAMP["from"] + span * np.append(np.nan, np.cumsum(counts)[:-1] / counts.sum())
        # The span's own uncertainty moves every level about the ramp's start together.
        out.update(errors(volts, kind, lambda c: math.hypot(span * spread(c, ones, counts), RAMP["u"] / span * np.nansum(c * (volts - RAMP["from"])))))
    return T, volts, dnl, inl, out
`,
  readSteps: py`

def read_steps(path):
    """The steps in time order: mean input, readings, lowest code, and the shares of the readings at or above each code
    after the lowest up to the highest."""
    step, x, code, n = read_csv(path, "Step", "Input", "Code", "Readings")
    k = code_index(code, path)
    steps = []
    for rows in np.split(np.arange(len(step)), np.flatnonzero(np.diff(step)) + 1):
        lo = k[rows].min()
        count = np.bincount(k[rows] - lo, weights=n[rows])
        steps.append({"x": x[rows[0]], "n": count.sum(), "lo": lo, "shares": np.cumsum(count[::-1])[::-1][1:] / count.sum()})
    return steps


def inner_codes(s):
    """The codes a step's shares belong to."""
    return s["lo"] + 1 + np.arange(len(s["shares"]))
`,
  mean: py`

def levels(steps):
    """T, its variances, and the steps by input, each with the weights dT[k]/dshare of its inner codes."""
    steps = sorted(steps, key=lambda s: s["x"])
    x = np.array([s["x"] for s in steps])
    dx = np.diff(x)
    width = (np.append(dx, 0) + np.append(0, dx)) / 2  # what a step's share counts for in the area
    whole, part, var, inside, under = (np.zeros(M + 1) for _ in range(5))
    for s, w in zip(steps, width):
        k, p = inner_codes(s), s["shares"]
        whole[s["lo"]] += w  # the share is 1 for every level up to the step's lowest code
        part[k] += w * p
        var[k] += w * w * p * (1 - p) / s["n"]
        inside[k] += 1
        under[s["lo"] + 1 + np.count_nonzero(p >= 0.5)] += 1  # from this level on the share is under 1/2
        s["weights"] = np.full(len(k), -w)
    T = x[-1] - np.cumsum(whole[::-1])[::-1] - part
    under = np.cumsum(under)
    T[(under == 0) | (under == len(steps))] = np.nan  # the input does not pass this level
    T[0] = np.nan
    var[inside < 3] += np.sort(dx)[(len(dx) - 1) // 2] ** 2 / 12
    return T[:M], var[:M], steps
`,
  half: py`

def crossing(z, p, n, degree):
    """Where a logistic curve fitted to the shares p (of n readings each) at z passes 1/2: the place, its variance and its
    derivative by each share. None when the fit does not settle or does not rise through 1/2 within 1 of 0."""
    X = np.vander(z, degree + 1, increasing=True)
    a = np.zeros(degree + 1)
    a[1] = 3.4
    for _ in range(40):
        q = 1 / (1 + np.exp(-X @ a))
        w = np.maximum(1e-12, q * (1 - q)) * n
        F = X.T @ (w[:, None] * X)
        if not np.linalg.det(F) > 1e-12 * np.prod(np.diag(F)):
            return None
        step = np.linalg.solve(F, X.T @ (n * (p - q)))
        a = a + step
        moved = np.abs(step).max()
        if not moved < 1e3:
            return None
        if moved <= 1e-11 * max(1, np.abs(a).max()):
            break
    else:
        return None
    a0, a1, a2 = np.append(a, 0.0)[:3]
    if a1 <= 0 or a1 * a1 < 4 * a2 * a0:
        return None
    z0 = -2 * a0 / (a1 + math.sqrt(a1 * a1 - 4 * a2 * a0))
    slope = a1 + 2 * a2 * z0
    if abs(z0) > 1 or slope <= 0:
        return None
    at = z0 ** np.arange(degree + 1)
    side = np.linalg.solve(F, at)
    return z0, at @ side / slope ** 2, -n * (X @ side) / slope


def levels(steps):
    """T, its variances, and the steps by input, each with the weights dT[k]/dshare of its inner codes."""
    steps = sorted(steps, key=lambda s: s["x"])
    x, n, lo = (np.array([s[name] for s in steps]) for name in ("x", "n", "lo"))
    hi = lo + np.array([len(s["shares"]) for s in steps])
    G = len(steps)

    def share(j, k):
        return 1.0 if k <= lo[j] else 0.0 if k > hi[j] else steps[j]["shares"][k - lo[j] - 1]

    # Per level: the steps inside its rise, and those whose share is under 0.16, 1/2 and 0.84.
    cuts = (0.16, 0.5, 1 - 0.16)
    under, inside = np.zeros((3, M + 1), dtype=int), np.zeros(M)
    for s in steps:
        inside[inner_codes(s)] += 1
        for row, cut in zip(under, cuts):
            row[s["lo"] + 1 + np.count_nonzero(s["shares"] >= cut)] += 1
        s["weights"] = np.zeros(len(s["shares"]))
    low, mid, high = np.cumsum(under, axis=1)
    found = [k for k in range(1, M) if 0 < mid[k] < G]
    # Half the input's change from 0.16 to 0.84: about one standard deviation of the noise.
    reach = np.full(M, np.nan)
    for k in found:
        reach[k] = (x[min(G - 1, high[k] - 1)] - x[low[k]]) / 2
    dx = np.diff(x)
    coarse = np.sort(dx)[(len(dx) - 1) // 2] ** 2 / 12
    T, var = np.full(M, np.nan), np.zeros(M)
    for k in found:
        near = reach[max(1, k - 5):k + 6]
        near = np.sort(near[np.isfinite(near)])
        h = 2 * near[len(near) // 2]  # the window reaches this far from between the two steps about 1/2
        a = b = mid[k]
        centre = (x[a - 1] + x[a]) / 2
        while a > 0 and centre - x[a - 1] <= h * (1 + 1e-9):
            a -= 1
        while b < G and x[b] - centre <= h * (1 + 1e-9):
            b += 1
        j = np.arange(a, b)
        z, p = (x[j] - centre) / h, np.array([share(i, k) for i in j])
        with np.errstate(over="ignore"):
            curved = crossing(z, p, n[j], 2) if len(j) >= 6 else None
            fit = curved or (crossing(z, p, n[j], 1) if len(j) >= 3 else None)
        if fit:
            T[k], var[k], w = centre + h * fit[0], h * h * fit[1], h * fit[2]
        else:  # too few steps: a straight line between the two about 1/2
            j, w = np.array([mid[k] - 1, mid[k]]), np.zeros(2)
            pa, pb = share(j[0], k), share(j[1], k)
            wide = x[j[1]] - x[j[0]]
            T[k] = centre
            if pa < 0.5 <= pb:
                T[k] = x[j[0]] + (0.5 - pa) / (pb - pa) * wide
                w = -wide * np.array([pb - 0.5, 0.5 - pa]) / (pb - pa) ** 2
            var[k] = sum(v * v * share(i, k) * (1 - share(i, k)) / n[i] for i, v in zip(j, w))
        for i, v in zip(j, w):
            if lo[i] < k <= hi[i]:
                steps[i]["weights"][k - lo[i] - 1] = v
        if not curved or inside[k] < 3:
            var[k] += coarse
    return T, var, steps
`,
  spreadSteps: py`

def spread(c, T, var, steps, correlated):
    """Standard uncertainty of sum(c[k] T[k]). Two levels a < b share the readings of every step inside the rise of both:
    their shares p[a] and p[b] there have the covariance p[b] (1 - p[a]) / n."""
    c = np.where(np.isfinite(T), c, 0.0)
    total = np.sum(c * c * var)
    if correlated:
        for s in steps:
            v = c[inner_codes(s)] * s["weights"]
            below = np.cumsum(v * (1 - s["shares"])) - v * (1 - s["shares"])
            total += 2 * np.sum(v * s["shares"] * below) / s["n"]
    # The two levels of a missing code are one and the same: what is left of their variances is rounding.
    return math.sqrt(total) if total > 1e-12 * np.sum(c * c * var) else 0.0
`,
  runHist: py`

def run(path, kind):
    counts = read_counts(path)
    T, volts, dnl, inl, out = analyse(counts, kind)
    out["samples"] = int(counts.sum())
    out["both_ends"] = bool(counts[0] > 0 and counts[M - 1] > 0)
    return T, volts, dnl, inl, out
`,
  runSteps: py`

def run(path, kind):
    steps = read_steps(path)
    x = np.array([s["x"] for s in steps])
    mean = np.array([s["lo"] + s["shares"].sum() for s in steps])
    # On an inverting ADC the codes fall as the input rises: its levels are found along -input and turned back.
    sign = -1.0 if np.sum((x - x.mean()) * (mean - mean.mean())) < 0 else 1.0

    def solve(chosen):
        T, var, used = levels([{**s, "x": sign * s["x"]} for s in chosen])
        return sign * T, var, used

    T, var, used = solve(steps)
    u_of = lambda c: spread(c, T, var, used, CORRELATED)
    out, dnl, inl = results(T, kind, u_of)
    out.update(errors(T, kind, u_of))
    out["steps"], out["range"] = len(steps), [x.min(), x.max()]
    out["not_reached"] = [int(CODE_MIN + k) for k in range(1, M) if not np.isfinite(T[k])]
    # Hysteresis: a step belongs to the move that led to it, the first one to the move out of it.
    rising = np.diff(x) > 0
    rising = np.append(rising[:1], rising)
    out["hysteresis"] = None
    if min(rising.sum(), (~rising).sum()) >= 2:
        up, up_var, up_steps = solve([s for s, r in zip(steps, rising) if r])
        down, down_var, down_steps = solve([s for s, r in zip(steps, rising) if not r])
        H = up - down
        both = np.isfinite(H)
        if both.any():
            j, each = largest(H), both / both.sum()
            size = abs(fit_line(T, "terminal")["lsb"])
            mean_u = math.hypot(spread(each, H, up_var, up_steps, True), spread(each, H, down_var, down_steps, True))
            out["hysteresis"] = {"max": [H[j] / size, math.sqrt(up_var[j] + down_var[j]) / size, CODE_MIN + j], "mean": [H[both].mean() / size, mean_u / size]}
    return T, None, dnl, inl, out
`,
  show: py`

def show(out, kind):
    pm = lambda v: f"{v[0]:+.3f} +- {K * v[1]:.3f}"
    sig = lambda v: f"{v:.6g} {UNIT}".rstrip()
    row = lambda name, text: print(f"  {name:<15} {text}")
    print(f"{NAME}: {BITS} bits, codes {CODE_MIN} to {CODE_MIN + M - 1}, against the {'end-point' if kind == 'terminal' else 'best-fit'} line")
    row("Max |DNL|", f"{pm(out['max_dnl'])} LSB at code {out['max_dnl'][2]}")
    row("Max |INL|", f"{pm(out['max_inl'])} LSB at code {out['max_inl'][2]}")
    row("Missing codes", f"{len(out['missing'])}: {', '.join(map(str, out['missing'][:8]))}{' ...' if len(out['missing']) > 8 else ''}" if out["missing"] else "none")
    row("RMS DNL", f"{out['rms_dnl']:.3f} LSB")
    if "steps" in out:
        row("Input", f"{out['steps']} steps from {sig(out['range'][0])} to {sig(out['range'][1])}")
        if out["not_reached"]:
            row("Not reached", f"{len(out['not_reached'])} levels, codes {out['not_reached'][0]} to {out['not_reached'][-1]}")
        h = out["hysteresis"]
        row("Hysteresis", f"{pm(h['max'])} LSB at code {h['max'][2]}, mean {pm(h['mean'])} LSB" if h else "not known: no level was passed both ways")
    else:
        if "amplitude" in out:
            row("Sine amplitude", f"{pm(out['amplitude'])} LSB")
            row("Sine offset", f"{pm(out['sine_offset'])} LSB from mid-scale")
        else:
            row("Input range", f"{out['range'][0]:.2f} to {out['range'][1]:.2f} LSB")
        row("DNL known to", f"+-{out['known_to']:.3f} LSB (99 % of codes)")
        row("Samples", str(out["samples"]))
        if not out["both_ends"]:
            row("Note", "an end code has no samples, so the level next to it is not known")
    if "lsb" in out:
        row("LSB", f"{sig(out['lsb'][0])} +- {sig(K * out['lsb'][1])}")
    gain, offset = out.get("gain"), out.get("offset")
    row("Gain error", f"{pm(gain['lsb'])} LSB, {pm(gain['pct'])} % FS" if gain else "not known: it needs the full scale, both end levels and a histogram's input typed")
    row("Offset error", f"{pm(offset['lsb'])} LSB, {pm(offset['pct'])} % FS, {sig(offset['value'][0])}" if offset else "not known: it needs what the gain error needs, the start of the range and a sine's centre")
`,
  main: py`

def main():
    p = argparse.ArgumentParser(description="An ADC test recomputed from the INL & DNL analyser's CSV")
    p.add_argument("csv", nargs="?", default=CSV_FILE)
    p.add_argument("--line", choices=("terminal", "best-fit"), default=LINE)
    p.add_argument("--out", help="write the level, DNL and INL of every code as CSV here")
    p.add_argument("--json", action="store_true", help="print the numbers in full, each with its standard uncertainty")
    a = p.parse_args()
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(errors="replace")  # a console without a character of the log's name prints "?" for it
    T, volts, dnl, inl, out = run(a.csv, a.line)
    if a.json:
        print(json.dumps(out, default=float))
    else:
        show(out, a.line)
    if a.out:
        cell = lambda v: repr(float(v)) if math.isfinite(v) else ""
        with open(a.out, "w", newline="", encoding="utf-8") as f:
            w = csv.writer(f)
            scale = "LSB" if "samples" in out else UNIT
            w.writerow(["Code", f"Transition ({scale})", *([] if volts is None else [f"Transition ({UNIT})"]), "DNL (LSB)", "INL (LSB)"])
            for k in range(M):
                w.writerow([CODE_MIN + k, cell(T[k]), *([] if volts is None else [cell(volts[k])]), cell(dnl[k]), cell(inl[k])])


if __name__ == "__main__":
    main()
`,
} as const;
