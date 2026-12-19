/**
 * K11b (BL263, plotter D18): the crosshair's readings as badges on the axes of the INL, DNL and Transfer charts: the
 * code on the code axis (in the ink) and the chart's value at it on the value axis (in the trace's colour): INL or DNL
 * in LSB, the level in volts on Transfer with its residual on the strip's own axis. Built and drawn with the plotter's
 * badge parts (lib/plotter/render/badges.ts: `spreadAlong`, `inkOn`, `drawBadges`, `BADGE_H`, `BADGE_FONT`, used
 * unchanged); loaded with this module on the first hover (ResultCharts.tsx's `badges` part), so the first load keeps
 * none of it.
 */
import { BADGE_FONT, BADGE_H, drawBadges, inkOn, spreadAlong, type Badge } from '../../plotter/render/badges';
import { residuals, xOfValue, type ResultsLayout, type ResultsSeries } from './results';

export { BADGE_FONT, drawBadges };

/** The plotter's padding beside a badge's text and its gap to the axis (badges.ts keeps its own unexported). */
const PAD = 4;
const GAP = 2;
const finite = (v: number) => Number.isFinite(v);

export interface BadgeTexts {
  /** The code's text ("123"), the value's text in LSB ("+0.123") and a level's in volts ("1.234567 V"). */
  code(c: number): string;
  lsb(v: number): string;
  volts(v: number): string;
}

/**
 * The badges at `code` (the pointer's) on `L`: the code under the code axis, centred at its x (kept inside the plot ±
 * 24 px as the plotter's), and each value left of the value axis at its y (none when outside the shown range).
 * `measure(text)` is the text's width in CSS px in `BADGE_FONT`; `ink` the code badge's colour, `colour` the trace's;
 * K9: `resColour` the Transfer residual's (default `colour`).
 */
export function resultBadges(L: ResultsLayout, s: ResultsSeries, code: number, ink: string, colour: string, txt: BadgeTexts, measure: (t: string) => number, resColour = colour): Badge[] {
  if (L.kind === 'hist' || !finite(code)) return [];
  const out: Badge[] = [];
  const x = xOfValue(L, code);
  if (x < L.plotX - 0.5 || x > L.plotX + L.plotW + 0.5) return [];
  const bottom = L.kind === 'transfer' ? L.resY + L.resH : L.plotY + L.plotH;
  const ct = txt.code(code);
  const cw = Math.ceil(measure(ct)) + 2 * PAD;
  const [cx] = spreadAlong([x], [cw], L.plotX - 24, L.plotX + L.plotW + 24, GAP);
  out.push({ axis: 'x', sub: -1, of: 'hover', text: ct, bg: ink, fg: inkOn(ink), x: cx - cw / 2, y: bottom + GAP, w: cw, h: BADGE_H });
  const yBadge = (sub: number, v: number, text: string, top: number, h: number, lo: number, hi: number) => {
    if (!finite(v) || v < Math.min(lo, hi) || v > Math.max(lo, hi)) return;
    const py = top + h - ((v - lo) / (hi - lo)) * h;
    const w = Math.ceil(measure(text)) + 2 * PAD;
    const [cy] = spreadAlong([py], [BADGE_H], top - BADGE_H / 2, top + h + BADGE_H / 2, GAP);
    const bg = sub ? resColour : colour;
    out.push({ axis: 'yl', sub, of: sub ? 'residual' : 'value', text, bg, fg: inkOn(bg), x: L.plotX - GAP - w, y: cy - BADGE_H / 2, w, h: BADGE_H });
  };
  if (L.kind === 'dnl') {
    const si = s.stepCode.indexOf(code);
    if (si >= 0) yBadge(0, s.dnl[si], txt.lsb(s.dnl[si]), L.plotY, L.plotH, L.y0, L.y1);
    return out;
  }
  const li = s.codes.indexOf(code);
  if (li < 0) return out;
  if (L.kind === 'inl') yBadge(0, s.inl[li], txt.lsb(s.inl[li]), L.plotY, L.plotH, L.y0, L.y1);
  else {
    yBadge(0, s.levels[li], txt.volts(s.levels[li]), L.plotY, L.plotH, L.y0, L.y1);
    const r = residuals(s)[li];
    yBadge(1, r, txt.lsb(r), L.resY, L.resH, L.r0, L.r1);
  }
  return out;
}
