/**
 * L8b: the comparison charts of D12's chart module (design.md "Charts"), display lists for the plotter's writers like
 * results.ts: Runs (each included run's INL on its own line overlaid with the pooled INL bold, or each run's level
 * minus the pooled level in LSB, and the code × run map of those differences on a diverging scale with its legend),
 * Drift (one code's visits over clock time with their bars, the runs as bands, the pooled level), Logs (every log's
 * INL against its own codes, the pair's differential too) and Pair (P, N on P's codes and the differential overlaid
 * or side by side, the common mode against code with its median and range). LSB axes are plain decimals, volts and
 * seconds carry their SI prefix.
 * V3b (D35): split (the data in compareData.ts, the layout and pointer maths in compareLayout.ts, the map in
 * compareMap.ts, the Drift chart in compareDrift.ts, Noise in noise.ts) and on the frame: `CompareInput` takes `view`,
 * `style` and `names`, `CompareChart` returns `traces` and `panels`. Trace ids: each line's (`CodeLine.id`: `run:<k>`
 * and `pooled` on Runs, `up`, `down`, `diff` on Up/down, `log:<id>` and `diff` on Logs, `p`, `n`, `diff` on Pair;
 * `line:<i>` without one) with its band and its legend entry, `half`, `one`, `limit` (the guides), `cm` (the common
 * mode strip with its range, median and note); Drift and Noise list theirs in their files. Not traces: axes, grid,
 * zero lines, the pick and hover marks, the Runs map and its row names.
 */
import { ratioItems } from '../unitWords';
import { textItem, type DisplayItem } from '../../plotter/scene/list';
import { freeCorner, type TextCorner } from '../plot/fitText';
import { TraceSink } from '../plot/frame';
import { axes, hline, hlineItem, limitOf, LIMIT_DASH, pieces, vline, xOfValue } from './results';
import { drawNoise } from './noise';
import { font, type ChartTheme } from './theme';
import type { CodeLine } from './compareData';
import { compareLayout, comparePanels, comparePath, limitK, panelK, panelLines, unitWord, type CompareChart, type CompareInput, type CompareLayout, type ComparePanel } from './compareLayout';
import { drawMap } from './compareMap';
import { drawDrift } from './compareDrift';

// V3b: the data, the layout, the map and the drift chart live in modules of their own; the page imports them from here.
export * from './compareData';
export * from './compareLayout';
export { divergingColour } from './compareMap';

const finite = (v: number) => Number.isFinite(v);

/** A line with its trace id. */
interface IdLine {
  l: CodeLine;
  id: string;
}

/** A line's trace id: its own, else `line:<i>` by its place among the chart's lines. */
export const lineId = (l: CodeLine, i: number): string => l.id ?? `line:${i}`;

/** A row of coloured names at the top of a panel. */
function legend(T: TraceSink, out: DisplayItem[], P: ComparePanel, lines: readonly IdLine[], th: ChartTheme): void {
  let x = P.plotX + 6;
  const f = font(th.sans, 10.5, '600');
  for (const { l, id } of lines) {
    if (x > P.plotX + P.plotW - 30) break;
    T.put(out, id, { k: 'rect', x, y: P.plotY + 8, w: 10, h: l.bold ? 3 : 2, fill: l.colour });
    T.put(out, id, textItem(l.name, x + 13, P.plotY + 9, f, l.colour, 'left', 'middle'));
    x += 13 + l.name.length * 6.4 + 12;
  }
}

