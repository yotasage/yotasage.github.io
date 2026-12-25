// Instrument control, the real-run check bar of D56: rows and levels. Dependency-free; Node 22 or newer.
//
// A bench file is not checked by equal values (D34) but by (1) the same rows a second as the meter's own log over the
// same span, outside the bench file's gaps, (2) each staircase step's level within about 0.1 mV of the meter's log's
// level for the same step, a constant offset between the files said apart (R1: A's own log 39.177 mV high), and (3)
// for two meters on a DAC's P and N outputs, A + B constant per step. The steps align the clocks: the meter's own log
// stamps its rows on an exact 200 ms grid that runs about 2 360 ppm slow against the PC's clock (R1, notes-X3.md).
// Takes logs as `parseLog` of compare.mjs gives them. See README.md for what is reported and why.
//
// A gap in the bench file is left out of the rows only when the run's events file gives it a reason the visitor or
// the link made (review 3, finding 7): a pause (`panel-pause`/`panel-resume`), a lost link (`disconnect`, `connect`,
// a fault's `gap`/`resume`) or a stop (`gap`/`resume reason=stop`, the session's `start`/`stop`). Any other gap, and
// every gap when no events file is given, counts: its rows are missing rows, and the rows FAIL.

export const sortedOf = (list) => Float64Array.from(list).sort();
export const quantile = (s, q) => (s.length === 0 ? Number.NaN : s[Math.min(s.length - 1, Math.max(0, Math.ceil(q * s.length) - 1))]);
export const medianOf = (list) => quantile(sortedOf(list), 0.5);
export const mv = (v) => (v * 1000).toFixed(3);
const p2 = (n) => String(n).padStart(2, '0');
export const clock = (t) => {
  const d = new Date(Math.round(t));
  return `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}.${String(d.getUTCMilliseconds()).padStart(3, '0')}`;
};
export const span = (ms) => `${Math.floor(ms / 60000)} min ${((ms % 60000) / 1000).toFixed(1)} s`;

/** Defaults of the bar (D56) and of finding the steps; every one can be given as an option. */
export const BAR = {
  minMinutes: 10, // compared time (the overlap less the bench file's gaps)
  levelV: 1e-4, // a step's level against the meter's log, after the constant offset (D56: about 0.1 mV)
  equalPp: 1.5, // consecutive equal values: the bench's share may exceed the meter's by this many percentage points
  pairV: 2e-3, // A + B: each step's sum within this of the median sum (the DAC's P and N need not mirror exactly)
  repeatV: 1e-3, // A + B of a code visited again within this of that code's mean (the DAC's own wander, R1 0.55 mV)
  driftV: 3e-4, // A + B's drift over the run, of the repeats (each code's own sum taken out)
  gapMs: 1000, // bench rows further apart than this (and 5 row periods) are a gap: the rows of it are not counted
  trimMs: 500, // a step's flat part leaves this out after and before its edges
  minRows: 5, // a step's flat part needs this many rows in both files to be judged
  minSteps: 10, // fewer matched steps than this: the levels cannot be judged
  windowMs: 30_000, // how far the two clocks may be apart
  maxPpm: 10_000, // how far their rates may be apart
  tolMs: 400, // an edge of one file within this of the other's (after the clock fit) is the same edge
  agreeV: 1e-3, // a candidate alignment is scored by the steps whose difference is within this of the median
};

// ---- the events file: why a gap is there ---------------------------------------------------------------------------

/** The lines of an events file (lib/bench/log/events.ts) as { t, source, kind, details }; `t` on the logs' scale
 * (the local date and time of day as if UTC, as `parseLog` stamps rows). */
export function parseEvents(source) {
  const out = [];
  for (const raw of source.replace(/^\uFEFF/, '').split('\n')) {
    const line = raw.replace(/\r$/, '');
    if (line === '' || line[0] === '#') continue;
    const f = line.split('\t');
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?/.exec(f[0]);
    if (m === null || f.length < 3) continue;
    const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6]), m[7] === undefined ? 0 : Number(m[7].padEnd(3, '0')));
    out.push({ t, source: f[1], kind: f[2], details: f[3] ?? '' });
  }
  return out;
}

/** What a line says about readings stopping: `pause`, `lost link` or `stop`; null for anything else (a fault that
 * was not fatal, busy, a settings change, …: none of them stops the rows). */
export function excuseOf(e) {
  const reason = /(?:^|; )reason=([^;]*)/.exec(e.details)?.[1] ?? '';
  switch (e.kind) {
    case 'panel-pause':
    case 'panel-resume':
      return 'pause';
    case 'disconnect':
    case 'connect':
      return 'lost link';
    case 'gap':
    case 'resume':
      return reason === 'stop' ? 'stop' : reason === 'fault' ? 'lost link' : reason === 'panel' ? 'pause' : null;
    case 'start':
    case 'stop':
      return e.source === 'session' ? 'stop' : null;
    default:
      return null;
  }
}

