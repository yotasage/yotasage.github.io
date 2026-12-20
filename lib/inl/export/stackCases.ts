/**
 * K19a (BL488): the stacked figures' cases: the owner-like INL (`inl-owner-all`) over its DNL (`dnl-owner-carries`) as
 * (a) and (b) on one code axis, at IEEE one and two columns and the thesis page, in the plain look, the publication
 * look and with the letters and the shared axis off. Shaped as lookCases.ts' `LookCase`, so check-py.mjs and
 * check-tex.mjs run them as look cases (matplotlib's JSON, the drawn sheet beside it) and stack.test.ts checks them.
 * Test support only: never imported by the page.
 */
import { presetSetup, type ExportPresetId } from '../../plotter/exportPresets';
import type { DisplayList } from '../../plotter/scene/list';
import type { ChartTheme } from '../chart/theme';
import type { ExportFigure } from '../exportTab/doc';
import type { FrameInput } from '../plot/frame';
import type { LookFigure } from '../plot/frameLook';
import type { Measure } from '../plot/legend';
import { goldenCases } from '../plot/goldenCases';
import { figureLayout, figureList } from './figures';
import { LOOK_VARIANTS, type LookCase, type LookVariant } from './lookCases';
import type { FigureInput } from './pyspec/index';
import { stackPage, type StackInput, type StackPart } from './stack';
import { lookChart, lookInput, withFrame } from '../../../components/Inl/export/look';

/** The stack's own size (figureInput.ts `OWN_SIZE.stack`). */
export const STACK_SIZE = { width: 760, height: 640 } as const;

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

/** The stack input of the owner's INL over DNL. */
export function ownerStack(shareX = true, letters = true, theme?: ChartTheme, rich = true): FigureInput {
  const parts = ownerParts(rich);
  const th = theme ?? (parts[0].make(10, 10).input as { theme: ChartTheme }).theme;
  const input: StackInput = { kind: 'inl-dnl', theme: th, width: STACK_SIZE.width, height: STACK_SIZE.height, parts, shareX, letters };
  return { family: 'stack', input };
}

const figureOf = (v: LookVariant): ExportFigure =>
  ({
    id: 'f1', name: v.id, kind: 'inl-dnl', source: { kind: 'dac', id: 'A', name: 'A', sha256: null }, options: {}, code: null,
    view: { panels: {} }, looks: {}, notes: [], title: v.title, labels: v.labels, legend: null, size: null, inBatch: true,
  }) as ExportFigure;

let cached: LookCase[] | null = null;

/** The stacked cases (`stack-<variant>@<preset>`). */
export function stackCases(): LookCase[] {
  if (cached) return cached;
  cached = VARIANTS.map(([id, v, shareX, letters, preset, rich]) => {
    let fi = lookInput(ownerStack(shareX, letters, undefined, rich), figureOf(v), v.look);
    if (v.extra) fi = withFrame(fi, v.extra);
    const lay = figureLayout(stackPage(presetSetup(preset), 2), STACK_SIZE);
    const looked = fi;
    return {
      name: `stack-${id}@${preset}`, golden: 'inl-dnl', variant: v, preset, lay, fi,
      draw(theme?: ChartTheme | null, measure?: Measure) {
        let fig: LookFigure | null = null;
        const src = {
          size: STACK_SIZE,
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
