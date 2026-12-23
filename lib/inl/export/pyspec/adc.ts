/**
 * P6a (D55): the ADC test charts (lib/inl/chart/adc.ts: the code histogram with the ideal density, the DNL per code
 * over the INL per transition) as `PyFigure`s, from the same `AdcChartInput` as their display list. Bars per code
 * (steps filled over the code edges past `STEP_CODES` codes, where bars would be thinner than a line), error bars where
 * the chart draws them (3 px a code or more on the site's chart), missing codes shaded with a triangle at each panel's
 * foot. The hover line is left out; the pick stays.
 */
import { adcList, LIMIT_TRACE, type AdcChartInput } from '../../chart/adc';
import { LIMIT_DASH, TICK_PX } from '../../chart/results';
import { frameOf, legendOf, notesOf, panelOf, pick, SeriesSink, where, type PyExtras } from './common';
import type { PyBand, PyBars, PyErrorbar, PyFigure, PyHline, PyLine, PyPanel, PyPoints, PyStep, PyText, PyVline, PyVspan } from './types';

const finite = Number.isFinite;
const LABEL = 10.5;
/** Past this many codes the histogram and the DNL are drawn as filled steps over the code edges (`ax.stairs`). */
export const STEP_CODES = 1024;

/** An array of an ADC input by the name a series' `src` gives: a field of `data`, `code` (codeMin + k) or `tcode`
 * (transition k at code − ½). */
export function adcField(input: AdcChartInput, name: string): ArrayLike<number> {
  const d = input.data;
  if (name === 'code') return Float64Array.from({ length: d.m }, (_, k) => d.codeMin + k);
  if (name === 'tcode') return Float64Array.from({ length: d.m }, (_, k) => d.codeMin + k - 0.5);
  const v = (d as unknown as Record<string, unknown>)[name];
  if (ArrayBuffer.isView(v) || Array.isArray(v)) return v as ArrayLike<number>;
  throw new Error(`ADC field ${name} unknown`);
}

