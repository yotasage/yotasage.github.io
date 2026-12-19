// The debug log's summary (docs/debug-log/plan.md, "Readable by a person"): what was on, how long, the lines per
// category, the worst lags per source with counts over 50, 250 and 1000 ms, and the worst of every tracked value
// (a slow write of the log itself, a clock jump, a tool's flush). The page and Copy debug show it; the recorder
// writes it as comment lines when it stops.

import type { CategoryId, LineCategory } from './categories';
import { numText } from './format';

export const LAG_BUCKETS = [50, 250, 1000] as const;

export interface LagStats {
  source: string;
  /** Ticks late by more than 50, 250 and 1000 ms. */
  over50: number;
  over250: number;
  over1000: number;
  worstMs: number;
  /** Monotonic time of the worst. */
  worstAt: number;
}

export interface PeakStats {
  category: LineCategory;
  key: string;
  count: number;
  worst: number;
  worstAt: number;
}

export interface DebugSummary {
  tool: string;
  on: CategoryId[];
  /** Monotonic start and now (or stop). */
  from: number;
  to: number;
  lines: Partial<Record<LineCategory, number>>;
  /** Bytes handed to the sink, bytes the sink dropped for the cap, bytes lost to failed writes. */
  bytes: number;
  droppedBytes: number;
  failedBytes: number;
  /** G5: plain bytes kept now, and the bytes they take as stored (what the cap counts; less once parts are compressed). */
  keptBytes?: number;
  storedBytes?: number;
  lags: LagStats[];
  peaks: PeakStats[];
  /** G6b: the SCPI trace (a log with a trace bus): the mode, the writer's counts, and its file's sizes when it has
   * one of its own (the sizes above are then the events file's). */
  trace?: TraceSummary;
  /** G8b: a long episode open now (episode.ts `checkpoint`; its `since` monotonic). */
  episode?: { episode: number; since: number; faults: string; captures: number; samples: number };
}

export interface TraceSummary {
  mode: string;
  tuples: number;
  lines: number;
  folded: number;
  bytes?: number;
  keptBytes?: number;
  storedBytes?: number;
  droppedBytes?: number;
  failedBytes?: number;
}

export class SummaryState {
  readonly lines: Partial<Record<LineCategory, number>> = {};
  private readonly lagMap = new Map<string, LagStats>();
  private readonly peakMap = new Map<string, PeakStats>();

  countLine(c: LineCategory): void {
    this.lines[c] = (this.lines[c] ?? 0) + 1;
  }

  lag(source: string, late: number, t: number): void {
    let s = this.lagMap.get(source);
    if (s === undefined) {
      s = { source, over50: 0, over250: 0, over1000: 0, worstMs: 0, worstAt: t };
      this.lagMap.set(source, s);
    }
    if (late > 50) s.over50++;
    if (late > 250) s.over250++;
    if (late > 1000) s.over1000++;
    if (late > s.worstMs) {
      s.worstMs = late;
      s.worstAt = t;
    }
  }

  track(category: LineCategory, key: string, value: number, t: number): void {
    const id = `${category}\u0000${key}`;
    let p = this.peakMap.get(id);
    if (p === undefined) {
      p = { category, key, count: 0, worst: value, worstAt: t };
      this.peakMap.set(id, p);
    }
    p.count++;
    if (value > p.worst) {
      p.worst = value;
      p.worstAt = t;
    }
  }

  lags(): LagStats[] {
    return [...this.lagMap.values()].map((s) => ({ ...s }));
  }

  peaks(): PeakStats[] {
    return [...this.peakMap.values()].map((p) => ({ ...p }));
  }
}

const mb = (b: number): string => numText(Math.round((b / (1024 * 1024)) * 100) / 100);

/** The summary as lines of text (no `#`); `time` turns a monotonic time into local ISO text. */
export function summaryLines(s: DebugSummary, time: (t: number) => string): string[] {
  const out: string[] = [];
  out.push(`summary: ${s.tool} debug log from ${time(s.from)} to ${time(s.to)} (${numText(Math.round((s.to - s.from) / 1000))} s)`);
  out.push(`on: ${s.on.length > 0 ? s.on.join(', ') : 'none'}`);
  let lines = '';
  for (const k in s.lines) lines += `${lines === '' ? '' : '; '}${k}=${s.lines[k as LineCategory]}`;
  out.push(`lines: ${lines === '' ? 'none' : lines}`);
  out.push(`size: written_mb=${mb(s.bytes)}; dropped_mb=${mb(s.droppedBytes)}${s.failedBytes > 0 ? `; failed_mb=${mb(s.failedBytes)}` : ''}${s.keptBytes !== undefined ? `; kept_mb=${mb(s.keptBytes)}` : ''}${s.storedBytes !== undefined ? `; stored_mb=${mb(s.storedBytes)}` : ''}`);
  const tr = s.trace;
  if (tr !== undefined) {
    let line = `trace: mode=${tr.mode}; tuples=${tr.tuples}; lines=${tr.lines}; folded=${tr.folded}`;
    if (tr.bytes !== undefined) line += `; written_mb=${mb(tr.bytes)}; dropped_mb=${mb(tr.droppedBytes ?? 0)}; kept_mb=${mb(tr.keptBytes ?? 0)}; stored_mb=${mb(tr.storedBytes ?? 0)}`;
    if ((tr.failedBytes ?? 0) > 0) line += `; failed_mb=${mb(tr.failedBytes ?? 0)}`;
    out.push(line);
  }
  const ep = s.episode;
  if (ep !== undefined) out.push(`episode ${ep.episode}: open since ${time(ep.since)}; faults: ${ep.faults}; captures=${ep.captures}; samples=${ep.samples}`);
  if (s.lags.length === 0) out.push('lag: none recorded');
  for (const l of s.lags) {
    out.push(`lag ${l.source}: over50=${l.over50}; over250=${l.over250}; over1000=${l.over1000}; worst_ms=${numText(Math.round(l.worstMs))}${l.over50 > 0 ? `; worst_at=${time(l.worstAt)}` : ''}`);
  }
  for (const p of s.peaks) {
    out.push(`worst ${p.category} ${p.key}: count=${p.count}; worst=${numText(p.worst)}; at=${time(p.worstAt)}`);
  }
  return out;
}
