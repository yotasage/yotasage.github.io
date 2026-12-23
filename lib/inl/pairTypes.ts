/**
 * Types of the INL & DNL analyser's pairs and clocks stage (step L3b; D18, D19; docs/inl-dnl/research-steps.md §9).
 * Framework-free.
 */
import type { LevelsResult } from './levelTypes';
import type { Evidence } from './pairChance';
import type { LogClock, LogView, SampleMask, StepsResult } from './types';

/** One log as the pair stage sees it: its view, steps and levels, and the selection the steps stage used. */
export interface PairSide {
  view: LogView;
  steps: StepsResult;
  levels: LevelsResult;
  /** Readings the selection keeps (all non-NaN readings when absent). */
  mask?: SampleMask;
}

export interface ClockSettings {
  /** Edges of the reference log taken into the vote (evenly spread): the vote is this × the other log's edges
   *  comparisons, linear in the edges (pairVote.ts). */
  maxVoteEdges: number;
  /** Vote peaks refined by matching edges. */
  candidates: number;
  /** An edge matches the other log's nearest edge within this many reading intervals. */
  matchIntervals: number;
  /** The matched edges must be at least this share of the smaller edge count, else the header clocks are used. */
  minMatchShare: number;
  /** `auto`: keep the rate only when it is significant (3 SE) and moves the alignment by more than half a reading. */
  rate: 'auto' | 'never';
  /** D19 fallback: the clock (`LogClock.offsetMs`, ms) used on the header clocks when edges cannot be matched. */
  fallbackOffsetMs: number;
}

/** One refined vote peak. */
export interface ClockCandidate {
  /** Other clock − reference clock (ms), the median of the matched edges' differences. */
  aheadMs: number;
  votes: number;
  matched: number;
  /** Matched edges whose sign relation is the majority's and whose steps agree in size (relative to each log's median step). */
  agree: number;
  relation: 'same' | 'opposite';
  rmsReadings: number;
}

/** D19: the other log's clock onto the reference log's clock, from matched edges or the header clocks. */
export interface ClockFit {
  method: 'edges' | 'header';
  /** BL577: both logs are stamped by a PC's clock (Instrument control's own files): `clock` is that clock (the UTC
   *  offsets' difference, no rate), not a vote's; the edges matched at it are still reported (the page says nothing of it). */
  known?: 'pc-clock';
  /** For the other log: time on the reference clock = t + offsetMs + ratePpm·1e-6·(t − refMs). */
  clock: LogClock;
  /** Other clock − reference clock (ms) at the matched edges' centre (−clock.offsetMs), for the chip. */
  aheadMs: number;
  edges: { ref: number; other: number; matched: number; share: number };
  /** Vote bin (the larger reading interval, ms), the best merged bin's votes and the best outside it. */
  vote: { binMs: number; peak: number; next: number };
  candidates: ClockCandidate[];
  /** K30 (BL714): what the edges say for the match against two logs that share nothing (pairChance.ts; not for a known clock). */
  chance?: Evidence;
  /** Step signs of the matched edges: the same (logs follow), opposite (mirrored) or mixed. */
  relation: 'same' | 'opposite' | 'mixed';
  /** The matched edges' time differences (ms): median, smallest and largest. */
  diffMs: { median: number; min: number; max: number };
  /** Fit t_other = a + b·t_ref: (b − 1) in ppm with its SE, the alignment it moves over the other log (readings), kept or not. */
  rate: { ppm: number; sePpm: number; significant: boolean; shiftReadings: number; kept: boolean };
  /** Residual of the kept fit in readings (rms and largest), and of the offset alone. */
  residual: { rmsReadings: number; maxReadings: number; offsetOnlyRms: number };
  notes: string[];
  ms: number;
}

/** How the levels of the two logs correspond: `mirror` k_N = constant − k_P, `follow` k_N = k_P + constant. */
export interface LevelRelation {
  kind: 'mirror' | 'follow';
  constant: number;
  /** Paired visits with levels on both sides, and the share that agree with the relation. */
  pairs: number;
  share: number;
  /** How it was set: from the paired visits, typed, or assumed (no pairs). */
  from: 'pairs' | 'typed' | 'assumed';
}

