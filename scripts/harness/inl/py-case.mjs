// P6a/P6b-1: one run of a figure's script against its spec (split from check-py.mjs): the figure's size, the panels'
// limits, scales and labels, the legend's texts, every artist's data (relative 1e-12) and look, nothing drawn the spec
// has not, the styled trace's looks; P6b-1: the legend's box over no data point or line vertex drawn and every note's
// box inside the figure.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { at, close, MK, near, num, ok, pngSize, r4, sameArr, split } from './py-util.mjs';

/** The cells of a mesh as the script's `mesh` lays them out: edges of codes ± 0.5, rows bottom up. */
function meshGrid(s) {
  const lo = s.x.map((c) => c - 0.5);
  const edges = [...new Set([...lo, ...s.x.map((c) => c + 0.5)])].sort((a, b) => a - b);
  const cols = edges.length - 1;
  const z = [];
  for (let r = s.rows.length - 1; r >= 0; r--) {
    const row = new Array(cols).fill(NaN);
    lo.forEach((v, i) => (row[edges.indexOf(v)] = s.rows[r][i]));
    z.push(...row);
  }
  return { edges, z };
}

/**
 * Checks case `k` (spec, file, setup, preset, styled, input) against its run's JSON `J`. `E` is escape.ts (`colourHex`,
 * `mplText`), `hostile` the styled cases' trace name. Returns the counts.
 */
