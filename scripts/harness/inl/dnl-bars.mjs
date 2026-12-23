// K27d, BL587: what the DNL bars of two long runs miss. The owner-like pair of check-coverage.mjs's `temp2`, with one
// thing changed at a time, and the engine's run-to-run term of a step (lib/inl/linearityPool.ts `stepTerms`) taken as
// it is, replaced by the true one, or by another rule; the share of steps whose 95 % interval holds the true DNL, over
// all, by carry order, by the runs that hold the step and by where the term came from. Results: docs/inl-dnl/notes-K27d.md.
//   node dnl-bars.mjs --build <compiled lib, as check.mjs's .build> [--seeds 200] [--first 7000] [--runs 2]
//                     [--cases as-is,full,...] [--terms engine,true,floor1,nofloor,wider,exact,exactown,shared] [--case temp|seg|step2|none|gain] [--detail]
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { truthOn } from './check-coverage.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const build = resolve(arg('build', '.build'));
const seeds = +arg('seeds', 200);
const first = +arg('first', 7000);
const runs = +arg('runs', 2);
const kind = arg('case', 'temp');
const cases = arg('cases', 'as-is').split(',');
const terms = arg('terms', 'engine').split(',');
const detail = process.argv.includes('--detail');
const require = createRequire(import.meta.url);
const lib = (f) => require(join(build, 'lib', 'inl', f));
const [St, S, Sel, Lv, Pr, Li, Pool, Rb] = ['steps.js', 'synth.js', 'selection.js', 'levels.js', 'pairs.js', 'linearity.js', 'linearityPool.js', 'robust.js'].map(lib);
const engine = Pool.stepTermsJob;

const codes = kind === 'step2' ? 128 : 64;
const bits = Math.log2(codes);
const stepOf = kind === 'step2' ? 2 : 1;
const order = (code) => { let j = 0; for (let x = code / stepOf; x % 2 === 0; x /= 2) j++; return j; };

// The true variance (V²) of a step's change from run to run: of the bits (or segments) that switch there.
function trueVar(code) {
  if (kind === 'none') return 0;
  if (kind === 'gain') return (50e-6 * 6 / 63) ** 2;
  const lo = code - stepOf;
  let v = 0;
  if (kind === 'seg') {
    for (let b = 0; b < 4; b++) if (((code >> b) ^ (lo >> b)) & 1) v += 0.05e-3 ** 2;
    return v + ((code >> 4) !== (lo >> 4) ? 0.4e-3 ** 2 : 0);
  }
  for (let b = 0; b < bits; b++) if (((code >> b) ^ (lo >> b)) & 1) v += (b === bits - 1 ? 0.6e-3 : 0.05e-3) ** 2;
  return v;
}

// Quantiles of χ²(ν)/ν at the middles of N equal shares of probability.
const chiCache = new Map();
function chi(nu, N) {
  const key = `${nu}:${N}`;
  if (chiCache.has(key)) return chiCache.get(key);
  const lg = (x) => { let y = x; let r = 0; while (y < 7) r -= Math.log(y++); const z = 1 / (y * y); return r + (y - 0.5) * Math.log(y) - y + 0.9189385332046727 + (1 / 12 - z * (1 / 360 - z / 1260)) / y; };
  const P = (a, x) => { let t = 1 / a; let q = t; for (let k = 1; k < 4000 && t > q * 1e-13; k++) { t *= x / (a + k); q += t; } return Math.min(1, q * Math.exp(a * Math.log(x) - x - lg(a))); };
  const a = nu / 2;
  const out = Float64Array.from({ length: N }, (_, i) => {
    const p = (i + 0.5) / N;
    let lo = 0;
    let hi = a + 12 * Math.sqrt(a) + 40;
    for (let k = 0; k < 70; k++) { const m = (lo + hi) / 2; if (P(a, m) < p) lo = m; else hi = m; }
    return (lo + hi) / 2 / a;
  });
  chiCache.set(key, out);
  return out;
}
const tail = (z) => { const t = 1 / (1 + 0.3275911 * z / Math.SQRT2); const x = z / Math.SQRT2; return ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); };
/** The generalised 95 % half-width of an error of variance w + g·τ², τ² known only through s² = τ²·X + m·Y (X, Y independent χ²/ν of `df` and `dfY`). */
const generalised = (w, g, s2, m, df, dfY) => halfWidth(df, dfY, (x, y) => w + (g * Math.max(0, s2 - m * y)) / x);
/** The h with P(|e| > h) = 5 %, e normal of the variance `varOf(X, Y)`. */
function halfWidth(df, dfY, varOf) {
  const X = chi(df, 120);
  const Y = chi(dfY, 6);
  const sd = [];
  for (const x of X) for (const y of Y) sd.push(Math.sqrt(varOf(x, y)));
  let lo = 0;
  let hi = 1e3 * Math.max(...sd);
  for (let k = 0; k < 36; k++) {
    const h = (lo + hi) / 2;
    let q = 0;
    for (const z of sd) q += tail(h / z);
    if (q / sd.length > 0.05) lo = h; else hi = h;
  }
  return (lo + hi) / 2;
}

