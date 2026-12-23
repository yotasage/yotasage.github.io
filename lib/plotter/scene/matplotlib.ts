/**
 * The matplotlib script (E2c) written from the semantic figure: each lane is an axes at the lane's own rectangle (figure
 * units at 100 per inch, so text has its CSS size), with the axes' ticks, SI-prefixed labels and grids, the series of
 * every mode read from the data file (`exportTracesDelimited`'s CSV: x and y_1, y_2, … in base units, transforms
 * applied), histogram, eye (folded from the data; persistence as a 2-D histogram in the eye palette, or the segments),
 * X-Y, digital lanes, the mini FFT lane, fills, fits as their closed form with the fitted numbers and residuals,
 * decoder frames, spans, reference lines, every cursor, markers, text boxes, arrows, the legend where the plot has it
 * and the title. Every string goes through `pyStr` (with `mplText`/`mplRuns`), numbers through `pyNum`, colours
 * through `pyColour` (security.md X1).
 */
import { mplRuns, mplText, pyColour, pyNum, pyStr } from '../escape';
import { parseScientificRichText } from '../richText';
import type { LineStyle, MarkerShape } from '../types';
import {
  CODE_CAPS,
  analogLane,
  cursorBadges,
  dataColumns,
  deltaYReadout,
  digitalRuns,
  eyeStops,
  fillPolygon,
  fitFormula,
  frameColour,
  hCursors,
  markerCaption,
  seriesColumns,
  shownVCursors,
  sig7,
  strideFor,
  timeLanes,
} from './code';
import { SPEC_BAR_GAP, SPEC_BAR_W } from './displaySpec';
import { captionPy } from './caption';
import { refLabelPlaces } from './displayPlot';
import { spectrogramPy } from './specCode';
import type { ExportFigure } from './export';
import type { SceneAxis, SceneFigure, SceneSeries, SceneSubplot } from './figure';

/** Points per figure unit (100 units per inch). */
const PT = 0.72;
const LS: Record<LineStyle, string> = { solid: '"-"', dashed: '"--"', dotted: '":"', dashdot: '"-."' };
const MK: Record<MarkerShape, string> = { none: '"o"', circle: '"o"', square: '"s"', triangle: '"^"', diamond: '"D"', cross: '"x"' };

const str = (v: unknown) => pyStr(mplText(v));
const rich = (v: string) => pyStr(mplRuns(parseScientificRichText(v)));
const num = (v: number, fallback = 0) => pyNum(v, fallback);
const n7 = (v: number) => pyNum(sig7(v));
const pt = (units: number) => pyNum(Math.round(units * PT * 100) / 100);
const ls = (s: LineStyle) => LS[s] ?? '"-"';
const mk = (s: MarkerShape) => MK[s] ?? '"o"';

/** A numpy array literal, twelve numbers a line. */
function arr(values: ArrayLike<number>): string {
  const parts: string[] = [];
  for (let i = 0; i < values.length; i += 12) {
    const row: string[] = [];
    for (let j = i; j < Math.min(values.length, i + 12); j++) row.push(n7(values[j]));
    parts.push(row.join(', '));
  }
  return parts.length <= 1 ? `np.array([${parts[0] ?? ''}])` : `np.array([\n    ${parts.join(',\n    ')},\n])`;
}

/** A colour with its alpha baked in: `to_rgba("#rrggbb", a)`. */
const rgba = (c: string, fallback: string, alpha: number) => `to_rgba(${pyColour(c, fallback)}, ${num(Math.max(0, Math.min(1, alpha)), 1)})`;

/** A fill colour and the alpha the canvas paints it with (`#…` colours take the opacity, others carry their own). */
function fillArgs(color: string, fallback: string, opacity: number | undefined, def: number): string {
  const c = color || fallback;
  return c.startsWith('#')
    ? `color=${pyColour(c, fallback)}, alpha=${num(Math.max(0.02, Math.min(0.85, typeof opacity === 'number' ? opacity : def)))}`
    : `color=${pyColour(c, fallback)}`;
}

const familyOf = (css: string): string => {
  const first = (css.split(',')[0] ?? '').toLowerCase();
  return /mono|courier|consol/.test(first) ? 'monospace' : /times|serif|georgia|cmu/.test(first) && !/sans/.test(first) ? 'serif' : 'sans-serif';
};

class Script {
  readonly lines: string[] = [];
  constructor(
    readonly fig: SceneFigure,
    readonly ef: ExportFigure,
    readonly cols: Map<string, string>
  ) {}
  push(...l: string[]): void {
    this.lines.push(...l);
  }
  /** The variable of a lane's axes (`ax0`) and of its right axis (`ax0r`). */
  axOf(s: SceneSubplot, right = false): string {
    return `ax${s.index}${right && s.yRight ? 'r' : ''}`;
  }
  col(se: SceneSeries): string | null {
    return this.cols.get(se.id) ?? null;
  }
}

/** Ticks, SI-prefixed tick labels, label, grids and limits of one axis of a lane. */
function axisSetup(S: Script, ax: string, which: 'x' | 'y', a: SceneAxis | null, showLabels: boolean, grid: boolean): void {
  if (!a) return;
  const f = S.fig;
  const d = a.domain;
  if (d.log) S.push(`${ax}.set_${which}scale("log")`);
  const ticks = d.ticks.map((t) => t.value).filter((v) => Number.isFinite(v) && (!d.log || v > 0));
  S.push(`${ax}.set_${which}ticks([${ticks.map(n7).join(', ')}])`);
  if (d.exp) S.push(`${ax}.${which}axis.set_major_formatter(si(${num(d.exp)}))`);
  if (grid && f.showMinorGrid && d.minorTicks.length > 0) S.push(`${ax}.set_${which}ticks([${d.minorTicks.filter(Number.isFinite).map(n7).join(', ')}], minor=True)`);
  if (!(showLabels && a.showTicks)) S.push(`${ax}.tick_params(axis="${which}", ${which === 'x' ? 'labelbottom' : a.side === 'right' ? 'labelright' : 'labelleft'}=False)`);
  if (showLabels && a.showLabel && a.label) {
    S.push(`${ax}.set_${which}label(${rich(a.label)}, fontsize=${pt(f.fonts.label.size)}, fontweight="semibold"${a.color ? `, color=${pyColour(a.color, f.theme.fg)}` : ''})`);
  }
  if (a.color) S.push(`${ax}.tick_params(axis="${which}", colors=${pyColour(a.color, f.theme.muted)})`);
}

const limits = (S: Script, ax: string, which: 'x' | 'y', a: SceneAxis | null) => {
  if (a) S.push(`${ax}.set_${which}lim(${num(a.domain.min)}, ${num(a.domain.max, 1)})`);
};

