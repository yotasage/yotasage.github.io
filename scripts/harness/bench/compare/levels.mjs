// Instrument control, the real-run check bar of D56 on a few long levels (X8). Dependency-free; Node 22 or newer.
//
// The staircase path of bar.mjs needs 10 steps both files share: its clock fit matches edges by votes and its levels
// are the steps between two matched edges. A run with a few long fixed levels (R2: five DAC codes held a minute or two
// each) has too few edges for either. Here the clock comes from the few edges there are (a rate and an offset from 2
// edges up; from 1 edge an offset only, the rate the meter log's usual drift or `--ppm`), every level is compared
// (the first and last too, bounded by the files' ends), and HOLD at the panel is allowed for: the bench file holds the
// display's frozen reading then (D60) while the meter's own log goes on live, so a bench edge that ends a frozen
// stretch is late (the DAC stepped before HOLD was released) and only says the true edge was earlier, and the frozen
// tail before it is left out of the level (the DAC may have stepped under it). The rows' part is bar.mjs's own.
// `checkRun` is what compare.mjs calls: the staircase path, and this one when that finds fewer than `minSteps` steps
// or when `levels` is asked for. See README.md.

import { BAR, barText, checkBar, checkSum, clock, fit, mv, prepare, quantile, rowsLines, rowsPart, sortedOf, span, sumText } from './bar.mjs';

export const LEVELS = {
  ppm: 2360, // the meter's own log against the PC: its stamps run this slow (R1: 5.6 s over 40 minutes, notes-X3)
  heldRows: 10, // this many equal rows in a row in a file are a frozen reading (HOLD): live readings never repeat so
  // often at 9 digits (the bench's) and rarely at 6 (R2's meter logs: 7.5 and 8.4 % of rows equal the one before)
};

/** mV with its sign, `+0.000` for what rounds to nothing. */
const signed = (v) => {
  const t = mv(v);
  return /^-0\.0+$/.test(t) ? t.slice(1).replace(/^/, '+') : t[0] === '-' ? t : `+${t}`;
};

/** The true median (the mean of the middle two for an even count): with two levels each is half the difference off. */
function middle(list) {
  const s = sortedOf(list);
  const h = s.length >> 1;
  return s.length === 0 ? Number.NaN : s.length % 2 === 1 ? s[h] : (s[h - 1] + s[h]) / 2;
}

/** How many rows up to and including row `i` hold the same value as row `i`. */
function runBefore(f, i) {
  let k = i;
  while (k > 0 && f.v[k - 1] === f.v[i]) k--;
  return i - k + 1;
}

/** The time a run of rows `i0`…`i1` passed half way from `v[i0]` to `v[i1]` (as findEdges of bar.mjs times an edge). */
function halfWay(f, i0, i1) {
  const before = f.v[i0];
  const after = f.v[i1];
  const half = (before + after) / 2;
  for (let q = i0 + 1; q <= i1; q++) {
    if ((f.v[q] - half) * (after - before) < 0) continue;
    return f.t[q - 1] + ((half - f.v[q - 1]) / (f.v[q] - f.v[q - 1])) * (f.t[q] - f.t[q - 1]);
  }
  return f.t[i1];
}

/**
 * The edges of a file for few levels: findEdges' edges, an edge broken by a doubled reading in between joined again
 * (two edges of one sign less than two trims apart, no level between them could be judged), each marked `held` when
 * the rows before it are a frozen reading (HOLD released after the input stepped: the edge is late).
 */
function edgesOf(P, o) {
  const { f } = P;
  const out = [];
  for (const e of P.edges) {
    const last = out[out.length - 1];
    if (last !== undefined && Math.sign(last.size) === Math.sign(e.size) && f.t[e.i0] - f.t[last.i1] < 2 * o.trimMs && !P.gapRows.some((g) => g >= last.i1 && g < e.i0)) {
      last.i1 = e.i1;
      last.size = f.v[e.i1] - f.v[last.i0];
      last.t = halfWay(f, last.i0, last.i1);
      continue;
    }
    out.push({ ...e });
  }
  for (const e of out) {
    const run = runBefore(f, e.i0);
    e.held = run >= o.heldRows;
    e.heldFrom = e.held ? e.i0 - run + 1 : -1; // the first row of the frozen stretch
  }
  return out;
}