/** The reason of a hole (bench clock): the first line within `slackMs` of it from this instrument or the session. */
function reasonOf(hole, events, key, slackMs = 2000) {
  for (const e of events) {
    if (e.t < hole.from - slackMs || e.t > hole.to + slackMs) continue;
    if (key !== undefined && e.source !== key && e.source !== 'session') continue;
    const why = excuseOf(e);
    if (why !== null) return why;
  }
  return null;
}

// ---- one file: values, gaps, edges, steps ---------------------------------------------------------------------------

/** The rows as times and volts (NaN for text that is no finite number, as over range), with the row period. */
export function series(log) {
  const t = Float64Array.from(log.rows, (r) => r.t);
  const v = Float64Array.from(log.rows, (r) => {
    const x = Number(r.text.replace(',', '.'));
    return Number.isFinite(x) && Math.abs(x) < 1e30 ? x : Number.NaN;
  });
  const d = [];
  for (let k = 1; k < t.length; k++) d.push(t[k] - t[k - 1]);
  return { name: log.name, t, v, rows: log.rows, periodMs: medianOf(d) };
}

/** Holes in a file: consecutive rows further apart than `gapMs` and 5 row periods. `i` is the row before the hole. */
export function gapsOf(f, gapMs = BAR.gapMs) {
  const limit = Math.max(gapMs, 5 * f.periodMs);
  const gaps = [];
  for (let k = 1; k < f.t.length; k++) if (f.t[k] - f.t[k - 1] > limit) gaps.push({ i: k - 1, from: f.t[k - 1], to: f.t[k] });
  return gaps;
}

/**
 * The staircase's edges: a change from one row to the next above the threshold (by default 40 times the noise of
 * successive differences, at least 5 mV), joined with the changes next to it above a quarter of that (a step that
 * falls inside a conversion gives a reading in between). Never across a gap. `t` is when the value passed half way
 * (linear between the rows), `size` the change, `i0` the row before, `i1` the last row of the edge.
 */
export function findEdges(f, gaps, thresholdV) {
  const across = new Uint8Array(f.t.length);
  for (const g of gaps) across[g.i + 1] = 1;
  const d = [];
  for (let k = 1; k < f.v.length; k++) if (!across[k] && Number.isFinite(f.v[k] - f.v[k - 1])) d.push(f.v[k] - f.v[k - 1]);
  const m = medianOf(d);
  const sigma = (1.4826 * medianOf(d.map((x) => Math.abs(x - m)))) / Math.SQRT2;
  const T = thresholdV ?? Math.max(5e-3, 40 * sigma * Math.SQRT2);
  const big = (k, lim) => k < f.v.length && !across[k] && Math.abs(f.v[k] - f.v[k - 1]) > lim;
  const edges = [];
  for (let k = 1; k < f.v.length; k++) {
    if (!big(k, T)) continue;
    let s = k;
    while (s - 1 >= 1 && big(s - 1, T / 4) && Math.sign(f.v[s - 1] - f.v[s - 2]) === Math.sign(f.v[k] - f.v[k - 1])) s--;
    let e = k;
    while (big(e + 1, T / 4) && Math.sign(f.v[e + 1] - f.v[e]) === Math.sign(f.v[k] - f.v[k - 1])) e++;
    if (edges.length > 0 && s - 1 < edges[edges.length - 1].i1) continue; // overlaps the edge before
    const before = f.v[s - 1];
    const after = f.v[e];
    const half = (before + after) / 2;
    let t = f.t[s];
    for (let q = s; q <= e; q++) {
      if ((f.v[q] - half) * (after - before) < 0) continue;
      const x = (half - f.v[q - 1]) / (f.v[q] - f.v[q - 1]);
      t = f.t[q - 1] + x * (f.t[q] - f.t[q - 1]);
      break;
    }
    edges.push({ t, size: after - before, i0: s - 1, i1: e });
    k = e;
  }
  return { edges, sigma, threshold: T };
}

/** The flat part of the step between edges `q` and `q + 1` (none across a gap): its median and noise. */
function flatOf(f, edges, q, gapRows, o) {
  const a = edges[q];
  const b = edges[q + 1];
  for (const i of gapRows) if (i >= a.i1 && i < b.i0) return null;
  const xs = [];
  // Consecutive equal values are taken once: a doubled row (the rows' part of the bar) does not move the level.
  for (let i = a.i1; i <= b.i0; i++) if (f.t[i] >= a.t + o.trimMs && f.t[i] <= b.t - o.trimMs && Number.isFinite(f.v[i]) && f.v[i] !== f.v[i - 1]) xs.push(f.v[i]);
  if (xs.length < o.minRows) return null;
  const s = sortedOf(xs);
  const h = s.length >> 1;
  const level = s.length % 2 === 1 ? s[h] : (s[h - 1] + s[h]) / 2; // the median, the mean of the middle two for an even count
  const sigma = 1.4826 * medianOf(xs.map((x) => Math.abs(x - level)));
  return { level, sigma, n: xs.length, from: a.t, to: b.t };
}

