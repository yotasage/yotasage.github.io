/**
 * L7a: the settling chart of D12's chart module (research-steps.md §4): the edge-aligned responses of the steps stage,
 * the remaining fraction of the step against the readings from the edge, as the median and its 10–90 % band for the
 * start of a visit (after the edge before it) and for its end (before the edge after it), with the settled tolerance,
 * the suggested trims (dashed) and the trims used (the accent). The offsets shown stop at four times the longest trim
 * (`shownOffsets`), the values are in % of the step. A display list for the plotter's canvas writer.
 */
import { linearTicks } from '../../plotter/ticks';
import { textItem, type DisplayItem, type DisplayList } from '../../plotter/scene/list';
import type { AlignedResponse, SettlingProfile } from '../types';
import { font, OKABE_ITO, type ChartTheme } from './theme';

export interface SettlingInput {
  width: number;
  height: number;
  profile: SettlingProfile;
  /** Readings left out at the start and at the end of each visit (the steps stage's resolved trims). */
  usedLead: number;
  usedTrail: number;
  theme: ChartTheme;
  /** Words: the x axis, the y axis, the two curves. */
  words: { x: string; y: string; lead: string; trail: string };
}

export interface SettlingLayout {
  plotX: number;
  plotY: number;
  plotW: number;
  plotH: number;
  /** Offsets shown: −½ … J + ½; the value range of the y axis. */
  x0: number;
  x1: number;
  lo: number;
  hi: number;
}

const TICK_PX = 10;

/** The offsets shown: up to four times the longest trim, rule or 3τ (at least 8), so a quick settling is not lost. */
export function shownOffsets(p: SettlingProfile, used = 0): number {
  const tau = p.tauReadings ?? 0;
  const far = Math.max(p.leadTrim, p.trailTrim, p.leadRule, p.trailRule, used, Math.ceil(3 * tau));
  return Math.min(p.J, Math.max(8, 4 * far));
}

/** The y range (fractions): the bands of both curves over the offsets shown and the tolerance, with room around them. */
function valueRange(p: SettlingProfile, J: number): [number, number] {
  let lo = -Math.max(0.05, p.tolLsb * 2);
  let hi = Math.max(0.1, p.tolLsb * 2);
  for (const r of [p.lead, p.trail]) {
    for (let j = 0; j <= Math.min(J, r.median.length - 1); j++) {
      for (const v of [r.p10[j], r.p90[j], r.median[j]]) {
        if (Number.isFinite(v)) {
          lo = Math.min(lo, v);
          hi = Math.max(hi, v);
        }
      }
    }
  }
  lo = Math.max(lo, -1.5);
  hi = Math.min(hi, 1.5);
  const pad = (hi - lo) * 0.06;
  return [lo - pad, hi + pad];
}

/** The plot place; y in % of the step (the profile's fractions × 100). */
export function settlingLayout(width: number, height: number, p: SettlingProfile, used = 0): SettlingLayout {
  const plotX = 40;
  const plotY = 18;
  const J = shownOffsets(p, used);
  const [lo, hi] = valueRange(p, J);
  return { plotX, plotY, plotW: Math.max(10, width - plotX - 8), plotH: Math.max(10, height - plotY - 30), x0: -0.5, x1: J + 0.5, lo: lo * 100, hi: hi * 100 };
}

