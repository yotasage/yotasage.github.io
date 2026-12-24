/**
 * Step L11a (D16, D24): the ADC tests' types. Arrays are indexed by code − `codeMin` (0 … M − 1, M = 2^bits): a
 * code's width and DNL at its own index, transition level T[k] (the input where the output moves from code k − 1 to
 * k, IEEE 1241) and INL at index k = 1 … M − 1 (index 0 is NaN). Histogram levels are in LSB of the ideal code width
 * (T[1] = 0.5 and T[M − 1] = M − 1.5 by the terminal normalisation), stepped levels in the input column's unit.
 */

/** The ADC test a log holds. */
export type AdcMode = 'histogram' | 'stepped';
/** The histogram's input signal (IEEE 1241 6.3 ramp, 6.4 sine). */
export type AdcInput = 'ramp' | 'sine';
/** The analyser's three modes (L11b's switch): what `detect.ts` guesses for a log. */
export type InlMode = 'dac-staircase' | 'adc-histogram' | 'adc-stepped';

/** A reason with its numbers, for the page's words (the same shape as hints.ts and fullscale.ts). */
export interface AdcReason<K extends string = string> {
  key: K;
  params: Record<string, number | string>;
}

export interface AdcSettings {
  /** `auto`: from `detect.ts` (a DAC staircase gives no ADC result). */
  mode: 'auto' | AdcMode;
  /** Histogram input; `auto` from the shape of the inner bins (`guessInput`). */
  input: 'auto' | AdcInput;
  /** Resolution; null: the fewest bits that hold the codes seen. */
  bits: number | null;
  /** The lowest code; null: 0, or −2^(bits − 1) when a code is negative. */
  codeMin: number | null;
  /** The headline line (both are always computed). */
  line: 'terminal' | 'best-fit';
  /** Stepped: an input change larger than this starts a new step; `auto`: 8 × the median change between readings. */
  groupTol: 'auto' | number;
  /** K21 (BL444): the ADC's full scale (all 2^bits code widths) in the input's unit, > 0; null: assumed from the data
   *  (D48). */
  fullScale: number | null;
  /** K21 (BL444): the input at the low end of the ADC's range, where the lowest code's ideal width begins, in the
   *  input's unit (0 for 0 … FS, −FS/2 for ± FS/2); null: not known, no offset error. */
  rangeLow: number | null;
  /** K21 (BL445): a histogram's sine as typed: its amplitude (peak, > 0), its centre (null: not known, no offset error)
   *  and the amplitude's standard uncertainty (null: exact), in the full scale's unit. Used when the input is a sine. */
  sine: { amplitude: number; centre: number | null; u: number | null } | null;
  /** K21 (BL445): a histogram's ramp as typed: its lowest and highest input and the span's standard uncertainty. */
  ramp: { from: number; to: number; u: number | null } | null;
  /** K21 (BL402): a sine histogram's sine also fitted to its codes in time (the readings must be sampled evenly). */
  sineFit: boolean;
  /** K21 (BL403): a stepped test's level: `mean`, the balance point of the shares (the ½ crossing for symmetric noise),
   *  or `half`, the ½ crossing fitted locally (adc/crossing.ts; for skewed noise; needs about 6 steps in the noise). */
  level: 'mean' | 'half';
  /** K21 (BL403): a stepped test's neighbouring levels with the covariance of the readings they share (adc/levelCov.ts;
   *  K31: the default), else taken as independent. Changes the uncertainties only. */
  correlated: boolean;
}

export const DEFAULT_ADC_SETTINGS: AdcSettings = Object.freeze({ mode: 'auto', input: 'auto', bits: null, codeMin: null, line: 'terminal', groupTol: 'auto', fullScale: null, rangeLow: null, sine: null, ramp: null, sineFit: false, level: 'mean', correlated: true }) as AdcSettings;

/** A largest |value| and where. */
export interface AdcExtreme {
  k: number;
  code: number;
  value: number;
  u: number;
}

/** DNL and INL on one line through the transition levels (IEEE 1241 eq. 37–45). */
export interface AdcLine {
  kind: 'terminal' | 'best-fit';
  /** The line T(k) = offset + k·lsb in the levels' unit; lsbU the slope's standard uncertainty from the levels'
   *  covariance (H1b: the terminal line's Var(T_b − T_a)/(b − a)², the best fit's slope variance). */
  lsb: number;
  lsbU: number;
  offset: number;
  /** K21: the line at the first transition (k = 1), its u, and its covariance with the slope. */
  first: number;
  firstU: number;
  firstLsbCov: number;
  /** Per code (index), NaN at the end codes and where a level is missing; in LSB of `lsb`. */
  dnl: Float64Array;
  dnlU: Float64Array;
  /** Per transition (index 1 … M − 1), NaN where not found; in LSB. */
  inl: Float64Array;
  inlU: Float64Array;
  maxDnl: AdcExtreme | null;
  maxInl: AdcExtreme | null;
  /** IEEE 1241 eq. 45 over the codes with a DNL. */
  rmsDnl: number;
}

