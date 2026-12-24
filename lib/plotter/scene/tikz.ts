/**
 * The TikZ/pgfplots document (E2c) written from the semantic figure: each lane is an axis at the lane's own rectangle
 * (figure units at `U` pt, fonts at their CSS size times `U`), with the canvas's ticks and tick labels (SI prefixes as
 * shown), labels and grids, the series of every mode reduced to one column per unit as the canvas reduces them
 * (transforms applied), histogram, eye (persistence as a scatter of coloured cells in the eye palette, or the segments),
 * X-Y, digital lanes, the mini FFT lane, fills, fits (the closed form with the fitted numbers in a comment, the curve as
 * coordinates) with residuals, decoder frames, spans, reference lines, every cursor, markers, text boxes, arrows, the
 * legend where the plot has it and the title. Text goes through `texText`/`texRuns`, colours through `colourHex6`
 * (security.md X2); the preamble is the same for every figure.
 */
import { texText } from '../escape';
import {
  CODE_CAPS,
  digitalRuns,
  eyeStops,
  fillPolygons,
  fitFormula,
  frameColour,
  seriesColumns,
  strideFor,
  valueAt,
  xyRunPoints,
} from './code';
import { captionTikz } from './caption';
import { refLabelPlaces } from './displayPlot';
import { drawnAsRuns } from './displaySweep';
import { specCellFreq, specStops } from './specCode';
import type { ExportFigure } from './export';
import type { SceneSubplot } from './figure';
import { familyTikz, scalesTikz } from './sweepCode';
import { DASH, Doc, L, MARK, TIKZ_UNITS, axisOpts, clampTo, coords, font, fontOf, hiddenAxis, inDom, openAxis, plot, rich, tn, yDom } from './tikzBase';
import { legendEntries, legendOpts, overlay } from './tikzOverlay';

export { TIKZ_UNITS };

function seriesPlots(D: Doc, s: SceneSubplot, right: boolean): void {
  const f = D.fig;
  const xd = f.x.domain;
  const mode = f.mode;
  const analog = s.series.filter((t) => t.kind === 'analog' && (t.axis === 'right') === right);
  const all = s.series.filter((t) => t.kind === 'analog').length;
  const columns = Math.max(1, Math.round(s.width));
  for (const fl of s.fills) {
    if ((fl.series.axis === 'right') !== right) continue;
    for (const poly of fillPolygons(f, s, fl, CODE_CAPS.fillPoints)) D.push(plot([`fill=${D.c(poly.colour, '#2563eb')}`, `fill opacity=${tn(fl.opacity * D.alpha(poly.colour))}`, 'draw=none'], coords(poly.xs, poly.ys, xd, yDom(s, right)), ' --cycle'));
  }
  analog.forEach((se) => {
    const idx = s.series.filter((t) => t.kind === 'analog').indexOf(se);
    const yd = yDom(s, right);
    if (drawnAsRuns(se) && mode !== 'bar' && mode !== 'stem') return familyTikz(D, s, se, yd);
    const st = se.style;
    const c = D.c(st.color, '#2563eb');
    const op = tn(st.opacity * D.alpha(st.color));
    const r = seriesColumns(se.trace, xd, mode === 'bar' ? Math.max(1, Math.round(columns / 6)) : columns);
    if (r.xs.length === 0) return;
    const mark = `mark=${MARK[st.marker] ?? '*'}, mark size=${L(Math.max(3, st.markerSize))}, mark options={solid, fill=${c}, draw=${c}}`;
    if (mode === 'scatter') {
      D.push(plot(['only marks', mark, `opacity=${op}`], coords(r.xs, r.ys, xd, yd)));
    } else if (mode === 'stem') {
      D.push(plot(['ycomb', `draw=${c}`, `line width=${L(1.4)}`, mark, `opacity=${op}`], coords(r.xs, r.ys, xd, yd)));
    } else if (mode === 'bar') {
      const slot = (s.width / Math.max(1, r.xs.length)) * 0.78;
      const w = Math.max(2, slot / all);
      D.push(plot(['ybar', `bar width=${L(Math.max(1.5, w - 1))}`, `bar shift=${L(-slot / 2 + (idx + 0.5) * w)}`, `fill=${c}`, `fill opacity=${op}`, 'draw=none'], coords(r.xs, r.ys, xd, yd)));
    } else {
      const few = st.marker !== 'none' && r.raw && r.xs.length <= 250;
      const body = coords(r.xs, r.ys, xd, yd);
      D.push(plot([`draw=${c}`, `line width=${L(st.lineWidth)}`, DASH[st.lineStyle] ?? '', `draw opacity=${op}`, mode === 'step' ? 'const plot' : '', few ? mark : 'mark=none'], body));
      if (mode === 'area') D.push(plot([`fill=${c}`, `fill opacity=${tn(0.2 * st.opacity)}`, 'draw=none', 'mark=none'], body, ' \\closedcycle'));
    }
  });
  const fit = s.fit;
  if (fit && (fit.series.axis === 'right') === right) {
    const yd = yDom(s, right);
    const r = fit.result;
    const formula = fitFormula(fit);
    D.push(`% ${r.model} fit, R^2 = ${tn(r.r2)}${formula ? `: ${formula}` : ''}`);
    const xs: number[] = [];
    const ys: number[] = [];
    for (let i = 0; i <= 160; i++) {
      const xv = xd.min + (i / 160) * (xd.max - xd.min);
      xs.push(xv);
      ys.push(r.evaluate(xv));
    }
    D.push(plot([`draw=${D.c(fit.color, '#e11d48')}`, `line width=${L(2)}`, `dash pattern=on ${L(6)} off ${L(4)}`, 'mark=none'], coords(xs, ys, xd, yd)));
    if (fit.showResiduals && r.residualsX.length > 0) {
      const k = Math.max(1, Math.floor(r.residualsX.length / 90));
      const rx: number[] = [];
      const ry: number[] = [];
      for (let i = 0; i < r.residualsX.length; i += k) {
        const xv = r.residualsX[i];
        const fy = r.evaluate(xv);
        rx.push(xv, xv, NaN);
        ry.push(fy, fy + r.residualsY[i], NaN);
      }
      D.push(plot([`draw=${D.c(fit.residualColor, '#7c3aed')}`, `line width=${L(1)}`, 'draw opacity=0.5', 'mark=none'], coords(rx, ry, xd, yd)));
    }
  }
}

