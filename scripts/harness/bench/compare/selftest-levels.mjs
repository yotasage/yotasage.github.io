// The few-levels path (levels.mjs, X8) checked against files made here, where what differs is known. Run by
// selftest.mjs (node selftest.mjs); nothing is read but the temporary files it writes (and removes).

import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseEvents } from './bar.mjs';
import { main, parseLog } from './compare.mjs';
import { benchHead, fetc, meterHead, tod } from './fixtures.mjs';
import { checkPair, checkRun } from './levels.mjs';

let seed = 777;
const rnd = () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
};
const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
const ok = (name) => console.log(`ok  ${name}`);
const mvOf = (v) => v * 1000;
const R2 = [0, -1.54, -3.07, -4.61, -6.06]; // run 2's five DAC codes on meter A, about

/**
 * A few long DAC levels read by one meter, as its own log and as the bench's file. Level k of `volts` starts at
 * `firstMs` + (k − 1) × `holdMs` of real time (level 0 at the start), the last lasts `lastMs`; the level wanders by
 * `wanderV` (a sine of 300 s) as R2's did. The meter converts every `conv` ms (200.47: its own log, stamped 200 ms a
 * row, runs 2 350 ppm slow; 200: no drift) and both files hold the same conversions, the meter's own log
 * `meterOffsetV` higher and the bench's `errV[k]` off at level k. The PC clock is `clockMs` ahead of the meter's at
 * the start; the bench stamps each row 20 to 120 ms after its conversion ends. In `holds` ([from, to] ms of real
 * time) the bench writes the reading it had before `from` (HOLD at the panel, D60); `holdAfter: [k…]` holds from
 * 9 s after the step to level k until 5 s after the next step, as R2's HOLD did (live for 4 s after each release).
 */
export function levelRun(o) {
  const conv = o.conv ?? 200.47;
  const volts = o.volts ?? R2;
  const firstMs = o.firstMs ?? 60_000;
  const holdMs = o.holdMs ?? 130_000;
  const total = firstMs + (volts.length - 1) * holdMs + (o.lastMs ?? 60_000);
  const n = Math.ceil(total / conv);
  const startMs = o.startMs ?? 83_600_000;
  const clockMs = o.clockMs ?? 2700;
  const stepAt = (k) => firstMs + (k - 1) * holdMs;
  const codeAt = (t) => Math.max(0, Math.min(volts.length - 1, Math.floor((t - firstMs) / holdMs) + 1));
  const truth = (t) => volts[codeAt(t)] + (o.wanderV ?? 0) * Math.sin((2 * Math.PI * t) / 300_000);
  const holds = [...(o.holds ?? []), ...(o.holdAfter ?? []).map((k) => [stepAt(k) + 9000, stepAt(k + 1) + 5000])];
  const meter = meterHead(startMs, n);
  const bench = [];
  let shown = Number.NaN;
  let first = Number.NaN;
  for (let k = 0; k < n; k++) {
    const t0 = k * conv;
    let acc = 0;
    for (let q = 0; q < 20; q++) acc += truth(t0 + (q + 0.5) * (conv / 20)) / 20;
    const x = acc + (o.noiseV ?? 3e-4) * gauss();
    meter.push(`${(x + (o.meterOffsetV ?? 0)).toFixed(6)};;${tod(startMs + k * 200)}`);
    const end = t0 + conv;
    const live = x + (o.errV?.[codeAt(t0 + conv / 2)] ?? 0);
    if (!holds.some(([a, b]) => end >= a && end <= b)) shown = live;
    else if (Number.isNaN(shown)) shown = live;
    if (k < 30 || k >= n - 30) continue;
    const pc = startMs + clockMs + end + 20 + rnd() * 100;
    if (Number.isNaN(first)) first = pc;
    bench.push(`${fetc(shown)};;${tod(pc + (o.benchLagMs ?? 0))}`);
  }
  return { meter: `${meter.join('\r\n')}\r\n`, bench: `${[...benchHead(first), ...bench].join('\r\n')}\r\n` };
}

const run = (f, opt) => checkRun(parseLog(f.bench, 'bench'), parseLog(f.meter, 'meter'), { events: parseEvents(''), ...opt });
const startOf = (clockMs, conv) => clockMs + conv + 70; // bench − meter at the meter log's start, as selftest.mjs's

