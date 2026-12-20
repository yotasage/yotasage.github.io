/**
 * V3a: the golden cases of the chart builders. Every chart kind on the frame is built on fixed fixtures (the 3-bit
 * table of results.test.ts, the owner-like synth pair of arch.test.ts, the synth ADCs of adc.test.ts) with picks,
 * guides, limits, carries, polynomials and comparisons switched on in at least one case each. `canonicalItems` writes a
 * display list as one canonical JSON line per item (nested clips flattened with their path), so a golden dump compares
 * item by item and its SHA-256 (golden-charts.json, checked by golden.test.ts) catches any change of a default list.
 * Test support only: never imported by the page. V3b's cases (compare, noise, driftfit, overview) are in goldenCasesB.ts.
 * Usage: `scripts/harness/inl/golden-charts.mjs` (dump, compare, write the hashes).
 */
import type { DisplayItem, DisplayList } from '../../plotter/scene/list';
import { analyseHistogram } from '../adc/histogram';
import { adcLevels, rampCodes, sineCodes } from '../adc/synth';
import { DEFAULT_ADC_SETTINGS } from '../adc/types';
import { allanOf, allanPlan, allanResult, analyseArch } from '../arch';
import { analyseBitWeights } from '../bitweights';
import { findLevels } from '../levels';
import { analyseLinearity } from '../linearity';
import type { LineResult, LinearityTable } from '../linearityTypes';
import { defaultSelection, selectionMask } from '../selection';
import { detectSteps } from '../steps';
import { ownerPairSpec, synthPair, synthView } from '../synth';
import { adcChartData, adcList, type AdcChartInput } from '../chart/adc';
import { allanData, allanList, bitsData, bitsList, carryMarks, polyOverlays, type AllanInput, type BitsInput } from '../chart/arch';
import { resultsList, resultsSeries, type ResultsInput, type ResultsKind } from '../chart/results';
import { LIGHT_THEME } from '../chart/theme';
import { limitGuides } from '../limitPath';
import type { ChartStyle, ChartView } from './frame';
import { goldenCasesB } from './goldenCasesB';
import type { FigureInput } from '../export/pyspec/index';

/** What a case's builder returns: the list, and (from V3a) the traces and panels of the frame. */
export interface GoldenChart {
  list: DisplayList;
  traces?: readonly { id: string }[];
  panels?: readonly unknown[];
}

export interface GoldenCase {
  /** `<kind>-<variant>`, the dump's file name and the hash file's key. */
  name: string;
  /** The chart kind (`transfer`, `inl`, `dnl`, `hist`, `adc-hist`, `adc-trans`, `bits`, `allan`, …). */
  kind: string;
  build(frame?: { view?: ChartView; style?: ChartStyle; ownLegend?: boolean }): GoldenChart;
  /** P6a: the builder's input with the frame and its family, for the Python spec builders (P6b-1: every case). */
  input?(frame?: { view?: ChartView; style?: ChartStyle }): FigureInput;
}

/** A 3-bit DAC measured at codes 0…7 without `missing`, 1 mV per code, the mid-scale step 0.2 LSB short (results.test.ts). */
function table3(missing: number[] = []): LinearityTable {
  const codes = [0, 1, 2, 3, 4, 5, 6, 7].filter((c) => !missing.includes(c));
  const value = (c: number) => c * 1e-3 - (c >= 4 ? 0.2e-3 : 0);
  const levels = codes.map((code) => ({ code, value: value(code), u: 1e-6, readings: 100, visits: 2, runs: 2 }));
  const steps = codes.slice(1).map((code, i) => ({ code, prevCode: codes[i], span: code - codes[i], gap: code - codes[i] > 1, deltaV: value(code) - value(codes[i]) }));
  const lsb = (value(7) - value(0)) / 7;
  const inl = Float64Array.from(codes, (c) => (value(c) - c * lsb) / lsb);
  const dnl = Float64Array.from(steps, (st) => st.deltaV / st.span / lsb - 1);
  const line: LineResult = {
    kind: 'terminal', lsb, offsetV: 0, dnl, dnlU: dnl.map(() => 0.01), inl, inlU: inl.map(() => 0.01), inlPctFs: inl,
    dnlK: dnl.map(() => 2), inlK: inl.map(() => 2), dnlDrift: null, inlDrift: null, maxDnl: null, maxInl: null, rmsDnl: 0,
  } as unknown as LineResult;
  return { levels, steps, chosen: line, terminal: line, best: null, ideal: null } as unknown as LinearityTable;
}

/** The owner-like pair's P log, 64 codes, two runs (arch.test.ts). */
function owner() {
  const spec = ownerPairSpec({ codes: 64, dwell: 60, runs: 2, filesPerLog: 1 });
  spec.p.drift = undefined;
  const view = synthView(synthPair(spec).p.truth);
  const mask = selectionMask(view, defaultSelection());
  const steps = detectSteps(view, mask);
  const levels = findLevels(steps);
  const res = analyseLinearity(steps, levels);
  const bw = analyseBitWeights(res);
  const plan = allanPlan(view, mask, steps, levels);
  const allan = allanResult(plan.specs.map((s) => allanOf(view, s)), plan);
  const arch = analyseArch({ table: res.table, bitWeights: bw, steps, levels, allan });
  return { res, bw, arch };
}