/** The standard error of the difference (or sum) of two steps' medians, from their noise. */
const seOf = (x, y) => 1.2533 * Math.sqrt((x.sigma * x.sigma) / x.n + (y.sigma * y.sigma) / y.n);

export function prepare(log, o) {
  const f = series(log);
  const gaps = gapsOf(f, o.gapMs);
  const found = findEdges(f, gaps, o.stepV);
  return { f, gaps, gapRows: gaps.map((g) => g.i), ...found };
}

// ---- aligning the clocks by the edges -------------------------------------------------------------------------------

/** Least squares `y = a + b·x`. */
export function fit(x, y) {
  const n = x.length;
  let mx = 0;
  let my = 0;
  for (let i = 0; i < n; i++) {
    mx += x[i] / n;
    my += y[i] / n;
  }
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    sxx += (x[i] - mx) * (x[i] - mx);
    sxy += (x[i] - mx) * (y[i] - my);
  }
  const b = sxx > 0 ? sxy / sxx : 0;
  return { a: my - b * mx, b };
}

const fits = (eb, em, i, j, T) => Math.sign(eb[i].size) === Math.sign(em[j].size) && Math.abs(eb[i].size - em[j].size) <= Math.max(T, 0.1 * Math.max(Math.abs(eb[i].size), Math.abs(em[j].size)));

/** Edges of the meter matched to the bench's under the clock line (bench − meter = a + b·(t − x0)), one to one, in order. */
function matchEdges(eb, em, line, tolMs, T, same = true) {
  const pairs = [];
  let i = 0;
  for (let j = 0; j < em.length; j++) {
    const at = em[j].t + line.a + line.b * (em[j].t - line.x0);
    while (i < eb.length && eb[i].t < at - tolMs) i++;
    let best = -1;
    for (let k = i; k < eb.length && eb[k].t <= at + tolMs; k++) if ((!same || fits(eb, em, k, j, T)) && (best < 0 || Math.abs(eb[k].t - at) < Math.abs(eb[best].t - at))) best = k;
    if (best < 0) continue;
    pairs.push([best, j]);
    i = best + 1;
  }
  return pairs;
}

/** A median and the noise round it, of a step's values. */
function levelOf(xs, from, to) {
  const s = sortedOf(xs);
  const h = s.length >> 1;
  const level = s.length % 2 === 1 ? s[h] : (s[h - 1] + s[h]) / 2;
  return { level, sigma: 1.4826 * medianOf(xs.map((x) => Math.abs(x - level))), n: xs.length, from, to };
}

/**
 * The step between the meter's edges `j` and `j + 1` from the same conversions in both files (R3): each of the meter
 * log's rows in its flat part with the bench row nearest its time under the clock line, within half a row period
 * (the line, fitted on the edges, maps a meter row to the bench's stamp of the same conversion: R3 p95 56 ms).
 * Each file's own flat part would take other rows at a step's ends, which on 1 s steps of 2 or 3 rows moves a median
 * by more than the bar. None across a gap of either file; null below `minRows` pairs.
 */
function pairedFlat(B, M, j, line, o) {
  const f = M.f;
  const g = B.f;
  const a = M.edges[j];
  const b = M.edges[j + 1];
  for (const i of M.gapRows) if (i >= a.i1 && i < b.i0) return null;
  const half = 0.5 * f.periodMs;
  const xs = [];
  const ys = [];
  let k = 0;
  let hi = g.t.length;
  const first = f.t[a.i1] + line.a + line.b * (f.t[a.i1] - line.x0) - half;
  while (k < hi) {
    const mid = (k + hi) >> 1;
    if (g.t[mid] < first) k = mid + 1;
    else hi = mid;
  }
  for (let i = a.i1; i <= b.i0; i++) {
    if (!(f.t[i] >= a.t + o.trimMs && f.t[i] <= b.t - o.trimMs && Number.isFinite(f.v[i]))) continue;
    const at = f.t[i] + line.a + line.b * (f.t[i] - line.x0);
    while (k < g.t.length && g.t[k] < at - half) k++;
    let best = -1;
    for (let q = k; q < g.t.length && g.t[q] <= at + half; q++) if (best < 0 || Math.abs(g.t[q] - at) < Math.abs(g.t[best] - at)) best = q;
    if (best < 0 || !Number.isFinite(g.v[best])) continue;
    xs.push(f.v[i]);
    ys.push(g.v[best]);
  }
  if (xs.length < o.minRows) return null;
  const to = (t) => t + line.a + line.b * (t - line.x0);
  return { b: levelOf(ys, to(a.t), to(b.t)), m: levelOf(xs, a.t, b.t) };
}

