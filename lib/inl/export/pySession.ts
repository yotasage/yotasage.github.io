/**
 * K18c (BL452): the whole session's Python export: one script that draws every chart of one source of the INL & DNL
 * analyser, as the Export tab's Python files draw them one at a time (python.ts, the same parts: page size, text,
 * look, data, helpers), and prints the analyser's own numbers of that source as its one-page report has them (the
 * files read with their SHA-256, the setup, the summary, the interval and the method).
 *
 * A plain `.py` rather than a notebook: it needs the same Python, numpy and matplotlib as each chart's own script and
 * nothing else, it runs from a terminal or any editor as those do, and it reuses their statements unchanged, each chart
 * in a function of its own (`chart_<kind>()`) whose rcParams are kept apart by `plt.rc_context()`, so each saves the same
 * `<stem>_matplotlib.pdf` and `.png` its own script saves. Its options: `--list`, `--only inl,dnl`, `--show`. The numbers
 * are the analyser's; the numpy script `<logs>_inl_from_visits.py` (script.ts) recomputes the Codes table from the visits
 * CSV. The data are always embedded (one file). Run with `INL_PY_CHECK=1`, each chart prints the check line its own
 * script prints (scripts/harness/inl/check-py.mjs compares them).
 */
import { pyStr } from '../../plotter/escape';
import { CHECK, LEGEND_HELPER, MESH_HELPER, STACK_LEGEND_HELPER, TIME_HELPER } from './pyparts';
import { pyName, type PythonFile } from './python';

/** One chart of the session: its catalogue kind, its title and its script (python.ts `pythonScript`, data embedded). */
export interface SessionChart {
  kind: string;
  title: string;
  file: PythonFile;
}

/** The report's words and numbers of the source (components/Inl/reportInput.ts), as plain text. */
export interface SessionNumbers {
  /** The report's title and its line with the tool, the date and the page's commit. */
  title: string;
  subtitle: string;
  url: string;
  /** The source's name. */
  source: string;
  files: readonly { name: string; log: string; size: string; readings: string; times: string; sha256: string | null }[];
  setup: readonly string[];
  /** The summary: a label and its value with its place. */
  summary: readonly (readonly [string, string])[];
  notes: readonly string[];
  interval: string;
  method: string;
  /** Headings in the page's language. */
  words: { files: string; setup: string; summary: string; method: string; noHash: string };
}

const indent = (lines: readonly string[], by = '    '): string[] => lines.map((l) => (l ? by + l : l));
/** A comment line: one line without control characters, at most 200 characters. */
const comment = (t: string): string => Array.from(t, (ch) => (/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(ch) ? ' ' : ch)).join('').slice(0, 200);