const RW = { code: 'Code', level: 'Level', residual: 'Residual (LSB)', inl: 'INL', dnl: 'DNL', dnlValue: 'DNL', count: 'Steps', line: 'end-point line', majorCarry: 'major carry' };
const RW_CARRY = { ...RW, carry: (m: { kind: string; index: number }) => `${m.kind === 'carry' ? 'bit' : 'segment'} ${m.index}` };
const AW = { code: 'Code', count: 'Samples', ideal: 'ideal density', dnl: 'DNL', inl: 'INL', missing: 'missing codes', line: 'end-point line' };
const BW = { y: 'Weight error (LSB)', cat: (c: { kind: string; index: number }) => `b${c.index}`, residual: 'Left (LSB)', code: 'Code' };
const BN = { combined: 'All runs', run: (r: number) => `Run ${r + 1}`, change: (r: number, a: number) => `Run ${r + 1} − Run ${a + 1}` };
const LW = { x: 'τ (s)', y: 'Deviation (V)', adev: 'Allan', bm: 'batch', white: 'white', min: 'minimum 1 µV at 2 s' };
const BLUE = '#0072B2';

let cached: GoldenCase[] | null = null;

/** Every case (V3a's, then V3b's of goldenCasesB.ts), built lazily once (the fixtures take a second). */
export function goldenCases(): GoldenCase[] {
  if (cached) return cached;
  const O = owner();
  const so = resultsSeries(O.res.table, '95')!;
  const su = resultsSeries(O.res.table, 'u')!;
  const t3 = resultsSeries(table3(), '95')!;
  const t3m = resultsSeries(table3([3]), '95')!;
  const t3mm = resultsSeries(table3([3, 5]), 'u')!;
  const marks = carryMarks(O.arch.carries);
  const ov = polyOverlays(O.arch.poly, [2, 3], (n, e) => `${n}: ${(e * 100).toFixed(1)} %`);
  const none = { half: false, one: false };
  const all = { half: true, one: true, inlLimit: 0.3, dnlLimit: 0.25 };
  const soV = resultsSeries(O.res.table, '95', 'v')!;
  const soP = resultsSeries(O.res.table, 'u', 'pctfs')!;
  const gR = limitGuides({ inl: null, dnl: null, inlForm: { unit: 'pctfs', rows: [{ from: 0, to: 20, v: 0.15 }, { from: 40, to: 63, v: 0.4 }] } }, O.res.table);
  const kRanges = { ...gR, inlPath: gR.inlPath && { ...gR.inlPath, name: 'INL limit per code range (% FS)' } };
  const kCurve = limitGuides({ inl: null, dnl: null, dnlForm: { curve: true, rows: [{ from: 1, to: 1, v: 0.3 }, { from: 32, to: 32, v: 0.26 }, { from: 63, to: 63, v: 0.35 }] } }, O.res.table);
  const resIn = (kind: ResultsKind, s: typeof so, extra: Record<string, unknown>, w: number, h: number, f?: object): ResultsInput =>
    ({ width: w, height: h, kind, series: s, theme: LIGHT_THEME, colour: BLUE, guides: none, pick: null, hover: null, words: RW, ...extra, ...(f ?? {}) }) as ResultsInput;
  const res = (name: string, kind: ResultsKind, s: typeof so, extra: Record<string, unknown>, w = 640, h = 320): GoldenCase => ({
    name: `${kind}-${name}`,
    kind,
    build: (f) => resultsList(resIn(kind, s, extra, w, h, f)),
    input: (f) => ({ family: 'results', input: resIn(kind, s, extra, w, h, f) }),
  });
  const t8 = adcLevels({ bits: 8, seed: 11, dnlSigma: 0.08, bowLsb: 0.6, missing: [77] });
  const sine = analyseHistogram(sineCodes(t8, { n: 200_000, amplitudeLsb: 130, centreLsb: 127.8, seed: 12 }), null, { ...DEFAULT_ADC_SETTINGS });
  const t6 = adcLevels({ bits: 6, seed: 3, dnlSigma: 0.05 });
  const ramp = analyseHistogram(rampCodes(t6, { n: 50_000, fromLsb: -1, toLsb: 64, seed: 4 }), null, { ...DEFAULT_ADC_SETTINGS, input: 'ramp' });
  const dSine = adcChartData(sine, 'terminal', 1.96);
  const dSineBest = adcChartData(sine, 'best-fit', 1);
  const dRamp = adcChartData(ramp, 'terminal', 1.96);
  const adcIn = (kind: 'hist' | 'trans', data: typeof dSine, pick: number | null, hover: number | null, w: number, h: number, f?: object): AdcChartInput =>
    ({ width: w, height: h, kind, data, theme: LIGHT_THEME, colour: BLUE, words: AW, pick, hover, ...(f ?? {}) });
  const adc = (name: string, kind: 'hist' | 'trans', data: typeof dSine, pick: number | null, hover: number | null, w = 900, h = 360): GoldenCase => ({
    name: `adc-${kind}-${name}`,
    kind: `adc-${kind}`,
    build: (f) => adcList(adcIn(kind, data, pick, hover, w, h, f)),
    input: (f) => ({ family: 'adc', input: adcIn(kind, data, pick, hover, w, h, f) }),
  });
  const bErr = bitsData(O.bw, 'error', '95', BN)!;
  const bChg = bitsData(O.bw, 'change', 'u', BN)!;
  const al = allanData(O.arch, null)!;
  const bitsIn = (data: typeof bErr, hover: number | null, f?: object): BitsInput => ({ width: 640, height: 360, data, theme: LIGHT_THEME, colour: BLUE, words: BW, hover, ...(f ?? {}) });
  const bits = (name: string, data: typeof bErr, hover: number | null): GoldenCase => ({ name: `bits-${name}`, kind: 'bits', build: (f) => bitsList(bitsIn(data, hover, f)), input: (f) => ({ family: 'bits', input: bitsIn(data, hover, f) }) });
  const alIn = (f?: object): AllanInput => ({ width: 640, height: 360, data: al, theme: LIGHT_THEME, colour: BLUE, words: LW, hover: 1, ...(f ?? {}) });
  cached = [
    res('owner', 'transfer', so, { pick: so.codes[20], hover: so.codes[21] }),
    res('3bit-missing', 'transfer', t3m, {}, 480, 280),
    res('owner-all', 'inl', so, { guides: all, pick: so.codes[10], hover: so.codes[12], poly: ov, compare: { series: su, label: 'pooled' } }),
    res('3bit-missing', 'inl', t3m, { guides: { half: true, one: false } }, 480, 280),
    res('owner-carries', 'dnl', so, { guides: all, pick: 32, hover: 17, words: RW_CARRY, carries: marks }),
    res('3bit-gaps', 'dnl', t3mm, { hover: 4 }, 480, 280),
    res('owner-all', 'hist', so, { guides: all, pick: 32 }),
    res('3bit', 'hist', t3, {}, 480, 280),
    adc('sine', 'hist', dSine, 100, 120),
    adc('ramp', 'hist', dRamp, null, 30, 640, 320),
    adc('narrow', 'hist', dSine, null, null, 150, 300),
    adc('sine', 'trans', dSine, 100, 120),
    adc('narrow', 'trans', dSineBest, null, null, 150, 300),
    bits('error', bErr, 2),
    bits('change', bChg, null),
    { name: 'allan-mid', kind: 'allan', build: (f) => allanList(alIn(f)), input: (f) => ({ family: 'allan', input: alIn(f) }) },
    // K15 (BL264, BL273): the INL in mV with a limit per code range in % FS, the DNL in % FS with a curve limit.
    res('owner-volts-ranges', 'inl', soV, { guides: { half: true, one: true, ...kRanges }, pick: soV.codes[10] }),
    res('owner-pctfs-curve', 'dnl', soP, { guides: { half: true, one: false, ...kCurve }, words: RW_CARRY, carries: marks }),
    ...goldenCasesB(),
  ];
  return cached;
}

