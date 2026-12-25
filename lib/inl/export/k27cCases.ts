/**
 * K27c's figures as look cases (lookCases.ts' `LookCase`), for check-py.mjs, check-tex.mjs and the unit tests: BL898, a
 * marker with the page's words on every trace that takes one on the charts without a code axis, and on such a chart
 * inside a combined figure; BL806, a wide legend above a titled chart; BL807, a transfer that falls; BL808, the Runs map in a
 * palette; BL809, a flat drift model, alone and low in a combined figure.
 * Test support only: never imported by the page.
 */
import { markLabel } from '../../../components/Inl/noteSpec';
import { en as archWords } from '../../ui/i18n/inlArch';
import { en as noteWords } from '../../ui/i18n/inlNotes';
import type { TFunc } from '../../ui/i18n';
import type { MarkerNote } from '../plot/annotate';
import { goldenCases } from '../plot/goldenCases';
import type { FigureSize } from './figures';
import { k24bCases } from './k24bCases';
import { caseOf, goldenPart, PLAIN, stackOf } from './k27bCases';
import type { DriftModelInput } from '../chart/driftfit';
import type { PaletteId } from '../exportTab/palettes';
import type { LookCase, LookVariant } from './lookCases';
import { figureSpec, type FigureInput } from './pyspec/index';
import { specMarkers } from './pyspec/markers';
import type { ExportPresetId } from '../../plotter/exportPresets';

const WORDS = { ...archWords, ...noteWords } as Record<string, string>;
/** The page's English words. */
export const en: TFunc = ((k: string, v?: Record<string, unknown>) => (WORDS[k] ?? k).replace(/\{(\w+)\}/g, (m, n: string) => (v && n in v ? String(v[n]) : m))) as TFunc;

/** The case with a marker on every trace that takes one, at `share` of its points (a second one with a dragged label). */
function marked(c: LookCase, share = 0.4): LookCase {
  const spec = figureSpec(c.fi, c.extra ?? {});
  const m = specMarkers(spec);
  const notes: MarkerNote[] = [];
  for (const p of spec.panels) {
    for (const [trace, M] of Object.entries(p.marks ?? {})) {
      const inView = M.key.map((_, i) => i).filter((i) => M.x[i] > p.xLim[0] && M.x[i] < p.xLim[1] && M.y[i] > p.yLim[0] && M.y[i] < p.yLim[1]);
      if (!inView.length) continue;
      const code = M.key[inView[Math.floor(share * inView.length)]];
      notes.push({ id: `m${notes.length}`, kind: 'marker', subplot: p.id, trace, code, color: '#a21caf', ...(notes.length === 1 ? { text: 'moved', labelDx: -90, labelDy: -30 } : {}) });
    }
  }
  return { ...c, extra: { ...c.extra, notes, label: markLabel(m, en) } };
}

const golden = (name: string): FigureInput => {
  const g = goldenCases().find((q) => q.name === name);
  if (!g?.input) throw new Error(`golden ${name} missing`);
  return g.input();
};
/** The goldens with markers of this step, by kind (the first of each). */
export const MARKED_KINDS: readonly string[] = ['compare-noise', 'compare-drift', 'bits', 'allan', 'drift-model', 'drift-aux'];

let marks: LookCase[] | null = null;
export function markerCases(): LookCase[] {
  if (marks) return marks;
  const out: LookCase[] = [];
  for (const kind of MARKED_KINDS) {
    const g = goldenCases().find((q) => q.kind === kind && !!q.input)!;
    const fi = golden(g.name);
    const { width, height } = fi.input as FigureSize;
    for (const preset of ['screen', 'ieee-single', 'thesis-a4'] as ExportPresetId[]) out.push(marked(caseOf(`k27c-marks-${kind}`, g.name, fi, { width, height }, PLAIN, preset)));
  }
  const inlModel = stackOf('combined', [goldenPart('inl-owner-all', 'inl', 0, 'a', { poly: undefined, compare: undefined, carries: undefined }), goldenPart(goldenCases().find((q) => q.kind === 'drift-model')!.name, 'model', 1, 'b')], false, true);
  const s = inlModel.input as FigureSize;
  out.push(marked(caseOf('k27c-marks-combined', 'combined', inlModel, { width: s.width, height: s.height }, PLAIN, 'ieee-double')));
  return (marks = out);
}