/** Steps bounded by two matched edges on each side: their levels in both files. With the clock `line` (one meter's
 * bench file against its own log), from the same conversions in both (`pairedFlat`); without (two bench files, A + B),
 * each file's own flat part. */
function matchSteps(B, M, pairs, o, line) {
  const steps = [];
  for (let k = 0; k + 1 < pairs.length; k++) {
    const [i, j] = pairs[k];
    if (pairs[k + 1][0] !== i + 1 || pairs[k + 1][1] !== j + 1) continue;
    if (line !== undefined) {
      const s = pairedFlat(B, M, j, line, o);
      if (s !== null) steps.push(s);
      continue;
    }
    const b = flatOf(B.f, B.edges, i, B.gapRows, o);
    const m = flatOf(M.f, M.edges, j, M.gapRows, o);
    if (b !== null && m !== null) steps.push({ b, m });
  }
  return steps;
}

/**
 * The clock line from the edges: every pair of edges of like sign and size within the window votes, for each rate
 * on a 50 ppm grid, for an offset in 200 ms bins; the fullest places are refined (matched, fitted, matched again)
 * and the one where the most steps differ by the same amount wins (a staircase repeats, so an offset one step off
 * matches most edges too, but its steps differ by a step size that varies).
 */
export function alignClocks(B, M, o) {
  const eb = B.edges;
  const em = M.edges;
  if (eb.length < 3 || em.length < 3) return null;
  const x0 = (em[0].t + em[em.length - 1].t) / 2;
  const T = Math.max(B.threshold, M.threshold);
  const rates = [];
  for (let p = -o.maxPpm; p <= o.maxPpm; p += 50) rates.push(p * 1e-6);
  const BIN = 200;
  const votes = new Map();
  const reach = o.windowMs + o.maxPpm * 1e-6 * (em[em.length - 1].t - em[0].t);
  // The votes are for the offset at the meter log's start, where the window holds (R3: over 21.7 h the meter's
  // 2 340 ppm slow stamps had moved 91 s by the log's middle, out of a window taken there, and a staircase pass of
  // 64 s away won); the lines below are on `x0`.
  const t0 = em[0].t;
  let lo = 0;
  for (let j = 0; j < em.length; j++) {
    while (lo < eb.length && eb[lo].t < em[j].t - reach) lo++;
    const u = em[j].t - t0;
    for (let i = lo; i < eb.length && eb[i].t <= em[j].t + reach; i++) {
      if (!fits(eb, em, i, j, T)) continue;
      const d = eb[i].t - em[j].t;
      for (let r = 0; r < rates.length; r++) {
        const a = d - rates[r] * u;
        if (Math.abs(a) > o.windowMs) continue;
        const key = r * 1_000_000 + Math.round(a / BIN) + 500_000;
        votes.set(key, (votes.get(key) ?? 0) + 1);
      }
    }
  }
  if (votes.size === 0) return null;
  const places = [];
  for (const key of votes.keys()) places.push({ key, n: (votes.get(key - 1) ?? 0) + votes.get(key) + (votes.get(key + 1) ?? 0) });
  places.sort((x, y) => y.n - x.n);
  const chosen = [];
  for (const p of places) {
    if (p.n < 0.3 * places[0].n || chosen.length >= 16) break;
    const r = Math.floor(p.key / 1_000_000);
    const bin = (p.key % 1_000_000) - 500_000;
    if (chosen.some((c) => Math.abs(c.r - r) <= 8 && Math.abs(c.bin - bin) <= 5)) continue;
    chosen.push({ r, bin, votes: p.n });
  }
  let best = null;
  const tried = [];
  for (const c of chosen) {
    let line = { a: c.bin * BIN + rates[c.r] * (x0 - t0), b: rates[c.r], x0 };
    let pairs = [];
    for (let pass = 0; pass < 3; pass++) {
      pairs = matchEdges(eb, em, line, o.tolMs, T);
      if (pairs.length < 3) break;
      const l = fit(pairs.map(([, j]) => em[j].t - x0), pairs.map(([i, j]) => eb[i].t - em[j].t));
      line = { a: l.a, b: l.b, x0 };
    }
    const steps = matchSteps(B, M, pairs, o, line);
    const d = steps.map((s) => s.b.level - s.m.level);
    const mid = medianOf(d);
    const agree = d.filter((x) => Math.abs(x - mid) <= o.agreeV).length;
    const trial = { line, pairs, steps, agree, votes: c.votes };
    tried.push(trial);
    if (best === null || agree > best.agree || (agree === best.agree && pairs.length > best.pairs.length)) best = trial;
  }
  // Places that refine to the same line are one alignment; the next best is another one.
  const other = (x) => Math.abs(x.line.a - best.line.a) > 2 * o.tolMs || Math.abs(x.line.b - best.line.b) * (em[em.length - 1].t - em[0].t) > 2 * o.tolMs;
  best.others = tried.filter(other).map((x) => x.agree).sort((x, y) => y - x);
  return best;
}

