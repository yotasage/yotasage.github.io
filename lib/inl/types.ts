/**
 * Types of the INL & DNL analyser's engine (docs/inl-dnl/architecture.md §2, decisions D4, D5, D11, D19). Framework-free.
 *
 * A file is read once into a **part**; parts in time order form a **log** (one instrument channel over time: `A0`,
 * `A1`, … form log `A`); a **log view** is the log's parts joined end to end, copied once. Every time is Float64
 * milliseconds: since the epoch when the part has a time origin (the HMC8012 header's date), else after the log's
 * first reading. A log's meter clock correction (D19) is kept beside it and applied for display and pairing only.
 */

/** The version of the analyser's settings object (`InlSettingsV1`, filled by later steps). */
export const INL_SETTINGS_VERSION = 1;

/** Flags are one bit each per reading; bit 7 also takes every flag text past the eighth. */
export const MAX_FLAG_BITS = 8;
/** Every flag kind: the selection's default leaves all flagged readings out (D11). */
export const ALL_FLAGS = 0xff;

/** What the reader knew about the file beyond its readings. */
export interface PartSource {
  /** The `lib/waveforms` reader (`rsHmcLog`, `delimited`, …). */
  reader: string;
  /** The dataset format (`csv`, `tsv`, …). */
  format: string;
  /** Vendor and model, e.g. `Rohde & Schwarz HMC8012`. */
  instrument?: string;
  /** The file's header fields in order (`Logging Interval` → `1.000 s`). */
  header: Record<string, string>;
  /** The reader's warnings (skipped lines, flagged rows, header count against rows). */
  warnings: string[];
}

/** A column of a file as the reader gives it. */
export interface FileColumn {
  name: string;
  unit: string;
  values: Float64Array;
}

/** K21 (BL401): a column kept beside the measured one, for an ADC test whose input and codes are in one file. */
export interface PartColumn extends FileColumn {
  kind: 'code' | 'input';
}

/** One file, read once (D4). */
export interface Part {
  /** File name + size + last modified: the read stage's cache key. */
  id: string;
  fileName: string;
  bytes: number;
  lastModified: number | null;
  sha256?: string;
  /** The measured channel's name and unit (`DCV`, `V`). */
  channel: string;
  unit: string;
  /** The file's other value channels, which another read can choose. */
  otherChannels: string[];
  /** K21 (BL401): the other columns kept with their values (adc/columns.ts); absent when the file has no code column. */
  columns?: PartColumn[];
  /** The readings (always Float64, D3); a field that is not a number is NaN. */
  values: Float64Array;
  /** Ms since the epoch per reading when the file has a time origin, else null. */
  tAbsMs: Float64Array | null;
  /** Seconds after the part's first reading (the reader's X). */
  tRelS: Float64Array;
  /** A bit per flag kind (`flagNames[bit]`), 0 = clean. */
  flags: Uint8Array;
  flagNames: string[];
  /** Readings with any flag, and readings that are not numbers. */
  flagged: number;
  nanCount: number;
  /** First and last reading in ms since the epoch, null without a time origin. */
  startMs: number | null;
  endMs: number | null;
  /** Median time between readings, s (0 when the file has no times). */
  intervalS: number;
  source: PartSource;
  /** D5: `A` and 0 for `A0.CSV`, `log_` and 3 for `log_003.txt`; null index when the name ends in no number. */
  stem: string;
  index: number | null;
}

/**
 * D19: a log's meter clock correction. The log's times on the reference clock are
 * `t + offsetMs + ratePpm·1e-6·(t − refMs)`, with `refMs` the log's first reading when null. B's meter clock running
 * 8 h 02 min 53 s ahead of A's is `offsetMs = −28 973 000` on B. `auto` is true while the value is the tool's own.
 */
export interface LogClock {
  offsetMs: number;
  ratePpm: number;
  refMs: number | null;
  auto: boolean;
}