/** BL809: the golden drift model with an offset flat at `at` (a share of the panel's height, 1 the top). */
export function flatModel(at: number, height?: number): DriftModelInput {
  const fi = golden(MODEL);
  const g = fi.input as DriftModelInput;
  const n = g.data.o.length;
  const o = Float64Array.from({ length: n }, (_, i) => 1e-5 * Math.sin(i));
  const lo = -2e-3 * at;
  return { ...g, ...(height ? { height } : {}), data: { ...g.data, o, oBar: o.map(() => 2e-6) }, view: { panels: { o: { y: [lo, lo + 2e-3] } } } };
}
const MODEL = goldenCases().find((q) => q.kind === 'drift-model')!.name;
/** BL807: the golden transfer turned over (a DAC whose output falls with the code). */
export function fallingTransfer(): FigureInput {
  const fi = golden('transfer-owner') as Extract<FigureInput, { family: 'results' }>;
  const s = fi.input.series;
  return { ...fi, input: { ...fi.input, series: { ...s, levels: s.levels.map((v) => -v), lsb: -s.lsb, offsetV: -s.offsetV } } } as FigureInput;
}

let texts: LookCase[] | null = null;
/** BL806–BL809. */
export function textCases(): LookCase[] {
  if (texts) return texts;
  const look = (palette: PaletteId): LookVariant => ({ ...PLAIN, look: { ...PLAIN.look, palette } });
  const one = (id: string, name: string, fi: FigureInput, v: LookVariant, preset: ExportPresetId) => caseOf(`k27c-${id}`, name, fi, { width: (fi.input as FigureSize).width, height: (fi.input as FigureSize).height }, v, preset);
  const titled: LookVariant = { ...PLAIN, title: 'A title over the chart' };
  // The curve flat at the panel's top (1 mV over zero) or its foot; the look's own view shows both.
  const flatData = (v: number) => ({ ...flatModel(0.5).data, o: flatModel(0.5).data.o.map((q) => q + v) });
  const flat = (v: number): FigureInput => ({ family: 'drift-model', input: { ...flatModel(0.5), view: undefined, data: flatData(v) } }) as FigureInput;
  const low = stackOf('combined', [goldenPart('inl-owner-all', 'inl', 0, 'a', { poly: undefined, compare: undefined, carries: undefined }), goldenPart(MODEL, 'model', 1, 'b', { data: flatData(1e-3) })], false, true);
  return (texts = [
    one('title-model', MODEL, golden(MODEL), titled, 'ieee-single'), one('title-model', MODEL, golden(MODEL), titled, 'screen'),
    one('title-updown', 'compare-updown-both', golden('compare-updown-both'), titled, 'ieee-single'),
    one('transfer-rise', 'transfer-owner', golden('transfer-owner'), PLAIN, 'screen'), one('transfer-fall', 'transfer-owner', fallingTransfer(), PLAIN, 'ieee-single'),
    one('map-grey', 'compare-runs-diff', golden('compare-runs-diff'), look('grey'), 'screen'), one('map-okabe', 'compare-runs-diff', golden('compare-runs-diff'), look('okabe-ito'), 'ieee-single'),
    one('flat-top', MODEL, flat(1e-3), PLAIN, 'screen'), one('flat-foot', MODEL, flat(-1e-3), PLAIN, 'ieee-single'),
    caseOf('k27c-flat-low', 'combined', low, { width: (low.input as FigureSize).width, height: (low.input as FigureSize).height }, PLAIN, 'ieee-single'),
  ]);
}

/** Every case of the step, and K24b's (k24bCases.ts), so the checks that run these run them too. */
export const k27cCases = (): LookCase[] => [...markerCases(), ...textCases(), ...k24bCases()];
