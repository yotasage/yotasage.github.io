/**
 * A time → code file (D6, step L12a of docs/inl-dnl/milestones.md): a test that logs the code it sets writes clock
 * time and code; read like any log (`lib/waveforms`' readers through `readPart`, the code as the value column), it gives
 * each visit the code in effect over its settled readings (the last entry at or before them, on the analysed log's clock
 * through a `LogClock`, null for one clock). A level takes the code most of its visits got, overriding the inferred one;
 * a visit whose code changes inside it, a visit before the first entry, and a level whose visits disagree are reported.
 * K24b (BL295): a visit that got another code than its level's goes to that code's level (codelogLevels.ts), and the
 * runs' first and last code and the missing codes are the code log's.
 */

import { relabel } from './codelogLevels';
import type { LevelsResult } from './levelTypes';
import type { LinkClockReport } from './linkClock';
import { correctedTimes } from './pairs';
import type { LogClock, LogView, StepsResult } from './types';

export interface CodeLogSpec {
  log: string;
  clock: LogClock | null;
  /** K24b (BL293): fit the clock (linkClock.ts); `clock` is then the fallback. */
  fit?: boolean;
}

export interface CodeLogReport {
  log: string;
  entries: number;
  /** Visits given a code, visits the log does not cover (before its first entry), visits whose code changes inside. */
  assigned: number;
  uncovered: number;
  changing: number[];
  /** Levels whose visits got more than one code (the majority wins), with the codes and their counts. */
  conflicts: Array<{ level: number; code: number; others: Array<{ code: number; visits: number }> }>;
  /** Levels whose code changed from the inferred one. */
  changed: number;
  /** Two levels given the same code (one level since K24b). */
  duplicates: number[];
  /** K24b (BL295): visits moved to another code's level. */
  moved?: number;
  /** K24b (BL293): how the clock was fitted, or why it was not. */
  clock?: LinkClockReport;
}

/** The code log's entries in time order on the analysed clock (whole codes; others dropped). */
function entries(view: LogView, clock: LogClock | null): { t: Float64Array; c: Int32Array } {
  const tt = clock ? correctedTimes(view, clock) : view.tMs;
  const idx: number[] = [];
  for (let i = 0; i < view.n; i++) if (Number.isFinite(tt[i]) && Number.isInteger(view.values[i])) idx.push(i);
  idx.sort((a, b) => tt[a] - tt[b]);
  return { t: Float64Array.from(idx, (i) => tt[i]), c: Int32Array.from(idx, (i) => view.values[i]) };
}

function at(t: Float64Array, x: number): number {
  let lo = 0;
  let hi = t.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (t[m] <= x) lo = m + 1;
    else hi = m;
  }
  return lo - 1;
}

/** The levels with their codes from the code log, and what disagreed. */
export function applyCodeLog(steps: StepsResult, levels: LevelsResult, codeView: LogView, spec: CodeLogSpec, timeOf: (sample: number) => number): { levels: LevelsResult; report: CodeLogReport } {
  const { t, c } = entries(codeView, spec.clock);
  const codes: number[] = new Array(steps.visits.length).fill(NaN);
  const moves = new Map<number, number>();
  // A visit two levels hold (two codes at one level) says nothing about either of them alone.
  const heldBy = new Map<number, number>();
  for (const lv of levels.levels) for (const vi of lv.visits) heldBy.set(vi, (heldBy.get(vi) ?? 0) + 1);
  const report: CodeLogReport = { log: spec.log, entries: t.length, assigned: 0, uncovered: 0, changing: [], conflicts: [], changed: 0, duplicates: [] };
  const base: number[] = [];
  const otherCode = (vi: number, not: number): number | undefined => {
    const v = steps.visits[vi];
    const a = Math.max(0, at(t, timeOf(v.settledStart)));
    return Array.from(c.subarray(a, at(t, timeOf(Math.max(v.settledStart, v.settledEnd - 1))) + 1)).find((x) => x !== not);
  };
  const out = levels.levels.map((lv, li) => {
    const votes = new Map<number, number>();
    for (const vi of lv.visits) {
      const v = steps.visits[vi];
      if (!v) continue;
      const a = at(t, timeOf(v.settledStart));
      const b = at(t, timeOf(Math.max(v.settledStart, v.settledEnd - 1)));
      if (a < 0) {
        report.uncovered++;
        continue;
      }
      const changes = b !== a && c.subarray(a, b + 1).some((x) => x !== c[a]);
      if (changes) report.changing.push(vi);
      report.assigned++;
      if (heldBy.get(vi) === 1 && !changes) codes[vi] = c[b];
      votes.set(c[b], (votes.get(c[b]) ?? 0) + 1);
    }
    if (!votes.size) return NaN;
    const sorted = [...votes.entries()].sort((x, y) => y[1] - x[1] || x[0] - y[0]);
    if (sorted.length > 1) report.conflicts.push({ level: li, code: sorted[0][0], others: sorted.slice(1).map(([code, visits]) => ({ code, visits })) });
    // Two codes at one visit: the level takes the one the level below it does not have.
    const code = lv.shared && lv.visits.length === 1 && li > 0 ? otherCode(lv.visits[0], base[li - 1]) ?? sorted[0][0] : sorted[0][0];
    if (code !== lv.code) report.changed++;
    base[li] = code;
    for (const vi of lv.visits) if (Number.isFinite(codes[vi]) && codes[vi] !== code) moves.set(vi, codes[vi]);
    return code;
  });
  const seen = new Map<number, number>();
  out.forEach((code, i) => {
    if (!levels.levels[i].measured) return;
    if (seen.has(Number.isFinite(code) ? code : levels.levels[i].code)) report.duplicates.push(i);
    else seen.set(Number.isFinite(code) ? code : levels.levels[i].code, i);
  });
  if (!seen.size || !report.assigned) return { levels, report };
  if (moves.size) report.moved = moves.size;
  return { levels: relabel(steps, levels, out, moves), report };
}
