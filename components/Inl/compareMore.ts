/**
 * L8c: the data of the comparison tabs Noise (F20) and Up/down (F24) for `useCompare` (CompareBox.tsx). Noise: the
 * visits of the source's log (P's and N's for the pair) from the steps and levels stages, with the fitted σ = a + b·|V|
 * of lib/inl/noise.ts; Up/down: the counted runs split by their direction in code (the levels stage's
 * `Run.codeDirection`, P's runs for the pair) on the pooled line of compare.ts's `runInl`.
 */
import { updownData, type RunsData, type UpDownData } from '../../lib/inl/chart/compare';
import type { NoiseData } from '../../lib/inl/chart/noise';
import { OKABE_ITO } from '../../lib/inl/chart/theme';
import { noiseFit, noisePoints } from '../../lib/inl/noise';
import type { TFunc } from '../../lib/ui/i18n';
import { signed, voltText } from './format';
import { shownPair } from './LogsPanel';
import { PAIR_SOURCE, type ResultSource } from './resultSources';
import type { InlSession } from './useInlSession';

const levelsOf = (x: InlSession, log: string) => x.result?.logs.find((l) => l.log === log)?.levels.value ?? null;

/** The noise chart's series: the source's log, or P and N for the pair. */
export function noiseOf(x: InlSession, source: ResultSource): NoiseData {
  const sp = source.id === PAIR_SOURCE ? shownPair(x) : null;
  // V4b-2: trace ids `p` and `n` for the pair, `log:<id>` for one log.
  const logs: Array<[string, string, string, string]> = sp && source.pn && source.pnColours
    ? [[sp.p.id, source.pn[0], source.pnColours[0], 'p'], [sp.n.id, source.pn[1], source.pnColours[1], 'n']]
    : [[source.log, source.name, source.colour, `log:${source.log}`]];
  const series: NoiseData['series'] = [];
  for (const [log, name, colour, id] of logs) {
    const la = x.result?.logs.find((l) => l.log === log);
    const steps = la?.steps.value;
    const levels = la?.levels.value;
    if (!steps || !levels) continue;
    const pts = noisePoints(steps, levels);
    series.push({ id, name, colour, pts, fit: noiseFit(pts.codeX, pts.codeSigma) });
  }
  return { series };
}

/** "A: σ = 41.2 µV + 79.6 ppm · |V| (R² 0.97, 64 codes)" per series. */
export function noiseNote(t: TFunc, d: NoiseData): string {
  if (!d.series.length) return t('inl.noise.none');
  return d.series
    .map((s) => (s.fit
      ? t('inl.noise.fit', { name: s.name, a: voltText(s.fit.a, 3), b: signed(s.fit.ppm, 1), sb: (s.fit.seB * 1e6).toFixed(1), r2: s.fit.r2.toFixed(2), n: s.fit.n })
      : t('inl.noise.noFit', { name: s.name })))
    .join(' · ');
}

export interface UpDownView {
  data: UpDownData;
  note: string;
}

/** Up against down for the source's counted runs, with the note (one way only: says so; the pair: not P against N). */
export function updownOf(t: TFunc, x: InlSession, source: ResultSource, runs: RunsData | null): UpDownView | null {
  if (!runs) return null;
  const levels = levelsOf(x, source.log);
  const dir = (run: number) => levels?.runs[run]?.codeDirection ?? 0;
  const data = updownData(runs, dir, { up: t('inl.ud.up'), down: t('inl.ud.down'), diff: t('inl.ud.diff') }, [OKABE_ITO[0], OKABE_ITO[1], OKABE_ITO[2]]);
  const pair = source.id === PAIR_SOURCE ? ` ${t('inl.ud.pairNote')}` : '';
  let note: string;
  if (!runs.runs.length) note = t('inl.cmp.noRuns');
  else if (data.upRuns && data.downRuns) note = t('inl.ud.both', { up: data.upRuns, down: data.downRuns, v: signed(data.maxAbs, 4), c: data.maxCode }) + pair;
  else note = t('inl.ud.oneWay', { dir: t(data.upRuns ? 'inl.ud.upWord' : 'inl.ud.downWord'), n: data.upRuns + data.downRuns }) + pair;
  return { data, note };
}