/** Why a part is where it is in the grouping (D5), for the page to say in words. */
export type GroupReason =
  /** The part starts a log (its stem's first part, or the first after a split). */
  | { kind: 'first'; part: string; stem: string }
  /** The part continues the log: same stem and unit, starts `gapMs` after the previous part ends. */
  | { kind: 'continues'; part: string; after: string; gapMs: number; outOfNameOrder: boolean }
  /** Same stem, but it starts more than a day after the previous part: a log of its own. */
  | { kind: 'gap'; part: string; after: string; gapMs: number }
  /** Same stem, but its times overlap the previous part's: a log of its own. */
  | { kind: 'overlap'; part: string; after: string; overlapMs: number }
  /** No time origin: joined end to end in the order of the names' numbers. */
  | { kind: 'no-time'; part: string; after: string | null }
  /** Moved, split or joined by hand. */
  | { kind: 'edited'; part: string };

/** One instrument channel over time: parts in time order (D4, D5). */
export interface Log {
  /** `log:` + name; names are unique. */
  id: string;
  name: string;
  /** Part ids in order. */
  parts: string[];
  reasons: GroupReason[];
  clock: LogClock;
}

/** A log's parts joined end to end (copied once, or the part's own arrays for a one-part log). */
export interface LogView {
  log: string;
  n: number;
  values: Float64Array;
  /** Ms since the epoch when `timed`, else ms after the log's first reading; on the log's own clock. */
  tMs: Float64Array;
  timed: boolean;
  /** Bits by `flagNames`, the union of the parts' flag texts in order of first appearance. */
  flags: Uint8Array;
  flagNames: string[];
  /** Sample index where each part begins (a part boundary always ends a step segment). */
  partStarts: Int32Array;
  partIds: string[];
  /** Median time between readings, ms. */
  intervalMs: number;
  /** BL877: every part is Instrument control's own file (`#Logged By;… PC clock`): the stamps are the PC's clock, the
   *  same for every meter, with the header's `#UTC Offset` in minutes (null when it gives none or the parts differ). */
  pcClock?: PcClock | null;
  /** K24b (BL297): `V/V` when the values are a ratio to a reference log (absent: the meter's own, volts). */
  unit?: 'V/V';
}

/** BL877: a log stamped by a PC's clock (`pcClockOf` in logs.ts). */
export interface PcClock {
  utcOffsetMin: number | null;
}

/** A time gap or a part boundary in a log view. */
export interface Gap {
  /** The first sample after the gap. */
  at: number;
  fromMs: number;
  toMs: number;
  kind: 'time' | 'part';
}

/** The chosen part of a log (D11): a time range, excluded ranges and the flags whose readings are left out. */
export interface Selection {
  /** Inclusive range in the times the mask is made against; ±Infinity for all. */
  fromMs: number;
  toMs: number;
  /** Excluded time ranges [from, to], inclusive. */
  exclusions: Array<[number, number]>;
  /** Readings with `flags & flagMask` set are left out; `ALL_FLAGS` by default, 0 lets them all in. */
  flagMask: number;
}

/** The kept samples as sorted, disjoint ranges [starts[i], ends[i]). */
export interface SampleMask {
  n: number;
  starts: Int32Array;
  ends: Int32Array;
  kept: number;
  /** Why the others were left out (a sample counts once, in this order: not a number, range, exclusion, flag). */
  dropped: { nan: number; range: number; excluded: number; flagged: number };
}

// ── Steps (L2: lib/inl/steps.ts, settling.ts; D7, D11, D20, D21) ─────────────────────────────────────────────────────

/** Settling (D7): automatic trims from the edge-aligned readings, or fixed seconds at each end of a visit. */
export type SettlingSetting = { mode: 'auto'; tolLsb: number } | { mode: 'fixed'; leadS: number; trailS: number };

/** The steps stage's settings (part of its cache key). */
export interface StepSettings {
  /** Median window in readings, 2…32; `auto`: 5 (less when the jumps are under 15 readings apart), then clamp(⌊d_min/3⌋, 2, 32) with d_min the 5th percentile of the visit lengths. */
  w: number | 'auto';
  /** Threshold in standard deviations of the score (8). */
  k: number;
  /** Minimum step in the log's unit; `auto`: 0.2 × the median step of the candidates. */
  minStep: number | 'auto';
  settling: SettlingSetting;
  /** Readings beyond this many robust σ of a visit's median are left out of its mean (5). */
  clipSigma: number;
  /** A time step over this many median intervals ends a segment (5). */
  gapFactor: number;
  /** D21: add the edges the schedule expects but the detector did not find (a visible choice, off by default). */
  placeOnSchedule: boolean;
}

