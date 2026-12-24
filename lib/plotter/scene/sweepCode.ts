/**
 * A family of runs (N2b, displaySweep.ts) in the code exports (BL235), as the display list draws it: each shown run a
 * series of its own in its ramp colour (never joined to the next run's start), the envelope band under them, and the
 * colour scale's box beside the legend. The matplotlib script slices the runs out of the data file's column; where the
 * file does not hold the family's own samples (it is on another trace's X: code.ts `ownRows`) their reduced points are
 * in the script. The TikZ has every run's points reduced to the lane's columns, and to fewer points where many runs are shown.
 */
import { pyColour, texText } from '../escape';
import { type AxisDomain, mapValueToPx } from '../layout';
import { evenly, isFamily, measuredRun, runName } from '../sweepView';
import { traceRunSeries } from '../traceData';
import { shownSpans } from '../shownRecord';
import type { ResolvedTrace } from '../types';
import { CODE_CAPS, familyCount, ownRows } from './code';
import { BAND_ALPHA, bandParts, runsShown, scaleBoxes } from './displaySweep';
import type { SceneSeries, SceneSubplot } from './figure';
import { type Script, PT, arr, ls, mk, num, pt, str } from './matplotlibBase';
import { DASH, type Doc, L, MARK, coords, font, plot, tn } from './tikzBase';

/** The series buffer slot of the runs here (traceData.ts keeps one buffer per trace and slot; the scene's is 5). */
const SLOT = 8;
/** Markers are drawn on a line of at most this many points (displaySweep.ts). */
const MARKED = 250;
/** matplotlib's own sans is wider than the figure's font: the scale's box is made for it. */
const PY_STRETCH = 1.12;

const runSeries = (se: SceneSeries, k: number, xd: AxisDomain, columns: number) => traceRunSeries(se.trace, k, xd.min, xd.max, columns, SLOT, xd.log);

/**
 * BL765: before a content the script computes from the samples of one run (the eye, the spectrogram, a fit's residuals):
 * `x` and the column cut to the measured run of trace `id`. `y` is the variable to read (as given without a family, null
 * when the data file does not hold the run's own samples) and `end` puts `x` back.
 */
export function measuredRowsPy(S: Script, id: string, y: string): { y: string | null; end: () => void } {
  const tr = S.ef.traces.find((t) => t.config.id === id);
  if (!tr || !isFamily(tr.sweep)) return { y, end: () => undefined };
  const k = measuredRun(tr.sweep, tr.config.sweepView);
  const name = runName(tr.sweep, k).replace(/[^\x20-\x7e]+/g, '?');
  if (!ownRows(S.ef.traces, tr)) {
    S.push(`# Run ${name} of the family is not in the data file, which has another X.`);
    return { y: null, end: () => undefined };
  }
  const { start, count } = tr.sweep.runs[k];
  S.push(`# One run of the family is read here: ${name}`, `x_all, x, y_run = x, x[${start}:${start + count}], ${y}[${start}:${start + count}]`);
  return { y: 'y_run', end: () => S.push('x = x_all') };
}

/**
 * BL769: before a histogram of a family with hidden runs: the rows of its shown runs in the data file as `rows`, and the
 * expression of `v` at them; `v` itself when every run is shown. Null past 200 stretches of runs (the script then holds the counts).
 */
export function shownRowsPy(S: Script, tr: ResolvedTrace): ((v: string) => string) | null {
  const spans = shownSpans(tr);
  if (!spans) return (v) => v;
  if (spans.length > 200) return null;
  S.push('# the runs shown', `rows = np.r_[${spans.map(([a, b]) => `${a}:${b}`).join(', ')}]`);
  return (v) => `${v}[rows]`;
}

