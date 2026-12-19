// Long faults as episodes (G8, docs/debug-log/retention.md "Long faults"; plan.md "Keeping faults on long runs"): a
// fault that lasts minutes to days (a meter timing out on every poll for a week, a tab frozen all night) is one
// episode, not capture after capture until the captures' budget is full. The capture engine (capture.ts) hands every
// hit of its trigger table here when episodes are on:
//
// 1. Opening, in full: the first hit opens an episode and its hits go to the engine's own trigger windows as before
//    (30 s before, extended while hits keep coming, at most `openingMs` past the first), so a short fault is one
//    capture exactly as without episodes and writes no episode line.
// 2. Folded middle: hits from `openingMs` after the first on are folded. The episode's `episode-begin` line is written
//    then; one `episode-minute` line a minute per kind and source (`n`, `every_s`, `min_ms`–`max_ms`); a sample of the
//    full trace (`sampleMs`, from the sample's time on) every `sampleEveryMs` in the first `sampleFastMs` and every
//    `sampleLaterMs` after; and a capture of `changeMs` before and after a hit that changes the fault's character (a
//    kind or source not yet in the episode, or a value at least `riseFactor` times the highest already captured of
//    its kind and source, such as lag rising from 300 ms to 4 s), each with an `episode-change` line.
// 3. Closing, in full: once `quietMs` pass with no hit the episode ends; the ring's last `closingMs` are written (the
//    recovery) and an `episode-end` line gives its length and totals.
// 4. Stop ends an open long episode there, the ring written, `still_going=yes`.
//
// One episode at a time: a fault that starts while another is going joins it (in the opening, as a reason of the
// opening capture; in the middle, as a change with its own capture) and is folded on its own lines; the episode ends
// when every fault in it has been quiet for `quietMs`. Framework-free; the engine owns the windows and the budget.
//
// G8b (BL585): a part of the episode (one kind and source) that has been quiet for `quietMs` while the episode goes on
// gets its recovery written: the ring's `closingMs` up to its quiet time's end, as a capture of its own
// (`capture-nnnn-episode-close-<source>`), and an `episode-part-end` line (episode, trigger, source, since, last,
// length_s, n, capture). The capture waits `closingMs − quietMs` after the part's end: when the episode itself ends in
// that time, its closing holds the part's last hit and recovery too, so the part gets only its line, naming the
// closing (the last part's recovery is the episode's own closing; never two captures of the same minutes). A part
// that ended inside the opening is in the opening's capture (its line names that). A part that comes back is going
// again (no change capture: a kind and source is new once per episode) and may end again.
// BL586: `checkpoint()` gives the open long episode for the log's hourly `summary-hour` line, so a load after a crash
// can close it (episodeCut.ts).

import type { DebugClock } from './clock';
import type { DetailValue, Details } from './format';
import type { Hit, Severity } from './captureTriggers';
import type { CaptureEvents, CaptureInfo, ObserveResult, WindowRequest } from './captureTypes';

/** The episodes' timings (G9 edits them; `readEpisodeSettings` checks what it reads back). */
export interface EpisodeSettings {
  /** Episodes on (off: every hit is a trigger window as in G7, with the hourly limit). */
  on: boolean;
  /** The opening in full, at most this long past the first hit (the engine's `maxWindowMs`). */
  openingMs: number;
  /** The episode ends after this long with no hit. */
  quietMs: number;
  /** The closing capture: the ring's last this long at the end. */
  closingMs: number;
  /** A sample's length, the full trace from its time on. */
  sampleMs: number;
  /** A sample this often in the first `sampleFastMs` of the episode, then every `sampleLaterMs`. */
  sampleEveryMs: number;
  sampleFastMs: number;
  sampleLaterMs: number;
  /** The folded lines' period, per kind and source. */
  foldMs: number;
  /** A value this many times the highest captured of its kind and source is a change. */
  riseFactor: number;
  /** A change's capture: this long before and after its hit. */
  changeMs: number;
}