/** One lane's axes: rectangle, background, axes, grid and spines. */
function laneAxes(S: Script, s: SceneSubplot): void {
  const f = S.fig;
  const th = f.theme;
  const ax = S.axOf(s);
  S.push('', `# Lane ${s.index} (${s.kind}${s.content !== s.kind ? `, ${s.content}` : ''})`);
  S.push(`${ax} = fig.add_axes(place(${num(s.x)}, ${num(s.y)}, ${num(s.width)}, ${num(s.height)}), facecolor=${pyColour(th.axesBg, '#ffffff')})`);
  const grid = f.showGrid || f.showMinorGrid;
  if (s.kind === 'digital') {
    axisSetup(S, ax, 'x', f.x, s.xAxis, grid);
  } else if (s.kind === 'fft' && s.inset) {
    const d = s.inset.xDomain;
    if (d.log) S.push(`${ax}.set_xscale("log")`);
    const ticks = d.ticks.filter((t) => Number.isFinite(t.value) && (!d.log || t.value > 0));
    S.push(`${ax}.set_xticks([${ticks.map((t) => n7(t.value)).join(', ')}], labels=[${ticks.map((t) => str(t.label)).join(', ')}])`);
    axisSetup(S, ax, 'y', s.yLeft, true, grid);
    S.push(`${ax}.set_ylabel(${str(s.inset.yLabel)}, fontsize=${pt(Math.max(9.5, f.fonts.label.size - 1))}, fontweight="semibold")`);
  } else {
    axisSetup(S, ax, 'x', s.xOwn ?? f.x, s.xAxis, grid);
    axisSetup(S, ax, 'y', s.yLeft, true, grid);
  }
  if (s.yRight) {
    S.push(`${ax}r = ${ax}.twinx()`);
    axisSetup(S, `${ax}r`, 'y', s.yRight, true, grid);
  }
  if (f.showGrid) S.push(`${ax}.grid(True, which="major", color=${pyColour(th.grid, '#e5e7eb')}, lw=${pt(0.8)})`);
  if (f.showMinorGrid) S.push(`${ax}.grid(True, which="minor", color=${pyColour(th.minorGrid, '#f1f5f9')}, lw=${pt(0.6)})`);
  S.push(`${ax}.set_axisbelow(True)`);
  S.push(`for sp in ${ax}.spines.values():`, `    sp.set_color(${pyColour(th.spine, '#334155')})`);
  if (f.despine) S.push(`${ax}.spines["top"].set_visible(False)`, ...(s.yRight ? [] : [`${ax}.spines["right"].set_visible(False)`]));
}

function seriesLines(S: Script, s: SceneSubplot): void {
  const f = S.fig;
  const d = f.x.domain;
  const mode = f.mode;
  const analog = s.series.filter((t) => t.kind === 'analog');
  const columns = Math.max(1, Math.round(s.width));
  analog.forEach((se, idx) => {
    const y = S.col(se);
    if (!y) return;
    const A = S.axOf(s, se.axis === 'right');
    const st = se.style;
    const c = pyColour(st.color, '#2563eb');
    const label = `label=${str(se.label)}`;
    if (mode === 'scatter') {
      S.push(`${A}.scatter(x, ${y}, s=${num(Math.round((2 * Math.max(3.5, st.markerSize) * PT) ** 2 * 10) / 10)}, marker=${mk(st.marker)}, color=${c}, alpha=${num(st.opacity, 1)}, linewidths=0, ${label})`);
    } else if (mode === 'stem' || mode === 'bar') {
      S.push(`xs, ys = thin(x, ${y}, ${columns})`);
      if (mode === 'stem') {
        S.push(
          `${A}.vlines(xs, 0, ys, color=${c}, lw=${pt(1.4)}, alpha=${num(st.opacity, 1)})`,
          `${A}.plot(xs, ys, ls="none", marker=${mk(st.marker)}, ms=${pt(2 * Math.max(3, st.markerSize))}, color=${c}, alpha=${num(st.opacity, 1)}, ${label})`
        );
      } else {
        S.push(
          `slot = 0.78 * (X1 - X0) / max(len(xs), 1)`,
          `${A}.bar(xs - slot / 2 + (${idx} + 0.5) * slot / ${analog.length}, ys, width=slot / ${analog.length}, color=${c}, alpha=${num(st.opacity, 1)}, lw=0, ${label})`
        );
      }
    } else {
      const few = st.marker !== 'none' && (() => {
        const r = seriesColumns(se.trace, d, columns);
        return r.raw && r.xs.length <= 250;
      })();
      S.push(
        `${A}.plot(x, ${y}, color=${c}, lw=${pt(st.lineWidth)}, ls=${ls(st.lineStyle)}, alpha=${num(st.opacity, 1)}${mode === 'step' ? ', drawstyle="steps-post"' : ''}${few ? `, marker=${mk(st.marker)}, ms=${pt(2 * st.markerSize)}` : ''}, ${label})`
      );
      if (mode === 'area') {
        const yd = (se.axis === 'right' && s.yRight ? s.yRight : s.yLeft)!.domain;
        S.push(`${A}.fill_between(x, ${y}, ${num(Math.max(yd.min, 0))}, color=${c}, alpha=${num(0.2 * st.opacity)}, lw=0)`);
      }
    }
  });
  if (analog.some((se) => !S.col(se))) S.push('# Hidden traces are not in the data file and are left out.');
}

function fills(S: Script, s: SceneSubplot): void {
  for (const fl of s.fills) {
    const poly = fillPolygon(fl.series, fl.peer, S.fig.x.domain, s.width);
    if (!poly) continue;
    S.push(`${S.axOf(s, fl.series.axis === 'right')}.fill(${arr(poly.xs)}, ${arr(poly.ys)}, color=${pyColour(fl.color, '#2563eb')}, alpha=${num(fl.opacity)}, lw=0)`);
  }
}

