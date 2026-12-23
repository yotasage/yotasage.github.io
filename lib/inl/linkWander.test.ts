/** K24b (BL293): a linked log's clock from the wander the two logs share. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { wanderClockJob, type Series, type WanderFit } from './linkWander';
import { drain } from './work';
import { rng } from './synthBase';

const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

/** A shared slow wander (random walk pulled back over `tauS`) read by two meters with noise of their own. */
export function shared(seed: number, o: { n: number; offsetMs: number; ppm: number; wander: number; tauS: number; noise: number; own?: boolean }): { a: Series; b: Series } {
  const r = rng(seed);
  const dt = 100;
  const span = o.n * 1000 + 2 * Math.abs(o.offsetMs) + 1e5;
  const make = () => {
    const n = Math.ceil(span / dt);
    const x = new Float64Array(n);
    const k = Math.exp(-dt / 1000 / o.tauS);
    for (let i = 1; i < n; i++) x[i] = k * x[i - 1] + Math.sqrt(1 - k * k) * gauss(r);
    return (ms: number) => x[Math.max(0, Math.min(n - 1, Math.round((ms + Math.abs(o.offsetMs) + 5e4) / dt)))];
  };
  const w = make();
  const w2 = o.own ? make() : w;
  const at = new Float64Array(o.n);
  const av = new Float64Array(o.n);
  const bt = new Float64Array(o.n);
  const bv = new Float64Array(o.n);
  for (let i = 0; i < o.n; i++) {
    at[i] = i * 1000 + 40 * r();
    av[i] = o.wander * w(at[i]) + 1e-6 * gauss(r);
    // The linked log starts 100 s in; its clock reads t·(1 + ppm) − offset.
    const t = i * 1000 + 100_000 + 40 * r();
    bt[i] = t * (1 + o.ppm * 1e-6) - o.offsetMs;
    bv[i] = 2.5 + o.wander * w2(t) + o.noise * gauss(r);
  }
  return { a: { t: at, v: av }, b: { t: bt, v: bv } };
}

const fit = (a: Series, b: Series) => drain(wanderClockJob([a], b, 1000, true));
const onto = (f: WanderFit, t: number) => t + f.clock.offsetMs + f.clock.ratePpm * 1e-6 * (t - (f.clock.refMs ?? 0));

test('a known offset is found within a few of its own uncertainty', () => {
  let z2 = 0;
  let n = 0;
  for (let s = 0; s < 12; s++) {
    const offsetMs = [0, 28_973_000, -5_400_250, 731_400][s % 4];
    const { a, b } = shared(100 + s, { n: 8000, offsetMs, ppm: 0, wander: 3e-6, tauS: 20, noise: 1e-6 });
    const f = fit(a, b);
    assert.ok(typeof f !== 'string', `seed ${s}: ${JSON.stringify(f)}`);
    const e = f.clock.offsetMs - offsetMs;
    assert.ok(Math.abs(e) < 1500, `seed ${s}: ${e} ms`);
    z2 += (e / Math.hypot(f.seMs, 30)) ** 2;
    n++;
  }
  assert.ok(z2 / n < 6, `mean z² ${z2 / n}`);
});

test('a known rate is found, and none is claimed where there is none', () => {
  for (let s = 0; s < 4; s++) {
    const ppm = [150, -200, 0, 0][s];
    const { a, b } = shared(200 + s, { n: 40_000, offsetMs: 3_600_000, ppm, wander: 3e-6, tauS: 30, noise: 1e-6 });
    const f = fit(a, b);
    assert.ok(typeof f !== 'string', `${ppm} ppm: ${JSON.stringify(f)}`);
    for (const t of [200_000, 20_000_000, 39_000_000]) {
      const e: number = onto(f, t * (1 + ppm * 1e-6) - 3_600_000) - t;
      assert.ok(Math.abs(e) < 2500, `${ppm} ppm at ${t}: ${e} ms`);
    }
    if (!ppm) assert.ok(Math.abs(f.clock.ratePpm) < 40, String(f.clock.ratePpm));
  }
});

test('nothing shared, a steady reference and a repeating one give no fit', () => {
  for (let s = 0; s < 40; s++) {
    const own = shared(300 + s, { n: 4000, offsetMs: 0, ppm: 0, wander: 3e-6, tauS: [5, 50, 500, 1e5][s % 4], noise: 1e-6, own: true });
    assert.equal(typeof fit(own.a, own.b), 'string', `own ${s}`);
  }
  const { a, b } = shared(9, { n: 4000, offsetMs: 0, ppm: 0, wander: 3e-6, tauS: 20, noise: 1e-6 });
  const r = rng(5);
  assert.equal(typeof fit(a, { t: b.t, v: b.v.map(() => 2.5 + 1e-6 * gauss(r)) }), 'string');
  assert.equal(fit(a, { t: b.t, v: b.v.map(() => 2.5) }), 'steady');
  const sine = (t: Float64Array, u: number) => t.map((x) => u * Math.sin((2 * Math.PI * x) / 600_000) + 1e-7 * gauss(r));
  assert.equal(typeof fit({ t: a.t, v: sine(a.t, 1e-5) }, { t: b.t, v: sine(b.t, 1e-5) }), 'string');
  // One jump both logs show is not enough: it could be two different ones.
  const jump = (t: Float64Array, at: number) => t.map((x) => (x > at ? 1e-4 : 0) + 1e-6 * gauss(r));
  assert.equal(typeof fit({ t: a.t, v: jump(a.t, 1e6) }, { t: b.t, v: jump(b.t, 2e6) }), 'string');
});
