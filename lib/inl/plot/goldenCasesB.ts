/**
 * V3b: the golden cases of the second part of the chart builders (compare, noise, the drift model and auxiliary
 * charts, the overview), joined to V3a's by `goldenCases()` in goldenCases.ts. Fixtures: the owner-like synth pair
 * (P and N analysed, two runs each), the drift fixture of driftfit.test.ts with the linked T log, hand-made visits for
 * the Drift chart and hand-made envelopes for the overview. Every case switches on picks, hovers, guides, limits,
 * bands, run bars, flags, exclusions and the drag in at least one case each. Test support only: never imported by
 * the page.
 */
import { analyseDrift, withTimes } from '../drift';
import { findLevels } from '../levels';
import { analyseLinearity, levelRecords, runMeta } from '../linearity';
import type { PooledLevel } from '../linearityTypes';
import { noiseFit, noisePoints } from '../noise';
import { auxiliaryFit } from '../reference';
import { defaultSelection, selectionMask } from '../selection';
import { detectSteps } from '../steps';
import { linkedFixtureParts, ownerPairSpec, synthLog, synthPair, synthView, type SynthLog, type SynthLogSpec } from '../synth';
import { compareList, lineOfSeries, runsData, updownData, type CodeLine, type CompareInput, type CompareKind, type DriftData } from '../chart/compare';
import { auxCodeOf, auxList, driftModelData, driftModelList, type AuxInput, type DriftModelInput } from '../chart/driftfit';
import type { NoiseData } from '../chart/noise';
import { overviewChart, type EnvelopeSource, type LaneInput, type OverviewInput } from '../chart/overview';
import { resultsSeries } from '../chart/results';
import { codeColour, LIGHT_THEME, OKABE_ITO, runColour } from '../chart/theme';
import type { GoldenCase } from './goldenCases';

function analyse(log: SynthLog) {
  const view = synthView(log.truth);
  const steps = detectSteps(view, selectionMask(view, defaultSelection()));
  const levels = findLevels(steps);
  const res = analyseLinearity(steps, levels);
  return { steps, levels, res };
}

/** The owner-like pair, P and N, 64 codes, two runs each, without drift. */
function ownerPair() {
  const spec = ownerPairSpec({ codes: 64, dwell: 60, runs: 2, filesPerLog: 1 });
  spec.p.drift = undefined;
  const pair = synthPair(spec);
  return { p: analyse(pair.p), n: analyse(pair.n) };
}

/** The drift fixture of driftfit.test.ts: o(t) of degree 2, g(t) of degree 1, four runs, and the linked T log. */
function driftFixture() {
  const spec: SynthLogSpec = {
    name: 'D', seed: 7, startMs: Date.UTC(2026, 11, 1, 8), intervalMs: 1000,
    dac: { codes: 32, zeroV: 0.1, lsbV: 0.02, bitErrorsV: [0.0004, -0.0003, 0.0006, -0.0005, 0.0012] },
    steps: [1, -1, 1, -1].map((dir) => ({ kind: 'run' as const, dir: dir as 1 | -1, dwell: 40 })),
    noise: { whiteV: 3e-6, ppm: 0, flickerV: 0 }, drift: { codePoly: { offsetV: [2e-3, -0.6e-3], gainV: [8e-6] } }, settleTauS: 0.05,
  };
  const { steps, levels, res } = analyse(synthLog(spec));
  const recs = withTimes(levelRecords(steps, levels), (v) => (steps.visits[v].startMs + steps.visits[v].endMs) / 2);
  const drift = analyseDrift(recs, runMeta(levels), {}, res, { runChange: 'none' }, levels.settings.codeStep);
  const seen = new Set<string>();
  const visits = [];
  for (const r of recs) {
    if (seen.has(`${r.visit} ${r.code}`)) continue;
    seen.add(`${r.visit} ${r.code}`);
    visits.push({ code: r.code, fromMs: steps.visits[r.visit].startMs, toMs: steps.visits[r.visit].endMs, mean: r.mean });
  }
  const tp = linkedFixtureParts().find((p) => p.stem === 'T')!;
  const tv = { log: 'T', n: tp.values.length, values: tp.values, tMs: tp.tAbsMs!, timed: true, flags: tp.flags, flagNames: [], partStarts: Int32Array.of(0), partIds: [tp.id], intervalMs: 1000 };
  const aux = auxiliaryFit(visits, tv, { log: 'T', clock: null });
  return { drift, runs: levels.runs, aux };
}