export const EPISODE_DEFAULTS: Readonly<EpisodeSettings> = {
  on: true,
  openingMs: 600_000,
  quietMs: 60_000,
  closingMs: 120_000,
  sampleMs: 10_000,
  sampleEveryMs: 600_000,
  sampleFastMs: 3_600_000,
  sampleLaterMs: 3_600_000,
  foldMs: 60_000,
  riseFactor: 2,
  changeMs: 30_000,
};

const MS_KEYS = ['openingMs', 'quietMs', 'closingMs', 'sampleMs', 'sampleEveryMs', 'sampleFastMs', 'sampleLaterMs', 'foldMs', 'changeMs'] as const;

/** Settings read back (JSON): unknown fields and values of the wrong kind or out of range are left out. Times are
 * whole ms from 1 s to 30 days; the rise factor above 1. */
export function readEpisodeSettings(x: unknown): Partial<EpisodeSettings> {
  const out: Partial<EpisodeSettings> = {};
  if (x === null || typeof x !== 'object') return out;
  const s = x as Record<string, unknown>;
  if (typeof s.on === 'boolean') out.on = s.on;
  for (const k of MS_KEYS) {
    const v = s[k];
    if (typeof v === 'number' && Number.isInteger(v) && v >= 1000 && v <= 30 * 86_400_000) out[k] = v;
  }
  if (typeof s.riseFactor === 'number' && Number.isFinite(s.riseFactor) && s.riseFactor > 1) out.riseFactor = s.riseFactor;
  return out;
}

/** The settings with the defaults filled in. */
export function episodeSettings(s: Partial<EpisodeSettings> = {}): EpisodeSettings {
  return { ...EPISODE_DEFAULTS, ...readEpisodeSettings(s) };
}

/** What the keeper needs of the engine. */
export interface EpisodeHost {
  clock: DebugClock;
  /** The engine's trigger windows (the opening). */
  trigger(hit: Hit): ObserveResult;
  /** The id of the trigger window open now (the opening's capture), or null. */
  openId(): number | null;
  window(req: WindowRequest): number | null;
  extendWindow(id: number, until: number): boolean;
  find(id: number): Readonly<CaptureInfo> | null;
  events: CaptureEvents | null;
  /** A line's time text. */
  time(t: number): string;
}

interface Pair {
  trigger: string;
  source: string;
  severity: Severity;
  total: number;
  /** The highest value captured in full (the opening's, or the last change's). */
  level: number;
  /** BL585: this run of the part: its first and last hit, its hits; when it ended (its quiet time's end; 0 while
   * going) and when its own recovery capture is due (Infinity: none waiting). */
  since: number;
  seen: number;
  run: number;
  ended: number;
  due: number;
  // This fold period:
  n: number;
  first: number;
  last: number;
  vmin: number;
  vmax: number;
}

interface Episode {
  /** Numbered when it turns long (0 while in its opening). */
  id: number;
  start: number;
  last: number;
  long: boolean;
  middle: number;
  /** The fold period's index from `middle`. */
  bucket: number;
  nextSample: number;
  pairs: Map<string, Pair>;
  order: Pair[];
  severity: Severity;
  triggers: number;
  captures: number[];
  samples: number;
  changes: number;
  changeId: number | null;
  coveredUntil: number;
}

/** BL586: the open long episode as the hourly checkpoint carries it. */
export interface EpisodeCheckpoint {
  episode: number;
  /** Its first hit (DebugClock ms). */
  since: number;
  /** `trigger source xN, …`, counted to the last `episode-minute` lines written (the load adds those after). */
  faults: string;
  captures: number;
  samples: number;
}

export interface EpisodeStats {
  /** Long episodes so far (ended or open). */
  episodes: number;
  /** An episode is open, and it is long. */
  open: boolean;
  long: boolean;
  /** Hits folded (not handed to the trigger windows). */
  folded: number;
  /** G9a: the open episode's first hit (DebugClock ms), or null; its faults so far (kind, source, hits) in the order
   * they came. */
  since: number | null;
  faults: { trigger: string; source: string; n: number }[];
}

