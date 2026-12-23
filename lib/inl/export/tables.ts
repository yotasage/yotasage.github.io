/**
 * L9a: the analyser's tables as CSV or TSV (milestones.md L9a): per code (every column of the Codes table, the typed
 * limits' pass or fail), per visit (every column of the Visits table, clock times in ISO 8601 on the log's own clock
 * and, for a log whose clock is fitted onto another's, on that clock too), per run, and the levels over time as a CSV
 * the plotter opens (an ISO 8601 time column, one column per log and the pair's differential). Numbers are written in
 * full precision (`String(v)`, never rounded for display), a header row carries the units, text cells go through
 * `cell` (security.md S5: quoting and the formula prefix, the rule of the plotter's `csvCell`, kept here so the Codes
 * tab that shares `codeRows` does not carry the plotter's escape module), and download names through `safeFileName`.
 * Framework-free; loaded with the export menu on first use.
 */

import { studentT975 } from '../robust';
import { checkLimits, type Limits } from '../limits';
import { unitFactor, unitText, type ValueUnit } from '../units';
import { refTime } from '../overview';
import { ratioText, type LevelUnit } from '../unitWords';
import type { TimeCorrection } from '../timeCorrection';
import type { LinearityResult, LinearityTable, CodeSpread } from '../linearityTypes';
import type { LevelsResult, Run } from '../levelTypes';
import type { PairedVisit } from '../pairTypes';
import { VISIT_CUT, VISIT_DRIFTING, VISIT_EXCLUDED, VISIT_FEW, VISIT_FLAGGED, VISIT_NOISY, VISIT_OFF_SCHEDULE, VISIT_OUTLIERS, type LogClock, type StepsResult } from '../types';

export type Delimiter = ',' | '\t';

/** One row of the Codes table (the page's Codes tab shows the same rows). */
export interface CodeRow {
  code: number;
  level: number;
  /** The level's bar (V): u or the 95 % interval. */
  levelBar: number;
  dnl: number;
  dnlBar: number;
  inlT: number;
  inlB: number;
  inlI: number;
  inlBar: number;
  visits: number;
  readings: number;
  spread: number;
  /** L8c: the typed limits at this code ('' when none typed). */
  limit: '' | 'pass' | 'inl' | 'dnl' | 'both';
}

export const NO_LIMITS_TABLE: Limits = { inl: null, dnl: null };

/** K15 (BL264): the factor taking a line's LSB to `unit` (V: |LSB| volts, % FS: IEEE 1241 eq. 39); 1 for LSB. */
const factorOf = (line: { lsb: number } | null, unit: ValueUnit, fs: number): number => (line ? unitFactor(unit, line.lsb, fs) : NaN);

/** The rows of the Codes table; K15 (BL264): the DNL, the INL columns and their bars in `unit`, each INL column on
 *  its own line's LSB (V in volts, never prefixed), the limits checked as typed. */
export function codeRows(tb: LinearityTable, spread: ReadonlyMap<number, CodeSpread>, interval: '95' | 'u', limits: Limits = NO_LIMITS_TABLE, unit: ValueUnit = 'lsb'): CodeRow[] {
  const chk = checkLimits(tb, limits);
  const ch = tb.chosen;
  const fs = tb.fullScaleV;
  const kc = factorOf(ch, unit, fs);
  const kT = factorOf(tb.terminal, unit, fs);
  const kB = factorOf(tb.best, unit, fs);
  const kI = factorOf(tb.ideal, unit, fs);
  const stepOf = new Map(tb.steps.map((q, j) => [q.code, j]));
  const bar = (u: number, k: number) => (interval === '95' ? k * u : u);
  return tb.levels.map((lv, i) => {
    const j = stepOf.get(lv.code);
    return {
      code: lv.code, level: lv.value, levelBar: bar(lv.u, studentT975(lv.df)),
      dnl: ch && j !== undefined ? ch.dnl[j] * kc : NaN, dnlBar: ch && j !== undefined ? bar(ch.dnlU[j], ch.dnlK[j]) * kc : NaN,
      inlT: (tb.terminal?.inl[i] ?? NaN) * kT, inlB: (tb.best?.inl[i] ?? NaN) * kB, inlI: (tb.ideal?.inl[i] ?? NaN) * kI, inlBar: ch ? bar(ch.inlU[i], ch.inlK[i]) * kc : NaN,
      visits: lv.visits, readings: lv.readings, spread: spread.get(lv.code)?.sd ?? NaN,
      limit: !chk ? '' : chk.inl[i] === 'fail' ? (chk.dnl[i] === 'fail' ? 'both' : 'inl') : chk.dnl[i] === 'fail' ? 'dnl' : 'pass',
    };
  });
}