/** The steps stage's defaults (here, not in steps.ts, so the page reads them without the stage's code: B-JS, V6d). */
export const DEFAULT_STEP_SETTINGS: Readonly<StepSettings> = Object.freeze({
  w: 'auto', k: 8, minStep: 'auto', settling: { mode: 'auto', tolLsb: 0.1 }, clipSigma: 5, gapFactor: 5, placeOnSchedule: false,
} as StepSettings);

/** A detected (or, with `placeOnSchedule`, placed) step between two readings. */
export interface Edge {
  /** The first reading of the new level. */
  at: number;
  tMs: number;
  /** Signed step: median of w readings after − median of w before. */
  stepV: number;
  /** |score| ÷ its noise threshold. */
  strength: number;
  /** A flagged reading lies within ±w (a hint that confirms the edge, D11). */
  flagged: boolean;
  placed: boolean;
  /** D21: on the fitted schedule, off it, or no schedule covers it. */
  schedule: 'on' | 'off' | 'none';
}

/** Why the samples between two detection domains end a segment. */
export type BoundaryKind = 'part' | 'gap' | 'excluded' | 'flagged';

/** A stretch between edges or boundaries. `transitional`: shorter than max(2, w); `flagged`: no settled reading the selection keeps. */
export interface Segment {
  start: number;
  end: number;
  kind: 'visit' | 'transitional' | 'flagged';
  /** Index into `StepsResult.visits`, −1 for the others. */
  visit: number;
}

/** Quality bits of a visit (shown as chips, never silent). */
export const VISIT_DRIFTING = 1;
export const VISIT_NOISY = 2;
export const VISIT_OUTLIERS = 4;
export const VISIT_FLAGGED = 8;
export const VISIT_FEW = 16;
export const VISIT_OFF_SCHEDULE = 32;
/** Starts or ends at a boundary (part, gap, exclusion, the log's ends) rather than at an edge: possibly a cut visit. */
export const VISIT_CUT = 64;
/** L7b: left out by hand (a `VisitEdit` of kind `exclude`); the levels stage and the pairs leave it out. */
export const VISIT_EXCLUDED = 128;

/** L7b: a hand edit of one log's visits, applied in order after the steps stage (visitEdits.ts). Each is keyed by a time on
 *  the log's own clock (ms), not by a visit index, so it still finds its visit after the steps stage runs again:
 *  `exclude` leaves out the visit holding `atMs`, `split` cuts the visit holding `atMs` at the reading there, `merge`
 *  joins the visit holding `atMs` with the next one. An edit that finds no visit is counted as missed. */
export interface VisitEdit {
  kind: 'exclude' | 'split' | 'merge';
  atMs: number;
}

/** One stay at a level, with the statistics of its settled readings (research-steps.md §5). */
export interface Visit {
  start: number;
  end: number;
  startMs: number;
  endMs: number;
  /** The settled range after the lead and trail trims (and flagged readings next to the edges). */
  settledStart: number;
  settledEnd: number;
  /** Settled readings kept by the selection and the clipping; `clipped` beyond clipSigma, `flaggedOut` left out by the flag filter. */
  n: number;
  clipped: number;
  flaggedOut: number;
  mean: number;
  median: number;
  sigma: number;
  /** Standard error of the mean by batch means (b = ⌈√n⌉), σ/√n when there are fewer than four batches. */
  se: number;
  nEff: number;
  rho1: number;
  tauInt: number;
  /** Drift inside the visit, unit/s, and σ about that line. */
  slope: number;
  sigmaSlope: number;
  /** Signed step into the visit (NaN when it starts at a boundary). */
  stepIn: number;
  quality: number;
  /** Index into `StepsResult.classes`. */
  dwellClass: number;
}