/** Family `se` in the matplotlib script; `y` is its column's variable. */
export function familyPy(S: Script, s: SceneSubplot, se: SceneSeries, y: string): void {
  const f = S.fig;
  const xd = f.x.domain;
  const A = S.axOf(s, se.axis === 'right');
  const st = se.style;
  const sw = se.trace.sweep!;
  const runs = runsShown(f, se);
  const columns = Math.max(1, Math.round(s.width));
  const own = ownRows(S.ef.traces, se.trace);
  S.push(`# ${se.label.replace(/[^\x20-\x7e]+/g, '?')}: a family of ${sw.runs.length} runs, each shown run drawn on its own`);
  if (se.trace.config.sweepView?.envelope) {
    for (const p of bandParts(f, s, se)) S.push(`${A}.fill_between(${arr(p.x)}, ${arr(p.lo)}, ${arr(p.hi)}, color=${pyColour(st.color, '#2563eb')}, alpha=${num(BAND_ALPHA * st.opacity)}, lw=0)`);
  }
  if (runs.length === 0) return;
  const line = f.mode !== 'scatter';
  // The marker of a line's run where few enough points are in view, else none: a column of the list when any has one.
  const few = line && st.marker !== 'none' ? runs.map((r) => runSeries(se, r.k, xd, columns).xs.length <= MARKED) : [];
  const marked = few.includes(true);
  const rows = runs.map(({ k, colour }, i) => {
    let data: string;
    if (own) data = `${sw.runs[k].start}, ${sw.runs[k].count}`;
    else {
      const r = runSeries(se, k, xd, columns);
      data = `${arr(r.xs)}, ${arr(r.ys)}`;
    }
    return `    (${data}, ${pyColour(colour, st.color)}, ${str(sw.runs[k].label)}${marked ? `, ${few[i] ? mk(st.marker) : '"none"'}` : ''}),`;
  });
  S.push(own ? `for i, n, c, name${marked ? ', mark' : ''} in [  # first sample, samples, colour, name` : `for xs, ys, c, name${marked ? ', mark' : ''} in [  # the data file has another X: points reduced to the plot's columns`, ...rows, ']:');
  const xy = own ? `x[i:i + n], ${y}[i:i + n]` : 'xs, ys';
  if (line) {
    S.push(`    ${A}.plot(${xy}, color=c, lw=${pt(st.lineWidth)}, ls=${ls(st.lineStyle)}, alpha=${num(st.opacity, 1)}${f.mode === 'step' ? ', drawstyle="steps-post"' : ''}${marked ? `, marker=mark, ms=${pt(2 * st.markerSize)}` : ''}, label=name)`);
  } else {
    S.push(`    ${A}.scatter(${xy}, s=${num(Math.round((2 * Math.max(3.5, st.markerSize) * PT) ** 2 * 10) / 10)}, marker=${mk(st.marker)}, color=c, alpha=${num(st.opacity, 1)}, linewidths=0, label=name)`);
  }
}

/** The families' colour scales in the matplotlib script, on the figure where the plot has them. */
export function scalesPy(S: Script): void {
  const f = S.fig;
  const boxes = scaleBoxes(f, PY_STRETCH);
  if (boxes.length === 0) return;
  const th = f.theme;
  const X = (v: number) => num(Math.round(v * 1e3) / 1e3);
  const text = (x: number, y: number, t: string, weight: string) =>
    `fig.text(${X(x)} / W, 1 - ${X(y)} / H, ${str(t)}, ha="left", va="center", fontsize=${pt(f.legend!.font.size)}${weight}, color=${pyColour(th.fg, '#0f172a')})`;
  S.push('', '# Colour scale of the runs', 'from matplotlib.patches import FancyBboxPatch, Rectangle');
  for (const b of boxes) {
    S.push(
      `fig.add_artist(FancyBboxPatch((${X(b.x)} / W, 1 - ${X(b.y + b.h)} / H), ${X(b.w)} / W, ${X(b.h)} / H, boxstyle="round,pad=0,rounding_size=${num(6 / f.width)}", mutation_aspect=W / H, transform=fig.transFigure, fc=${pyColour(th.legendBg, '#ffffff')}, ec=${pyColour(th.legendBorder, '#cbd5e1')}, lw=${pt(1)}))`,
      text(b.x + 8, b.titleY, b.title, ', fontweight="bold"')
    );
    if (b.ramp) {
      S.push(
        `for i, c in enumerate([${b.ramp.colours.map((c) => pyColour(c, '#000000')).join(', ')}]):`,
        `    fig.add_artist(Rectangle(((${X(b.x + 8)} + i * ${num(b.ramp.w)}) / W, 1 - ${X(b.ramp.y + 6)} / H), ${num(b.ramp.w + 0.5)} / W, 6 / H, transform=fig.transFigure, fc=c, lw=0))`
      );
    }
    for (const r of b.rows) {
      S.push(`fig.add_artist(Line2D([${X(b.x + 8)} / W, ${X(b.x + 22)} / W], [1 - ${X(r.y)} / H] * 2, transform=fig.transFigure, color=${pyColour(r.colour, '#000000')}, lw=${pt(2.4)}))`, text(b.x + 28, r.y, r.label, ''));
    }
  }
}