function fitLines(S: Script, s: SceneSubplot): void {
  const fit = s.fit;
  if (!fit) return;
  const f = S.fig;
  const A = S.axOf(s, fit.series.axis === 'right');
  const r = fit.result;
  const form = r.form;
  S.push(`# ${r.model} fit of ${S.col(fit.series) ?? 'the trace'}, R^2 = ${num(r.r2)}: the closed form with the fitted numbers`);
  S.push(`fit_equation = ${str(r.equation)}`);
  if (fitFormula(fit)) S.push(`fit_formula = ${pyStr(fitFormula(fit))}`);
  if (form) {
    let expr: string;
    switch (form.kind) {
      case 'poly':
        expr = `np.polyval([${form.coeffs.slice().reverse().map((c) => num(c)).join(', ')}], X)`;
        break;
      case 'power':
        expr = `np.where(X > 0, ${num(form.a)} * np.abs(X) ** ${num(form.b)}, 0.0)`;
        break;
      case 'exp':
        expr = `${num(form.a)} * np.exp(${num(form.b)} * (X - ${num(form.x0)})) + ${num(form.c)}`;
        break;
      case 'gaussian':
        expr = `${num(form.a)} * np.exp(-0.5 * ((X - ${num(form.mu)}) / ${num(form.sigma, 1)}) ** 2) + ${num(form.c)}`;
        break;
      default:
        expr = `np.exp(-${num(form.damp)} * (X - ${num(form.x0)})) * (${num(form.p)} * np.cos(${num(form.omega)} * (X - ${num(form.x0)})) + ${num(form.q)} * np.sin(${num(form.omega)} * (X - ${num(form.x0)}))) + ${num(form.c)}`;
    }
    S.push('def fit_model(X):', `    return ${expr}`, 'xf = np.linspace(X0, X1, 400)', 'yf = fit_model(xf)');
  } else {
    const xs: number[] = [];
    const ys: number[] = [];
    for (let i = 0; i <= 160; i++) {
      const xv = f.x.domain.min + (i / 160) * (f.x.domain.max - f.x.domain.min);
      xs.push(xv);
      ys.push(r.evaluate(xv));
    }
    S.push(`xf = ${arr(xs)}`, `yf = ${arr(ys)}`);
  }
  S.push(`${A}.plot(xf, yf, color=${pyColour(fit.color, '#e11d48')}, lw=${pt(2)}, ls=(0, (6, 4)))`);
  const y = S.col(fit.series);
  if (fit.showResiduals && r.residualsX.length > 0) {
    const lo = r.residualsX[0];
    const hi = r.residualsX[r.residualsX.length - 1];
    if (form && y) {
      S.push(
        `m = (x >= ${num(lo)}) & (x <= ${num(hi)}) & np.isfinite(${y})`,
        `rx, ry = x[m], ${y}[m]`,
        `k = max(1, len(rx) // 90)`,
        `${A}.vlines(rx[::k], fit_model(rx[::k]), ry[::k], color=${pyColour(fit.residualColor, '#7c3aed')}, lw=${pt(1)}, alpha=0.5)`
      );
    } else {
      const k = Math.max(1, Math.floor(r.residualsX.length / 90));
      const rx: number[] = [];
      const fy: number[] = [];
      const dy: number[] = [];
      for (let i = 0; i < r.residualsX.length; i += k) {
        rx.push(r.residualsX[i]);
        fy.push(r.evaluate(r.residualsX[i]));
        dy.push(r.evaluate(r.residualsX[i]) + r.residualsY[i]);
      }
      S.push(`${A}.vlines(${arr(rx)}, ${arr(fy)}, ${arr(dy)}, color=${pyColour(fit.residualColor, '#7c3aed')}, lw=${pt(1)}, alpha=0.5)`);
    }
  }
}

function histogram(S: Script, s: SceneSubplot): void {
  const h = s.histogram;
  if (!h) return;
  if (h.multi) return histogramMulti(S, s, h);
  const y = S.col(h.series);
  const ax = S.axOf(s);
  const st = h.series.style;
  if (y) {
    S.push(
      `vals = ${y}[np.isfinite(${y})]`,
      `${ax}.hist(vals, bins=${arr(h.data.edges)}, density=${h.density ? 'True' : 'False'}, color=${pyColour(st.color, '#2563eb')}, alpha=${num(0.78 * st.opacity)}, edgecolor=${pyColour(S.fig.theme.axesBg, '#ffffff')}, lw=${pt(0.8)}, label=${str(h.series.label)})`
    );
  }
  if (h.gaussian && h.data.std > 1e-12) {
    const scale = h.density ? 1 : h.data.totalCount * h.data.binWidth;
    S.push(
      `xg = np.linspace(X0, X1, 121)`,
      `${ax}.plot(xg, ${num(scale / (h.data.std * Math.sqrt(2 * Math.PI)))} * np.exp(-0.5 * ((xg - ${num(h.data.mean)}) / ${num(h.data.std, 1)}) ** 2), color=${pyColour(h.gaussianColor, '#dc2626')}, lw=${pt(2.1)})`
    );
  }
}

/**
 * N5: several traces on the shared bins (the plot's edges), each translucent in its colour with its mean and
 * mean ± σ (σ with n − 1, as the plotter's statistics), and its Gaussian when asked for.
 */
function histogramMulti(S: Script, s: SceneSubplot, h: NonNullable<SceneSubplot['histogram']>): void {
  const ax = S.axOf(s);
  const multi = h.multi ?? [];
  S.push(`# Histograms of ${multi.length} traces on shared bins (the union of their ranges), each with its mean and mean +/- sigma`, `edges = ${arr(h.data.edges)}`);
  for (const m of multi) {
    const y = S.col(m.series);
    const col = pyColour(m.series.style.color, '#2563eb');
    if (y) {
      S.push(
        `vals = ${y}[np.isfinite(x) & np.isfinite(${y})]`,
        `${ax}.hist(vals, bins=edges, density=${h.density ? 'True' : 'False'}, color=${col}, alpha=${num(0.36 * m.series.style.opacity)}, label=${str(m.series.label)})`,
        `${ax}.hist(vals, bins=edges, density=${h.density ? 'True' : 'False'}, histtype="step", color=${col}, lw=${pt(1.4)})`,
        `mu, sigma = vals.mean(), vals.std(ddof=1)`,
        `${ax}.axvline(mu, color=${col}, lw=${pt(1.8)})`,
        `${ax}.axvline(mu - sigma, color=${col}, lw=${pt(1.2)}, ls=(0, (5, 4)))`,
        `${ax}.axvline(mu + sigma, color=${col}, lw=${pt(1.2)}, ls=(0, (5, 4)))`
      );
    }
    if (h.gaussian && m.data.std > 1e-12) {
      const scale = h.density ? 1 : m.data.totalCount * m.data.binWidth;
      S.push(
        `xg = np.linspace(X0, X1, 121)`,
        `${ax}.plot(xg, ${num(scale / (m.data.std * Math.sqrt(2 * Math.PI)))} * np.exp(-0.5 * ((xg - ${num(m.data.mean)}) / ${num(m.data.std, 1)}) ** 2), color=${col}, lw=${pt(2.1)}, ls=(0, (2, 2)))`
      );
    }
  }
}

