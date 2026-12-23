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
import { isStackKind, onCodes, partFirst, partId, partShare, stackCharts, stackPage, STACKS, type StackPart } from '../../../lib/inl/export/stack';
import { theoryFigSize, theoryIdOf, theoryPage } from '../../../lib/inl/export/theoryDraw';
import { PAIR_ID, type ExportFigure, type LookFields } from '../../../lib/inl/exportTab/doc';
import { PART_IDS, type FigurePart } from '../../../lib/inl/exportTab/parts';
import { catalogKind } from '../../../lib/inl/exportTab/catalog';
import { limitsOf, type ArchEdit } from '../stageEdit';
import type { TFunc } from '../../../lib/ui/i18n';
import type { AdcShown } from '../adcView';
import { linksOf } from '../links';
import { logName, shownPair } from '../logLook';
import { laneMetas, sweepInput, type SweepLanes } from '../overviewLanes';
import { traceNames } from '../plotLooks';
import { PAIR_SOURCE, type ResultSource } from '../resultSources';
import type { InlSession } from '../useInlSession';
import { adcChartWords, adcInput } from './inputs/adc';
import { archInput, archView } from './inputs/arch';
import { compareData, compareInput } from './inputs/compare';
import { driftInput, driftView } from './inputs/drift';
import { figureGuides } from './inputs/guides';
import { resultsInput, resultsParts } from './inputs/results';
import { settlingInput, stepsOf, timeOf } from './inputs/settling';
import { adcMarkersOf, compareMarkersOf, moreMarkersOf, specNoteOptions } from '../noteSpec';
import { theoryLookOf, theoryMake } from './theory';
import { panelXValue, type ChartPanel } from '../../../lib/inl/plot/frame';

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
  /** K19a (BL488): two charts over each other (K26b: 200 units more for each chart after the second). */
  stack: { width: 760, height: 640 },
});

/** K26b (BL597): a stack of `n` charts at its own size. */
export const stackSize = (n: number): FigureSize => ({ width: OWN_SIZE.stack.width, height: OWN_SIZE.stack.height + 200 * Math.max(0, n - 2) });

/** K19a (BL488): a stack's options: the letters (a), (b) and one shared code axis, both on unless set `off`. */
export const stackOn = (options: Readonly<Record<string, unknown>>, key: 'letters' | 'sharex'): boolean => options[key] !== 'off';

export type FigureMake =
  | { look: true; size: FigureSize; make(theme: ChartTheme, width: number, height: number): FigureInput; notes?: NoteOptions }
  | {
      look: false;
      size: FigureSize;
      build(theme: ChartTheme, width: number, height: number): DisplayList;
      code?(theme: ChartTheme, width: number, height: number): FigureInput;
      /** K26b (BL596): the Python and TikZ written from the drawn list's shapes (the theory's figures; no CSV). */
      shapes?: boolean;
      /** K27b (BL703): the panels its notes go on at a size (the theory's figures). */
      panels?(width: number, height: number): ChartPanel[];
    };

export type FigureMiss = 'gone' | 'empty';

/** K26b (BL592): K7p's chart choices as figure options (`on`/`off`), each the Analyser's Show ▾ flag of `ArchEdit`:
 *  the weighted polynomial on INL, the 95 % bounds on Averaging, Up/down's bars and offset, the pair's Noise as its
 *  differential and common mode and the batch-means ratio. */
export const ARCH_OPTIONS: Readonly<Record<string, keyof ArchEdit>> = Object.freeze({ wpoly: 'wpoly', ci: 'allanCi', udBars: 'udBars', keepOffset: 'keepOffset', pairNoise: 'pairNoise', ratio: 'ratio' });

/** K26b (BL592): the options of `kind` the Analyser's Show ▾ has on (`StageEdit.arch`), for Add the chart shown, the
 *  session script and the longer report. */
export function archOptions(kind: string, arch: ArchEdit | undefined): Record<string, 'on'> {
  const out: Record<string, 'on'> = {};
  for (const o of catalogKind(kind)?.options ?? []) {
    const flag = ARCH_OPTIONS[o.key];
    if (flag && arch?.[flag]) out[o.key] = 'on';
  }
  return out;
}
const optOn = (fig: Pick<ExportFigure, 'options'>, key: string): boolean => fig.options[key] === 'on';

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
 *  K19a (BL488): a stack on the look's page is taller (stack.ts `stackPage`); K19c (BL478, folded in by K26b): a
 *  theory figure's page as high as its panels need at the page's width (theoryDraw.ts `theoryPage`). */
