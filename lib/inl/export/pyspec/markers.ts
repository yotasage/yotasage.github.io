/**
 * K25a (BL433): code markers on the charts beyond Transfer, INL and DNL (the More ▾ comparisons Runs, Up/down, Logs and
 * Pair, the ADC charts), from the chart's own figure spec, so the page, the Export tab's drawn files and the Python and
 * TikZ writers (common.ts `notesOf`) find a marker's point by one rule:
 *
 * - only panels on a code axis (`xInteger`, not categorical, not log, not a clock, not the Runs map's rows) whose y is
 *   in the chart's unit (the first such panel's, from its label's parentheses; a panel without one counts as the
 *   chart's): the Pair's common-mode strip in V is left out of an LSB chart;
 * - a series of a trace (line, points or bars; points on the panel's height fraction are not data) holds a code at
 *   x = code, or (`codeIndex`) at x = code − 0.5: an ADC's INL is drawn at its transitions, between the codes;
 * - the first series of the trace holding the code with a finite value wins, as in `notesOf`.
 */
import { seriesSource, type MarkerSeries, type MarkerSource } from '../../plot/annotate';
import { marksSource } from './marks';
import type { PyFigure, PyMarks, PyPanel } from './types';

/** The index of `code` in a series' x: at the code, else at the transition below it (x = code − 0.5); −1: none. */
export function codeIndex(xs: readonly number[], code: number): number {
  const i = xs.indexOf(code);
  return i >= 0 ? i : xs.indexOf(code - 0.5);
}

/** The unit in a y label's last parentheses (`INL (LSB)` → `LSB`), '' without. */
export function labelUnit(label: string): string {
  const m = /\(([^()]*)\)\s*$/.exec(label);
  return m ? m[1].trim() : '';
}

const onCodes = (p: PyPanel): boolean => p.xInteger && !p.xCategories && !p.yCategories && !p.xLog && !p.xTime;

/** The chart's marker unit and the panels a marker may sit on. */
export function markerPanels(spec: PyFigure): { unit: string; panels: PyPanel[] } {
  const coded = spec.panels.filter(onCodes);
  const first = coded.find((p) => labelUnit(p.yLabel) !== '');
  const unit = first ? labelUnit(first.yLabel) : '';
  return { unit, panels: coded.filter((p) => p.yExp === 0 && (labelUnit(p.yLabel) === '' || labelUnit(p.yLabel) === unit)) };
}

/** A whole code from an x on the axis (the code, or the transition below it), else NaN. */
const codeOfX = (x: number): number => (Number.isInteger(x) ? x : Number.isInteger(x + 0.5) ? x + 0.5 : NaN);

export interface SpecMarkers {
  source: MarkerSource;
  unit: string;
  /** The panels' ids a marker may sit on. */
  panels: string[];
  /** The traces with at least one code. */
  traces: string[];
  /** K27c (BL598): the traces' keys on a chart without a code axis (marks.ts); absent: codes. */
  marks?: Readonly<Record<string, PyMarks>>;
}

/**
 * The marker source of a chart's figure spec (built without a view, so every code is there); `plain` colours (the
 * theme's ink) are left out, so a marker on such a trace takes the drawing theme's own colour.
 */
export function specMarkers(spec: PyFigure, plain: readonly string[] = []): SpecMarkers {
  const own = spec.panels.filter((p) => p.marks);
  if (own.length) {
    const marks: Record<string, PyMarks> = Object.assign({}, ...own.map((p) => p.marks));
    return { source: marksSource(marks, plain), unit: '', panels: own.map((p) => p.id), traces: Object.keys(marks), marks };
  }
  const { unit, panels } = markerPanels(spec);
  const byTrace = new Map<string, { at: Map<number, { x: number; y: number }>; colour: string }>();
  for (const p of panels) {
    for (const s of p.series) {
      if (!s.trace || (s.kind !== 'line' && s.kind !== 'points' && s.kind !== 'bars')) continue;
      if (s.kind === 'points' && s.yAxes) continue;
      const ys = s.kind === 'bars' ? s.height : s.y;
      let t = byTrace.get(s.trace);
      if (!t) byTrace.set(s.trace, (t = { at: new Map(), colour: s.look.colour }));
      for (let i = 0; i < s.x.length; i++) {
        const code = codeOfX(s.x[i]);
        if (!Number.isFinite(code) || !Number.isFinite(ys[i]) || t.at.has(code)) continue;
        // `notesOf` looks at x = code before x = code − 0.5 within a series: an exact x wins over a half one.
        t.at.set(code, { x: s.x[i], y: ys[i] });
      }
    }
  }
  const series: Record<string, MarkerSeries> = {};
  const traces: string[] = [];
  for (const [id, t] of byTrace) {
    if (!t.at.size) continue;
    const codes = [...t.at.keys()].sort((a, b) => a - b);
    const colour = t.colour && !plain.includes(t.colour) ? t.colour : undefined;
    series[id] = { codes, x: codes.map((c) => t.at.get(c)!.x), y: codes.map((c) => t.at.get(c)!.y), ...(colour ? { colour } : {}) };
    traces.push(id);
  }
  return { source: seriesSource(series), unit, panels: panels.map((p) => p.id), traces };
}

/** The More ▾ comparisons with markers: codes on Runs, Up/down, Logs, Pair and (K27c, BL598) Noise, visits on Drift. */
export const MARKER_COMPARE: readonly string[] = ['runs', 'updown', 'logs', 'pair', 'noise', 'drift'];