interface Points {
  xs: ArrayLike<number>;
  ys: ArrayLike<number>;
}

/** The points of a line that keep it within `tol` figure units of all of them (Douglas and Peucker), both ends kept. */
function simplified(p: Points, s: SceneSubplot, xd: AxisDomain, yd: AxisDomain, tol: number): Points {
  const n = p.xs.length;
  if (n < 3) return p;
  const px = new Float64Array(n);
  const py = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    px[i] = mapValueToPx(p.xs[i], xd, 0, s.width);
    py[i] = mapValueToPx(p.ys[i], yd, 0, s.height, true);
  }
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack = [0, n - 1];
  while (stack.length > 0) {
    const b = stack.pop()!;
    const a = stack.pop()!;
    const dx = px[b] - px[a];
    const dy = py[b] - py[a];
    const len = Math.hypot(dx, dy);
    let far = tol;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const ex = px[i] - px[a];
      const ey = py[i] - py[a];
      const d = len > 0 ? Math.abs(ex * dy - ey * dx) / len : Math.hypot(ex, ey);
      if (d > far) {
        far = d;
        at = i;
      }
    }
    if (at < 0) continue;
    keep[at] = 1;
    stack.push(a, at, at, b);
  }
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < n; i++) {
    if (!keep[i]) continue;
    xs.push(p.xs[i]);
    ys.push(p.ys[i]);
  }
  return { xs, ys };
}

/**
 * The points of the TikZ's runs, at most about `budget` in all: each run reduced to the lane's columns, as every series
 * is. Past the budget a line's runs are read finer and lose the points that lie on it (within a quarter of a unit, more
 * while there are still too many), so it stays smooth; steps and markers are reduced to fewer columns.
 */
function runPoints(se: SceneSeries, runs: { k: number }[], s: SceneSubplot, xd: AxisDomain, yd: AxisDomain, line: boolean, budget: number): Points[] {
  const width = Math.max(1, Math.round(s.width));
  const read = (columns: number) => runs.map(({ k }): Points => {
    const r = runSeries(se, k, xd, columns);
    return { xs: r.xs.slice(), ys: r.ys.slice() };
  });
  const count = (all: Points[]) => all.reduce((n, p) => n + p.xs.length, 0);
  let all = read(width);
  if (count(all) <= budget) return all;
  if (!line) return read(Math.max(1, Math.min(width, Math.floor(budget / 2 / runs.length))));
  all = read(4 * width);
  for (let tol = 0.25; tol <= 64; tol *= 2) {
    all = all.map((p) => simplified(p, s, xd, yd, tol));
    if (count(all) <= budget) break;
  }
  return all;
}

