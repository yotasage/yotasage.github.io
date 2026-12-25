/**
 * L8b (split from compare.ts in V3b): the Runs chart's code × run map: a column per pooled code, a row per run, the run
 * − pooled difference on a diverging scale quantised into a few filled paths, and its legend bar.
 */
import { textItem, type DisplayItem } from '../../plotter/scene/list';
import { TICK_PX, vline, xOfValue } from './results';
import { font } from './theme';
import type { RunsData } from './compareData';
import type { CompareInput, ComparePanel } from './compareLayout';

const finite = (v: number) => Number.isFinite(v);

const LIGHT_MID: readonly number[] = [0xf4, 0xf1, 0xec];

/** `#rgb`, `#rrggbb` or `rgb(a)(r, g, b…)` as [r, g, b] (null otherwise). */
function rgbOf(c: string): number[] | null {
  const h = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (h) {
    const x = h[1].length === 3 ? h[1].replace(/./g, '$&$&') : h[1];
    return [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16));
  }
  const r = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(c.trim());
  return r ? [+r[1], +r[2], +r[3]] : null;
}

/**
 * K9 (BL269): the map's middle colour for a look: the fixed light neutral on a light plot; on a dark plot (Dark, High
 * Contrast) the plot's own colour, so a cell with no difference fades into the plot rather than glowing.
 */
export function mapMid(plot: string): readonly number[] {
  const c = rgbOf(plot);
  return c && 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] < 128 ? c : LIGHT_MID;
}

/** Diverging colour of `t` in [−1, 1]: blue below, a neutral `mid` at 0 (light by default), vermilion above (Okabe–Ito ends). */
export function divergingColour(t: number, mid: readonly number[] = LIGHT_MID): string {
  const c = Math.max(-1, Math.min(1, t));
  const end = c < 0 ? [0x00, 0x72, 0xb2] : [0xd5, 0x5e, 0x00];
  const f = Math.abs(c);
  const ch = (i: number) => Math.round(mid[i] + (end[i] - mid[i]) * f);
  return `rgb(${ch(0)}, ${ch(1)}, ${ch(2)})`;
}

/** Colour bins of the map (each side), so the cells are a few filled paths rather than one item each. */
const MAP_BINS = 8;

/** The code × run map: a column per pooled code, a row per run, quantised colours drawn as one path per bin. */
export function drawMap(input: CompareInput, items: DisplayItem[], S: ComparePanel, d: RunsData): number {
  const th = input.theme;
  items.push({ k: 'rect', x: S.plotX, y: S.plotY, w: S.plotW, h: S.plotH, fill: th.plot, stroke: { color: th.grid, width: 1 } });
  const rowH = S.plotH / Math.max(1, d.runs.length);
  // K9 (BL269): a fixed scale (`mapScale`) when asked, so two sources' maps compare; values past it take the ends.
  const m = Math.max(d.mapScale ?? d.maxAbs, 1e-6);
  const mid = mapMid(th.plot);
  const bins: number[][] = Array.from({ length: 2 * MAP_BINS + 1 }, () => []);
  const starts: number[][] = Array.from({ length: 2 * MAP_BINS + 1 }, () => []);
  const X = (v: number) => xOfValue(S, v);
  let cells = 0;
  const tf = font(input.theme.sans, 10);
  // K27c (BL808): a row's name in the colour its run's line is drawn in (the look's palette, a colour chosen for it),
  // muted while that line is hidden: the row stays.
  d.runs.forEach((r, k) => {
    const y = S.plotY + k * rowH;
    const look = input.style?.traces[`run:${r.run}`];
    const ink = look?.hidden ? input.theme.ink2 : look?.colour ?? r.colour;
    items.push(textItem(r.name, S.plotX - 4, y + rowH / 2, tf, ink, 'right', 'middle', { maxWidth: S.plotX - 6 }));
    for (let i = 0; i < r.diff.length; i++) {
      const v = r.diff[i];
      if (!finite(v)) continue;
      cells++;
      const b = Math.max(-MAP_BINS, Math.min(MAP_BINS, Math.round((v / m) * MAP_BINS))) + MAP_BINS;
      const a = X(d.pooled.codes[i] - 0.5);
      const z = X(d.pooled.codes[i] + 0.5);
      starts[b].push(bins[b].length / 2);
      bins[b].push(a, y, z, y, z, y + rowH, a, y + rowH);
    }
  });
  const inner: DisplayItem[] = [];
  bins.forEach((xy, b) => {
    if (xy.length) inner.push({ k: 'path', xy: Float64Array.from(xy), starts: starts[b], fill: divergingColour((b - MAP_BINS) / MAP_BINS, mid) });
  });
  if (input.pick !== null) {
    const a = X(input.pick - 0.5);
    inner.push({ k: 'rect', x: a, y: S.plotY + 1, w: X(input.pick + 0.5) - a, h: S.plotH - 2, stroke: { color: th.accent, width: 2 } });
  }
  if (input.hover !== null) vline(inner, Math.round(X(input.hover)) + 0.5, S.plotY, S.plotH, th.ink2, 1, [2, 2]);
  items.push({ k: 'clip', x: S.plotX, y: S.plotY, w: S.plotW, h: S.plotH, items: inner });
  // The legend: a bar from −m to +m with its ends and middle written. E4c: where the bar is short, its middle is left
  // out and the bar made long enough for its ends (mono text, 0.6 em), else one label "±m" goes under its middle.
  const lf = font(th.mono, TICK_PX);
  const dec = m >= 0.1 ? 3 : m >= 0.01 ? 4 : 5;
  const ends = [(-m).toFixed(dec).replace('-', '−'), `+${m.toFixed(dec)}`];
  const tw = (t: string) => t.length * TICK_PX * 0.6;
  const gap = 6;
  const ly = S.plotY + S.plotH + 8;
  let lw = Math.min(180, S.plotW * 0.5);
  const both = tw(ends[0]) + tw(ends[1]) + gap;
  const middle = Math.max(tw(ends[0]), tw(ends[1])) * 2 + tw('0') + 2 * gap <= lw;
  if (!middle && both > lw) lw = Math.min(Math.max(lw, both), Math.max(lw, S.plotW - 56));
  const lx = S.plotX + S.plotW - lw;
  const n = 2 * MAP_BINS + 1;
  for (let b = 0; b < n; b++) items.push({ k: 'rect', x: lx + (b * lw) / n, y: ly, w: lw / n + 0.5, h: 8, fill: divergingColour((b - MAP_BINS) / MAP_BINS, mid) });
  if (both <= lw) {
    items.push(textItem(ends[0], lx, ly + 10, lf, th.ink2, 'left', 'top'));
    if (middle) items.push(textItem('0', lx + lw / 2, ly + 10, lf, th.ink2, 'center', 'top'));
    items.push(textItem(ends[1], lx + lw, ly + 10, lf, th.ink2, 'right', 'top'));
  } else items.push(textItem(`±${m.toFixed(dec)}`, lx + lw / 2, ly + 10, lf, th.ink2, 'center', 'top', { maxWidth: lw }));
  items.push(textItem(input.words.map, lx - 8, ly + 4, font(th.sans, 10.5), th.ink2, 'right', 'middle', { maxWidth: Math.max(40, lx - S.plotX - 8) }));
  return cells;
}
