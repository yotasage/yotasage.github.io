/**
 * Publication-grade TikZ/pgfplots (.tex) and reproducible Matplotlib Python (.py)
 * code generators supporting stacked subplots, dual-Y axes, shaded spans,
 * reference lines, regression overlays, bar/stem/area/xy/histogram/eye modes,
 * despine, and inward/outward ticks.
 */

import {
  cleanForExport,
  colourHex6,
  FALLBACK_COLOUR,
  oneOf,
  pyColour,
  pyNum,
  pyStr,
  texRuns,
  texText,
} from './escape';
import { resolveSpanBounds } from './interaction';
import { computePlotLayout } from './layout';
import { traceSeries } from './traceData';
import { parseScientificRichText } from './richText';
import { computePolynomialRegression } from './stats';
import { CursorState, FigureConfig, LineStyle, ResolvedTrace } from './types';

/** A label that may hold rich text (`V_{out}`, `x^2`) as TeX, built from the parsed runs, never copied raw. */
function texRich(s: unknown): string {
  return texRuns(parseScientificRichText(typeof s === 'string' ? s : s == null ? '' : String(s)));
}

const ALIGNS = ['left', 'center', 'right'] as const;

/** Generate standalone TikZ / pgfplots LaTeX (.tex) document. */
export function exportPlotTikz(
  traces: ResolvedTrace[],
  figure: FigureConfig,
  cursors?: CursorState
): string {
  ({ traces, figure } = cleanForExport(traces, figure));
  const layout = computePlotLayout(traces, figure, 960, 540);
  const analogSubs = layout.subplots.filter((s) => s.kind === 'analog');
  const subsToEmit = analogSubs.length > 0 ? analogSubs : layout.subplots;
  const multiSub = subsToEmit.length > 1;
  const gridOpt =
    figure.showGrid && figure.showMinorGrid
      ? '  grid=both,'
      : figure.showGrid
        ? '  grid=major,'
        : figure.showMinorGrid
          ? '  grid=minor,'
          : '';
  const tickDirOpt = figure.tickDirection === 'in' ? '  tick align=inside,' : '  tick align=outside,';
  const despineOpt = figure.despine ? '  axis lines*=left,' : '';

  const lines: string[] = [
    '\\documentclass[tikz,border=4pt]{standalone}',
    '\\usepackage{pgfplots}',
    multiSub ? '\\usepgfplotslibrary{groupplots}' : '',
    '\\pgfplotsset{compat=1.18}',
    '\\begin{document}',
    '\\begin{tikzpicture}',
  ].filter(Boolean);

  // Define trace colors upfront
  for (const tr of traces.filter((t) => t.config.visible)) {
    const hex = colourHex6(tr.config.color, FALLBACK_COLOUR);
    lines.push(`\\definecolor{c${tr.config.id.replace(/[^a-zA-Z0-9]/g, '')}}{HTML}{${hex}}`);
  }

  if (multiSub) {
    lines.push(
      `\\begin{groupplot}[group style={group size=1 by ${subsToEmit.length}, vertical sep=1.1cm}, width=12cm, height=${Math.max(4, Math.round(9 / subsToEmit.length))}cm]`
    );
  }

  subsToEmit.forEach((sub, sIdx) => {
    const isBottom = sIdx === subsToEmit.length - 1;
    const envOpen = multiSub ? '\\nextgroupplot[' : '\\begin{axis}[';
    const header = [
      envOpen,
      !multiSub ? '  width=12cm, height=7cm,' : '',
      sIdx === 0 && figure.title ? `  title={${texRich(figure.title)}},` : '',
      isBottom && figure.showXLabel !== false ? `  xlabel={${texRich(layout.xLabelRaw ?? (layout.xLabel || figure.xLabel))}},` : '',
      figure.showYLabel !== false && sub.yLeftLabel ? `  ylabel={${texRich(sub.yLeftLabelRaw ?? sub.yLeftLabel)}},` : '',
      figure.showXTicks === false ? '  xticklabels={,,},' : '',
      figure.showYTicks === false ? '  yticklabels={,,},' : '',
      figure.xScale === 'log' ? '  xmode=log,' : '',
      figure.yLeftScale === 'log' ? '  ymode=log,' : '',
      gridOpt,
      tickDirOpt,
      despineOpt,
      figure.showLegend && sIdx === 0 ? '  legend pos=north east,' : '',
      ']',
    ].filter(Boolean);
    lines.push(...header);

    // Shaded spans
    for (const span of figure.spans) {
      if (span.subplot !== sub.index) continue;
      const { min, max, active } = resolveSpanBounds(span, cursors);
      if (!active) continue;
      const alpha = typeof span.opacity === 'number' ? Math.max(0.02, Math.min(0.85, span.opacity)) : 0.35;
      if (span.orientation === 'v') {
        lines.push(
          `\\fill[green!20, opacity=${alpha.toFixed(2)}] (axis cs:${min.toPrecision(6)},\\pgfkeysvalueof{/pgfplots/ymin}) rectangle (axis cs:${max.toPrecision(6)},\\pgfkeysvalueof{/pgfplots/ymax});`
        );
      } else {
        lines.push(
          `\\fill[green!20, opacity=${alpha.toFixed(2)}] (axis cs:\\pgfkeysvalueof{/pgfplots/xmin},${min.toPrecision(6)}) rectangle (axis cs:\\pgfkeysvalueof{/pgfplots/xmax},${max.toPrecision(6)});`
        );
      }
    }

    // Reference lines
    for (const ref of figure.refLines) {
      if (ref.subplot !== sub.index) continue;
      if (ref.orientation === 'h') {
        lines.push(
          `\\draw[dashed, gray] (axis cs:\\pgfkeysvalueof{/pgfplots/xmin},${ref.value.toPrecision(6)}) -- (axis cs:\\pgfkeysvalueof{/pgfplots/xmax},${ref.value.toPrecision(6)});`
        );
      } else {
        lines.push(
          `\\draw[dashed, gray] (axis cs:${ref.value.toPrecision(6)},\\pgfkeysvalueof{/pgfplots/ymin}) -- (axis cs:${ref.value.toPrecision(6)},\\pgfkeysvalueof{/pgfplots/ymax});`
        );
      }
    }

    for (const tr of sub.traces) {
      if (!tr.config.visible) continue;
      const cid = `c${tr.config.id.replace(/[^a-zA-Z0-9]/g, '')}`;
      const { xs, ys } = traceSeries(tr, layout.xDomain.min, layout.xDomain.max, 400, 5);
      const styleOpts = [
        `color=${cid}`,
        `line width=${(tr.config.lineWidth * 0.6).toFixed(2)}pt`,
        tr.config.lineStyle === 'dashed' ? 'dashed' : tr.config.lineStyle === 'dotted' ? 'dotted' : '',
        figure.mode === 'scatter' ? 'only marks' : '',
        figure.mode === 'step' ? 'const plot' : '',
        figure.mode === 'stem' ? 'ycomb, mark=*' : '',
        figure.mode === 'bar' ? 'ybar, fill=' + cid : '',
      ].filter(Boolean);
      lines.push(`\\addplot[${styleOpts.join(', ')}] coordinates {`);
      for (let i = 0; i < xs.length; i++) {
        lines.push(`  (${xs[i].toPrecision(6)}, ${ys[i].toPrecision(6)})`);
      }
      lines.push('};');
      if (figure.showLegend) {
        lines.push(`\\addlegendentry{${texText(tr.config.label)}}`);
      }
    }

    // Markers & annotations for this subplot
    for (const m of figure.markers.filter((mk) => mk.subplot === sub.index)) {
      const pinOpt = m.showLabel === false ? '' : `pin=45:{${texText(m.label || 'M')}}, `;
      lines.push(
        `\\node[${pinOpt}circle, fill, inner sep=1.6pt] at (axis cs:${m.x.toPrecision(6)},${m.y.toPrecision(6)}) {};`
      );
    }
    for (const ann of figure.annotations.filter((a) => a.subplot === sub.index)) {
      if (ann.kind === 'textbox') {
        const texBody = String(ann.text ?? '').split('\n').map(texText).join(' \\\\ ');
        const align = oneOf(ann.textAlign, ALIGNS, 'left');
        lines.push(
          `\\node[draw, fill=white, align=${align}, font=\\footnotesize, anchor=west] at (axis cs:${ann.x.toPrecision(6)},${ann.y.toPrecision(6)}) {${texBody}};`
        );
      } else {
        const x2 = ann.x2 ?? ann.x;
        const y2 = ann.y2 ?? ann.y;
        lines.push(
          `\\draw[->, thick] (axis cs:${x2.toPrecision(6)},${y2.toPrecision(6)}) node[above, font=\\footnotesize] {${texText(ann.text)}} -- (axis cs:${ann.x.toPrecision(6)},${ann.y.toPrecision(6)});`
        );
      }
    }

    if (!multiSub) lines.push('\\end{axis}');
  });

  if (multiSub) lines.push('\\end{groupplot}');
  lines.push('\\end{tikzpicture}', '\\end{document}');
  return lines.join('\n');
}