export function checkCase(k, J, E, hostile) {
  const hex = (c) => E.colourHex(c, '#000000').slice(0, 7).toLowerCase();
  const shown = (t) => (k.textOf ?? E.mplText)(t.startsWith('_') ? ` ${t}` : t);
  const f = k.file;
  const S = { k: f.ptPerUnit, lf: f.linePt };
  const n = { artists: 0, values: 0, points: 0, outside: false, notes: 0 };
  // Figure, PNG, PDF.
  ok(close(J.size[0], f.widthIn, 1e-9) && close(J.size[1], f.heightIn, 1e-9), `${k.name}: figure ${J.size} in, expected ${f.widthIn} × ${f.heightIn}`);
  ok(close(f.widthIn, k.setup.widthPt / 72, 1e-12) && (k.setup.heightPt === null || close(f.heightIn, k.setup.heightPt / 72, 1e-12)), `${k.name}: the script's size is not the preset's`);
  const png = join(k.dir, `${k.stem}.png`);
  if (ok(existsSync(png), `${k.name}: no PNG`)) {
    const [w, h] = pngSize(png);
    ok(Math.abs(w - f.pngW) <= 1 && Math.abs(h - f.pngH) <= 1, `${k.name}: PNG ${w} × ${h}, expected ${f.pngW} × ${f.pngH}`);
    k.png = png;
  }
  ok(existsSync(join(k.dir, `${k.stem}.pdf`)), `${k.name}: no PDF`);
  ok(J.font === (k.setup.pubFont === 'cmu' ? 'cmr10' : 'STIXGeneral'), `${k.name}: font ${J.font}`);
  // Panels.
  const spec = k.spec;
  ok(J.axes.length === spec.panels.length, `${k.name}: ${J.axes.length} axes, expected ${spec.panels.length}`);
  spec.panels.forEach((p, a) => {
    const ax = J.axes[a];
    if (!ax) return;
    ok(close(ax.xlim[0], p.xLim[0]) && close(ax.xlim[1], p.xLim[1]) && close(ax.ylim[0], p.yLim[0]) && close(ax.ylim[1], p.yLim[1]), `${k.name} ${p.id}: limits ${ax.xlim} ${ax.ylim}, expected ${p.xLim} ${p.yLim}`);
    ok(ax.xscale === (p.xLog ? 'log' : 'linear') && ax.yscale === (p.yLog ? 'log' : 'linear'), `${k.name} ${p.id}: scales`);
    // A y label longer than its panel is high may be broken in two (fit_labels).
    ok(ax.ylabel.replace(/\n/g, ' ') === shown(p.yLabel).replace(/\n/g, ' ') && ax.xlabel === (p.xLabel === null ? '' : shown(p.xLabel)), `${k.name} ${p.id}: labels "${ax.xlabel}" "${ax.ylabel}"`);
    const view = k.input.view?.panels?.[p.id];
    if (view?.x) ok(close(ax.xlim[0], view.x[0]) && close(ax.xlim[1], view.x[1]), `${k.name} ${p.id}: the view's x is not applied`);
    if (view?.y) ok(close(ax.ylim[0], view.y[0]) && close(ax.ylim[1], view.y[1]), `${k.name} ${p.id}: the view's y is not applied`);
  });
  // E4c: turned y labels never touch, and stay in the figure; a colour bar's labels never overlap.
  const meet = (a, b) => a[0] < b[2] - 0.5 && b[0] < a[2] - 0.5 && a[1] < b[3] - 0.5 && b[1] < a[3] - 0.5;
  const inFig = (b) => b[0] >= -0.5 && b[1] >= -0.5 && b[2] <= J.figPx[0] + 0.5 && b[3] <= J.figPx[1] + 0.5;
  const yl = J.axes.map((a) => a.ylabelBox).filter(Boolean);
  // K18c (BL496): 2 px apart at least, and each within the height of its column of panels (a label longer than its
  // room once a legend above made the panels smaller reached the next one: driftfit-model-styled at IEEE).
  const within2 = (a, b) => a[0] < b[2] + 2 && b[0] < a[2] + 2 && a[1] < b[3] + 2 && b[1] < a[3] + 2;
  yl.forEach((b, i) => {
    ok(inFig(b), `${k.name}: a y label ${b} is outside the figure`);
    for (const c of yl.slice(i + 1)) ok(!within2(b, c), `${k.name}: y labels ${b} and ${c} touch`);
  });
  J.axes.forEach((a) => {
    const b = a.ylabelBox;
    if (!b) return;
    const col = J.axes.filter((q) => Math.abs(q.box[0] - a.box[0]) < 1).map((q) => q.box);
    const lo = Math.min(...col.map((q) => q[1]));
    const hi = Math.max(...col.map((q) => q[3]));
    ok(b[1] >= lo - 1 && b[3] <= hi + 1, `${k.name}: the y label "${a.ylabel}" ${b} runs past its column of panels ${lo}…${hi}`);
  });
  n.ylabels = yl.length;
  // K18c (BL496): no x tick label meets a y tick label (hist-owner-all's "−1.0" and "0" at the lower left corner).
  const xt = J.axes.flatMap((a) => a.ticks?.[0] ?? []);
  const ytk = J.axes.flatMap((a) => a.ticks?.[1] ?? []);
  for (const b of xt) for (const c of ytk) ok(!meet(b, c), `${k.name}: an x tick label ${b} meets a y tick label ${c}`);
  n.tickPairs = xt.length * ytk.length;
  for (const bar of J.bars ?? []) bar.forEach((b, i) => bar.slice(i + 1).forEach((c) => ok(!meet(b, c), `${k.name}: colour bar labels ${b} and ${c} overlap`)));
  n.bars = (J.bars ?? []).length;
  if (spec.panels[0]?.title) ok(J.title === shown(spec.panels[0].title), `${k.name}: title "${J.title}"`);
  // The legend: its texts, and its box over no data drawn.
  const wantLegend = !spec.legend ? [] : spec.panels.flatMap((p) => p.series.filter((s) => s.label !== null).map((s) => shown(s.label))).sort();
  const gotLegend = (J.legend?.texts ?? []).slice().sort();
  ok(JSON.stringify(gotLegend) === JSON.stringify(wantLegend), `${k.name}: legend ${JSON.stringify(gotLegend)}, expected ${JSON.stringify(wantLegend)}`);
  const L = J.legend?.box;
  n.outside = !!J.legend?.outside;
  if (L) ok(L[0] >= -0.5 && L[1] >= -0.5 && L[2] <= J.figPx[0] + 0.5 && L[3] <= J.figPx[1] + 0.5, `${k.name}: the legend ${L} is not inside the figure ${J.figPx}`);
  // E4d: an automatic legend over no text: tick labels in view, axis labels, titles, the chart's texts, the notes.
  if (L && !spec.legend?.keep) {
    const hit = (J.textBoxes ?? []).filter((b) => b[0] < L[2] - 0.5 && b[2] > L[0] + 0.5 && b[1] < L[3] - 0.5 && b[3] > L[1] + 0.5);
    ok(hit.length === 0, `${k.name}: the legend ${L} covers ${hit.length} texts (${JSON.stringify(hit[0])})`);
    n.texts = (J.textBoxes ?? []).length;
  }
  for (const a of J.artists) {
    if (!a.px) continue;
    n.points += a.px.length / 2;
    if (!L || spec.legend?.keep) continue;
    let under = 0;
    for (let i = 0; i < a.px.length; i += 2) if (a.px[i] > L[0] && a.px[i] < L[2] && a.px[i + 1] > L[1] && a.px[i + 1] < L[3]) under++;
    const bars = (a.rects ?? []).filter((r) => r[0] < L[2] && r[2] > L[0] && r[1] < L[3] && r[3] > L[1]).length;
    ok(under === 0 && bars === 0, `${k.name}: the legend ${L} covers ${under} points and ${bars} bars of ${a.gid} (${a.type})`);
  }
  // Notes inside the figure and clear of the legend.
  for (const a of J.artists) {
    if (!a.gid?.startsWith('n') || !('box' in a)) continue;
    n.notes++;
    const b = a.box;
    if (b) ok(b[0] >= -0.5 && b[1] >= -0.5 && b[2] <= J.figPx[0] + 0.5 && b[3] <= J.figPx[1] + 0.5, `${k.name} note ${a.gid}: box ${b} outside the figure ${J.figPx}`);
    if (b && L) ok(!(b[0] < L[2] && b[2] > L[0] && b[1] < L[3] && b[3] > L[1]), `${k.name} note ${a.gid}: box ${b} under the legend ${L}`);
  }
  if (k.styled) {
    ok(!J.artists.some((a) => a.label && a.label === k.hiddenLabel), `${k.name}: an artist of the hidden trace is drawn`);
    ok(!gotLegend.includes(k.hiddenLabel), `${k.name}: the hidden trace is in the legend`);
    ok(gotLegend.includes(shown(hostile)), `${k.name}: the hostile name is not in the legend as text`);
  }
  // Artists.
  const byGid = new Map();
  for (const a of J.artists) (byGid.get(a.gid) ?? byGid.set(a.gid, []).get(a.gid)).push(a);
  const lookOk = (s, a, what, o = {}) => {
    ok(hex(a.color) === hex(s.look.colour), `${what}: colour ${a.color}, expected ${s.look.colour}`);
    const al = s.look.alpha !== undefined && s.look.alpha !== 1 ? r4(s.look.alpha) : null;
    ok(al === null ? a.alpha === null : close(a.alpha, al, 1e-9), `${what}: alpha ${a.alpha}, expected ${al}`);
    if (o.lines && s.look.width !== undefined) ok(close(a.lw, r4(s.look.width * S.lf), 1e-9), `${what}: width ${a.lw}, expected ${r4(s.look.width * S.lf)}`);
    if (o.lines && !o.noDash) {
      const d = s.look.dash?.length ? s.look.dash.map((v) => r4(v * S.k)) : null;
      ok(d === null ? a.dash === null : !!a.dash && sameArr(a.dash, d, `${what} dash`, 1e-9), `${what}: dash ${JSON.stringify(a.dash)}, expected ${JSON.stringify(d)}`);
    }
    if (o.markers) {
      const m = s.look.marker && s.look.marker !== 'none' ? s.look.marker : o.points ? 'circle' : null;
      ok(m === null ? a.marker === 'None' : a.marker === MK[m], `${what}: marker ${a.marker}, expected ${m}`);
      if (m) ok(close(a.ms, r4(2 * (s.look.markerSize ?? 3) * S.k), 1e-9), `${what}: marker size ${a.ms}`);
    }
  };
  const spans = (s, arts, what, lo, hi) => {
    const rs = arts.filter((a) => a.type === 'Rectangle' || a.type === 'Polygon');
    ok(rs.length === lo.length, `${what}: ${rs.length} spans, expected ${lo.length}`);
    rs.forEach((a, j) => {
      const v = s.kind === 'vspan';
      const a0 = a.type === 'Rectangle' ? (v ? a.x : a.y) : num(a.xy[0][v ? 0 : 1]);
      const a1 = a.type === 'Rectangle' ? (v ? a.x + a.w : a.y + a.h) : num(a.xy[2][v ? 0 : 1]);
      ok(close(a0, lo[j]) && close(a1, hi[j]), `${what}[${j}]: ${a0}…${a1}, expected ${lo[j]}…${hi[j]}`);
      // K18b (BL455): a span over part of the height (the Sweep's band and run bars) at its fractions of the axes.
      if (v && s.yAxes) {
        const f0 = a.type === 'Rectangle' ? a.y : num(a.xy[0][1]);
        const f1 = a.type === 'Rectangle' ? a.y + a.h : num(a.xy[1][1]);
        ok(close(f0, s.yAxes[0]) && close(f1, s.yAxes[1]), `${what}[${j}]: height ${f0}…${f1}, expected ${s.yAxes[0]}…${s.yAxes[1]}`);
      }
    });
    if (rs[0]) lookOk(s, rs[0], what);
    return 2 * rs.length;
  };
  for (const p of spec.panels)
    for (const s of p.series) {
      const what = `${k.name} ${s.id} ${s.kind} (${s.trace})`;
      const arts = byGid.get(s.id) ?? [];
      if (!ok(arts.length > 0, `${what}: no artist drawn`)) continue;
      n.artists += arts.length;
      const lines = arts.filter((a) => a.type === 'Line2D');
      if (s.kind === 'line' || s.kind === 'points') {
        const a = lines[0];
        const [x, y] = s.kind === 'line' ? split(s.breaks, s.x, s.y) : [s.x, s.y];
        if (sameArr(a.x, x, `${what} x`) && sameArr(a.y, y, `${what} y`)) n.values += x.length * 2;
        ok(a.data === !(s.kind === 'points' && s.yAxes), `${what}: transform`);
        lookOk(s, a, what, { lines: s.kind === 'line', markers: true, points: s.kind === 'points' });
      } else if (s.kind === 'hline' || s.kind === 'vline') {
        const vs = s.kind === 'hline' ? s.y : s.x;
        ok(lines.length === vs.length, `${what}: ${lines.length} lines, expected ${vs.length}`);
        vs.forEach((v, j) => lines[j] && ok(close((s.kind === 'hline' ? lines[j].y : lines[j].x)[0], v), `${what}: at ${v}`));
        n.values += vs.length;
        if (lines[0]) lookOk(s, lines[0], what, { lines: true });
      } else if (s.kind === 'step') {
        const a = arts[0];
        if (sameArr(a.y, s.y, `${what} y`) && sameArr(a.edges, s.edges, `${what} edges`)) n.values += s.y.length + s.edges.length;
        lookOk(s, a, what);
      } else if (s.kind === 'bars') {
        const rects = arts.filter((a) => a.type === 'Rectangle');
        if (!ok(rects.length === s.x.length, `${what}: ${rects.length} bars, expected ${s.x.length}`)) continue;
        for (let j = 0; j < rects.length; j++) {
          const a = rects[j];
          const x0 = s.align === 'edge' ? a.x : a.x + a.w / 2;
          ok(near(x0, s.x[j], 1e-12 * Math.max(1, Math.abs(s.x[j]))) && close(a.h, s.height[j]), `${what}[${j}]: bar at ${x0} of ${a.h}, expected ${s.x[j]} of ${s.height[j]}`);
          ok(s.hist ? true : close(a.w, s.width), `${what}[${j}]: width ${a.w}`);
        }
        n.values += 2 * rects.length;
        lookOk(s, rects[0], what);
      } else if (s.kind === 'errorbar') {
        const lc = arts.find((a) => a.type === 'LineCollection');
        if (!ok(lc && lc.segments.length === s.x.length, `${what}: ${lc?.segments.length} error bars, expected ${s.x.length}`)) continue;
        lc.segments.forEach((sg, j) => {
          ok(close(sg[0][0], s.x[j]) && close(sg[0][1], s.y[j] - s.err[j]) && close(sg[1][1], s.y[j] + s.err[j]), `${what}[${j}]: ${JSON.stringify(sg)}`);
        });
        n.values += 3 * s.x.length;
        lookOk(s, lc, what, { lines: true });
      } else if (s.kind === 'band' || s.kind === 'fill') {
        const pc = arts.find((a) => a.type.includes('PolyCollection'));
        if (!ok(pc, `${what}: no area`)) continue;
        const keys = new Set(pc.paths.flat().map(([x, y]) => `${num(x)}|${num(y)}`));
        let missing = 0;
        let m = 0;
        for (let j = 0; j < s.x.length; j++) {
          const lo = s.kind === 'band' ? s.y[j] - s.err[j] : s.lo[j];
          const hi = s.kind === 'band' ? s.y[j] + s.err[j] : s.hi[j];
          if (!Number.isFinite(lo) || !Number.isFinite(hi)) continue;
          m++;
          if (!keys.has(`${s.x[j]}|${lo}`) || !keys.has(`${s.x[j]}|${hi}`)) missing++;
        }
        ok(missing === 0, `${what}: ${missing} of ${m} points not among the polygon's vertices`);
        n.values += 3 * m;
        lookOk(s, pc, what);
        if (s.kind === 'fill' && s.look.width !== undefined) ok(close(pc.lw, r4(s.look.width * S.lf), 1e-9), `${what}: edge width ${pc.lw}`);
      } else if (s.kind === 'vspan') n.values += spans(s, arts, what, s.x0, s.x1);
      else if (s.kind === 'hspan') n.values += spans(s, arts, what, s.y0, s.y1);
      else if (s.kind === 'mesh') {
        const a = arts.find((q) => q.type === 'QuadMesh');
        if (!ok(a, `${what}: no mesh`)) continue;
        const g = meshGrid(s);
        if (sameArr(a.xe, g.edges, `${what} edges`) && sameArr(a.z, g.z, `${what} cells`)) n.values += g.z.filter(Number.isFinite).length + g.edges.length;
        sameArr(a.ye, s.rows.map((_, r) => r).concat(s.rows.length), `${what} rows`);
        ok(JSON.stringify(a.colours.map((c) => c.slice(0, 7).toLowerCase())) === JSON.stringify(s.colours.map(hex)), `${what}: colours`);
        sameArr(a.bounds, s.bounds, `${what} bounds`);
      } else if (s.kind === 'text') {
        const a = arts[0];
        // E4c: a text with shorter forms (the major carry note) may be one of them, inside its panel.
        const forms = [s.text, ...(s.alt ?? [])].map(shown);
        // E4d: a text in a panel corner (fit_corner) may be in any of the four, clear of data.
        const corner = s.frame === 'axes' && [0, 1].includes(s.x) && [0, 1].includes(s.y);
        // K18c: a label on the x axis's line (`around` 'sides', frame xdata) may be at the panel's other edge.
        const flipped = s.around === 'sides' && s.frame === 'xdata' && close(a.xy[1], 1 - s.y);
        const at = corner ? [0, 1].some((v) => close(a.xy[0], v)) && [0, 1].some((v) => close(a.xy[1], v)) : close(a.xy[0], s.x) && (close(a.xy[1], s.y) || flipped);
        ok(forms.includes(a.text) && at, `${what}: "${a.text}" at ${a.xy}, expected "${shown(s.text)}" at ${s.x}, ${s.y}`);
        if (corner) n.corners = (n.corners ?? 0) + 1;
        // K18c (BL496): every text of the chart's own covers no data point or line drawn (matplotlib's boxes, lines
        // sampled every 3 px), or has a backing where no place was free.
        if (a.shown === false) {
          ok(!!s.drop && gotLegend.includes(a.text), `${what}: "${a.text}" left out, but the legend does not name it`);
          n.dropped = (n.dropped ?? 0) + 1;
        }
        if ('clear' in a) {
          ok(a.clear || a.backed, `${what}: "${a.text}" ${JSON.stringify(a.box)} sits on data without a backing`);
          n.clearTexts = (n.clearTexts ?? 0) + (a.clear ? 1 : 0);
          n.backedTexts = (n.backedTexts ?? 0) + (a.clear ? 0 : 1);
          if (!a.clear) (n.backedNames ??= []).push(`${k.name} "${a.text.replace(/\n/g, ' / ')}"`);
        }
        if (s.alt?.length && a.shown !== false) {
          const ax = J.axes[a.axes]?.box;
          ok(ax && a.box && a.box[0] >= ax[0] - 0.5 && a.box[2] <= ax[2] + 0.5, `${what}: "${a.text}" ${a.box} runs out of its panel ${ax}`);
          n.fitted = (n.fitted ?? 0) + 1;
        }
        ok(hex(a.color) === hex(s.look.colour), `${what}: colour`);
        n.values += 2;
      }
    }
  spec.notes.forEach((nt, j) => {
    const arts = byGid.get(`n${j}`) ?? [];
    const t = arts.find((a) => a.type === 'Text' || a.type === 'Annotation');
    if (nt.kind === 'marker') {
      const m = arts.find((a) => a.type === 'Line2D');
      ok(m && close(m.x[0], nt.x) && close(m.y[0], nt.y), `${k.name} note ${j}: the marker is not at ${nt.x}, ${nt.y}`);
      // P7: the leader dashed in the automatic place, solid once dragged (as the chart, the FFT and the plotter).
      if (nt.text) ok(t && (nt.dx === undefined ? t.leader !== '-' && t.leader !== 'solid' : t.leader === '-'), `${k.name} note ${j}: leader "${t?.leader}" for a ${nt.dx === undefined ? 'label in its place (dashed)' : 'dragged label (solid)'}`);
    } else ok(t && close(t.xy[0], nt.x) && close(t.xy[1], nt.y), `${k.name} note ${j}: not at ${nt.x}, ${nt.y}`);
    if (nt.text) ok(t && t.text === shown(nt.text), `${k.name} note ${j}: text "${t?.text}", expected "${shown(nt.text)}"`);
    n.artists += arts.length;
  });
  // No artist of a hidden trace, nothing drawn that the spec has not.
  const ids = new Set(spec.panels.flatMap((p) => p.series.map((s) => s.id)).concat(spec.notes.map((_, j) => `n${j}`)));
  const extra = J.artists.filter((a) => !ids.has(a.gid));
  ok(extra.length === 0, `${k.name}: ${extra.length} artists not in the spec (${[...new Set(extra.map((a) => a.gid))].join(', ')})`);
  if (k.styled) {
    const looked = spec.panels.flatMap((p) => p.series).filter((s) => s.trace === k.styled.look);
    ok(looked.length > 0, `${k.name}: nothing of the styled trace ${k.styled.look} drawn`);
    for (const s of looked) {
      const a = (byGid.get(s.id) ?? [])[0];
      if (!a || s.kind === 'mesh') continue;
      ok(hex(a.color) === '#12ab34', `${k.name} ${s.id}: the look's colour is not drawn`);
      ok(a.alpha !== null && close(a.alpha, r4(s.look.alpha), 1e-9) && s.look.alpha <= 0.6 + 1e-12, `${k.name} ${s.id}: the opacity is not drawn (${a.alpha})`);
      if (a.type === 'Line2D' && s.kind !== 'points') {
        ok(close(a.lw, r4(3 * S.lf), 1e-9), `${k.name} ${s.id}: width ${a.lw}`);
        ok(a.dash && a.dash.length === 4, `${k.name} ${s.id}: dash-dot not drawn (${JSON.stringify(a.dash)})`);
        if (k.styled.squares) ok(a.marker === 's' && close(a.ms, r4(8 * S.k), 1e-9), `${k.name} ${s.id}: square markers of 4 not drawn`);
      }
    }
  }
  return n;
}

