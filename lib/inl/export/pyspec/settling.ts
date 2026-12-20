/**
 * K18b (BL489): the settling chart (lib/inl/chart/settling.ts: the steps stage's edge-aligned responses of a log) as a
 * `PyFigure`, so the Export tab writes it in Python, TikZ and CSV as every other chart: the median of the start and of
 * the end of a visit with its 10–90 % band, in % of the step against the readings from the edge, the settled
 * tolerance (dotted) and zero, the suggested trims (dashed, the curves' colours) and the trims used (the accent; the end
 * dotted when it differs). The limits are the chart's (`settlingLayout`); `shown` (the Export tab's "Offsets shown"
 * field, BL497) sets the offsets drawn in both, the drawn chart through `settlingFigureLayout`. The chart's two
 * coloured words at the top right become the legend.
 */
import { settlingLayout, settlingList, type SettlingInput, type SettlingLayout } from '../../chart/settling';
import { OKABE_ITO } from '../../chart/theme';
import type { ChartTrace, FrameInput, FrameOutput } from '../../plot/frame';
import type { DisplayList } from '../../../plotter/scene/list';
import { frameOf, legendOf, notesOf, where, SeriesSink, type PyExtras } from './common';
import type { PyFigure, PyFill, PyHline, PyLine, PyPanel, PyVline } from './types';

/** The settling chart's input as the Export tab gives it: the offsets shown (0 or absent: the chart's own choice). */
export interface SettlingFigureInput extends SettlingInput, FrameInput {
  shown?: number;
  /** The legend's words for the trims (absent: no legend entry for them). */
  trims?: { suggested: string; used: string };
}

/** The most offsets the field takes past the profile's own (the profile has `J` + 1). */
const used = (input: SettlingInput): number => Math.max(input.usedLead, input.usedTrail);

/**
 * The chart's layout with the offsets shown set: `shown` readings from the edge (at most the profile's `J`), the y
 * range taken over them; without it the chart's own.
 */
export function settlingFigureLayout(input: SettlingFigureInput): SettlingLayout {
  const p = input.profile;
  const n = input.shown && input.shown > 0 ? Math.max(1, Math.min(p.J, Math.round(input.shown))) : 0;
  if (!n) return settlingLayout(input.width, input.height, p, used(input));
  // The y range of the chart's layout covers the offsets up to four times its `used`: ask for at least `n`.
  const L = settlingLayout(input.width, input.height, p, Math.max(used(input), Math.ceil(n / 4)));
  return { ...L, x1: n + 0.5 };
}

const TICK = 10;
const LABEL = 10.5;

/** An array of the settling chart's input: `lead|trail.median|p10|p90` in % of the step (the chart's y). */
export function settlingField(input: SettlingInput, name: string): ArrayLike<number> {
  const m = /^(lead|trail)\.(median|p10|p90)$/.exec(name);
  if (!m) throw new Error(`settling field ${name} unknown`);
  const r = input.profile[m[1] as 'lead' | 'trail'];
  return Float64Array.from(r[m[2] as 'median'], (v) => v * 100);
}

/** The settling chart's traces (ids, words, colours), for the legend and the looks. */
export function settlingTraces(input: SettlingFigureInput): ChartTrace[] {
  const w = input.words;
  const out: ChartTrace[] = [
    { id: 'lead', label: w.lead, kind: 'line', colour: OKABE_ITO[0], panel: 'main' },
    { id: 'trail', label: w.trail, kind: 'line', colour: OKABE_ITO[1], panel: 'main' },
  ];
  if (input.trims) {
    out.push({ id: 'suggested', label: input.trims.suggested, kind: 'guide', colour: input.theme.ink2, panel: 'main' });
    out.push({ id: 'used', label: input.trims.used, kind: 'guide', colour: input.theme.accent, panel: 'main' });
  }
  return out;
}

