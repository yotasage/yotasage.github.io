// Types of the levels stage of the INL & DNL analyser (step L3a of docs/inl-dnl/milestones.md; D6, D9, D20 of
// decisions.md; research-steps.md §6–8). The stage works on the visit table of `StepsResult` and is cheap (O(V log V)
// for V visits plus the run alignment), so it runs in one call.

/** Settings of the levels stage (D6, D9, D20). */
export interface LevelSettings {
  /** Gap between sorted visit means that separates two levels, V; `auto` takes the natural break (§6.2). */
  threshold: 'auto' | number;
  /** A visit is long (clustered first) when it lasts at least this share of the dominant visit class's median length. */
  longFactor: number;
  /** Runs (and visits inside a run) whose dwell differs by this factor belong to another dwell class (D20). */
  dwellFactor: number;
  /** How runs are placed on one code axis: by the levels their visits fall in, by least squares over the visit means
   *  (run position, §6.3), or `auto`: by levels when the clustering is clear and the votes agree, else by position. */
  align: 'auto' | 'value' | 'position';
  /** D6: code of the lowest level (`up`) or of the highest (`down`), and the code step between levels. */
  firstCode: number;
  codeStep: number;
  direction: 'up' | 'down';
  /** Typed codes of the levels from the lowest voltage up; used when its length matches the number of levels. */
  codes: number[] | null;
  /** Count a step of about m (≥ 2) median steps between neighbouring levels as m − 1 codes that were never output. */
  fillGaps: boolean;
  /** BL240, BL257: the number of codes the source has (null: not typed). When the code axis falls short of it, steps of
   *  about m median steps count as m − 1 codes never output (as `fillGaps`, nearest a whole number first, only as many
   *  as are short), and the codes still short are named past the last code (`not-measured`, without a typed list). */
  expectedCodes: number | null;
  /** BL241: visits marked noisy that fill a run's hole exactly are placed there and make the level's value, weighted by
   *  their own σ (levelsNoisy.ts); off, they stay holes. */
  useNoisy: boolean;
  /** D20: level values from the runs of every dwell class instead of the dominant one only. */
  allClasses: boolean;
}

/** The levels stage's defaults (here, not in levels.ts, so the page reads them without the stage's code: B-JS, V6d). */
export const DEFAULT_LEVEL_SETTINGS: Readonly<LevelSettings> = Object.freeze({
  threshold: 'auto', longFactor: 0.5, dwellFactor: 3, align: 'auto', firstCode: 0, codeStep: 1, direction: 'up', codes: null, fillGaps: false, expectedCodes: null, useNoisy: false, allClasses: false,
} as LevelSettings);

/** The value clustering of the long visits' means (research-steps.md §6). */
export interface LevelClustering {
  /** Long visits clustered and the length (readings) that made a visit long. */
  long: number;
  minLen: number;
  /** Gaps between the sorted long means, ascending (for the chart of gaps). */
  gaps: Float64Array;
  threshold: number;
  /** g(i+1)/g(i) at the natural break; `clear` when ≥ 5 (or the threshold was typed). */
  ratio: number;
  clear: boolean;
  auto: boolean;
  /** Cluster centres (median of the members' means), ascending. */
  centres: Float64Array;
}

/** Why a run starts or ends where it does. */
export type RunCause = 'log-start' | 'log-end' | 'gap' | 'reset' | 'reversal' | 'jump' | 'dwell';

/** One pass of the staircase (D9, research-steps.md §7). */
export interface Run {
  /** Visit indices in time order (a turnaround visit can belong to two runs). */
  members: number[];
  /** Per member: its place on the code axis (index into `LevelsResult.levels`) and how many codes it holds (2 or more:
   *  one visit for several codes, DNL = −1). */
  levels: number[];
  spans: number[];
  /** +1 rising in voltage, −1 falling; `codeDirection` in code. */
  direction: 1 | -1;
  codeDirection: 1 | -1;
  firstCode: number;
  lastCode: number;
  /** Covers the code axis from end to end; otherwise which end is missing and why. */
  full: boolean;
  startCause: RunCause;
  endCause: RunCause;
  missingAtStart: number;
  missingAtEnd: number;
  /** The first visit is the last one of the run before (a turnaround that repeats its code). */
  sharedStart: boolean;
  /** Median visit length (readings) and time between visit starts (ms); `regular` when most visits keep it. */
  dwell: number;
  dwellMs: number;
  regular: boolean;
  /** Index into `LevelsResult.runClasses`. */
  dwellClass: number;
  startMs: number;
  endMs: number;
  readings: number;
  /** How the run was placed on the code axis and how well: share of agreeing votes, or cost ratio of the next best. */
  align: 'reference' | 'value' | 'position' | 'none';
  agreement: number;
  ambiguous: boolean;
  /** Steps against the run's direction inside it (non-monotonic codes) and members whose level disagrees with the value clustering. */
  disorder: number;
  conflicts: number;
}