/**
 * The parts of a file between its edges and gaps, each with its live extent `[from, to]` (its own clock): after the
 * edge before it (and the trim), up to the edge after it (less the trim), or up to the frozen stretch that ends at
 * that edge when it is held. `heldTo` marks the latter.
 */
function partsOf(P, E, o) {
  const { f } = P;
  const ends = [];
  for (const e of E) ends.push({ end: e.i0, start: e.i1, edge: e });
  for (const g of P.gaps) ends.push({ end: g.i, start: g.i + 1, edge: null });
  ends.sort((x, y) => x.end - y.end);
  const parts = [];
  let start = 0;
  let after = null; // the edge the part starts at
  for (const x of [...ends, { end: f.t.length - 1, start: f.t.length, edge: null }]) {
    const i1 = x.edge?.held ? x.edge.heldFrom : x.end;
    const from = after === null ? f.t[start] : after.t + o.trimMs;
    const to = x.edge === null ? f.t[x.end] : x.edge.held ? f.t[i1] : x.edge.t - o.trimMs;
    if (to > from) parts.push({ i0: start, i1, from, to, heldTo: x.edge?.held === true });
    start = x.start;
    after = x.edge;
  }
  return parts;
}

/** A file's frozen stretches (`heldRows` equal rows or more) as `[from, to, rows after the first]` of its own clock. */
function frozenOf(f, o) {
  const out = [];
  for (let i = 0; i < f.t.length; ) {
    let j = i;
    while (j + 1 < f.t.length && f.v[j + 1] === f.v[i]) j++;
    if (j - i + 1 >= o.heldRows && Number.isFinite(f.v[i])) out.push([f.t[i], f.t[j], j - i]);
    i = j + 1;
  }
  return out;
}

/**
 * The values of a file within `[from, to]` (its own clock, `map` takes it to the bench's): the level (the median,
 * consecutive equal values once, as the staircase path's steps) and counts. Rows inside a frozen stretch of either file
 * (`frozen`, bench clock, after the stretch's first row) are left out of both: the frozen file has one reading there
 * and the other file's live ones would compare other moments (the level wanders by tenths of a mV over a minute, R2).
 */
function levelOf(f, from, to, map, frozen) {
  const xs = [];
  let rows = 0;
  let out = 0;
  let last = Number.NaN;
  for (let i = 0; i < f.t.length; i++) {
    if (f.t[i] < from || f.t[i] > to || !Number.isFinite(f.v[i])) continue;
    rows++;
    const tb = map(f.t[i]);
    if (frozen.some(([a, b]) => tb > a && tb <= b)) {
      out++;
      last = Number.NaN;
      continue;
    }
    if (f.v[i] !== last) xs.push(f.v[i]);
    last = f.v[i];
  }
  const level = middle(xs);
  return { level, n: xs.length, rows, frozen: out, sigma: 1.4826 * middle(xs.map((x) => Math.abs(x - level))) };
}

/**
 * The levels both files hold: each live part of file `B` with the part of `M` it overlaps most (on B's clock), over
 * the time both cover, frozen stretches of either left out of both. `list` the levels with `minRows` values in both,
 * `thin` the others; `frozen` counts the stretches and their rows (B's, then M's).
 */
function levelsOf(B, eb, M, em, toBench, toMeter, o) {
  const pb = partsOf(B, eb, o);
  const pm = partsOf(M, em, o).map((p) => ({ ...p, bFrom: toBench(p.from), bTo: toBench(p.to) }));
  const fb = frozenOf(B.f, o);
  const fm = frozenOf(M.f, o);
  const frozen = [...fb, ...fm.map(([a, b]) => [toBench(a), toBench(b)])];
  const list = [];
  const thin = [];
  for (const p of pb) {
    let q = null;
    let most = 0;
    for (const m of pm) {
      const over = Math.min(p.to, m.bTo) - Math.max(p.from, m.bFrom);
      if (over > most) [q, most] = [m, over];
    }
    if (q === null) continue;
    const from = Math.max(p.from, q.bFrom);
    const to = Math.min(p.to, q.bTo);
    const b = levelOf(B.f, from, to, (t) => t, frozen);
    const m = levelOf(M.f, toMeter(from), toMeter(to), toBench, frozen);
    const row = { from, to, b, m, d: b.level - m.level, heldTo: p.heldTo || q.heldTo };
    if (b.n < o.minRows || m.n < o.minRows) thin.push(row);
    else list.push(row);
  }
  return { list, thin, frozen: [fb.length, fb.reduce((s, x) => s + x[2], 0), fm.length, fm.reduce((s, x) => s + x[2], 0)] };
}