function drawLines(input: CompareInput, T: TraceSink, items: DisplayItem[], P: ComparePanel, lines: readonly IdLine[], yLabel: string, ticks: string[], at = 0): number {
  const th = input.theme;
  ticks.push(...axes(items, th, P, P.y0, P.y1, P.plotY, P.plotH, yLabel, input.words.code, false, true));
  const inner: DisplayItem[] = [];
  const X = (v: number) => xOfValue(P, v);
  const Y = (v: number) => P.plotY + P.plotH - ((v - P.y0) / (P.y1 - P.y0)) * P.plotH;
  // K26a (BL895): in the chart's unit: the guides at this panel's line's LSB, the limits at the source's.
  const kp = panelK(input, at);
  const kl = limitK(input);
  if (input.guides.half) for (const g of [0.5 * kp, -0.5 * kp]) if (g > P.y0 && g < P.y1) T.put(inner, 'half', hlineItem(P, Y(g), th.ink2, 1, [4, 3]));
  if (input.guides.one) for (const g of [kp, -kp]) if (g > P.y0 && g < P.y1) T.put(inner, 'one', hlineItem(P, Y(g), th.ink, 1, [7, 3]));
  const lim = input.kind === 'runs' && input.diffView ? NaN : limitOf(input.guides, input.kind);
  const path = finite(lim) ? null : comparePath(input);
  if (finite(lim)) {
    for (const g of [lim * kl, -lim * kl]) if (g > P.y0 && g < P.y1) T.put(inner, 'limit', hlineItem(P, Y(g), th.excluded, 1.5, LIMIT_DASH));
  } else if (path?.draw) T.put(inner, 'limit', path.draw(X, Y, kl, th.excluded) as DisplayItem);
  hline(inner, P, Y(0), th.axis, 1.5);
  let marks = 0;
  // Thin lines first, the bold (pooled) one on top.
  for (const { l, id } of [...lines].sort((a, b) => Number(!!a.l.bold) - Number(!!b.l.bold))) {
    if (l.bars) {
      const up = pieces(l.codes, Array.from(l.values, (v, i) => v + (finite(l.bars![i]) ? l.bars![i] : 0)), l.breakBefore, X, Y, P.x0, P.x1);
      const dn = pieces(l.codes, Array.from(l.values, (v, i) => v - (finite(l.bars![i]) ? l.bars![i] : 0)), l.breakBefore, X, Y, P.x0, P.x1);
      const n = up.xy.length / 2;
      for (let k = 0; k < up.starts.length && up.starts.length === dn.starts.length; k++) {
        const a = up.starts[k];
        const b = k + 1 < up.starts.length ? up.starts[k + 1] : n;
        const poly: number[] = [];
        for (let i = a; i < b; i++) poly.push(up.xy[2 * i], up.xy[2 * i + 1]);
        for (let i = b - 1; i >= a; i--) poly.push(dn.xy[2 * i], dn.xy[2 * i + 1]);
        if (poly.length >= 4) T.put(inner, id, { k: 'path', xy: Float64Array.from(poly), close: true, fill: l.colour, alpha: 0.14 });
      }
    }
    const p = pieces(l.codes, l.values, l.breakBefore, X, Y, P.x0, P.x1);
    const n = p.xy.length / 2;
    if (!n) continue;
    if (!T.hidden(id)) marks++;
    if (n >= 2) T.put(inner, id, { k: 'path', xy: p.xy, starts: p.starts, stroke: { color: l.colour, width: l.bold ? 2.5 : 1.25 } });
    // K9 (BL426): markers by the points in view (the line itself leaves out those far outside the x domain).
    if (n <= 300) T.put(inner, id, { k: 'markers', shape: 'circle', xy: p.xy, size: l.bold ? 2.5 : 2, color: l.colour });
    if (input.pick !== null) {
      const i = l.codes.indexOf(input.pick);
      if (i >= 0 && finite(l.values[i])) inner.push({ k: 'markers', shape: 'circle', xy: Float64Array.of(X(l.codes[i]), Y(l.values[i])), size: 4.5, color: th.accent });
    }
  }
  pickHover(input, inner, P);
  items.push({ k: 'clip', x: P.plotX, y: P.plotY, w: P.plotW, h: P.plotH, items: inner });
  if (input.ownLegend !== false) legend(T, items, P, lines, th);
  return marks;
}

function pickHover(input: CompareInput, inner: DisplayItem[], P: ComparePanel): void {
  const at = (c: number | null) => (c !== null && finite(c) ? Math.round(xOfValue(P, c)) + 0.5 : null);
  const px = at(input.pick);
  const hx = at(input.hover);
  if (px !== null) vline(inner, px, P.plotY, P.plotH, input.theme.accent, 1.5);
  if (hx !== null) vline(inner, hx, P.plotY, P.plotH, input.theme.ink2, 1, [2, 2]);
}

function drawCm(input: CompareInput, T: TraceSink, items: DisplayItem[], S: ComparePanel): void {
  const th = input.theme;
  const cm = input.cm!;
  axes(items, th, S, S.y0, S.y1, S.plotY, S.plotH, `${input.words.cm} (V)`, input.words.code, true, true);
  const inner: DisplayItem[] = [];
  const X = (v: number) => xOfValue(S, v);
  const Y = (v: number) => S.plotY + S.plotH - ((v - S.y0) / (S.y1 - S.y0)) * S.plotH;
  T.put(inner, 'cm', { k: 'rect', x: S.plotX, y: Y(cm.max), w: S.plotW, h: Math.max(1, Y(cm.min) - Y(cm.max)), fill: cm.colour, alpha: 0.1 });
  T.put(inner, 'cm', hlineItem(S, Y(cm.median), cm.colour, 1, [6, 3]));
  const codes = Float64Array.from(cm.levels, (q) => q.code);
  const vals = Float64Array.from(cm.levels, (q) => q.value);
  const p = pieces(codes, vals, null, X, Y, S.x0, S.x1);
  if (p.xy.length >= 4) T.put(inner, 'cm', { k: 'path', xy: p.xy, starts: p.starts, stroke: { color: cm.colour, width: 1.25 } });
  if (p.xy.length) T.put(inner, 'cm', { k: 'markers', shape: 'circle', xy: p.xy, size: 2, color: cm.colour });
  pickHover(input, inner, S);
  items.push({ k: 'clip', x: S.plotX, y: S.plotY, w: S.plotW, h: S.plotH, items: inner });
  const { corner: at, free } = cmNoteCorner(input, { x: S.plotX, y: S.plotY, w: S.plotW, h: S.plotH, x0: S.x0, x1: S.x1, y0: S.y0, y1: S.y1 });
  const left = at[1] === 'l';
  const top = at[0] === 't';
  // No corner free (a narrow figure): the note on a backing of the plot's colour, so the levels never strike it through.
  if (!free) {
    const tw = Math.min(input.words.cmNote.length * 10.5 * 0.62, S.plotW - 12);
    T.put(items, 'cm', { k: 'rect', x: left ? S.plotX + 4 : S.plotX + S.plotW - 8 - tw, y: top ? S.plotY + 2 : S.plotY + S.plotH - 17, w: tw + 4, h: 15, fill: th.plot, alpha: 0.85 });
  }
  T.put(items, 'cm', textItem(input.words.cmNote, left ? S.plotX + 6 : S.plotX + S.plotW - 6, top ? S.plotY + 4 : S.plotY + S.plotH - 4, font(th.sans, 10.5, '600'), cm.colour, left ? 'left' : 'right', top ? 'top' : 'bottom', { maxWidth: S.plotW - 12 }));
}