const pairKey = (trigger: string, source: string): string => `${trigger}\u0000${source}`;
/** A source as a capture name's tail (lower case letters, digits and hyphens: `HMC8012:0296` → `hmc8012-0296`). */
export const sourceSlug = (source: string): string => source.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'source';
const s1 = (ms: number): number => Math.round(ms / 100) / 10;

/** A hit's value: its own, or the `ms` of its details (the trace's timeouts: how long the send waited). */
function valueOf(hit: Hit): number | undefined {
  if (hit.value !== undefined && Number.isFinite(hit.value)) return Math.abs(hit.value);
  const d: Details | undefined = hit.details;
  if (d === undefined || typeof d === 'string') return undefined;
  const v = d.ms;
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
}

export class EpisodeKeeper {
  private cur: Readonly<EpisodeSettings>;
  private readonly host: EpisodeHost;
  private ep: Episode | null = null;
  private seq = 0;
  private folded = 0;
  private cancel: (() => void) | null = null;
  private armedAt = Infinity;

  constructor(host: EpisodeHost, settings: Partial<EpisodeSettings> = {}) {
    this.host = host;
    this.cur = episodeSettings(settings);
  }

  get settings(): Readonly<EpisodeSettings> {
    return this.cur;
  }

  /** G9a: new timings while on. An open long episode keeps going: when the fold period changes its open fold is
   * written now and the next starts now; its next sample and its timer follow the new timings. */
  configure(settings: Partial<EpisodeSettings>): void {
    const next = episodeSettings(settings);
    const ep = this.ep;
    const now = this.host.clock.now();
    if (ep !== null && ep.long && next.foldMs !== this.cur.foldMs) {
      this.flush(ep, now);
      ep.middle = now;
      ep.bucket = 0;
    }
    this.cur = next;
    if (ep !== null && ep.long) ep.nextSample = this.sampleAfter(ep, now);
    this.disarm();
    if (ep !== null) this.arm();
  }

  stats(): EpisodeStats {
    const ep = this.ep;
    return {
      episodes: this.seq, open: ep !== null, long: ep !== null && ep.long, folded: this.folded, since: ep === null ? null : ep.start,
      faults: ep === null ? [] : ep.order.map((p) => ({ trigger: p.trigger, source: p.source, n: p.total })),
    };
  }

  /** BL586: the open long episode for the `summary-hour` line (null when none or still in its opening). */
  checkpoint(): EpisodeCheckpoint | null {
    const ep = this.ep;
    if (ep === null || !ep.long) return null;
    return { episode: ep.id, since: ep.start, faults: this.countsText(ep, null), captures: ep.captures.length, samples: ep.samples };
  }

  /** When the open long episode's next sample is due (Infinity when none). */
  get nextSampleAt(): number {
    const ep = this.ep;
    return ep !== null && ep.long ? ep.nextSample : Infinity;
  }