// The rules for a step's run-to-run term. Each gets the engine's inputs; `two` doubles the true variance (A − B).
let two = false;
let infos = [];
function* patched(which, lvCodes, runLevels, parts, codeStep) {
  const info = new Map();
  infos.push(info);
  const eng = yield* engine(lvCodes, runLevels, parts, codeStep);
  const st = new Map();
  for (let i = 1; i < lvCodes.length; i++) {
    const [a, b] = [lvCodes[i - 1], lvCodes[i]];
    const ds = [];
    let m = 0;
    for (const rl of runLevels) if (rl.has(a) && rl.has(b)) { ds.push(rl.get(b).z - rl.get(a).z); m += rl.get(a).s2 + rl.get(b).s2; }
    const v = ds.length;
    const md = ds.reduce((x, y) => x + y, 0) / v;
    st.set(b, { a, v, o: order(b), ds, m: m / v, own: v > 1 ? ds.reduce((x, y) => x + (y - md) ** 2, 0) / (v - 1) - m / v : NaN });
  }
  const byOrder = new Map();
  for (const s of st.values()) if (s.v > 1) (byOrder.get(s.o) ?? byOrder.set(s.o, []).get(s.o)).push(s);
  const grp = new Map([...byOrder].map(([o, l]) => [o, { tau2: Math.max(0, l.reduce((x, s) => x + (s.v - 1) * s.own, 0) / l.reduce((x, s) => x + s.v - 1, 0)), df: Math.max(...l.map((s) => s.v - 1)) }]));
  const df1 = Math.max(1, ...[...grp.values()].map((g) => g.df));
  // For 'shared': per group the steps held by the most runs, their mean change per run and what is left.
  const shared = new Map();
  const group = (b, o) => (kind === 'seg' && o >= 4 ? `s${b >> 4}` : `${o}`);
  if (which === 'shared') {
    const by = new Map();
    for (const [b, s] of st) if (s.v > 1) (by.get(group(b, s.o)) ?? by.set(group(b, s.o), []).get(group(b, s.o))).push(s);
    let ssAll = 0;
    let dfAll = 0;
    for (const [k, l0] of by) {
      const R = Math.max(...l0.map((s) => s.v));
      const l = l0.filter((s) => s.v === R);
      const n = l.length;
      const mean = (x) => x.reduce((p, q) => p + q, 0) / x.length;
      const dev = l.map((s) => { const q = mean(s.ds); return s.ds.map((x) => x - q); });
      const Dr = Array.from({ length: R }, (_, r) => mean(dev.map((d) => d[r])));
      const ss = dev.reduce((p, d) => p + d.reduce((q, x, r) => q + (x - Dr[r]) ** 2, 0), 0);
      const c = { R, n, D2: Dr.reduce((p, x) => p + x * x, 0) / (R - 1), S2: NaN, dfS: (n - 1) * (R - 1), m: mean(l.map((s) => s.m)) };
      if (c.dfS) c.S2 = ss / c.dfS;
      ssAll += ss / c.m;
      dfAll += c.dfS;
      shared.set(k, c);
    }
    // One step in a group: the other groups' residual, in units of their noise.
    for (const c of shared.values()) if (!c.dfS) { c.S2 = dfAll ? (c.m * ssAll) / dfAll : c.m; c.dfS = dfAll || 1000; }
  }
  return { pool: eng.pool, term: (a, b) => {
    const e = eng.term(a, b);
    const s = st.get(b);
    if (!e || !s || s.v < 1) return e;
    const g = ((parts.get(a)?.g ?? 1) + (parts.get(b)?.g ?? 1)) / 2;
    const G = grp.get(s.o);
    const own = s.v > 1 && !(s.own < (G?.tau2 ?? 0));
    const src = e.from === 'between' ? 'own' : G && Math.abs(e.variance - G.tau2 * g) <= 1e-12 * e.variance ? 'order' : 'floor';
    info.set(b, { o: s.o, v: s.v, src });
    if (which === 'engine') return e;
    if (which === 'true') return { variance: trueVar(b) * (two ? 2 : 1) * g, df: Infinity, from: 'pooled' };
    // The floor with the degrees of freedom of the runs (the orders' estimates are few and each rests on the runs).
    if (which === 'floor1') return src === 'floor' ? { ...e, df: df1 } : e;
    // The order's own estimate with its runs' df whenever there is one, no floor.
    if (which === 'nofloor') return own ? { variance: s.own * g, df: s.v - 1, from: 'between' } : G ? { variance: G.tau2 * g, df: G.df, from: 'pooled' } : e;
    // The wider of the two intervals the floor stands between: the order's t(R − 1) one and the floor's.
    if (which === 'wider') {
      if (src !== 'floor' || !G) return e;
      const t = (x) => Rb.studentT975(x.df) * Math.sqrt(x.variance);
      const o = { variance: G.tau2 * g, df: G.df, from: 'pooled' };
      return t(o) > t(e) ? o : e;
    }
    // The order's estimate with the within-visit noise taken off and put back exactly, by the generalised interval, in
    // place of Welch–Satterthwaite and the floor; `exactown`: the step's own when it is the larger, as the engine.
    if (which === 'exact' || which === 'exactown') {
      const l = byOrder.get(s.o) ?? [...byOrder.values()].flat();
      if (!l.length) return e;
      const w = parts.get(a).w + parts.get(b).w;
      const alone = which === 'exactown' && own;
      const m = alone ? s.m : l.reduce((x, q) => x + q.m, 0) / l.length;
      const s2 = alone ? s.own + s.m : l.reduce((x, q) => x + q.own + q.m, 0) / l.length;
      const df = alone ? s.v - 1 : Math.max(...l.map((q) => q.v - 1));
      const h = generalised(w, g, s2, m, df, alone ? s.v - 1 : l.reduce((x, q) => x + q.v - 1, 0));
      // Handed back as a variance that gives the same 95 % width under the table's 1.96.
      return { variance: Math.max(0, (h / 1.959964) ** 2 - w), df: Infinity, from: 'pooled' };
    }
    // The steps that switch the same bits (or segments) share one change per run, D_r, and each has its own residual: a
    // random-effects analysis of variance. D over the runs, S over the steps within them; for one step S is the noise.
    if (which === 'shared') {
      const c = shared.get(group(b, s.o)) ?? null;
      const w = parts.get(a).w + parts.get(b).w;
      if (!c) return e;
      const h = halfWidth(c.R - 1, c.dfS, (x, y) => w + g * (Math.max(0, c.D2 - (c.S2 / y) / c.n) / x + Math.max(0, c.S2 / y - c.m)));
      return { variance: Math.max(0, (h / 1.959964) ** 2 - w), df: Infinity, from: 'pooled' };
    }
    throw new Error(which);
  } };
}

