// Types of the linearity stage of the INL & DNL analyser (step L4a of docs/inl-dnl/milestones.md; D8, D9, D10, D18,
// D22 of decisions.md; research-methods.md §2 and §4). The stage works on the visit tables of the steps, levels and
// pairs stages and is O(codes + visits), so it runs in one call.
import type { IdealFrom, IdealTyped, ResolvedIdeal } from './fullscale';

/** The ideal line from typed bits and full scale (D10): Q₀ = FSR/M or FSR/(M − 1), L₀[c] = zeroV + c·Q₀. */
export interface IdealSpec {
  bits: number;
  fullScaleV: number;
  /** `codes`: Q₀ = FSR/2^bits (IEEE 1241); `codes-1`: Q₀ = FSR/(2^bits − 1) (the step between the first and last code). */
  divisor: 'codes' | 'codes-1';
  /** Nominal output at code 0, V. */
  zeroV: number;
  /** +1 when the output rises with the code, −1 when it falls; null takes the sign of the terminal line. */
  sign: 1 | -1 | null;
}

export interface LinearitySettings {
  /** D9: pooled over the visits (default), or each run fitted onto the pooled levels (offset and gain) then pooled. */
  combine: 'pooled' | 'normalised';
  /** D8: a visit weighs by its readings (default) or every visit the same. */
  weights: 'readings' | 'visits';
  /** Runs whose visits make the result: the dominant dwell class (D20), every run, or a list of run indices. */
  runs: 'dominant' | 'all' | number[];
  /** The line the headline numbers use (D10: terminal based, the default, as datasheets do). */
  line: 'terminal' | 'best' | 'ideal';
  /** A whole typed ideal line (every value typed); used as it is. */
  ideal: IdealSpec | null;
  /** L13c (D25): without a whole `ideal`, assume the ideal line from the data (lib/inl/fullscale.ts), with the values
   *  in `typed` used in place of their guesses. Off by default here; the core turns it on. */
  assume?: boolean;
  typed?: IdealTyped | null;
  /** K6c (BL247): the bit model of the run model's design (bitweights.ts settings: bits, thermometer MSBs); binary
   *  with the bits of the largest code when absent. The core passes the bit-weight settings. */
  bitModel?: { bits: number | null; thermometerMsbs: number } | null;
}

/** One observation: a visit's mean at one code (a visit holding two codes gives one per code). */
export interface LinearityRecord {
  /** Index of the code's row (into the stage's code list) and the code. */
  row: number;
  code: number;
  /** The visit (or paired visit) and the run it belongs to (−1 outside every run). */
  visit: number;
  run: number;
  n: number;
  mean: number;
  /** Standard error of the visit's mean (batch means, research-methods.md §4). */
  se: number;
}

/** Where a bar's run-to-run term comes from (D23): none (one visit per code in the whole table: within-visit noise only),
 *  the code's own visits (two or more), or the run-to-run variance pooled over the table's codes with two or more visits. */
export type RunToRunFrom = 'within' | 'between' | 'pooled';

/** A code's level pooled over its visits (D8, D23). */
export interface PooledLevel {
  code: number;
  value: number;
  /** Standard uncertainty of the level as measured: within-visit noise and the run-to-run variation of the levels
   *  themselves (D23); used for the level bar, the ideal line and the offset and gain errors. */
  u: number;
  uFrom: RunToRunFrom;
  /** Welch–Satterthwaite degrees of freedom of `u` and its 95 % coverage factor (Student t). */
  df: number;
  k95: number;
  /** The same with the run-to-run term measured after each run's own line (each run fitted onto the pooled levels),
   *  so offset and gain drift between runs leave it out; used for INL and DNL against the measured lines (D23). */
  uShape: number;
  shapeFrom: RunToRunFrom;
  dfShape: number;
  k95Shape: number;
  /** Within-visit standard error of the pooled mean and its Welch–Satterthwaite degrees of freedom. */
  seWithin: number;
  dfWithin: number;
  /** Standard error from the spread of the visit means (NaN with one visit; v − 1 degrees of freedom). */
  seBetween: number;
  dfBetween: number;
  /** Two visits: half their difference ("run to run", D8); NaN otherwise. */
  runToRun: number;
  visits: number;
  readings: number;
  runs: number;
}

/** The run-to-run variation the table's bars carry (D23): standard deviations per visit pooled over the codes (or
 *  steps) measured in two or more runs, with their degrees of freedom; NaN without such codes. */
