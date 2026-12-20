// The capture windows' shapes (G7, capture.ts): the sink a capture is written to, what a capture is and why, the
// engine's options and counts, and the events lines it writes. Framework-free; types and one helper only.

import type { DebugClock } from './clock';
import type { DetailValue } from './format';
import type { MaybePromise } from './sink';
import type { TupleRingOptions } from './captureRing';
import type { Severity, TriggerTable } from './captureTriggers';
import type { TimeZone } from '../serial/logger/format';
import type { EpisodeSettings } from './episode';

/** One capture file as it is written. */
export interface CaptureFile {
  /** A slice of lines (each ends with `\n`); the next comes after this one settles. */
  write(text: string): MaybePromise<void>;
  /** The last slice is written: close it. May return its stored bytes (else its plain size counts until `stored`). */
  end(): MaybePromise<number | void>;
}

/** Where captures go (G7b: a folder of OPFS files). */
export interface CaptureSink {
  begin(name: string, info: Readonly<CaptureInfo>): MaybePromise<CaptureFile>;
  /** Removes a finished capture (the budget). */
  remove(name: string): MaybePromise<void>;
}

/** Why a capture was written: a trigger kind and source, the first and last time it fired in the window, how often. */
export interface Reason {
  trigger: string;
  source: string;
  t: number;
  last: number;
  count: number;
  severity: Severity;
}

export type CaptureKind = 'trigger' | 'mark' | 'window';

export interface CaptureInfo {
  id: number;
  /** The file's stem: `capture-0007-link-timeout` (G7b adds the folder and the extension). */
  name: string;
  kind: CaptureKind;
  /** The window, DebugClock ms. */
  from: number;
  until: number;
  /** The highest of its reasons'. */
  severity: Severity;
  reasons: Reason[];
  /** Exchanges' tuples written, lines written, characters written. */
  tuples: number;
  lines: number;
  chars: number;
  /** Tuples of the window the ring overwrote before they were formatted. */
  lost: number;
  /** Stored bytes (the host's count; the plain size until it says). */
  stored: number;
  /** The first capture of one of its kinds and sources: never dropped by the budget. */
  first: boolean;
  /** Ended early by stop. */
  stopped: boolean;
}

export type CaptureEventKind = 'capture-begin' | 'capture-end' | 'capture-dropped' | 'captures-limited' | 'capture-failed' | 'capture-slow'
  | 'episode-begin' | 'episode-minute' | 'episode-change' | 'episode-part-end' | 'episode-end';
/** A line for the events file (G7b: `rec.line(t, 'capture', 'log', kind, details)`). */
export type CaptureEvents = (t: number, kind: CaptureEventKind, details: Readonly<Record<string, DetailValue>>) => void;

/** What `observe` did with an observation: nothing (no trigger), a new capture, a trigger already in the open window
 * (extends it), a new reason in it, only counted (its kind and source had `perHour` captures this hour), or folded
 * into a long episode's middle (G8, episode.ts). */
export type ObserveResult = null | 'opened' | 'extended' | 'joined' | 'counted' | 'folded';

/** A window asked for directly, outside the trigger table and the hourly limit (G8's episodes: a 10 s sample of the
 * full trace, a capture on a change of character, the closing ring's last 2 minutes). */
export interface WindowRequest {
  trigger: string;
  source: string;
  severity: Severity;
  from: number;
  until: number;
}

export interface CaptureOptions {
  clock: DebugClock;
  sink: CaptureSink;
  triggers?: TriggerTable;
  /** Before and after a trigger (default 30 s each). */
  beforeMs?: number;
  afterMs?: number;
  /** Mark now (default 5 min). */
  markMs?: number;
  /** A trigger window is extended up to this long after its first trigger (default the episodes' `openingMs`, 10 min,
   * an episode's opening). */
  maxWindowMs?: number;
  /** G8: long faults as episodes (episode.ts), on by default with EPISODE_DEFAULTS; false (or `on: false`) makes every
   * hit a trigger window as in G7. */
  episodes?: Partial<EpisodeSettings> | false;
  /** A window is closed this long after its end, for tuples still on their way (default 1000 ms). */
  closeGraceMs?: number;
  /** An open capture is formatted this often (default 1000 ms). */
  pumpMs?: number;
  /** Lines a slice (default 2000). */
  sliceLines?: number;
  /** G7b: a slice that holds the thread longer than this (formatting and its write) gets a `capture-slow` events line
   * (default 20 ms). */
  slowSliceMs?: number;
  /** The captures' stored cap (default CAPTURES_CAP_BYTES, 500 MB). */
  capBytes?: number;
  /** Captures per kind and source an hour (default 4). */
  perHour?: number;
  ring?: TupleRingOptions;
  /** A line's time text (G7b: the recorder's `time`, read against its clock pair); default local ISO. */
  timeText?: (t: number) => string;
  zone?: TimeZone;
  /** Runs `fn` in a later task (default a zero timer on `clock`). */
  schedule?: (fn: () => void) => void;
  events?: CaptureEvents;
  /** The comment lines at the head of a capture file (default two: what it is, the columns). */
  header?: (info: Readonly<CaptureInfo>) => string;
}

export interface CaptureStats {
  /** Captures kept now, being written, dropped by the budget. */
  captures: number;
  open: number;
  dropped: number;
  storedBytes: number;
  droppedBytes: number;
  /** Triggers only counted (the hourly limit), all session. */
  counted: number;
  /** The ring: tuples held, its arrays' bytes, tuples overwritten while needed. */
  ringTuples: number;
  ringBytes: number;
  overwritten: number;
  /** Slices formatted, the slowest's and the mean ms (synchronous part: format and join). */
  slices: number;
  sliceMsMax: number;
  sliceMsMean: number;
  /** G7b: the slowest slice with its write (what held the thread), and the slices over `slowSliceMs`. */
  sliceHoldMsMax: number;
  slowSlices: number;
  /** G8: long episodes so far, whether one is open now (in its folded middle), hits folded. */
  episodes: number;
  episodeOpen: boolean;
  folded: number;
}

/** `link-timeout HMC8012:1 x12, worker-late worker x1`. */
export function reasonsText(reasons: readonly Reason[]): string {
  return reasons.map((r) => `${r.trigger} ${r.source} x${r.count}`).join(', ');
}
