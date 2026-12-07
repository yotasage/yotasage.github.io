/**
 * Value badges on the axes (U4b, design.md §7, D18): the crosshair's X value on the X axis and each visible trace's
 * value at that X on its own Y axis in the trace's colour; the A and B cursors' X values on the X axis and their
 * sampled values on the sampled trace's Y axis in the cursor's colour. Badges on one axis never overlap: they are
 * spread apart along the axis (`spreadAlong`) and kept inside the plot's extent. Pure layout (`layoutBadges`, with a
 * text measure) and a drawing step (`drawBadges`), so the overlay and the unit tests share the rules.
 */
import { specUnitLabel } from '../specLookup';
import type { PlotLayout } from '../layout';
import { mapPxToValue, mapValueToPx } from '../layoutMap';
import { type PlotThemeTokens, type TraceInfo, formatEng } from '../types';
import { MONO_FONT, roundedRectPath } from './ctx';
import { shownColor } from '../traceStyle';
import { formatXValue } from '../clock';

export const BADGE_H = 16;
const BADGE_PAD = 4;
const BADGE_GAP = 2;
export const BADGE_FONT = `600 10.5px ${MONO_FONT}`;

export interface BadgeSample {
  traceId: string | null;
  y: number;
  digitalValue?: string;
}

export interface BadgeInput {
  /** The pointer over the plot (CSS px of the overlay) and the core's samples at its X (`hover` reply). */
  hover: { px: number; py: number; samples: ReadonlyArray<BadgeSample> | null } | null;
  /** The A and B cursors with their colours and the core's samples (`cursors` reply); null when they are off. */
  cursors: { a: number; b: number; aColor: string; bColor: string; aSample: BadgeSample | null; bSample: BadgeSample | null } | null;
  xUnit: string;
  /** N7b: Spectrogram mode's scale (`dB`, `dBFS`, `psd`): the hover's sample is the level under the pointer. */
  specScale?: string;
}