export interface RunToRunSummary {
  levelSdV: number;
  levelDf: number;
  /** After each run's own line. */
  shapeSdV: number;
  shapeDf: number;
  /** Of the steps between neighbouring codes, per run after its own line. */
  stepSdV: number;
  stepDf: number;
  /** Codes whose INL bar takes the run-to-run term from their own visits, from the pooled estimate, or has none. */
  codesOwn: number;
  codesPooled: number;
  codesWithinOnly: number;
  /** Pooled combination of runs that hold different codes: the difference from the normalised combination (offset and
   *  gain drift between runs moving some codes and not others) is in the INL and DNL bars. */
  driftTerm: boolean;
  /** BL291: the drift-corrected table's bars (levels, INL, DNL, ideal line, gain error) carry the drift model's
   *  coefficient uncertainty. */
  modelTerm?: boolean;
  /** K6c (BL247, BL244): the run model whose bars the measured lines' INL and the bit weights take (runModel.ts);
   *  absent with fewer than two runs fitted. */
  runModel?: RunModelSummary;
}

/** K6c: the run model in numbers: runs fitted (its df is runs − 1), the design's columns kept of the bit model, the
 *  run-to-run SD of the weights' change (√ of Σβ's diagonal, per kept column), ψ's SD and df, and the bit weights'
 *  standard uncertainties and df under the model (per weight as bitweights.ts lists them; null when not fitted). */
export interface RunModelSummary {
  runs: number;
  df: number;
  bits: number;
  thermometerMsbs: number;
  columns: number[];
  columnSdV: number[];
  psiSdV: number;
  dfPsi: number;
  weights: { uV: number[]; df: number[] } | null;
}

/** Steps between neighbouring measured codes (DNL spread over the codes a step spans, D10). */
export interface StepInfo {
  code: number;
  prevCode: number;
  /** Code difference, and whether codes inside it are missing from the data (span above the code step). */
  span: number;
  gap: boolean;
  deltaV: number;
}

export interface Extreme {
  code: number;
  /** For DNL: the code below the step. */
  prevCode: number;
  value: number;
  u: number;
  /** 95 % coverage factor of `u`. */
  k: number;
}

/** INL and DNL against one line, in that line's LSB. */
export interface LineResult {
  kind: 'terminal' | 'best' | 'ideal';
  /** LSB (V per code, signed: negative for an inverting output) and the line's value at code 0. */
  lsb: number;
  offsetV: number;
  /** Per step (`steps`): DNL and its standard uncertainty. */
  dnl: Float64Array;
  dnlU: Float64Array;
  /** Per level (`levels`): INL, its standard uncertainty, and INL in % of full scale (IEEE 1241 eq. 39). */
  inl: Float64Array;
  inlU: Float64Array;
  inlPctFs: Float64Array;
  /** 95 % coverage factors of `dnlU` and `inlU` (Student t, Welch–Satterthwaite degrees of freedom; D23);
   *  a step's from the runs' analysis of variance where they give one (K31, stepBars.ts). */
  dnlK: Float64Array;
  inlK: Float64Array;
  /** Pooled combination of runs holding different codes: DNL and INL minus those of the normalised combination, in
   *  LSB, a term of `dnlU` and `inlU`; null when not used. */
  dnlDrift: Float64Array | null;
  inlDrift: Float64Array | null;
  /** K6c: with the run model (`RunToRunSummary.runModel`), D23's INL bars as they were before it (per-code terms,
   *  codes independent), kept for the export and the checks; DNL keeps D23's `dnlU`, its factor `dnlK` joins the
   *  pooled-minus-normalised term as the INL's does (D23's factor in `dnlKD23`). */
  inlUD23?: Float64Array;
  inlKD23?: Float64Array;
  dnlKD23?: Float64Array;
  maxDnl: Extreme | null;
  maxInl: Extreme | null;
  /** √(mean DNL² over the steps) (IEEE 1241 eq. 45, over every measured step of a DAC). */
  rmsDnl: number;
}

/** Offset and gain error against the ideal line (research-methods.md §2; S3 §3.1–3.2). */
export interface IdealErrors {
  /** At the lowest measured code (the zero code when it was measured). */
  atCode: number;
  offsetV: number;
  offsetLsb: number;
  offsetPctFs: number;
  offsetU: number;
  gainV: number;
  gainLsb: number;
  gainPctFs: number;
  gainU: number;
}

export type Monotonicity = 'monotonic' | 'monotonic-inverting' | 'non-monotonic';