function histogramPlots(D: Doc, s: SceneSubplot): void {
  const h = s.histogram;
  if (!h) return;
  const f = D.fig;
  const xd = f.x.domain;
  const yd = yDom(s, false);
  if (h.multi) {
    // N5: every trace on the shared bins, translucent, with its mean (solid) and mean ± σ (dashed; σ with n − 1).
    D.push(`% Histograms of ${h.multi.length} traces on shared bins, each with its mean and mean +/- sigma`);
    for (const m of h.multi) {
      const st = m.series.style;
      const col = D.c(st.color, '#2563eb');
      const hs = [...m.data.heights, m.data.heights[m.data.heights.length - 1] ?? 0];
      D.push(plot(['ybar interval', `fill=${col}`, `fill opacity=${tn(0.36 * st.opacity)}`, `draw=${col}`, `line width=${L(1.4)}`], coords(m.data.edges, hs, xd, yd)));
    }
    for (const m of h.multi) {
      const col = D.c(m.series.style.color, '#2563eb');
      const { mean, std } = m.stats;
      D.push(`\\draw[${col}, line width=${L(1.8)}] (axis cs:${tn(mean)},${tn(yd.min)}) -- (axis cs:${tn(mean)},${tn(yd.max)});`);
      if (std > 0) for (const v of [mean - std, mean + std]) D.push(`\\draw[${col}, line width=${L(1.2)}, dashed] (axis cs:${tn(v)},${tn(yd.min)}) -- (axis cs:${tn(v)},${tn(yd.max)});`);
    }
    return;
  }
  const st = h.series.style;
  const e = h.data.edges;
  const hs = [...h.data.heights, h.data.heights[h.data.heights.length - 1] ?? 0];
  D.push(plot(['ybar interval', `fill=${D.c(st.color, '#2563eb')}`, `fill opacity=${tn(0.78 * st.opacity)}`, `draw=${D.c(f.theme.axesBg, '#ffffff')}`, `line width=${L(0.8)}`], coords(e, hs, xd, yd)));
  if (h.gaussian && h.data.std > 1e-12) {
    const scale = h.density ? 1 : h.data.totalCount * h.data.binWidth;
    const xs: number[] = [];
    const ys: number[] = [];
    for (let i = 0; i <= 120; i++) {
      const xv = xd.min + (i / 120) * (xd.max - xd.min);
      const z = (xv - h.data.mean) / h.data.std;
      xs.push(xv);
      ys.push((scale / (h.data.std * Math.sqrt(2 * Math.PI))) * Math.exp(-0.5 * z * z));
    }
    D.push(plot([`draw=${D.c(h.gaussianColor, '#dc2626')}`, `line width=${L(2.1)}`, 'mark=none'], coords(xs, ys, xd, yd)));
  }
}

