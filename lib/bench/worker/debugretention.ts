// G9a (docs/debug-log/plan.md "Keeping faults on long runs": "each cap shown with how many hours or days it holds at
// the current rate"; the Files view "events: whole run · trace: last 9 d · 12 captures (3 dropped)"): the debug log's
// retention view, `DebugLogView.retention`. Per store (the events file, the trace file, the captures) its stored bytes,
// the rate it grows at (lib/debuglog/rates.ts, sampled each time the view is made while the log is on), how long its
// cap in force holds at that rate, whether the whole run is kept or from when; the captures' counts, G8's episode and
// G10's quota guard; the settings in force. The page's words are its own (G9b).

import { holdsMs, RateMeter, type CaptureEngine, type DebugCaps, type DebugSettings, type PartsSink } from '../../debuglog';
import type { QuotaGuard } from './debugquota';
import type { DebugFileView, DebugRateView, DebugRetentionView } from './protocolDebug';

/** The three stores' rate meters of one log (made at its start). */
export class RetentionRates {
  readonly events = new RateMeter();
  readonly trace = new RateMeter();
  readonly captures = new RateMeter();

  /** While the log is on (each view): each store's stored bytes with what its cap or budget removed. */
  sample(now: number, events: PartsSink, trace: PartsSink, capturesStored: number, engine: CaptureEngine | null): void {
    this.events.sample(now, events.storedBytes + events.droppedStoredBytes);
    this.trace.sample(now, trace.storedBytes + trace.droppedStoredBytes);
    this.captures.sample(now, capturesStored + (engine?.stats().droppedBytes ?? 0));
  }
}

export interface RetentionInput {
  rates: RetentionRates;
  /** Unix ms of the log's start, and the PC's time minus the monotonic clock (for the episode's start). */
  since: number;
  wallOffset: number;
  events: DebugFileView;
  /** The trace file's numbers, null while it has none. */
  trace: DebugFileView | null;
  capturesStored: number;
  engine: CaptureEngine | null;
  guard: QuotaGuard | null;
  /** The caps asked for (the settings', or a test's). */
  wanted: DebugCaps;
  settings: DebugSettings;
}

function rateView(which: DebugRateView['which'], m: RateMeter, stored: number, capBytes: number, wantedCap: number, dropped: number, droppedSpan: { from: number; to: number } | null, whole: boolean, since: number): DebugRateView {
  const perHour = m.perHour();
  return {
    which, stored, capBytes, wantedCap, perHour, rateSpanMs: m.spanNow(), holdsMs: holdsMs(capBytes, perHour), whole,
    keptFrom: whole ? since : (droppedSpan?.to ?? null), dropped, droppedSpan,
  };
}

/** The view (see the head of this file). */
export function retentionView(i: RetentionInput): DebugRetentionView {
  const e = i.engine;
  const st = e?.stats() ?? null;
  const ep = e?.episodes?.stats() ?? null;
  const g = i.guard;
  const capsCap = e?.capBytes ?? g?.caps.captures ?? i.wanted.captures;
  const tr = i.trace;
  const files: DebugRateView[] = [
    rateView('events', i.rates.events, i.events.stored, i.events.capBytes, i.wanted.events, i.events.dropped, i.events.droppedSpan, i.events.dropped === 0, i.since),
    tr === null
      ? rateView('trace', i.rates.trace, 0, g?.caps.trace ?? i.wanted.trace, i.wanted.trace, 0, null, true, i.since)
      : rateView('trace', i.rates.trace, tr.stored, tr.capBytes, i.wanted.trace, tr.dropped, tr.droppedSpan, tr.dropped === 0, i.since),
    rateView('captures', i.rates.captures, i.capturesStored, capsCap, i.wanted.captures, st?.droppedBytes ?? 0, null, (st?.dropped ?? 0) === 0, i.since),
  ];
  const last = g?.last ?? null;
  return {
    files,
    captures: { kept: st?.captures ?? 0, open: st?.open ?? 0, dropped: st?.dropped ?? 0, limited: st?.counted ?? 0, stored: i.capturesStored, droppedBytes: st?.droppedBytes ?? 0 },
    episode: {
      episodes: ep?.episodes ?? 0, open: ep?.open ?? false, long: ep?.long ?? false, since: ep?.since == null ? null : Math.round(ep.since + i.wallOffset),
      faults: ep?.faults ?? [], folded: ep?.folded ?? 0,
    },
    quota: g === null || last === null ? null : { caps: { ...g.caps }, scaled: last.scaled, quota: last.quota, usage: last.usage, budget: last.budget },
    settings: i.settings,
  };
}