const side = (view, lv) => {
  const mask = Sel.selectionMask(view, Sel.defaultSelection());
  const steps = St.detectSteps(view, mask);
  return { view, steps, levels: Lv.findLevels(steps, lv), mask };
};

function pairOf(seed, cs) {
  const spec = S.ownerPairSpec({ runs, seed, filesPerLog: 1, codes });
  const g = S.normal(S.rng(seed ^ 0x5bd1e995));
  const shift = kind === 'seg' ? () => ({ offsetV: 0.5e-3 * g(), bitsV: [0, 1, 2, 3].map(() => 0.05e-3 * g()), segmentsV: [0, 1, 2].map(() => 0.4e-3 * g()), thermometerMsbs: 2 })
    : kind === 'gain' ? () => ({ offsetV: 0.5e-3 * g(), gainPpm: 50 * g() })
      : () => ({ offsetV: 0.5e-3 * g(), bitsV: Array.from({ length: bits }, (_, b) => (b === bits - 1 ? 0.6e-3 : 0.05e-3) * g()) });
  if (kind === 'seg') for (const d of [spec.p.dac, spec.n.dac]) {
    d.thermometerMsbs = 2;
    d.segmentErrorsV = [-0.0069, -0.0198 + 0.0069, -0.0069];
    d.bitErrorsV = d.bitErrorsV.map((e, b) => (b >= bits - 2 ? 0 : e));
  }
  for (const st of spec.p.steps) {
    if (st.kind !== 'run') continue;
    if (kind === 'step2') st.skip = Array.from({ length: codes / 2 }, (_, j) => 2 * j + 1);
    if (st.stopAfter) st.stopAfter = cs === 'full' ? undefined : Math.round(st.stopAfter / stepOf);
  }
  if (kind === 'none') { spec.p.runShifts = undefined; spec.n.runShifts = undefined; spec.p.drift = undefined; } else {
    const zero = (x) => { x.offsetV = 0; return x; };
    const mk = () => (cs === 'no-offset' ? zero(shift()) : shift());
    spec.p.runShifts = [undefined, ...Array.from({ length: runs }, mk)];
    spec.n.runShifts = [undefined, ...Array.from({ length: runs }, mk)];
    if (cs === 'no-shifts') { spec.p.runShifts = undefined; spec.n.runShifts = undefined; }
    // One phase in every run: the temperature's period is the run's length (64 codes × 1350 s and the edges).
    spec.p.drift = cs === 'no-temp' ? undefined : cs === 'same-phase' ? { tempcoPpm: 3, tempAmpK: 2, tempPeriodH: (64 * 1350) / 3600 } : { tempcoPpm: 3, tempAmpK: 2, tempPeriodH: 31 };
  }
  if (cs === 'no-flicker') spec.p.noise = { ...spec.p.noise, flickerV: 0 };
  const { p, n } = S.synthPair(spec);
  const lv = stepOf === 2 ? { codeStep: 2 } : {};
  const sp = side(S.synthView(p.truth), lv);
  const sn = side(S.synthView(n.truth), lv);
  return { sp, sn, pair: Pr.analysePair(sp, sn), tP: p.truth.levels, tD: Float64Array.from(p.truth.levels, (v, k) => v - (2 * spec.cmV - n.truth.levels[k])) };
}

