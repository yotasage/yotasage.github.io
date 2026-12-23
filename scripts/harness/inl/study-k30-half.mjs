// Step K30 (BL713; docs/inl-dnl/notes-K30.md): what the ½ crossing's uncertainty (lib/inl/adc/crossing.ts) leaves out.
// Stepped tests of a 32-level ADC at 0.1 LSB steps, noise with median 0, so the truth is the levels handed in. Per case,
// from every resolved level of every seed: the mean z² = (T − truth)²/u², the share within the 95 % interval ±1.96 u, the
// share over 4 u, and what makes z² up: the scatter of T over the seeds and its squared bias, both over the mean u².
//   engine        crossing.ts as it is
//   true shares   the same T; the variance with the readings' true shares in place of the fitted ones
//   true window   the same fit in a window about the true level of the noise's true width
//   quadratic     the true shares fitted in the true window: how far a logistic curve with a quadratic exponent is off
//                 with no counting noise at all (its bias in u)
// and the candidates for a correction, each with the engine's T:
//   chi2          u² times χ²/df of the fit where that is over 1 (the usual heterogeneity factor)
//   chi2 pooled   the same with χ² and df summed over the test's codes
//   cubic         u² plus the test's mean of (T_cubic − T)² less what counting noise makes of it, where positive
//   bootstrap     (--boot N) the scatter of T over N redrawn tests from the fitted curves, windows and all
//   node study-k30-half.mjs [--seeds 200] [--first 1000] [--cases n0.4,s0.6] [--per 10,20,40,200] [--boot 40]
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);

function compile() {
  const build = join(here, 'out', 'k30-half-build');
  rmSync(build, { recursive: true, force: true });
  mkdirSync(build, { recursive: true });
  const cfg = join(build, 'tsconfig.json');
  writeFileSync(cfg, JSON.stringify({
    compilerOptions: { lib: ['dom', 'ES2022'], target: 'ES2022', module: 'node16', moduleResolution: 'node16', esModuleInterop: true, resolveJsonModule: true, isolatedModules: true, skipLibCheck: true, strict: false, outDir: build, rootDir: root, typeRoots: [join(root, 'node_modules', '@types')], types: ['node'] },
    files: ['crossing', 'stepLevels', 'synthCore', 'synthSweep'].map((f) => join(root, 'lib', 'inl', 'adc', `${f}.ts`)),
  }));
  if (spawnSync(process.execPath, [join(root, 'node_modules', 'typescript', 'bin', 'tsc'), '-p', cfg], { cwd: root, stdio: 'inherit' }).status !== 0) process.exit(1);
  writeFileSync(join(build, 'package.json'), '{"type":"commonjs"}\n');
  const req = createRequire(import.meta.url);
  return Object.assign({}, ...['crossing', 'stepLevels', 'synthCore', 'synthSweep'].map((f) => req(join(build, 'lib', 'inl', 'adc', `${f}.js`))));
}
const E = compile();

/** Φ, to about 1e-15 relative near 0 (series) and by a continued fraction in the tails. */
function phi(x) {
  const a = Math.abs(x);
  let up;
  if (a < 4) {
    let [s, term] = [a, a];
    for (let i = 1; i < 200 && term > 1e-17 * s; i++) s += term *= (a * a) / (2 * i + 1);
    up = 0.5 - s * Math.exp(-0.5 * a * a) / Math.sqrt(2 * Math.PI);
  } else {
    let f = a;
    for (let i = 60; i > 0; i--) f = a + i / f;
    up = Math.exp(-0.5 * a * a) / Math.sqrt(2 * Math.PI) / f;
  }
  return x >= 0 ? 1 - up : up;
}
/** Noise per case (from a normal z) and its P(noise ≥ −d): the share at or above a code whose level is d below the input. */
const normalNoise = (s) => ({ noise: (z) => s * z, share: (d) => phi(d / s), width: s });
const skewNoise = (s) => ({ noise: E.skewed(s), share: (d) => (d >= s ? 1 : phi(-Math.log(1 - d / s) / 0.6)), width: 0.6 * s });
const CASES = { 'n0.2': normalNoise(0.2), 'n0.4': normalNoise(0.4), n1: normalNoise(1), 's0.3': skewNoise(0.3), 's0.6': skewNoise(0.6) };