export function ownSetup(setup: ExportSetup, fig: Pick<ExportFigure, 'size'> & Partial<Pick<ExportFigure, 'kind' | 'title' | 'parts' | 'legend'>>, look?: LookFields): ExportSetup {
  if (fig.size) return { ...setup, preset: 'custom', widthPt: fig.size.widthPt, heightPt: fig.size.heightPt };
  const th = fig.kind ? theoryIdOf(fig.kind) : null;
  if (th) return theoryPage(setup, th, !!fig.title?.trim(), theoryLookOf(fig, look));
  return fig.kind && isStackKind(fig.kind) ? stackPage(setup, stackCharts(fig)) : setup;
}

/** The figure's own size: a pair stacked is narrow, the settling chart wide and low, a theory figure's panels side by
 *  side (K19c). */
export function ownSize(fig: Pick<ExportFigure, 'kind' | 'options'> & Partial<Pick<ExportFigure, 'title' | 'parts' | 'legend'>>, look?: LookFields): FigureSize {
  if (fig.kind === 'settling') return OWN_SIZE.settling;
  const th = theoryFigSize({ kind: fig.kind, title: fig.title }, theoryLookOf(fig, look));
  if (th) return th;
  if (isStackKind(fig.kind)) return stackSize(stackCharts(fig));
  return fig.options.layout === 'stacked' ? OWN_SIZE.stacked : OWN_SIZE.chart;
}

/**
 * E6m: a results chart's markers find their code's point (as noteSources.ts `resultsSource` does for the page, kept here
 * so the part imports no first-load module) and are labelled in the page's words, in the preview and every drawn file.
 */
function resultsNotes(kind: string, s: ResultsSeries, cmp: ResultsSeries | null, colour: string, looks: ExportFigure['looks'], t: TFunc, ratio = false): NoteOptions {
  const col = (id: string) => looks[id]?.colour ?? colour;
  const source =
    kind === 'inl'
      ? seriesSource({ inl: { codes: s.codes, y: s.inl, colour: col('inl') }, compare: cmp ? { codes: cmp.codes, y: cmp.inl, colour: looks.compare?.colour } : null })
      : kind === 'dnl'
        ? seriesSource({ dnl: { codes: s.stepCode, y: s.dnl, colour: col('dnl') } })
        : kind === 'transfer'
          ? seriesSource({ level: { codes: s.codes, y: s.levels, colour: col('level') } })
          : null;
  const own = kind === 'transfer' ? 'V' : kind === 'hist' ? '' : s.unitLabel ?? 'LSB';
  const unit = ratio && own.endsWith('V') ? `${own}/V` : own;
  return { source, unit, placeholder: t('inl.ann.placeholder'), label: (code, v) => t('inl.ann.markerLabel', { code, value: `${noteNumber(v)}${unit ? ` ${unit}` : ''}` }) };
}

/** How to draw `fig` now, or why it cannot be drawn. A Sweep figure needs its `lanes` (null: not asked yet → `empty`);
 *  a settling figure of one step its profile (inputs/settling.ts `settlingLoad`), a theory figure its data loaded first (theory.ts `theoryLoad`) and, K26b (BL596), the look it is drawn in. */
