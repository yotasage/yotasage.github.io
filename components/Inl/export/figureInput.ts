/**
 * E5a (D83, D92): what draws a figure of the Export tab: its kind and source (E1's `ExportFigure`) resolved against the
 * session, then E2's input builder for the family, never the Analyser's selection, zoom or looks. `figureMake` gives a
 * `make(theme, w, h)` for the look (E3's `lookSource`) or, for the settling chart (no look yet), a plain `build` with
 * K18b's `code` for its Python, TikZ and CSV (BL489); or why it cannot: `gone` (the source is no longer in the session) or `empty` (the chart has nothing
 * for it now). The Sweep's lanes come from the worker first (`SweepRequests`, Preview.tsx), handed in as `lanes`.
 * Plain TypeScript, no React; the part `exportTab`.
 */
import '../../../lib/ui/i18nRegister/inlLater';
import '../../../lib/ui/i18nRegister/inlNotes';
import { noteNumber, seriesSource, type NoteOptions } from '../../../lib/inl/plot/annotate';
import type { ResultsSeries } from '../../../lib/inl/chart/results';
import type { DisplayList } from '../../../lib/plotter/scene/list';
import { settlingBuilt, type SettlingFigureInput } from '../../../lib/inl/export/pyspec/settling';
import { LIGHT_THEME, type ChartTheme } from '../../../lib/inl/chart/theme';
import type { FigureSize } from '../../../lib/inl/export/figures';
import type { ExportSetup } from '../../../lib/plotter/exportPresets';
import type { FigureInput } from '../../../lib/inl/export/pyspec/index';
import { isStackKind, stackPage, STACKS, type StackPart } from '../../../lib/inl/export/stack';
import { PAIR_ID, type ExportFigure } from '../../../lib/inl/exportTab/doc';
import type { TFunc } from '../../../lib/ui/i18n';
import type { AdcShown } from '../adcView';
import { linksOf } from '../links';
import { logName } from '../logLook';
import { laneMetas, sweepInput, type SweepLanes } from '../overviewLanes';
import { traceNames } from '../plotLooks';
import { PAIR_SOURCE, type ResultSource } from '../resultSources';
import type { InlSession } from '../useInlSession';
import { adcChartWords, adcInput } from './inputs/adc';
import { archInput, archView } from './inputs/arch';
import { compareData, compareInput } from './inputs/compare';
import { driftInput, driftView } from './inputs/drift';
import { resultsInput, resultsParts } from './inputs/results';
import { settlingInput, stepsOf } from './inputs/settling';
import { adcMarkersOf, compareMarkersOf, specNoteOptions } from '../noteSpec';

/** What the figures are made of: the session and its sources, and the page's words. */
export interface FigureEnv {
  x: InlSession;
  sources: readonly ResultSource[];
  adc: readonly AdcShown[];
  t: TFunc;
}

/** A figure's own size in units (the Default preset draws it so; others keep its aspect when they give no height). */
export const OWN_SIZE: Readonly<Record<string, FigureSize>> = Object.freeze({
  chart: { width: 760, height: 440 },
  stacked: { width: 315, height: 440 },
  settling: { width: 560, height: 220 },
  /** K19a (BL488): two charts over each other. */
  stack: { width: 760, height: 640 },
});

/** K19a (BL488): a stack's options: the letters (a), (b) and one shared code axis, both on unless set `off`. */
export const stackOn = (options: Readonly<Record<string, unknown>>, key: 'letters' | 'sharex'): boolean => options[key] !== 'off';

export type FigureMake =
  | { look: true; size: FigureSize; make(theme: ChartTheme, width: number, height: number): FigureInput; notes?: NoteOptions }
  | { look: false; size: FigureSize; build(theme: ChartTheme, width: number, height: number): DisplayList; code?(theme: ChartTheme, width: number, height: number): FigureInput };

export type FigureMiss = 'gone' | 'empty';

const RESULTS = new Set(['transfer', 'inl', 'dnl', 'hist']);
const COMPARE = new Set(['runs', 'updown', 'drift', 'noise', 'pair', 'logs']);

/** The DAC source a figure names (the pair by `PAIR_ID`), or undefined. */
export const dacOf = (fig: Pick<ExportFigure, 'source'>, sources: readonly ResultSource[]): ResultSource | undefined =>
  sources.find((s) => (fig.source.id === PAIR_ID ? s.id === PAIR_SOURCE : s.id === fig.source.id));

/** K18b (BL497): the Sweep's From and To (`options.from`, `options.to`) in seconds from the start of its span; to 0 (or
 *  not after from): the span's end; both 0: the whole span (undefined). */