/** The logistic fit with an exponent of degree `deg` (dense solve): its ½ crossing nearest 0, variance and χ². */
function fit(z, p, n, deg) {
  const m = deg + 1;
  let a = new Float64Array(m);
  a[1] = 3.4;
  for (let round = 0; round < 60; round++) {
    const A = Array.from({ length: m }, () => new Float64Array(2 * m + 1));
    for (let i = 0; i < z.length; i++) {
      let eta = 0;
      for (let j = m - 1; j >= 0; j--) eta = eta * z[i] + a[j];
      const q = 1 / (1 + Math.exp(-eta));
      const w = Math.max(1e-12, q * (1 - q)) * n[i];
      const y = w * eta + (p[i] - q) * n[i];
      for (let j = 0; j < m; j++) {
        for (let k = 0; k < m; k++) A[j][k] += w * z[i] ** (j + k);
        A[j][2 * m] += y * z[i] ** j;
      }
    }
    for (let j = 0; j < m; j++) A[j][m + j] = 1;
    for (let c = 0; c < m; c++) {
      let b = c;
      for (let r = c; r < m; r++) if (Math.abs(A[r][c]) > Math.abs(A[b][c])) b = r;
      [A[b], A[c]] = [A[c], A[b]];
      if (!(Math.abs(A[c][c]) > 1e-12)) return null;
      const d = A[c][c];
      for (let k = 0; k <= 2 * m; k++) A[c][k] /= d;
      for (let r = 0; r < m; r++) if (r !== c) { const f = A[r][c]; for (let k = 0; k <= 2 * m; k++) A[r][k] -= f * A[c][k]; }
    }
    const b = Float64Array.from(A, (r) => r[2 * m]);
    const moved = Math.max(...b.map((v, i) => Math.abs(v - a[i])));
    if (!(moved < 1e3)) return null;
    a = b;
    if (moved > 1e-9 * Math.max(1, ...a.map(Math.abs))) continue;
    // Newton from the straight line's crossing.
    let x = 0;
    let s = NaN;
    for (let i = 0; i < 40; i++) {
      let [v, d] = [0, 0];
      for (let j = m - 1; j >= 0; j--) { d = d * x + v; v = v * x + a[j]; }
      s = d;
      x -= v / d;
    }
    if (!(Math.abs(x) <= 1) || !(s > 0)) return null;
    let v = 0;
    for (let j = 0; j < m; j++) for (let k = 0; k < m; k++) v += A[j][m + k] * x ** (j + k);
    let chi = 0;
    const w = new Float64Array(z.length);
    for (let i = 0; i < z.length; i++) {
      let eta = 0;
      let l = 0;
      for (let j = m - 1; j >= 0; j--) eta = eta * z[i] + a[j];
      for (let j = 0; j < m; j++) for (let k = 0; k < m; k++) l += A[j][m + k] * x ** j * z[i] ** k;
      const q = 1 / (1 + Math.exp(-eta));
      chi += (n[i] * (p[i] - q) ** 2) / Math.max(1e-12, q * (1 - q));
      w[i] = (-n[i] * l) / s;
    }
    return { z0: x, v: v / (s * s), chi, df: z.length - m, w, a };
  }
  return null;
}

const M = 32;
const REACH = 2;
/** crossing.ts's windows, worked out apart from it: per code the first and last step, the centre and half width. */
function windows(groups) {
  const own = new Float64Array(M).fill(NaN);
  const at = [];
  for (let k = 1; k < M; k++) {
    const [lo, mid, hi] = [0.16, 0.5, 0.84].map((q) => groups.filter((g) => E.shareAtLeast(g, k) < q).length);
    at[k] = mid;
    if (mid > 0 && mid < groups.length) own[k] = (groups[Math.min(groups.length - 1, hi - 1)].x - groups[lo].x) / 2;
  }
  const out = [];
  for (let k = 1; k < M; k++) {
    if (!(own[k] === own[k])) continue;
    const near = Array.from(own.subarray(Math.max(1, k - 5), k + 6)).filter((v) => v === v).sort((a, b) => a - b);
    const xc = (groups[at[k] - 1].x + groups[at[k]].x) / 2;
    const h = REACH * near[near.length >> 1];
    const use = groups.map((_, i) => i).filter((i) => Math.abs(groups[i].x - xc) <= h * (1 + 1e-9));
    out[k] = { xc, h, use };
  }
  return out;
}
let apart = 0;
const seeds = Number(opt('--seeds', 200));
const first = Number(opt('--first', 1000));
const boots = Number(opt('--boot', 0));