/** A number in full precision; empty when it is not finite. */
export const numCell = (v: number): string => (Number.isFinite(v) ? String(v) : '');

export const LIMIT_TEXT = { '': '', pass: 'pass', inl: 'fail INL', dnl: 'fail DNL', both: 'fail INL and DNL' } as const;

const NUMERIC = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;
const FORMULA = new RegExp('^[=+@\\u0009\\u000d-]');
const QUOTE = new RegExp('["\\u000a\\u000d]');

/** A cell: a text starting like a formula gets a `'` (unless it is a number), and one with the delimiter, quotes or line breaks is quoted. */
export function cell(value: string, d: Delimiter): string {
  let s = value;
  if (FORMULA.test(s) && !NUMERIC.test(s)) s = `'${s}`;
  if (s.includes(d) || QUOTE.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

/** Rows of cells as text: each cell by `cell`, CRLF lines with a final CRLF. */
export function joined(rows: readonly string[][], d: Delimiter): string {
  return rows.map((r) => r.map((c) => cell(c, d)).join(d)).join('\r\n') + '\r\n';
}

/** The Codes table: a header row with units, then one row per code (the limits column when limits are typed). The
 *  ideal line's column says "assumed" when its line was assumed from the data (L13c, D25). */
export function codesText(rows: readonly CodeRow[], ideal: boolean | 'assumed', interval: '95' | 'u', d: Delimiter, unit: ValueUnit = 'lsb', check?: 'value', measured = false): string {
  const head = codesHead(ideal, interval, unit, measured);
  const lim = rows.some((r) => r.limit !== '');
  if (lim) head.push(check === 'value' ? 'Limits (value inside)' : 'Limits (95 % interval inside)');
  const out = [head];
  for (const r of rows) {
    out.push([String(r.code), numCell(r.level), numCell(r.levelBar), numCell(r.dnl), numCell(r.dnlBar), numCell(r.inlT), numCell(r.inlB), ...(ideal ? [numCell(r.inlI)] : []), numCell(r.inlBar), String(r.visits), String(r.readings), numCell(r.spread), ...(lim ? [LIMIT_TEXT[r.limit]] : [])]);
  }
  return joined(out, d);
}

/** K15: the Codes table's header row (without the limits column), the INL and DNL in `unit`. K27a (BL701): with
 *  `measured` (no ideal line, `fullScaleFrom: 'measured'`) % FS is written as "% FS of the measured span". */
export function codesHead(ideal: boolean | 'assumed', interval: '95' | 'u', unit: ValueUnit = 'lsb', measured = false): string[] {
  const bar = interval === '95' ? 'U95' : 'u';
  const u = unitText(unit) + (measured && unit === 'pctfs' ? ' of the measured span' : '');
  return ['Code', 'Level (V)', `Level ${bar} (V)`, `DNL (${u})`, `DNL ${bar} (${u})`, `INL end-point (${u})`, `INL best fit (${u})`, ...(ideal ? [ideal === 'assumed' ? `INL ideal assumed from the data (${u})` : `INL ideal (${u})`] : []), `INL ${bar} (${u})`, 'Visits', 'Readings', 'Spread over runs (V)'];
}

// ── Visits and runs ─────────────────────────────────────────────────────────────────────────────────────────────

/** A log's visits, levels and clock as the tables read them. */
export interface LogTables {
  name: string;
  steps: StepsResult;
  levels: LevelsResult;
  lin: LinearityResult | null;
  /** Whether the log's times are clock times (else seconds from its start). */
  timed: boolean;
  /** The clock onto another log's (N of a pair), its first reading (the clock's reference when it has none) and that log's name. */
  clock: LogClock | null;
  firstMs: number;
  clockOf: string | null;
  /** K27a (BL581): the typed time correction the log's times are given with (none when left out). */
  time?: TimeCorrection;
}

/** A time cell: ISO 8601 in UTC with milliseconds for clock times, seconds otherwise. */
export function timeCell(ms: number, timed: boolean): string {
  if (!Number.isFinite(ms)) return '';
  return timed ? new Date(ms).toISOString() : String(ms / 1000);
}

const QUALITY: Array<[number, string]> = [
  [VISIT_EXCLUDED, 'excluded'], [VISIT_DRIFTING, 'drifting'], [VISIT_NOISY, 'noisy'], [VISIT_OUTLIERS, 'outliers'], [VISIT_FLAGGED, 'flagged'],
  [VISIT_FEW, 'few readings'], [VISIT_OFF_SCHEDULE, 'off schedule'], [VISIT_CUT, 'cut at the range'],
];

export function qualityWords(q: number): string {
  const w = QUALITY.filter(([bit]) => q & bit).map(([, k]) => k);
  return w.length ? w.join('; ') : 'ok';
}

/** How a log's times reach the reference clock, in words (the Visits CSV's Clock column). */
export function clockWords(g: LogTables): string {
  const time = g.time ? `; times corrected: × ${g.time.factor} from the first reading, offset ${g.time.offsetMs} ms` : '';
  if (!g.clock || !g.clockOf) return `own (reference)${time}`;
  return `onto ${g.clockOf}'s: offset ${g.clock.offsetMs} ms, rate ${g.clock.ratePpm} ppm${g.clock.auto ? ' (fitted)' : ' (typed)'}${time}`;
}

/** K18 (BL280): a P/N pair's paired visits for the visits CSV, so the numpy script pools the matched differential as
 *  the analyser does (lib/inl/linearity.ts `pairRecordsJob`). */
export interface PairTables {
  /** The pair's shown name ("P − N"). */
  name: string;
  pairs: readonly PairedVisit[];
  /** P's levels (the pair's codes and runs are P's). */
  pLevels: LevelsResult;
  timed: boolean;
  /** K24b (BL297): `V/V` when both logs are ratios to a reference. */
  unit?: LevelUnit;
}

/**
 * Per visit of every log: the Visits table's columns, times on the log's own clock and on the reference clock (the
 * same for a log without a clock; for N of a pair, its fitted or typed clock onto P's applied, as the Clock column says).
 * K18 (BL280): "In runs" lists every run a visit belongs to (a visit where two runs meet counts in both, as the
 * analyser's per-run tables count it); with `pairs`, each paired visit of the pair follows as a row of the log named
 * "P − N": P − N over the readings paired in time (Mean, u and Sigma), on P's code and run, Role "matched" when the
 * analyser's matched differential uses it.
 */
export function visitsText(logs: readonly LogTables[], d: Delimiter, pairs: readonly PairTables[] = []): string {
  const unit = logs.every((g) => g.timed) ? 'ISO 8601, UTC' : 's';
  const head = ['Log', 'Visit', 'Run', 'Code', `Start (${unit}, own clock)`, `End (${unit}, own clock)`, `Start (${unit}, reference clock)`, `End (${unit}, reference clock)`, 'Clock',
    'First reading', 'Last reading', 'Readings used', 'Clipped', 'Flagged left out', 'Mean (V)', 'Median (V)', 'u (V)', 'Sigma (V)', 'n_eff', 'Slope (V/s)', 'Slope u (V/s)', 'Step in (V)', 'Quality', 'Dwell class', 'Role', 'In runs'];
  // K24b (BL297): a log that is a ratio to its reference has no volts: the heads say so, with a unit per row where only some are.
  const units = [...logs.map((g) => g.lin?.unit), ...pairs.map((q) => q.unit)];
  const some = units.some(Boolean);
  const mixed = some && !units.every(Boolean);
  if (some) for (let i = 9; i < head.length; i++) head[i] = mixed ? head[i].replace('(V', '(V or V/V').replace('V/s', 'V/V per s') : ratioText(head[i]);
  if (mixed) head.push('Value unit');
  const own = (u: LevelUnit | undefined) => (mixed ? [u ?? 'V'] : []);
  const out = [head];
  for (const g of logs) {
    const vs = g.steps.visits;
    const cw = clockWords(g);
    const inRuns = new Map<number, number[]>();
    g.levels.runs.forEach((r, k) => {
      for (const m of r.members) {
        const l = inRuns.get(m);
        if (!l) inRuns.set(m, [k + 1]);
        else if (!l.includes(k + 1)) l.push(k + 1);
      }
    });
    for (let i = 0; i < vs.length; i++) {
      const v = vs[i];
      const a = g.levels.visits[i];
      const code = a && a.level >= 0 ? g.levels.levels[a.level]?.code ?? null : null;
      out.push([
        g.name, String(i + 1), a && a.run >= 0 ? String(a.run + 1) : '', code === null ? '' : String(code), timeCell(v.startMs, g.timed), timeCell(v.endMs, g.timed),
        timeCell(refTime(v.startMs, g.clock, g.firstMs), g.timed), timeCell(refTime(v.endMs, g.clock, g.firstMs), g.timed), cw,
        String(v.start), String(v.end), String(v.n), String(v.clipped), String(v.flaggedOut), numCell(v.mean), numCell(v.median), numCell(v.se), numCell(v.sigma), numCell(v.nEff),
        numCell(v.slope), numCell(v.sigmaSlope), numCell(v.stepIn), qualityWords(v.quality), String(v.dwellClass + 1), a ? a.role : '', (inRuns.get(i) ?? []).join(' '), ...own(g.lin?.unit),
      ]);
    }
  }
  for (const q of pairs) {
    q.pairs.forEach((v, i) => {
      const lv = v.pLevel >= 0 ? q.pLevels.levels[v.pLevel] : undefined;
      const run = v.pRun >= 0 ? String(v.pRun + 1) : '';
      out.push([
        q.name, String(i + 1), run, lv ? String(lv.code) : '', timeCell(v.startMs, q.timed), timeCell(v.endMs, q.timed), timeCell(v.startMs, q.timed), timeCell(v.endMs, q.timed), "P's",
        String(v.pFrom), String(v.pTo), String(v.count), String(v.clipped), '', numCell(v.diff), '', numCell(v.diffSe), numCell(v.diffSigma), '', '', '', '', '', '',
        v.consistent && lv ? 'matched' : 'not matched', run, ...own(q.unit),
      ]);
    });
  }
  return joined(out, d);
}

const CAUSE: Record<string, string> = { 'log-start': 'log start', 'log-end': 'log end', gap: 'gap', reset: 'reset', reversal: 'reversal', jump: 'jump', dwell: 'dwell' };

/** Per run of every log: the Runs table's columns. */
export function runsText(logs: readonly LogTables[], d: Delimiter): string {
  const unit = logs.every((g) => g.timed) ? 'ISO 8601, UTC' : 's';
  const head = ['Log', 'Run', 'Counts', 'Direction', 'First code', 'Last code', 'Visits', 'Full', 'Missing at start', 'Missing at end', 'Start cause', 'End cause', 'Dwell class', 'Dwell (readings)', 'Dwell (s)', `Start (${unit}, own clock)`, `End (${unit}, own clock)`, 'Readings'];
  const out = [head];
  for (const g of logs) {
    const vs = g.steps.visits;
    g.levels.runs.forEach((r: Run, k) => {
      const counts = g.lin?.runs.find((q) => q.run === k)?.included;
      out.push([
        g.name, String(k + 1), counts === undefined ? '' : counts ? 'yes' : 'no', r.direction > 0 ? 'up' : 'down', String(r.firstCode), String(r.lastCode), String(r.members.length),
        r.full ? 'yes' : 'no', String(r.missingAtStart), String(r.missingAtEnd), CAUSE[r.startCause] ?? r.startCause, CAUSE[r.endCause] ?? r.endCause, String(r.dwellClass + 1),
        numCell(r.dwell), numCell(r.dwellMs / 1000), timeCell(vs[r.members[0]]?.startMs ?? r.startMs, g.timed), timeCell(vs[r.members[r.members.length - 1]]?.endMs ?? r.endMs, g.timed), String(r.readings),
      ]);
    });
  }
  return joined(out, d);
}

// ── Levels over time, for the plotter ───────────────────────────────────────────────────────────────────────────

/** A column of the plotter's CSV: spans of time (on the reference clock) at a level. */
export interface LevelColumn {
  name: string;
  unit?: LevelUnit;
  spans: Array<{ fromMs: number; toMs: number; value: number }>;
}

/** A log's visits on the reference clock (its fitted clock applied), the visits left out skipped. */
export function visitColumn(g: LogTables): LevelColumn {
  const spans: LevelColumn['spans'] = [];
  for (const v of g.steps.visits) {
    if (!Number.isFinite(v.mean) || v.quality & VISIT_EXCLUDED) continue;
    spans.push({ fromMs: refTime(v.startMs, g.clock, g.firstMs), toMs: refTime(v.endMs, g.clock, g.firstMs), value: v.mean });
  }
  return { name: g.name, spans, unit: g.lin?.unit };
}

/** The pair's paired visits' P − N (on P's clock). */
export function pairColumn(name: string, pairs: readonly PairedVisit[], unit?: LevelUnit): LevelColumn {
  return { name, unit, spans: pairs.filter((q) => Number.isFinite(q.diff) && q.count > 0).map((q) => ({ fromMs: q.startMs, toMs: q.endMs, value: q.diff })) };
}

/**
 * The levels over time: one row at every visit's start and end (the reference clock), each column holding the level of
 * its visit covering that time (empty between visits, so each visit is a flat piece). With clock times the first
 * column is ISO 8601 in UTC, which the plotter's delimited reader takes as clock time (lib/waveforms/timestamp.ts).
 */
export function levelsOverTimeText(cols: readonly LevelColumn[], timed: boolean): { text: string; rows: number } {
  const times = new Set<number>();
  for (const c of cols) for (const s of c.spans) if (Number.isFinite(s.fromMs) && Number.isFinite(s.toMs)) times.add(s.fromMs), times.add(s.toMs);
  const ts = [...times].sort((a, b) => a - b);
  const sorted = cols.map((c) => [...c.spans].sort((a, b) => a.fromMs - b.fromMs));
  const at = cols.map(() => 0);
  const out: string[][] = [[timed ? 'Time' : 'Time (s)', ...cols.map((c) => `${c.name} (${c.unit ?? 'V'})`)]];
  for (const t of ts) {
    const row = [timeCell(t, timed)];
    for (let k = 0; k < cols.length; k++) {
      const sp = sorted[k];
      let i = at[k];
      while (i < sp.length && sp[i].toMs < t) i++;
      at[k] = i;
      row.push(i < sp.length && sp[i].fromMs <= t ? numCell(sp[i].value) : '');
    }
    out.push(row);
  }
  return { text: joined(out, ','), rows: ts.length };
}

// ── File names ──────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * A download name from the visitor's names (security.md S5): letters, digits, `.`, `-`, `_` and `+` kept, anything
 * else (path separators, control and reserved characters) a `_`, at most 80 characters, never empty or hidden.
 */
export function safeFileName(stem: string, ext: string): string {
  let s = stem.normalize('NFC').replace(/[^\p{L}\p{N}._+-]+/gu, '_').replace(/_+/g, '_').replace(/^[._]+|[._]+$/g, '');
  if (s.length > 80) s = s.slice(0, 80).replace(/[._]+$/, '');
  if (!s || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(s)) s = `inl${s ? `_${s}` : ''}`;
  return `${s}.${ext.replace(/[^a-z0-9.]/gi, '')}`;
}
