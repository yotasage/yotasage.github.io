// Step K24b (BL293): a linked log's fitted clock (lib/inl/linkWander.ts, linkClock.ts) against the truth and against
// ref_k24b.py, which finds the offset without a grid or an FFT: known offsets and rates, logs that share nothing, a
// steady reference and one that repeats (no fit), and on the owner's A0 and B0 the steps both show against the pair
// stage's own clock. Called by check-drift.mjs.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, 'out', 'k24b');
const HOUR = 3_600_000;

export function checkK24b({ build, ok, python, ownerViews }) {
  const require = createRequire(import.meta.url);
  const M = (name) => require(join(build, 'lib', 'inl', `${name}.js`));
  const [W, C, Wk, Lv, St, Sel, P, B] = ['linkWander', 'linkClock', 'work', 'levels', 'steps', 'selection', 'pairs', 'synthBase'].map(M);
  console.log("\nK24b a linked log's clock (lib/inl/linkWander.ts, linkClock.ts) against ref_k24b.py");
  const fit = (a, b) => Wk.drain(W.wanderClockJob([a], b, 1000, true));

  /** Two logs of 1 s readings that share a wander of time constant `tau` s (or not), the linked one 100 s later, off by
   *  `offsetMs` and `ppm`, its noise `noise` of the wander's σ. */
  const bench = ({ seed, n, offsetMs = 0, ppm = 0, tau = 20, noise = 0.3, own = false }) => {
    const r = B.rng(seed);
    const g = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
    const m = 10 * n + 4000;
    const k = Math.exp(-0.1 / tau);
    const make = () => {
      const x = new Float64Array(m);
      for (let i = 1; i < m; i++) x[i] = k * x[i - 1] + Math.sqrt(1 - k * k) * g();
      return (ms) => { const u = ms / 100 + 1000; const i = Math.min(m - 2, Math.floor(u)); return x[i] + (x[i + 1] - x[i]) * (u - i); };
    };
    const w = make();
    const w2 = own ? make() : w;
    const [ta, a, tb, b] = [0, 1, 2, 3].map(() => new Float64Array(n));
    for (let i = 0; i < n; i++) {
      ta[i] = 1000 * i + 40 * r();
      a[i] = w(ta[i]) + noise * g();
      const t = 1000 * i + 100_000 + 40 * r();
      tb[i] = t * (1 + ppm * 1e-6) - offsetMs;
      b[i] = w2(t) + noise * g();
    }
    return { a: { t: ta, v: a }, b: { t: tb, v: b }, offsetMs, ppm };
  };
  const cases = [
    { seed: 1, n: 6000, offsetMs: 4 * HOUR + 1234 }, { seed: 2, n: 6000, offsetMs: -2 * HOUR - 777, tau: 60 }, { seed: 3, n: 12_000, offsetMs: 350, tau: 200, noise: 0.1 },
    { seed: 4, n: 6000, offsetMs: HOUR, tau: 5, noise: 1 }, { seed: 5, n: 40_000, offsetMs: HOUR, ppm: 150 }, { seed: 6, n: 40_000, offsetMs: HOUR, ppm: -200, tau: 40 },
  ].map((o) => ({ ...o, ...bench(o) }));
  for (const c of cases) c.f = fit(c.a, c.b);
  let ref = null;
  if (python) {
    mkdirSync(outDir, { recursive: true });
    const [inPath, outPath] = [join(outDir, 'in.json'), join(outDir, 'out.json')];
    writeFileSync(inPath, JSON.stringify({ cases: cases.map((c) => ({ ta: [...c.a.t], a: [...c.a.v], tb: [...c.b.t], b: [...c.b.v], offsetMs: c.offsetMs, ppm: c.ppm, windowMs: 6000 * (c.tau ?? 20), spanMs: 300_000, intervalMs: 1000 })) }));
    const r = spawnSync(python, [join(here, 'ref_k24b.py'), inPath, outPath], { encoding: 'utf8' });
    if (ok(r.status === 0 && existsSync(outPath), `ref_k24b.py failed: ${r.stderr}`)) ref = JSON.parse(readFileSync(outPath, 'utf8')).cases;
  } else console.log('  numpy not found: against the truth only');
  cases.forEach((c, i) => {
    const name = `offset ${c.offsetMs / 1000} s${c.ppm ? `, ${c.ppm} ppm` : ''}, wander ${c.tau ?? 20} s`;
    if (typeof c.f === 'string') return ok(false, `${name}: no fit (${c.f})`);
    const k = c.f.clock;
    // Where the linked log's reading of each end of the log is put on its clock, against the truth and numpy's line.
    const err = (t) => { const s = t * (1 + c.ppm * 1e-6) - c.offsetMs; return s + k.offsetMs + k.ratePpm * 1e-6 * (s - (k.refMs ?? 0)) - t; };
    const e = [c.a.t[0], c.a.t[c.a.t.length - 1]].map(err);
    const g = ref?.[i];
    const np = g ? (c.ppm ? g.atMs.map((t) => g.offset - (g.ppm * 1e-6) * t - (c.offsetMs - c.ppm * 1e-6 * t)) : [g.offset - c.offsetMs, g.offset - c.offsetMs]) : null;
    const lim = c.ppm ? 1000 : Math.max(120, 5 * c.f.seMs);
    ok(e.every((x) => Math.abs(x) <= lim) && (!np || e.every((x, j) => Math.abs(x - np[j]) <= lim)),
      `${name}: off by ${e.map((x) => x.toFixed(0)).join(' and ')} ms at the log's ends (u ${c.f.seMs.toFixed(0)} ms, peak ${c.f.peak.toFixed(0)})${np ? `; numpy ${np.map((x) => x.toFixed(0)).join(' and ')} ms` : ''}`);
  });

  // No fit where there is nothing to fit: a wrong lock is worse than none.
  let locked = 0;
  let worst = 0;
  const N = 300;
  for (let s = 0; s < N; s++) {
    const q = bench({ seed: 1000 + s, n: 3000, own: true, tau: [2, 20, 200, 2000][s % 4] });
    const f = fit(q.a, q.b);
    if (typeof f !== 'string') (locked++, (worst = Math.max(worst, f.peak)));
  }
  ok(locked === 0, `${N} pairs of logs that share nothing: ${locked} fitted${locked ? ` (peak ${worst.toFixed(1)})` : ''}`);
  let steady = 0;
  let sine = 0;
  for (let s = 0; s < 60; s++) {
    const q = bench({ seed: 5000 + s, n: 3000 });
    const r = B.rng(s + 1);
    const g = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
    if (typeof fit(q.a, { t: q.b.t, v: q.b.v.map(() => 2.5 + 1e-6 * g()) }) !== 'string') steady++;
    const wave = (t) => t.map((x) => Math.sin((2 * Math.PI * x) / (60_000 * (2 + (s % 9)))) + 0.05 * g());
    if (typeof fit({ t: q.a.t, v: wave(q.a.t) }, { t: q.b.t, v: wave(q.b.t) }) !== 'string') sine++;
  }
  ok(steady === 0 && sine === 0, `60 steady references: ${steady} fitted; 60 that repeat like a sine: ${sine} fitted`);

  const A = ownerViews?.find((v) => /A0?$/.test(v.name ?? v.log ?? ''));
  const Bo = ownerViews?.find((v) => /B0?$/.test(v.name ?? v.log ?? ''));
  if (!A || !Bo) return console.log("  the owner's A0 and B0 were not found: their clocks are skipped");
  const side = (v) => { const view = v.view ?? v; const steps = St.detectSteps(view, Sel.selectionMask(view, Sel.defaultSelection())); return { view, steps, levels: Lv.findLevels(steps) }; };
  const [sa, sb] = [side(A), side(Bo)];
  const pair = P.fitClock(sa, sb, {});
  const f = Wk.drain(C.linkClockJob(sa, sb.view, 'auxiliary', null));
  console.log(`  owner A0 with B0 linked: ${f.method}${f.why ? ` (${f.why})` : ''}, offset ${f.clock ? (f.clock.offsetMs / 1000).toFixed(2) : '–'} s ± ${(f.seMs / 1000).toFixed(3)} s, ${f.matched} steps; the pair stage ${(pair.clock.offsetMs / 1000).toFixed(2)} s`);
  ok(f.method === 'steps' ? Math.abs(f.clock.offsetMs - pair.clock.offsetMs) < 1 : f.why === 'repeats', "owner A0 with B0 linked: the pair's own clock, or refused because the runs repeat");
  // The code log of A0's own visits, 90 minutes off.
  const visits = sa.steps.visits.map((v, i) => [sa.view.tMs[v.start], sa.levels.levels[sa.levels.visits[i].level]?.code]).filter((q) => Number.isInteger(q[1]));
  const n = visits.length;
  const codes = { ...sa.view, log: 'codes', n, values: Float64Array.from(visits, (q) => q[1]), tMs: Float64Array.from(visits, (q) => q[0] - 1.5 * HOUR), flags: new Uint8Array(n), partStarts: Int32Array.of(0), partIds: ['codes'], pcClock: null };
  const cl = Wk.drain(C.linkClockJob(sa, codes, 'codeLog', null));
  ok(cl.method === 'steps' && Math.abs(cl.clock.offsetMs - 1.5 * HOUR) < 2000, `owner A0 with a code log 90 min off: ${cl.method}${cl.why ? ` (${cl.why})` : ''}, ${cl.clock ? (cl.clock.offsetMs / 1000).toFixed(2) : '–'} s, ${cl.matched} changes matched`);
}
