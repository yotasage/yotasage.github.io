/**
 * K26b (BL596): the theory figures' cases for their Python and TikZ (theoryCode.ts): every one of the 21 at IEEE one
 * column in the Theory tab's own look, and four with the Export tab's look put on (Okabe–Ito with the major grid, the
 * axes' frame and ticks in; Greyscale with no grid or frame on the thesis page in Computer Modern; Black in Norwegian;
 * Tol bright on a clear background), each as the files write it: the list at the page's size (figures.ts `figureList`,
 * as files.ts' shapes jobs make it), the script and the TikZ. check-py.mjs and check-tex.mjs run them; the unit tests
 * use the data and words. Test support only: never imported by the page.
 */
import { presetSetup, type ExportPresetId } from '../../plotter/exportPresets';
import type { DisplayList } from '../../plotter/scene/list';
import { LIGHT_THEME, type ChartTheme } from '../chart/theme';
import * as adcMod from '../theory/adcFig';
import * as bitsMod from '../theory/bitsFig';
import * as driftMod from '../theory/driftFig';
import { THEORY_FIGS, type FigModule } from '../theory/figures';
import type { FigData, Loc } from '../theory/frame';
import * as fullscaleMod from '../theory/fullscaleFig';
import * as linesMod from '../theory/linesFig';
import * as noiseMod from '../theory/noiseFig';
import * as poolMod from '../theory/poolFig';
import { en as fig1En, nb as fig1Nb } from '../../ui/i18n/inlTheoryFig';
import { en as fig2En, nb as fig2Nb } from '../../ui/i18n/inlTheoryFig2';
import { en as fig3En, nb as fig3Nb } from '../../ui/i18n/inlTheoryFig3';
import { figureLayout, figureList, type FigureLayout } from './figures';
import { shapesPython, shapesTikz } from './theoryCode';
import { THEORY_XGRID, theoryData, theoryList, theoryOwnSize, theoryPage, type TheoryLook, type TheoryWords } from './theoryDraw';

export const THEORY_MODS: Readonly<Record<FigModule, Readonly<Record<string, unknown>>>> = {
  linesFig: linesMod, poolFig: poolMod, bitsFig: bitsMod, noiseFig: noiseMod, adcFig: adcMod, fullscaleFig: fullscaleMod, driftFig: driftMod,
};
const DICT: Readonly<Record<Loc, Readonly<Record<string, string>>>> = { en: { ...fig1En, ...fig2En, ...fig3En }, nb: { ...fig1Nb, ...fig2Nb, ...fig3Nb } };
export const theoryWordsOf = (id: string, loc: Loc): TheoryWords => ({ loc, raw: (k) => DICT[loc][`inl.th.fig.${id}.${k}`] ?? `inl.th.fig.${id}.${k}` });
export const theoryDataOf = (id: string, options: Record<string, unknown> = {}): FigData => theoryData(THEORY_MODS[THEORY_FIGS.find((f) => f.id === id)!.mod], id, options);

export interface TheoryCase {
  name: string;
  id: string;
  preset: ExportPresetId;
  look: TheoryLook;
  loc: Loc;
  clear: boolean;
  lay: FigureLayout;
  list: DisplayList;
  python: string;
  tikz: string;
}

/** The theory figure `id` as the files write it at `preset` with `look`. */
export function theoryCase(id: string, preset: ExportPresetId, look: TheoryLook = {}, loc: Loc = 'en', clear = false, title = ''): TheoryCase {
  const lay = figureLayout(theoryPage(presetSetup(preset), id, !!title), theoryOwnSize(id, !!title));
  const data = theoryDataOf(id);
  const words = theoryWordsOf(id, loc);
  const theme: ChartTheme = clear ? { ...LIGHT_THEME, bg: 'rgba(0,0,0,0)', plot: 'rgba(0,0,0,0)' } : LIGHT_THEME;
  const list = figureList({ size: theoryOwnSize(id, !!title), build: (th, s) => theoryList(data, words, th, s.width, s.height, { title, xGrid: THEORY_XGRID.has(id), look }) }, theme, lay);
  const name = `theory-${id.toLowerCase()}${look.palette ? `-${look.palette}` : ''}${loc === 'nb' ? '-nb' : ''}${clear ? '-clear' : ''}@${preset}`;
  const o = { stem: 'f_matplotlib', title: name, clear };
  return { name, id, preset, look, loc, clear, lay, list, python: shapesPython(list, lay, o), tikz: shapesTikz(list, lay, { ...o, stem: 'f' }) };
}

let cached: TheoryCase[] | null = null;

/** The 21 in the Theory tab's look at IEEE one column, then four with the Export tab's look. */
export function theoryCases(): TheoryCase[] {
  if (cached) return cached;
  cached = [
    ...THEORY_FIGS.map((f) => theoryCase(f.id, 'ieee-single')),
    theoryCase('drift', 'ieee-double', { palette: 'okabe-ito', grid: 'major', frame: 'axes', ticks: 'in' }, 'en', false, 'The drift model'),
    theoryCase('allan', 'thesis-a4', { palette: 'grey', grid: 'none', frame: 'none' }),
    theoryCase('sum', 'ieee-single', { palette: 'black', grid: 'both', frame: 'box' }, 'nb'),
    theoryCase('lines', 'ieee-single', { palette: 'tol-bright' }, 'en', true),
  ];
  return cached;
}