/** Every spec array named by `src` against the input's field (`field(name)`); returns how many matched. */
export function checkSources(k, field) {
  let arrays = 0;
  let derived = 0;
  for (const p of k.spec.panels)
    for (const s of p.series) {
      if (!s.src) {
        if (s.kind !== 'text' && s.kind !== 'hline' && s.kind !== 'vline' && s.kind !== 'vspan' && s.kind !== 'hspan') derived++;
        continue;
      }
      for (const [key, name] of Object.entries(s.src.fields)) {
        const mine = at(s, key);
        const from = field(name);
        const want = s.src.idx ? s.src.idx.map((i) => from[i]) : Array.from(from);
        if (sameArr(mine, want, `${k.name} ${s.id} (${s.trace}) ${key} from ${name}`, 0)) arrays++;
      }
      if (s.hist) {
        const finite = s.hist.values.filter(Number.isFinite).length;
        ok(s.height.reduce((a, b) => a + b, 0) === finite, `${k.name}: the bins hold ${finite} steps`);
      }
    }
  return { arrays, derived };
}

/**
 * E3 (D86): the look of a case (spec.look and the legend's place) in matplotlib's JSON: the title's text, each axes'
 * grid (major and minor, x and y), spines, tick direction and mirrored ticks, the spines' colour, and the legend right
 * of or below every axes, its columns and its box. Returns how many options were checked.
 */
