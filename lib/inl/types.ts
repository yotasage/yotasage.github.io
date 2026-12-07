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