function eye(S: Script, s: SceneSubplot): void {
  const e = s.eye;
  if (!e) return;
  const f = S.fig;
  const ax = S.axOf(s);
  const y = S.col(e.series);
  // N5: an eye lane has its own UI, offset, span and X range.
  const cfg = e.config;
  const st = e.series.style;
  if (s.xOwn) S.push(`X0, X1 = ${num(s.xOwn.domain.min)}, ${num(s.xOwn.domain.max, 1)}  # this lane's own X range`);
  if (y) {
    S.push(
      `# Eye: the samples folded every ${num(Math.max(1, cfg.uiSpan))} UI of ${num(cfg.uiPeriod)}, from the first sample plus the trigger offset`,
      `span = ${num(Math.max(1, cfg.uiSpan))} * ${num(cfg.uiPeriod, 1)}`,
      `ok = np.isfinite(x) & np.isfinite(${y})`,
      `rel = x[ok] - (x[ok][0] + ${num(cfg.triggerOffset)})`,
      `keep = rel >= 0`,
      `ph, yy = np.mod(rel[keep], span), ${y}[ok][keep]`
    );
    if (e.persistence) {
      const yd = s.yLeft!.domain;
      const nx = Math.max(64, Math.min(900, Math.round(s.width)));
      const ny = Math.max(48, Math.min(540, Math.round(s.height)));
      S.push(
        `# Persistence: the folded line drawn as points k per sample step (so steep edges have no gaps), counted per cell`,
        `NX, NY, Y0, Y1 = ${nx}, ${ny}, ${num(yd.min)}, ${num(yd.max, 1)}`,
        `dph, dyy = np.diff(ph), np.diff(yy)`,
        `step = dph > 0`,
        `k = int(np.clip(np.ceil(2 * max(np.median(dph[step]) * NX / (X1 - X0), np.percentile(np.abs(dyy[step]), 95) * NY / (Y1 - Y0))), 1, 64)) if step.any() else 1`,
        `k = max(1, min(k, int(2e7 // max(1, len(ph)))))`,
        `t = np.linspace(0, 1, k, endpoint=False)[None, :]`,
        `px = (ph[:-1][step, None] + dph[step, None] * t).ravel()`,
        `py = (yy[:-1][step, None] + dyy[step, None] * t).ravel()`,
        `hist, _, _ = np.histogram2d(px, py, bins=(NX, NY), range=[[X0, X1], [Y0, Y1]])`,
        `eye_cmap = LinearSegmentedColormap.from_list("eye", [${eyeStops(e.palette).map((c) => pyStr(c)).join(', ')}])`,
        `${ax}.imshow(np.where(hist.T > 0, np.log1p(hist.T), np.nan), origin="lower", extent=(X0, X1, Y0, Y1), aspect="auto", cmap=eye_cmap, alpha=${num(Math.max(0.25, Math.min(1, st.opacity)))}, interpolation="nearest")`
      );
    } else {
      S.push(
        `cut = np.flatnonzero(np.diff(ph) < 0) + 1`,
        `segs = [seg for seg in np.split(np.column_stack([ph, yy]), cut) if len(seg) >= 2]`,
        `${ax}.add_collection(LineCollection(segs, colors=${pyColour(st.color, '#2563eb')}, linewidths=${pt(Math.max(1, st.lineWidth))}, alpha=${num(Math.max(0.16, Math.min(0.85, st.opacity)))}))`
      );
    }
  }
  const mask = e.mask;
  if (mask && mask.polygon.length >= 3) {
    const pass = mask.passed;
    S.push(
      `${ax}.fill(${arr(mask.polygon.map((p) => p[0]))}, ${arr(mask.polygon.map((p) => p[1]))}, facecolor=${pass ? 'to_rgba("#10b981", 0.16)' : 'to_rgba("#dc2626", 0.2)'}, edgecolor=${pass ? '"#10b981"' : '"#dc2626"'}, lw=${pt(1.6)})`,
      // O2c: at the scene's badge box (eyeBadge.ts, clear of the legend), its left middle in axes fractions.
      `${ax}.text(${num(((e.badge?.box.x ?? s.x + 10) - s.x + 7) / s.width)}, ${num(1 - ((e.badge?.box.y ?? s.y + 10) - s.y + 10) / s.height)}, ${str(pass ? 'MASK PASS' : `MASK FAIL (${mask.violationCount})`)}, transform=${ax}.transAxes, ha="left", va="center", color="#ffffff", fontsize=${pt(10)}, fontweight="bold", family="monospace", bbox=dict(boxstyle="round,pad=0.35", fc=${pass ? '"#059669"' : '"#dc2626"'}, ec="none"))`
    );
  } else if (e.metrics && e.threshold !== null) {
    S.push(`${ax}.axhline(${num(e.threshold)}, color=${pyColour(f.theme.muted, '#64748b')}, lw=${pt(1)}, ls=(0, (4, 4)), alpha=0.7)`);
  }
  if (s.xOwn) S.push(`X0, X1 = ${num(f.x.domain.min)}, ${num(f.x.domain.max, 1)}`);
}

/** N7a: the spectrogram from the samples (specCode.ts). */
function spectrogram(S: Script, s: SceneSubplot): void {
  const sg = s.spectrogram;
  const y = sg ? S.col(sg.series) : null;
  if (!sg?.made || !y) return;
  S.push(...spectrogramPy(S.axOf(s), y, sg.made, sg.unitLabel, { x: s.x + s.width + SPEC_BAR_GAP, y: s.y, w: SPEC_BAR_W, h: s.height }));
}

function xy(S: Script, s: SceneSubplot): void {
  const xs = s.xyX;
  if (!xs) return;
  const xc = S.col(xs);
  if (!xc) return;
  for (const se of s.series) {
    if (se.id === xs.id || se.kind !== 'analog') continue;
    const y = S.col(se);
    if (!y) continue;
    const st = se.style;
    S.push(`${S.axOf(s, se.axis === 'right')}.plot(${xc}, ${y}, color=${pyColour(st.color, '#2563eb')}, lw=${pt(st.lineWidth)}, ls=${ls(st.lineStyle)}, alpha=${num(st.opacity, 1)}, label=${str(se.label)})`);
  }
}

