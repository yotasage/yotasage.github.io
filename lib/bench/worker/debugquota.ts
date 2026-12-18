// G10 (docs/debug-log/plan.md "Keeping faults on long runs", retention.md "Quota guard"): the debug log's guard on the
// browser's storage quota, so the measurement logs come first when the disk fills.
//
// - **Caps within a share of the free quota.** At the start and every `QUOTA_CHECK_MS` while on (and after a full
//   disk) `navigator.storage.estimate()` gives the origin's quota and usage. The debug log may hold at most
//   `QUOTA_SHARE` (a quarter) of what it could have: the free quota plus what it holds now. Within that the three caps
//   (events 1 GB, trace 200 MB, captures 500 MB by default) are scaled down by one factor, each at least
//   `QUOTA_MIN_CAP`, the events' never below what they hold now and a part more (the guard drops no events); with
//   room again they go back up to what was asked. A quarter, because the measurement logs come
//   first: three quarters of what is free stay for them (and the rest of the site) while the debug log shrinks with
//   the disk; a log of four meters writes a few MB an hour, the debug log's defaults alone are 1.7 GB, and Chromium's
//   quota can count space the disk no longer has. A change of the caps is one `quota` line in the events
//   (`action=caps`).
// - **A full disk** (`QuotaExceededError` on a write of the debug log, `OpfsParts` in debuglog.ts): the trace is
//   dropped first (its cap halved and its oldest parts but the first removed now: `PartsSink.shrink`), then captures
//   (the capture engine's cap halved: its own budget drops the lowest severity first and keeps the first of each kind
//   and source), never the events; the write is tried once more. Each step is a `quota` line in the events
//   (`action=dropped-trace`, `dropped-captures`, or `full` when nothing is left to drop: the write is lost).

import type { DebugLog, DetailValue, PartsSink } from '../../debuglog';
import { MB } from '../../debuglog/sink';

/** The share of (free quota + what the debug log holds) its caps may take together. */
export const QUOTA_SHARE = 0.25;
/** How often the quota is read while the log is on. */
export const QUOTA_CHECK_MS = 5 * 60_000;
/** No cap goes below this (a part is at least 64 kB and a cap keeps two). */
export const QUOTA_MIN_CAP = MB / 4;
/** A `full` line at most this often. */
const FULL_LINE_MS = 60_000;

export type QuotaOrigin = 'events' | 'trace' | 'capture';

export interface CapSet {
  events: number;
  trace: number;
  captures: number;
}

export interface Estimate {
  usage?: number;
  quota?: number;
}

/** The caps within `share` of what the debug log may take: the free quota plus `held`, what it holds now. */
export function capsWithin(wanted: CapSet, quota: number, usage: number, held: number, share = QUOTA_SHARE): { caps: CapSet; budget: number; scaled: boolean } {
  const budget = share * (Math.max(0, quota - usage) + Math.max(0, held));
  const sum = wanted.events + wanted.trace + wanted.captures;
  if (sum <= budget) return { caps: { ...wanted }, budget, scaled: false };
  const k = budget / sum;
  const cap = (x: number): number => Math.max(QUOTA_MIN_CAP, Math.floor(x * k));
  return { caps: { events: cap(wanted.events), trace: cap(wanted.trace), captures: cap(wanted.captures) }, budget, scaled: true };
}

export interface QuotaHost {
  now(): number;
  timer(ms: number, fn: () => void): () => void;
  /** `navigator.storage.estimate`, or null where there is none (the caps then stay as asked). */
  estimate: (() => Promise<Estimate>) | null;
  log: DebugLog;
  events: PartsSink;
  trace: PartsSink;
  /** The captures' stored bytes now. */
  capturesStored(): number;
  wanted: CapSet;
  share?: number;
  checkMs?: number;
}

const mb = (b: number): number => Math.round((b / MB) * 10) / 10;

export class QuotaGuard {
  /** The caps in force. */
  caps: CapSet;
  /** The last estimate's numbers (tests, the view). */
  last: { quota: number; usage: number; budget: number; scaled: boolean } | null = null;
  /** Full-disk drops so far, by what went. */
  readonly drops = { trace: 0, captures: 0, none: 0 };
  private cancel: (() => void) | null = null;
  private inflight: Promise<boolean> | null = null;
  private lastFull = -Infinity;
  private on = false;

  constructor(private readonly host: QuotaHost) {
    this.caps = { ...host.wanted };
  }

  /** While the log is on: a check now and every `checkMs`. */
  start(): void {
    if (this.on) return;
    this.on = true;
    void this.check();
    this.arm();
  }

  stop(): void {
    this.on = false;
    this.cancel?.();
    this.cancel = null;
  }

