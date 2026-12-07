// O1e: several traces and differential pairs in one Send to FFT. The receiver's checks of a multi-column payload
// (hostile column counts, lengths, shared buffers, names), the common grid (equal time bases exact, whole-sample
// offsets exact, other bases mapped: a tone in the passband kept, a tone above the grid's Nyquist frequency not
// aliased), the pair's name guess, and the FFT tool's dataset (Diff with P and N) and its kept received datasets.
import assert from 'node:assert/strict';
import test from 'node:test';
import { checkHandoffFull, checkHandoffPayload } from './fftChannel';
import { buildFftHandoff, handoffLayout, MAX_HANDOFF_COLUMNS, type HandoffColumn, type HandoffSource } from './handoff';
import { guessDiffPair, pairByPolarity } from './diffPair';
import { datasetFromHandoff, keepReceived } from '../fft/data/handoff';

const v3 = (cols: Float64Array[], extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  version: 3,
  createdAt: 1,
  sourceLabel: 'P − N',
  unit: 'V',
  sampleRateHz: 1e6,
  samples: cols[0],
  more: cols.slice(1),
  names: cols.map((_, k) => `C${k + 1}`),
  pair: true,
  mapped: 0,
  filtered: false,
  reduction: { kind: 'none' },
  filled: 0,
  ...extra,
});
const col = (n: number, f: (i: number) => number = (i) => Math.sin(i / 7)) => Float64Array.from({ length: n }, (_, i) => f(i));

test('multi-column payloads: read, and hostile counts, lengths, buffers and names refused', () => {
  const a = col(64);
  const b = col(64, (i) => -Math.sin(i / 7));
  const p = checkHandoffFull(v3([a, b]));
  assert.ok(p);
  assert.equal(p.columns.length, 2);
  assert.deepEqual(p.names, ['C1', 'C2']);
  assert.equal(p.pair, true);
  assert.equal(p.scans[1].min, b.reduce((m, v) => Math.min(m, v), Infinity));
  // Version 2 is still read as one column; an unknown version is not.
  const v2 = checkHandoffPayload({ ...v3([a]), version: 2, more: [b], names: ['x', 'y'], pair: true });
  assert.ok(v2);
  assert.equal(v2.columns.length, 1);
  assert.equal(v2.pair, false);
  assert.equal(checkHandoffPayload({ ...v3([a, b]), version: 4 }), null);
  // Too many columns, a column of another length, a shared buffer, a column that is not typed, names that do not match.
  const many = Array.from({ length: MAX_HANDOFF_COLUMNS + 1 }, () => col(16));
  assert.equal(checkHandoffPayload(v3(many)), null);
  assert.ok(checkHandoffPayload(v3(many.slice(0, MAX_HANDOFF_COLUMNS))));
  assert.equal(checkHandoffPayload(v3([a, col(63)])), null);
  assert.equal(checkHandoffPayload(v3([a, a])), null);
  const big = new Float64Array(256);
  assert.equal(checkHandoffPayload(v3([a, big.subarray(0, 64)])), null);
  assert.equal(checkHandoffPayload({ ...v3([a, b]), more: [Array.from(b)] }), null);
  assert.equal(checkHandoffPayload({ ...v3([a, b]), more: 'x' }), null);
  assert.equal(checkHandoffPayload({ ...v3([a, b]), names: ['only one'] }), null);
  assert.equal(checkHandoffPayload({ ...v3([a, b]), names: ['a', 7] }), null);
  assert.equal(checkHandoffPayload({ ...v3([a, b]), mapped: 2 }), null);
  assert.equal(checkHandoffPayload({ ...v3([a, b]), mapped: -1 }), null);
  assert.equal(checkHandoffPayload({ ...v3([a, b]), filled: 129 }), null);
  // A non-finite sample in a further column stops the scan.
  const bad = col(64);
  bad[40] = Number.NaN;
  assert.equal(checkHandoffFull(v3([a, bad])), null);
  // Pair needs two columns; replace is read.
  const one = checkHandoffPayload(v3([a], { replace: true }));
  assert.ok(one);
  assert.equal(one.pair, false);
  assert.equal(one.replace, true);
});