/** One P visit and one N visit overlapping in time, with the statistics of their readings paired in time. */
export interface PairedVisit {
  p: number;
  n: number;
  /** Level indices (−1 when none) and the shared code (P's numbering, NaN when P's visit has no level). */
  pLevel: number;
  nLevel: number;
  code: number;
  /** P's run and whether its run class is the dominant one (the long visits). */
  pRun: number;
  dominant: boolean;
  /** Whether nLevel is the level the relation expects. */
  consistent: boolean;
  /** Paired readings: P's index range they come from, the median index lag (N index − P index) and time skew (ms). */
  pFrom: number;
  pTo: number;
  lag: number;
  skewMs: number;
  startMs: number;
  endMs: number;
  /** Paired readings used and those clipped (beyond clipSigma in the difference or the common mode). */
  count: number;
  clipped: number;
  /** P − N and (P + N)/2: mean, σ and batch-means standard error over the paired readings. */
  diff: number;
  diffSigma: number;
  diffSe: number;
  cm: number;
  cmSigma: number;
  cmSe: number;
  /** Each side over the same readings, and the correlation of the paired readings. */
  pMean: number;
  pSigma: number;
  nMean: number;
  nSigma: number;
  r: number;
}

/** One shared code of the pair: its levels on both sides, the matched result and the pooled-separately inputs. */
export interface PairCode {
  code: number;
  pLevel: number;
  nLevel: number;
  /** Paired visits at this code (consistent ones), and those making `matched` (dominant run class). */
  pairs: number[];
  /** Matched in time (D18 default): n-weighted over the paired visits in the dominant run class. */
  matched: { diff: number; diffSe: number; cm: number; cmSe: number; used: number } | null;
  /** Pooled separately (the alternative, and the fallback without overlap): each side's level value and SE. */
  pooled: { p: number; pSe: number; n: number; nSe: number; diff: number; diffSe: number; cm: number; cmSe: number } | null;
}

export interface PairSettings {
  clock: Partial<ClockSettings>;
  /** A typed or nudged clock for N used instead of the fit (the fit is still reported). */
  useClock: LogClock | null;
  /** `auto` from the paired visits; or typed. */
  relation: 'auto' | { kind: 'mirror' | 'follow'; constant: number };
  /** Two readings pair when their times (N's corrected) are within this share of the larger interval. */
  pairWithin: number;
  /** A paired visit needs this many paired readings. */
  minPaired: number;
  clipSigma: number;
}

export interface PairSuggestion {
  suggested: boolean;
  /** Matched edges ÷ the smaller edge count (≥ 0.8 to suggest). */
  coincide: number;
  reasons: string[];
}

/** A step of the sliced pairs stage (`pairJob`, `fitClockJob` in pairs.ts; BL514): in phase `clock` `done` of `of`
 *  reference edges voted, in phase `visits` `done` of `of` P visits paired; `frac` the job's share done, 0–1. */
export interface PairProgress {
  phase: 'clock' | 'visits';
  done: number;
  of: number;
  frac: number;
}

export interface PairResult {
  settings: PairSettings;
  /** N's clock onto P's (always so oriented, also when the fit ran the other way round). */
  fit: ClockFit;
  /** The clock applied to N for pairing (the fit's, or `useClock`). */
  clock: LogClock;
  /** BL242: the reference log (the one whose readings start first, pairClocks.ts) and each log's clock onto it (the
   *  identity for the reference), so a log keeps its correction when P and N are swapped. */
  clocks: { ref: 'p' | 'n'; p: LogClock; n: LogClock };
  relation: LevelRelation;
  suggestion: PairSuggestion;
  pairs: PairedVisit[];
  /** One per P level, lowest voltage first. */
  codes: PairCode[];
  /** Readings paired over all visits, and P and N visits without a partner. */
  pairedReadings: number;
  unpairedP: number;
  unpairedN: number;
  notes: string[];
  ms: number;
}
