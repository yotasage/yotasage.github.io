/**
 * K19a (BL488): the stacked figures' cases: the owner-like INL (`inl-owner-all`) over its DNL (`dnl-owner-carries`) as
 * (a) and (b) on one code axis, at IEEE one and two columns and the thesis page, in the plain look, the publication
 * look and with the letters and the shared axis off; K26b (BL597): the pair's Drift model over P's and N's (`model-pn`,
 * the golden `driftfit-model` in three colours and scales, each on its own clock) at IEEE one column and the thesis
 * page. Shaped as lookCases.ts' `LookCase`, so check-py.mjs and
 * check-tex.mjs run them as look cases (matplotlib's JSON, the drawn sheet beside it) and stack.test.ts checks them.
 * Test support only: never imported by the page.
 */
import { presetSetup, type ExportPresetId } from '../../plotter/exportPresets';
import type { DisplayList } from '../../plotter/scene/list';
import type { ChartTheme } from '../chart/theme';
import type { DriftModelInput } from '../chart/driftfit';
import type { ExportFigure } from '../exportTab/doc';
import type { FrameInput } from '../plot/frame';
import type { LookFigure } from '../plot/frameLook';
import type { Measure } from '../plot/legend';
import { goldenCases } from '../plot/goldenCases';
import { figureLayout, figureList } from './figures';
import { LOOK_VARIANTS, type LookCase, type LookVariant } from './lookCases';
import type { FigureInput } from './pyspec/index';
import { stackPage, type StackInput, type StackPart } from './stack';
import { lookChart, lookInput, spotOf, withFrame } from '../../../components/Inl/export/look';

/** The stack's own size (figureInput.ts `OWN_SIZE.stack`). */
export const STACK_SIZE = { width: 760, height: 640 } as const;
/** K26b: three charts (figureInput.ts `stackSize(3)`). */
export const STACK3_SIZE = { width: 760, height: 840 } as const;

const PLAIN: LookVariant = { id: 'plain', look: { ...LOOK_VARIANTS[0].look, palette: 'analyser', grid: 'auto', frame: 'auto', ticks: 'auto', legend: { place: 'auto', columns: 1, frame: true } }, title: '', labels: {} };

/** The variants: [name, look, shared x, letters, preset, the charts with every guide, fit and comparison]. */
const VARIANTS: ReadonlyArray<[string, LookVariant, boolean, boolean, ExportPresetId, boolean]> = [
  ['plain', PLAIN, true, true, 'ieee-single', false],
  ['plain', PLAIN, true, true, 'ieee-double', false],
  ['pub', { ...LOOK_VARIANTS[0], labels: { 'inl.y': 'INL / LSB', 'dnl.y': 'DNL / LSB', 'dnl.x': 'Input code' } }, true, true, 'thesis-a4', true],
  ['below', LOOK_VARIANTS[2], true, true, 'ieee-single', true],
  ['apart', PLAIN, false, false, 'ieee-single', false],
];

/** What the Export tab's figure has (figureInput.ts): no guides, fits or comparison. */
const BARE = { guides: { half: false, one: false }, poly: undefined, compare: undefined, carries: undefined };

/** The two charts as parts of a stack (the golden inputs without pick and hover, at a part's size); not `rich`: as the
 *  Export tab makes them, without guides, fits, comparison and carries. */
export function ownerParts(rich = true): StackPart[] {
  const g = goldenCases();
  const inl = g.find((c) => c.name === 'inl-owner-all');
  const dnl = g.find((c) => c.name === 'dnl-owner-carries');
  if (!inl?.input || !dnl?.input) throw new Error('golden INL or DNL missing');
  const part = (id: string, letter: string, fi: FigureInput): StackPart => ({ id, letter, share: 1, make: (w, h) => withFrame(fi, { width: w, height: h, pick: null, hover: null, ...(rich ? {} : BARE) } as FrameInput) });
  return [part('inl', 'a', inl.input()), part('dnl', 'b', dnl.input())];
}

/** K26b (BL597): the pair's drift model and P's and N's as three parts: the golden drift model, P's offset 1.5 times and
 *  its gain 0.8 times on a clock a fifth longer, N's offset −0.7 times, each in its own colour and named. */