/**
 * D56 (1), the rows: over the span both files cover on the clock line `line` (bench − meter = a + b·(t − x0)), outside
 * the bench file's gaps that the events file gives a reason for. `B`, `M` as `prepare` gives them, `meter` the meter's
 * log as `parseLog` gives it. Returns the counts, rates and equal shares with `verdict` and `why`.
 */
export function rowsPart(B, M, meter, line, o) {
  const toMeter = (tb) => (tb - line.a + line.b * line.x0) / (1 + line.b);
  const from = Math.max(M.f.t[0], toMeter(B.f.t[0]));
  const to = Math.min(M.f.t[M.f.t.length - 1], toMeter(B.f.t[B.f.t.length - 1]));
  const P = M.f.periodMs;
  // Only a gap with a reason in the events file is left out (finding 7 of review 3); the others count.
  const events = o.events ?? [];
  const all = B.gaps.map((g) => ({ from: toMeter(g.from) + P / 2, to: toMeter(g.to) - P / 2, ms: g.to - g.from, at: g.from, reason: reasonOf(g, events, o.key) })).filter((g) => g.to > from && g.from < to);
  const holes = all.filter((g) => g.reason !== null);
  const unexplained = all.filter((g) => g.reason === null);
  const inHole = (t) => holes.some((g) => t > g.from && t < g.to);
  const rowsIn = (f, map, skipHoles) => {
    let n = 0;
    let pairs = 0;
    let equal = 0;
    let prev = -1;
    for (let k = 0; k < f.t.length; k++) {
      const t = map(f.t[k]);
      if (t < from || t > to || (skipHoles && inHole(t))) {
        prev = -1;
        continue;
      }
      n++;
      if (prev >= 0 && !(skipHoles && inHole((map(f.t[prev]) + t) / 2))) {
        pairs++;
        if (f.rounded[k] === f.rounded[prev]) equal++;
      }
      prev = k;
    }
    return { n, equalShare: pairs > 0 ? (100 * equal) / pairs : 0 };
  };
  let decimals = 6;
  for (const r of meter.rows) {
    const m = /[.,](\d+)$/.exec(r.text);
    if (m !== null) {
      decimals = m[1].length;
      break;
    }
  }
  for (const F of [B.f, M.f]) F.rounded = Array.from(F.v, (x) => (Number.isFinite(x) ? Math.round(Math.abs(x) * 10 ** decimals) * Math.sign(x) : Number.NaN));
  const rb = rowsIn(B.f, toMeter, false);
  const rm = rowsIn(M.f, (t) => t, true);
  const holeMs = holes.reduce((s, g) => s + g.ms, 0);
  const coveredS = (to - from) * (1 + line.b) / 1000 - holeMs / 1000; // on the bench's (PC) clock
  const allowed = 2 + 2 * holes.length;
  const rows = { from, to, spanMs: to - from, holes, unexplained, events: o.events !== undefined, leftOutShare: holeMs / ((to - from) * (1 + line.b)), coveredS, bench: rb.n, meter: rm.n, allowed, rateB: rb.n / coveredS, rateM: rm.n / coveredS, equalB: rb.equalShare, equalM: rm.equalShare, decimals };
  const rowsWhy = [];
  if (coveredS < o.minMinutes * 60) rowsWhy.push(`the files overlap for ${span(coveredS * 1000)} outside the gaps: D56 asks for at least ${o.minMinutes} minutes`);
  for (const g of unexplained) rowsWhy.push(`a gap of ${(g.ms / 1000).toFixed(1)} s at ${clock(g.at)} (bench clock) with no pause, lost link or stop in ${o.events === undefined ? 'an events file (none given: --events)' : 'the events file'}`);
  if (Math.abs(rb.n - rm.n) > allowed) rowsWhy.push(`${rb.n} rows against the meter's ${rm.n} over the same span (${rb.n > rm.n ? '+' : ''}${rb.n - rm.n}, ${(((rb.n - rm.n) / rm.n) * 100).toFixed(2)} %; at most ±${allowed} allowed)`);
  if (rb.equalShare - rm.equalShare > o.equalPp) rowsWhy.push(`${rb.equalShare.toFixed(1)} % of the bench's rows equal the one before against the meter's ${rm.equalShare.toFixed(1)} % (doubled rows)`);
  rows.verdict = rowsWhy.length === 0 ? 'PASS' : 'FAIL';
  rows.why = rowsWhy;
  return rows;
}

// ---- bench against the meter's own log ------------------------------------------------------------------------------

/**
 * D56's bar for one meter: `bench` and `meter` as `parseLog` gives them. Returns the report as data (`barText` prints
 * it): `verdict` PASS, PASS-OFFSET (the meter's own log is offset from the bench's by more than the level tolerance,
 * every step alike), FAIL, or NO-STEPS (no staircase both files share: nothing to align or to judge levels by).
 */
