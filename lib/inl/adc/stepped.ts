/**
 * Step L11a: an ADC driven by a stepped input (a source or DMM log with an input column and a code column, research-
 * methods.md §3, IEEE 1241 6.2's servo idea offline). Readings are cut into steps where the input moves by more than
 * `groupTol` from one reading to the next (`auto`: 8 × the median move, so a held input with meter noise stays one step;
 * an exact source setting splits on any change). Per step the share p_k of readings with code ≥ k, interpolated
 * linearly between the steps; T[k] is that curve's balance point (its ½ crossing for symmetric noise), see
 * `steppedLevels`. O(readings + steps + codes + the codes each step spans).
 *
 * Uncertainty: each share is binomial, p(1 − p)/n, carried through the trapezoid weights; steps coarser than the
 * transition add the step's dx²/12. Levels are taken as independent unless `correlated` (K21: levelCov.ts); with
 * `level: 'half'` each level is the ½ crossing fitted locally (crossing.ts), and sweeps both ways give a hysteresis.
 */

import { CODE_TOL, forRanges, resolveCodes, scanCodes, type Ranges } from './histogram';
import { halfLevels } from './crossing';
import { hysteresisOf } from './hysteresis';
import { bandedCov } from './levelCov';
import { codesFall, stepGroups, steppedLevels, type StepGroup } from './stepLevels';
import { AdcError, transitionsResult, type LevelCov } from './transitions';
import type { AdcReason, AdcResult, AdcSettings, AdcStepped } from './types';

export * from './stepLevels';

/**
 * The stepped test of an input column and a code column. `codeOf(i)` gives reading i's code (NaN when no code reading
 * is paired with it); the readings are taken in the ranges' order (time order).
 */
export function analyseStepped(input: ArrayLike<number>, codeOf: (i: number) => number, ranges: Ranges, settings: AdcSettings): AdcResult {
  const n = input.length;
  const codes = new Float64Array(n).fill(NaN);
  let unmatched = 0;
  forRanges(n, ranges, (i) => {
    const c = codeOf(i);
    if (input[i] === input[i] && c === c) codes[i] = c;
    else unmatched++;
  });
  const scan = scanCodes(codes, ranges);
  if (!scan.whole) throw new AdcError('No reading of the input is paired with a whole-number code.');
  const { bits, codeMin } = resolveCodes(scan.lo, scan.hi, settings.bits, settings.codeMin);
  const m = 2 ** bits;
  const xs: number[] = [];
  const ks: number[] = [];
  let outside = 0;
  forRanges(n, ranges, (i) => {
    const c = codes[i];
    if (c !== c) return;
    const r = Math.round(c);
    if (Math.abs(c - r) > CODE_TOL) return;
    if (r < codeMin || r >= codeMin + m) {
      outside++;
      return;
    }
    xs.push(input[i]);
    ks.push(r - codeMin);
  });
  const { groups, tol } = stepGroups(Float64Array.from(xs), Int32Array.from(ks), settings.groupTol);
  if (groups.length < 2) throw new AdcError('The input never steps: a stepped test needs at least two input steps.');
  // K21: on an inverting ADC the codes fall as the input rises: the levels are found along −input and turned back.
  const falls = codesFall(groups);
  const levelsOf = (gs: StepGroup[], correlated: boolean) => {
    const along = falls ? gs.map((g) => ({ ...g, x: -g.x })) : gs;
    const { t, u, unresolved, gs: sorted, weights } = settings.level === 'half' ? halfLevels(along, m) : steppedLevels(along, m);
    if (falls) for (let k = 1; k < m; k++) t[k] = -t[k];
    const { cov, cut } = correlated ? bandedCov(sorted, weights, u) : { cov: { kind: 'independent', u } as LevelCov, cut: false };
    return { t, u, unresolved, cov, cut };
  };
  const { t, unresolved, cov, cut } = levelsOf(groups, settings.correlated);
  const tr = transitionsResult(t, cov, bits, codeMin, 'input', true, settings);
  const hysteresis = hysteresisOf(groups, codeMin, m, tr.terminal.lsb, (gs) => levelsOf(gs, true));
  const per = groups.map((g) => g.n).sort((a, b) => a - b);
  let from = Infinity;
  let to = -Infinity;
  for (const g of groups) {
    from = Math.min(from, g.x);
    to = Math.max(to, g.x);
  }
  const stepped: AdcStepped = { steps: groups.length, perStep: per[(per.length - 1) >> 1], groupTol: tol, inputFrom: from, inputTo: to, matched: xs.length, unmatched, unresolved, hysteresis };
  const notes: AdcReason[] = [];
  if (unmatched) notes.push({ key: 'adc-unmatched', params: { count: unmatched } });
  if (tr.notFound.length) notes.push({ key: 'adc-not-found', params: { count: tr.notFound.length, first: tr.notFound[0], last: tr.notFound[tr.notFound.length - 1] } });
  if (tr.missing.length) notes.push({ key: 'adc-missing', params: { count: tr.missing.length } });
  if (tr.nonMonotonic?.length) notes.push({ key: 'adc-nonmonotonic', params: { count: tr.nonMonotonic.length } });
  if (unresolved) notes.push({ key: 'adc-unresolved', params: { count: unresolved } });
  if (cut) notes.push({ key: 'adc-corr-cut', params: { band: cov.kind === 'banded' ? cov.bw : 0 } });
  if (scan.nonInteger || outside) notes.push({ key: 'adc-dropped', params: { nonInteger: scan.nonInteger, outside } });
  return { mode: 'stepped', settings: { ...settings, mode: 'stepped', bits, codeMin }, histogram: null, stepped, transitions: tr, dropped: { nonInteger: scan.nonInteger, outside }, notes };
}