const pct = (x) => (x?.[1] ? `${((100 * x[0]) / x[1]).toFixed(1)} % of ${x[1]}` : '—');
for (const cs of cases) {
  const T = Object.fromEntries(terms.map((t) => [t, [new Map(), new Map()]]));
  const per = Object.fromEntries(terms.map((t) => [t, [[], []]]));
  const width = Object.fromEntries(terms.map((t) => [t, [[], []]]));
  for (let q = 0; q < seeds; q++) {
    const x = pairOf(first + 97 * q, cs);
    const set = kind === 'seg' ? { bitModel: { bits: null, thermometerMsbs: 2 } } : {};
    for (const which of terms) {
      Pool.stepTermsJob = (...a) => patched(which, ...a);
      [0, 1].forEach((j) => {
        two = j === 1;
        infos = [];
        const table = j ? Li.analysePairLinearity(x.sp, x.sn, x.pair, set).matched.table : Li.analyseLinearity(x.sp.steps, x.sp.levels, set).table;
        // The pair's analysis runs the stage for P, N, N on P's codes, then A − B matched.
        const info = infos[j ? 3 : 0];
        const truth = truthOn(j ? x.tD : x.tP, table.levels.map((l) => l.code));
        const t = table.terminal;
        const m = T[which][j];
        let hit = 0;
        let all = 0;
        table.steps.forEach((s, i) => {
          if (s.span !== stepOf || !(t.dnlU[i] > 0)) return;
          const ok = Math.abs(t.dnl[i] - truth.dnl.get(s.code)) <= t.dnlK[i] * t.dnlU[i] ? 1 : 0;
          hit += ok;
          all++;
          width[which][j].push(t.dnlK[i] * t.dnlU[i]);
          const f = info.get(s.code);
          const v = f?.v ?? Math.min(table.levels[i].runs, table.levels[i + 1].runs);
          for (const k of ['all', `order ${order(s.code)}`, `runs ${v}`, ...(f ? [`from ${f.src}`, `order ${order(s.code)}, ${f.src}`] : [])]) {
            const c = m.get(k) ?? m.set(k, [0, 0]).get(k);
            c[0] += ok;
            c[1]++;
          }
        });
        per[which][j].push(all ? hit / all : NaN);
      });
      Pool.stepTermsJob = engine;
    }
  }
  for (const which of terms) for (const j of [0, 1]) {
    const m = T[which][j];
    const p = per[which][j].filter(Number.isFinite);
    const mean = p.reduce((a, b) => a + b, 0) / p.length;
    // The steps of a seed share their runs' changes, so the share's standard error comes from the seeds.
    const se = Math.sqrt(p.reduce((a, b) => a + (b - mean) ** 2, 0) / (p.length - 1) / p.length);
    const w = width[which][j].sort((a, b) => a - b);
    console.log(`${kind}${runs} ${cs.padEnd(10)} ${which.padEnd(8)} ${j ? 'A-B' : 'P  '} ${pct(m.get('all'))} ± ${(100 * se).toFixed(1)}; median 95 % half-width ${(w[w.length >> 1] * 1e3).toFixed(2)} mLSB`);
    if (detail) for (const k of [...m.keys()].filter((k) => k !== 'all').sort()) console.log(`      ${k.padEnd(18)} ${pct(m.get(k))}`);
  }
}