export interface AdcTransitions {
  bits: number;
  codeMin: number;
  /** Codes, 2^bits. */
  m: number;
  unit: 'lsb' | 'input';
  /** T[k] and its standard uncertainty (counts binomial), index 0 NaN. */
  t: Float64Array;
  tU: Float64Array;
  terminal: AdcLine;
  bestFit: AdcLine;
  /** Codes with terminal DNL ≤ −0.9 (IEEE 1241 eq. 44). */
  missing: number[];
  /** Stepped only: codes whose upper transition lies below the lower one (null for a histogram, which assumes monotonic). */
  nonMonotonic: number[] | null;
  /** Transitions the data do not reach (stepped input outside them). */
  notFound: number[];
  /** H1b (D47, D48): the gain error on both lines, or why there is none. */
  gain: AdcGain;
  /** K21 (BL402, BL444): the offset error on both lines against the typed range, or why there is none. */
  offset: AdcOffset;
}

/** One line's gain error (D48): its span T[1] … T[M − 1] against the ideal M − 2 code widths, in LSB of the ideal
 *  width and in % of the full scale M·Q, with the standard uncertainties from the line's slope. */
export interface AdcGainLine {
  lsb: number;
  lsbU: number;
  gainLsb: number;
  gainU: number;
  pctFs: number;
  pctFsU: number;
}

/** The gain error of a stepped test against the typed full scale (K21, BL444: `from` is `typed`), else the one assumed
 *  from the data (M × the terminal LSB snapped to a common value within 0.5 %, as D25 assumes a DAC's), or why there is none: `gain-hist` (a histogram's levels are
 *  scaled by its end transitions), `gain-ends` (the input does not reach both end transitions), `gain-fs` (no common
 *  full scale within 0.5 %), `gain-clip` (K21: the typed input does not fill both end codes). */
export type AdcGain =
  | { kind: 'gain'; from: 'typed' | 'assumed'; fullScale: number; fullScaleRaw: number; q: number; terminal: AdcGainLine; bestFit: AdcGainLine }
  | { kind: 'none'; why: AdcReason<'gain-hist' | 'gain-ends' | 'gain-fs' | 'gain-clip'> };

/** K21 (BL402, BL444): one line's offset error, its first transition (the line at k = 1) less the ideal one (half an
 *  ideal LSB above `rangeLow`): in the input's unit, in ideal LSB and in % of full scale. Positive: the transitions come
 *  at a higher input than ideal. `g` and `vos` are IEEE 1241's static gain and offset, G = Q·(M − 2)/(T[M − 1] − T[1])
 *  and V_os = T₁ − G·T[1] (eq. 37, 38) on the terminal line; on the best-fit line the same two formulas with that line's
 *  slope and first transition. */
export interface AdcOffsetLine {
  offset: number;
  offsetU: number;
  offsetLsb: number;
  offsetLsbU: number;
  pctFs: number;
  pctFsU: number;
  g: number;
  gU: number;
  vos: number;
  vosU: number;
}

/** The offset error, or why there is none: `offset-hist` (a histogram's levels are on the code scale), `offset-range`
 *  (no `rangeLow` typed), `offset-centre` (the sine's centre is not typed), and gain's `gain-ends`, `gain-fs` and `gain-clip`. */
export type AdcOffset =
  | { kind: 'offset'; rangeLow: number; t1Ideal: number; q: number; terminal: AdcOffsetLine; bestFit: AdcOffsetLine }
  | { kind: 'none'; why: AdcReason<'offset-hist' | 'offset-range' | 'offset-centre' | 'gain-ends' | 'gain-fs' | 'gain-clip'> };

export interface AdcSine {
  /** In LSB: the amplitude A, the centre C on the code scale and its offset from mid-scale (M − 1)/2. */
  amplitudeLsb: number;
  amplitudeU: number;
  centreLsb: number;
  offsetLsb: number;
  offsetU: number;
  /** How far the sine reaches past T[1] and T[M − 1], LSB (0: the end is not clipped). */
  overdriveLowLsb: number;
  overdriveHighLsb: number;
}

/** K21 (BL402, BL445): a histogram's levels in the input's unit from its typed amplitude or span. `positioned` false:
 *  the sine's centre is not known, so the levels are counted from it. The DNL and INL are the result's own. */
export interface AdcKnownInput {
  positioned: boolean;
  /** T[k] and u per index 1 … M − 1, index 0 NaN. */
  t: Float64Array;
  tU: Float64Array;
  /** The mean code width on each line, and the line at k = 0. */
  terminal: Pick<AdcLine, 'lsb' | 'lsbU' | 'offset'>;
  bestFit: Pick<AdcLine, 'lsb' | 'lsbU' | 'offset'>;
}

/** K21 (BL402): the sine fitted to the codes in time (adc/sineFit.ts), or why there is none: `fit-few` (too few readings
 *  in a row) or `fit-no-sine` (no single sine sampled evenly fits them). Its amplitude and offset are in codes, so the
 *  ADC's own gain is in them; the histogram's are in LSB between the end transitions. */