// ---- the clocks from a few edges ------------------------------------------------------------------------------------

const like = (x, y, T) => Math.sign(x.size) === Math.sign(y.size) && Math.abs(x.size - y.size) <= Math.max(T, 0.1 * Math.max(Math.abs(x.size), Math.abs(y.size)));

/**
 * The meter's edges matched to the bench's under `line`, in order: a live pair within `tolMs`; a held bench edge
 * (late) from `tolMs` before to `windowMs` after the meter's, a held meter edge the other way round. With `anchor` (a
 * meter time where the line is right) the tolerance grows by `maxPpm` of the time from it: the rate is not known yet.
 */
function matchFew(eb, em, line, T, o, anchor = Number.NaN) {
  const pairs = [];
  let from = 0;
  for (let j = 0; j < em.length; j++) {
    const at = em[j].t + line.a + line.b * (em[j].t - line.x0);
    const tol = o.tolMs + (Number.isNaN(anchor) ? 0 : o.maxPpm * 1e-6 * Math.abs(em[j].t - anchor));
    let best = null;
    for (let i = from; i < eb.length; i++) {
      const r = eb[i].t - at;
      if (r > o.windowMs + tol) break;
      if (!like(eb[i], em[j], T)) continue;
      const live = !eb[i].held && !em[j].held;
      const fits = live ? Math.abs(r) <= tol : eb[i].held && em[j].held ? Math.abs(r) <= o.windowMs + tol : eb[i].held ? r >= -tol : r <= tol && r >= -o.windowMs - tol;
      if (fits && (best === null || (live && !best.live) || (live === best.live && Math.abs(r) < Math.abs(best.r)))) best = { i, j, r, live };
    }
    if (best === null) continue;
    pairs.push(best);
    from = best.i + 1;
  }
  return pairs;
}

/**
 * The clock line bench − meter = a + b·(t − x0) from few edges. Every pair of like edges within the window is a
 * candidate offset at the assumed rate, matched with a tolerance that grows by `maxPpm` away from its own edge; the
 * one that matches the most live edges (then the most edges, then the closest) wins. Then the rate is fitted from 2 live edges up, taken as `ppm` (given or assumed) from 1, and with no
 * live edge at all the offset is the held pair's least lateness (an upper bound).
 */
