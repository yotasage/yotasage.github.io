/**
 * P6b-1 (D55): the comparison charts (lib/inl/chart/compare.ts: Runs overlaid or as differences with the code × run
 * map, Up/down, Logs, the pair overlaid, side by side or stacked with its common mode, and one code's Drift over clock
 * time) as `PyFigure`s, from the same `CompareInput` as their display list. Noise, a kind of the same input, is built
 * by `noiseSpec` in more.ts. As P6a's results.ts: the chart is built once for its traces and panels, the series hold
 * the input's own arrays (`src` names them for `compareField`), the hover is left out and the pick kept.
 */
import { cmNoteCorner, compareList, comparePath, limitK, lineId, panelK, panelLines, unitWord, type CodeLine, type CompareInput } from '../../chart/compare';
import { divergingColour } from '../../chart/compareMap';
import { limitOf, LIMIT_DASH, TICK_PX } from '../../chart/results';
import { runColour } from '../../chart/theme';
import { breaksOf, frameOf, legendOf, notesOf, panelOf, pick, prefixed, SeriesSink, where, type PyExtras } from './common';
import { addMarks } from './marks';
import { noiseField, noiseSpec } from './more';
import type { PyBand, PyErrorbar, PyFigure, PyHline, PyHspan, PyLine, PyMesh, PyPanel, PyPoints, PyText, PyVline, PyVspan } from './types';

const finite = Number.isFinite;
const LABEL = 10.5;
/** The Runs map's colour bins each side of zero (compareMap.ts' MAP_BINS). */
const MAP_BINS = 8;

/** The chart's lines with their trace ids, panel by panel. */
const idLines = (input: CompareInput): Array<Array<{ l: CodeLine; id: string }>> => {
  let n = 0;
  return panelLines(input).map((g) => g.map((l) => ({ l, id: lineId(l, n++) })));
};

/** The drift visits' arrays by name. */
function driftArrays(input: CompareInput): Record<string, number[]> {
  const p = input.drift?.points ?? [];
  return { ms: p.map((q) => q.ms), mean: p.map((q) => q.mean), bar: p.map((q) => q.bar), startMs: p.map((q) => q.startMs), endMs: p.map((q) => q.endMs) };
}

/**
 * An array of a comparison input by the name a series' `src` gives: `line:<id>.codes|values|bars` (a line of the
 * chart, by trace id), `run:<k>.diff` and `pooled.codes` (the Runs map), `cm.code|value` (the common mode's levels),
 * `drift.ms|mean|bar|startMs|endMs` (the Drift visits), `noise:<id>.…` (more.ts' `noiseField`).
 */
export function compareField(input: CompareInput, name: string): ArrayLike<number> {
  const dot = name.lastIndexOf('.');
  const head = name.slice(0, dot);
  const f = name.slice(dot + 1);
  if (head.startsWith('noise:')) return noiseField(input, name);
  if (head.startsWith('line:')) {
    const id = head.slice(5);
    const hit = idLines(input).flat().find((q) => q.id === id);
    const v = hit && (hit.l as unknown as Record<string, unknown>)[f];
    if (v && (ArrayBuffer.isView(v) || Array.isArray(v))) return v as ArrayLike<number>;
  } else if (head === 'pooled' && f === 'codes' && input.runs) return input.runs.pooled.codes;
  else if (head.startsWith('run:') && f === 'diff') {
    const r = input.runs?.runs.find((q) => `run:${q.run}` === head);
    if (r) return r.diff;
  } else if (head === 'cm' && input.cm) {
    if (f === 'code') return input.cm.levels.map((q) => q.code);
    if (f === 'value') return input.cm.levels.map((q) => q.value);
  } else if (head === 'drift' && input.drift) {
    const a = driftArrays(input)[f];
    if (a) return a;
  }
  throw new Error(`compare field ${name} unknown`);
}