export function settlingList(input: SettlingInput, L: SettlingLayout = settlingLayout(input.width, input.height, input.profile, Math.max(input.usedLead, input.usedTrail))): DisplayList {
  const th = input.theme;
  const p = input.profile;
  const items: DisplayItem[] = [{ k: 'rect', x: 0, y: 0, w: input.width, h: input.height, fill: th.bg }];
  const X = (j: number) => L.plotX + ((j - L.x0) / (L.x1 - L.x0)) * L.plotW;
  const Y = (frac: number) => L.plotY + L.plotH - ((frac * 100 - L.lo) / (L.hi - L.lo)) * L.plotH;
  const shown = Math.round(L.x1 - 0.5);
  const right = L.plotX + L.plotW;
  const bottom = L.plotY + L.plotH;
  const tickFont = font(th.mono, TICK_PX);
  items.push({ k: 'rect', x: L.plotX, y: L.plotY, w: L.plotW, h: L.plotH, fill: th.plot, stroke: { color: th.grid, width: 1 } });

  // Grid and tick labels.
  const xt = linearTicks(L.x0, L.x1, { lengthPx: L.plotW, fontPx: TICK_PX, fmt: 'plain' });
  const yt = linearTicks(L.lo, L.hi, { lengthPx: L.plotH, vertical: true, fontPx: TICK_PX, fmt: 'plain' });
  const grid: number[] = [];
  for (const t of xt.ticks) {
    if (!Number.isInteger(t.value)) continue;
    const px = Math.round(X(t.value)) + 0.5;
    grid.push(px, L.plotY, px, bottom);
    items.push(textItem(t.label, px, bottom + 3, tickFont, th.ink2, 'center', 'top'));
  }
  for (const t of yt.ticks) {
    const py = Math.round(Y(t.value / 100)) + 0.5;
    grid.push(L.plotX, py, right, py);
    items.push(textItem(t.label, L.plotX - 4, py, tickFont, th.ink2, 'right', 'middle'));
  }
  if (grid.length) items.push({ k: 'path', xy: Float64Array.from(grid), segments: true, stroke: { color: th.grid, width: 1 } });

  const inner: DisplayItem[] = [];
  // The settled tolerance and zero.
  for (const v of [p.tolLsb, -p.tolLsb]) {
    if (v * 100 > L.lo && v * 100 < L.hi) inner.push({ k: 'path', xy: Float64Array.of(L.plotX, Y(v), right, Y(v)), stroke: { color: th.ink2, width: 1, dash: [2, 3] } });
  }
  inner.push({ k: 'path', xy: Float64Array.of(L.plotX, Y(0), right, Y(0)), stroke: { color: th.axis, width: 1 } });

  const curve = (r: AlignedResponse, colour: string) => {
    const n = Math.min(r.median.length, shown + 1);
    const band: number[] = [];
    for (let j = 0; j < n; j++) if (Number.isFinite(r.p90[j])) band.push(X(j), Y(r.p90[j]));
    for (let j = n - 1; j >= 0; j--) if (Number.isFinite(r.p10[j])) band.push(X(j), Y(r.p10[j]));
    if (band.length >= 6) inner.push({ k: 'path', xy: Float64Array.from(band), close: true, fill: colour, alpha: 0.16 });
    const line: number[] = [];
    for (let j = 0; j < n; j++) if (Number.isFinite(r.median[j])) line.push(X(j), Y(r.median[j]));
    if (line.length >= 2) {
      const xy = Float64Array.from(line);
      inner.push({ k: 'path', xy, stroke: { color: colour, width: 1.5 } });
      inner.push({ k: 'markers', shape: 'circle', xy, size: 2.5, color: colour });
    }
  };
  curve(p.trail, OKABE_ITO[1]);
  curve(p.lead, OKABE_ITO[0]);

  // Trims: the boundary between the readings left out and the first one used, suggested (dashed) and used (accent).
  const trimLine = (k: number, colour: string, dash: number[] | undefined, width: number) => {
    const px = X(k - 0.5);
    if (px >= L.plotX - 0.5 && px <= right + 0.5) inner.push({ k: 'path', xy: Float64Array.of(px, L.plotY, px, bottom), stroke: { color: colour, width, ...(dash ? { dash } : {}) } });
  };
  trimLine(p.leadTrim, OKABE_ITO[0], [4, 3], 1);
  trimLine(p.trailTrim, OKABE_ITO[1], [4, 3], 1);
  trimLine(input.usedLead, th.accent, undefined, 2);
  if (input.usedTrail !== input.usedLead) trimLine(input.usedTrail, th.accent, [1, 2], 2);
  items.push({ k: 'clip', x: L.plotX, y: L.plotY, w: L.plotW, h: L.plotH, items: inner });

  // Axis words and the legend.
  const wf = font(th.sans, 10.5);
  items.push(textItem(input.words.x, L.plotX + L.plotW / 2, input.height - 2, wf, th.ink2, 'center', 'bottom'));
  items.push(textItem(input.words.y, 4, 2, wf, th.ink2, 'left', 'top'));
  const lw = font(th.sans, 10.5, '600');
  items.push(textItem(input.words.lead, right - 4, 2, lw, OKABE_ITO[0], 'right', 'top', { maxWidth: L.plotW / 2 }));
  items.push(textItem(input.words.trail, right - 4, 2 + 13, lw, OKABE_ITO[1], 'right', 'top', { maxWidth: L.plotW / 2 }));
  return { width: input.width, height: input.height, items };
}