  /** A hit of the trigger table: to the opening's windows, or folded. */
  hit(hit: Hit): ObserveResult {
    const s = this.settings;
    let ep = this.ep;
    if (ep !== null && hit.t >= ep.last + s.quietMs) {
      // Its quiet time passed before the timer said so (a late timer): end it first.
      this.end(ep, ep.last + s.quietMs, false);
      ep = null;
    }
    if (ep !== null && ep.long && hit.t >= this.armedAt) this.settleParts(ep, hit.t); // a late timer
    if (ep === null) {
      ep = this.ep = {
        id: 0, start: hit.t, last: hit.t, long: false, middle: 0, bucket: 0, nextSample: Infinity, pairs: new Map(), order: [],
        severity: hit.severity, triggers: 0, captures: [], samples: 0, changes: 0, changeId: null, coveredUntil: -Infinity,
      };
    }
    if (hit.t > ep.last) ep.last = hit.t;
    ep.triggers++;
    if (hit.severity > ep.severity) ep.severity = hit.severity;
    const v = valueOf(hit);
    const key = pairKey(hit.trigger, hit.source);
    let p = ep.pairs.get(key);
    const fresh = p === undefined;
    if (p === undefined) {
      p = {
        trigger: hit.trigger, source: hit.source, severity: hit.severity, total: 0, level: 0, since: hit.t, seen: hit.t, run: 0, ended: 0, due: Infinity, n: 0, first: 0, last: 0, vmin: Infinity, vmax: -Infinity,
      };
      ep.pairs.set(key, p);
      ep.order.push(p);
    } else if (p.ended > 0) {
      // BL585: it ended and comes back: a recovery still waiting is written now (the episode goes on), then it runs again.
      if (p.due < Infinity) this.partEnd(ep, p, hit.t, null);
      p.ended = 0;
      p.since = hit.t;
      p.run = 0;
    }
    p.total++;
    p.run++;
    if (hit.t > p.seen) p.seen = hit.t;

    if (!ep.long && hit.t < ep.start + s.openingMs) {
      // The opening: the engine's trigger windows, as without episodes.
      if (v !== undefined && v > p.level) p.level = v;
      const r = this.host.trigger(hit);
      if (r === 'opened') {
        const id = this.host.openId();
        if (id !== null) ep.captures.push(id);
      }
      this.arm();
      return r;
    }

    if (!ep.long) {
      this.turnLong(ep, hit.t, p);
      this.settleParts(ep, hit.t);
    }
    this.folded++;
    // The fold period: a hit of a later one writes the one before.
    const b = Math.max(ep.bucket, Math.floor((hit.t - ep.middle) / s.foldMs));
    if (b > ep.bucket) {
      this.flush(ep, ep.middle + (ep.bucket + 1) * s.foldMs);
      ep.bucket = b;
    }
    if (p.n === 0) p.first = hit.t;
    p.n++;
    p.last = hit.t;
    if (v !== undefined) {
      if (v < p.vmin) p.vmin = v;
      if (v > p.vmax) p.vmax = v;
    }
    if (fresh) {
      const kind = ep.order.some((q) => q !== p && q.trigger === hit.trigger) ? 'source' : 'kind';
      p.level = v ?? 0;
      this.change(ep, hit, kind, v, undefined);
    } else if (v !== undefined && v > 0) {
      if (p.level <= 0) p.level = v;
      else if (v >= p.level * s.riseFactor) {
        const was = p.level;
        p.level = v;
        this.change(ep, hit, 'rise', v, was);
      }
    }
    this.arm();
    return 'folded';
  }

  /** Stop: an open long episode ends now, its ring written, still going. */
  stop(): void {
    const ep = this.ep;
    if (ep !== null && ep.long) this.end(ep, this.host.clock.now(), true);
    this.ep = null;
    this.disarm();
  }

  // --- inside ------------------------------------------------------------------------------------------------------

  private turnLong(ep: Episode, t: number, cur: Pair): void {
    const s = this.settings;
    ep.long = true;
    ep.id = ++this.seq;
    ep.middle = ep.start + s.openingMs;
    ep.bucket = Math.max(0, Math.floor((t - ep.middle) / s.foldMs));
    ep.nextSample = this.sampleAfter(ep, ep.middle);
    this.host.events?.(t, 'episode-begin', {
      episode: ep.id, since: this.host.time(ep.start), opening_s: s1(ep.middle - ep.start), triggers: ep.triggers - 1, faults: this.countsText(ep, cur), captures: ep.captures.length,
    });
  }

  /** The first sample time after `t`: every `sampleEveryMs` from the episode's start within its first
   * `sampleFastMs`, then every `sampleLaterMs`; none inside the opening. */
  private sampleAfter(ep: Episode, t: number): number {
    const s = this.settings;
    const from = Math.max(t, ep.middle);
    const k = Math.floor((from - ep.start) / s.sampleEveryMs) + 1;
    const fast = ep.start + k * s.sampleEveryMs;
    if (k * s.sampleEveryMs <= s.sampleFastMs) return fast;
    const n = Math.max(Math.floor((from - ep.start) / s.sampleLaterMs) + 1, Math.floor(s.sampleFastMs / s.sampleLaterMs) + 1);
    return ep.start + n * s.sampleLaterMs;
  }

