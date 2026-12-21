/**
 * P6a (D55): the result charts (lib/inl/chart/results.ts: the transfer with its residual, the INL, the DNL and the DNL
 * histogram) as `PyFigure`s, from the same `ResultsInput` as their display list. The chart is built once for its
 * traces (names, colours, drawn looks) and panels (the limits it draws, the view's when set); the series hold the
 * input's own arrays (`src` names them), so the script plots the numbers, not the pixels. Left out as a figure leaves
 * them: the hover line and the pointer's highlights; the pick stays as the chart draws it (a line in the accent).
 */
import { carryLabelPlace, dnlBins, LIMIT_DASH, MAJOR_FAR_PX, limitOf, limitPathOf, range, residuals, resultsLayout, resultsList, TICK_PX, type ResultsInput, type ResultsSeries } from '../../chart/results';
import { breaksOf, frameOf, legendOf, notesOf, panelOf, pick, prefixed, SeriesSink, where, type PyExtras } from './common';
import type { PyBand, PyBars, PyErrorbar, PyFigure, PyHline, PyLine, PyPanel, PyPoints, PyText, PyVline } from './types';
import { carryTexts } from '../../plot/fitSide';

const finite = Number.isFinite;
const LABEL = 10.5;

/** An array of a results input by the name a series' `src` gives (a field of `series`, or `residual`). */
export function resultsField(input: ResultsInput, name: string): ArrayLike<number> {
  if (name === 'residual') return residuals(input.series);
  const v = (input.series as unknown as Record<string, unknown>)[name];
  if (ArrayBuffer.isView(v) || Array.isArray(v)) return v as ArrayLike<number>;
  throw new Error(`results field ${name} unknown`);
}

/** The ±guides and the typed limit of an INL or DNL chart as horizontal lines (the histogram's as vertical ones). */
function guides(sink: SeriesSink, p: PyPanel, input: ResultsInput, vertical: boolean): void {
  const th = input.theme;
  const lim = limitOf(input.guides, input.kind);
  const put = (trace: string, v: number, colour: string, width: number, dash: number[]) => {
    const look = { colour, width, dash };
    if (vertical) sink.add<PyVline>(p, trace, look, { kind: 'vline', x: [v, -v] });
    else sink.add<PyHline>(p, trace, look, { kind: 'hline', y: [v, -v] });
  };
  // K15 (BL264, BL273): in the series' unit; a limit per code range or curve as a ± path (not on the histogram).
  const k = input.series.k ?? 1;
  if (input.guides.half) put('half', 0.5 * k, th.ink2, 1, [4, 3]);
  if (input.guides.one) put('one', k, th.ink, 1, [7, 3]);
  const path = vertical ? null : limitPathOf(input.guides, input.kind);
  if (finite(lim)) put('limit', lim * k, th.excluded, 1.5, LIMIT_DASH);
  else if (path) {
    const n = path.x.length;
    const starts = [0, ...path.breaks];
    const breaks = [...path.breaks, ...starts.map((b) => b + n)];
    sink.add<PyLine>(p, 'limit', { colour: th.excluded, width: 1.5, dash: LIMIT_DASH }, { kind: 'line', x: [...path.x, ...path.x], y: [...path.y.map((v) => v * k), ...path.y.map((v) => -v * k)], breaks });
  }
}

const zeroLine = (sink: SeriesSink, p: PyPanel, input: ResultsInput, vertical = false) =>
  vertical
    ? sink.add<PyVline>(p, null, { colour: input.theme.axis, width: 1.5 }, { kind: 'vline', x: [0] })
    : sink.add<PyHline>(p, null, { colour: input.theme.axis, width: 1.5 }, { kind: 'hline', y: [0] });

function pickLine(sink: SeriesSink, p: PyPanel, input: ResultsInput): void {
  if (input.pick !== null && finite(input.pick)) sink.add<PyVline>(p, null, { colour: input.theme.accent, width: 1.5 }, { kind: 'vline', x: [input.pick] });
}

