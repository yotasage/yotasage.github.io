// Step E2b of docs/inl-dnl/milestones-7.md (test support for inputs.test.ts, never imported by the page): every chart kind
// of the Export tab's catalogue beyond E2a's (Runs, Up/down, Drift with a code given and with "Largest spread", Noise, Logs,
// Pair overlaid, side by side and stacked, Bits, Averaging, Drift model, Auxiliary, the Sweep from a core request at 315 and
// 760 units, the settling chart) built through `E2bImpl` from a session filled by the worker core (sessionFixture.ts), as
// the SHA-256 of each Default SVG. The hashes in inputs-svg.json were recorded through an implementation copied from the
// components as they were before the move (the hooks without their React wrappers, the effects' figure inputs); the test
// builds the same cases through components/Inl/export/inputs/.
import type { TFunc } from '../../ui/i18n';
import type { DisplayList } from '../../plotter/scene/list';
import { allanList, bitsList, type AllanInput, type BitsInput } from '../chart/arch';
import { compareList, type CompareInput } from '../chart/compare';
import { auxList, driftModelList, type AuxInput, type DriftModelInput } from '../chart/driftfit';
import type { ArchKind, CompareKind, DriftKind } from '../chart/kinds';
import { overviewChart, type OverviewInput } from '../chart/overview';
import type { Guides } from '../chart/results';
import { settlingList, type SettlingInput } from '../chart/settling';
import type { ChartTheme } from '../chart/theme';
import type { ChartStyle } from '../plot/frame';
import type { FigureSize } from './figures';
import { sessionFixture } from './sessionFixture';
import { laneMetas, type LaneMeta, type PairTrace } from '../../../components/Inl/overviewLanes';
import { PAIR_SOURCE, type ResultSource } from '../../../components/Inl/resultSources';
import type { InlSession } from '../../../components/Inl/useInlSession';

export interface E2bOptions {
  interval: '95' | 'u';
  guides: Guides;
  diffView: boolean;
  side: boolean;
  style?: ChartStyle;
  names?: Record<string, string>;
}
type Size = (th: ChartTheme, w: number, h: number) => void;
export interface E2bImpl {
  compare(kind: CompareKind, sources: readonly ResultSource[], source: ResultSource, x: InlSession, metas: readonly LaneMeta[], code: number | null, o: E2bOptions, t: TFunc): ((th: ChartTheme, w: number, h: number) => CompareInput) | null;
  arch(kind: ArchKind, source: ResultSource, code: number | null, change: boolean, o: E2bOptions, t: TFunc): { bits: (th: ChartTheme, w: number, h: number) => BitsInput } | { allan: (th: ChartTheme, w: number, h: number) => AllanInput } | null;
  drift(kind: DriftKind, source: ResultSource, code: number | null, auxName: string, o: E2bOptions, t: TFunc): { model: (th: ChartTheme, w: number, h: number) => DriftModelInput } | { aux: (th: ChartTheme, w: number, h: number) => AuxInput } | null;
  sweep(x: InlSession, traces: Record<PairTrace, boolean>, width: number, height: number, t: TFunc): Promise<((th: ChartTheme, w: number, h: number) => OverviewInput) | null>;
  settling(x: InlSession, log: string, t: TFunc): ((th: ChartTheme, w: number, h: number) => SettlingInput) | null;
}
export type SvgOf = (name: string, size: FigureSize, build: (th: ChartTheme, s: FigureSize) => DisplayList) => Promise<string>;
export type { Size };

const W = { width: 760, height: 440 };
const NARROW = { width: 315, height: 440 };
const STYLE: ChartStyle = { traces: { diff: { colour: '#D55E00', width: 2 }, p: { dash: 'dashed' }, pooled: { colour: '#009E73' }, fit: { dash: 'dotted' }, bars: { colour: '#CC79A7' }, model: { width: 2 } } };
const NAMES = { diff: 'Diff here', pooled: 'Pooled here', fit: 'Fit here' };
const OPTS: Record<string, E2bOptions> = {
  plain: { interval: '95', guides: { half: false, one: false, inlLimit: null, dnlLimit: null }, diffView: false, side: false },
  all: { interval: 'u', guides: { half: true, one: true, inlLimit: 0.5, dnlLimit: 0.3 }, diffView: false, side: false, style: STYLE, names: NAMES },
};

