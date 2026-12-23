/** K24b (BL293, BL296): a linked log's clock from shared steps, a code log's changes or a shared wander, or none. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findLevels } from './levels';
import { linkClockJob, type LinkKindOf } from './linkClock';
import { defaultSelection, selectionMask } from './selection';
import { detectSteps } from './steps';
import { rng } from './synthBase';
import type { LogClock, LogView } from './types';
import { drain } from './work';

const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
const view = (id: string, t: number[], v: number[]): LogView => ({
  log: id, n: t.length, values: Float64Array.from(v), tMs: Float64Array.from(t), timed: true, flags: new Uint8Array(t.length), flagNames: [], partStarts: Int32Array.of(0), partIds: [id], intervalMs: 1000,
});

/** `runs` runs of 16 codes up, 30 readings each (a little uneven when `uneven`), the output k·code·Vref(t). */
function bench(seed: number, o: { runs: number; offsetMs: number; ppm?: number; wander?: number; uneven?: boolean }) {
  const r = rng(seed);
  const dwell = Array.from({ length: o.runs * 16 }, () => 30 + (o.uneven ? Math.floor(8 * r()) : 0));
  const n = dwell.reduce((a, b) => a + b, 0);
  const code: number[] = [];
  dwell.forEach((d, i) => { for (let k = 0; k < d; k++) code.push(i % 16); });
  let w = 0;
  const wander = Array.from({ length: n }, () => (w = 0.95 * w + Math.sqrt(1 - 0.95 ** 2) * gauss(r)));
  const T = (i: number) => 1000 * i + 30 * r();
  const t = code.map((_, i) => T(i));
  const vref = wander.map((x) => 2 * (1 + (o.wander ?? 0) * x));
  const log = view('D', t, code.map((c, i) => (0.02 + c * 0.03) * vref[i] + 2e-7 * gauss(r)));
  const clock = (x: number) => x * (1 + (o.ppm ?? 0) * 1e-6) - o.offsetMs;
  const steps = detectSteps(log, selectionMask(log, defaultSelection()));
  const side = { view: log, steps, levels: findLevels(steps) };
  const fit = (link: LogView, kind: LinkKindOf, typed: LogClock | null = null) => drain(linkClockJob(side, link, kind, typed));
  return { t, code, vref, r, clock, fit, dwell };
}
const typed = (offsetMs: number): LogClock => ({ offsetMs, ratePpm: 0, refMs: null, auto: false });

test('a meter on the same output is placed by its steps; repeats are refused until an offset is typed', () => {
  const one = bench(1, { runs: 2, offsetMs: 7_200_000, uneven: true });
  const link = view('R', one.t.map(one.clock), one.code.map((c) => 1 + 0.5 * c + 1e-6 * gauss(one.r)));
  const f = one.fit(link, 'auxiliary');
  assert.equal(f.method, 'steps', JSON.stringify(f));
  assert.ok(Math.abs(f.clock!.offsetMs - 7_200_000) < 1000, String(f.clock!.offsetMs));
  const many = bench(2, { runs: 20, offsetMs: 7_200_000 });
  const rep = view('R', many.t.map(many.clock), many.code.map((c) => 1 + 0.5 * c + 1e-6 * gauss(many.r)));
  const g = many.fit(rep, 'auxiliary');
  assert.equal(g.method, 'typed');
  assert.equal(g.why, 'repeats');
  const h = many.fit(rep, 'auxiliary', typed(7_170_000));
  assert.equal(h.method, 'steps', JSON.stringify(h));
  assert.ok(Math.abs(h.clock!.offsetMs - 7_200_000) < 1000);
});

test("a code log's changes of code place it, with one entry per visit", () => {
  const b = bench(3, { runs: 3, offsetMs: -3_600_000, uneven: true });
  const t: number[] = [];
  const v: number[] = [];
  let i = 0;
  b.dwell.forEach((d, k) => { t.push(b.clock(b.t[i]) - 200); v.push(k % 16); i += d; });
  const f = b.fit(view('C', t, v), 'codeLog');
  assert.equal(f.method, 'steps', JSON.stringify(f));
  assert.ok(Math.abs(f.clock!.offsetMs + 3_600_000) < 1500, String(f.clock!.offsetMs));
});

test('a reference is placed by the wander the levels share with it, a steady or another one is not', () => {
  const b = bench(4, { runs: 12, offsetMs: 28_973_000, wander: 5e-6 });
  const f = b.fit(view('R', b.t.map(b.clock), b.vref.map((x) => x + 1e-6 * gauss(b.r))), 'reference');
  assert.equal(f.method, 'wander', JSON.stringify(f));
  assert.ok(Math.abs(f.clock!.offsetMs - 28_973_000) < 1000, `${f.clock!.offsetMs} ± ${f.seMs}`);
  const steady = b.fit(view('R', b.t.map(b.clock), b.vref.map(() => 2 + 1e-6 * gauss(b.r))), 'reference', typed(5000));
  assert.equal(steady.method, 'typed');
  assert.deepEqual(steady.clock, typed(5000));
  assert.equal(b.fit(view('R', b.t.map(b.clock), b.vref.map(() => 2)), 'reference').why, 'steady');
  const other = bench(44, { runs: 12, offsetMs: 0, wander: 5e-6 });
  assert.equal(b.fit(view('R', other.t, other.vref.map((x) => x + 1e-6 * gauss(b.r))), 'reference').method, 'typed');
});
