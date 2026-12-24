// BL760: a formula's error is a code with its values. Every way a formula can fail: the English message is word for word
// what it was before (typed here, not read from the words' file), the core's reply carries the code and the values, and
// the Norwegian sentence takes the same values and leaves no placeholder open.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { PlotDataset } from './data/dataset';
import { detectTimeAxis } from './data/timeAxis';
import { FormulaError, formulaErrorParams } from './formulaError';
import { evaluateWaveformExpression } from './math';
import { evaluateCatalogFormula } from './worker/studioJobs';
import { en, nb } from '../ui/i18n/plotterFormula';

const X = Float64Array.from({ length: 1200 }, (_, i) => i);
const BACK = X.map((v, i) => (i < 600 ? v : v - 600));
const ctx = (x: Float64Array) => ({ x, channels: new Map([['a', x.map((v) => Math.sin(v))], ['b', x.map((v) => Math.cos(v))]]) });

const CASES: [expression: string, why: string, english: string, x?: Float64Array][] = [
  ['"a', 'openQuote', 'Unterminated string literal at position 0'],
  ['a + [b', 'openBracket', 'Unterminated bracketed channel reference at position 4'],
  ['a # b', 'badChar', 'Unexpected character "#" at position 2'],
  ['', 'empty', 'Expression cannot be empty.'],
  ['a + vout', 'unknownSignal', 'Unknown signal "vout". Click a signal chip below to insert an exact name.'],
  ['(a + b', 'noParen', 'Missing closing parenthesis ")"'],
  ['abs(a', 'noParenIn', 'Missing ")" in abs(...)'],
  ['ch("a"', 'noParenAfterCh', 'Missing ")" after ch(...)'],
  ['ch(1)', 'chName', 'ch(...) expects a quoted signal name, e.g. ch("V(out)")'],
  ['a +', 'endedEarly', 'Unexpected token "end of expression"'],
  ['a + )', 'badToken', 'Unexpected token ")"'],
  ['a b', 'trailing', 'Unexpected trailing token "b"'],
  ['sin()', 'oneArgument', 'sin() requires at least one argument.'],
  ['atan2(a)', 'arguments', 'atan2(y, x) requires 2 arguments.'],
  ['pow(a)', 'arguments', 'pow(a, b) requires 2 arguments.'],
  ['min(a)', 'arguments', 'min(a, b) requires 2 arguments.'],
  ['max(a)', 'arguments', 'max(a, b) requires 2 arguments.'],
  ['clamp(a, 1)', 'arguments', 'clamp(sig, lo, hi) requires 3 arguments.'],
  ['if(a, 1)', 'arguments', 'if(cond, thenVal, elseVal) requires 3 arguments.'],
  ['bandpass(a, 1)', 'arguments', 'bandpass(sig, fLow, fHigh) requires 3 arguments.'],
  ['lowpass(a)', 'cutoff', 'lowpass(sig, fc) requires cutoff frequency fc.'],
  ['highpass(a)', 'cutoff', 'highpass(sig, fc) requires cutoff frequency fc.'],
  ['delay(a)', 'shift', 'delay(sig, dt) requires shift amount dt.'],
  ['xcorr(a, 1)', 'twoSignals', 'xcorr(a, b) needs two signals.'],
  ['2 * xcorr(a, b)', 'ownAxisWhole', 'xcorr() gives values over its own X (lag or frequency), so it must be the whole formula.'],
  ['xcorr(a, b)', 'ownAxisKept', 'This formula gives values over its own X (lag or frequency); it is kept as a dataset of its own.'],
  ['xcorr(a, b)', 'rising', 'The X values must rise for this function.', BACK],
  ['xcorr(a, b)', 'fewSamples', 'xcorr() needs at least 4 samples.', X.slice(0, 3)],
  ['tfmag(a, b, 100)', 'segment', 'The segment length must be a power of two from 16 to 16384.'],
  ['tfmag(a, b)', 'fewForTransfer', 'The transfer function needs at least 32 samples.', X.slice(0, 5)],
];

function caught(f: () => unknown): FormulaError {
  try {
    f();
  } catch (err) {
    assert.ok(err instanceof FormulaError, String(err));
    return err;
  }
  throw new Error('no error');
}
const filled = (dict: Record<string, string>, p: Record<string, string>) => dict[`plotter.formula.${p.why}`].replace(/\{(\w+)\}/g, (all, k: string) => p[k] ?? all);

function judge(err: FormulaError, why: string, english: string): void {
  assert.equal(err.why, why, english);
  assert.equal(err.message, english);
  const p = formulaErrorParams(err)!;
  assert.ok(Object.values(p).every((v) => typeof v === 'string'));
  assert.equal(filled(en, p), err.message);
  const no = filled(nb, p);
  assert.ok(no !== err.message && !/[{}]/.test(no), no);
  for (const [k, v] of Object.entries(p)) if (k !== 'why') assert.ok(no.includes(v), `${no}: ${v}`);
}

test('every error of a formula: its code, the English sentence as it was, the Norwegian one with the same values', () => {
  for (const [expression, why, english, x] of CASES) judge(caught(() => evaluateWaveformExpression(expression, ctx(x ?? X))), why, english);
  assert.equal(formulaErrorParams(new Error('other')), undefined);
});

test('a family read where it has no single value', () => {
  const ds = (id: string, x: number[], runs?: number) => ({
    id, name: id, runLabel: id, time: detectTimeAxis(Float64Array.from(x)), xName: 'Time', xUnit: 's', warnings: [], precisionSetting: 'f64', precision: 'f64', maxError: 0, source: { format: 'csv' },
    channels: [{ id, name: id, unit: 'V', kind: 'analog', values: Float64Array.from(x), precision: 'f64' }],
    ...(runs ? { sweep: { params: [], from: 'index', runs: Array.from({ length: runs }, (_, k) => ({ start: k * 2, count: 2, label: `run ${k + 1}`, values: [] })) } } : {}),
  }) as unknown as PlotDataset;
  const plain = ds('p', [0, 1, 2]);
  judge(caught(() => evaluateCatalogFormula('f - p', [plain, ds('f', [0, 1, 0, 1], 2)], [], plain)), 'family',
    '"f" is a family of 2 runs, so it has no single value at each X of this formula\'s record. Combine it with traces of its own file, or with a family of the same runs.');
});