/** Family `se` in the TikZ document, in the open axis of its lane. */
export function familyTikz(D: Doc, s: SceneSubplot, se: SceneSeries, yd: AxisDomain): void {
  const f = D.fig;
  const xd = f.x.domain;
  const st = se.style;
  const op = st.opacity * D.alpha(st.color);
  const sw = se.trace.sweep!;
  D.push(`% ${se.label.replace(/[^\x20-\x7e]+/g, '?')}: a family of ${sw.runs.length} runs, each shown run drawn on its own`);
  if (se.trace.config.sweepView?.envelope) {
    // The lowest value of a log axis stands in for one at or under 0, as the canvas draws it (off the lane).
    const low = (v: number) => (yd.log && !(v > 0) ? yd.min : v);
    for (const p of bandParts(f, s, se)) {
      const xs = [...p.x, ...p.x.slice().reverse()];
      const ys = [...p.hi.map(low), ...p.lo.map(low).reverse()];
      D.push(plot([`fill=${D.c(st.color, '#2563eb')}`, `fill opacity=${tn(BAND_ALPHA * op)}`, 'draw=none', 'mark=none'], coords(xs, ys, xd, yd), ' --cycle'));
    }
  }
  const shown = runsShown(f, se);
  const families = familyCount(f);
  const most = Math.max(4, Math.floor(CODE_CAPS.runs / families));
  // Past the cap, runs evenly spaced from the first to the last.
  const runs = evenly(shown, most);
  if (runs.length < shown.length) D.push(`% ${runs.length} of the ${shown.length} runs shown are drawn, evenly spaced from the first to the last`);
  const points = runPoints(se, runs, s, xd, yd, f.mode !== 'scatter' && f.mode !== 'step', CODE_CAPS.runPoints / families);
  runs.forEach(({ k, colour }, i) => {
    const r = points[i];
    if (r.xs.length === 0) return;
    const c = D.c(colour, '#2563eb');
    const mark = `mark=${MARK[st.marker] ?? '*'}, mark size=${L(Math.max(3, st.markerSize))}, mark options={solid, fill=${c}, draw=${c}}`;
    const body = coords(r.xs, r.ys, xd, yd);
    D.push(`% ${sw.runs[k].label.replace(/[^\x20-\x7e]+/g, '?')}`);
    if (f.mode === 'scatter') D.push(plot(['only marks', mark, `opacity=${tn(op)}`], body));
    else D.push(plot([`draw=${c}`, `line width=${L(st.lineWidth)}`, DASH[st.lineStyle] ?? '', `draw opacity=${tn(op)}`, f.mode === 'step' ? 'const plot' : '', st.marker !== 'none' && r.xs.length <= MARKED ? mark : 'mark=none'], body));
  });
}

/** The families' colour scales in the TikZ picture, where the plot has them. */
export function scalesTikz(D: Doc): void {
  const f = D.fig;
  const boxes = scaleBoxes(f);
  if (boxes.length === 0) return;
  const th = f.theme;
  const fg = D.c(th.fg, '#0f172a');
  const at = (x: number, y: number) => `(${L(x)},${L(-y)})`;
  const size = f.legend!.font.size;
  D.push('', '% Colour scale of the runs');
  for (const b of boxes) {
    D.push(
      `\\filldraw[fill=${D.c(th.legendBg, '#ffffff')}, draw=${D.c(th.legendBorder, '#cbd5e1')}, line width=${L(1)}, rounded corners=${L(6)}] ${at(b.x, b.y)} rectangle ${at(b.x + b.w, b.y + b.h)};`,
      `\\node[anchor=west, inner sep=0pt, text=${fg}, ${font(size, true)}] at ${at(b.x + 8, b.titleY)} {${texText(b.title)}};`
    );
    b.ramp?.colours.forEach((c, i) => {
      const x = b.x + 8 + i * b.ramp!.w;
      D.push(`\\fill[${D.c(c, '#000000')}] ${at(x, b.ramp!.y)} rectangle ${at(x + b.ramp!.w + 0.5, b.ramp!.y + 6)};`);
    });
    for (const r of b.rows) {
      D.push(
        `\\draw[${D.c(r.colour, '#000000')}, line width=${L(2.4)}] ${at(b.x + 8, r.y)} -- ${at(b.x + 22, r.y)};`,
        `\\node[anchor=west, inner sep=0pt, text=${fg}, ${font(size)}] at ${at(b.x + 28, r.y)} {${texText(r.label)}};`
      );
    }
  }
}