function digital(S: Script, s: SceneSubplot): void {
  const f = S.fig;
  const ax = S.axOf(s);
  const n = Math.max(1, s.series.length);
  const pad = Math.max(4, Math.min(8, (s.height / n) * 0.16)) / (s.height / n);
  S.push(`${ax}.set_ylim(${n}, 0)`);
  S.push(`${ax}.set_yticks([${s.series.map((_, i) => num(i + 0.5)).join(', ')}], labels=[${s.series.map((se) => str(se.label.length > 14 ? `${se.label.slice(0, 13)}…` : se.label)).join(', ')}])`);
  S.push(`for t, c in zip(${ax}.get_yticklabels(), [${s.series.map((se) => pyColour(se.style.color, '#2563eb')).join(', ')}]):`, '    t.set_color(c)', '    t.set_fontweight("semibold")');
  s.series.forEach((se, i) => {
    if (i > 0) S.push(`${ax}.axhline(${i}, color=${pyColour(f.theme.grid, '#e5e7eb')}, lw=${pt(0.7)})`);
    const { bus, runs, capped } = digitalRuns(se, f.x.domain);
    if (runs.length === 0) return;
    if (capped) S.push(`# Lane ${s.index}, row ${i}: only the first ${CODE_CAPS.transitions} transitions in view are drawn.`);
    const hi = i + pad;
    const lo = i + 1 - pad;
    const mid = i + 0.5;
    const c = pyColour(se.style.color, '#2563eb');
    if (!bus) {
      const t: number[] = [];
      const v: number[] = [];
      for (const r of runs) {
        t.push(r.t0);
        v.push(r.level === 1 ? hi : r.level === 0 ? lo : mid);
      }
      t.push(runs[runs.length - 1].t1);
      v.push(v[v.length - 1]);
      S.push(`${ax}.step(${arr(t)}, ${arr(v)}, where="post", color=${c}, lw=${pt(Math.max(1.5, se.style.lineWidth))})`);
      return;
    }
    const verts = runs.map((r) => {
      const b = Math.min((4 / s.width) * (f.x.domain.max - f.x.domain.min), (r.t1 - r.t0) * 0.28);
      return `[(${n7(r.t0)}, ${n7(mid)}), (${n7(r.t0 + b)}, ${n7(hi)}), (${n7(r.t1 - b)}, ${n7(hi)}), (${n7(r.t1)}, ${n7(mid)}), (${n7(r.t1 - b)}, ${n7(lo)}), (${n7(r.t0 + b)}, ${n7(lo)})]`;
    });
    const dark = f.theme.id === 'dark-scope';
    S.push(
      `${ax}.add_collection(PolyCollection([\n    ${verts.join(',\n    ')},\n], facecolors=[${runs.map((r) => (r.unknown ? 'to_rgba("#ef4444", 0.18)' : dark ? 'to_rgba("#38bdf8", 0.12)' : 'to_rgba("#0f766e", 0.09)')).join(', ')}], edgecolors=[${runs.map((r) => (r.unknown ? '"#ef4444"' : c)).join(', ')}], linewidths=${pt(1.4)}))`
    );
    const per = s.width / (f.x.domain.max - f.x.domain.min);
    const labelled = runs.filter((r) => (r.t1 - r.t0) * per >= 34).slice(0, CODE_CAPS.frameLabels);
    if (labelled.length > 0) {
      S.push(
        `for t, s in zip(${arr(labelled.map((r) => (r.t0 + r.t1) / 2))}, [${labelled.map((r) => str(r.text)).join(', ')}]):`,
        `    ${ax}.text(t, ${num(mid)}, s, ha="center", va="center", fontsize=${pt(10.5)}, fontweight="semibold", color=${pyColour(f.theme.fg, '#0f172a')}, clip_on=True)`
      );
    }
  });
}

function inset(S: Script, s: SceneSubplot): void {
  const ins = s.inset;
  if (!ins) return;
  const ax = S.axOf(s);
  const r = seriesColumnsOf(ins.fft.freqs, ins.fft.magDb, ins.xDomain, Math.max(200, Math.round(s.width)));
  const c = pyColour(ins.color, '#0284c7');
  S.push(
    `fx, fy = ${arr(r.xs)}, ${arr(r.ys)}`,
    `${ax}.plot(fx, fy, color=${c}, lw=${pt(1.6)})`,
    `${ax}.fill_between(fx, fy, ${num(s.yLeft!.domain.min)}, color=${c}, alpha=0.14, lw=0)`,
    `${ax}.text(${num(1 - 8 / s.width)}, ${num(1 - 15 / s.height)}, ${str(ins.badge)}, transform=${ax}.transAxes, ha="right", va="center", fontsize=${pt(10)}, family="monospace", fontweight="semibold", bbox=dict(boxstyle="round,pad=0.3", fc=${pyColour(S.fig.theme.legendBg, '#ffffff')}, ec=${pyColour(S.fig.theme.legendBorder, '#cbd5e1')}, lw=${pt(1)}))`,
    `${ax}.set_xlim(${num(ins.xDomain.min)}, ${num(ins.xDomain.max, 1)})`
  );
}

/** The mini FFT's spectrum reduced as the canvas reduces it (one bucket pair per column). */
function seriesColumnsOf(xa: Float64Array, ya: Float64Array, d: SceneAxis['domain'], columns: number): { xs: number[]; ys: number[] } {
  const xs: number[] = [];
  const ys: number[] = [];
  const n = Math.min(xa.length, ya.length);
  let i0 = 0;
  while (i0 < n && xa[i0] < d.min) i0++;
  let i1 = n;
  while (i1 > i0 && xa[i1 - 1] > d.max) i1--;
  const k = strideFor(i1 - i0, columns * 2);
  for (let i = i0; i < i1; i += k) {
    let jMin = i;
    let jMax = i;
    for (let j = i; j < Math.min(i1, i + k); j++) {
      if (ya[j] < ya[jMin]) jMin = j;
      if (ya[j] > ya[jMax]) jMax = j;
    }
    for (const j of jMin <= jMax ? [jMin, jMax] : [jMax, jMin]) {
      if (xs.length > 0 && xs[xs.length - 1] === xa[j]) continue;
      xs.push(xa[j]);
      ys.push(ya[j]);
    }
  }
  return { xs, ys };
}