export function levelsSelftest() {
  // Five levels, the clock 2.7 s ahead and 2 350 ppm, no HOLD: every edge live, the rate fitted.
  let r = run(levelRun({}));
  assert.equal(r.mode, 'levels');
  assert.equal(r.verdict, 'PASS', JSON.stringify(r.why));
  assert.ok(r.staircase.steps < 10);
  assert.equal(r.clock.how, 'fitted');
  assert.equal(r.clock.live, 4);
  assert.ok(Math.abs(r.clock.ppm - 2350) < 500, `ppm ${r.clock.ppm}`);
  assert.ok(Math.abs(r.clock.start - startOf(2700, 200.47)) < 150, `clock ${r.clock.start}`);
  assert.equal(r.levels.list.length, 5);
  assert.ok(mvOf(r.levels.max) < 0.05, `max ${mvOf(r.levels.max)}`);
  assert.equal(r.rows.verdict, 'PASS');
  ok(`five long levels, clock +2.7 s and 2 350 ppm: PASS, ${r.levels.list.length} levels within ${mvOf(r.levels.max).toFixed(3)} mV, rate fitted from 4 edges (${r.clock.ppm.toFixed(0)} ppm), clock ${(r.clock.start / 1000).toFixed(3)} s`);

  r = run(levelRun({ meterOffsetV: 0.039 }));
  assert.deepEqual([r.verdict, r.levels.verdict], ['PASS-OFFSET', 'PASS-OFFSET']);
  assert.ok(Math.abs(mvOf(r.levels.offset) + 39) < 0.02, `offset ${mvOf(r.levels.offset)}`);
  ok(`the meter's own log 39 mV high on five levels: PASS-OFFSET, bench − meter ${mvOf(r.levels.offset).toFixed(3)} mV`);

  r = run(levelRun({ meterOffsetV: 0.039, errV: [0, 0, 5e-4, 0, 0] }));
  assert.deepEqual([r.verdict, r.rows.verdict, r.levels.verdict, r.levels.off.length], ['FAIL', 'PASS', 'FAIL', 1]);
  assert.ok(Math.abs(r.levels.off[0].b.level - (R2[2] + 5e-4)) < 2e-3);
  assert.ok(Math.abs(mvOf(r.levels.off[0].dev) - 0.5) < 0.05, `dev ${mvOf(r.levels.off[0].dev)}`);
  assert.ok(Math.abs(mvOf(r.levels.offset) + 39) < 0.02);
  ok(`five levels, one 0.5 mV off besides the 39 mV: levels FAIL naming that level (+${mvOf(r.levels.off[0].dev).toFixed(3)} mV)`);

  // Three levels, the PC 5 s behind, no drift: the rate fitted near 0.
  r = run(levelRun({ volts: [-1, -3, -5], holdMs: 260_000, clockMs: -5000, conv: 200 }));
  assert.equal(r.verdict, 'PASS', JSON.stringify(r.why));
  assert.equal(r.clock.how, 'fitted');
  assert.ok(Math.abs(r.clock.ppm) < 500, `ppm ${r.clock.ppm}`);
  assert.ok(Math.abs(r.clock.start - startOf(-5000, 200)) < 150, `clock ${r.clock.start}`);
  assert.equal(r.levels.list.length, 3);
  ok(`three long levels, the PC 5 s behind and no drift: PASS, rate ${r.clock.ppm.toFixed(0)} ppm, clock ${(r.clock.start / 1000).toFixed(3)} s`);

  // Three levels with one 0.3 mV off, the clocks together and no drift, a frozen stretch inside the middle level.
  r = run(levelRun({ volts: [-1, -3, -5], holdMs: 260_000, clockMs: 0, conv: 200, errV: [0, -3e-4, 0], holds: [[150_000, 200_000]] }));
  assert.deepEqual([r.levels.verdict, r.levels.off.length], ['FAIL', 1]);
  assert.ok(Math.abs(mvOf(r.levels.off[0].dev) + 0.3) < 0.05, `dev ${mvOf(r.levels.off[0].dev)}`);
  assert.equal(r.frozen[0], 1);
  ok(`three levels, one 0.3 mV off, a frozen stretch inside a level: levels FAIL naming it (${mvOf(r.levels.off[0].dev).toFixed(3)} mV)`);

  // Run 2's shape: HOLD from 5 s after each of steps 1–3 to 5 s after the next, the level wandering 0.4 mV, 39 mV
  // off. One live edge: the offset from it, the rate assumed; three late edges; the levels same-time, so exact.
  // Two more HOLDs inside a level (run 2's first and last levels): the meter's rows under them are left out too.
  let f = levelRun({ meterOffsetV: 0.039, holdAfter: [1, 2, 3], wanderV: 4e-4, holdMs: 100_000, lastMs: 160_000, holds: [[15_000, 45_000], [390_000, 500_000]] });
  r = run(f);
  assert.equal(r.clock.how, 'assumed');
  assert.equal(r.clock.live, 1);
  assert.equal(r.clock.late.length, 3);
  assert.ok(r.clock.late.every((x) => x > 4000 && x < 6000), `late ${r.clock.late}`);
  assert.ok(Math.abs(r.clock.start - startOf(2700, 200.47)) < 300, `clock ${r.clock.start}`);
  assert.deepEqual([r.levels.verdict, r.levels.list.length], ['PASS-OFFSET', 5]);
  assert.ok(mvOf(r.levels.max) < 0.06 && Math.abs(mvOf(r.levels.offset) + 39) < 0.03, `max ${mvOf(r.levels.max)} offset ${mvOf(r.levels.offset)}`);
  assert.equal(r.rows.verdict, 'FAIL'); // the frozen rows: the equal share, as run 2's
  assert.ok(r.rows.why.some((w) => /equal the one before/.test(w)));
  assert.equal(r.frozen[0], 5);
  ok(`HOLD across three steps and inside two levels with the level wandering 0.4 mV: 1 live edge (rate assumed), 3 late by ${r.clock.late.map((x) => (x / 1000).toFixed(1)).join(', ')} s, levels PASS-OFFSET within ${mvOf(r.levels.max).toFixed(3)} mV, rows FAIL on the frozen rows`);
  r = run(levelRun({ meterOffsetV: 0.039, holdAfter: [1, 2, 3], wanderV: 4e-4, holdMs: 100_000, lastMs: 160_000, conv: 200 }), { ppm: 0 });
  assert.equal(r.clock.how, 'given');
  assert.ok(Math.abs(r.clock.ppm) < 1e-9 && Math.abs(r.clock.start - startOf(2700, 200)) < 150, `clock ${r.clock.start}`);
  assert.equal(r.levels.verdict, 'PASS-OFFSET');
  ok('the same with no drift and --ppm 0: the rate given, PASS-OFFSET');

  // Two levels are judged, one is not.
  r = run(levelRun({ volts: [-2, -4], firstMs: 330_000, lastMs: 330_000 }));
  assert.deepEqual([r.verdict, r.levels.list.length, r.clock.how], ['PASS', 2, 'assumed']);
  r = run(levelRun({ volts: [-2], firstMs: 660_000, lastMs: 0 }));
  assert.equal(r.verdict, 'NO-STEPS');
  ok('two levels are judged (one edge: the rate assumed), one level is NO-STEPS');

  // A + B on a few levels: the N side mirrors P within 0.8 mV, HOLD at other times on each meter; one level 3 mV off.
  const mirror = (pn) => R2.map((v, k) => -6.064 - v + pn[k]);
  const pairOf = (pn, holdsB) => {
    seed = 31;
    const a = levelRun({ holdAfter: [1, 2], clockMs: 2700 });
    const b = levelRun({ volts: mirror(pn), holdAfter: holdsB, clockMs: 2700, benchLagMs: 60 });
    return checkPair(parseLog(a.bench, 'a'), parseLog(b.bench, 'b'), {});
  };
  r = pairOf([0, 4e-4, -3e-4, 8e-4, 0], [2, 3]);
  assert.deepEqual([r.mode, r.verdict, r.list.length], ['levels', 'PASS', 5]);
  assert.ok(Math.abs(r.sum + 6.064) < 5e-4 && mvOf(r.max) < 1, `sum ${r.sum} max ${mvOf(r.max)}`);
  r = pairOf([0, 0, 3e-3, 0, 0], [3]);
  assert.deepEqual([r.verdict, r.off.length], ['FAIL', 1]);
  assert.ok(Math.abs(mvOf(r.off[0].dev) - 3) < 0.1);
  ok(`A + B on five levels with HOLD at other times: PASS with N up to 0.8 mV off P's mirror; one level 3 mV off FAILs`);

  // The command line: the switch, --levels, --ppm.
  const dir = mkdtempSync(path.join(os.tmpdir(), 'bench-levels-'));
  try {
    const file = (name, text) => {
      const p = path.join(dir, name);
      writeFileSync(p, text);
      return p;
    };
    f = levelRun({ meterOffsetV: 0.039 });
    const fb = file('HMC8012_029970603_1.CSV', f.bench);
    const fm = file('A1.CSV', f.meter);
    let got = main([fb, fm, '--list', '0']);
    assert.equal(got.code, 0, got.text);
    assert.match(got.text, /^D56's bar on a few long levels/);
    assert.match(got.text, /judged as a few long levels: the staircase path found \d steps/);
    assert.match(got.text, /\nPASS-OFFSET: .* constant offset of -39\.0\d\d mV/);
    assert.match(got.text, /\n {2}\d\d:\d\d:\d\d\.\d{3} \d\d:\d\d:\d\d\.\d{3} +-3\.0[67]\d{4} +-39\.\d{3}/); // the per-level table
    got = main([fb, fm, '--levels', '--ppm', '2000']);
    assert.match(got.text, /judged as a few long levels \(--levels\)/);
    assert.match(got.text, /the rate given by --ppm/);
    assert.equal(main([fb, fm, '--ppm', 'x']).code, 2);
    f = levelRun({ volts: [-2], firstMs: 660_000, lastMs: 0 });
    got = main([file('HMC8012_029970603_2.CSV', f.bench), file('A2.CSV', f.meter)]);
    assert.equal(got.code, 3, got.text);
    ok('the command line: a few levels go to the levels path by themselves (0 for PASS-OFFSET, 3 for NO-STEPS), --levels and --ppm are taken, --ppm x is a wrong call');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