  private change(ep: Episode, hit: Hit, kind: 'kind' | 'source' | 'rise', value: number | undefined, was: number | undefined): void {
    const s = this.settings;
    const until = hit.t + s.changeMs;
    let id = ep.changeId;
    if (id === null || !this.host.extendWindow(id, until)) {
      id = this.host.window({ trigger: hit.trigger, source: hit.source, severity: hit.severity, from: hit.t - s.changeMs, until });
      ep.changeId = id;
      if (id !== null) ep.captures.push(id);
    }
    ep.changes++;
    if (until > ep.coveredUntil) ep.coveredUntil = until;
    const d: Record<string, DetailValue> = { episode: ep.id, change: kind, trigger: hit.trigger, source: hit.source };
    if (value !== undefined) d.value_ms = value;
    if (was !== undefined) d.was_ms = was;
    const c = id === null ? null : this.host.find(id);
    if (c !== null) d.capture = c.name;
    this.host.events?.(hit.t, 'episode-change', d);
  }

  /** One `episode-minute` line per kind and source with hits in the fold period ending at `t`. */
  private flush(ep: Episode, t: number): void {
    for (const p of ep.order) {
      if (p.n === 0) continue;
      const d: Record<string, DetailValue> = { episode: ep.id, trigger: p.trigger, source: p.source, n: p.n };
      if (p.n > 1) d.every_s = s1((p.last - p.first) / (p.n - 1));
      if (p.vmax >= p.vmin) {
        d.min_ms = Math.round(p.vmin * 10) / 10;
        d.max_ms = Math.round(p.vmax * 10) / 10;
      }
      this.host.events?.(t, 'episode-minute', d);
      p.n = 0;
      p.vmin = Infinity;
      p.vmax = -Infinity;
    }
  }

  private end(ep: Episode, now: number, still: boolean): void {
    const s = this.settings;
    if (ep.long) {
      // BL585: parts that ended before (a late timer): their own recoveries when due by the episode's end; the rest
      // waiting are in the closing.
      this.settleParts(ep, Math.min(now, ep.last + s.quietMs));
      const fold = ep.middle + (ep.bucket + 1) * s.foldMs;
      this.flush(ep, Math.min(fold, now));
      const id = this.host.window({ trigger: 'episode-close', source: ep.order[0].source, severity: ep.severity, from: now - s.closingMs, until: now });
      if (id !== null) ep.captures.push(id);
      const closing = id === null ? null : this.host.find(id);
      for (const p of ep.order) if (p.ended > 0 && p.due < Infinity) this.partEnd(ep, p, now, closing?.name ?? '');
      const d: Record<string, DetailValue> = {
        episode: ep.id, since: this.host.time(ep.start), last: this.host.time(ep.last), length_s: s1(ep.last - ep.start), triggers: ep.triggers,
        faults: this.pairsText(ep), captures: ep.captures.length, samples: ep.samples, changes: ep.changes,
      };
      const c = id === null ? null : this.host.find(id);
      if (c !== null) d.capture = c.name;
      if (still) d.still_going = true;
      this.host.events?.(now, 'episode-end', d);
    }
    if (this.ep === ep) this.ep = null;
  }

  private pairsText(ep: Episode): string {
    return ep.order.map((p) => `${p.trigger} ${p.source} x${p.total}`).join(', ');
  }

  /** The faults counted to the last fold written (`episode-begin`: the opening's hits; the checkpoint): each pair's
   * hits less those of the fold not written yet, and less the hit being handled (`cur`). */
  private countsText(ep: Episode, cur: Pair | null): string {
    return ep.order.map((p) => `${p.trigger} ${p.source} x${p.total - p.n - (p === cur ? 1 : 0)}`).join(', ');
  }

  // --- parts (BL585) -----------------------------------------------------------------------------------------------