export function figureMake(fig: ExportFigure, env: FigureEnv, lanes?: SweepLanes | null, lookFields?: LookFields): FigureMake | FigureMiss {
  const { x, sources, adc, t } = env;
  if (fig.source.kind === 'theory') return theoryMake(fig, t, lookFields);
  // K27b (BL593): two figures of the list as one, and the composed charts of more than one family.
  if (fig.parts) return composed(fig, fig.parts, env, true);
  if (fig.kind === 'runs-updown' || fig.kind === 'adc-hist-trans') return composed(fig, STACKS[fig.kind].map((kind) => ({ kind, source: fig.source, options: fig.options, code: null })), env, false);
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
      const b = settlingInput(stepsOf(x, fig.source.id), t, fig.options, timeOf(x, fig.source.id));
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
  if (fig.kind === 'model-pn') return driftPn(fig, env, src, size);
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
    const parts = resultsParts(src, { interval, unit, ...(fig.kind === 'inl' && optOn(fig, 'wpoly') ? { wpoly: true } : {}) }, t);
    if (!parts) return 'empty';
    const b = resultsInput(src, fig.kind as 'inl', { guides: { half: false, one: false } }, t, parts);
    return { look: true, size, make: (th: ChartTheme, w: number, h: number): FigureInput => ({ family: 'results', input: b(th, w, h) }), notes: resultsNotes(fig.kind, parts.series, parts.compare?.series ?? null, src.colour, fig.looks, t, !!src.unit) };
  }
  if (COMPARE.has(fig.kind)) {
    const kind = fig.kind as 'runs';
    const dopt = { udBars: optOn(fig, 'udBars'), keepOffset: optOn(fig, 'keepOffset'), pairNoise: optOn(fig, 'pairNoise') && src.id === PAIR_SOURCE, ratio: optOn(fig, 'ratio') };
    const data = compareData(kind, sources, src, x, laneMetas(x), interval, pick, t, dopt);
    if (!data) return 'empty';
    // K27b (BL599): the guides and the typed limit when the figure asks for them, a limit per code range named so.
    const g = figureGuides(fig.options, limitsOf(x.edit.stages), src.table, t);
    const b = compareInput(kind, data, src, { guides: g.guides, diffView: false, side: fig.options.layout === 'side' || fig.options.layout === 'stacked', names: { ...names, ...g.names } }, t);
    // K25a (BL433), K27c (BL598): their markers (Drift's on a visit).
    return look((th, w, h) => ({ family: 'compare', input: b(th, w, h) }), specNoteOptions(() => compareMarkersOf(kind, b, LIGHT_THEME), t));
  }
  if (fig.kind === 'bits' || fig.kind === 'allan') {
    const v = archView(fig.kind, src, interval, pick, false, t, fig.kind === 'allan' && optOn(fig, 'ci') ? { others: false, strip: false, ci: true } : undefined);
    const b = v && archInput(v, src.colour, { names }, t);
    if (!b) return 'empty';
    const notes = specNoteOptions(() => moreMarkersOf(b, LIGHT_THEME), t);
    return 'bits' in b ? look((th, w, h) => ({ family: 'bits', input: b.bits(th, w, h) }), notes) : look((th, w, h) => ({ family: 'allan', input: b.allan(th, w, h) }), notes);
  }
  if (fig.kind === 'model' || fig.kind === 'aux') {
    const auxId = linksOf(x.edit.links, src.id).auxiliary;
    const auxLog = auxId ? x.logs?.logs.find((l) => l.id === auxId) : undefined;
    const v = driftView(fig.kind, src, interval, pick, auxLog ? logName(x.edit, auxLog) : t('inl.aux.value'), t);
    const b = v && driftInput(v, src.colour, { names }, t);
    if (!b) return 'empty';
    const notes = specNoteOptions(() => moreMarkersOf(b, LIGHT_THEME), t);
    return 'model' in b ? look((th, w, h) => ({ family: 'drift-model', input: b.model(th, w, h) }), notes) : look((th, w, h) => ({ family: 'aux', input: b.aux(th, w, h) }), notes);
  }
  return 'empty';
}

/**
 * K26b (BL597): the pair's Drift model with P's and N's beside it (the Analyser's Show ▾ "P and N beside", DriftBox.tsx)
 * as one figure: three drift-model charts over each other as (a), (b), (c), each named after its source and on its own
 * log's clock (stack.ts, no shared x), each in its source's colour. `empty` without the three models.
 */
function driftPn(fig: ExportFigure, env: FigureEnv, src: ResultSource, size: FigureSize): FigureMake | FigureMiss {
  const { x, sources, t } = env;
  const sp = src.id === PAIR_SOURCE ? shownPair(x) : null;
  const ps = sp && sources.find((s) => s.id === sp.p.id);
  const ns = sp && sources.find((s) => s.id === sp.n.id);
  if (!ps || !ns) return 'empty';
  const names = traceNames(t);
  const interval = x.edit.stages.interval;
  const srcs = [src, ps, ns] as const;
  const builds: ((th: ChartTheme, w: number, h: number) => FigureInput)[] = [];
  for (const s of srcs) {
    const v = driftView('model', s, interval, null, '', t);
    const b = v && driftInput(v, s.colour, { names }, t);
    if (!b || !('model' in b)) return 'empty';
    builds.push((th, w, h) => ({ family: 'drift-model', input: b.model(th, w, h) }));
  }
  const ids = STACKS[fig.kind];
  const letters = stackOn(fig.options, 'letters');
  return {
    look: true,
    size,
    make: (th: ChartTheme, w: number, h: number): FigureInput => {
      const parts: StackPart[] = ids.map((id, i) => ({ id, letter: String.fromCharCode(97 + i), share: 1, name: srcs[i].name, make: (pw: number, ph: number) => builds[i](th, pw, ph) }));
      return { family: 'stack', input: { kind: fig.kind, theme: th, width: w, height: h, parts, shareX: false, letters } };
    },
  };
}