/** A uniform trace of `n` samples from `start` at `step`, values `f(x)`. */
function uni(n: number, start: number, step: number, f: (x: number) => number, label: string): HandoffColumn {
  return { values: Float64Array.from({ length: n }, (_, i) => f(start + i * step)), i0: 0, i1: n, xAt: (i) => start + i * step, uniform: true, start, step, gain: 1, offset: 0, label };
}
const source = (first: HandoffColumn, others: HandoffColumn[], extra: Partial<HandoffSource> = {}): HandoffSource => ({ ...first, xUnit: 's', sourceLabel: first.label ?? 'CH1', unit: 'V', others, ...extra });

test('the common grid: equal time bases exact, offsets exact or mapped, faster traces filtered first', () => {
  const step = 1e-6;
  const f = (x: number) => Math.sin(2 * Math.PI * 1e4 * x);
  const g = (x: number) => Math.cos(2 * Math.PI * 2e4 * x) + 0.25;
  const p = uni(4000, 0, step, f, 'CH1');
  // The same time base: every column exact.
  const same = buildFftHandoff(source(p, [uni(4000, 0, step, g, 'CH2')], { pair: true }));
  assert.ok(same.ok && same.payload);
  assert.equal(same.payload.mapped, 0);
  assert.deepEqual(Array.from(same.payload.more![0]), Array.from(uni(4000, 0, step, g, '').values));
  assert.equal(same.payload.sourceLabel, 'CH1 − CH2');
  assert.deepEqual(same.payload.names, ['CH1', 'CH2']);
  assert.ok(Math.abs(same.sampleRateHz - 1e6) < 1e-3);
  // Offset by 100 whole samples: the common range (3900 samples), still exact.
  const shifted = buildFftHandoff(source(p, [uni(4000, 100 * step, step, g, 'CH2')]));
  assert.ok(shifted.ok && shifted.payload);
  assert.equal(shifted.count, 3900);
  assert.equal(shifted.payload.mapped, 0);
  for (let k = 0; k < 3900; k += 97) assert.ok(Math.abs(shifted.payload.more![0][k] - g((100 + k) * step)) < 1e-12);
  for (let k = 0; k < 3900; k += 97) assert.ok(Math.abs(shifted.payload.samples[k] - f((100 + k) * step)) < 1e-12);
  // Offset by half a sample at the same rate: mapped by linear interpolation (a slow tone stays within 0.1 %).
  const half = buildFftHandoff(source(p, [uni(4000, 0.5 * step, step, g, 'CH2')]));
  assert.ok(half.ok && half.payload);
  assert.equal(half.payload.mapped, 1);
  assert.equal(half.payload.filtered, false);
  const x0 = step;
  for (let k = 2; k < half.count - 2; k += 31) assert.ok(Math.abs(half.payload.more![0][k] - g(x0 + k * step)) < 1e-2, `k=${k}`);
  // A trace at 4× the rate, with a tone in the passband (0.2 × the grid's rate) and one above the grid's Nyquist
  // frequency (0.7 × its rate): the first kept, the second not folded into the spectrum.
  const fine = step / 4;
  const inBand = (x: number) => Math.sin(2 * Math.PI * 2e5 * x);
  const above = (x: number) => Math.sin(2 * Math.PI * 7e5 * x);
  const lay = handoffLayout(source(p, [uni(16000, 0, fine, (x) => inBand(x) + above(x), 'F')]));
  assert.ok(typeof lay !== 'string' && lay.cols[0].taps && !lay.cols[0].exact);
  const r = buildFftHandoff(source(p, [uni(16000, 0, fine, (x) => inBand(x) + above(x), 'F')]));
  assert.ok(r.ok && r.payload);
  assert.equal(r.payload.mapped, 1);
  assert.equal(r.payload.filtered, true);
  const out = r.payload.more![0];
  // Away from the ends (the filter's half length): the in-band tone's amplitude within 0.1 dB, the rest below −50 dB.
  const lo = 200;
  const hi = out.length - 200;
  let ss = 0;
  let sc = 0;
  let res = 0;
  for (let k = lo; k < hi; k++) {
    const x = k * step;
    ss += out[k] * Math.sin(2 * Math.PI * 2e5 * x);
    sc += out[k] * Math.cos(2 * Math.PI * 2e5 * x);
  }
  const amp = (2 * Math.hypot(ss, sc)) / (hi - lo);
  assert.ok(Math.abs(20 * Math.log10(amp)) < 0.1, `in-band ${20 * Math.log10(amp)} dB`);
  const ph = Math.atan2(sc, ss);
  for (let k = lo; k < hi; k++) {
    const e = out[k] - amp * Math.sin(2 * Math.PI * 2e5 * k * step + ph);
    res += e * e;
  }
  const rmsDb = 10 * Math.log10(res / (hi - lo) / 0.5);
  assert.ok(rmsDb < -50, `residue ${rmsDb} dB`);
  // No overlap, too many traces.
  assert.equal(buildFftHandoff(source(p, [uni(100, 1, step, g, 'X')])).error, 'The traces do not overlap in X.');
  assert.match(buildFftHandoff(source(p, Array.from({ length: MAX_HANDOFF_COLUMNS }, () => uni(4000, 0, step, g, 'X')))).error ?? '', /at most/);
  // reduceTo applies to every column alike.
  const red = buildFftHandoff(source(p, [uni(4000, 0, step, g, 'CH2')], { reduceTo: 1000 }));
  assert.ok(red.ok && red.payload);
  assert.equal(red.payload.more![0].length, red.count);
  assert.equal(red.payload.reduction.kind, 'decimated');
});

