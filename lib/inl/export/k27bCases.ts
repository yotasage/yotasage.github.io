/**
 * K27b's figures as look cases (lookCases.ts' `LookCase`), for check-py.mjs, check-tex.mjs and the unit tests: BL899,
 * the comparison charts with the ±0.5 and ±1 LSB guides and the typed limit (one number, per code range, a curve) as
 * the Export tab makes them (inputs/guides.ts).
 * Test support only: never imported by the page.
 */
import { presetSetup, type ExportPresetId } from '../../plotter/exportPresets';
import type { ChartTheme } from '../chart/theme';
import type { ExportFigure } from '../exportTab/doc';
import type { FrameInput } from '../plot/frame';
import type { LookFigure } from '../plot/frameLook';
import type { Measure } from '../plot/legend';
import { goldenCases } from '../plot/goldenCases';
import { goldenFixturesB } from '../plot/goldenCasesB';
import type { Limits } from '../limits';
import { figureLayout, figureList, type FigureSize } from './figures';
import { LOOK_VARIANTS, type LookCase, type LookVariant } from './lookCases';
import type { FigureInput } from './pyspec/index';
import { partFirst, partId, partShare, stackPage, type StackInput, type StackPart } from './stack';
import { STACK_SIZE } from './stackCases';
import type { LegendLook } from '../exportTab/doc';
import { lookChart, lookInput, spotOf, withFrame } from '../../../components/Inl/export/look';
import { figureGuides } from '../../../components/Inl/export/inputs/guides';

/** The Default look. */
export const PLAIN: LookVariant = { id: 'plain', look: { ...LOOK_VARIANTS[0].look, palette: 'analyser', grid: 'auto', frame: 'auto', ticks: 'auto', legend: { place: 'auto', columns: 1, frame: true } }, title: '', labels: {} };

export const caseFigure = (kind: string, v: LookVariant = PLAIN): ExportFigure =>
  ({
    id: 'f1', name: v.id, kind, source: { kind: 'dac', id: 'A', name: 'A', sha256: null }, options: {}, code: null,
    view: { panels: {} }, looks: {}, notes: [], title: v.title, labels: v.labels, legend: null, size: null, inBatch: true,
  }) as ExportFigure;

/** A look case of `base` (an E2 input) at `preset`, on the page `setup` makes of the preset's. */
export function caseOf(name: string, golden: string, base: FigureInput, own: FigureSize, v: LookVariant, preset: ExportPresetId, setup = (s: ReturnType<typeof presetSetup>) => s, view?: ExportFigure['view']): LookCase {
  const looked = lookInput(base, { ...caseFigure(golden, v), ...(view ? { view } : {}) }, v.look);
  const lay = figureLayout(setup(presetSetup(preset)), own);
  return {
    name: `${name}@${preset}`, golden, variant: v, preset, lay, fi: looked, extra: { spot: spotOf(withFrame(looked, { width: lay.widthU, height: lay.heightU })) },
    draw(theme?: ChartTheme | null, measure?: Measure) {
      let fig: LookFigure | null = null;
      const src = {
        size: own,
        build: (th: ChartTheme, s: FigureSize) => (fig = lookChart(theme ? withFrame(looked, { theme: th } as FrameInput) : looked, s.width, s.height, measure)).list,
      };
      const list = figureList(src, theme ?? (looked.input as { theme: ChartTheme }).theme, lay);
      return { fig: fig as unknown as LookFigure, list };
    },
  };
}

