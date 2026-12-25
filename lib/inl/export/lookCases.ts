/**
 * E3 (D86, D87): the look's golden cases. Four golden charts (INL, DNL, Runs, the ADC histogram) at IEEE one column
 * and the thesis page, each in six looks that between them hold every option: a title, grid major and minor, box,
 * axes and no frame, ticks in and out, label and title scales, marker scale, axis labels, each legend place (auto, a
 * corner in columns without a box, right of the plots, below them in columns, dragged, none) and each palette.
 * look.test.ts hashes their lists (look-golden.json) and checks each option's items; check-py.mjs runs their Python.
 * Test support only: never imported by the page.
 */
import { presetSetup, type ExportPresetId } from '../../plotter/exportPresets';
import type { DisplayList } from '../../plotter/scene/list';
import type { ChartTheme } from '../chart/theme';
import type { ExportFigure, LookFields } from '../exportTab/doc';
import type { PaletteId } from '../exportTab/palettes';
import type { FrameInput } from '../plot/frame';
import type { LookFigure } from '../plot/frameLook';
import type { Measure } from '../plot/legend';
import { goldenCases } from '../plot/goldenCases';
import { figureLayout, figureList, type FigureLayout } from './figures';
import type { PyExtras } from './pyspec/common';
import type { FigureInput } from './pyspec/index';
import { lookChart, lookInput, withFrame } from '../../../components/Inl/export/look';

export const LOOK_KINDS = ['inl-owner-all', 'dnl-owner-carries', 'compare-runs-diff', 'adc-hist-sine'] as const;
export const LOOK_PRESETS: readonly ExportPresetId[] = ['ieee-single', 'thesis-a4'];

export interface LookVariant {
  id: string;
  look: LookFields;
  title: string;
  labels: Record<string, string>;
  /** Fields the look does not hold yet (E5b): the text scales. */
  extra?: FrameInput;
}

const L = (palette: PaletteId, grid: LookFields['grid'], frame: LookFields['frame'], ticks: LookFields['ticks'], place: LookFields['legend']['place'], columns = 1, boxed = true, markerScale = 1): LookFields => ({
  palette, grid, frame, ticks, markerScale, legend: { place, columns, frame: boxed }, background: 'white',
});

export const LOOK_VARIANTS: readonly LookVariant[] = [
  { id: 'pub', look: L('okabe-ito', 'both', 'box', 'in', 'auto'), title: 'Measured linearity', labels: {} },
  { id: 'right', look: L('tol-bright', 'major', 'axes', 'out', 'outside-right'), title: '', labels: {} },
  { id: 'below', look: L('grey', 'none', 'none', 'out', 'below', 3), title: 'Greyscale print', labels: {}, extra: { labelScale: 1.2, titleScale: 1.25 } },
  { id: 'corner', look: L('black', 'both', 'axes', 'in', 'tl', 2, false, 1.5), title: '', labels: { 'main.y': 'Error / LSB', 'main.x': 'Input code' } },
  { id: 'none', look: L('tol-muted', 'major', 'box', 'out', 'none'), title: 'No legend, $x$ & "quotes"', labels: {} },
  { id: 'dragged', look: L('analyser', 'auto', 'auto', 'in', { fx: 0.5, fy: 0.9 }), title: 'As in the Analyser', labels: {} },
];

export interface LookCase {
  /** `<golden>/<variant>@<preset>`. */
  name: string;
  golden: string;
  variant: LookVariant;
  preset: ExportPresetId;
  lay: FigureLayout;
  /** The looked input (Default theme, the chart's own size), for the Python spec. */
  fi: FigureInput;
  /** K27b (BL893): what the spec takes beside the input: a stack's legend place as drawn. */
  extra?: PyExtras;
  /** The figure at the preset with `theme` (null: the input's), its lines scaled as figures.ts does. */
  draw(theme?: ChartTheme | null, measure?: Measure): { fig: LookFigure; list: DisplayList };
}

const figureOf = (v: LookVariant): ExportFigure =>
  ({
    id: 'f1', name: v.id, kind: 'inl', source: { kind: 'dac', id: 'A', name: 'A', sha256: null }, options: {}, code: null,
    view: { panels: {} }, looks: {}, notes: [], title: v.title, labels: v.labels, legend: null, size: null, inBatch: true,
  }) as ExportFigure;

let cached: LookCase[] | null = null;

export function lookCases(): LookCase[] {
  if (cached) return cached;
  const out: LookCase[] = [];
  for (const g of goldenCases()) {
    if (!(LOOK_KINDS as readonly string[]).includes(g.name) || !g.input) continue;
    // A figure has no pick or hover.
    const base = withFrame(g.input(), { pick: null, hover: null } as FrameInput);
    const own = { width: (base.input as { width: number }).width, height: (base.input as { height: number }).height };
    for (const v of LOOK_VARIANTS) {
      let fi: FigureInput = lookInput(base, figureOf(v), v.look);
      if (v.extra) fi = withFrame(fi, v.extra);
      for (const preset of LOOK_PRESETS) {
        const lay = figureLayout(presetSetup(preset), own);
        const looked = fi;
        out.push({
          name: `${g.name}/${v.id}@${preset}`, golden: g.name, variant: v, preset, lay, fi,
          draw(theme, measure) {
            let fig: LookFigure | null = null;
            const src = {
              size: own,
              build: (th: ChartTheme, s: { width: number; height: number }) => {
                fig = lookChart(theme ? (withFrame(looked, { theme: th } as FrameInput) as FigureInput) : looked, s.width, s.height, measure);
                return fig.list;
              },
            };
            const list = figureList(src, theme ?? (looked.input as { theme: ChartTheme }).theme, lay);
            return { fig: fig as unknown as LookFigure, list };
          },
        });
      }
    }
  }
  cached = out;
  return out;
}
