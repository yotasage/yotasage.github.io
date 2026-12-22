/**
 * K27c's figures as look cases (lookCases.ts' `LookCase`), for check-py.mjs, check-tex.mjs and the unit tests: BL598, a
 * marker with the page's words on every trace that takes one on the charts without a code axis, and on such a chart
 * inside a combined figure.
 * Test support only: never imported by the page.
 */
import { markLabel } from '../../../components/Inl/noteSpec';
import { en as archWords } from '../../ui/i18n/inlArch';
import { en as noteWords } from '../../ui/i18n/inlNotes';
import type { TFunc } from '../../ui/i18n';
import type { MarkerNote } from '../plot/annotate';
import { goldenCases } from '../plot/goldenCases';
import type { FigureSize } from './figures';
import { caseOf, goldenPart, PLAIN, stackOf } from './k27bCases';
import type { LookCase } from './lookCases';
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

/** Every case of the step. */
export const k27cCases = (): LookCase[] => [...markerCases()];