export function alignFew(eb, em, T, x0, o) {
  const given = o.ppm !== undefined;
  const b0 = (given ? o.ppm : LEVELS.ppm) * 1e-6;
  const cand = [];
  for (const x of eb) for (const y of em) {
    const a = x.t - y.t - b0 * (y.t - x0);
    if (like(x, y, T) && Math.abs(a) <= o.windowMs) cand.push({ a, at: y.t, live: !x.held && !y.held });
  }
  if (cand.length === 0) return null;
  const pool = cand.some((c) => c.live) ? cand.filter((c) => c.live) : cand;
  let best = null;
  for (const c of pool) {
    const line = { a: c.a, b: b0, x0 };
    const pairs = matchFew(eb, em, line, T, o, c.at);
    const live = pairs.filter((p) => p.live).length;
    const err = pairs.reduce((s, p) => s + (p.live ? Math.abs(p.r) : 0), 0);
    if (best === null || live > best.live || (live === best.live && (pairs.length > best.pairs.length || (pairs.length === best.pairs.length && (err < best.err || (err === best.err && Math.abs(c.a) < Math.abs(best.line.a))))))) best = { line, pairs, live, err };
  }
  let { line, pairs } = best;
  let how = '';
  let sigmaPpm = Number.NaN;
  for (let pass = 0; pass < 2; pass++) {
    const lp = pairs.filter((p) => p.live);
    const u = lp.map((p) => em[p.j].t - x0);
    const d = lp.map((p) => eb[p.i].t - em[p.j].t);
    if (lp.length >= 2 && !given) {
      const l = fit(u, d);
      if (Math.abs(l.b) * 1e6 <= o.maxPpm) {
        line = { a: l.a, b: l.b, x0 };
        how = 'fitted';
        const mu = u.reduce((s, x) => s + x, 0) / u.length;
        const sxx = u.reduce((s, x) => s + (x - mu) * (x - mu), 0);
        sigmaPpm = (o.periodMs / Math.sqrt(6) / Math.sqrt(sxx)) * 1e6; // each edge's time within a row period in both files
      } else {
        line = { a: d.reduce((s, x, k) => s + x - b0 * u[k], 0) / d.length, b: b0, x0 };
        how = 'assumed-wild';
      }
    } else if (lp.length >= 1) {
      line = { a: d.reduce((s, x, k) => s + x - b0 * u[k], 0) / d.length, b: b0, x0 };
      how = given ? 'given' : 'assumed';
    } else {
      // Only held edges: each says the true edge was earlier, so the least late one bounds the offset from above.
      line = { a: Math.min(...pairs.map((p) => eb[p.i].t - em[p.j].t - b0 * (em[p.j].t - x0))), b: b0, x0 };
      how = given ? 'given-held' : 'assumed-held';
    }
    pairs = matchFew(eb, em, line, T, o);
  }
  return { line, pairs, how, sigmaPpm };
}

// ---- bench against the meter's own log on a few levels --------------------------------------------------------------

/**
 * D56's bar on a few long levels: `bench` and `meter` as `parseLog` gives them. Returns the report as data
 * (`levelsText` prints it) in the shape of checkBar's, with `mode: 'levels'` and the levels one by one in `levels.list`.
 * `staircase`: what the staircase path found, for the report (`{ steps }`), or undefined when `levels` was asked for.
 */
export function checkLevels(bench, meter, options = {}, staircase = undefined) {
  const o = { ...BAR, ...LEVELS, ...options, ppm: options.ppm };
  const B = prepare(bench, o);
  const M = prepare(meter, o);
  const eb = edgesOf(B, o);
  const em = edgesOf(M, o);
  const out = { mode: 'levels', staircase, bench: bench.name, meter: meter.name, o, benchRows: B.f.t.length, meterRows: M.f.t.length, edges: [eb.length, em.length], held: [eb.filter((e) => e.held).length, em.filter((e) => e.held).length], noise: [B.sigma, M.sigma], why: [], verdict: 'NO-STEPS' };
  const x0 = (M.f.t[0] + M.f.t[M.f.t.length - 1]) / 2;
  const al = alignFew(eb, em, Math.max(B.threshold, M.threshold), x0, { ...o, periodMs: Math.max(B.f.periodMs, M.f.periodMs) });
  if (al === null || al.pairs.length === 0) {
    out.why.push(`no edge of like size in both files within ${o.windowMs / 1000} s of the same clock time (edges: bench ${eb.length}, meter ${em.length}): the clocks cannot be aligned, nor the levels paired (try --window)`);
    return out;
  }
  const { line } = al;
  out.line = line;
  const toBench = (tm) => tm + line.a + line.b * (tm - line.x0);
  const toMeter = (tb) => (tb - line.a + line.b * line.x0) / (1 + line.b);
  const live = al.pairs.filter((p) => p.live).map((p) => Math.abs(eb[p.i].t - toBench(em[p.j].t)));
  const late = al.pairs.filter((p) => !p.live).map((p) => eb[p.i].t - toBench(em[p.j].t));
  out.matchedEdges = al.pairs.length;
  out.clock = { start: toBench(M.f.t[0]) - M.f.t[0], end: toBench(M.f.t[M.f.t.length - 1]) - M.f.t[M.f.t.length - 1], ppm: line.b * 1e6, how: al.how, sigmaPpm: al.sigmaPpm, live: live.length, max: live.length > 0 ? Math.max(...live) : Number.NaN, late };

  out.rows = rowsPart(B, M, meter, line, o);

  const { list, thin, frozen } = levelsOf(B, eb, M, em, toBench, toMeter, o);
  out.frozen = frozen;
  const v = { list, thin, verdict: 'NO-STEPS', why: [] };
  out.levels = v;
  out.steps = list.length;
  if (list.length < 2) v.why.push(`only ${list.length} level${list.length === 1 ? '' : 's'} both files hold with ${o.minRows} values or more (2 needed)`);
  else {
    const d = list.map((x) => x.d);
    v.offset = middle(d);
    for (const x of list) x.dev = x.d - v.offset;
    const a = sortedOf(list.map((x) => Math.abs(x.dev)));
    v.median = quantile(a, 0.5);
    v.max = a[a.length - 1];
    v.spread = Math.max(...d) - Math.min(...d);
    v.gainPpm = list.length >= 3 ? fit(list.map((x) => x.m.level), d).b * 1e6 : Number.NaN;
    v.off = list.filter((x) => Math.abs(x.dev) > o.levelV).sort((x, y) => Math.abs(y.dev) - Math.abs(x.dev));
    v.verdict = 'PASS';
    if (v.off.length > 0) {
      v.verdict = 'FAIL';
      v.why.push(`${v.off.length} of ${list.length} levels differ from the offset by more than ${mv(o.levelV)} mV (spread ${mv(v.spread)} mV)`);
    } else if (Math.abs(v.offset) > o.levelV) v.verdict = 'PASS-OFFSET';
  }
  if (out.rows.verdict === 'FAIL') out.why.push(...out.rows.why);
  if (v.verdict !== 'PASS' && v.verdict !== 'PASS-OFFSET') out.why.push(...v.why);
  out.verdict = out.why.length > 0 ? (out.rows.verdict === 'PASS' && v.verdict === 'NO-STEPS' ? 'NO-STEPS' : 'FAIL') : v.verdict;
  return out;
}