/** Generate clean, idiomatic, reproducible Matplotlib Python script matching the current figure. */
export function generateMatplotlibCode(
  traces: ResolvedTrace[],
  figure: FigureConfig,
  cursors?: CursorState
): string {
  ({ traces, figure } = cleanForExport(traces, figure));
  const layout = computePlotLayout(traces, figure, 960, 540);
  const visible = traces.filter((t) => t.config.visible);
  const nSub = layout.subplots.length;
  const multiSub = nSub > 1;
  const styleLine =
    figure.theme === 'dark-scope'
      ? "plt.style.use('dark_background')"
      : figure.theme === 'seaborn-clean'
        ? "plt.style.use('seaborn-v0_8-darkgrid')"
        : '';

  const lsMap: Record<LineStyle, string> = {
    solid: '-',
    dashed: '--',
    dotted: ':',
    dashdot: '-.',
  };

  const traceColIndex = new Map<string, string>();
  visible.forEach((tr, idx) => traceColIndex.set(tr.config.id, `y_${idx + 1}`));

  const lines: string[] = [
    'import numpy as np',
    'import pandas as pd',
    'import matplotlib.pyplot as plt',
    '',
    styleLine,
    'df = pd.read_csv("plotter_data.csv")',
    multiSub
      ? `fig, axes = plt.subplots(${nSub}, 1, sharex=True, figsize=(${(8 * Math.min(2, figure.aspectRatio / 1.5)).toFixed(1)}, ${(3.2 * nSub).toFixed(1)}), dpi=300)`
      : `fig, ax = plt.subplots(figsize=(${(8 * Math.min(2, figure.aspectRatio / 1.5)).toFixed(1)}, 4.8), dpi=300)`,
    '',
  ].filter((l, i, arr) => !(l === '' && arr[i - 1] === ''));

  layout.subplots.forEach((sub, sIdx) => {
    const axVar = multiSub ? `axes[${sIdx}]` : 'ax';
    const hasRight = sub.traces.some((t) => t.config.yAxis === 'right');
    const ax2Var = multiSub ? `ax2_${sIdx}` : 'ax2';
    if (hasRight) lines.push(`${ax2Var} = ${axVar}.twinx()`);

    // Shaded spans
    for (const span of figure.spans.filter((sp) => sp.subplot === sub.index)) {
      const { min, max, label, active } = resolveSpanBounds(span, cursors);
      if (!active) continue;
      const col = pyColour(span.color, '#10b981');
      const alpha = typeof span.opacity === 'number' ? Math.max(0.02, Math.min(0.85, span.opacity)) : 0.16;
      const lbl = span.showLabel !== false && label ? `, label=${pyStr(label)}` : '';
      if (span.orientation === 'v') {
        lines.push(`${axVar}.axvspan(${pyNum(min)}, ${pyNum(max)}, color=${col}, alpha=${alpha.toFixed(2)}${lbl})`);
      } else {
        lines.push(`${axVar}.axhspan(${pyNum(min)}, ${pyNum(max)}, color=${col}, alpha=${alpha.toFixed(2)}${lbl})`);
      }
    }

    // Plot traces in subplot
    if (figure.mode === 'eye' && sub.traces.length > 0) {
      const colName = traceColIndex.get(sub.traces[0].config.id) ?? 'y_1';
      lines.push(
        `# Fold signal into ${pyNum(figure.eye.uiSpan, 2)}-UI eye diagram`,
        `ui = ${pyNum(figure.eye.uiPeriod, 1)}`,
        `span = ${pyNum(figure.eye.uiSpan, 2)} * ui`,
        `phase = np.mod(df["x"] - ${pyNum(figure.eye.triggerOffset)}, span)`,
        `splits = np.where(np.diff(phase) < 0)[0] + 1`,
        `for px, py in zip(np.split(phase, splits), np.split(df["${colName}"].to_numpy(), splits)):`,
        `    ${axVar}.plot(px, py, color=${pyColour(sub.traces[0].config.color, FALLBACK_COLOUR)}, lw=${sub.traces[0].config.lineWidth.toFixed(1)}, alpha=${Math.max(0.2, sub.traces[0].config.opacity).toFixed(2)})`
      );
    } else if (figure.mode === 'xy' && sub.traces.length >= 2) {
      const xSrc = sub.traces.find((t) => t.config.id === figure.xyXTraceId) ?? sub.traces[0];
      const xCol = traceColIndex.get(xSrc.config.id) ?? 'y_1';
      for (const tr of sub.traces) {
        if (tr.config.id === xSrc.config.id) continue;
        const yCol = traceColIndex.get(tr.config.id) ?? 'y_2';
        lines.push(
          `${axVar}.plot(df["${xCol}"], df["${yCol}"], color=${pyColour(tr.config.color, FALLBACK_COLOUR)}, lw=${tr.config.lineWidth.toFixed(1)}, label=${pyStr(tr.config.label)})`
        );
      }
    } else {
      sub.traces.forEach((tr, tIdx) => {
        const axisVar = tr.config.yAxis === 'right' && hasRight ? ax2Var : axVar;
        const colName = traceColIndex.get(tr.config.id) ?? `y_${tIdx + 1}`;
        const label = pyStr(tr.config.label);
        const color = pyColour(tr.config.color, FALLBACK_COLOUR);
        const ls = pyStr(lsMap[tr.config.lineStyle] ?? '-');
        if (figure.mode === 'scatter') {
          lines.push(
            `${axisVar}.scatter(df["x"], df["${colName}"], s=${(tr.config.markerSize * 6).toFixed(0)}, color=${color}, alpha=${tr.config.opacity.toFixed(2)}, label=${label})`
          );
        } else if (figure.mode === 'step') {
          lines.push(
            `${axisVar}.step(df["x"], df["${colName}"], where="post", color=${color}, lw=${tr.config.lineWidth.toFixed(1)}, ls=${ls}, label=${label})`
          );
        } else if (figure.mode === 'stem') {
          lines.push(`${axisVar}.stem(df["x"], df["${colName}"], linefmt=${color}, label=${label})`);
        } else if (figure.mode === 'bar') {
          lines.push(`${axisVar}.bar(df["x"], df["${colName}"], color=${color}, alpha=${tr.config.opacity.toFixed(2)}, label=${label})`);
        } else if (figure.mode === 'area') {
          lines.push(
            `${axisVar}.plot(df["x"], df["${colName}"], color=${color}, lw=${tr.config.lineWidth.toFixed(1)}, label=${label})`,
            `${axisVar}.fill_between(df["x"], df["${colName}"], color=${color}, alpha=${(0.2 * tr.config.opacity).toFixed(2)})`
          );
        } else if (figure.mode === 'histogram') {
          if (tIdx === 0) {
            lines.push(
              `${axVar}.hist(df["${colName}"], bins=${pyNum(figure.histogram.bins, 40)}, density=${figure.histogram.density ? 'True' : 'False'}, color=${color}, alpha=0.8, edgecolor="white", label=${label})`
            );
          }
        } else {
          lines.push(
            `${axisVar}.plot(df["x"], df["${colName}"], color=${color}, lw=${tr.config.lineWidth.toFixed(1)}, ls=${ls}, alpha=${tr.config.opacity.toFixed(2)}, label=${label})`
          );
        }
      });
    }

    // Regression overlay
    if (figure.regression.enabled && sub.kind === 'analog') {
      const target = sub.traces.find((t) => t.config.id === figure.regression.traceId) ?? sub.traces[0];
      if (target) {
        const colName = traceColIndex.get(target.config.id) ?? 'y_1';
        const reg = computePolynomialRegression(target.x, target.y, figure.regression.degree, layout.xDomain.min, layout.xDomain.max);
        lines.push(
          `poly_c = np.polyfit(df["x"], df["${colName}"], ${pyNum(figure.regression.degree, 1)})`,
          `x_fit = np.linspace(df["x"].min(), df["x"].max(), 200)`,
          `${axVar}.plot(x_fit, np.polyval(poly_c, x_fit), "--", color="#e11d48", lw=2.0, label=${pyStr(reg ? `Fit (R^2=${reg.r2.toFixed(4)})` : 'Polynomial Fit')})`
        );
      }
    }

    // Reference lines
    for (const ref of figure.refLines.filter((r) => r.subplot === sub.index)) {
      if (ref.orientation === 'h') {
        lines.push(`${axVar}.axhline(${pyNum(ref.value)}, color=${pyColour(ref.color, '#64748b')}, ls="--", lw=1.2, label=${pyStr(ref.label)})`);
      } else {
        lines.push(`${axVar}.axvline(${pyNum(ref.value)}, color=${pyColour(ref.color, '#64748b')}, ls="--", lw=1.2, label=${pyStr(ref.label)})`);
      }
    }

    if (sIdx === 0 && figure.title) lines.push(`${axVar}.set_title(${pyStr(figure.title)})`);
    if (figure.showYLabel !== false && sub.yLeftLabel) {
      lines.push(`${axVar}.set_ylabel(${pyStr(sub.yLeftLabelRaw ?? sub.yLeftLabel)})`);
    }
    if (hasRight && figure.showYLabel !== false && (sub.yRightLabel || figure.yRightLabel)) {
      lines.push(`${ax2Var}.set_ylabel(${pyStr(sub.yRightLabelRaw ?? (sub.yRightLabel || figure.yRightLabel))})`);
    }
    if (figure.yLeftScale === 'log') lines.push(`${axVar}.set_yscale("log")`);
    if (figure.tickDirection === 'in') lines.push(`${axVar}.tick_params(direction="in")`);
    if (figure.despine) {
      lines.push(`${axVar}.spines["top"].set_visible(False)`);
      if (!hasRight) lines.push(`${axVar}.spines["right"].set_visible(False)`);
    }
    if (figure.showGrid && figure.showMinorGrid) {
      lines.push(`${axVar}.minorticks_on()`, `${axVar}.grid(True, which="both", alpha=0.45)`);
    } else if (figure.showGrid) {
      lines.push(`${axVar}.grid(True, which="major", alpha=0.45)`);
    } else if (figure.showMinorGrid) {
      lines.push(`${axVar}.minorticks_on()`, `${axVar}.grid(True, which="minor", alpha=0.35)`);
    }

    const subLim = figure.subplotConfigs?.[sIdx]?.yLeftLim;
    const effYLim =
      subLim ??
      (sIdx === 0
        ? figure.yLeftLim ??
          (figure.homeYLeftLim && figure.homeYLeftLim[0] != null && figure.homeYLeftLim[1] != null
            ? [figure.homeYLeftLim[0], figure.homeYLeftLim[1]]
            : null)
        : null);
    if (effYLim) lines.push(`${axVar}.set_ylim(${pyNum(effYLim[0])}, ${pyNum(effYLim[1], 1)})`);

    for (const m of figure.markers.filter((mk) => mk.subplot === sub.index)) {
      const mc = pyColour(m.color, '#dc2626');
      lines.push(
        `${axVar}.scatter([${pyNum(m.x)}], [${pyNum(m.y)}], marker="D", s=42, color=${mc}, zorder=6)`
      );
      if (m.showLabel !== false) {
        const lbl = pyStr(m.label || 'M');
        const ox = typeof m.labelDx === 'number' ? Math.round(m.labelDx) : 8;
        const oy = typeof m.labelDy === 'number' ? Math.round(-m.labelDy) : 8;
        lines.push(
          `${axVar}.annotate(${lbl}, xy=(${pyNum(m.x)}, ${pyNum(m.y)}), xytext=(${ox}, ${oy}), textcoords="offset points", fontsize=9, arrowprops=dict(arrowstyle="-", color=${mc}, lw=0.8), bbox=dict(boxstyle="round,pad=0.2", fc="white", ec=${mc}, alpha=0.9))`
        );
      }
    }

    for (const ann of figure.annotations.filter((a) => a.subplot === sub.index)) {
      const txt = pyStr(ann.text);
      const ac = pyColour(ann.color, '#0f172a');
      const ax = pyNum(ann.x);
      const ay = pyNum(ann.y);
      if (ann.kind === 'textbox') {
        lines.push(
          `${axVar}.text(${ax}, ${ay}, ${txt}, color=${ac}, fontsize=${pyNum(ann.fontSize, 10)}, fontweight=${pyStr(oneOf(ann.fontWeight, ['normal', 'bold'] as const, 'bold'))}, ha=${pyStr(oneOf(ann.textAlign, ALIGNS, 'left'))}, va="center", bbox=dict(boxstyle="round,pad=0.3", fc=${pyColour(ann.bgColor || 'white', '#ffffff')}, ec=${ac}, lw=${pyNum(ann.borderWidth, 1.2)}, alpha=${(ann.bgOpacity ?? 0.92).toFixed(2)}))`
        );
      } else {
        lines.push(
          `${axVar}.annotate(${txt}, xy=(${ax}, ${ay}), xytext=(${pyNum(ann.x2 ?? ann.x)}, ${pyNum(ann.y2 ?? ann.y)}), arrowprops=dict(arrowstyle="->", color=${ac}, lw=1.6), color=${ac}, fontsize=${pyNum(ann.fontSize, 10)})`
        );
      }
    }

    if (figure.showLegend && sIdx === 0) {
      lines.push(
        hasRight
          ? `lines, labels = ${axVar}.get_legend_handles_labels()\nlines2, labels2 = ${ax2Var}.get_legend_handles_labels()\n${axVar}.legend(lines + lines2, labels + labels2, loc="best")`
          : `${axVar}.legend(loc="best")`
      );
    }
  });

  const bottomAx = multiSub ? `axes[${nSub - 1}]` : 'ax';
  if (figure.showXLabel !== false && (layout.xLabelRaw ?? (layout.xLabel || figure.xLabel))) {
    lines.push(`${bottomAx}.set_xlabel(${pyStr(layout.xLabelRaw ?? (layout.xLabel || figure.xLabel))})`);
  }
  if (figure.showXTicks === false) lines.push(`${bottomAx}.tick_params(axis="x", labelbottom=False)`);
  if (figure.showYTicks === false) lines.push(`${bottomAx}.tick_params(axis="y", labelleft=False)`);
  if (figure.xScale === 'log') lines.push(`${bottomAx}.set_xscale("log")`);
  const effXLim =
    figure.xLim ??
    (figure.homeXLim && figure.homeXLim[0] != null && figure.homeXLim[1] != null
      ? [figure.homeXLim[0], figure.homeXLim[1]]
      : null);
  if (effXLim) lines.push(`${bottomAx}.set_xlim(${pyNum(effXLim[0])}, ${pyNum(effXLim[1], 1)})`);

  lines.push('fig.tight_layout()', 'fig.savefig("figure.png", dpi=300)', 'plt.show()');
  return lines.join('\n');
}