export function checkLook(k, J, E) {
  const L = k.spec.look;
  const hex = (c) => E.colourHex(c, '#000000').slice(0, 7).toLowerCase();
  const shown = (t) => (k.textOf ?? E.mplText)(t.startsWith('_') ? ` ${t}` : t);
  let n = 0;
  if (L?.title) {
    n++;
    ok(J.figtitle === shown(L.title), `${k.name}: title "${J.figtitle}", expected "${shown(L.title)}"`);
    const b = J.figtitleBox;
    ok(b && b[0] >= -0.5 && b[2] <= J.figPx[0] + 0.5 && b[3] <= J.figPx[1] + 0.5 && J.axes.every((a) => a.box[3] <= b[1] + 0.5), `${k.name}: the title ${b} not above the axes inside the figure`);
  }
  k.spec.panels.forEach((p, i) => {
    const a = J.axes[i]?.look;
    if (!a || !L) return;
    if (L.grid && !p.yCategories) {
      n++;
      const want = L.grid === 'none' ? [false, false, false, false] : L.grid === 'major' ? [true, true, false, false] : [true, true, !p.xCategories, true];
      ok(JSON.stringify(a.grid) === JSON.stringify(want), `${k.name} ${p.id}: grid ${JSON.stringify(a.grid)}, expected ${JSON.stringify(want)}`);
    }
    if (L.frame) {
      n++;
      const want = L.frame === 'axes' ? [true, false, false, true] : L.frame === 'none' ? [false, false, false, false] : [true, true, true, true];
      ok(JSON.stringify(a.spines) === JSON.stringify(want), `${k.name} ${p.id}: spines (left, right, top, bottom) ${JSON.stringify(a.spines)}, expected ${JSON.stringify(want)}`);
      ok(hex(a.edge) === hex(k.spec.frame.ink), `${k.name} ${p.id}: spines in ${a.edge}, expected the ink ${k.spec.frame.ink}`);
    }
    if (L.ticks) {
      n++;
      const m = L.ticks === 'in' && L.frame === 'box';
      ok(a.tickdir.every((d) => d === L.ticks), `${k.name} ${p.id}: ticks ${JSON.stringify(a.tickdir)}, expected ${L.ticks}`);
      ok(a.mirror.every((v) => v === m), `${k.name} ${p.id}: ticks on top and right ${JSON.stringify(a.mirror)}, expected ${m}`);
    }
  });
  const lg = k.spec.legend;
  const look = k.input.legend;
  if (look) {
    n++;
    if (!lg) ok(!J.legend, `${k.name}: a legend with place none`);
    else if (ok(J.legend, `${k.name}: no legend`)) {
      const b = J.legend.box;
      if (lg.loc === 'outside right') ok(J.axes.every((a) => b[0] >= a.box[2] - 0.5), `${k.name}: the legend ${b} is not right of the axes`);
      if (lg.loc === 'below') ok(J.axes.every((a) => b[3] <= a.box[1] + 0.5), `${k.name}: the legend ${b} is not below the axes`);
      if (lg.keep || lg.loc === 'outside right' || lg.loc === 'below') ok(J.legendCols === (lg.ncols ?? 1), `${k.name}: ${J.legendCols} legend columns, expected ${lg.ncols ?? 1}`);
      ok(J.legendFrame === (lg.frameon !== false), `${k.name}: legend box ${J.legendFrame}`);
    }
  }
  return n;
}