const HOW = {
  fitted: 'rate fitted',
  assumed: 'offset only, the rate assumed as the meter log\'s usual drift (--ppm sets it)',
  given: 'offset only, the rate given by --ppm',
  'assumed-wild': 'offset only, the rate assumed as the meter log\'s usual drift: the fitted one was beyond --max-ppm',
  'assumed-held': 'no live edge in both files: offset from the least late held edge (an upper bound), the rate assumed (--ppm sets it)',
  'given-held': 'no live edge in both files: offset from the least late held edge (an upper bound), the rate given by --ppm',
};

export function levelsText(r, list = 10) {
  const L = [`D56's bar on a few long levels (rows and levels): bench ${r.bench} ${r.benchRows} rows, meter's log ${r.meter} ${r.meterRows} rows`];
  L.push(r.staircase === undefined ? 'judged as a few long levels (--levels)' : `judged as a few long levels: the staircase path found ${r.staircase.steps ?? 0} steps both files hold (${r.o.minSteps} needed)`);
  L.push(`edges bench ${r.edges[0]}${r.held[0] > 0 ? ` (${r.held[0]} end a frozen reading: HOLD released after the input stepped, late)` : ''}, meter ${r.edges[1]}${r.held[1] > 0 ? ` (${r.held[1]} held)` : ''}; reading noise ${mv(r.noise[0])} and ${mv(r.noise[1])} mV`);
  if (r.line === undefined) {
    L.push(`NO-STEPS: ${r.why.join('; ')}`);
    return L.join('\n');
  }
  const c = r.clock;
  const lates = c.late.length > 0 ? `; ${c.late.length} held edge(s) in the bench file ${c.late.map((x) => (x / 1000).toFixed(1)).join(', ')} s after the meter's` : '';
  L.push(`clocks aligned by ${c.live} live edge(s) of ${r.matchedEdges} matched, ${HOW[c.how]}: bench (PC) − meter ${(c.start / 1000).toFixed(3)} s at the meter log's start, ${(c.end / 1000).toFixed(3)} s at its end, ${c.ppm.toFixed(0)} ppm${c.how === 'fitted' ? ` (± ${c.sigmaPpm.toFixed(0)} ppm from the row periods)` : ''}${c.live > 1 ? `; live edges against the line max ${c.max.toFixed(0)} ms` : ''}${lates}`);
  L.push(...rowsLines(r, list));
  const [nb, rb, nm, rm] = r.frozen;
  if (nb + nm > 0) L.push(`frozen readings (${r.o.heldRows} equal rows or more: HOLD at the panel, D60 writes the frozen reading): bench ${nb} stretch(es), ${rb} rows equal to the one before; meter ${nm}, ${rm} rows; the equal share above counts them, the levels below leave them out of both files`);
  const v = r.levels;
  if (v.offset !== undefined) {
    L.push(`levels of ${v.list.length} levels: bench − meter ${mv(v.offset)} mV (median, the constant offset); each level against it median ${mv(v.median)} mV, max ${mv(v.max)}, spread ${mv(v.spread)} mV; slope with the level ${Number.isFinite(v.gainPpm) ? `${Math.abs(v.gainPpm) < 0.5 ? '0' : v.gainPpm.toFixed(0)} ppm` : '(3 levels needed)'}`);
  }
  if (v.list.length + v.thin.length > 0) {
    L.push('  from (bench clock) to            level V      bench − meter mV  against the offset mV  rows bench (values, in frozen)  meter (values, in frozen)');
    for (const x of [...v.list, ...v.thin].sort((p, q) => p.from - q.from)) {
      const dev = x.dev === undefined ? '  (too few values)' : signed(x.dev).padStart(18);
      L.push(`  ${clock(x.from)} ${clock(x.to)} ${x.b.level.toFixed(6).padStart(10)} ${mv(x.d).padStart(17)} ${dev}${Math.abs(x.dev ?? 0) > r.o.levelV ? ' OFF' : '    '} ${`${x.b.rows} (${x.b.n}, ${x.b.frozen})`.padStart(31)} ${`${x.m.rows} (${x.m.n}, ${x.m.frozen})`.padStart(25)}${x.heldTo ? '  ends at a frozen reading' : ''}`);
    }
  }
  L.push(`levels ${v.verdict}${v.why.length > 0 ? `: ${v.why.join('; ')}` : ''}`);
  if (v.offset !== undefined && Math.abs(v.offset) > r.o.levelV) L.push(`the meter's own log is offset from the bench's by ${mv(v.offset)} mV at every level: the display decides which is right (notes-R2: the meter's own log keeps the null taken when null was switched on)`);
  const w = r.rows;
  if (r.verdict === 'PASS') L.push(`PASS: the same rows a second and every level within ${mv(r.o.levelV)} mV over ${span(w.coveredS * 1000)}`);
  else if (r.verdict === 'PASS-OFFSET') L.push(`PASS-OFFSET: the same rows a second and every level within ${mv(r.o.levelV)} mV of a constant offset of ${mv(v.offset)} mV over ${span(w.coveredS * 1000)}`);
  else L.push(`${r.verdict}: ${r.why.join('; ')}`);
  return L.join('\n');
}

