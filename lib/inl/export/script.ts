/**
 * L9b (F31): a standalone Python script that recomputes the per-code table from the exported visit CSV
 * (`<logs>_visits.csv`, header in tables.ts `visitsText`) with numpy alone: per log, each code's pooled level (D8: the
 * mean of its visits' means weighted by readings used, or equal weights per visit), the end-point and best-fit lines
 * with their LSB, DNL per step (its span counted) and INL per code, RMS DNL and the largest |DNL| and |INL| with their
 * codes, printed as a table and a summary, and optionally written as a CSV. The analyser's own choices (the weights,
 * the line, the runs that count per log) are written into the script as its defaults. Written from the definitions of
 * research-methods.md §2 as scripts/harness/inl/ref.py is, not from lib/inl/linearity.ts.
 *
 * Every text from the visitor (log names) goes in only as a Python string literal (`pyStr`); comments carry fixed
 * text, a date and the page's commit only.
 */
import { pyStr } from '../../plotter/escape';

export interface ScriptLog {
  name: string;
  /** The counted runs (1-based, as the CSV's Run column); null: every run. */
  runs: number[] | null;
}

/** K17 (BL298): what the analyser did to a log beyond pooling its visits (names are the visitor's: written as data). */
export interface ScriptLink {
  log: string;
  /** The joint drift model: its degrees and whether its corrected table was the one shown. */
  drift: { offset: number; gain: number; shown: boolean } | null;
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
  const written = clean(s.written, /^[0-9T:.Z -]{1,40}$/);
  const commit = clean(s.commit, /^[0-9a-f]{1,40}$/);
  const head = `#!/usr/bin/env python3
# INL and DNL per code from the visit CSV of the INL & DNL analyser (written ${written}, page commit ${commit || 'unknown'}).
# Needs Python 3 and numpy only. Usage:
#     python inl_from_visits.py [visits.csv] [--log NAME] [--line terminal|best] [--weights readings|visits] [--all-runs] [--out codes.csv]
`;
  const settings = `
# The analyser's choices when this script was written (change them here or with the options).
VISITS_FILE = ${pyStr(s.visitsFile)}
PAGE = ${pyStr(s.url)}
WEIGHTS = ${pyStr(s.weights)}
LINE = ${pyStr(s.line === 'best' ? 'best' : 'terminal')}
# The runs that count per log (the CSV's Run numbers); None: every run. Only visits whose Role is "run" make levels.
COUNTED_RUNS = {
${logs}
}
`;
  // K17 (BL298): the drift model, the reference and the auxiliary log per log, as data the script reports on.
  const pyBool = (b: boolean) => (b ? 'True' : 'False');
  const int = (n: number) => (Number.isInteger(n) && n >= 0 && n < 100 ? String(n) : '0');
  const links = (s.links ?? []).filter((l) => l.drift || l.reference || l.auxiliary).map((l) => {
    const d = l.drift ? `{"offset_degree": ${int(l.drift.offset)}, "gain_degree": ${int(l.drift.gain)}, "shown": ${pyBool(l.drift.shown)}}` : 'None';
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
  if (s.combine === 'normalised') notes.push('# The analyser combined runs normalised (D9: each run fitted onto the pooled levels first); this script pools them as they are.');
  return head + BODY_DOC + settings + linkPart + (notes.length ? `${notes.join('\n')}\n` : '') + BODY;
}

const BODY_DOC = String.raw`
"""Recomputes the analyser's Codes table from its visit CSV.

What it does, per log (research-methods.md section 2 of the analyser's docs):
  level(code) = sum(w * mean) / sum(w) over the code's visits that count (Role "run", in a counted run),
  w = readings used (or 1 per visit);
  end-point line through the first and last measured codes, best-fit line by least squares over every code;
  LSB = the line's slope in V per code; DNL(step) = dV / (span * LSB) - 1 for the step from the code below
  (span = the code difference, larger than 1 across missing codes); INL(code) = (level - line(code)) / LSB,
  exactly 0 at the end-point line's two end codes; RMS DNL = sqrt(sum(span * DNL^2) / sum(span)).

What it leaves out: the error bars. The analyser's bars (D23) add the run-to-run variation, measured by the method
of moments on the codes held by two or more visits and pooled by carry order for the steps, to the within-visit
noise, with Student t coverage factors from Welch-Satterthwaite degrees of freedom; that needs the per-run tables
and scipy's t distribution, so it is not repeated here. Also left out: the differential of a P/N pair (its visits
are matched in time first), the ideal line, normalised combining of runs (D9), and the drift model and auxiliary
fit (ANALYSER_LINKS below says which logs had them).
"""
`;

const BODY = String.raw`
import argparse
import csv
import math
import sys

import numpy as np

COLUMNS = ("Log", "Visit", "Run", "Code", "Readings used", "Mean (V)", "u (V)", "Role")


def read_visits(path):
    with open(path, newline="", encoding="utf-8-sig") as f:
        rows = list(csv.DictReader(f))
    if not rows:
        sys.exit(f"{path}: no visits")
    missing = [c for c in COLUMNS if c not in rows[0]]
    if missing:
        sys.exit(f"{path}: not a visit CSV of the INL & DNL analyser (no column {', '.join(missing)})")
    return rows


def number(text):
    try:
        v = float(text)
    except ValueError:
        return math.nan
    return v


def levels(rows, log, runs, weights):
    """Per code: the pooled level, the visits and readings that made it (each visit once)."""
    by_code, seen = {}, set()
    for r in rows:
        if r["Log"] != log or r["Code"] == "" or r["Role"] != "run":
            continue
        run = int(r["Run"]) if r["Run"] else 0
        if run and runs is not None and run not in runs:
            continue
        n, mean, u = int(r["Readings used"] or 0), number(r["Mean (V)"]), number(r["u (V)"])
        if n <= 0 or not math.isfinite(mean) or not math.isfinite(u) or r["Visit"] in seen:
            continue
        seen.add(r["Visit"])
        by_code.setdefault(int(r["Code"]), []).append((n, mean))
    codes = np.array(sorted(by_code), dtype=float)
    value, visits, readings = [], [], []
    for c in sorted(by_code):
        n = np.array([o[0] for o in by_code[c]], dtype=float)
        x = np.array([o[1] for o in by_code[c]], dtype=float)
        w = n if weights == "readings" else np.ones_like(n)
        value.append(float((w * x).sum() / w.sum()))
        visits.append(len(x))
        readings.append(int(n.sum()))
    return codes, np.array(value), visits, readings


def line(codes, V, kind):
    """LSB and the value at code 0 of the end-point or best-fit line; INL per code and DNL per step against it."""
    if kind == "terminal":
        lsb = (V[-1] - V[0]) / (codes[-1] - codes[0])
        off = V[0] - codes[0] * lsb
    else:
        mc, mv = codes.mean(), V.mean()
        lsb = float(((codes - mc) * (V - mv)).sum() / ((codes - mc) ** 2).sum())
        off = mv - lsb * mc
    inl = (V - (off + codes * lsb)) / lsb
    if kind == "terminal":
        inl[0] = inl[-1] = 0.0
    span = np.diff(codes)
    dnl = np.diff(V) / (span * lsb) - 1
    rms = math.sqrt(float((span * dnl ** 2).sum() / span.sum())) if len(span) else math.nan
    return lsb, off, inl, dnl, rms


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
    p.add_argument("--log", action="append", help="only this log (repeat for more); default every log in the file")
    p.add_argument("--line", choices=("terminal", "best"), default=LINE)
    p.add_argument("--weights", choices=("readings", "visits"), default=WEIGHTS)
    p.add_argument("--all-runs", action="store_true", help="count every run, not only those the analyser counted")
    p.add_argument("--out", help="write the per-code table as CSV here")
    a = p.parse_args()
    rows = read_visits(a.visits)
    names = a.log or list(dict.fromkeys(r["Log"] for r in rows))
    out = []
    for log in names:
        runs = None if a.all_runs else COUNTED_RUNS.get(log)
        codes, V, visits, readings = levels(rows, log, runs, a.weights)
        if len(codes) < 2:
            print(f"{log}: fewer than two codes measured")
            continue
        T = line(codes, V, "terminal")
        B = line(codes, V, "best")
        print(f"\n{log}: {len(codes)} codes, {sum(visits)} visits, {sum(readings)} readings, weights {a.weights}")
        link = ANALYSER_LINKS.get(log) or {}
        if link.get("drift") and link["drift"]["shown"]:
            print(f"NOTE {log}: the analyser showed its drift-corrected table; these numbers are its pooled table (without the drift model)")
        if link.get("reference"):
            print(f"NOTE {log}: the means are the readings as {link['reference']['mode']} to the reference log {link['reference']['log']}, as in the analyser")
        print(f"{'Code':>6} {'Level (V)':>14} {'DNL (LSB)':>10} {'INL end-point':>14} {'INL best fit':>13} {'Visits':>6}")
        for i, c in enumerate(codes):
            d = f"{T[3][i - 1] if a.line == 'terminal' else B[3][i - 1]:10.4f}" if i else " " * 10
            print(f"{int(c):6d} {V[i]:14.9f} {d} {T[2][i]:14.4f} {B[2][i]:13.4f} {visits[i]:6d}")
            out.append((log, int(c), V[i], (T[3] if a.line == "terminal" else B[3])[i - 1] if i else math.nan, T[2][i], B[2][i], visits[i], readings[i]))
        for kind, (lsb, off, inl, dnl, rms) in (("end-point", T), ("best-fit", B)):
            di, ii = extreme(dnl), extreme(inl)
            print(f"SUMMARY {log} {kind}: LSB={float(lsb)!r} V zero={float(off)!r} V maxDNL={float(dnl[di])!r} step={int(codes[di])}->{int(codes[di + 1])} "
                  f"maxINL={float(inl[ii])!r} code={int(codes[ii])} rmsDNL={rms!r}")
        chosen = "end-point" if a.line == "terminal" else "best-fit"
        print(f"({chosen} is the line the analyser showed; DNL in the table is against it)")
    if a.out:
        with open(a.out, "w", newline="", encoding="utf-8") as f:
            w = csv.writer(f)
            w.writerow(["Log", "Code", "Level (V)", "DNL (LSB)", "INL end-point (LSB)", "INL best fit (LSB)", "Visits", "Readings"])
            for r in out:
                w.writerow([r[0], r[1], repr(r[2]), "" if not math.isfinite(r[3]) else repr(float(r[3])), repr(float(r[4])), repr(float(r[5])), r[6], r[7]])


if __name__ == "__main__":
    main()
`;