export function checkBar(bench, meter, options = {}) {
  const o = { ...BAR, ...options };
  const B = prepare(bench, o);
  const M = prepare(meter, o);
  const out = { bench: bench.name, meter: meter.name, o, benchRows: B.f.t.length, meterRows: M.f.t.length, edges: [B.edges.length, M.edges.length], noise: [B.sigma, M.sigma], why: [], verdict: 'NO-STEPS' };
  const al = alignClocks(B, M, o);
  if (al === null || al.pairs.length < 3) {
    out.why.push(`no staircase found in both files (edges: bench ${B.edges.length}, meter ${M.edges.length}), or none within ${o.windowMs / 1000} s of the same clock time (try --window)`);
    return out;
  }
  const { line } = al;
  out.line = line;
  out.matchedEdges = al.pairs.length;
  out.others = al.others;
  const toBench = (tm) => tm + line.a + line.b * (tm - line.x0);
  // The clock: bench (PC) − meter at the ends, its drift, and each edge's time against the line.
  const res = al.pairs.map(([i, j]) => B.edges[i].t - toBench(M.edges[j].t));
  const abs = sortedOf(res.map(Math.abs));
  out.clock = { start: toBench(M.f.t[0]) - M.f.t[0], end: toBench(M.f.t[M.f.t.length - 1]) - M.f.t[M.f.t.length - 1], ppm: line.b * 1e6, median: quantile(abs, 0.5), p95: quantile(abs, 0.95), max: abs[abs.length - 1] };

  // (1) Rows over the span both cover, outside the bench file's gaps.
  out.rows = rowsPart(B, M, meter, line, o);
  const { from, to, why: rowsWhy } = out.rows;

  // (2) The levels of the steps both files hold.
  const st = al.steps.filter((s) => s.b.from >= toBench(from) - 1 && s.b.to <= toBench(to) + 1);
  out.steps = st.length;
  if (st.length < o.minSteps) {
    out.levels = { verdict: 'NO-STEPS', why: [`only ${st.length} steps both files hold with ${o.minRows} rows or more (${o.minSteps} needed)`] };
  } else {
    const d = st.map((s) => s.b.level - s.m.level);
    const offset = medianOf(d);
    const dev = st.map((s, k) => ({ dev: d[k] - offset, at: s.b.from, level: s.b.level }));
    const a = sortedOf(dev.map((x) => Math.abs(x.dev)));
    const off = dev.filter((x) => Math.abs(x.dev) > o.levelV).sort((x, y) => Math.abs(y.dev) - Math.abs(x.dev));
    const g = fit(st.map((s) => s.m.level), d);
    out.levels = { offset, median: quantile(a, 0.5), p95: quantile(a, 0.95), max: a[a.length - 1], off, gainPpm: g.b * 1e6, verdict: 'PASS', why: [] };
    if (off.length > 0) {
      out.levels.verdict = 'FAIL';
      out.levels.why.push(`${off.length} of ${st.length} steps differ from the offset by more than ${mv(o.levelV)} mV`);
    } else if (Math.abs(offset) > o.levelV) out.levels.verdict = 'PASS-OFFSET';
  }
  const lv = out.levels.verdict;
  if (out.rows.verdict === 'FAIL') out.why.push(...rowsWhy);
  if (lv === 'FAIL') out.why.push(...out.levels.why);
  if (lv === 'NO-STEPS') out.why.push(...out.levels.why);
  out.verdict = out.why.length > 0 ? (out.rows.verdict === 'PASS' && lv === 'NO-STEPS' ? 'NO-STEPS' : 'FAIL') : lv;
  return out;
}

/** The rows' part of a report as lines (D56 (1)). */
export function rowsLines(r, list = 10) {
  const L = [];
  const w = r.rows;
  L.push(`overlap ${clock(w.from)} to ${clock(w.to)} on the meter's clock (${span(w.spanMs)}), ${w.holes.length} gap(s) in the bench file left out (${(w.holes.reduce((s, g) => s + g.ms, 0) / 1000).toFixed(1)} s, ${(100 * w.leftOutShare).toFixed(2)} % of the run), ${span(w.coveredS * 1000)} of the PC's clock compared`);
  if (!w.events) L.push('NO EVENTS FILE GIVEN (--events): no gap can be left out, each counts as missing rows');
  for (const g of w.holes.slice(0, list)) L.push(`  gap at ${clock(g.at)} (bench clock), ${(g.ms / 1000).toFixed(1)} s: ${g.reason}`);
  for (const g of w.unexplained.slice(0, list)) L.push(`  GAP WITH NO REASON at ${clock(g.at)} (bench clock), ${(g.ms / 1000).toFixed(1)} s: its rows count as missing`);
  L.push(`rows: bench ${w.bench}, meter ${w.meter} (${w.bench - w.meter >= 0 ? '+' : ''}${w.bench - w.meter}; ±${w.allowed} allowed); ${w.rateB.toFixed(3)} against ${w.rateM.toFixed(3)} rows a second; equal to the row before (to ${w.decimals} decimals) ${w.equalB.toFixed(1)} % against ${w.equalM.toFixed(1)} %`);
  L.push(`rows ${w.verdict}${w.why.length > 0 ? `: ${w.why.join('; ')}` : ''}`);
  return L;
}