/**
 * N7a: the spectrogram as cells of at most 120 × 72, each the largest raster cell in it, coloured over the colour range
 * in the map's nine stops (the TikZ cannot embed the picture itself).
 */
function spectrogramPlots(D: Doc, s: SceneSubplot): void {
  const m = s.spectrogram?.made;
  if (!m || m.result.cols === 0) return;
  const r = m.result;
  const kx = Math.max(1, Math.ceil(r.cols / 120));
  const ky = Math.max(1, Math.ceil(r.rows / 72));
  const nx = Math.ceil(r.cols / kx);
  const ny = Math.ceil(r.rows / ky);
  const span = m.hi > m.lo ? m.hi - m.lo : 1;
  const rows: string[] = [];
  for (let cy = 0; cy < ny; cy++) {
    const fy = specCellFreq(r, cy * ky, Math.min(r.rows, (cy + 1) * ky));
    for (let cx = 0; cx < nx; cx++) {
      let v = -Infinity;
      for (let yy = cy * ky; yy < Math.min(r.rows, (cy + 1) * ky); yy++) for (let xx = cx * kx; xx < Math.min(r.cols, (cx + 1) * kx); xx++) {
        const c = r.values[yy * r.cols + xx];
        if (c > v) v = c;
      }
      if (!Number.isFinite(v)) continue;
      const t = r.tStart + ((cx * kx + Math.min(r.cols, (cx + 1) * kx)) / 2 / r.cols) * (r.tEnd - r.tStart);
      rows.push(`${tn(t)} ${tn(fy)} ${tn(Math.max(0, Math.min(1, (v - m.lo) / span)))}\\\\`);
    }
  }
  const stops = specStops(m.palette).map((h) => `rgb255=(${parseInt(h.slice(1, 3), 16)},${parseInt(h.slice(3, 5), 16)},${parseInt(h.slice(5, 7), 16)})`);
  D.push(
    `% Spectrogram: ${r.window} window of ${r.segment} samples, hop ${r.hopUsed}, ${r.scale} from ${tn(m.lo)} to ${tn(m.hi)}`,
    `\\addplot[scatter, only marks, mark=square*, mark size=${L(Math.max(s.width / nx, s.height / ny) / 2)}, point meta=explicit, point meta min=0, point meta max=1, colormap={spec}{${stops.join(' ')}}, scatter/use mapped color={draw=mapped color, fill=mapped color}, forget plot] table[meta=c, row sep=\\\\] {\nx y c\\\\\n${rows.join('\n')}\n};`
  );
}