/** The ±guides and the typed limit as horizontal lines (none of the limit on the differences). */
function guides(sink: SeriesSink, p: PyPanel, input: CompareInput, at: number): void {
  const th = input.theme;
  const lim = input.kind === 'runs' && input.diffView ? NaN : limitOf(input.guides, input.kind);
  // K26a (BL895): in the chart's unit (the guides at the panel's line's LSB, the limits at the source's); a limit per
  // code range or curve as a ± broken line, as on the results charts.
  const kp = panelK(input, at);
  const kl = limitK(input);
  if (input.guides.half) sink.add<PyHline>(p, 'half', { colour: th.ink2, width: 1, dash: [4, 3] }, { kind: 'hline', y: [0.5 * kp, -0.5 * kp] });
  if (input.guides.one) sink.add<PyHline>(p, 'one', { colour: th.ink, width: 1, dash: [7, 3] }, { kind: 'hline', y: [kp, -kp] });
  const path = finite(lim) ? null : comparePath(input);
  if (finite(lim)) sink.add<PyHline>(p, 'limit', { colour: th.excluded, width: 1.5, dash: LIMIT_DASH }, { kind: 'hline', y: [lim * kl, -lim * kl] });
  else if (path) {
    const n = path.x.length;
    const starts = [0, ...path.breaks];
    const breaks = [...path.breaks, ...starts.map((b) => b + n)];
    sink.add<PyLine>(p, 'limit', { colour: th.excluded, width: 1.5, dash: LIMIT_DASH }, { kind: 'line', x: [...path.x, ...path.x], y: [...path.y.map((v) => v * kl), ...path.y.map((v) => -v * kl)], breaks });
  }
}

const pickLine = (sink: SeriesSink, p: PyPanel, input: CompareInput) => {
  if (input.pick !== null && finite(input.pick)) sink.add<PyVline>(p, null, { colour: input.theme.accent, width: 1.5 }, { kind: 'vline', x: [input.pick] });
};

/** One panel of lines: bands, then the lines thin first and the bold (pooled) one on top, the pick's dots. */
function linesPanel(sink: SeriesSink, p: PyPanel, input: CompareInput, lines: ReadonlyArray<{ l: CodeLine; id: string }>, at = 0): void {
  const th = input.theme;
  guides(sink, p, input, at);
  sink.add<PyHline>(p, null, { colour: th.axis, width: 1.5 }, { kind: 'hline', y: [0] });
  for (const { l, id } of [...lines].sort((a, b) => Number(!!a.l.bold) - Number(!!b.l.bold))) {
    const brk = l.breakBefore ? breaksOf(l.breakBefore) : [];
    if (l.bars) {
      const err = Array.from(l.bars, (b) => (finite(b) ? b : 0));
      sink.add<PyBand>(p, id, { colour: l.colour, alpha: 0.14 }, { kind: 'band', x: pick(l.codes), y: pick(l.values), err, breaks: brk, src: { fields: { x: `line:${id}.codes`, y: `line:${id}.values` } } });
    }
    const n = where(l.codes.length, (i) => finite(l.values[i]) && finite(l.codes[i])).length;
    if (!n) continue;
    const look = { colour: l.colour, width: l.bold ? 2.5 : 1.25, ...(n <= 300 ? { marker: 'circle' as const, markerSize: l.bold ? 2.5 : 2 } : {}) };
    sink.add<PyLine>(p, id, look, { kind: 'line', x: pick(l.codes), y: pick(l.values), breaks: brk, src: { fields: { x: `line:${id}.codes`, y: `line:${id}.values` } } });
    if (input.pick !== null) {
      const i = l.codes.indexOf(input.pick);
      if (i >= 0 && finite(l.values[i])) sink.add<PyPoints>(p, null, { colour: th.accent, marker: 'circle', markerSize: 4.5 }, { kind: 'points', x: [l.codes[i]], y: [l.values[i]] });
    }
  }
  pickLine(sink, p, input);
}

/** The Runs map: each run's differences on the diverging scale, row 0 at the top, rows named. */
function mapPanel(sink: SeriesSink, p: PyPanel, input: CompareInput): void {
  const d = input.runs!;
  const m = Math.max(d.maxAbs, 1e-6);
  const n = d.runs.length;
  const colours = Array.from({ length: 2 * MAP_BINS + 1 }, (_, b) => divergingColour((b - MAP_BINS) / MAP_BINS));
  const bounds = Array.from({ length: 2 * MAP_BINS + 2 }, (_, b) => ((b - MAP_BINS - 0.5) / MAP_BINS) * m);
  const fields: Record<string, string> = { x: 'pooled.codes' };
  d.runs.forEach((r, k) => (fields[`rows.${k}`] = `run:${r.run}.diff`));
  sink.add<PyMesh>(p, null, { colour: input.theme.ink2 }, { kind: 'mesh', x: pick(d.pooled.codes), rows: d.runs.map((r) => pick(r.diff)), colours, bounds, bar: { label: input.words.map, ticks: [-m, m] }, src: { fields } });
  p.yCategories = { at: d.runs.map((_, k) => n - k - 0.5), labels: d.runs.map((r) => r.name) };
  if (input.pick !== null && finite(input.pick)) sink.add<PyVspan>(p, null, { colour: input.theme.accent, alpha: 0.35 }, { kind: 'vspan', x0: [input.pick - 0.5], x1: [input.pick + 0.5] });
}