/** The linearity of one level table (a log, one run, N on P's codes, the differential). */
export interface LinearityTable {
  levels: PooledLevel[];
  steps: StepInfo[];
  /** Full scale used for % FS: the typed one, else the measured span |V_last − V_first|. */
  fullScaleV: number;
  fullScaleFrom: 'typed' | 'measured' | 'assumed';
  /** L13c: where each value of the ideal line comes from (typed or assumed from the data); null without an ideal line. */
  idealFrom: IdealFrom | null;
  terminal: LineResult | null;
  best: LineResult | null;
  ideal: LineResult | null;
  /** The chosen line (settings.line; terminal when the ideal is not typed). */
  chosen: LineResult | null;
  idealErrors: IdealErrors | null;
  monotonic: Monotonicity;
  /** Codes whose step goes against the line's direction (DNL ≤ −1). */
  nonMonotonicAt: number[];
  runToRun: RunToRunSummary;
}

export interface RunLinearity {
  run: number;
  included: boolean;
  full: boolean;
  dwellClass: number;
  table: LinearityTable;
  /** D9 normalised: the run's levels ≈ a + b · the pooled levels (identity when not fitted). */
  fit: { a: number; b: number; codes: number; fitted: boolean };
}

/** Run r − run `against` (the included run before it in time) over their common codes. */
export interface RunDifference {
  run: number;
  against: number;
  codes: number;
  medianV: number;
  maxAbsV: number;
  maxAbsCode: number;
  /** In the combined table's terminal LSB. */
  maxAbsLsb: number;
  /** Per common code: code, difference and its uncertainty from the two runs' within-visit SEs. */
  perCode: Array<{ code: number; diffV: number; u: number }>;
}

/** Spread of a code's level over the included runs (D9). */
export interface CodeSpread {
  code: number;
  runs: number;
  sd: number;
  range: number;
}

export interface LinearityResult {
  settings: LinearitySettings;
  /** The combined table (pooled or normalised, D9). */
  table: LinearityTable;
  /** Every run (included or not) on its own codes. */
  runs: RunLinearity[];
  differences: RunDifference[];
  spread: CodeSpread[];
  /** Largest spread over the codes, V and terminal LSB. */
  maxSpreadV: number;
  maxSpreadLsb: number;
  /** What the error bars include, in words. */
  uncertainty: string;
  notes: string[];
  ms: number;
  /** L13c (D25): the ideal line used (typed, assumed from the data, or both), with the guess and its reason. */
  idealUsed: ResolvedIdeal | null;
  /** K24b (BL297): the unit of its levels, `V/V` when the log is a ratio to its reference, and of a pair both sides are
   *  (absent: volts). Every field in V here is in it. */
  unit?: 'V/V';
}

/** Common mode against code (D18). */
export interface CommonMode {
  levels: PooledLevel[];
  median: number;
  min: number;
  max: number;
  /** Least-squares slope (V per code) and intercept at code 0. */
  slopeVPerCode: number;
  interceptV: number;
}

export interface PairLinearitySettings extends LinearitySettings {
  /** D18: the default differential is matched in time; `pooled` subtracts each side's pooled levels. */
  differential: 'matched' | 'pooled';
  /** The ideal line of the differential (the sides use `ideal`). */
  diffIdeal: IdealSpec | null;
  /** L13c: the differential's typed full scale and zero, used in place of those derived from the sides (D25). */
  diffTyped?: Pick<IdealTyped, 'fullScaleV' | 'zeroV'> | null;
  /** BL299: N's own typed ideal values (in N's codes); left out or null, N uses `typed` as P does. */
  nTyped?: IdealTyped | null;
}

/** BL245: one P run against the N run paired with it in time, the differential pooled separately on that pair of runs. */
export interface PooledRunLinearity {
  pRun: number;
  /** The N run holding most of the N visits the pair stage paired with this P run's visits, and how many. */
  nRun: number;
  paired: number;
  included: boolean;
  full: boolean;
  table: LinearityTable;
}

export interface PairLinearity {
  settings: PairLinearitySettings;
  /** Each side on its own codes; N also on P's codes (D22), where it falls as P rises, with N's ideal line carried over (BL245). */
  p: LinearityResult;
  n: LinearityResult;
  nOnP: LinearityTable;
  /** The differential P − N per code matched in time (with per-run results) and pooled separately (per run in `pooledRuns`). */
  matched: LinearityResult | null;
  pooled: LinearityTable | null;
  /** BL245: the pooled-separately differential per P run (with its paired N run), in P's run order. */
  pooledRuns: PooledRunLinearity[];
  /** The chosen one (settings.differential, pooled when nothing is matched). */
  differential: LinearityTable | null;
  commonMode: CommonMode | null;
  notes: string[];
  ms: number;
  /** L13c (D25): the differential's ideal line (from the sides' and the level relation, or typed). */
  diffIdealUsed: ResolvedIdeal | null;
  /** BL258: the differential's line from the sides' lines (typed or assumed) and the level relation, whatever is typed
   *  for the differential; null when a side has no line. The page offers it to fill in. */
  diffIdealSuggested: ResolvedIdeal | null;
}
