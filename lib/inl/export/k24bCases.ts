/**
 * K24b's figures as look cases (k27bCases.ts `caseOf`), for check-py.mjs, check-tex.mjs and the unit tests: BL292, the
 * Drift model chart with a change per run: a binary DAC whose top bit moved, one with thermometer segments and drift
 * beside it (many categories, so some names are left out on a narrow figure), and the chart low in a combined figure.
 * BL297: charts in volts drawn for a ratio to a reference log (`ratio`), their axes, legends and readouts in V/V.
 * Test support only: never imported by the page.
 */
import { LIGHT_THEME } from '../chart/theme';
import { driftModelData, type DriftModelInput } from '../chart/driftfit';
import { OKABE_ITO } from '../chart/theme';
import { analyseDrift, withTimes, type DriftResult } from '../drift';
import type { RunChange } from '../driftRuns';
import { findLevels } from '../levels';
import { analyseLinearity, levelRecords, runMeta } from '../linearity';
import { goldenCases } from '../plot/goldenCases';
import { defaultSelection, selectionMask } from '../selection';
import { detectSteps } from '../steps';
import { synthLog, synthView, type LevelShift, type SynthLogSpec, type SynthStep } from '../synth';
import type { FigureSize } from './figures';
import { caseOf, goldenPart, PLAIN, stackOf } from './k27bCases';
import { stackPage } from './stack';
import type { LookCase } from './lookCases';
import type { FigureInput } from './pyspec/index';

const up: SynthStep = { kind: 'run', dir: 1, dwell: 40 };
const partial: SynthStep = { kind: 'run', dir: 1, dwell: 40, stopAfter: 21 * 40 };

export interface ChangeLog {
  d: DriftResult;
  runs: ReadonlyArray<{ startMs: number; endMs: number }>;
}

/** A 5-bit log of three runs, the last partial, each run's levels moved by `shifts`, and its drift model. */
export function changeLog(shifts: LevelShift[] | undefined, runChange?: RunChange, thermometerMsbs = 0, drift?: SynthLogSpec['drift']): ChangeLog {
  const log = synthLog({
    name: 'D', seed: 4, startMs: Date.UTC(2026, 11, 1, 8), intervalMs: 1000, noText: true,
    dac: { codes: 32, zeroV: 0.1, lsbV: 0.02, bitErrorsV: [0.0004, -0.0003, 0.0006, -0.0005, 0.0012] },
    steps: [up, up, partial], runShifts: shifts, noise: { whiteV: 3e-6, ppm: 0, flickerV: 0 }, drift, settleTauS: 0.05,
  });
  const view = synthView(log.truth);
  const st = detectSteps(view, selectionMask(view, defaultSelection()));
  const levels = findLevels(st);
  const lin = { runs: 'all' as const, bitModel: { bits: 5, thermometerMsbs } };
  const pooled = analyseLinearity(st, levels, lin);
  const recs = withTimes(levelRecords(st, levels), (v) => (st.visits[v].startMs + st.visits[v].endMs) / 2);
  return { d: analyseDrift(recs, runMeta(levels), lin, pooled, runChange ? { runChange } : {}, 1), runs: levels.runs };
}

const top = (offsetV: number, v: number): LevelShift => ({ offsetV, bitsV: [0, 0, 0, 0, v] });
export const TOP_SHIFTS: LevelShift[] = [top(60e-6, -90e-6), top(-20e-6, 50e-6), top(-40e-6, 40e-6)];

export function changeInput(l: ChangeLog, interval: '95' | 'u' = '95', extra: Partial<DriftModelInput> = {}): DriftModelInput {
  return {
    width: 760, height: 440, data: driftModelData(l.d, l.runs, interval)!, theme: LIGHT_THEME, colour: OKABE_ITO[0], hover: null,
    words: { time: 'Time since the first visit (h)', o: 'o(t) (V)', g: 'g(t) (µV per code)', tRef: 'reference time', run: (n) => `run ${n}`, change: 'Change per run (V)', cat: (c) => (c.kind === 'offset' ? 'offset' : c.kind === 'segment' ? `S${c.index}` : `b${c.index}`) },
    ...extra,
  };
}

let cached: LookCase[] | null = null;
export function k24bCases(): LookCase[] {
  if (cached) return cached;
  const MODEL = goldenCases().find((q) => q.kind === 'drift-model')!.name;
  const bin: FigureInput = { family: 'drift-model', input: changeInput(changeLog(TOP_SHIFTS, 'auto')) };
  const seg: FigureInput = { family: 'drift-model', input: changeInput(changeLog(TOP_SHIFTS, 'bits', 3, { codePoly: { offsetV: [2e-3, -6e-4], gainV: [8e-6], c0: 15.5 } }), 'u') };
  const at = (id: string, fi: FigureInput, preset: 'screen' | 'ieee-single' | 'thesis-a4') => caseOf(`k24b-${id}`, MODEL, fi, { width: 760, height: 440 }, PLAIN, preset);
  const low = stackOf('combined', [goldenPart('inl-owner-all', 'inl', 0, 'a', { poly: undefined, compare: undefined, carries: undefined }), goldenPart(MODEL, 'model', 1, 'b', { data: (bin.input as DriftModelInput).data, words: (bin.input as DriftModelInput).words })], false, true);
  const s = low.input as FigureSize;
  // BL297: one golden chart in volts per family, and the drift model above, as a ratio's.
  const RATIO = ['transfer-owner', 'inl-owner-volts-ranges', 'compare-noise-two', 'driftfit-aux'];
  const ratio = goldenCases().filter((g) => RATIO.includes(g.name) && g.input).map((g) => {
    const fi = g.input!();
    const { width, height } = fi.input as FigureSize;
    const words = g.name === 'driftfit-aux' ? { words: { x: 'T (°C)', y: 'Level (V)', fit: 'fit' } } : {};
    return caseOf(`k24b-ratio-${g.name}`, g.name, { ...fi, input: { ...fi.input, ...words, ratio: true } } as FigureInput, { width, height }, PLAIN, 'screen');
  });
  const model = at('ratio-model', { ...bin, input: { ...bin.input, ratio: true } } as FigureInput, 'screen');
  return (cached = [...ratio, model, at('change', bin, 'screen'), at('change', bin, 'ieee-single'), at('segments', seg, 'thesis-a4'), at('segments', seg, 'ieee-single'), caseOf('k24b-low', 'combined', low, { width: s.width, height: s.height }, PLAIN, 'ieee-double', (q) => stackPage(q, 2))]);
}