function eyePlots(D: Doc, s: SceneSubplot): void {
  const e = s.eye;
  if (!e) return;
  const f = D.fig;
  const xd = (s.xOwn ?? f.x).domain;
  const yd = yDom(s, false);
  const st = e.series.style;
  const fe = e.folded;
  if (e.persistence && fe.count > 0) {
    // The persistence as cells of a 90 × 54 grid coloured by log(1 + samples) in the eye palette.
    const NX = 90;
    const NY = 54;
    const counts = new Float64Array(NX * NY);
    const sx = NX / (xd.max - xd.min || 1);
    const sy = NY / (yd.max - yd.min || 1);
    for (let i = 0, n = fe.starts[fe.count]; i < n; i++) {
      const cx = Math.floor((fe.px[i] - xd.min) * sx);
      const cy = Math.floor((fe.py[i] - yd.min) * sy);
      if (cx >= 0 && cx < NX && cy >= 0 && cy < NY) counts[cy * NX + cx]++;
    }
    let max = 0;
    for (const v of counts) max = Math.max(max, Math.log1p(v));
    const rows: string[] = [];
    for (let cy = 0; cy < NY; cy++) {
      for (let cx = 0; cx < NX; cx++) {
        const v = counts[cy * NX + cx];
        if (v > 0) rows.push(`${tn(xd.min + (cx + 0.5) / sx)} ${tn(yd.min + (cy + 0.5) / sy)} ${tn(Math.log1p(v) / (max || 1))}\\\\`);
      }
    }
    const stops = eyeStops(e.palette).map((h) => `rgb255=(${parseInt(h.slice(1, 3), 16)},${parseInt(h.slice(3, 5), 16)},${parseInt(h.slice(5, 7), 16)})`);
    D.push(
      `\\addplot[scatter, only marks, mark=square*, mark size=${L(Math.max(s.width / NX, s.height / NY) / 2)}, point meta=explicit, point meta min=0, point meta max=1, colormap={eye}{${stops.join(' ')}}, scatter/use mapped color={draw=mapped color, fill=mapped color}, opacity=${tn(Math.max(0.25, Math.min(1, st.opacity)))}, forget plot] table[meta=c, row sep=\\\\] {\nx y c\\\\\n${rows.join('\n')}\n};`
    );
  } else {
    const k = strideFor(fe.count, CODE_CAPS.eyeSegments);
    for (let i = 0; i < fe.count; i += k) {
      const a = fe.starts[i];
      const len = fe.starts[i + 1] - a;
      const step = strideFor(len, CODE_CAPS.eyePoints);
      const xs: number[] = [];
      const ys: number[] = [];
      for (let j = 0; j < len; j += step) {
        xs.push(fe.px[a + j]);
        ys.push(fe.py[a + j]);
      }
      D.push(plot([`draw=${D.c(st.color, '#2563eb')}`, `line width=${L(Math.max(1, st.lineWidth))}`, `draw opacity=${tn(Math.max(0.16, Math.min(0.85, st.opacity)))}`, 'mark=none'], coords(xs, ys, xd, yd)));
    }
  }
  const mask = e.mask;
  if (mask && mask.polygon.length >= 3) {
    const pass = mask.passed;
    D.push(
      `\\fill[fill=${D.c(pass ? '#10b981' : '#dc2626', '#10b981')}, fill opacity=${pass ? '0.16' : '0.2'}, draw=${D.c(pass ? '#10b981' : '#dc2626', '#10b981')}, line width=${L(1.6)}] ${mask.polygon.map(([mx, my]) => `(axis cs:${tn(mx)},${tn(my)})`).join(' -- ')} -- cycle;`,
      `\\node[anchor=north west, fill=${D.c(pass ? '#059669' : '#dc2626', '#059669')}, text=white, rounded corners=${L(4)}, ${font(10, true)}\\ttfamily] at (rel axis cs:0,1) [xshift=${L((e.badge?.box.x ?? s.x + 10) - s.x)}, yshift=${L(-((e.badge?.box.y ?? s.y + 10) - s.y))}] {${texText(pass ? 'MASK PASS' : `MASK FAIL (${mask.violationCount})`)}};`
    );
  } else if (e.metrics && e.threshold !== null && inDom(yd, e.threshold)) {
    D.push(`\\draw[${D.c(f.theme.muted, '#64748b')}, line width=${L(1)}, dash pattern=on ${L(4)} off ${L(4)}, draw opacity=0.7] (axis cs:${tn(xd.min)},${tn(e.threshold)}) -- (axis cs:${tn(xd.max)},${tn(e.threshold)});`);
  }
}