export function sweepRange(options: Readonly<Record<string, unknown>>): { from: number; to: number } | undefined {
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
  const from = num(options.from);
  const to = num(options.to);
  return from || to ? { from, to: to > from ? to : 0 } : undefined;
}

/** K18b (BL497): the settling chart's offsets shown (`options.offsets`, readings from the edge); 0: the chart's own. */
export const settlingOffsets = (options: Readonly<Record<string, unknown>>): number =>
  typeof options.offsets === 'number' && Number.isFinite(options.offsets) && options.offsets > 0 ? Math.round(options.offsets) : 0;

/** E5b: the Sweep's pair lanes a figure shows (`options.lanes`, a comma list of `diff`, `p`, `n`, `cm`; empty: A − B
 *  alone, the lane the Sweep always keeps). */
export const SWEEP_LANES = ['diff', 'p', 'n', 'cm'] as const;
export type SweepLane = (typeof SWEEP_LANES)[number];
export function sweepTraces(options: Readonly<Record<string, unknown>>): Record<SweepLane, boolean> {
  const on = typeof options.lanes === 'string' && options.lanes ? options.lanes.split(',') : ['diff'];
  return { diff: on.includes('diff'), p: on.includes('p'), n: on.includes('n'), cm: on.includes('cm') };
}

/** E5c: the page a figure is drawn on: the look's, or its own size as a Custom setup (the preview and the files);
 *  K19a (BL488): a stack on the look's page is taller (stack.ts `stackPage`). */
export function ownSetup(setup: ExportSetup, fig: Pick<ExportFigure, 'size'> & Partial<Pick<ExportFigure, 'kind'>>): ExportSetup {
  if (fig.size) return { ...setup, preset: 'custom', widthPt: fig.size.widthPt, heightPt: fig.size.heightPt };
  return fig.kind && isStackKind(fig.kind) ? stackPage(setup, STACKS[fig.kind].length) : setup;
}

/** The figure's own size: a pair stacked is narrow, the settling chart wide and low. */
export function ownSize(fig: Pick<ExportFigure, 'kind' | 'options'>): FigureSize {
  if (fig.kind === 'settling') return OWN_SIZE.settling;
  if (isStackKind(fig.kind)) return OWN_SIZE.stack;
  return fig.options.layout === 'stacked' ? OWN_SIZE.stacked : OWN_SIZE.chart;
}

/**
 * E6m: a results chart's markers find their code's point (as noteSources.ts `resultsSource` does for the page, kept here
 * so the part imports no first-load module) and are labelled in the page's words, in the preview and every drawn file.
 */
function resultsNotes(kind: string, s: ResultsSeries, cmp: ResultsSeries | null, colour: string, looks: ExportFigure['looks'], t: TFunc): NoteOptions {
  const col = (id: string) => looks[id]?.colour ?? colour;
  const source =
    kind === 'inl'
      ? seriesSource({ inl: { codes: s.codes, y: s.inl, colour: col('inl') }, compare: cmp ? { codes: cmp.codes, y: cmp.inl, colour: looks.compare?.colour } : null })
      : kind === 'dnl'
        ? seriesSource({ dnl: { codes: s.stepCode, y: s.dnl, colour: col('dnl') } })
        : kind === 'transfer'
          ? seriesSource({ level: { codes: s.codes, y: s.levels, colour: col('level') } })
          : null;
  const unit = kind === 'transfer' ? 'V' : kind === 'hist' ? '' : s.unitLabel ?? 'LSB';
  return { source, unit, placeholder: t('inl.ann.placeholder'), label: (code, v) => t('inl.ann.markerLabel', { code, value: `${noteNumber(v)}${unit ? ` ${unit}` : ''}` }) };
}