/**
 * K27b (BL593): `parts` over each other as (a), (b): each chart made as its own figure would be (overlaid: a pair side
 * by side is three plots of its own), on one x axis where both are drawn against the code. `own`: combined from the
 * list, every trace and panel by its part's id (`a`, `b`), the parts of two sources named after them. A marker finds
 * its code on its own part's chart. A part that cannot be drawn makes the whole say why.
 */
function composed(fig: ExportFigure, parts: readonly FigurePart[], env: FigureEnv, own: boolean): FigureMake | FigureMiss {
  const ids = parts.map((p, i) => (own ? PART_IDS[i] : partId(p.kind)));
  const subs: Extract<FigureMake, { look: true }>[] = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    const pre = `${ids[i]}:`;
    const looks = own ? Object.fromEntries(Object.entries(fig.looks).filter(([id]) => id.startsWith(pre)).map(([id, l]) => [id.slice(pre.length), l])) : fig.looks;
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { parts: _parts, ...rest } = fig;
    const made = figureMake({ ...rest, ...p, options: { ...p.options, layout: 'overlay' }, looks }, env);
    if (typeof made === 'string') return made;
    if (!('make' in made)) return 'empty';
    subs.push(made);
  }
  const shareX = stackOn(fig.options, 'sharex') && parts.every((p) => onCodes(p.kind));
  const letters = stackOn(fig.options, 'letters');
  const apart = own && parts.some((p) => p.source.kind !== parts[0].source.kind || p.source.id !== parts[0].source.id);
  const make = (th: ChartTheme, w: number, h: number): FigureInput => {
    const stack = subs.map((q, i): StackPart => {
      const first = partFirst(parts[i].kind);
      return { id: ids[i], letter: String.fromCharCode(97 + i), share: partShare(parts[i].kind), ...(apart ? { name: parts[i].source.name } : {}), ...(first ? { first } : {}), make: (pw, ph) => q.make(th, pw, ph) };
    });
    return { family: 'stack', input: { kind: fig.kind, theme: th, width: w, height: h, parts: stack, shareX, letters, ...(own ? { own: true } : {}) } };
  };
  const sources = subs.map((q) => q.notes?.source ?? null);
  // A trace's part and its own id there (a composed chart's traces keep their ids: the first part that knows it).
  const find = <T>(trace: string, ask: (s: NonNullable<NoteOptions['source']>, id: string, o: NoteOptions) => T | null): T | null => {
    for (let i = 0; i < sources.length; i++) {
      const s = sources[i];
      const pre = `${ids[i]}:`;
      if (!s || (own && !trace.startsWith(pre))) continue;
      const r = ask(s, trace.startsWith(pre) ? trace.slice(pre.length) : trace, subs[i].notes!);
      if (r !== null) return r;
    }
    return null;
  };
  const base = subs.find((q) => q.notes)?.notes;
  const units = new Set(subs.filter((q) => q.notes?.source).map((q) => q.notes?.unit ?? ''));
  const unit = units.size === 1 ? [...units][0] : '';
  const notes: NoteOptions = {
    source: {
      at: (trace, code, p) => find(trace, (s, id) => s.at(id, code, p)),
      nearest: (trace, x) => find(trace, (s, id) => s.nearest(id, x)),
      ...(subs.some((q) => q.notes?.keyed) ? { closest: (trace, p, px, py) => find(trace, (s, id) => (s.closest ? s.closest(id, p, px, py) : s.nearest(id, panelXValue(p, px)))) } : {}),
    },
    unit,
    placeholder: base?.placeholder ?? env.t('inl.ann.placeholder'),
    // K27c (BL598): a part whose keys are not codes words its markers itself.
    label: (code, v, trace, x) => find(trace, (_s, id, o) => (o.keyed ? o.label?.(code, v, id, x) ?? null : null)) ?? env.t('inl.ann.markerLabel', { code, value: `${noteNumber(v)}${unit ? ` ${unit}` : ''}` }),
  };
  return { look: true, size: ownSize(fig), make, notes };
}