function xyPlots(D: Doc, s: SceneSubplot, right: boolean): void {
  const xs = s.xyX;
  if (!xs) return;
  const f = D.fig;
  for (const se of s.series) {
    if (se.id === xs.id || se.kind !== 'analog' || (se.axis === 'right') !== right) continue;
    const st = se.style;
    const line = [`draw=${D.c(st.color, '#2563eb')}`, `line width=${L(st.lineWidth)}`, DASH[st.lineStyle] ?? '', `draw opacity=${tn(st.opacity)}`, 'mark=none'];
    // BL754: each run of a family a curve of its own.
    const runs = xyRunPoints(xs.trace, se.trace, CODE_CAPS.xyPoints);
    if (runs) {
      for (const r of runs) D.push(plot(line, coords(r.xs, r.ys, f.x.domain, yDom(s, right))));
      continue;
    }
    const a = xs.trace.y;
    const b = se.trace.y;
    const n = Math.min(a.length, b.length);
    const k = strideFor(n, CODE_CAPS.xyPoints);
    const px: number[] = [];
    const py: number[] = [];
    for (let i = 0; i < n; i += k) {
      px.push(a[i]);
      py.push(b[i]);
    }
    D.push(plot(line, coords(px, py, f.x.domain, yDom(s, right))));
  }
}

function digitalLanes(D: Doc, s: SceneSubplot): void {
  const f = D.fig;
  const xd = f.x.domain;
  const n = Math.max(1, s.series.length);
  const pad = Math.max(4, Math.min(8, (s.height / n) * 0.16)) / (s.height / n);
  s.series.forEach((se, i) => {
    const c = D.c(se.style.color, '#2563eb');
    const name = se.label.length > 14 ? `${se.label.slice(0, 13)}…` : se.label;
    D.push(`\\node[anchor=east, text=${c}, ${font(11, true)}] at (rel axis cs:0,${tn(1 - (i + 0.5) / n)}) [xshift=${L(-10)}] {${texText(name)}};`);
    if (i > 0) D.push(`\\draw[${D.c(f.theme.grid, '#e5e7eb')}, line width=${L(0.7)}] (axis cs:${tn(xd.min)},${i}) -- (axis cs:${tn(xd.max)},${i});`);
    const { bus, runs, capped } = digitalRuns(se, xd);
    if (runs.length === 0) return;
    if (capped) D.push(`% only the first ${CODE_CAPS.transitions} transitions in view are drawn`);
    const hi = i + pad;
    const lo = i + 1 - pad;
    const mid = i + 0.5;
    if (!bus) {
      const xs: number[] = [];
      const ys: number[] = [];
      for (const r of runs) {
        const y = r.level === 1 ? hi : r.level === 0 ? lo : mid;
        xs.push(r.t0, r.t1);
        ys.push(y, y);
      }
      D.push(plot([`draw=${c}`, `line width=${L(Math.max(1.5, se.style.lineWidth))}`, 'mark=none'], coords(xs, ys)));
      return;
    }
    const per = s.width / (xd.max - xd.min);
    const dark = f.theme.id === 'dark-scope';
    for (const r of runs) {
      if ((r.t1 - r.t0) * per < 1) continue;
      const b = Math.min(4 / per, (r.t1 - r.t0) * 0.28);
      const fill = r.unknown ? D.c('#ef4444', '#ef4444') : D.c(dark ? '#38bdf8' : '#0f766e', '#0f766e');
      const fo = r.unknown ? '0.18' : dark ? '0.12' : '0.09';
      const pts = [[r.t0, mid], [r.t0 + b, hi], [r.t1 - b, hi], [r.t1, mid], [r.t1 - b, lo], [r.t0 + b, lo]];
      D.push(`\\filldraw[fill=${fill}, fill opacity=${fo}, draw=${r.unknown ? D.c('#ef4444', '#ef4444') : c}, line width=${L(1.4)}] ${pts.map(([x, y]) => `(axis cs:${tn(x)},${tn(y)})`).join(' -- ')} -- cycle;`);
      if ((r.t1 - r.t0) * per >= 34) D.push(`\\node[text=${D.c(f.theme.fg, '#0f172a')}, ${font(10.5, true)}] at (axis cs:${tn((r.t0 + r.t1) / 2)},${tn(mid)}) {${texText(r.text)}};`);
    }
  });
}