export function barText(r, list = 10) {
  const L = [`D56's bar (rows and levels): bench ${r.bench} ${r.benchRows} rows, meter's log ${r.meter} ${r.meterRows} rows`];
  L.push(`staircase: edges bench ${r.edges[0]}, meter ${r.edges[1]}; reading noise ${mv(r.noise[0])} and ${mv(r.noise[1])} mV`);
  if (r.line === undefined) {
    L.push(`NO-STEPS: ${r.why.join('; ')}`);
    return L.join('\n');
  }
  const c = r.clock;
  L.push(`clocks aligned by ${r.matchedEdges} edges and ${r.steps} steps${r.others.length > 0 ? ` (next best alignment ${r.others[0]} agreeing steps)` : ''}: bench (PC) − meter ${(c.start / 1000).toFixed(3)} s at the meter log's start, ${(c.end / 1000).toFixed(3)} s at its end, ${c.ppm.toFixed(0)} ppm; edge times against the line median ${c.median.toFixed(0)} ms, p95 ${c.p95.toFixed(0)}, max ${c.max.toFixed(0)}`);
  const w = r.rows;
  L.push(...rowsLines(r, list));
  const v = r.levels;
  if (v.verdict === 'NO-STEPS') L.push(`levels NO-STEPS: ${v.why.join('; ')}`);
  else {
    L.push(`levels of ${r.steps} steps: bench − meter ${mv(v.offset)} mV (median, the constant offset); each step against it median ${mv(v.median)} mV, p95 ${mv(v.p95)}, max ${mv(v.max)}; slope with the level ${Math.abs(v.gainPpm) < 0.5 ? '0' : v.gainPpm.toFixed(0)} ppm`);
    for (const x of v.off.slice(0, list)) L.push(`  step at ${clock(x.at)} (bench clock), level ${x.level.toFixed(4)} V: ${x.dev >= 0 ? '+' : ''}${mv(x.dev)} mV`);
    if (v.off.length > list) L.push(`  … ${v.off.length - list} more`);
    L.push(`levels ${v.verdict}${v.why.length > 0 ? `: ${v.why.join('; ')}` : ''}`);
    if (v.verdict === 'PASS-OFFSET' || (v.verdict === 'FAIL' && Math.abs(v.offset) > r.o.levelV)) L.push(`the meter's own log is offset from the bench's by ${mv(v.offset)} mV at every step: the display decides which is right (notes-R1: A's stick log read 39.2 mV above its display, the tool equalled the display)`);
  }
  if (r.verdict === 'PASS') L.push(`PASS: the same rows a second and every step's level within ${mv(r.o.levelV)} mV over ${span(w.coveredS * 1000)}`);
  else if (r.verdict === 'PASS-OFFSET') L.push(`PASS-OFFSET: the same rows a second and every step within ${mv(r.o.levelV)} mV of a constant offset of ${mv(v.offset)} mV over ${span(w.coveredS * 1000)}`);
  else L.push(`${r.verdict}: ${r.why.join('; ')}`);
  return L.join('\n');
}

// ---- two bench files of two meters on one PC clock: A + B per step ---------------------------------------------------