// ---- two bench files of two meters on one PC clock: A + B per level ------------------------------------------------

/**
 * D56 (3) on a few long levels: A + B per level for two meters on a DAC's P and N outputs, both stamped by the PC's
 * clock (no clock to align), HOLD on either left out as above. `PASS` when every level's sum is within `pairV` of the
 * median sum. A code visited once says nothing about repeats or drift: those need the staircase (checkSum).
 */
export function checkSumLevels(fileA, fileB, options = {}, staircase = undefined) {
  const o = { ...BAR, ...LEVELS, ...options };
  const A = prepare(fileA, o);
  const B = prepare(fileB, o);
  const ea = edgesOf(A, o);
  const eb = edgesOf(B, o);
  const same = (t) => t;
  const { list, thin, frozen } = levelsOf(A, ea, B, eb, same, same, o);
  const out = { mode: 'levels', staircase, a: fileA.name, b: fileB.name, o, edges: [ea.length, eb.length], held: [ea.filter((e) => e.held).length, eb.filter((e) => e.held).length], frozen, list, thin, verdict: 'NO-STEPS', why: [] };
  for (const x of list) x.sum = x.b.level + x.m.level;
  if (list.length < 2) {
    out.why.push(`only ${list.length} level${list.length === 1 ? '' : 's'} both files hold with ${o.minRows} values or more (2 needed)`);
    return out;
  }
  out.sum = middle(list.map((x) => x.sum));
  for (const x of list) x.dev = x.sum - out.sum;
  out.max = Math.max(...list.map((x) => Math.abs(x.dev)));
  out.off = list.filter((x) => Math.abs(x.dev) > o.pairV);
  if (out.off.length > 0) out.why.push(`${out.off.length} of ${list.length} levels' A + B differ from the median by more than ${mv(o.pairV)} mV`);
  out.verdict = out.why.length === 0 ? 'PASS' : 'FAIL';
  return out;
}