/** The polynomial INL sampled over the measured codes in view (as the chart, at 400 steps). */
function polyCurve(s: ResultsSeries, x0: number, x1: number, p: { coef: readonly number[]; centre: number; half: number }): { x: number[]; y: number[] } | null {
  const [m0, m1] = range(s.codes);
  const a = Math.max(m0, x0);
  const b = Math.min(m1, x1);
  if (!(b > a || m1 === m0)) return null;
  const n = 400;
  const x: number[] = [];
  const y: number[] = [];
  for (let i = 0; i <= n; i++) {
    const code = a + ((b - a) * i) / n;
    const u = (code - p.centre) / (p.half || 1);
    let v = 0;
    for (let q = p.coef.length - 1; q >= 0; q--) v = v * u + p.coef[q];
    x.push(code);
    y.push(v * (s.k ?? 1));
  }
  return { x, y };
}

/** A result chart (`input.kind`) as a figure. */
export function resultsSpec(input: ResultsInput, extra: PyExtras = {}): PyFigure {
  const chart = resultsList(input);
  const { series: s, theme: th, colour: c, words: w } = input;
  const sink = new SeriesSink(chart.traces, input.style);
  const P = new Map(chart.panels.map((p) => [p.id, p]));
  const main = P.get('main')!;
  const panels: PyPanel[] = [];
  const brk = breaksOf(s.breakBefore);

  if (input.kind === 'transfer') {
    const res = P.get('res')!;
    const yl = prefixed(`${w.level} (V)`, main.y0, main.y1, main.h, TICK_PX);
    const top = panelOf(main, null, yl.label, { yExp: yl.exp, xInteger: true });
    const low = panelOf(res, w.code, w.residual.replace('(LSB)', `(${s.unitLabel ?? 'LSB'})`), { xInteger: true });
    panels.push(top, low);
    sink.add<PyPoints>(top, 'level', { colour: c, marker: 'circle', markerSize: s.codes.length > 300 ? 2 : 3 }, { kind: 'points', x: pick(s.codes), y: pick(s.levels), src: { fields: { x: 'codes', y: 'levels' } } });
    sink.add<PyLine>(top, 'line', { colour: th.ink2, width: 1, dash: [6, 3] }, { kind: 'line', x: [main.x0, main.x1], y: [s.offsetV + s.lsb * main.x0, s.offsetV + s.lsb * main.x1] });
    pickLine(sink, top, input);
    zeroLine(sink, low, input);
    sink.add<PyLine>(low, 'residual', { colour: c, width: 1.25, marker: 'circle', markerSize: 2 }, { kind: 'line', x: pick(s.codes), y: Array.from(residuals(s)), breaks: brk, src: { fields: { x: 'codes', y: 'residual' } } });
    pickLine(sink, low, input);
  } else if (input.kind === 'inl') {
    const p = panelOf(main, w.code, `${w.inl} (${s.unitLabel ?? 'LSB'})`, { xInteger: true });
    panels.push(p);
    sink.add<PyBand>(p, 'band', { colour: c, alpha: 0.18 }, { kind: 'band', x: pick(s.codes), y: pick(s.inl), err: pick(s.inlBar), breaks: brk, src: { fields: { x: 'codes', y: 'inl', err: 'inlBar' } } });
    guides(sink, p, input, false);
    zeroLine(sink, p, input);
    if (input.compare) {
      const o = input.compare.series;
      sink.add<PyLine>(p, 'compare', { colour: th.ink2, width: 1.25, dash: [5, 3], alpha: 0.8 }, { kind: 'line', x: pick(o.codes), y: pick(o.inl), breaks: breaksOf(o.breakBefore) });
    }
    sink.add<PyLine>(p, 'inl', { colour: c, width: 1.5, marker: 'circle', markerSize: s.codes.length > 300 ? 1.5 : 2.5 }, { kind: 'line', x: pick(s.codes), y: pick(s.inl), breaks: brk, src: { fields: { x: 'codes', y: 'inl' } } });
    (input.poly ?? []).forEach((q, j) => {
      const curve = polyCurve(s, main.x0, main.x1, q);
      // K26b (BL592): K7p's weighted polynomial (BL287) under its own trace id, dash-dot as the chart draws it.
      if (curve) sink.add<PyLine>(p, q.id ?? `poly:${q.degree}`, { colour: j ? th.ink : th.ink2, width: 1.5, dash: q.id ? [9, 3, 2, 3] : q.degree === 2 ? [7, 3] : [2, 2] }, { kind: 'line', ...curve });
    });
    pickLine(sink, p, input);
  } else if (input.kind === 'dnl') {
    const p = panelOf(main, w.code, `${w.dnl} (${s.unitLabel ?? 'LSB'})`, { xInteger: true });
    panels.push(p);
    guides(sink, p, input, false);
    const mc = s.majorCarry;
    const dnlSrc = (idx: number[]) => ({ fields: { x: 'stepCode', height: 'dnl' }, idx });
    const shown = where(s.dnl.length, (j) => finite(s.dnl[j]) && j !== mc && !s.stepGap[j]);
    const faded = where(s.dnl.length, (j) => finite(s.dnl[j]) && j !== mc && !!s.stepGap[j]);
    if (shown.length) sink.add<PyBars>(p, 'dnl', { colour: c, alpha: 0.85 }, { kind: 'bars', x: pick(s.stepCode, shown), height: pick(s.dnl, shown), width: 0.7, align: 'center', src: dnlSrc(shown) });
    if (faded.length) sink.add<PyBars>(p, 'dnl', { colour: c, alpha: 0.35 }, { kind: 'bars', x: pick(s.stepCode, faded), height: pick(s.dnl, faded), width: 0.7, align: 'center', src: dnlSrc(faded) });
    // Carry steps: a triangle under the top edge (over the bottom edge for a step up), the largest named.
    const cm = input.carries ?? [];
    if (cm.length) {
      const fy = (px: number) => px / main.h;
      const lay = resultsLayout(input.kind, input.width, input.height, input.series, input.guides, input.view);
      const tri = cm.filter((m) => m.code >= main.x0 && m.code <= main.x1);
      if (tri.length) sink.add<PyPoints>(p, 'carry', { colour: th.ink2, marker: 'triangle', markerSize: 3, alpha: 0.75 }, { kind: 'points', x: tri.map((m) => m.code), y: tri.map((m) => (m.dnl >= 0 ? fy(5) : 1 - fy(5))), yAxes: true });
      const mcCode = mc >= 0 ? s.stepCode[mc] : NaN;
      if (w.carry) for (const m of tri) {
        if (!m.label || m.code === mcCode) continue;
        const up = m.dnl >= 0;
        // E4d: hung from the guide line it would sit on, 3 pt clear of it (chart/results.ts' carryLabelPlace).
        const at = carryLabelPlace(lay, input.guides, input.kind, up, s.k ?? 1);
        const place = at.line !== null ? { y: at.line, frame: 'data' as const, dy: up ? 3 : -3 } : { y: up ? fy(at.off) : 1 - fy(at.off), frame: 'xdata' as const };
        sink.add<PyText>(p, 'carry', { colour: th.ink2 }, { kind: 'text', text: w.carry(m), x: m.code, ...place, ha: 'center', va: up ? 'bottom' : 'top', size: 10, bold: true });
      }
    }
    if (mc >= 0 && finite(s.dnl[mc])) {
      sink.add<PyBars>(p, 'major', { colour: th.accent, alpha: 0.85 }, { kind: 'bars', x: [s.stepCode[mc]], height: [s.dnl[mc]], width: 0.7, align: 'center', src: { fields: { x: 'stepCode', height: 'dnl' }, idx: [mc] } });
      const mark = cm.find((m) => m.code === s.stepCode[mc]);
      const bit = mark && w.carry ? ` (${w.carry(mark)})` : '';
      const right = s.stepCode[mc] > (main.x0 + main.x1) / 2;
      const texts = carryTexts(w.majorCarry, s.stepPrev[mc], s.stepCode[mc], bit);
      const below = s.dnl[mc] < 0;
      // K9 (BL436): beside the bar's end when it is long enough (chart/results.ts' MAJOR_FAR_PX), else at the zero line.
      const far = (Math.abs(s.dnl[mc]) / Math.abs(main.y1 - main.y0)) * main.h >= MAJOR_FAR_PX;
      const yEnd = Math.max(Math.min(main.y0, main.y1), Math.min(Math.max(main.y0, main.y1), s.dnl[mc]));
      sink.add<PyText>(p, 'major', { colour: th.accent }, {
        kind: 'text', text: texts[0], alt: texts.slice(1), x: s.stepCode[mc] + (right ? -0.35 : 0.35), y: far ? yEnd : 0, frame: 'data',
        dx: right ? -3 : 3, dy: far ? 0 : below ? 4 : -4, ha: right ? 'right' : 'left', va: far ? 'center' : below ? 'bottom' : 'top', size: LABEL, bold: true,
      });
    }
    zeroLine(sink, p, input);
    // K9 (BL290): the bit weights' predicted DNL, a short level tick across each carry bar (chart/results.ts).
    const pr = (input.carries ?? []).filter((m) => finite(m.predicted) && m.code >= main.x0 - 1 && m.code <= main.x1 + 1);
    if (pr.length) {
      const x: number[] = [];
      const y: number[] = [];
      const breaks: number[] = [];
      for (const m of pr) {
        if (x.length) breaks.push(x.length);
        x.push(m.code - 0.45, m.code + 0.45);
        y.push(m.predicted * (s.k ?? 1), m.predicted * (s.k ?? 1));
      }
      sink.add<PyLine>(p, 'predicted', { colour: th.ink, width: 2 }, { kind: 'line', x, y, breaks });
    }
    const err = where(s.dnl.length, (j) => finite(s.dnl[j]) && finite(s.dnlBar[j]) && s.dnlBar[j] > 0);
    if (err.length) sink.add<PyErrorbar>(p, 'bars', { colour: th.ink, width: 1 }, { kind: 'errorbar', x: pick(s.stepCode, err), y: pick(s.dnl, err), err: pick(s.dnlBar, err), cap: 4, src: { fields: { x: 'stepCode', y: 'dnl', err: 'dnlBar' }, idx: err } });
    pickLine(sink, p, input);
  } else {
    const p = panelOf(main, `${w.dnlValue} (${s.unitLabel ?? 'LSB'})`, w.count);
    panels.push(p);
    const bins = dnlBins(s.dnl);
    const edges = Array.from({ length: bins.counts.length + 1 }, (_, b) => bins.lo + b * bins.width);
    const vals = where(s.dnl.length, (j) => finite(s.dnl[j]));
    sink.add<PyBars>(p, 'bins', { colour: c, alpha: 0.85 }, {
      kind: 'bars', x: edges.slice(0, -1), height: Array.from(bins.counts), width: bins.width, align: 'edge',
      hist: { values: pick(s.dnl, vals), edges }, src: { fields: { 'hist.values': 'dnl' }, idx: vals },
    });
    guides(sink, p, input, true);
    zeroLine(sink, p, input, true);
  }
  const legend = legendOf(panels, extra.legend, extra.noLegend);
  return { kind: input.kind, width: input.width, height: input.height, tickSize: TICK_PX, labelSize: LABEL, frame: frameOf(th), panels, notes: notesOf(extra.notes, panels, extra.unit ?? s.unitLabel ?? 'LSB', extra), legend };
}