/** An ADC chart (`input.kind`) as a figure. */
export function adcSpec(input: AdcChartInput, extra: PyExtras = {}): PyFigure {
  const chart = adcList(input);
  const { data: d, theme: th, colour: c, words: w } = input;
  const L = chart.layout;
  const sink = new SeriesSink(chart.traces, input.style);
  const codes = Array.from(adcField(input, 'code'));
  const edges = Array.from({ length: d.m + 1 }, (_, k) => d.codeMin + k - 0.5);
  const steps = d.m > STEP_CODES;
  const cw = Math.max(1, L.plotW / Math.max(1, L.codesShown));
  const panels: PyPanel[] = [];

  const missing = (p: PyPanel, h: number) => {
    if (!d.missing.length) return;
    sink.add<PyVspan>(p, 'missing', { colour: th.excluded, alpha: 0.16 }, { kind: 'vspan', x0: d.missing.map((m) => m - 0.5), x1: d.missing.map((m) => m + 0.5) }, false);
    sink.add<PyPoints>(p, 'missing', { colour: th.excluded, marker: 'triangle', markerSize: 5 }, { kind: 'points', x: [...d.missing], y: d.missing.map(() => 5 / h), yAxes: true });
  };
  const pickLine = (p: PyPanel) => {
    if (input.pick !== null && finite(input.pick)) sink.add<PyVline>(p, null, { colour: th.accent, width: 1.5 }, { kind: 'vline', x: [input.pick] });
  };
  // K23: the typed limits, ± lines or a path per code range or curve.
  const limit = (p: PyPanel, k: 'dnl' | 'inl') => {
    const l = d.limits?.[k];
    if (!l) return;
    const look = { colour: th.excluded, width: 1.5, dash: LIMIT_DASH };
    if (l.value !== null) sink.add<PyHline>(p, LIMIT_TRACE[k], look, { kind: 'hline', y: [l.value, -l.value] });
    if (!l.path) return;
    const { x, y, breaks } = l.path;
    sink.add<PyLine>(p, LIMIT_TRACE[k], look, { kind: 'line', x: [...x, ...x], y: [...y, ...y.map((v) => -v)], breaks: [...breaks, ...[0, ...breaks].map((b) => b + x.length)] });
  };
  const bars = (p: PyPanel, field: 'counts' | 'dnl', values: ArrayLike<number>, alpha: number) => {
    if (steps) sink.add<PyStep>(p, field, { colour: c, alpha }, { kind: 'step', edges, y: Array.from(values), fill: true, src: { fields: { y: field } } });
    else sink.add<PyBars>(p, field, { colour: c, alpha }, { kind: 'bars', x: codes, height: Array.from(values), width: 0.8, align: 'center', src: { fields: { x: 'code', height: field } } });
  };

  if (input.kind === 'hist') {
    const main = chart.panels[0];
    const p = panelOf(main, w.code, w.count, { xInteger: true });
    panels.push(p);
    missing(p, main.h);
    if (d.counts) bars(p, 'counts', d.counts, 0.75);
    if (d.ideal) sink.add<PyLine>(p, 'ideal', { colour: th.ink, width: 1.5, dash: [6, 3] }, { kind: 'line', x: codes, y: Array.from(d.ideal), src: { fields: { x: 'code', y: 'ideal' } } });
    pickLine(p);
  } else {
    const [top, low] = chart.panels;
    const pd = panelOf(top, null, `${w.dnl} (LSB)`, { xInteger: true });
    const pi = panelOf(low, w.code, `${w.inl} (LSB)`, { xInteger: true });
    panels.push(pd, pi);
    missing(pd, top.h);
    sink.add<PyHline>(pd, null, { colour: th.axis, width: 1.5 }, { kind: 'hline', y: [0] });
    bars(pd, 'dnl', d.dnl, 0.85);
    if (cw >= 3) {
      const idx = where(d.m, (k) => finite(d.dnl[k]) && finite(d.dnlBar[k]) && d.dnlBar[k] > 0);
      if (idx.length) sink.add<PyErrorbar>(pd, 'bars', { colour: th.ink, width: 1 }, { kind: 'errorbar', x: pick(codes, idx), y: pick(d.dnl, idx), err: pick(d.dnlBar, idx), cap: Math.min(4, cw * 0.3), src: { fields: { x: 'code', y: 'dnl', err: 'dnlBar' }, idx } });
    }
    limit(pd, 'dnl');
    pickLine(pd);
    sink.add<PyText>(pd, null, { colour: th.ink2 }, { kind: 'text', text: w.line, x: 1, y: 1, frame: 'axes', dx: -6, dy: -4, ha: 'right', va: 'top', size: LABEL, bold: true, over: true });
    missing(pi, low.h);
    const tcodes = Array.from(adcField(input, 'tcode'));
    sink.add<PyBand>(pi, 'band', { colour: c, alpha: 0.18 }, { kind: 'band', x: tcodes, y: Array.from(d.inl), err: Array.from(d.inlBar), src: { fields: { x: 'tcode', y: 'inl', err: 'inlBar' } } });
    sink.add<PyHline>(pi, null, { colour: th.axis, width: 1.5 }, { kind: 'hline', y: [0] });
    const n = where(d.m, (k) => finite(d.inl[k])).length;
    sink.add<PyLine>(pi, 'inl', { colour: c, width: 1.5, ...(n <= 300 ? { marker: 'circle' as const, markerSize: 2.5 } : {}) }, { kind: 'line', x: tcodes, y: Array.from(d.inl), src: { fields: { x: 'tcode', y: 'inl' } } });
    limit(pi, 'inl');
    pickLine(pi);
  }
  const legend = legendOf(panels, extra.legend, extra.noLegend);
  return { kind: `adc-${input.kind}`, width: input.width, height: input.height, tickSize: TICK_PX, labelSize: LABEL, frame: frameOf(th), panels, notes: notesOf(extra.notes, panels, extra.unit ?? '', extra), legend };
}