/** The session script. `stem` names the file (its first comment). */
export function sessionScript(charts: readonly SessionChart[], n: SessionNumbers, stem: string): string {
  const names = new Set<string>();
  const fn = charts.map((c) => {
    let s = `chart_${pyName(c.kind).replace(/_data$/, '')}`;
    while (names.has(s)) s += '_';
    names.add(s);
    return s;
  });
  const time = charts.some((c) => c.file.parts.uses.time);
  const mesh = charts.some((c) => c.file.parts.uses.mesh);
  const out: string[] = [
    '#!/usr/bin/env python3',
    `# ${comment(`INL & DNL analyser: every chart of ${n.source} with the analyser's numbers, as one matplotlib script (${stem}.py).`)}`,
    `# ${comment(n.subtitle)}`,
    `# Made by the INL & DNL analyser (${comment(n.url)}). Needs Python 3 with numpy and matplotlib, as each chart's own script.`,
    '# Usage:',
    `#     python ${stem}.py              prints the numbers, saves each chart as <name>_matplotlib.pdf and .png beside this file`,
    `#     python ${stem}.py --list       lists the charts`,
    `#     python ${stem}.py --only inl,dnl   draws only these charts`,
    `#     python ${stem}.py --show       also opens the charts in windows`,
    "# The numbers are the analyser's own; the numpy script <logs>_inl_from_visits.py of the Export tab recomputes the",
    '# Codes table from the visits CSV. Each chart_...() below is the Export tab\'s Python file of that chart, unchanged.',
    'import os',
    'import sys',
    '',
    'import matplotlib',
    'import matplotlib.pyplot as plt',
    'import numpy as np',
    'from matplotlib import ticker',
    '',
    'HERE = os.path.dirname(os.path.abspath(__file__))',
    '',
    '# The analyser\'s numbers of this source, as its one-page report has them.',
    'REPORT = {',
    `    "title": ${pyStr(n.title)},`,
    `    "made": ${pyStr(n.subtitle)},`,
    `    "page": ${pyStr(n.url)},`,
    `    "source": ${pyStr(n.source)},`,
    '    "files": [',
    ...n.files.map((f) => `        {"name": ${pyStr(f.name)}, "log": ${pyStr(f.log)}, "size": ${pyStr(f.size)}, "readings": ${pyStr(f.readings)}, "times": ${pyStr(f.times)}, "sha256": ${f.sha256 ? pyStr(f.sha256) : 'None'}},`),
    '    ],',
    '    "setup": [',
    ...n.setup.map((s) => `        ${pyStr(s)},`),
    '    ],',
    '    "summary": [',
    ...n.summary.map(([k, v]) => `        (${pyStr(k)}, ${pyStr(v)}),`),
    '    ],',
    '    "notes": [',
    ...n.notes.map((s) => `        ${pyStr(s)},`),
    '    ],',
    `    "interval": ${pyStr(n.interval)},`,
    `    "method": ${pyStr(n.method)},`,
    '}',
    `WORDS = {"files": ${pyStr(n.words.files)}, "setup": ${pyStr(n.words.setup)}, "summary": ${pyStr(n.words.summary)}, "method": ${pyStr(n.words.method)}, "no_hash": ${pyStr(n.words.noHash)}}`,
    '',
    '',
    'def split(breaks, *cols):',
    '    """The columns with NaN put before each break (a missing code), so lines and bands do not cross it."""',
    '    i = np.asarray(breaks, dtype=int)',
    '    return [np.insert(np.asarray(c, dtype=float), i, np.nan) for c in cols]',
    '',
    '',
    'def si(power):',
    '    """Tick labels in units of 10**power (the SI prefix is in the axis label)."""',
    '    scale = 10.0 ** -power',
    '    return ticker.FuncFormatter(lambda v, _: f"{v * scale:g}")',
    '',
    '',
    'def tag(container, gid):',
    '    """Names every part of an error bar (the check run finds the artists by name)."""',
    '    for part in container.get_children():',
    '        part.set_gid(gid)',
    '',
    ...(time ? [TIME_HELPER.trimEnd(), ''] : []),
    ...(mesh ? [MESH_HELPER.trimEnd(), ''] : []),
    LEGEND_HELPER.trimEnd(),
    ...(charts.some((c) => c.file.parts.uses.stack) ? ['', STACK_LEGEND_HELPER.trimEnd()] : []),
    '',
    '',
    'def check():',
    '    """The check run (INL_PY_CHECK=1): the chart drawn as one JSON line, as its own script prints it."""',
    ...indent(CHECK.trim().split('\n')),
    '',
  ];
  charts.forEach((c, i) => {
    const p = c.file.parts;
    out.push(
      '',
      `def ${fn[i]}():`,
      `    # ${comment(`${c.title}: saves ${p.stem}.pdf and ${p.stem}.png beside this file.`)}`,
      ...indent(p.intro.slice(1, 2)),
      '    global fig, PANELS, DATA, GUIDES, OVER, LEGEND, W_IN, H_IN, DPI',
      ...indent(p.consts),
      ...indent(p.rc),
      ...indent(p.dataLine.split('\n')),
      '',
      '    # The data',
      ...indent(p.data),
      '',
      ...indent(p.body),
      '',
      `    fig.savefig(os.path.join(HERE, ${pyStr(`${p.stem}.pdf`)}))`,
      `    fig.savefig(os.path.join(HERE, ${pyStr(`${p.stem}.png`)}), dpi=DPI)`,
      '    check()',
      '    return fig',
      '',
    );
  });
  out.push(
    '',
    '# Every chart: its name for --only, its title, its function.',
    'CHARTS = [',
    ...charts.map((c, i) => `    (${pyStr(c.kind)}, ${pyStr(c.title)}, ${fn[i]}),`),
    ']',
    '',
    '',
    'def print_report():',
    '    """The numbers, as the report has them."""',
    '    print(REPORT["title"])',
    '    print(REPORT["made"])',
    '    print(REPORT["page"])',
    '    print()',
    '    print(WORDS["files"])',
    '    for f in REPORT["files"]:',
    '        print(f"  {f[\'name\']} ({f[\'log\']}): {f[\'size\']}, {f[\'readings\']}, {f[\'times\']}")',
    '        print(f"    SHA-256 {f[\'sha256\'] or WORDS[\'no_hash\']}")',
    '    if REPORT["setup"]:',
    '        print(WORDS["setup"])',
    '        for s in REPORT["setup"]:',
    '            print(f"  {s}")',
    '    print(WORDS["summary"] + ": " + REPORT["source"])',
    '    width = max((len(k) for k, _ in REPORT["summary"]), default=0)',
    '    for k, v in REPORT["summary"]:',
    '        print(f"  {k.ljust(width)}  {v}")',
    '    for s in REPORT["notes"]:',
    '        print(f"  {s}")',
    '    print(WORDS["method"])',
    '    for s in (REPORT["interval"], REPORT["method"]):',
    '        if s:',
    '            print(f"  {s}")',
    '',
    '',
    'def main(argv):',
    '    """Prints the numbers and draws the charts asked for (all by default)."""',
    '    try:',
    '        sys.stdout.reconfigure(encoding="utf-8", errors="replace")',
    '    except AttributeError:',
    '        pass',
    '    if "--list" in argv:',
    '        for key, title, _ in CHARTS:',
    '            print(f"{key}: {title}")',
    '        return 0',
    '    only = None',
    '    if "--only" in argv and argv.index("--only") + 1 < len(argv):',
    '        only = set(argv[argv.index("--only") + 1].split(","))',
    '        unknown = only - {key for key, _, _ in CHARTS}',
    '        if unknown:',
    '            print("No such chart: " + ", ".join(sorted(unknown)) + " (--list names them)")',
    '            return 2',
    '    show = "--show" in argv',
    '    print_report()',
    '    print()',
    '    for key, title, draw in CHARTS:',
    '        if only is not None and key not in only:',
    '            continue',
    '        with plt.rc_context():',
    '            f = draw()',
    '        print(f"{key}: {title}")',
    '        if not show:',
    '            plt.close(f)',
    '    if show:',
    '        plt.show()',
    '    return 0',
    '',
    '',
    'if __name__ == "__main__":',
    '    sys.exit(main(sys.argv[1:]))',
    '',
  );
  return out.join('\n');
}