function insetPlots(D: Doc, s: SceneSubplot): void {
  const ins = s.inset;
  if (!ins) return;
  const d = ins.xDomain;
  const yd = yDom(s, false);
  const xs: number[] = [];
  const ys: number[] = [];
  const k = strideFor(ins.fft.freqs.length, Math.max(200, Math.round(s.width)) * 2);
  for (let i = 0; i < Math.min(ins.fft.freqs.length, ins.fft.magDb.length); i += k) {
    const xv = ins.fft.freqs[i];
    if (xv < d.min || xv > d.max) continue;
    xs.push(xv);
    ys.push(Math.max(yd.min, Math.min(yd.max, ins.fft.magDb[i])));
  }
  if (xs.length > 1) {
    const c = D.c(ins.color, '#0284c7');
    D.push(plot([`draw=${c}`, `line width=${L(1.6)}`, 'mark=none'], coords(xs, ys, d, yd)));
    D.push(plot([`fill=${c}`, 'fill opacity=0.14', 'draw=none', 'mark=none'], coords([...xs, xs[xs.length - 1], xs[0]], [...ys, yd.min, yd.min], d, yd), ' --cycle'));
  }
  const th = D.fig.theme;
  D.push(`\\node[anchor=north east, fill=${D.c(th.legendBg, '#ffffff')}, draw=${D.c(th.legendBorder, '#cbd5e1')}, rounded corners=${L(4)}, ${font(10, true)}\\ttfamily, text=${D.c(th.fg, '#0f172a')}] at (rel axis cs:1,1) [xshift=${L(-8)}, yshift=${L(-6)}] {${texText(ins.badge)}};`);
}

function decoderPills(D: Doc, s: SceneSubplot): void {
  if (s.decoders.length === 0) return;
  const f = D.fig;
  const xd = f.x.domain;
  const yd = yDom(s, false);
  const per = s.width / (xd.max - xd.min);
  s.decoders.forEach(({ decoder, frames }, row) => {
    const top = 6 + row * 22;
    const yA = valueAt(yd, 1 - top / s.height);
    const yB = valueAt(yd, 1 - (top + 18) / s.height);
    const yM = valueAt(yd, 1 - (top + 9) / s.height);
    const shown = frames.filter((fr) => !(fr.tEnd < xd.min || fr.tStart > xd.max)).slice(0, CODE_CAPS.frames);
    if (shown.length === 0) {
      D.push(`\\node[anchor=north west, text=${D.c(f.theme.muted, '#64748b')}, ${font(9.5)}\\ttfamily] at (rel axis cs:0,${tn(1 - (top + 3) / s.height)}) [xshift=${L(8)}] {${texText(`${decoder.protocol.toUpperCase()}: no frames in view`)}};`);
      return;
    }
    let labels = 0;
    for (const fr of shown) {
      const t0 = clampTo(xd, fr.tStart);
      const t1 = Math.min(xd.max, Math.max(fr.tEnd, t0 + 8 / per));
      D.push(`\\fill[fill=${D.c(frameColour(fr.kind), '#0f766e')}, fill opacity=0.85, rounded corners=${L(3)}] (axis cs:${tn(t0)},${tn(yA)}) rectangle (axis cs:${tn(t1)},${tn(yB)});`);
      if ((t1 - t0) * per > 22 && labels++ < CODE_CAPS.frameLabels) D.push(`\\node[text=white, ${font(9.5, true)}\\ttfamily] at (axis cs:${tn((t0 + t1) / 2)},${tn(yM)}) {${texText(fr.label)}};`);
    }
  });
}