test('the pair is guessed from the trace names', () => {
  assert.deepEqual(guessDiffPair(['clk', 'outn', 'outp']), { p: 2, n: 1 });
  assert.deepEqual(guessDiffPair(['V(out-)', 'V(out+)']), { p: 1, n: 0 });
  assert.deepEqual(guessDiffPair(['CH3', 'CH1', 'CH2']), { p: 1, n: 2 });
  assert.deepEqual(guessDiffPair(['ch2', 'CH3']), { p: 0, n: 1 });
  assert.deepEqual(guessDiffPair(['a', 'b', 'c']), { p: 0, n: 1 });
  assert.equal(guessDiffPair(['only']), null);
  assert.equal(pairByPolarity(['CH1', 'CH2']), null);
  assert.deepEqual(pairByPolarity(['vin_p', 'x', 'vin_n']), { p: 0, n: 2 });
});

test('the FFT tool: a pair opens as Diff, sends add datasets within the budget, replace replaces', () => {
  const a = col(64);
  const b = col(64, (i) => -0.5 * Math.sin(i / 7));
  const p = checkHandoffFull(v3([a, b], { sendId: 's1', info: { trace: 'P − N', range: 'all', from: 0, to: 63e-6, xUnit: 's', inRange: 64 } }));
  assert.ok(p);
  const ds = datasetFromHandoff(p, p.scans);
  assert.equal(ds.defaultKind, 'diff');
  assert.equal(ds.defaultSigACol, 0);
  assert.equal(ds.defaultSigBCol, 1);
  assert.equal(ds.data.length, 2);
  assert.deepEqual(ds.columns.map((c) => c.name), ['C1', 'C2']);
  assert.match(ds.name, /^P − N · 0 s to 63 µs \(from Plotter\)$/);
  const mk = (id: string, rows: number) => ({ ...ds, id, rows });
  const other = mk('upload-1', 64);
  // Newest received first: h3, h2, h1 (each 2 columns × 100 rows × 8 = 1600 bytes).
  const list = [mk('handoff-h3', 100), mk('handoff-h2', 100), other, mk('handoff-h1', 100)];
  const add = mk('handoff-new', 100);
  const r = keepReceived(list, add, false, 1600 * 3);
  assert.deepEqual(r.next.map((d) => d.id), ['handoff-new', 'handoff-h3', 'handoff-h2', 'upload-1']);
  assert.equal(r.dropped, 1);
  const all = keepReceived(list, add, false, 1600 * 10);
  assert.equal(all.next.length, 5);
  assert.equal(all.dropped, 0);
  const rep = keepReceived(list, add, true, 1600 * 10);
  assert.deepEqual(rep.next.map((d) => d.id), ['handoff-new', 'handoff-h2', 'upload-1', 'handoff-h1']);
  assert.equal(rep.replaced, 'handoff-h3');
});
