// O3c: the share of a send's preparation (fftHandoffSteps' `report`): it rises with the work (copies, the grid's
// interpolation, the decimation's stages), reaches 1 at the end, follows the time within a factor of two, and the
// payload is the same with and without it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildFftHandoff, fftHandoffSteps, type HandoffSource } from './handoff';

function source(n: number, opts: Partial<HandoffSource> = {}): HandoffSource {
  const values = Float32Array.from({ length: n }, (_, i) => Math.sin(i / 9.7) + 0.01 * Math.sin(i * 1.3));
  const step = 1e-6;
  return { values, i0: 0, i1: n, xAt: (i) => i * step, uniform: true, start: 0, step, gain: 1, offset: 0, xUnit: 's', sourceLabel: 'C3', unit: 'V', now: () => 1, ...opts };
}

function run(src: HandoffSource): { reports: { at: number; f: number }[]; t0: number; t1: number; build: ReturnType<typeof buildFftHandoff> } {
  const reports: { at: number; f: number }[] = [];
  const t0 = performance.now();
  const g = fftHandoffSteps(src, (f) => reports.push({ at: performance.now(), f }));
  let r = g.next();
  while (!r.done) r = g.next();
  return { reports, t0, t1: performance.now(), build: r.value };
}

function judge(name: string, src: HandoffSource, minReports: number): void {
  run(src); // warm the JIT
  const { reports, t0, t1, build } = run(src);
  const plain = buildFftHandoff(src);
  assert.ok(build.ok && plain.ok, name);
  assert.deepEqual(Array.from(build.payload!.samples.subarray(0, 64)), Array.from(plain.payload!.samples.subarray(0, 64)), `${name}: same payload`);
  assert.equal(build.count, plain.count);
  let last = -1;
  for (const r of reports) {
    assert.ok(r.f >= last - 1e-12 && r.f <= 1, `${name}: never goes back, never over 1`);
    last = r.f;
  }
  assert.ok(reports.length >= minReports, `${name}: ${reports.length} reports`);
  assert.ok(Math.abs(last - 1) < 1e-9, `${name}: last ${last}`);
  const half = (t0 + t1) / 2;
  const at = reports.filter((r) => r.at <= half).at(-1)?.f ?? 0;
  if (process.env.SHOW_SHARE) console.log(name, at.toFixed(3), (t1 - t0).toFixed(0));
  assert.ok(at > 0.25 && at < 0.75, `${name}: share ${at.toFixed(3)} at half the time (${(t1 - t0).toFixed(0)} ms)`);
}

test('a send of every sample: the copy counts', () => judge('copy', source(4_000_000), 10));

test('a send reduced ×10 and ×160: the copy and each decimation stage count, by their work', () => {
  judge('×10', source(4_000_000, { reduceTo: 400_000 }), 10);
  judge('×160', source(4_000_000, { reduceTo: 25_000 }), 10);
});

test('an uneven axis resampled onto the grid counts its interpolation', () => {
  const n = 6_000_000;
  const t = Float64Array.from({ length: n }, (_, i) => i * 1e-6 + (i % 3) * 1e-8);
  judge('uneven', source(n, { uniform: false, start: undefined, step: undefined, xAt: (i) => t[i] }), 10);
});

test('without a report nothing is counted (the plotter harness and tests)', () => {
  const r = buildFftHandoff(source(1000));
  assert.ok(r.ok && r.count === 1000);
});