export function driftPnParts(): StackPart[] {
  const g = goldenCases().find((c) => c.name === 'driftfit-model');
  if (!g?.input) throw new Error('golden drift model missing');
  const base = g.input().input as DriftModelInput;
  const d = base.data;
  const scaled = (o: number, gk: number, tk: number) => ({ ...d, tH: d.tH.map((v) => v * tk), o: d.o.map((v) => v * o), oBar: d.oBar.map((v) => v * Math.abs(o)), g: d.g.map((v) => v * gk), gBar: d.gBar.map((v) => v * Math.abs(gk)), tRefH: d.tRefH * tk, runs: d.runs.map((r) => ({ ...r, fromH: r.fromH * tk, toH: r.toH * tk })) });
  const part = (id: string, letter: string, name: string, colour: string, data: DriftModelInput['data']): StackPart => ({
    id, letter, share: 1, name,
    make: (w, h) => withFrame({ family: 'drift-model', input: { ...base, colour, data } }, { width: w, height: h, hover: null } as FrameInput),
  });
  return [part('model', 'a', 'A − B', '#009E73', d), part('p', 'b', 'A', '#0072B2', scaled(1.5, 0.8, 1.2)), part('n', 'c', 'B', '#E69F00', scaled(-0.7, 1, 1))];
}

/** K26b: the stack input of the pair's drift model with P's and N's. */
export function driftPnStack(letters = true, theme?: ChartTheme): FigureInput {
  const parts = driftPnParts();
  const th = theme ?? (parts[0].make(10, 10).input as { theme: ChartTheme }).theme;
  return { family: 'stack', input: { kind: 'model-pn', theme: th, width: STACK3_SIZE.width, height: STACK3_SIZE.height, parts, shareX: false, letters } as StackInput };
}

/** The stack input of the owner's INL over DNL. */
export function ownerStack(shareX = true, letters = true, theme?: ChartTheme, rich = true): FigureInput {
  const parts = ownerParts(rich);
  const th = theme ?? (parts[0].make(10, 10).input as { theme: ChartTheme }).theme;
  const input: StackInput = { kind: 'inl-dnl', theme: th, width: STACK_SIZE.width, height: STACK_SIZE.height, parts, shareX, letters };
  return { family: 'stack', input };
}

const figureOf = (v: LookVariant, kind = 'inl-dnl'): ExportFigure =>
  ({
    id: 'f1', name: v.id, kind, source: { kind: 'dac', id: 'A', name: 'A', sha256: null }, options: {}, code: null,
    view: { panels: {} }, looks: {}, notes: [], title: v.title, labels: v.labels, legend: null, size: null, inBatch: true,
  }) as ExportFigure;

let cached: LookCase[] | null = null;

/** K26b (BL597): the drift-model stacks' variants: [name, look, letters, preset]. */
const PN_VARIANTS: ReadonlyArray<[string, LookVariant, boolean, ExportPresetId]> = [
  ['driftpn', PLAIN, true, 'ieee-single'],
  ['driftpn-pub', LOOK_VARIANTS[0], true, 'thesis-a4'],
  ['driftpn-bare', PLAIN, false, 'ieee-double'],
];

/** The stacked cases (`stack-<variant>@<preset>`; K26b: `stack-driftpn…`, three parts). */
export function stackCases(): LookCase[] {
  if (cached) return cached;
  const all: ReadonlyArray<[string, LookVariant, boolean, boolean, ExportPresetId, boolean, boolean]> = [
    ...VARIANTS.map(([id, v, sx, l, p, r]) => [id, v, sx, l, p, r, false] as [string, LookVariant, boolean, boolean, ExportPresetId, boolean, boolean]),
    ...PN_VARIANTS.map(([id, v, l, p]) => [id, v, false, l, p, false, true] as [string, LookVariant, boolean, boolean, ExportPresetId, boolean, boolean]),
  ];
  cached = all.map(([id, v, shareX, letters, preset, rich, pn]) => {
    const size = pn ? STACK3_SIZE : STACK_SIZE;
    let fi = lookInput(pn ? driftPnStack(letters) : ownerStack(shareX, letters, undefined, rich), figureOf(v, pn ? 'model-pn' : 'inl-dnl'), v.look);
    if (v.extra) fi = withFrame(fi, v.extra);
    const lay = figureLayout(stackPage(presetSetup(preset), pn ? 3 : 2), size);
    const looked = fi;
    return {
      name: `stack-${id}@${preset}`, golden: pn ? 'model-pn' : 'inl-dnl', variant: v, preset, lay, fi, extra: { spot: spotOf(withFrame(fi, { width: lay.widthU, height: lay.heightU })) },
      draw(theme?: ChartTheme | null, measure?: Measure) {
        let fig: LookFigure | null = null;
        const src = {
          size,
          build: (th: ChartTheme, s: { width: number; height: number }) => {
            const f = theme ? withFrame(looked, { theme: th } as FrameInput) : looked;
            fig = lookChart(f, s.width, s.height, measure);
            return fig.list;
          },
        };
        const list: DisplayList = figureList(src, theme ?? (looked.input as { theme: ChartTheme }).theme, lay);
        return { fig: fig as unknown as LookFigure, list };
      },
    };
  });
  return cached;
}