/** How to draw `fig` now, or why it cannot be drawn. A Sweep figure needs its `lanes` (null: not asked yet → `empty`). */
export function figureMake(fig: ExportFigure, env: FigureEnv, lanes?: SweepLanes | null): FigureMake | FigureMiss {
  const { x, sources, adc, t } = env;
  const size = ownSize(fig);
  const names = traceNames(t);
  const interval = x.edit.stages.interval;
  // K15 (BL264): the results charts in the Analyser's unit.
  const unit = x.edit.stages.unit;
  const pick = typeof fig.code === 'number' ? fig.code : null;
  const look = (make: (theme: ChartTheme, w: number, h: number) => FigureInput, notes?: NoteOptions): FigureMake => ({ look: true, size, make, ...(notes ? { notes } : {}) });
  switch (fig.source.kind) {
    case 'adc': {
      const a = adc.find((q) => q.id === fig.source.id);
      if (!a) return 'gone';
      const b = adcInput(a, fig.kind === 'adc-trans' ? 'trans' : 'hist', adcChartWords(t, a));
      // K25a (BL433): its code markers, found as the page and the Python and TikZ writers find them.
      return b ? look((th, w, h) => ({ family: 'adc', input: b(th, w, h) }), specNoteOptions(() => adcMarkersOf(b, LIGHT_THEME), t)) : 'empty';
    }
    case 'sweep': {
      if (!x.logs?.logs.length) return 'gone';
      if (!lanes) return 'empty';
      return look((th, w, h) => ({ family: 'sweep', input: sweepInput(lanes, th, w, h, undefined, { traces: {} }, names) }));
    }
    case 'settling': {
      if (!x.logs?.logs.some((l) => l.id === fig.source.id)) return 'gone';
      const b = settlingInput(stepsOf(x, fig.source.id), t);
      if (!b) return 'empty';
      const shown = settlingOffsets(fig.options);
      const trims = { suggested: t('inl.xt.settling.suggested'), used: t('inl.xt.settling.used') };
      const input = (th: ChartTheme, w: number, h: number): SettlingFigureInput => ({ ...b(th, w, h), shown, trims });
      return { look: false, size, build: (th, w, h) => settlingBuilt(input(th, w, h)).list, code: (th, w, h) => ({ family: 'settling', input: input(th, w, h) }) };
    }
    case 'dac':
      break;
  }
  const src = dacOf(fig, sources);
  if (!src) return 'gone';
  if (isStackKind(fig.kind)) {
    // K19a (BL488): the results charts of the stack, each from the same parts (one table, one interval).
    const parts = resultsParts(src, { interval, unit }, t);
    if (!parts) return 'empty';
    const kinds = STACKS[fig.kind];
    const builds = kinds.map((k) => resultsInput(src, k as 'inl', { guides: { half: false, one: false } }, t, parts));
    const shareX = stackOn(fig.options, 'sharex');
    const letters = stackOn(fig.options, 'letters');
    return {
      look: true,
      size,
      make: (th: ChartTheme, w: number, h: number): FigureInput => {
        const stack: StackPart[] = kinds.map((k, i) => ({ id: k, letter: String.fromCharCode(97 + i), share: 1, make: (pw: number, ph: number): FigureInput => ({ family: 'results', input: builds[i](th, pw, ph) }) }));
        return { family: 'stack', input: { kind: fig.kind, theme: th, width: w, height: h, parts: stack, shareX, letters } };
      },
    };
  }
  if (RESULTS.has(fig.kind)) {
    const parts = resultsParts(src, { interval, unit }, t);
    if (!parts) return 'empty';
    const b = resultsInput(src, fig.kind as 'inl', { guides: { half: false, one: false } }, t, parts);
    return { look: true, size, make: (th: ChartTheme, w: number, h: number): FigureInput => ({ family: 'results', input: b(th, w, h) }), notes: resultsNotes(fig.kind, parts.series, parts.compare?.series ?? null, src.colour, fig.looks, t) };
  }
  if (COMPARE.has(fig.kind)) {
    const kind = fig.kind as 'runs';
    const data = compareData(kind, sources, src, x, laneMetas(x), interval, pick, t);
    if (!data) return 'empty';
    const b = compareInput(kind, data, src, { guides: { half: false, one: false }, diffView: false, side: fig.options.layout === 'side' || fig.options.layout === 'stacked', names }, t);
    // K25a (BL433): Runs, Up/down, Logs and Pair take code markers.
    return look((th, w, h) => ({ family: 'compare', input: b(th, w, h) }), specNoteOptions(() => compareMarkersOf(kind, b, LIGHT_THEME), t));
  }
  if (fig.kind === 'bits' || fig.kind === 'allan') {
    const v = archView(fig.kind, src, interval, pick, false, t);
    const b = v && archInput(v, src.colour, { names }, t);
    if (!b) return 'empty';
    return 'bits' in b ? look((th, w, h) => ({ family: 'bits', input: b.bits(th, w, h) })) : look((th, w, h) => ({ family: 'allan', input: b.allan(th, w, h) }));
  }
  if (fig.kind === 'model' || fig.kind === 'aux') {
    const auxId = linksOf(x.edit.links, src.id).auxiliary;
    const auxLog = auxId ? x.logs?.logs.find((l) => l.id === auxId) : undefined;
    const v = driftView(fig.kind, src, interval, pick, auxLog ? logName(x.edit, auxLog) : t('inl.aux.value'), t);
    const b = v && driftInput(v, src.colour, { names }, t);
    if (!b) return 'empty';
    return 'model' in b ? look((th, w, h) => ({ family: 'drift-model', input: b.model(th, w, h) })) : look((th, w, h) => ({ family: 'aux', input: b.aux(th, w, h) }));
  }
  return 'empty';
}