/** D20: runs grouped by median dwell; `dominant` holds the most readings and makes the result by default. */
export interface RunClass {
  minDwell: number;
  maxDwell: number;
  medianDwell: number;
  runs: number;
  readings: number;
  dominant: boolean;
}

/** One code: a place on the code axis, from the lowest voltage up. */
export interface Level {
  code: number;
  /** n-weighted mean of its visits' means in the included runs, its standard error and the spread of those means. */
  value: number;
  se: number;
  spread: number;
  /** Every visit placed at this level (runs of every class), the runs that visit it, and the visits making `value`. */
  visits: number[];
  runs: number[];
  used: number;
  /** No visit holds it (a hole in the runs, or a gap filled by `fillGaps`). */
  measured: boolean;
  filled: boolean;
  /** Held by the same visit as the code below it in run order (two codes at one level). */
  shared: boolean;
  /** Rank of `value` among the measured levels (0 = lowest). */
  valueRank: number;
}

export type VisitRole = 'run' | 'outside-run' | 'unmatched' | 'noisy' | 'empty' | 'unaligned' | 'excluded';

export interface VisitAssignment {
  role: VisitRole;
  /** Index into `levels` (−1 when none) and into `runs` (the first run holding it, −1 when none). */
  level: number;
  run: number;
  /** Value cluster of the visit (−1 when none). */
  cluster: number;
}

/** D6: a code whose level lies at or below the code before it (value order disagrees with run order). */
export interface NonMonotonic {
  code: number;
  prevCode: number;
  deltaV: number;
  /** In median steps. */
  steps: number;
}

/** Missing-code reports: a step of about m median steps (`gap`), a code no visit holds (`not-measured`), two codes at one visit (`shared`). */
export interface MissingCodes {
  kind: 'gap' | 'not-measured' | 'shared';
  /** The codes concerned (for `gap`: the codes that would lie inside; empty when the step is not near a whole number). */
  codes: number[];
  /** Codes of the measured levels on either side. */
  below: number;
  above: number;
  steps: number;
  filled: boolean;
}

export interface LevelsResult {
  settings: LevelSettings;
  /** L12a (D6): set when a time → code file gave the codes (`codelog.ts`). */
  codeLog?: import('./codelog').CodeLogReport;
  /** Median |step| of the edges (V), used to read the run steps, and median step between neighbouring levels. */
  edgeStepV: number;
  levelStepV: number;
  clustering: LevelClustering;
  runs: Run[];
  runClasses: RunClass[];
  /** From the lowest voltage up. */
  levels: Level[];
  /** One per visit of the steps result. */
  visits: VisitAssignment[];
  nonMonotonic: NonMonotonic[];
  missing: MissingCodes[];
  /** Notes in words (typed list length mismatch, near ties). */
  notes: string[];
  /** BL240, BL257: the typed code count against the code axis (null when none is typed). */
  expected?: ExpectedCodes | null;
  /** BL876: what the code axis rests on, for the page's notes in its own words (null without an aligned run). */
  axis?: AxisSupport | null;
  ms: number;
}

/** BL875/BL876: the code axis against the value clustering and the runs that reach every code. */
export interface AxisSupport {
  /** Positions of the code axis the runs span (before filled gaps). */
  positions: number;
  /** Levels of the value clustering when it is clear, else 0. */
  clusters: number;
  /** Aligned runs of the dominant dwell class, and those of them that reach every position (full). */
  runs: number;
  full: number;
  /** Under a quarter of at least 4 runs are full: the axis's ends rest on very few runs. */
  few: boolean;
  /** Visits that last several dwells at a level where most runs' visits last one, held to one code (BL875). */
  held: number;
}

/** BL240, BL257: the typed code count against what the runs show (the page says it in its own words). */
export interface ExpectedCodes {
  codes: number;
  /** Positions of the code axis the runs span (before any gap is filled): more than `codes` when the levels found exceed it. */
  found: number;
  /** Codes counted inside steps of about m median steps, and codes still short, named past the last code. */
  filled: number;
  end: number;
}