const CW = {
  code: 'Code', inl: 'INL', diff: 'Run − pooled (LSB)', pooled: 'Pooled', level: 'Level', time: 'Time', clock: 'Clock time', cm: 'Common mode',
  cmNote: 'median −3.03 V · range 1.1 mV', driftTitle: 'Code 31', map: 'Run − pooled', noRuns: 'No runs', sigma: 'σ (V)', levelV: 'Level (V)', fit: 'σ = a + b·|V|',
};
const DW = { time: 'Time (h)', o: 'o(t) (V)', g: 'g(t) (µV per code)', tRef: 'tRef', run: (n: number) => `run ${n}` };
const withId = (l: CodeLine, id: string): CodeLine => Object.assign(l, { id });

/** An envelope over [from, to] of `w` columns of f(c) ± 0.5, every 10th column flagged. */
function envelope(from: number, to: number, w: number, f: (c: number) => number): EnvelopeSource {
  const min = Float32Array.from({ length: w }, (_, c) => f(c) - 0.5);
  const max = Float32Array.from({ length: w }, (_, c) => f(c) + 0.5);
  return { fromMs: from, toMs: to, width: w, kind: 'envelope', min, max, flagged: Uint32Array.from({ length: w }, (_, c) => (c % 10 === 0 ? 1 : 0)), t: new Float64Array(0), v: new Float64Array(0) };
}

/** A lane over [t0, t0 + span] with `visits` coloured by code, two runs, a gap, a part start, a range and an exclusion. */
function lane(id: string, name: string, colour: string, sources: EnvelopeSource[], t0: number, span: number, lo: number, hi: number, visits = 400): LaneInput {
  const at = (f: number) => t0 + f * span;
  const startMs = Float64Array.from({ length: visits }, (_, i) => at(i / visits));
  const endMs = Float64Array.from({ length: visits }, (_, i) => at((i + 1) / visits));
  const marks = Uint8Array.from({ length: visits }, (_, i) => (i === 120 ? 2 : i % 64 === 56 ? 1 : 0));
  return Object.assign({
    name, unit: 'V', colour, sources, lo, hi, startMs: t0, endMs: t0 + span,
    bands: { startMs, endMs, colours: Array.from({ length: visits }, (_, i) => codeColour(i % 64, 64)), marks },
    runs: [{ startMs: at(0), endMs: at(0.5), label: 'run 1', colour: runColour(0) }, { startMs: at(0.5), endMs: at(1), label: 'run 2', colour: runColour(1) }],
    gaps: Float64Array.of(at(0.7), at(0.72)), parts: Float64Array.of(at(0.5)), range: { fromMs: at(0.1), toMs: Infinity }, exclusions: [[at(0.3), at(0.35)]] as Array<[number, number]>,
    note: '9 000 readings used',
  }, { id });
}

type Fixtures = ReturnType<typeof makeFixtures>;
let fixtures: Fixtures | null = null;