export function sumLevelsText(r) {
  const L = [`D56's bar (A + B per level) on a few long levels${r.staircase === undefined ? ' (--levels)' : `: the staircase path found ${r.staircase.steps} steps both files hold (${r.o.minSteps} needed)`}`];
  L.push(`edges A ${r.edges[0]}${r.held[0] > 0 ? ` (${r.held[0]} end a frozen reading)` : ''}, B ${r.edges[1]}${r.held[1] > 0 ? ` (${r.held[1]} end a frozen reading)` : ''}; frozen readings left out: A ${r.frozen[0]} stretch(es), ${r.frozen[1]} rows; B ${r.frozen[2]}, ${r.frozen[3]} rows`);
  if (r.list.length + r.thin.length > 0) {
    L.push('  from (PC clock) to              A V          B V            A + B V   against the median mV  rows A (values)  rows B (values)');
    for (const x of [...r.list, ...r.thin].sort((p, q) => p.from - q.from)) {
      const dev = x.dev === undefined ? '  (too few values)' : signed(x.dev).padStart(18);
      L.push(`  ${clock(x.from)} ${clock(x.to)} ${x.b.level.toFixed(6).padStart(10)} ${x.m.level.toFixed(6).padStart(10)} ${(x.b.level + x.m.level).toFixed(6).padStart(10)} ${dev}${Math.abs(x.dev ?? 0) > r.o.pairV ? ' OFF' : '    '} ${`${x.b.rows} (${x.b.n})`.padStart(15)} ${`${x.m.rows} (${x.m.n})`.padStart(16)}`);
    }
  }
  if (r.sum === undefined) L.push(`NO-STEPS: ${r.why.join('; ')}`);
  else {
    L.push(`A + B ${r.sum.toFixed(6)} V (median); each level against it max ${mv(r.max)} mV (±${mv(r.o.pairV)} allowed: P and N need not mirror each other exactly at every code); repeats and drift are not judged on codes visited once (a staircase is)`);
    L.push(r.verdict === 'PASS' ? `PASS: A + B within ${mv(r.o.pairV)} mV of ${r.sum.toFixed(6)} V at every level` : `FAIL: ${r.why.join('; ')}`);
  }
  return L.join('\n');
}

// ---- the switch -----------------------------------------------------------------------------------------------------

/**
 * D56's bar for one meter, as compare.mjs runs it: the staircase path (bar.mjs) when it finds `minSteps` steps both
 * files share, else (or with `levels: true`) the few-levels path. Its result is checkBar's or checkLevels'.
 */
export function checkRun(bench, meter, options = {}) {
  if (options.levels === true) return checkLevels(bench, meter, options);
  const r = checkBar(bench, meter, options);
  if (r.line !== undefined && r.steps >= (options.minSteps ?? BAR.minSteps)) return r;
  return checkLevels(bench, meter, options, { steps: r.steps ?? 0 });
}

export const runText = (r, list = 10) => (r.mode === 'levels' ? levelsText(r, list) : barText(r, list));

/** `--pair`: checkSum (bar.mjs) on a staircase, else (or with `levels: true`) checkSumLevels. */
export function checkPair(fileA, fileB, options = {}) {
  if (options.levels === true) return checkSumLevels(fileA, fileB, options);
  const r = checkSum(fileA, fileB, options);
  if (r.sum !== undefined) return r;
  return checkSumLevels(fileA, fileB, options, { steps: r.steps ?? 0 });
}

export const pairText = (r, list = 10) => (r.mode === 'levels' ? sumLevelsText(r) : sumText(r, list));