/**
 * E4d: the corner of the common mode's panel for its note ("median … · range …"): top right unless the levels run
 * under it, then top left, bottom right, bottom left (fitText.ts' freeCorner, the note estimated at 0.62 em). The
 * Python and TikZ specs ask the same with the chart's panel, so every writer puts it in the same corner.
 */
export function cmNoteCorner(input: CompareInput, P: { x: number; y: number; w: number; h: number; x0: number; x1: number; y0: number; y1: number }): { corner: TextCorner; free: boolean } {
  const lv = input.cm?.levels ?? [];
  const xy = new Float64Array(lv.length * 2);
  lv.forEach((q, i) => {
    xy[2 * i] = P.x + ((q.code - P.x0) / (P.x1 - P.x0)) * P.w;
    xy[2 * i + 1] = P.y + P.h - ((q.value - P.y0) / (P.y1 - P.y0)) * P.h;
  });
  const tw = Math.min(input.words.cmNote.length * 10.5 * 0.62, P.w - 12);
  return freeCorner(P.x, P.y, P.w, P.h, tw, 10.5 * 1.25, 6, 4, xy);
}

/** The chart as a display list. Drift's `hover` is a point index, the others' a code. */
export function compareList(input: CompareInput, L: CompareLayout = compareLayout(input)): CompareChart {
  const th = input.theme;
  const w = input.words;
  const T = new TraceSink(input.style, input.names, input.ratio);
  const items: DisplayItem[] = [{ k: 'rect', x: 0, y: 0, w: input.width, h: input.height, fill: th.bg }];
  const lsbTicks: string[] = [];
  let marks = 0;
  let cells = 0;
  if (input.kind === 'drift') {
    if (input.drift) marks = drawDrift(input, T, items, L.panels[0], input.drift, L.strip);
  } else if (input.kind === 'noise') {
    if (input.noise) marks = drawNoise(input, items, L.panels[0], input.noise, T);
  } else {
    let n = 0;
    const groups = panelLines(input).map((g) => g.map((l) => ({ l, id: lineId(l, n++) })));
    groups.forEach((g, k) => g.forEach(({ l, id }) => T.add(id, l.name, 'line', l.colour, L.panels[k]?.id ?? 'main')));
    const lim = input.kind === 'runs' && input.diffView ? NaN : limitOf(input.guides, input.kind);
    if (input.guides.half) T.add('half', '±0.5 LSB', 'guide', th.ink2, 'main');
    if (input.guides.one) T.add('one', '±1 LSB', 'guide', th.ink, 'main');
    // K26a (BL895): the limit named in the chart's unit; a limit per code range or curve by its path's name.
    const path = finite(lim) ? null : comparePath(input);
    if (finite(lim)) T.add('limit', `±${+(lim * limitK(input)).toPrecision(4)} ${unitWord(input)}`, 'guide', th.excluded, 'main');
    else if (path) T.add('limit', path.name ?? 'limit', 'guide', th.excluded, 'main');
    if (input.kind === 'pair' && input.cm && L.strip) T.add('cm', w.cm, 'line', input.cm.colour, 'cm');
    const yLabel = input.kind === 'runs' && input.diffView ? w.diff.replace('(LSB)', `(${unitWord(input)})`) : `${w.inl} (${unitWord(input)})`;
    // Side by side, the Y label is written once (at the left edge).
    L.panels.forEach((P, k) => {
      marks += drawLines(input, T, items, P, groups[k] ?? [], k === 0 || P.plotX === L.panels[0].plotX ? yLabel : '', lsbTicks, k);
    });
    if (input.kind === 'runs' && input.runs && L.strip) cells = drawMap(input, items, L.strip, input.runs);
    else if (input.kind === 'runs' && input.runs && !input.runs.runs.length) items.push(textItem(w.noRuns, input.width / 2, input.height / 2, font(th.sans, 12), th.ink2, 'center', 'middle'));
    if (input.kind === 'pair' && input.cm && L.strip) drawCm(input, T, items, L.strip);
  }
  return { list: { width: input.width, height: input.height, items: ratioItems(items, input.ratio) }, layout: L, marks, cells, lsbTicks, traces: T.done(), panels: comparePanels(L) };
}