/** D56 (3): A + B constant per step for two meters on a DAC's P and N outputs, both stamped by the same PC clock. */
export function checkSum(fileA, fileB, options = {}) {
  const o = { ...BAR, ...options };
  const A = prepare(fileA, o);
  const Bf = prepare(fileB, o);
  const out = { a: fileA.name, b: fileB.name, o, edges: [A.edges.length, Bf.edges.length], verdict: 'NO-STEPS', why: [] };
  const pairs = matchEdges(A.edges, Bf.edges, { a: 0, b: 0, x0: 0 }, o.tolMs, 0, false);
  const steps = matchSteps(A, Bf, pairs, o);
  out.matchedEdges = pairs.length;
  out.steps = steps.length;
  if (steps.length < o.minSteps) {
    out.why.push(`only ${steps.length} steps both files hold (${o.minSteps} needed)`);
    return out;
  }
  const sum = steps.map((s) => s.b.level + s.m.level);
  const mid = medianOf(sum);
  // The same code visited again (A's level within half a step of another visit's): its sum against the mean of its
  // visits. The DAC's P and N need not mirror each other exactly at every code, but a code's sum must repeat.
  const q = medianOf(A.edges.map((e) => Math.abs(e.size)));
  const order = steps.map((_, k) => k).sort((x, y) => steps[x].b.level - steps[y].b.level);
  const repeat = new Float64Array(steps.length).fill(Number.NaN);
  let codes = 0;
  for (let s = 0; s < order.length; ) {
    let e = s + 1;
    while (e < order.length && steps[order[e]].b.level - steps[order[e - 1]].b.level < q / 2) e++;
    if (e - s >= 2) {
      codes++;
      let m = 0;
      for (let k = s; k < e; k++) m += sum[order[k]] / (e - s);
      for (let k = s; k < e; k++) repeat[order[k]] = sum[order[k]] - m;
    }
    s = e;
  }
  const dev = steps.map((s, k) => ({ dev: sum[k] - mid, repeat: repeat[k], at: s.b.from, a: s.b.level, b: s.m.level, se: seOf(s.b, s.m) }));
  const abs = sortedOf(dev.map((x) => Math.abs(x.dev)));
  const rep = dev.filter((x) => Number.isFinite(x.repeat));
  const absR = sortedOf(rep.map((x) => Math.abs(x.repeat)));
  const t0 = steps[0].b.from;
  const runS = (steps[steps.length - 1].b.from - t0) / 1000;
  // The drift: of the repeats where codes come again (a code's own sum taken out), else of the sums.
  const g = rep.length >= o.minSteps ? fit(rep.map((x) => (x.at - t0) / 1000), rep.map((x) => x.repeat)) : fit(steps.map((s) => (s.b.from - t0) / 1000), sum);
  const off = dev.filter((x) => Math.abs(x.dev) > o.pairV).sort((x, y) => Math.abs(y.dev) - Math.abs(x.dev));
  const offR = rep.filter((x) => Math.abs(x.repeat) > o.repeatV).sort((x, y) => Math.abs(y.repeat) - Math.abs(x.repeat));
  Object.assign(out, { sum: mid, median: quantile(abs, 0.5), p95: quantile(abs, 0.95), max: abs[abs.length - 1], se: medianOf(dev.map((x) => x.se)), drift: g.b * runS, runS, off, codes, repeats: rep.length, offR });
  if (rep.length > 0) Object.assign(out, { repMedian: quantile(absR, 0.5), repP95: quantile(absR, 0.95), repMax: absR[absR.length - 1] });
  if (off.length > 0) out.why.push(`${off.length} of ${steps.length} steps' A + B differ from the median by more than ${mv(o.pairV)} mV`);
  if (offR.length > 0) out.why.push(`${offR.length} of ${rep.length} visits of a code come again with A + B more than ${mv(o.repeatV)} mV from that code's mean`);
  if (Math.abs(out.drift) > o.driftV) out.why.push(`A + B drifts by ${mv(out.drift)} mV over ${span(runS * 1000)}`);
  out.verdict = out.why.length === 0 ? 'PASS' : 'FAIL';
  return out;
}

export function sumText(r, list = 10) {
  const L = [`D56's bar (A + B per step): edges A ${r.edges[0]}, B ${r.edges[1]}, matched ${r.matchedEdges ?? 0}; ${r.steps ?? 0} steps both hold`];
  if (r.sum === undefined) {
    L.push(`NO-STEPS: ${r.why.join('; ')}`);
    return L.join('\n');
  }
  L.push(`A + B ${r.sum.toFixed(6)} V (median); each step against it median ${mv(r.median)} mV, p95 ${mv(r.p95)}, max ${mv(r.max)} (±${mv(r.o.pairV)} allowed: P and N need not mirror each other exactly at every code)`);
  if (r.repeats > 0) L.push(`${r.codes} codes visited more than once (${r.repeats} visits): each visit's A + B against its code's mean median ${mv(r.repMedian)} mV, p95 ${mv(r.repP95)}, max ${mv(r.repMax)} (±${mv(r.o.repeatV)} allowed; noise of one step's sum about ${mv(r.se)} mV)`);
  L.push(`drift of A + B ${mv(r.drift)} mV over ${span(r.runS * 1000)} (±${mv(r.o.driftV)} allowed)${r.repeats >= r.o.minSteps ? ' (of the repeats, each code\'s own sum taken out)' : ''}`);
  for (const x of r.off.slice(0, list)) L.push(`  step at ${clock(x.at)}: A ${x.a.toFixed(6)} + B ${x.b.toFixed(6)} V, ${x.dev >= 0 ? '+' : ''}${mv(x.dev)} mV from the median`);
  for (const x of r.offR.slice(0, list)) L.push(`  step at ${clock(x.at)}: A ${x.a.toFixed(6)} + B ${x.b.toFixed(6)} V, ${x.repeat >= 0 ? '+' : ''}${mv(x.repeat)} mV from its code's mean`);
  L.push(r.verdict === 'PASS' ? `PASS: A + B within ${mv(r.o.pairV)} mV of ${r.sum.toFixed(6)} V at every step, each code's sum repeating within ${mv(r.o.repeatV)} mV, drift within ${mv(r.o.driftV)} mV` : `FAIL: ${r.why.join('; ')}`);
  return L.join('\n');
}