/** A test as step groups: counts drawn from shares that rise with the input (`shareOf(k, x)`), n readings a step. */
function draw(xs, shareOf, per, rand) {
  return xs.map((x) => {
    const cum = new Float64Array(M + 1);
    for (let i = 0; i < per; i++) {
      const r = rand();
      let [lo, hi] = [0, M - 1];
      // The code: the highest k with share(k, x) > r.
      while (lo < hi) { const k = (lo + hi + 1) >> 1; if (shareOf(k, x) > r) lo = k; else hi = k - 1; }
      cum[lo + 1]++;
    }
    let lo = 0;
    while (!cum[lo + 1]) lo++;
    let hi = M - 1;
    while (!cum[hi + 1]) hi--;
    const c = new Float64Array(hi - lo + 2);
    for (let j = 1; j < c.length; j++) c[j] = c[j - 1] + cum[lo + j];
    return { x, n: per, lo, hi, cum: c };
  });
}

const rng = (s) => () => {
  s = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const f2 = (v) => v.toFixed(2).padStart(5);
console.log(`K30 ½ crossing: ${seeds} seeds from ${first}, ${M - 1} levels, 0.1 LSB steps; mean z² / % within 1.96 u / % over 4 u / scatter² / bias², the last two over the mean u²`);
for (const name of opt('--cases', Object.keys(CASES).join()).split(',')) {
  for (const per of opt('--per', '10,20,40,200').split(',').map(Number)) {
    const C = CASES[name];
    const T = E.adcLevels({ bits: 5, seed: 17, dnlSigma: 0.1 });
    const xs = Array.from({ length: 351 }, (_, i) => -2 + 0.1 * i);
    const share = (k, x) => (k < 1 ? 1 : k >= M ? 0 : C.share(x - T[k]));
    const stat = new Map();
    const put = (v, k, err, u2) => {
      if (!stat.has(v)) stat.set(v, { z2: 0, in95: 0, far: 0, u2: 0, n: 0, e: new Float64Array(M), ee: new Float64Array(M), c: new Float64Array(M), miss: 0 });
      const s = stat.get(v);
      if (!(u2 > 0) || err !== err) return void s.miss++;
      const z2 = (err * err) / u2;
      s.z2 += z2;
      s.in95 += z2 <= 1.96 ** 2;
      s.far += z2 > 16;
      s.u2 += u2;
      s.n++;
      s.e[k] += err;
      s.ee[k] += err * err;
      s.c[k]++;
    };
    const clean = [];
    for (let k = 1; k < M; k++) {
      const near = xs.filter((x) => Math.abs(x - T[k]) <= REACH * C.width);
      const g = near.length >= 6 ? fit(near.map((x) => (x - T[k]) / (REACH * C.width)), near.map((x) => share(k, x)), near.map(() => per), 2) : null;
      if (g) clean.push(g.z0 / Math.sqrt(g.v));
    }
    for (let s = 0; s < seeds; s++) {
      const rand = rng(first + 7919 * s);
      const groups = draw(xs, share, per, rand);
      const r = E.halfLevels(groups, M);
      const rows = [];
      const win = windows(groups);
      for (let k = 1; k < M; k++) {
        const err = r.t[k] - T[k];
        put('engine', k, err, r.u[k] ** 2);
        const near = xs.map((x, i) => i).filter((i) => Math.abs(xs[i] - T[k]) <= REACH * C.width);
        const h = REACH * C.width;
        if (near.length >= 6) {
          const g = fit(near.map((i) => (xs[i] - T[k]) / h), near.map((i) => E.shareAtLeast(groups[i], k)), near.map(() => per), 2);
          if (g) put('true window', k, h * g.z0, h * h * g.v);
        }
        if (!win[k]) continue;
        const { xc: c, h: hw, use } = win[k];
        const [z, p, n] = [use.map((i) => (xs[i] - c) / hw), use.map((i) => E.shareAtLeast(groups[i], k)), use.map(() => per)];
        const [q2, q3] = [use.length >= 6 ? fit(z, p, n, 2) : null, use.length >= 7 ? fit(z, p, n, 3) : null];
        if (q2) {
          apart = Math.max(apart, Math.abs(c + hw * q2.z0 - r.t[k]), Math.abs(Math.sqrt(hw * hw * q2.v + (groups.filter((g) => k > g.lo && k <= g.hi).length < E.MIN_INSIDE ? 0.01 / 12 : 0)) / r.u[k] - 1));
          let v = 0;
          use.forEach((i, j) => { const t = share(k, xs[i]); v += ((hw * q2.w[j]) ** 2 * t * (1 - t)) / per; });
          put('true shares', k, err, v);
        }
        rows.push({ k, err, u2: r.u[k] ** 2, q2, d: q2 && q3 ? hw * (q3.z0 - q2.z0) : NaN, dv: q2 && q3 ? hw * hw * q3.w.reduce((a, w3, i) => { const o = 1 / (1 + Math.exp(-(q3.a[0] + z[i] * (q3.a[1] + z[i] * (q3.a[2] + z[i] * q3.a[3]))))); return a + ((w3 - q2.w[i]) ** 2 * o * (1 - o)) / per; }, 0) : NaN });
      }
      const chi = rows.reduce((a, x) => a + (x.q2?.chi ?? 0), 0) / rows.reduce((a, x) => a + (x.q2?.df ?? 0), 0);
      const three = rows.filter((x) => x.dv > 0);
      const extra = Math.max(0, three.reduce((a, x) => a + x.d ** 2 - x.dv, 0) / three.length);
      for (const x of rows) {
        put('chi2', x.k, x.err, x.u2 * Math.max(1, x.q2 ? x.q2.chi / x.q2.df : 1));
        put('chi2 pooled', x.k, x.err, x.u2 * Math.max(1, chi));
        put('cubic', x.k, x.err, x.u2 + (three.length ? extra : 0));
      }
      if (boots) {
        // Redrawn from the steps' own shares made to rise (a running maximum), the levels found anew each time.
        const own = xs.map((_, i) => Float64Array.from({ length: M + 1 }, (_, k) => (k < 1 ? 1 : k >= M ? 0 : E.shareAtLeast(groups[i], k))));
        const curve = (k, x) => {
          const q = byK[k];
          return q ? 1 / (1 + Math.exp(-q(x))) : own[Math.round((x + 2) * 10)][k] ?? 0;
        };
        const byK = [];
        for (let k = 1; k < M; k++) {
          // A logistic curve through the engine's level with the fit's slope there: the shape matters only near ½.
          const u = xs.map((x, i) => i).filter((i) => Math.abs(xs[i] - r.t[k]) <= REACH * C.width);
          const g = u.length >= 6 ? fit(u.map((i) => xs[i] - r.t[k]), u.map((i) => E.shareAtLeast(groups[i], k)), u.map(() => per), 1) : null;
          const slope = g ? g.a[1] : 1.7 / C.width;
          byK[k] = (x) => slope * (x - r.t[k]);
        }
        const [a, b] = [new Float64Array(M), new Float64Array(M)];
        const c = new Float64Array(M);
        for (let j = 0; j < boots; j++) {
          const q = E.halfLevels(draw(xs, (k, x) => (k < 1 ? 1 : k >= M ? 0 : curve(k, x)), per, rand), M);
          for (let k = 1; k < M; k++) if (q.t[k] === q.t[k]) { const e = q.t[k] - r.t[k]; a[k] += e; b[k] += e * e; c[k]++; }
        }
        for (let k = 1; k < M; k++) put('bootstrap', k, r.t[k] - T[k], b[k] / c[k]);
      }
    }
    console.log(`\n${name}, ${per} readings a step; the quadratic curve itself is off by ${clean.length ? f2(Math.sqrt(clean.reduce((a, v) => a + v * v, 0) / clean.length)) : '-'} u (rms), mean ${clean.length ? f2(clean.reduce((a, v) => a + v, 0) / clean.length) : '-'} u`);
    for (const [v, s] of stat) {
      let [sc, bi, m] = [0, 0, 0];
      for (let k = 1; k < M; k++) if (s.c[k] > 1) {
        const mean = s.e[k] / s.c[k];
        const va = (s.ee[k] / s.c[k] - mean * mean) * (s.c[k] / (s.c[k] - 1));
        sc += va;
        bi += mean * mean - va / s.c[k];
        m++;
      }
      const u2 = s.u2 / s.n;
      console.log(`  ${v.padEnd(12)} ${f2(s.z2 / s.n)} / ${((100 * s.in95) / s.n).toFixed(1)} / ${((100 * s.far) / s.n).toFixed(2)} / ${f2(sc / m / u2)} / ${f2(bi / m / u2)}${s.miss ? `  (${s.miss} without)` : ''}`);
    }
  }
}
console.log(`\nthe study's own window and fit against crossing.ts (T in LSB and u as a ratio, with the dx²/12 of unresolved codes): within ${apart.toExponential(1)}`);