function spansAndLines(D: Doc, s: SceneSubplot): void {
  const f = D.fig;
  const th = f.theme;
  const xd = f.x.domain;
  const yd = yDom(s, false);
  const muted = D.c(th.muted, '#64748b');
  const area = (color: string, fb: string, opacity: number | undefined) => {
    const c = color || fb;
    const a = c.startsWith('#') ? Math.max(0.02, Math.min(0.85, typeof opacity === 'number' ? opacity : 0.16)) : D.alpha(c);
    return `fill=${D.c(c, '#10b981')}, fill opacity=${tn(a)}`;
  };
  const vspans = [
    ...s.spans.filter((sp) => sp.orientation === 'v').map((sp) => ({ min: sp.min, max: sp.max, label: sp.showLabel !== false ? sp.label : '', fill: area(sp.color, 'rgba(16,185,129,0.14)', sp.opacity), top: 6 })),
    ...f.cursorSpans.filter((sp) => sp.subplot === s.index).map((sp) => ({ min: sp.min, max: sp.max, label: sp.showLabel ? sp.label : '', fill: area(sp.color, th.cursorB, sp.opacity), top: 20 })),
  ];
  for (const sp of vspans) {
    const a = clampTo(xd, Math.min(sp.min, sp.max));
    const b = clampTo(xd, Math.max(sp.min, sp.max));
    if (!(b > a)) continue;
    D.push(`\\fill[${sp.fill}] (axis cs:${tn(a)},${tn(yd.min)}) rectangle (axis cs:${tn(b)},${tn(yd.max)});`);
    if (sp.label) D.push(`\\node[anchor=north, text=${muted}, ${font(10, true)}] at (axis cs:${tn((a + b) / 2)},${tn(yd.max)}) [yshift=${L(-sp.top)}] {${texText(sp.label)}};`);
  }
  for (const sp of s.spans) {
    if (sp.orientation !== 'h') continue;
    const a = clampTo(yd, Math.min(sp.min, sp.max));
    const b = clampTo(yd, Math.max(sp.min, sp.max));
    if (!(b > a)) continue;
    D.push(`\\fill[${area(sp.color, 'rgba(16,185,129,0.14)', sp.opacity)}] (axis cs:${tn(xd.min)},${tn(a)}) rectangle (axis cs:${tn(xd.max)},${tn(b)});`);
    if (sp.showLabel !== false && sp.label) D.push(`\\node[anchor=east, text=${muted}, ${font(10, true)}] at (axis cs:${tn(xd.max)},${tn((a + b) / 2)}) [xshift=${L(-8)}] {${texText(sp.label)}};`);
  }
  // U7f (BL322): a label stacked under (or over) an earlier one is moved by the display list's own shift.
  const places = s.refLines.some((r) => r.label) ? refLabelPlaces(f, s) : null;
  for (let i = 0; i < s.refLines.length; i++) {
    const r = s.refLines[i];
    const dy = places ? places[i].shift : 0;
    const c = D.c(r.color || th.muted, '#64748b');
    const box = `fill=${D.c(th.legendBg, '#ffffff')}, text=${c}, rounded corners=${L(3)}, inner sep=${L(3)}, ${font(10.5, true)}`;
    const stroke = `draw=${c}, line width=${L(1.25)}, dash pattern=on ${L(5)} off ${L(4)}`;
    if (r.orientation === 'h') {
      const d = yDom(s, r.yAxis === 'right');
      if (!inDom(d, r.value) || d !== yd) continue;
      D.push(`\\draw[${stroke}] (axis cs:${tn(xd.min)},${tn(r.value)}) -- (axis cs:${tn(xd.max)},${tn(r.value)});`);
      if (r.label) D.push(`\\node[anchor=south east, ${box}] at (axis cs:${tn(xd.max)},${tn(r.value)}) [xshift=${L(-8)}, yshift=${L(2 - dy)}] {${texText(r.label)}};`);
    } else {
      if (!inDom(xd, r.value)) continue;
      D.push(`\\draw[${stroke}] (axis cs:${tn(r.value)},${tn(yd.min)}) -- (axis cs:${tn(r.value)},${tn(yd.max)});`);
      if (r.label) D.push(`\\node[anchor=north west, ${box}] at (axis cs:${tn(r.value)},${tn(yd.max)}) [xshift=${L(4)}, yshift=${L(-10 - dy)}] {${texText(r.label)}};`);
    }
  }
}