  /** Parts quiet for `quietMs` while another goes on (their last hit before the episode's) end; their own recovery
   * is written once due (`closingMs − quietMs` after), one that ended in the opening is in the opening's capture. */
  private settleParts(ep: Episode, now: number): void {
    const s = this.settings;
    for (const p of ep.order) {
      if (p.ended === 0 && p.seen < ep.last && p.seen + s.quietMs <= now) {
        p.ended = p.seen + s.quietMs;
        p.due = p.ended + Math.max(0, s.closingMs - s.quietMs);
        if (p.ended <= ep.middle) {
          const c = ep.captures.length > 0 ? this.host.find(ep.captures[0]) : null;
          this.partEnd(ep, p, now, c?.name ?? '');
          continue;
        }
      }
      if (p.ended > 0 && p.due <= now) this.partEnd(ep, p, now, null);
    }
  }

  /** The part's `episode-part-end` line at `t`, with its own recovery capture (`covered` null) or naming the capture
   * that holds it. */
  private partEnd(ep: Episode, p: Pair, t: number, covered: string | null): void {
    const s = this.settings;
    p.due = Infinity;
    let name = covered;
    if (covered === null) {
      const id = this.host.window({ trigger: `episode-close-${sourceSlug(p.source)}`, source: p.source, severity: p.severity, from: p.ended - s.closingMs, until: p.ended });
      if (id !== null) ep.captures.push(id);
      name = id === null ? null : (this.host.find(id)?.name ?? null);
    }
    const d: Record<string, DetailValue> = {
      episode: ep.id, trigger: p.trigger, source: p.source, since: this.host.time(p.since), last: this.host.time(p.seen), length_s: s1(p.seen - p.since), n: p.run,
    };
    if (name !== null && name !== '') d.capture = name;
    this.host.events?.(t, 'episode-part-end', d);
  }

  /** When the next part ends or its recovery is due (Infinity: none). */
  private partsDue(ep: Episode): number {
    const q = this.settings.quietMs;
    let due = Infinity;
    for (const p of ep.order) {
      const at = p.ended === 0 ? (p.seen < ep.last ? p.seen + q : Infinity) : p.due;
      if (at < due) due = at;
    }
    return due;
  }

  // --- the timer ---------------------------------------------------------------------------------------------------

  /** One timer at the earliest of: the end of the fold period, the next sample, the quiet time's end. A later hit
   * moves the quiet time on; the timer then finds nothing due and is set again. */
  private arm(): void {
    const ep = this.ep;
    if (ep === null) return this.disarm();
    const s = this.settings;
    let due = ep.last + s.quietMs;
    if (ep.long) due = Math.min(due, ep.middle + (ep.bucket + 1) * s.foldMs, ep.nextSample, this.partsDue(ep));
    if (this.cancel !== null && this.armedAt <= due) return;
    this.disarm();
    const clock = this.host.clock;
    this.armedAt = due;
    this.cancel = clock.timer(due - clock.now(), () => {
      this.cancel = null;
      this.armedAt = Infinity;
      this.tick();
    });
  }

  private disarm(): void {
    this.cancel?.();
    this.cancel = null;
    this.armedAt = Infinity;
  }

  private tick(): void {
    const ep = this.ep;
    if (ep === null) return;
    const s = this.settings;
    const now = this.host.clock.now();
    if (ep.long) {
      const b = Math.floor((now - ep.middle) / s.foldMs);
      if (b > ep.bucket) {
        this.flush(ep, ep.middle + (ep.bucket + 1) * s.foldMs);
        ep.bucket = b;
      }
      if (now >= ep.nextSample && now < ep.last + s.quietMs) {
        if (now >= ep.coveredUntil) {
          const id = this.host.window({ trigger: 'episode-sample', source: ep.order[0].source, severity: 1, from: now, until: now + s.sampleMs });
          if (id !== null) {
            ep.captures.push(id);
            ep.samples++;
            ep.coveredUntil = now + s.sampleMs;
          }
        }
        ep.nextSample = this.sampleAfter(ep, now);
      }
    }
    if (now >= ep.last + s.quietMs) {
      this.end(ep, now, false);
      return this.disarm();
    }
    if (ep.long) this.settleParts(ep, now);
    this.arm();
  }
}