/** Every E2b case's Default SVG hash, by `family/source/case/options`. */
export async function e2bHashes(impl: E2bImpl, t: TFunc, svgOf: SvgOf): Promise<Record<string, string>> {
  const got: Record<string, string> = {};
  const fx = await sessionFixture();
  const metas = laneMetas(fx.x);
  const put = async (key: string, size: FigureSize, build: ((th: ChartTheme, s: FigureSize) => DisplayList) | null) => {
    got[key] = build ? await svgOf(key, size, build) : 'none';
  };
  for (const src of fx.sources) {
    for (const [on, base] of Object.entries(OPTS)) {
      const cmp: Array<[string, CompareKind, number | null, Partial<E2bOptions>, FigureSize]> = [
        ['runs', 'runs', null, {}, W], ['runs-diff', 'runs', null, { diffView: true }, W], ['updown', 'updown', null, {}, W], ['noise', 'noise', null, {}, W],
        ['logs', 'logs', null, {}, W], ['drift-spread', 'drift', null, {}, W], ['drift-5', 'drift', 5, {}, W],
      ];
      if (src.id === PAIR_SOURCE) cmp.push(['pair', 'pair', null, {}, W], ['pair-side', 'pair', null, { side: true }, W], ['pair-stacked', 'pair', null, { side: true }, NARROW]);
      for (const [name, kind, code, more, size] of cmp) {
        const b = impl.compare(kind, fx.sources, src, fx.x, metas, code, { ...base, ...more }, t);
        await put(`compare/${src.name}/${name}/${on}`, size, b && ((th, s) => compareList(b(th, s.width, s.height)).list));
      }
      const arch: Array<[string, ArchKind, number | null, boolean]> = [['bits', 'bits', null, false], ['bits-change', 'bits', null, true], ['allan', 'allan', null, false], ['allan-5', 'allan', 5, false]];
      for (const [name, kind, code, change] of arch) {
        const b = impl.arch(kind, src, code, change, base, t);
        await put(`arch/${src.name}/${name}/${on}`, W, !b ? null : 'bits' in b ? (th, s) => bitsList(b.bits(th, s.width, s.height)).list : (th, s) => allanList(b.allan(th, s.width, s.height)).list);
      }
      const m = impl.drift('model', src, null, 'T', base, t);
      await put(`drift/${src.name}/model/${on}`, W, m && 'model' in m ? (th, s) => driftModelList(m.model(th, s.width, s.height)).list : null);
    }
  }
  const lk = await sessionFixture({ linked: true });
  for (const [on, base] of Object.entries(OPTS)) {
    for (const [name, code] of [['aux', null], ['aux-7', 7]] as const) {
      const b = impl.drift('aux', lk.sources[0], code, 'T', base, t);
      await put(`drift/${lk.sources[0].name}/${name}/${on}`, W, b && 'aux' in b ? (th, s) => auxList(b.aux(th, s.width, s.height)).list : null);
    }
  }
  for (const all of [false, true]) {
    for (const size of [NARROW, W]) {
      const b = await impl.sweep(fx.x, { diff: true, p: all, n: all, cm: all }, size.width, size.height, t);
      await put(`sweep/pair/${all ? 'traces' : 'lane'}/${size.width}`, size, b && ((th, s) => overviewChart(b(th, s.width, s.height)).list));
    }
  }
  for (const log of fx.x.logs!.logs.filter((l) => fx.x.result?.logs.some((r) => r.log === l.id && r.steps.value))) {
    const b = impl.settling(fx.x, log.id, t);
    await put(`settling/${log.name}`, { width: 560, height: 220 }, b && ((th, s) => settlingList(b(th, s.width, s.height))));
  }
  return got;
}