  /** Reads the quota and sets the caps within the share; a line when they change. */
  async check(): Promise<void> {
    const est = this.host.estimate;
    if (est === null) return;
    let e: Estimate;
    try {
      e = await est();
    } catch {
      return;
    }
    if (!this.on || typeof e.quota !== 'number' || !(e.quota > 0)) return;
    const usage = typeof e.usage === 'number' ? e.usage : 0;
    const h = this.host;
    const held = h.events.storedBytes + h.trace.storedBytes + h.capturesStored();
    const r = capsWithin(h.wanted, e.quota, usage, held, h.share ?? QUOTA_SHARE);
    const before = this.caps;
    const was = this.last;
    this.last = { quota: e.quota, usage, budget: r.budget, scaled: r.scaled };
    this.caps = r.caps;
    this.apply();
    const moved = (a: number, b: number): boolean => Math.abs(a - b) > 0.1 * Math.max(a, b);
    if ((was === null && r.scaled) || (was !== null && was.scaled !== r.scaled) || moved(before.events, r.caps.events) || moved(before.trace, r.caps.trace) || moved(before.captures, r.caps.captures)) {
      this.line({
        action: 'caps', scaled: r.scaled ? 'yes' : 'no', quota_mb: mb(e.quota), usage_mb: mb(usage), free_mb: mb(Math.max(0, e.quota - usage)), held_mb: mb(held),
        share: h.share ?? QUOTA_SHARE, budget_mb: mb(r.budget), events_cap_mb: mb(r.caps.events), trace_cap_mb: mb(r.caps.trace), captures_cap_mb: mb(r.caps.captures),
      });
    }
  }

  /** The caps onto the sinks and the capture engine (also an engine made after the last check). */
  apply(): void {
    const h = this.host;
    // Never the events: their cap stays above what they hold now and a part more, so the guard drops none of them.
    h.events.setCap(this.caps.events);
    const floor = h.events.storedBytes + h.events.partBytes;
    if (floor > this.caps.events) h.events.setCap(Math.min(h.wanted.events, floor));
    h.trace.setCap(this.caps.trace);
    const e = h.log.captures;
    // A lower cap evicts now (CaptureEngine.setCap).
    if (e !== null) e.setCap(this.caps.captures);
  }

  /** G9a: the caps asked for changed while on (the settings): the caps in force at once, scaled as the last estimate
   * says, then a fresh estimate. */
  setWanted(w: CapSet): void {
    const h = this.host;
    h.wanted = { ...w };
    const l = this.last;
    if (l === null) this.caps = { ...w };
    else {
      const held = h.events.storedBytes + h.trace.storedBytes + h.capturesStored();
      const r = capsWithin(w, l.quota, l.usage, held, h.share ?? QUOTA_SHARE);
      this.caps = r.caps;
      this.last = { ...l, budget: r.budget, scaled: r.scaled };
    }
    this.apply();
    if (this.on) void this.check();
  }

  /** A write of the debug log hit a full disk: frees what may go (trace, then captures); true when the write is worth
   * trying again. A capture's own write never waits for the captures to be dropped (the engine runs that write). */
  exceeded(origin: QuotaOrigin, bytes: number): Promise<boolean> {
    if (origin === 'capture') return this.free(origin, bytes, false);
    this.inflight ??= this.free(origin, bytes, true).finally(() => {
      this.inflight = null;
    });
    return this.inflight;
  }

  private async free(origin: QuotaOrigin, bytes: number, wait: boolean): Promise<boolean> {
    const h = this.host;
    const why = 'the storage is full: the trace goes first, then captures, never the events';
    const tr = h.trace;
    if (tr.parts().length > 2) {
      const before = tr.storedBytes;
      const cap = tr.capBytes;
      let gone: number;
      try {
        gone = (await tr.shrink(Math.max(QUOTA_MIN_CAP, Math.floor(before / 2)))).length;
      } catch {
        gone = 0;
      }
      if (gone > 0) {
        this.drops.trace++;
        this.line({ action: 'dropped-trace', file: origin, bytes, parts: gone, freed_bytes: before - tr.storedBytes, trace_cap_mb: mb(tr.capBytes), was_cap_mb: mb(cap), why });
        void this.check();
        return true;
      }
    }
    const e = h.log.captures;
    if (e !== null && e.list().some((c) => !c.first)) {
      const st = e.stats().storedBytes;
      const cap = e.capBytes;
      this.drops.captures++;
      this.line({ action: 'dropped-captures', file: origin, bytes, stored_bytes: st, captures_cap_mb: mb(Math.min(cap, Math.floor(st / 2))), was_cap_mb: mb(cap), why });
      e.setCap(Math.min(cap, Math.floor(st / 2)));
      if (!wait) return false;
      await e.settle();
      void this.check();
      return true;
    }
    this.drops.none++;
    const now = h.now();
    if (now - this.lastFull >= FULL_LINE_MS) {
      this.lastFull = now;
      this.line({ action: 'full', file: origin, bytes, why: 'the storage is full and nothing but the events is left, which are never dropped: this write is lost' });
    }
    return false;
  }

  private arm(): void {
    this.cancel = this.host.timer(this.host.checkMs ?? QUOTA_CHECK_MS, () => {
      this.cancel = null;
      if (!this.on) return;
      this.arm();
      void this.check();
    });
  }

  private line(d: Record<string, DetailValue>): void {
    this.host.log.line(this.host.now(), 'debuglog', 'log', 'quota', d);
  }
}