const NO: Limits = { inl: null, dnl: null };
/** The limits of the cases: a number, per code range (with a hole without a limit) and a curve. */
export const CASE_LIMITS: Readonly<Record<'number' | 'range' | 'curve', Limits>> = {
  number: { ...NO, inl: 0.3 },
  range: { ...NO, inlForm: { rows: [{ from: 0, to: 20, v: 0.25 }, { from: 32, to: 63, v: 0.4 }] } },
  curve: { ...NO, inlForm: { curve: true, rows: [{ from: 0, to: 0, v: 0.2 }, { from: 32, to: 32, v: 0.5 }, { from: 63, to: 63, v: 0.2 }] } },
} as Readonly<Record<'number' | 'range' | 'curve', Limits>>;
const WORDS: Record<string, string> = { 'inl.lim.legend': 'Limit {what}', 'inl.lim.perRange': 'per code range ({u})', 'inl.lim.asCurve': 'as a curve ({u})' };
export const caseWords = (k: string, v?: Record<string, unknown>): string => (WORDS[k] ?? k).replace(/\{(\w+)\}/g, (m, n: string) => (v && n in v ? String(v[n]) : m));

let guide: LookCase[] | null = null;
/** BL899: the guides on Runs, Up/down, Logs and the pair overlaid and side by side. */
export function guideCases(): LookCase[] {
  if (guide) return guide;
  const table = goldenFixturesB().O.p.res.table;
  const of = (golden: string, options: Record<string, string>, limits: Limits): [FigureInput, FigureSize] => {
    const g = goldenCases().find((q) => q.name === golden);
    if (!g?.input) throw new Error(`golden ${golden} missing`);
    const { guides, names } = figureGuides(options, limits, table, caseWords as never);
    const fi = withFrame(g.input(), { pick: null, hover: null, guides, names } as FrameInput);
    const s = fi.input as FigureSize;
    return [fi, { width: s.width, height: s.height }];
  };
  const on = { half: 'on', one: 'on', limit: 'on' };
  const all: ReadonlyArray<[string, string, Record<string, string>, Limits, LookVariant, ExportPresetId]> = [
    ['k27b-runs-guides', 'compare-runs-overlay', on, CASE_LIMITS.number, PLAIN, 'ieee-single'],
    ['k27b-runs-range', 'compare-runs-overlay', { limit: 'on' }, CASE_LIMITS.range, PLAIN, 'screen'],
    ['k27b-updown-curve', 'compare-updown-both', { half: 'on', limit: 'on' }, CASE_LIMITS.curve, PLAIN, 'ieee-single'],
    ['k27b-logs-range', 'compare-logs-three', { limit: 'on' }, CASE_LIMITS.range, LOOK_VARIANTS[0], 'thesis-a4'],
    ['k27b-pair-range', 'compare-pair-over', { one: 'on', limit: 'on' }, CASE_LIMITS.range, PLAIN, 'ieee-double'],
    ['k27b-pairside-range', 'compare-pair-side', on, CASE_LIMITS.range, PLAIN, 'ieee-double'],
  ];
  return (guide = all.map(([name, golden, options, limits, v, preset]) => {
    const [fi, own] = of(golden, options, limits);
    return caseOf(name, golden, fi, own, v, preset);
  }));
}

/** A stack's own size as the Export tab's (figureInput.ts `stackSize`). */
const sizeOf = (charts: number): FigureSize => ({ width: STACK_SIZE.width, height: STACK_SIZE.height + 200 * Math.max(0, charts - 2) });
/** Golden chart `name` as a part of a stack, `over` its input. */
export function goldenPart(name: string, kind: string, i: number, id = partId(kind), over: object = {}, title?: string): StackPart {
  const g = goldenCases().find((q) => q.name === name);
  if (!g?.input) throw new Error(`golden ${name} missing`);
  const fi = g.input();
  const first = partFirst(kind);
  return { id, letter: 'abc'[i], share: partShare(kind), ...(first ? { first } : {}), ...(title ? { name: title } : {}), make: (w, h) => withFrame(fi, { width: w, height: h, pick: null, hover: null, ...over } as FrameInput) };
}
/** A stack of `parts` as the Export tab makes it. */
export function stackOf(kind: string, parts: StackPart[], shareX = true, own = false): FigureInput {
  const s = sizeOf(parts.reduce((a, p) => a + p.share, 0));
  const theme = (parts[0].make(10, 10).input as { theme: ChartTheme }).theme;
  return { family: 'stack', input: { kind, theme, ...s, parts, shareX, letters: true, ...(own ? { own: true } : {}) } };
}
const INL_BARE = { guides: { half: false, one: false }, poly: undefined, compare: undefined, carries: undefined };