function decoders(S: Script, s: SceneSubplot): void {
  if (s.decoders.length === 0) return;
  const f = S.fig;
  const ax = S.axOf(s);
  const d = f.x.domain;
  const per = s.width / (d.max - d.min);
  S.push(`tx = ${ax}.get_xaxis_transform()`);
  s.decoders.forEach(({ decoder, frames }, row) => {
    const top = 6 + row * 22;
    const y0 = 1 - (top + 18) / s.height;
    const h = 18 / s.height;
    const shown = frames.filter((fr) => !(fr.tEnd < d.min || fr.tStart > d.max)).slice(0, CODE_CAPS.frames);
    if (shown.length === 0) {
      S.push(`${ax}.text(${num(8 / s.width)}, ${num(1 - (top + 3) / s.height)}, ${str(`${decoder.protocol.toUpperCase()}: no frames in view`)}, transform=${ax}.transAxes, va="top", fontsize=${pt(9.5)}, family="monospace", color=${pyColour(f.theme.muted, '#64748b')})`);
      return;
    }
    for (const kind of ['addr', 'data', 'control', 'error']) {
      const of = shown.filter((fr) => (fr.kind === 'addr' || fr.kind === 'error' ? fr.kind : 'data') === kind);
      if (of.length === 0) continue;
      S.push(`${ax}.broken_barh([${of.map((fr) => `(${n7(fr.tStart)}, ${n7(Math.max(fr.tEnd - fr.tStart, 8 / per))})`).join(', ')}], (${num(y0)}, ${num(h)}), transform=tx, facecolors=${pyStr(frameColour(kind))}, alpha=0.85, clip_on=True)`);
    }
    const labelled = shown.filter((fr) => Math.max(8, (Math.min(fr.tEnd, d.max) - Math.max(fr.tStart, d.min)) * per) > 22).slice(0, CODE_CAPS.frameLabels);
    if (labelled.length > 0) {
      S.push(
        `for t, s in zip(${arr(labelled.map((fr) => (Math.max(fr.tStart, d.min) + Math.min(fr.tEnd, d.max)) / 2))}, [${labelled.map((fr) => str(fr.label)).join(', ')}]):`,
        `    ${ax}.text(t, ${num(y0 + h / 2)}, s, transform=tx, ha="center", va="center", color="#ffffff", fontsize=${pt(9.5)}, family="monospace", fontweight="bold", clip_on=True)`
      );
    }
  });
}

function spans(S: Script, s: SceneSubplot): void {
  const f = S.fig;
  const ax = S.axOf(s);
  const muted = pyColour(f.theme.muted, '#64748b');
  for (const sp of s.spans) {
    const fill = fillArgs(sp.color, 'rgba(16,185,129,0.14)', sp.opacity, 0.16);
    const show = sp.showLabel !== false && sp.label;
    if (sp.orientation === 'v') {
      S.push(`${ax}.axvspan(${num(sp.min)}, ${num(sp.max)}, ${fill}, lw=0)`);
      if (show) S.push(`${ax}.text(${num((sp.min + sp.max) / 2)}, ${num(1 - 6 / s.height)}, ${str(sp.label)}, transform=${ax}.get_xaxis_transform(), ha="center", va="top", color=${muted}, fontsize=${pt(10)}, fontweight="semibold", clip_on=True)`);
    } else {
      S.push(`${ax}.axhspan(${num(sp.min)}, ${num(sp.max)}, ${fill}, lw=0)`);
      if (show) S.push(`${ax}.text(${num(1 - 8 / s.width)}, ${num((sp.min + sp.max) / 2)}, ${str(sp.label)}, transform=${ax}.get_yaxis_transform(), ha="right", va="center", color=${muted}, fontsize=${pt(10)}, fontweight="semibold", clip_on=True)`);
    }
  }
  for (const sp of f.cursorSpans) {
    if (sp.subplot !== s.index || s.kind !== 'analog') continue;
    S.push(`${ax}.axvspan(${num(sp.min)}, ${num(sp.max)}, ${fillArgs(sp.color, f.theme.cursorB, sp.opacity, 0.16)}, lw=0)`);
    if (sp.showLabel && sp.label) S.push(`${ax}.text(${num((sp.min + sp.max) / 2)}, ${num(1 - 20 / s.height)}, ${str(sp.label)}, transform=${ax}.get_xaxis_transform(), ha="center", va="top", color=${muted}, fontsize=${pt(10)}, fontweight="semibold", clip_on=True)`);
  }
}

function refLines(S: Script, s: SceneSubplot): void {
  const f = S.fig;
  const bbox = `bbox=dict(boxstyle="round,pad=0.25", fc=${pyColour(f.theme.legendBg, '#ffffff')}, ec="none")`;
  // U7f (BL322): a label stacked under (or over) an earlier one is moved by the display list's own shift, as an
  // offset in points; one that overlaps nothing is the plain `text` it always was.
  const places = s.refLines.some((r) => r.label) ? refLabelPlaces(f, s) : null;
  const label = (ax: string, x: string, y: string, transform: string, text: string, rest: string, dy: number) =>
    dy === 0
      ? `${ax}.text(${x}, ${y}, ${text}, transform=${transform}, ${rest})`
      : `${ax}.annotate(${text}, (${x}, ${y}), xycoords=${transform}, xytext=(0, ${pt(-dy)}), textcoords="offset points", ${rest})`;
  for (let i = 0; i < s.refLines.length; i++) {
    const r = s.refLines[i];
    const dy = places ? places[i].shift : 0;
    const ax = S.axOf(s, r.yAxis === 'right');
    const c = pyColour(r.color || f.theme.muted, '#64748b');
    if (r.orientation === 'h') {
      S.push(`${ax}.axhline(${num(r.value)}, color=${c}, lw=${pt(1.25)}, ls=(0, (5, 4)), label=${str(r.label)})`);
      if (r.label) S.push(label(ax, num(1 - 8 / s.width), num(r.value), `${ax}.get_yaxis_transform()`, str(r.label), `ha="right", va="bottom", color=${c}, fontsize=${pt(10.5)}, fontweight="semibold", ${bbox}`, dy));
    } else {
      S.push(`${ax}.axvline(${num(r.value)}, color=${c}, lw=${pt(1.25)}, ls=(0, (5, 4)), label=${str(r.label)})`);
      if (r.label) S.push(label(ax, num(r.value), num(1 - 12 / s.height), `${ax}.get_xaxis_transform()`, str(r.label), `ha="left", va="top", color=${c}, fontsize=${pt(10.5)}, fontweight="semibold", ${bbox}`, dy));
    }
  }
}