function makeFixtures() {
  const O = ownerPair();
  const runs = runsData(O.p.res, '95', (r) => `Run ${r + 1}`)!;
  const ud = updownData(runs, (r) => (r % 2 ? -1 : 1), { up: 'Up', down: 'Down', diff: 'Up − down' }, [OKABE_ITO[0], OKABE_ITO[1], OKABE_ITO[2]]);
  const sp = resultsSeries(O.p.res.table, '95')!;
  const sn = resultsSeries(O.n.res.table, '95')!;
  const su = resultsSeries(O.p.res.table, 'u')!;
  const nLevels = new Map(O.n.res.table.levels.map((q) => [q.code, q.value]));
  const cmLevels: PooledLevel[] = O.p.res.table.levels.filter((q) => nLevels.has(q.code)).map((q) => ({ ...q, value: (q.value + nLevels.get(q.code)!) / 2 }));
  const cmVals = cmLevels.map((q) => q.value).sort((a, b) => a - b);
  const cm = { levels: cmLevels, median: cmVals[cmVals.length >> 1], min: cmVals[0], max: cmVals[cmVals.length - 1], colour: OKABE_ITO[3] };
  const t0 = Date.UTC(2026, 11, 1, 10, 0, 0);
  const drift: DriftData = {
    code: 31, timed: true, pooled: { code: 31, value: 3e-3, u: 1e-6, readings: 100, visits: 4, runs: 2 } as PooledLevel, pooledBar: 2e-6,
    points: [0, 1, 2, 3].map((k) => ({ ms: t0 + k * 600e3 + 5e3, startMs: t0 + k * 600e3, endMs: t0 + k * 600e3 + 10e3, mean: 3e-3 + (k - 1.5) * 1e-6, bar: 1e-6, run: k < 3 ? k : -1, used: k < 2 })),
    runs: [0, 1, 2].map((k) => ({ run: k, name: `Run ${k + 1}`, fromMs: t0 + k * 600e3, toMs: t0 + k * 600e3 + 20e3 })),
  };
  const pp = noisePoints(O.p.steps, O.p.levels);
  const np = noisePoints(O.n.steps, O.n.levels);
  const noise: NoiseData = { series: [{ id: 'log:A', name: 'A', colour: OKABE_ITO[0], pts: pp, fit: noiseFit(pp.codeX, pp.codeSigma) }, { id: 'log:B', name: 'B', colour: OKABE_ITO[1], pts: np, fit: null }] };
  const D = driftFixture();
  const dm = driftModelData(D.drift, D.runs, '95')!;
  const auxCode = auxCodeOf(D.aux, 7)!;
  return { O, runs, ud, sp, sn, su, cm, drift, noise, dm, auxCode };
}

/** The data of the V3b cases (built once): the owner pair's runs, lines and common mode, the Drift visits, Noise, the drift model and the auxiliary code. */
export function goldenFixturesB(): Fixtures {
  return (fixtures ??= makeFixtures());
}

let cached: GoldenCase[] | null = null;