export type AdcSineFit =
  | {
    kind: 'fit';
    amplitudeLsb: number;
    amplitudeU: number;
    centreLsb: number;
    /** From mid-scale (M − 1)/2, as `AdcSine`. */
    offsetLsb: number;
    offsetU: number;
    /** Cycles in the readings fitted, and per reading. */
    cycles: number;
    cyclesPerSample: number;
    /** RMS of the residual over the readings used, in codes. */
    residualLsb: number;
    /** Readings looked at (from reading `from` on), used, and left out where the sine reaches an end code. */
    samples: number;
    used: number;
    clipped: number;
    from: number;
  }
  | { kind: 'none'; why: AdcReason<'fit-few' | 'fit-no-sine'> };

export interface AdcHistogram {
  input: AdcInput;
  inputFrom: 'typed' | 'assumed';
  /** `guessInput`'s reason (also when typed). */
  inputReason: AdcReason<'input-sine' | 'input-ramp' | 'input-few-codes'>;
  counts: Float64Array;
  /** Samples counted, inner samples (codes 1 … M − 2), the ideal inner count per code (ramp; for a sine the mean). */
  total: number;
  inner: number;
  hIdeal: number;
  lowestSeen: number;
  highestSeen: number;
  /** Both end bins hold samples (the input overdrives the ADC, IEEE 1241 6.3, 6.4). */
  clipped: { low: boolean; high: boolean };
  sine: AdcSine | null;
  /** Ramp: the input's span in LSB on the code scale (T[1] = 0.5). */
  ramp: { fromLsb: number; toLsb: number } | null;
  /** The DNL resolution reached at 99 % confidence (Doernberg et al. eq. 2.8 for a sine; Z/√H_ideal for a ramp), LSB. */
  beta99Lsb: number;
  /** K21: the levels in the input's unit; null without a typed amplitude or span, or when an end code is empty. */
  known: AdcKnownInput | null;
  /** K21: the sine fitted in time; null when not asked for (`sineFit`) or the input is a ramp. */
  fit: AdcSineFit | null;
}

/** K21 (BL403): the hysteresis of a stepped test, or why there is none: `hyst-one-way` (the input went one way only;
 *  the steps each way) or `hyst-no-common` (no transition was found both ways). All in the input's unit. */
export type AdcHysteresis =
  | {
    kind: 'hysteresis';
    steps: { up: number; down: number };
    /** The transition levels with the input going up and going down (NaN where not found), and H = up − down. */
    up: { t: Float64Array; u: Float64Array };
    down: { t: Float64Array; u: Float64Array };
    h: Float64Array;
    hU: Float64Array;
    /** Transitions found both ways, the largest |H| and the mean H with their u. */
    compared: number;
    max: AdcExtreme;
    mean: number;
    meanU: number;
    /** The terminal line's |LSB|, for H in LSB. */
    lsb: number;
  }
  | { kind: 'none'; why: AdcReason<'hyst-one-way' | 'hyst-no-common'> };

export interface AdcStepped {
  /** Input steps found, readings per step (median), the tolerance used, the input range covered. */
  steps: number;
  perStep: number;
  groupTol: number;
  inputFrom: number;
  inputTo: number;
  /** Readings paired with a code, readings without one (no code reading near in time, or not a whole number). */
  matched: number;
  unmatched: number;
  /** Transitions with fewer than three steps inside them (share strictly between 0 and 1): the step's dx²/12 is in their uncertainty. */
  unresolved: number;
  /** K21 (BL403): up and down sweeps apart. */
  hysteresis: AdcHysteresis;
  /** K23 (BL407): what each step read, for the step table's CSV and the script that starts from it. */
  readings: AdcStepReadings;
}

/** K23: the steps in time order: `x` the mean input of step j; its codes `code[i]`, read `n[i]` times, are at i from
 *  `start[j]` to `start[j + 1]` − 1, ascending. */
export interface AdcStepReadings {
  x: Float64Array;
  start: Int32Array;
  code: Int32Array;
  n: Int32Array;
}

/** Readings left out of the codes (not whole numbers, outside the code range). */
export interface AdcDropped {
  nonInteger: number;
  outside: number;
}

export interface AdcResult {
  mode: AdcMode;
  settings: AdcSettings;
  histogram: AdcHistogram | null;
  stepped: AdcStepped | null;
  transitions: AdcTransitions;
  dropped: AdcDropped;
  /** Notes for the page: `adc-not-clipped` (low/high, lowest/highest code seen), `adc-few-samples` (β99 over 0.5 LSB),
   *  `adc-missing`, `adc-dropped` (not whole, outside), and for a stepped test `adc-unmatched`, `adc-not-found`,
   *  `adc-nonmonotonic`, `adc-unresolved` (counts), and with `correlated` `adc-corr-cut` (K21:
   *  the noise spans so many codes that covariances of levels further apart than `band` codes are left out). */
  notes: AdcReason[];
}