function cursors(S: Script): void {
  const f = S.fig;
  const lanes = timeLanes(f);
  const pill = (fc: string) => `bbox=dict(boxstyle="round,pad=0.25", fc=${fc}, ec="none")`;
  const v = shownVCursors(f);
  if (v.length > 0 && lanes.length > 0) {
    S.push('', '# Cursors');
    for (const c of v) {
      const col = pyColour(c.color, '#dc2626');
      for (const s of lanes) S.push(`${S.axOf(s)}.axvline(${num(c.value)}, color=${col}, lw=${pt(1.5)}, ls=(0, (5, 3)))`);
      const top = S.axOf(lanes[0]);
      S.push(`${top}.text(${num(c.value)}, 1, ${str(c.label || c.id.toUpperCase())}, transform=${top}.get_xaxis_transform(), ha="center", va="bottom", color="#ffffff", fontsize=${pt(10)}, family="monospace", fontweight="bold", ${pill(col)})`);
      if (c.sample) {
        const lane = analogLane(f, null);
        if (lane) S.push(`${S.axOf(lane, c.sample.axis === 'right')}.plot([${num(c.value)}], [${num(c.sample.y)}], marker="o", ms=${pt(9)}, mfc="none", mec=${col}, mew=${pt(1.5)})`);
      }
    }
    const xLane = lanes.find((s) => s.xAxis) ?? lanes[lanes.length - 1];
    for (const b of cursorBadges(f)) {
      const ax = S.axOf(xLane);
      S.push(`${ax}.annotate(${str(b.text)}, xy=(${num(b.cursor.value)}, 0), xycoords=${ax}.get_xaxis_transform(), xytext=(0, -3), textcoords="offset points", ha="center", va="top", color="#ffffff", fontsize=${pt(10.5)}, family="monospace", ${pill(pyColour(b.cursor.color, '#dc2626'))})`);
    }
  }
  const h = hCursors(f);
  for (const { cursor: c, lane, text } of h) {
    const ax = S.axOf(lane, c.axis === 'right');
    const col = pyColour(c.color, '#d97706');
    S.push(
      `${ax}.axhline(${num(c.value)}, color=${col}, lw=${pt(1.4)}, ls=(0, (5, 3)))`,
      `${ax}.text(${num(1 - 4 / lane.width)}, ${num(c.value)}, ${str(text)}, transform=${ax}.get_yaxis_transform(), ha="right", va="center", color="#ffffff", fontsize=${pt(10)}, family="monospace", fontweight="bold", ${pill(col)})`
    );
  }
  const dy = h.length > 0 ? deltaYReadout(f) : null;
  if (dy) {
    const ax = S.axOf(dy.lane);
    S.push(`${ax}.text(${num(1 - 8 / dy.lane.width)}, ${num(16 / dy.lane.height)}, ${str(dy.text)}, transform=${ax}.transAxes, ha="right", va="center", fontsize=${pt(10)}, family="monospace", bbox=dict(boxstyle="round,pad=0.35", fc=${pyColour(f.theme.legendBg, '#ffffff')}, ec=${pyColour(f.theme.legendBorder, '#cbd5e1')}))`);
  }
}

/** A callout's padding in its font's size: around a line of 10.5 units (matplotlib's own line height) the box is 20 high. */
const BOX_PAD = 0.476;

function markers(S: Script): void {
  const f = S.fig;
  if (f.markers.length > 0) S.push('', '# Markers');
  for (const m of f.markers) {
    const lane = analogLane(f, m.subplot);
    if (!lane) continue;
    const ax = S.axOf(lane, m.axis === 'right');
    const col = pyColour(m.color, '#dc2626');
    S.push(`${ax}.plot([${num(m.x)}], [${num(m.y)}], ls="none", marker=${mk(m.shape)}, ms=${pt(11)}, color=${col}, mec=${pyColour(f.theme.bg, '#ffffff')}, mew=${pt(1.5)}, zorder=6)`);
    if (!m.showLabel) continue;
    const cap = markerCaption(f, m);
    const text = m.label ? `${str(cap.label)} + ${str(cap.coords)}` : str(cap.coords);
    // BL329: the box as the display list draws it (displayOverlay.ts `markerItems`): 20 units high with its top left
    // corner at the offsets from the pin (10 right and 26 up when they are not set). The text is set by its left end
    // and its middle, 10 units under the box's top, and `BOX_PAD` of its size around it makes the box 20 high. The
    // leader is dashed when the label was moved (both offsets set) unless the marker says which.
    const moved = Number.isFinite(m.labelDx) && Number.isFinite(m.labelDy);
    S.push(`${ax}.annotate(${text}, xy=(${num(m.x)}, ${num(m.y)}), xytext=(${pt((m.labelDx ?? 10) + BOX_PAD * 10.5)}, ${pt(-((m.labelDy ?? -26) + 10))}), textcoords="offset points", ha="left", va="center", fontsize=${pt(10.5)}, color=${pyColour(f.theme.fg, '#0f172a')}, bbox=dict(boxstyle="round,pad=${BOX_PAD}", fc=${pyColour(f.theme.legendBg, '#ffffff')}, ec=${col}, lw=${pt(1)}), arrowprops=dict(arrowstyle="-", color=${col}, lw=${pt(1)}${(m.leaderDash ?? moved) ? ', ls=(0, (3, 2))' : ''}), zorder=7)`);
  }
}

function annotations(S: Script): void {
  const f = S.fig;
  const th = f.theme;
  if (f.annotations.length > 0) S.push('', '# Text boxes and arrows');
  for (const a of f.annotations) {
    const lane = f.subplots.find((s) => s.index === a.subplot) ?? f.subplots[0];
    if (!lane || lane.kind !== 'analog') continue;
    const ax = S.axOf(lane, a.yAxis === 'right');
    const weight = a.fontWeight === 'normal' ? 'normal' : 'semibold';
    if (a.kind === 'textbox') {
      const size = a.fontSize ?? 11.5;
      const pad = a.padding ?? 8;
      const bw = a.borderWidth ?? 1.25;
      const bgOp = a.bgOpacity ?? 0.94;
      const align = a.textAlign === 'center' || a.textAlign === 'right' ? a.textAlign : 'left';
      S.push(
        `${ax}.annotate(${str(a.text || 'Note')}, xy=(${num(a.x)}, ${num(a.y)}), xytext=(${pt(pad)}, 0), textcoords="offset points", ha="left", va="center", multialignment=${pyStr(align)}, fontsize=${pt(size)}, fontweight=${pyStr(weight)}, color=${pyColour(a.color || th.fg, '#0f172a')}, linespacing=1.35, bbox=dict(boxstyle="round,pad=${num(Math.round((pad / size) * 100) / 100)}", fc=${bgOp > 0.01 ? rgba(a.bgColor || th.bg, '#ffffff', bgOp) : '"none"'}, ec=${bw > 0 ? pyColour(a.color || th.legendBorder, '#cbd5e1') : '"none"'}, lw=${pt(bw)}), zorder=8)`
      );
    } else {
      const col = pyColour(a.color || th.fg, '#0f172a');
      const box = a.text ? `, bbox=dict(boxstyle="round,pad=0.3", fc=${pyColour(a.bgColor || th.legendBg, '#ffffff')}, ec=${col}, lw=${pt(1)})` : '';
      S.push(
        `${ax}.annotate(${str(a.text)}, xy=(${num(a.x)}, ${num(a.y)}), xytext=(${num(a.x2 ?? a.x)}, ${num(a.y2 ?? a.y)}), ha="center", va="bottom", fontsize=${pt(a.fontSize ?? 11)}, fontweight=${pyStr(weight)}, color=${col}${box}, arrowprops=dict(arrowstyle="-|>", color=${col}, lw=${pt(1.8)}, mutation_scale=${pt(14)}, shrinkA=0, shrinkB=0), zorder=8)`
      );
    }
  }
}