/** Every V3b case, built lazily once. */
export function goldenCasesB(): GoldenCase[] {
  if (cached) return cached;
  const { runs, ud, sp, sn, su, cm, drift, noise, dm, auxCode } = goldenFixturesB();
  const pairLines = () => [
    withId(lineOfSeries(sp, 'A', OKABE_ITO[0]), 'p'),
    withId(lineOfSeries(sn, 'B on A', OKABE_ITO[1]), 'n'),
    withId(lineOfSeries(su, 'A − B', OKABE_ITO[2], true, true), 'diff'),
  ];

  const cmpIn = (kind: CompareKind, extra: Partial<CompareInput>, w: number, h: number, f?: object): CompareInput => ({ width: w, height: h, kind, theme: LIGHT_THEME, guides: { half: false, one: false }, pick: null, hover: null, words: CW, ...extra, ...(f ?? {}) });
  const cmp = (name: string, kind: CompareKind, extra: Partial<CompareInput>, w = 640, h = 320): GoldenCase => ({
    name: `compare-${kind}-${name}`,
    kind: `compare-${kind}`,
    build: (f) => compareList(cmpIn(kind, extra, w, h, f)),
    input: (f) => ({ family: 'compare', input: cmpIn(kind, extra, w, h, f) }),
  });
  const all = { half: true, one: true, inlLimit: 0.3, dnlLimit: 0.25 };

  // The overview: three logs untimed (envelopes, flags, bands with the pick's marks, runs, gaps, parts, the range,
  // an exclusion, an exclusion drag and the hover); the pair's sweep timed (A − B, the common mode and P's readings).
  const ovLogs = () => [
    lane('log:A', 'A', OKABE_ITO[0], [envelope(0, 1000, 300, (c) => c / 3)], 0, 1000, 0, 100),
    lane('log:B', 'B', OKABE_ITO[1], [envelope(200, 900, 50, (c) => 100 - c * 2), envelope(0, 1000, 120, (c) => 100 - c / 1.2)], 0, 1000, 0, 100),
    lane('log:C', 'C', OKABE_ITO[2], [envelope(0, 1000, 80, () => 7)], 0, 1000, 6, 8, 40),
  ];
  const T0 = Date.UTC(2026, 11, 1, 9, 0, 0);
  const pts = (n: number, f: (i: number) => number): EnvelopeSource => ({
    fromMs: T0, toMs: T0 + 60_000, width: n, kind: 'points', min: new Float32Array(0), max: new Float32Array(0),
    t: Float64Array.from({ length: n }, (_, i) => T0 + i * (60_000 / n)), v: Float64Array.from({ length: n }, (_, i) => (i === 7 ? NaN : f(i))), flagged: Uint32Array.from({ length: n }, (_, i) => (i % 9 === 4 ? 1 : 0)),
  });
  const ovPair = () => [
    lane('diff', 'A − B', OKABE_ITO[2], [pts(40, (i) => -6 + 0.01 * i)], T0, 60_000, -6, -5.6, 30),
    lane('cm', 'Common mode', OKABE_ITO[3], [pts(40, (i) => -3.03 + 1e-5 * Math.sin(i))], T0, 60_000, -3.0301, -3.0299, 30),
    lane('p', 'A', OKABE_ITO[0], [envelope(T0, T0 + 60_000, 200, (c) => -3 * c / 200)], T0, 60_000, -3, 0, 30),
  ];

  const dmIn = (f?: object): DriftModelInput => ({ width: 760, height: 440, data: dm, theme: LIGHT_THEME, colour: OKABE_ITO[0], words: DW, hover: 10, ...(f ?? {}) });
  const auxIn = (f?: object): AuxInput => ({ width: 640, height: 360, code: auxCode, theme: LIGHT_THEME, colour: OKABE_ITO[0], words: { x: 'T', y: 'Level', fit: 'fit' }, hover: 0, ...(f ?? {}) });
  const ovLogsIn = (f?: object): OverviewInput => ({ width: 800, height: 420, fromMs: 0, toMs: 1000, timed: false, lanes: ovLogs(), theme: LIGHT_THEME, hoverX: 300, drag: { fromMs: 200, toMs: 400, kind: 'exclude' }, ...(f ?? {}) });
  const ovPairIn = (f?: object): OverviewInput => ({ width: 480, height: 360, fromMs: T0 + 5_000, toMs: T0 + 55_000, timed: true, utc: true, lanes: ovPair(), theme: LIGHT_THEME, hoverX: 200, drag: { fromMs: T0 + 50_000, toMs: T0 + 10_000, kind: 'range' }, ...(f ?? {}) });

  cached = [
    cmp('overlay', 'runs', { runs, guides: all, pick: 31, hover: 33 }),
    cmp('diff', 'runs', { runs, diffView: true, pick: 31, hover: 12, guides: { half: true, one: false } }, 640, 360),
    cmp('both', 'updown', { lines: ud.lines, guides: { half: true, one: false, inlLimit: 0.2 }, pick: 20 }),
    cmp('code', 'drift', { drift, hover: 1 }),
    cmp('three', 'logs', { lines: [withId(lineOfSeries(sp, 'A', OKABE_ITO[0]), 'log:A'), withId(lineOfSeries(sn, 'B', OKABE_ITO[1]), 'log:B'), withId(lineOfSeries(su, 'A − B', OKABE_ITO[2], true), 'diff')], hover: 5, pick: 40 }),
    cmp('over', 'pair', { lines: pairLines(), cm, pick: 10, hover: 11, guides: { half: false, one: true } }, 640, 420),
    cmp('side', 'pair', { lines: pairLines(), cm, side: true, pick: 10 }, 900, 360),
    cmp('narrow', 'pair', { lines: pairLines(), cm, side: true, hover: 20 }, 380, 600),
    cmp('two', 'noise', { noise, pick: 31, hover: 40 }),
    { name: 'driftfit-model', kind: 'drift-model', build: (f) => driftModelList(dmIn(f)), input: (f) => ({ family: 'drift-model', input: dmIn(f) }) },
    { name: 'driftfit-aux', kind: 'drift-aux', build: (f) => auxList(auxIn(f)), input: (f) => ({ family: 'aux', input: auxIn(f) }) },
    {
      name: 'overview-logs', kind: 'overview',
      build: (f) => overviewChart(ovLogsIn(f)),
      input: (f) => ({ family: 'sweep', input: ovLogsIn(f) }),
    },
    {
      name: 'overview-pair', kind: 'overview',
      build: (f) => overviewChart(ovPairIn(f)),
      input: (f) => ({ family: 'sweep', input: ovPairIn(f) }),
    },
  ];
  return cached;
}