/** The settling chart as a figure: one panel, offsets on x, % of the step on y. */
export function settlingSpec(input: SettlingFigureInput, extra: PyExtras = {}): PyFigure {
  const th = input.theme;
  const p = input.profile;
  const L = settlingFigureLayout(input);
  const shown = Math.round(L.x1 - 0.5);
  const sink = new SeriesSink(settlingTraces(input), null);
  const panel: PyPanel = {
    id: 'main', share: 1, xLabel: input.words.x, yLabel: input.words.y, yExp: 0,
    xLim: [L.x0, L.x1], yLim: [L.lo, L.hi], xLog: false, yLog: false, xInteger: true, series: [],
  };
  const tol = [p.tolLsb, -p.tolLsb].map((v) => v * 100).filter((v) => v > L.lo && v < L.hi);
  if (tol.length) sink.add<PyHline>(panel, null, { colour: th.ink2, width: 1, dash: [2, 3] }, { kind: 'hline', y: tol });
  sink.add<PyHline>(panel, null, { colour: th.axis, width: 1 }, { kind: 'hline', y: [0] });
  const curve = (id: 'lead' | 'trail', colour: string) => {
    const r = p[id];
    const n = Math.min(r.median.length, shown + 1);
    const band = where(n, (j) => Number.isFinite(r.p10[j]) && Number.isFinite(r.p90[j]));
    const f = (k: string) => `${id}.${k}`;
    if (band.length >= 2)
      sink.add<PyFill>(panel, id, { colour, alpha: 0.16, width: 0 }, { kind: 'fill', x: band, lo: band.map((j) => r.p10[j] * 100), hi: band.map((j) => r.p90[j] * 100), src: { fields: { lo: f('p10'), hi: f('p90') }, idx: band } }, false);
    const line = where(n, (j) => Number.isFinite(r.median[j]));
    if (line.length >= 2)
      sink.add<PyLine>(panel, id, { colour, width: 1.5, marker: 'circle', markerSize: 2.5 }, { kind: 'line', x: line, y: line.map((j) => r.median[j] * 100), src: { fields: { y: f('median') }, idx: line } });
  };
  curve('trail', OKABE_ITO[1]);
  curve('lead', OKABE_ITO[0]);
  // Trims: the boundary between the readings left out and the first one used.
  const inView = (k: number) => k - 0.5 >= L.x0 && k - 0.5 <= L.x1;
  const trim = (trace: string | null, k: number[], colour: string, dash: number[] | undefined, width: number, legend: boolean) => {
    const x = k.filter(inView).map((v) => v - 0.5);
    if (x.length) sink.add<PyVline>(panel, input.trims ? trace : null, { colour, width, ...(dash ? { dash } : {}) }, { kind: 'vline', x }, legend);
  };
  trim('suggested', [p.leadTrim], OKABE_ITO[0], [4, 3], 1, true);
  trim('suggested', [p.trailTrim], OKABE_ITO[1], [4, 3], 1, false);
  trim('used', [input.usedLead], th.accent, undefined, 2, true);
  if (input.usedTrail !== input.usedLead) trim('used', [input.usedTrail], th.accent, [1, 2], 2, false);
  const panels = [panel];
  return { kind: 'settling', width: input.width, height: input.height, tickSize: TICK, labelSize: LABEL, frame: frameOf(th), panels, notes: notesOf(extra.notes, panels, extra.unit ?? '%', extra), legend: legendOf(panels, extra.legend, extra.noLegend) };
}

/** The drawn chart with the offsets shown, its traces and its panel (look.ts `chartOf`, figureInput.ts' build). */
export function settlingBuilt(input: SettlingFigureInput): FrameOutput & { list: DisplayList } {
  const L = settlingFigureLayout(input);
  return {
    list: settlingList(input, L),
    traces: settlingTraces(input),
    panels: [{ id: 'main', x: L.plotX, y: L.plotY, w: L.plotW, h: L.plotH, x0: L.x0, x1: L.x1, y0: L.lo, y1: L.hi, xLog: false, yLog: false }],
  };
}