function canonicalValue(v: unknown): unknown {
  if (typeof v === 'number') return Number.isFinite(v) ? (Object.is(v, -0) ? '-0' : v) : String(v);
  if (ArrayBuffer.isView(v) && !(v instanceof DataView)) return { [v.constructor.name]: Array.from(v as unknown as ArrayLike<number>, (x) => canonicalValue(x)) };
  if (Array.isArray(v)) return v.map(canonicalValue);
  if (v && typeof v === 'object') {
    const o: Record<string, unknown> = {};
    for (const k of Object.keys(v).sort()) if ((v as Record<string, unknown>)[k] !== undefined) o[k] = canonicalValue((v as Record<string, unknown>)[k]);
    return o;
  }
  return v;
}

/** One canonical JSON line per item, `path` the item's place (`7`, `9.3` for the 4th item of the clip at 9). */
export function canonicalItems(list: DisplayList): { path: string; json: string }[] {
  const out: { path: string; json: string }[] = [{ path: 'size', json: JSON.stringify([list.width, list.height]) }];
  const walk = (items: readonly DisplayItem[], prefix: string) => {
    items.forEach((it, i) => {
      const path = prefix ? `${prefix}.${i}` : String(i);
      if (it.k === 'clip') {
        out.push({ path, json: JSON.stringify(canonicalValue({ k: 'clip', x: it.x, y: it.y, w: it.w, h: it.h, n: it.items.length })) });
        walk(it.items, path);
      } else out.push({ path, json: JSON.stringify(canonicalValue(it)) });
    });
  };
  walk(list.items, '');
  return out;
}

/** The whole list as one canonical text (what the hash is taken of). */
export const canonicalText = (list: DisplayList): string => canonicalItems(list).map((r) => `${r.path}\t${r.json}`).join('\n');