function lane(D: Doc, s: SceneSubplot): void {
  const f = D.fig;
  D.push('', `% Lane ${s.index} (${s.kind}${s.content !== s.kind ? `, ${s.content}` : ''})`);
  const extra: string[] = [];
  if (s.kind === 'digital') {
    extra.push(...axisOpts(D, 'x', f.x, s.xAxis), 'ymin=0', `ymax=${Math.max(1, s.series.length)}`, 'y dir=reverse', 'ytick=\\empty', 'ymajorgrids=false', 'yminorgrids=false');
  } else if (s.kind === 'fft' && s.inset) {
    extra.push(...axisOpts(D, 'x', { ...f.x, domain: s.inset.xDomain, label: '', showLabel: false }, true), ...axisOpts(D, 'y', s.yLeft!, true), `ylabel={${texText(s.inset.yLabel)}}`);
  } else {
    extra.push(...axisOpts(D, 'x', s.xOwn ?? f.x, s.xAxis), ...axisOpts(D, 'y', s.yLeft!, true));
  }
  openAxis(D, s, extra);
  if (s.content !== 'digital' && s.content !== 'inset') spansAndLines(D, s);
  if (s.content === 'series') seriesPlots(D, s, false);
  else if (s.content === 'histogram') histogramPlots(D, s);
  else if (s.content === 'eye') eyePlots(D, s);
  else if (s.content === 'spectrogram') spectrogramPlots(D, s);
  else if (s.content === 'xy') xyPlots(D, s, false);
  else if (s.content === 'digital') digitalLanes(D, s);
  else if (s.content === 'inset') insetPlots(D, s);
  decoderPills(D, s);
  if (s.kind !== 'fft' && !s.yRight) overlay(D, s, false);
  D.push('\\end{axis}');
  if (s.yRight) {
    openAxis(D, s, [...axisOpts(D, 'x', f.x, false), 'xtick=\\empty', 'axis x line=none', 'axis y line*=right', ...axisOpts(D, 'y', s.yRight, true)], false);
    if (s.content === 'series') seriesPlots(D, s, true);
    else if (s.content === 'xy') xyPlots(D, s, true);
    overlay(D, s, true);
    D.push('\\end{axis}');
    // The left axis's cursors, markers and annotations above the right axis's series.
    hiddenAxis(D, s, []);
    overlay(D, s, false);
    D.push('\\end{axis}');
  }
}

/** The standalone TikZ/pgfplots document of an export figure (built `TIKZ_UNITS` wide). */
export function tikzDocument(ef: ExportFigure): string {
  const f = ef.scene;
  const D = new Doc(f);
  if (f.background !== null) D.push(`\\fill[${D.c(f.background, '#ffffff')}] (0pt,0pt) rectangle (${L(f.width)},${L(-f.height)});`);
  for (const s of f.subplots) lane(D, s);
  // F1: several eye lanes have a legend each, in their own lane.
  for (const lg of [f.legend, ...(f.laneLegends ?? [])]) {
    const legendLane = lg ? (lg.subplot !== undefined ? f.subplots.find((s) => s.index === lg.subplot) : (f.subplots.find((s) => s.kind === 'analog') ?? f.subplots[0])) : undefined;
    if (!legendLane || !lg || lg.entries.length === 0) continue;
    D.push('', '% Legend, where the plot has it, above every lane');
    hiddenAxis(D, legendLane, legendOpts(D, legendLane, lg));
    legendEntries(D, lg);
    D.push('\\end{axis}');
  }
  scalesTikz(D);
  if (f.title) {
    const first = f.subplots[0];
    const cx = first ? first.x + first.width / 2 : f.width / 2;
    D.push(`\\node[text=${D.c(f.theme.fg, '#0f172a')}, ${fontOf(f.title.font)}] at (${L(cx)},${L(-22)}) {${rich(f.title.text)}};`);
  }
  D.push(...captionTikz(f, (v) => D.c(v, '#0f172a'), texText));
  return [
    "% The plotter's figure as TikZ/pgfplots (yotasage.github.io/plotter): each lane is an axis at the place the plotter",
    '% drew it, samples reduced to one point pair per column as on the screen, fits drawn from their closed form.',
    '\\documentclass[tikz,border=4pt]{standalone}',
    '\\usepackage{pgfplots}',
    '\\usetikzlibrary{arrows.meta}',
    '\\pgfplotsset{compat=1.18}',
    '\\begin{document}',
    '\\begin{tikzpicture}',
    ...D.definitions(),
    ...D.body,
    '\\end{tikzpicture}',
    '\\end{document}',
    '',
  ].join('\n');
}