/** The composed figures of BL893 by name (`own`: combined from the list). */
export function composedInputs(): Record<string, FigureInput> {
  const table = goldenFixturesB().O.p.res.table;
  const range = figureGuides({ limit: 'on' }, CASE_LIMITS.range, table, caseWords as never);
  return {
    transferinl: stackOf('transfer-inl', [goldenPart('transfer-owner', 'transfer', 0), goldenPart('inl-owner-all', 'inl', 1, 'inl', INL_BARE)]),
    runsupdown: stackOf('runs-updown', [goldenPart('compare-runs-overlay', 'runs', 0), goldenPart('compare-updown-both', 'updown', 1)]),
    runsupdownlimit: stackOf('runs-updown', [goldenPart('compare-runs-overlay', 'runs', 0, 'runs', range), goldenPart('compare-updown-both', 'updown', 1, 'updown', range)]),
    adchisttrans: stackOf('adc-hist-trans', [goldenPart(ADC_HIST, 'adc-hist', 0), goldenPart(ADC_TRANS, 'adc-trans', 1)]),
    // Two INLs of two sources: the same names, so the lower one's carry its letter; each chart named after its source.
    inlinl: stackOf('combined', [goldenPart('inl-owner-all', 'inl', 0, 'a', INL_BARE, 'A'), goldenPart('inl-owner-all', 'inl', 1, 'b', { ...INL_BARE, colour: '#D55E00' }, 'B')], true, true),
    // INL over the noise (volts): not on one axis.
    inlallan: stackOf('combined', [goldenPart('inl-owner-all', 'inl', 0, 'a', INL_BARE), goldenPart('allan-mid', 'allan', 1, 'b')], false, true),
  };
}
const ADC_HIST = goldenCases().find((g) => g.kind === 'adc-hist')!.name;
const ADC_TRANS = goldenCases().find((g) => g.kind === 'adc-trans')!.name;

const placed = (place: LegendLook['place']): LookVariant => ({ ...PLAIN, look: { ...PLAIN.look, legend: { place, columns: 1, frame: true } } });

let stacks: LookCase[] | null = null;
/** BL893: the composed and combined figures, and a stack's legend in a place the visitor chose. */
export function composedCases(): LookCase[] {
  if (stacks) return stacks;
  const all = composedInputs();
  const list: ReadonlyArray<[string, LookVariant, ExportPresetId]> = [
    ['transferinl', PLAIN, 'ieee-single'], ['transferinl', PLAIN, 'screen'],
    ['runsupdown', PLAIN, 'ieee-single'], ['runsupdown', PLAIN, 'screen'], ['runsupdownlimit', LOOK_VARIANTS[0], 'thesis-a4'],
    ['adchisttrans', PLAIN, 'ieee-single'], ['adchisttrans', PLAIN, 'screen'],
    ['inlinl', PLAIN, 'ieee-single'], ['inlinl', PLAIN, 'screen'], ['inlallan', PLAIN, 'ieee-single'],
    ['transferinl-bl', placed('bl'), 'ieee-double'], ['transferinl-free', placed({ fx: 1, fy: 0.95 }), 'ieee-single'],
  ];
  return (stacks = list.map(([id, v, preset]) => {
    const fi = all[id.replace(/-.*/, '')];
    const inp = fi.input as StackInput;
    const n = inp.parts.reduce((a, p) => a + p.share, 0);
    return caseOf(`k27b-${id}`, inp.kind, fi, sizeOf(n), v, preset, (s) => stackPage(s, n));
  }));
}

/** Every case of the step. */
export const k27bCases = (): LookCase[] => [...guideCases(), ...composedCases()];
