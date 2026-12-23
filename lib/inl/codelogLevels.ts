/**
 * K24b (BL295): a levels result with the codes of a code log (codelog.ts): each measured level under its code, a visit the
 * log gives another code moved to that code's level (made when there is none), two levels of one code made one; then what
 * follows from the codes: the levels' order (from the lowest voltage up, as the codes go), the visits' and runs' levels,
 * the runs' first and last code and ends, the codes out of order, and the missing codes: those the log never set. A step
 * of several median steps between two codes the log set one after the other is no missing code. Levels whose visits and
 * code stay as they were keep every number.
 */
import type { Level, LevelsResult, MissingCodes, NonMonotonic, Run } from './levelTypes';
import { VISIT_EXCLUDED, type StepsResult } from './types';

/** Codes named in one entry of the missing codes at most (a log of scattered codes may skip millions). */
const NAMED_MAX = 4096;

const median = (v: number[]): number => {
  const s = v.slice().sort((a, b) => a - b);
  return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : NaN;
};

/** `codes`: per level the log's code (NaN: none of its visits got one); `moves`: visits with a code of their own. */
export function relabel(steps: StepsResult, levels: LevelsResult, codes: readonly number[], moves: ReadonlyMap<number, number>): LevelsResult {
  const old = levels.levels;
  // The step between neighbouring codes and how the codes go, from the measured levels.
  const given = codes.flatMap((c, i) => (old[i].measured && Number.isFinite(c) ? [i] : []));
  let turn = 0;
  const gaps: number[] = [];
  for (let q = 1; q < given.length; q++) {
    const d = codes[given[q]] - codes[given[q - 1]];
    turn += Math.sign(d);
    if (d) gaps.push(Math.abs(d) / Math.max(1, given[q] - given[q - 1]));
  }
  const up = turn !== 0 ? turn > 0 : levels.settings.direction === 'up';
  const stepOf = Math.max(1, Math.round(median(gaps)) || 1);

  // A level without a code from the log: from its nearest neighbours that have one, when it lies between or beside them.
  const code = codes.map((c, i) => {
    if (Number.isFinite(c)) return c;
    const q = given.findIndex((k) => k > i);
    const below = q < 0 ? given[given.length - 1] : q > 0 ? given[q - 1] : undefined;
    const above = q < 0 ? undefined : given[q];
    const from = (k: number) => codes[k] + (up ? 1 : -1) * stepOf * (i - k);
    if (below === undefined || above === undefined) return from((below ?? above)!);
    return from(below) === from(above) ? from(below) : NaN;
  });

  const { runs: oldRuns, runClasses } = levels;
  const runsOf = new Map<number, number[]>();
  oldRuns.forEach((r, ri) => r.members.forEach((vi) => {
    const l = runsOf.get(vi);
    if (l) l.push(ri);
    else runsOf.set(vi, [ri]);
  }));
  const included = (vi: number) => {
    const rs = runsOf.get(vi);
    return !rs || levels.settings.allClasses || rs.some((r) => runClasses[oldRuns[r].dwellClass]?.dominant);
  };

  // Each code's levels and visits.
  const groups = new Map<number, { from: number[]; visits: number[]; whole: boolean }>();
  const group = (c: number) => {
    let g = groups.get(c);
    if (!g) groups.set(c, (g = { from: [], visits: [], whole: true }));
    return g;
  };
  old.forEach((lv, i) => {
    if (!lv.measured) return;
    const c = Number.isFinite(code[i]) ? code[i] : lv.code;
    const stay = lv.visits.filter((vi) => !moves.has(vi));
    if (stay.length) {
      const g = group(c);
      if (g.from.length || g.visits.length || stay.length < lv.visits.length) g.whole = false;
      g.from.push(i);
      g.visits.push(...stay);
    }
    for (const vi of lv.visits) {
      const to = moves.get(vi);
      if (to === undefined) continue;
      const g = group(to);
      g.whole = false;
      g.visits.push(vi);
    }
  });
  const levelOf = (c: number, visits: number[], shared: boolean): Level => {
    const vs = [...new Set(visits)].sort((a, b) => a - b);
    const quiet = vs.filter((i) => levels.visits[i]?.role !== 'noisy' && !(steps.visits[i].quality & VISIT_EXCLUDED));
    const pool = quiet.length ? quiet : vs;
    const inc = pool.filter(included);
    const use = inc.length ? inc : pool;
    let sw = 0;
    let s = 0;
    let s2 = 0;
    let lo = Infinity;
    let hi = -Infinity;
    for (const i of use) {
      const v = steps.visits[i];
      sw += v.n;
      s += v.n * v.mean;
      s2 += (v.n * v.se) ** 2;
      lo = Math.min(lo, v.mean);
      hi = Math.max(hi, v.mean);
    }
    return {
      code: c, value: sw > 0 ? s / sw : NaN, se: sw > 0 ? Math.sqrt(s2) / sw : NaN, spread: use.length ? hi - lo : NaN, visits: vs,
      runs: [...new Set(vs.flatMap((i) => runsOf.get(i) ?? []))].sort((a, b) => a - b), used: use.length, measured: true, filled: false, shared, valueRank: -1,
    };
  };
  const out: Level[] = [...groups].map(([c, g]) => (g.whole && g.from.length === 1 ? { ...old[g.from[0]], code: c } : levelOf(c, g.visits, g.from.length > 0 && g.from.every((i) => old[i].shared))));
  // Places nobody measured stay where the log leaves room for them.
  old.forEach((lv, i) => {
    if (lv.measured || !Number.isFinite(code[i]) || groups.has(code[i]) || out.some((l) => l.code === code[i])) return;
    out.push({ ...lv, code: code[i] });
  });
  out.sort((a, b) => (up ? a.code - b.code : b.code - a.code));
  const indexOf = new Map(out.map((l, i) => [l.code, i]));
  const changed = moves.size > 0 || out.length !== old.length;
  const toNew = old.map((lv, i) => (lv.measured ? indexOf.get(Number.isFinite(code[i]) ? code[i] : lv.code) : indexOf.get(code[i])) ?? -1);
  const placeOf = (vi: number, was: number): number => (moves.has(vi) ? indexOf.get(moves.get(vi)!)! : was >= 0 ? toNew[was] : -1);

  const measured = out.map((_, i) => i).filter((i) => out[i].measured);
  measured.slice().sort((a, b) => out[a].value - out[b].value).forEach((k, rank) => (out[k].valueRank = rank));
  const diffs: number[] = [];
  for (let q = 1; q < measured.length; q++) if (measured[q] - measured[q - 1] === 1 && !out[measured[q]].shared) diffs.push(out[measured[q]].value - out[measured[q - 1]].value);
  const levelStepV = changed && diffs.length ? median(diffs) : levels.levelStepV;
  const nonMonotonic: NonMonotonic[] = [];
  for (let q = 1; q < measured.length; q++) {
    const [a, b] = [out[measured[q - 1]], out[measured[q]]];
    const dv = b.value - a.value;
    if (!b.shared && dv <= 0) nonMonotonic.push({ code: b.code, prevCode: a.code, deltaV: dv, steps: dv / levelStepV });
  }

  const first = measured.length ? out[measured[0]].code : NaN;
  const last = measured.length ? out[measured[measured.length - 1]].code : NaN;
  const sign = up ? 1 : -1;
  const missing: MissingCodes[] = [];
  const codesAfter = (c: number, n: number) => Array.from({ length: Math.min(n, NAMED_MAX) }, (_, j) => c + sign * stepOf * (j + 1));
  for (let q = 1; q < measured.length; q++) {
    const [a, b] = [out[measured[q - 1]], out[measured[q]]];
    const n = Math.ceil(Math.abs(b.code - a.code) / stepOf) - 1;
    if (n > 0) missing.push({ kind: 'not-measured', codes: codesAfter(a.code, n), below: a.code, above: b.code, steps: NaN, filled: false });
    if (b.shared) missing.push({ kind: 'shared', codes: [a.code, b.code], below: a.code, above: b.code, steps: 0, filled: false });
  }
  const span = measured.length ? Math.round(Math.abs(last - first) / stepOf) + 1 : 0;
  let expected = levels.expected ?? null;
  if (expected) {
    const end = Math.max(0, expected.codes - span);
    if (end && measured.length) {
      const top = up ? last : first;
      const list = Array.from({ length: Math.min(end, NAMED_MAX) }, (_, j) => top + stepOf * (j + 1));
      missing.push({ kind: 'not-measured', codes: list, below: up ? top : NaN, above: up ? NaN : top, steps: NaN, filled: false });
    }
    expected = { codes: expected.codes, found: span, filled: 0, end };
  }

  // The runs on the new places. A run's last visit may hold several codes: the last of them is its old last level's.
  const oldAt = new Map(old.map((l, i) => [l.code, i]));
  const runs = oldRuns.map((r): Run => {
    if (r.align === 'none' || !r.members.length) return r;
    const lv = r.members.map((vi, k) => placeOf(vi, r.levels[k]));
    const e = r.members.length - 1;
    const lastAt = moves.has(r.members[e]) || r.spans[e] <= 1 ? lv[e] : toNew[oldAt.get(r.lastCode) ?? -1] ?? lv[e];
    if (lv[0] < 0 || lastAt < 0) return { ...r, levels: lv };
    const [firstCode, lastCode] = [out[lv[0]].code, out[lastAt].code];
    const atStart = changed ? (r.direction > 0 ? lv[0] : out.length - 1 - lv[0]) : r.missingAtStart;
    const atEnd = changed ? (r.direction > 0 ? out.length - 1 - lastAt : lastAt) : r.missingAtEnd;
    return {
      ...r, levels: lv, firstCode, lastCode, codeDirection: (Math.sign(lastCode - firstCode) || (up ? r.direction : -r.direction)) as 1 | -1,
      missingAtStart: atStart, missingAtEnd: atEnd, full: atStart === 0 && atEnd === 0,
    };
  });
  return {
    ...levels, levelStepV, runs, levels: out, visits: levels.visits.map((a, vi) => ({ ...a, level: placeOf(vi, a.level) })), nonMonotonic, missing, expected,
    axis: levels.axis ? { ...levels.axis, positions: changed ? out.length : levels.axis.positions } : levels.axis,
  };
}