/** The pair's common mode: its range shaded, the median dashed, the levels, the note top right. */
function cmPanel(sink: SeriesSink, p: PyPanel, input: CompareInput, panel: Parameters<typeof cmNoteCorner>[1]): void {
  const cm = input.cm!;
  sink.add<PyHspan>(p, 'cm', { colour: cm.colour, alpha: 0.1 }, { kind: 'hspan', y0: [cm.min], y1: [cm.max] });
  sink.add<PyHline>(p, 'cm', { colour: cm.colour, width: 1, dash: [6, 3] }, { kind: 'hline', y: [cm.median] });
  const f = { x: 'cm.code', y: 'cm.value' };
  sink.add<PyLine>(p, 'cm', { colour: cm.colour, width: 1.25, marker: 'circle', markerSize: 2 }, { kind: 'line', x: cm.levels.map((q) => q.code), y: cm.levels.map((q) => q.value), src: { fields: f } });
  // E4d: in the corner the levels leave free, as the drawn chart.
  const at = cmNoteCorner(input, panel).corner;
  const l = at[1] === 'l';
  const t = at[0] === 't';
  // K18c (BL496, BL457): Python and TikZ also try the note in two lines ("median …" over "range …") in every corner
  // before giving it a backing on the levels.
  const two = input.words.cmNote.split(' · ');
  const alt = two.length === 2 ? { alt: [two.join('\n')] } : {};
  sink.add<PyText>(p, 'cm', { colour: cm.colour }, { kind: 'text', text: input.words.cmNote, x: l ? 0 : 1, y: t ? 1 : 0, frame: 'axes', dx: l ? 6 : -6, dy: t ? -4 : 4, ha: l ? 'left' : 'right', va: t ? 'top' : 'bottom', size: LABEL, bold: true, ...alt });
  pickLine(sink, p, input);
}

/** One code's visits over clock time: the runs shaded, the pooled level, each visit's span, bars and mean. */
function driftPanel(sink: SeriesSink, p: PyPanel, input: CompareInput): void {
  const d = input.drift!;
  const th = input.theme;
  for (const r of d.runs) sink.add<PyVspan>(p, `run:${r.run}`, { colour: runColour(r.run), alpha: 0.1 }, { kind: 'vspan', x0: [r.fromMs], x1: [r.toMs] });
  if (d.pooled) {
    const v = d.pooled.value;
    if (finite(d.pooledBar) && d.pooledBar > 0) sink.add<PyHspan>(p, 'pooled', { colour: th.ink2, alpha: 0.12 }, { kind: 'hspan', y0: [v - d.pooledBar], y1: [v + d.pooledBar] });
    sink.add<PyHline>(p, 'pooled', { colour: th.ink2, width: 1.25, dash: [6, 3] }, { kind: 'hline', y: [v] });
  }
  // Each visit's span as a short line at its mean, by trace and counted or not (dashed).
  const groups = new Map<string, number[]>();
  d.points.forEach((q, i) => {
    const key = `${q.run >= 0 ? `run:${q.run}` : 'outside'}|${q.used ? 1 : 0}`;
    (groups.get(key) ?? groups.set(key, []).get(key)!).push(i);
  });
  for (const [key, idx] of groups) {
    const [trace, used] = key.split('|');
    const colour = trace === 'outside' ? th.outside : runColour(Number(trace.slice(4)));
    sink.add<PyLine>(p, trace, { colour, width: 1, ...(used === '1' ? {} : { dash: [3, 2] }) }, {
      kind: 'line', x: idx.flatMap((i) => [d.points[i].startMs, d.points[i].endMs]), y: idx.flatMap((i) => [d.points[i].mean, d.points[i].mean]), breaks: idx.slice(1).map((_, j) => 2 * (j + 1)),
    }, false);
  }
  const A = driftArrays(input);
  const err = where(d.points.length, (i) => finite(d.points[i].bar) && d.points[i].bar > 0);
  if (err.length) sink.add<PyErrorbar>(p, 'bars', { colour: th.ink, width: 1 }, { kind: 'errorbar', x: pick(A.ms, err), y: pick(A.mean, err), err: pick(A.bar, err), cap: 3, src: { fields: { x: 'drift.ms', y: 'drift.mean', err: 'drift.bar' }, idx: err } });
  const byTrace = new Map<string, number[]>();
  d.points.forEach((q, i) => {
    const t = q.used && q.run >= 0 ? `run:${q.run}` : 'outside';
    (byTrace.get(t) ?? byTrace.set(t, []).get(t)!).push(i);
  });
  for (const [t, idx] of byTrace) {
    const colour = t === 'outside' ? th.outside : runColour(Number(t.slice(4)));
    const dots = sink.add<PyPoints>(p, t, { colour, marker: 'circle', markerSize: 4 }, { kind: 'points', x: pick(A.ms, idx), y: pick(A.mean, idx), src: { fields: { x: 'drift.ms', y: 'drift.mean' }, idx } });
    // K27c (BL898): a marker keeps its visit by its middle on the log's own clock.
    const at = idx.map((i) => d.points[i]);
    addMarks(p, dots, { of: 'visit', key: at.map((q) => Math.round(q.keyMs ?? q.ms)), half: at.map((q) => ((q.ownToMs ?? q.endMs) - (q.ownFromMs ?? q.startMs)) / 2), x: pick(A.ms, idx), y: pick(A.mean, idx), unit: 'V', digits: 7, timed: d.timed });
  }
}