function legendAndTitle(S: Script): void {
  const f = S.fig;
  const th = f.theme;
  for (const lg of [f.legend, ...(f.laneLegends ?? [])]) {
    if (!lg || lg.entries.length === 0) continue;
    const handles = lg.entries.map((e) =>
      lg.scatter
        ? `Line2D([], [], ls="none", marker=${mk(e.marker)}, ms=${pt(7)}, color=${pyColour(e.color, '#2563eb')})`
        : `Line2D([], [], color=${pyColour(e.color, '#2563eb')}, lw=${pt(2.2)}, ls=${ls(e.lineStyle)}${e.marker !== 'none' ? `, marker=${mk(e.marker)}, ms=${pt(6)}` : ''})`
    );
    S.push(
      '',
      '# Legend, where the plot has it',
      `handles = [\n    ${handles.join(',\n    ')},\n]`,
      `fig.legend(handles, [${lg.entries.map((e) => str(e.label)).join(', ')}], loc="upper left", bbox_to_anchor=(${num(lg.box.x / f.width)}, ${num(1 - lg.box.y / f.height)}), ncol=${lg.box.outsideTop ? lg.entries.length : 1}, fontsize=${pt(lg.font.size)}, frameon=True, facecolor=${pyColour(th.legendBg, '#ffffff')}, edgecolor=${pyColour(th.legendBorder, '#cbd5e1')}, framealpha=1, borderaxespad=0, handlelength=1.8)`
    );
  }
  if (f.title) {
    const first = f.subplots[0];
    const cx = first ? first.x + first.width / 2 : f.width / 2;
    S.push(`fig.text(${num(cx / f.width)}, ${num(1 - 22 / f.height)}, ${rich(f.title.text)}, ha="center", va="center", fontsize=${pt(f.title.font.size)}, fontweight="bold", color=${pyColour(th.fg, '#0f172a')})`);
  }
}

/** The matplotlib script of an export figure; `dataFile` is the CSV beside it. */
export function matplotlibScript(ef: ExportFigure, dataFile = 'plotter_data.csv'): string {
  const f = ef.scene;
  const th = f.theme;
  const S = new Script(f, ef, dataColumns(ef.traces));
  const transparent = f.background === null;
  S.push(
    '"""The plotter\'s figure as a matplotlib script (yotasage.github.io/plotter).',
    '',
    'The samples are read from the CSV file beside this script (x and y_1, y_2, ... in base units, gains and offsets',
    'applied). Each lane is an axes at the place the plotter drew it; fits are their closed form with the fitted numbers.',
    '"""',
    'import numpy as np',
    'import pandas as pd',
    'import matplotlib.pyplot as plt',
    'from matplotlib import ticker',
    'from matplotlib.collections import LineCollection, PolyCollection',
    'from matplotlib.colors import LinearSegmentedColormap, to_rgba',
    'from matplotlib.lines import Line2D',
    '',
    `df = pd.read_csv(${pyStr(dataFile)})`,
    'x = df["x"].to_numpy(dtype=float)'
  );
  for (const [, c] of S.cols) S.push(`${c} = df[${pyStr(c)}].to_numpy(dtype=float)`);
  S.push(
    '',
    'plt.rcParams.update({',
    `    "font.family": ${pyStr(familyOf(th.fontFamily))},`,
    `    "font.size": ${pt(f.fonts.tick.size)},`,
    `    "text.color": ${pyColour(th.fg, '#0f172a')},`,
    `    "axes.labelcolor": ${pyColour(th.fg, '#0f172a')},`,
    `    "axes.linewidth": ${pt(1)},`,
    `    "xtick.color": ${pyColour(th.spine, '#334155')},`,
    `    "ytick.color": ${pyColour(th.spine, '#334155')},`,
    `    "xtick.labelcolor": ${pyColour(th.muted, '#64748b')},`,
    `    "ytick.labelcolor": ${pyColour(th.muted, '#64748b')},`,
    `    "xtick.direction": ${pyStr(f.tickDirection)},`,
    `    "ytick.direction": ${pyStr(f.tickDirection)},`,
    '})',
    '',
    `W, H = ${num(f.width)}, ${num(f.height)}  # figure units: CSS pixels, 100 per inch here`,
    `X0, X1 = ${num(f.x.domain.min)}, ${num(f.x.domain.max, 1)}`,
    `fig = plt.figure(figsize=(W / 100, H / 100), dpi=100, facecolor=${transparent ? '"none"' : pyColour(f.background, '#ffffff')})`,
    '',
    '',
    'def place(x0, y0, w, h):',
    '    """A lane\'s rectangle (figure units, y down) as a matplotlib axes rectangle."""',
    '    return [x0 / W, 1 - (y0 + h) / H, w / W, h / H]',
    '',
    '',
    'def si(power):',
    '    """Tick labels in units of 10**power (the SI prefix is in the axis label)."""',
    '    scale = 10.0 ** -power',
    '    return ticker.FuncFormatter(lambda v, _: f"{v * scale:.6g}")',
    '',
    '',
    'def thin(xv, yv, n):',
    '    """The samples in view, every k-th so at most about n remain."""',
    '    m = (xv >= X0) & (xv <= X1) & np.isfinite(yv)',
    '    k = max(1, int(m.sum()) // max(1, n))',
    '    return xv[m][::k], yv[m][::k]',
    ''
  );
  for (const s of f.subplots) {
    laneAxes(S, s);
    spans(S, s);
    if (s.content === 'series') {
      fills(S, s);
      seriesLines(S, s);
      fitLines(S, s);
    } else if (s.content === 'histogram') histogram(S, s);
    else if (s.content === 'eye') eye(S, s);
    else if (s.content === 'spectrogram') spectrogram(S, s);
    else if (s.content === 'xy') xy(S, s);
    else if (s.content === 'digital') digital(S, s);
    else if (s.content === 'inset') inset(S, s);
    refLines(S, s);
    decoders(S, s);
    const ax = S.axOf(s);
    if (s.kind !== 'fft') limits(S, ax, 'x', s.xOwn ?? f.x);
    if (s.kind !== 'digital') limits(S, ax, 'y', s.yLeft);
    if (s.yRight) limits(S, `${ax}r`, 'y', s.yRight);
  }
  cursors(S);
  markers(S);
  annotations(S);
  legendAndTitle(S);
  S.push(...captionPy(f, str, pyColour));
  S.push('', `fig.savefig("figure.png", dpi=300${transparent ? ', transparent=True' : ''})`, 'plt.show()');
  return S.lines.join('\n');
}