export interface Badge {
  /** 'x' on the shared X axis; 'yl'/'yr' on a subplot's left or right Y axis. */
  axis: 'x' | 'yl' | 'yr';
  /** Subplot index (Y badges). */
  sub: number;
  /** What the badge is for: 'hover', 'a', 'b' or a trace id. */
  of: string;
  text: string;
  bg: string;
  fg: string;
  /** Box in CSS px. */
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Centres for boxes of `sizes` wanting `centres`, in that order along one axis, so that no two overlap (at least
 * `gap` apart) and every box lies inside [lo, hi] when they fit; each box moves as little as the others allow.
 */
export function spreadAlong(centres: number[], sizes: number[], lo: number, hi: number, gap: number): number[] {
  const n = centres.length;
  const order = centres.map((_, i) => i).sort((i, j) => centres[i] - centres[j]);
  const pos = new Array<number>(n);
  // Forward: each at its wish or just after the one before; backward: back inside hi; forward again: inside lo.
  let prevEnd = -Infinity;
  for (const i of order) {
    const half = sizes[i] / 2;
    pos[i] = Math.max(centres[i], lo + half, prevEnd + gap + half);
    prevEnd = pos[i] + half;
  }
  let nextStart = Infinity;
  for (let k = n - 1; k >= 0; k--) {
    const i = order[k];
    const half = sizes[i] / 2;
    pos[i] = Math.min(pos[i], hi - half, nextStart - gap - half);
    nextStart = pos[i] - half;
  }
  prevEnd = -Infinity;
  for (const i of order) {
    const half = sizes[i] / 2;
    pos[i] = Math.max(pos[i], lo + half, prevEnd + gap + half);
    prevEnd = pos[i] + half;
  }
  return pos;
}

/** White or near-black text, whichever reads better on `bg` (a #rrggbb or #rgb colour; others get white). */
export function inkOn(bg: string): string {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(bg.trim());
  if (!m) return '#ffffff';
  const h = m[1].length === 3 ? m[1].replace(/./g, (c) => c + c) : m[1];
  const ch = [0, 2, 4].map((k) => {
    const v = parseInt(h.slice(k, k + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  const lum = 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  // Contrast with white (1.05 / (L + 0.05)) against contrast with #111827 ((L + 0.05) / 0.0632).
  return 1.05 / (lum + 0.05) >= (lum + 0.05) / 0.0632 ? '#ffffff' : '#111827';
}

/** The badges for `input` on `layout`, spread so none overlap; `measure(text)` is the text's width in CSS px. */
export function layoutBadges(
  layout: PlotLayout<TraceInfo>,
  traces: ReadonlyArray<TraceInfo>,
  theme: PlotThemeTokens,
  input: BadgeInput,
  measure: (text: string) => number
): Badge[] {
  const time = layout.subplots.filter((s) => s.kind !== 'fft');
  if (time.length === 0) return [];
  const first = time[0];
  const last = time[time.length - 1];
  const xDom = layout.xDomain;
  // O4a: clock time on a clock axis ("2026-12-05 23:18:38.997"), else SI with the unit.
  const xText = (x: number) => formatXValue(x, input.xUnit, xDom.timeOrigin ?? null);
  const inX = (v: number) => Number.isFinite(v) && v >= Math.min(xDom.min, xDom.max) && v <= Math.max(xDom.min, xDom.max);
  const traceOf = (id: string | null) => (id ? (traces.find((t) => t.config.id === id) ?? null) : null);
  const subOf = (id: string) => layout.subplots.find((s) => s.kind === 'analog' && s.traces.some((t) => t.config.id === id)) ?? null;
  type Want = { axis: Badge['axis']; sub: number; of: string; text: string; bg: string; c: number };
  const wants: Want[] = [];
  const ySample = (s: BadgeSample, of: string, bg: string | null) => {
    if (s.digitalValue !== undefined || !Number.isFinite(s.y)) return;
    const tr = traceOf(s.traceId);
    const sub = tr ? subOf(tr.config.id) : null;
    if (!tr || !sub) return;
    const right = tr.config.yAxis === 'right' && !!sub.yRight;
    const dom = right && sub.yRight ? sub.yRight : sub.yLeft;
    const py = mapValueToPx(s.y, dom, sub.y, sub.height, true);
    if (!(py >= sub.y && py <= sub.y + sub.height)) return;
    wants.push({ axis: right ? 'yr' : 'yl', sub: sub.index, of, text: formatEng(s.y, tr.config.unit ?? ''), bg: shownColor(theme, bg ?? tr.config.color), c: py });
  };

  const special = layout.isHistogram || layout.isXY || layout.isEye || layout.isSpectrogram;
  const c = input.cursors;
  if (c && !special) {
    for (const [id, x, color, sample] of [['a', c.a, c.aColor, c.aSample], ['b', c.b, c.bColor, c.bSample]] as const) {
      if (!inX(x)) continue;
      wants.push({ axis: 'x', sub: -1, of: id, text: xText(x), bg: color, c: mapValueToPx(x, xDom, first.x, first.width) });
      if (sample) ySample(sample, id, color);
    }
  }
  const h = input.hover;
  const hit = h ? layout.subplots.find((s) => h.px >= s.x && h.px <= s.x + s.width && h.py >= s.y && h.py <= s.y + s.height) : undefined;
  if (h && hit && hit.kind !== 'fft') {
    // F1: an eye lane's own X (its own time, under its own axis); else the figure's X under the lowest lane.
    const own = hit.xPer !== undefined && hit.xDomain ? hit.xDomain : null;
    wants.push({ axis: 'x', sub: own ? hit.index : -1, of: 'hover', text: xText(mapPxToValue(h.px, own ?? xDom, hit.x, hit.width)), bg: theme.fg, c: h.px });
    // Histogram, X-Y and eye: the pointer's own Y; time plots: each trace's sample once the core answered.
    if (special) {
      // N7b: Spectrogram mode: the frequency on the left and the level under the pointer on the right (the core's lookup).
      const spec = layout.isSpectrogram;
      if (hit.kind === 'analog') wants.push({ axis: 'yl', sub: hit.index, of: 'hover', text: formatEng(mapPxToValue(h.py, hit.yLeft, hit.y, hit.height, true), spec ? 'Hz' : ''), bg: theme.fg, c: h.py });
      const lv = spec && hit.kind === 'analog' ? h.samples?.[0] : undefined;
      if (lv && Number.isFinite(lv.y)) {
        const unit = specUnitLabel(input.specScale ?? 'dB', traceOf(lv.traceId)?.config.unit);
        wants.push({ axis: 'yr', sub: hit.index, of: 'level', text: `${lv.y.toFixed(1)} ${unit}`, bg: theme.fg, c: h.py });
      }
    } else if (h.samples) {
      for (const s of h.samples) ySample(s, s.traceId ?? '', null);
    }
  }

  // Spread each axis's badges apart, then place them.
  const out: Badge[] = [];
  const groups = new Map<string, Want[]>();
  for (const w of wants) {
    const k = `${w.axis}:${w.sub}`;
    const g = groups.get(k);
    if (g) g.push(w);
    else groups.set(k, [w]);
  }
  for (const [, g] of groups) {
    const ws = g.map((w) => Math.ceil(measure(w.text)) + 2 * BADGE_PAD);
    const axis = g[0].axis;
    if (axis === 'x') {
      const lane = g[0].sub >= 0 ? (layout.subplots.find((s) => s.index === g[0].sub) ?? null) : null;
      const at = lane ?? first;
      const pos = spreadAlong(g.map((w) => w.c), ws, at.x - 24, at.x + at.width + 24, BADGE_GAP);
      const y = lane ? lane.y + lane.height + 2 : last.y + last.height + 2;
      g.forEach((w, i) => out.push({ axis, sub: lane ? lane.index : -1, of: w.of, text: w.text, bg: w.bg, fg: inkOn(w.bg), x: pos[i] - ws[i] / 2, y, w: ws[i], h: BADGE_H }));
    } else {
      const sub = layout.subplots.find((s) => s.index === g[0].sub);
      if (!sub) continue;
      const pos = spreadAlong(g.map((w) => w.c), g.map(() => BADGE_H), sub.y - BADGE_H / 2, sub.y + sub.height + BADGE_H / 2, BADGE_GAP);
      g.forEach((w, i) => {
        const x = axis === 'yl' ? sub.x - 2 - ws[i] : sub.x + sub.width + 2;
        out.push({ axis, sub: sub.index, of: w.of, text: w.text, bg: w.bg, fg: inkOn(w.bg), x, y: pos[i] - BADGE_H / 2, w: ws[i], h: BADGE_H });
      });
    }
  }
  return out;
}

/** Draws `badges` (rounded boxes with their text in the mono font, tabular by design). */
export function drawBadges(ctx: CanvasRenderingContext2D, badges: ReadonlyArray<Badge>): void {
  if (badges.length === 0) return;
  ctx.save();
  ctx.font = BADGE_FONT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const b of badges) {
    ctx.fillStyle = b.bg;
    roundedRectPath(ctx, b.x, b.y, b.w, b.h, 3);
    ctx.fill();
    ctx.fillStyle = b.fg;
    ctx.fillText(b.text, b.x + b.w / 2, b.y + b.h / 2 + 0.5);
  }
  ctx.restore();
}