/** A comparison chart (`input.kind`) as a figure; Noise through more.ts' `noiseSpec`. */
export function compareSpec(input: CompareInput, extra: PyExtras = {}): PyFigure {
  if (input.kind === 'noise') return noiseSpec(input, extra);
  const chart = compareList(input);
  const th = input.theme;
  const w = input.words;
  const sink = new SeriesSink(chart.traces, input.style);
  const P = new Map(chart.panels.map((p) => [p.id, p]));
  const panels: PyPanel[] = [];
  let grid: PyFigure['grid'];
  if (input.kind === 'drift') {
    const c = P.get('main')!;
    const yl = prefixed(`${w.level} (V)`, c.y0, c.y1, c.h, TICK_PX);
    const p = panelOf(c, input.drift?.timed ? w.clock : `${w.time} (s)`, yl.label, { yExp: yl.exp });
    p.xTime = input.drift?.timed ? (input.utc ? 'clock-utc' : 'clock') : 'seconds';
    p.title = w.driftTitle;
    panels.push(p);
    if (input.drift) driftPanel(sink, p, input);
  } else {
    const groups = idLines(input);
    const yLabel = input.kind === 'runs' && input.diffView ? w.diff.replace('(LSB)', `(${unitWord(input)})`) : `${w.inl} (${unitWord(input)})`;
    const lineIds = chart.panels.filter((c) => c.id !== 'map' && c.id !== 'cm');
    const side = lineIds.length === 3 && lineIds[1].x !== lineIds[0].x;
    const strip = chart.panels.find((c) => c.id === 'map' || c.id === 'cm');
    lineIds.forEach((c, k) => {
      // The code label under each panel side by side, else under the lowest panel only.
      // The y label once: left of the panels side by side, beside the middle of three stacked.
      const named = lineIds.length === 3 ? (side ? k === 0 : k === 1) : true;
      const p = panelOf(c, side || (k === lineIds.length - 1 && !strip) ? w.code : null, named ? yLabel : '', { xInteger: true });
      panels.push(p);
      linesPanel(sink, p, input, groups[k] ?? [], k);
    });
    if (strip) {
      const cm = strip.id === 'cm';
      const yl = cm ? prefixed(`${w.cm} (V)`, strip.y0, strip.y1, strip.h, TICK_PX) : { label: '', exp: 0 };
      const p = panelOf(strip, w.code, yl.label, { yExp: yl.exp, xInteger: true });
      panels.push(p);
      if (cm) cmPanel(sink, p, input, strip);
      else mapPanel(sink, p, input);
    }
    if (side) grid = { rows: strip ? 2 : 1, cols: 3, cells: [...lineIds.map((c, k) => ({ panel: c.id, row: 0, col: k })), ...(strip ? [{ panel: strip.id, row: 1, col: 0, colSpan: 3 }] : [])] };
  }
  const legend = legendOf(panels, extra.legend, extra.noLegend);
  return { kind: `compare-${input.kind}`, width: input.width, height: input.height, tickSize: TICK_PX, labelSize: LABEL, frame: frameOf(th), panels, notes: notesOf(extra.notes, panels, extra.unit ?? 'LSB', extra), legend, ...(grid ? { grid } : {}) };
}