/** D20: visits grouped by length (a factor of 3 apart is another class); `dominant` holds the most readings. */
export interface DwellClass {
  minLen: number;
  maxLen: number;
  medianLen: number;
  visits: number;
  readings: number;
  dominant: boolean;
}

/** D21: steps every `periodMs`, edge k at `phaseMs + k · periodMs` (on the log's own clock). */
export interface StepSchedule {
  dwellClass: number;
  /** The common visit length (± 1 reading) and the share of the class's visits that have it. */
  lengthReadings: number;
  share: number;
  periodMs: number;
  phaseMs: number;
  firstK: number;
  lastK: number;
  /** RMS of the on-schedule edges' times about the line, ms. */
  residualMs: number;
  onSchedule: number;
  /** Indices into `edges` of the edges within the schedule's span that are off it. */
  off: number[];
  /** Times the schedule expects an edge where none was found. */
  missingMs: number[];
  placed: number;
}

/** The average edge-aligned response on one side of the visits (research-steps.md §4). */
export interface AlignedResponse {
  /** Per offset j = 0 … J: median and 10–90 % band of (x − level)/(other level − level), the remaining fraction of the step. */
  median: Float64Array;
  p10: Float64Array;
  p90: Float64Array;
  /** Per offset: share of visits with |z| > 3 and the median z signed toward the other level. */
  outside: Float64Array;
  zMedian: Float64Array;
  visits: number;
}

export interface SettlingProfile {
  /** Offsets 0 … J. */
  J: number;
  lead: AlignedResponse;
  trail: AlignedResponse;
  /** The z-score rule: the first offset from which three in a row are settled. */
  leadRule: number;
  trailRule: number;
  /** Exponential fit A·e^(−j/τ) of the median lead response (readings), null when it settles within a reading. */
  tauReadings: number | null;
  amplitude: number | null;
  /** Readings after the first reading of the new level until within `tolLsb` (fit), and the time from the edge (+½ reading). */
  settleReadings: number | null;
  settleS: number | null;
  tolLsb: number;
  /** Suggested trims in readings: max(rule, fit) at the start, the rule at the end. */
  leadTrim: number;
  trailTrim: number;
}

/** What the slices of the steps job report while they run. */
export interface StepsProgress {
  stage: 'noise' | 'scan' | 'segments' | 'settling' | 'visits';
  pass: number;
  done: number;
  total: number;
}

/** K2 (BL518): one band of visit lengths, those from `from` readings up (to the next band's `from`), with its own trims. */
export interface TrimBand {
  from: number;
  /** Median length and number of the band's visits (cut ones too). */
  medianLen: number;
  visits: number;
  lead: number;
  trail: number;
}

export interface StepsResult {
  /**
   * Settings with every `auto` resolved. The trims are those of the band with the most readings; with visits of two
   * dwells or more (settlingBands.ts) `bands` holds each band's, and a visit takes those of the band of its length.
   */
  resolved: { w: number; k: number; minStep: number; leadTrim: number; trailTrim: number; bands?: TrimBand[]; passes: number; settling: 'auto' | 'fixed' };
  /** Noise scale σ_d per block of `blockSize` readings (MAD of first differences). */
  noise: { blockSize: number; sigma: Float64Array; min: number; median: number; max: number };
  /** Detection domains (kept stretches, joined over short flagged gaps) and why each one after the first starts. */
  domains: Array<{ start: number; end: number; after: BoundaryKind | null }>;
  edges: Edge[];
  segments: Segment[];
  visits: Visit[];
  classes: DwellClass[];
  schedule: StepSchedule | null;
  settling: SettlingProfile;
  /** K27a (BL891): each band's profile, in the order of `resolved.bands` (left out with one band, whose is `settling`). */
  settlingBands?: SettlingProfile[];
  /** Milliseconds per stage. */
  timings: Record<string, number>;
  /** L7b: the hand edits applied after the stage (`VisitEdit`), left out when there were none. */
  visitEdits?: { applied: number; missed: number };
}
