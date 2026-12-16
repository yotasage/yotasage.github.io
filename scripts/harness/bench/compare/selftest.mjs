// The comparison checked against files made here, where what differs is known. node selftest.mjs
// Nothing is read but the temporary files this script writes (and removes).

import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkBar, checkSum, parseEvents } from './bar.mjs';
import { compare, main, pairTimes, parseLog, reportText, scaled, timeOfDay } from './compare.mjs';

let seed = 12345;
const rnd = () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
};
const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
const p2 = (n) => String(n).padStart(2, '0');
/** ms after midnight → `hh:mm:ss:mmm`, wrapping at midnight as the instruments do. */
const tod = (ms) => {
  const t = ((Math.round(ms) % 86_400_000) + 86_400_000) % 86_400_000;
  return `${p2(Math.floor(t / 3_600_000))}:${p2(Math.floor(t / 60_000) % 60)}:${p2(Math.floor(t / 1000) % 60)}:${String(t % 1000).padStart(3, '0')}`;
};
const dateOf = (ms) => (ms >= 86_400_000 ? '2026-12-16' : '2026-12-15');
const meterHead = (startMs, n) => ['"Rohde&Schwarz HMC8012 -Log-File"', '"Date:"; 2026-12-15', `"Start Time:"; ${tod(startMs).slice(0, 8)}`, '"Stop Time:"; 00:00:00', '', '"Measurement Settings:"', '#ADC Rate;Slow',
  '#AC Filter;------', '#Input Imp.;10M', '', '"Logging Settings:"', '#Mode;Unlimited', '#Logging Interval[s];0.000', '', `"Actual Count:";${n}        ;`, '', '"DCV[V];Flag;Timestamp";'];
// The bench's header has the date of its own first row: the next day when it starts after midnight.
const benchHead = (firstMs) => ['"Rohde&Schwarz HMC8012 -Log-File"', `"Date:"; ${dateOf(firstMs)}`, `"Start Time:"; ${tod(firstMs).slice(0, 8)}`, '', '"Measurement Settings:"', '#ADC Rate;Slow', '#Function;DCV',
  '#Range[V];40', '#Serial No.;029970603', '', '"Logging Settings:"', '#Logged By;Instrument control, FETC? polled, PC clock', '', '"DCV[V];Flag;Timestamp";'];
/** Nine significant digits as `FETC?` gives them: `-5.77011919E+00`. */
const fetc = (x) => {
  const [m, e] = x.toExponential(8).split('e');
  return `${m}E${e[0]}${e.slice(1).padStart(2, '0')}`;
};
const ok = (name) => console.log(`ok  ${name}`);
/** An events file line (lib/bench/log/events.ts) at PC ms `ms`. */
const evLine = (ms, source, kind, details) => {
  const t = ((Math.round(ms) % 86_400_000) + 86_400_000) % 86_400_000;
  return `${dateOf(ms)}T${tod(t).slice(0, 8)}.${String(t % 1000).padStart(3, '0')}+01:00\t${source}\t${kind}\t${details}`;
};
const KEY = 'HMC8012:029970603';

// ---- D56: a staircase on two clocks ---------------------------------------------------------------------------------

/**
 * A DAC's staircase read by one meter, as its own log and as the bench's file. The DAC steps every `stepMs` (real
 * time) through `codes` codes of about 97 mV (each code a few mV off, as a DAC's DNL), from `baseV`, and starts again.
 * The meter converts every 200.47 ms of real time and its own log stamps conversion k at exactly k × 200 ms from
 * `startMs` (so its stamps run 2 350 ppm slow, as in R1); the PC clock is `clockMs` ahead of the meter's at the start.
 * A conversion averages the level over its 200 ms, plus `noiseV` of noise; both files hold the same conversions, the
 * meter's own log `meterOffsetV` higher. The bench stamps each 20 to 120 ms after the conversion ends. Faults: every
 * `doubleEvery`-th row written twice (the second 90 ms later), every `dropEvery`-th not written, rows in `gap`
 * ([first, last) conversion numbers) not written, `offV` added to the bench's rows while the DAC sits on step number
 * `offStep`. The run's events file has `gapLines` ([kind, details] at the gap's start and end; default a pause at the
 * panel) around the gap.
 */
function stair(o) {
  const n = o.n ?? 3900;
  const conv = 200.47;
  const stepMs = o.stepMs ?? 10_000;
  const codes = o.codes ?? 16;
  const startMs = o.startMs ?? 34_200_000;
  const clockMs = o.clockMs ?? 2700;
  const noiseV = o.noiseV ?? 3e-4;
  const phase = o.phaseMs ?? 3170; // real time of the DAC's first step after the meter's first conversion
  const dnl = Array.from({ length: codes }, () => (rnd() - 0.5) * 8e-3);
  const level = (t) => {
    const s = Math.floor((t + stepMs - phase) / stepMs);
    const c = ((s % codes) + codes) % codes;
    return { v: (o.baseV ?? -5.9) + c * 0.097 + dnl[c] + (o.sumDriftV ?? 0) * (t / (n * conv)), s };
  };
  const meter = meterHead(startMs, n);
  const rows = [];
  let lastStep = 0;
  for (let k = 0; k < n; k++) {
    const t0 = k * conv;
    let acc = 0;
    for (let q = 0; q < 20; q++) acc += level(t0 + (q + 0.5) * (conv / 20)).v / 20;
    const x = acc + noiseV * gauss();
    lastStep = level(t0 + conv / 2).s;
    meter.push(`${(x + (o.meterOffsetV ?? 0)).toFixed(6)};;${tod(startMs + k * 200)}`);
    const off = lastStep === o.offStep ? (o.offV ?? 0) : 0;
    rows.push({ k, x: x + off, pc: startMs + clockMs + t0 + conv + 20 + rnd() * 100 });
  }
  const bench = [];
  const skip = (o.lead ?? 30) + 0;
  for (const r of rows) {
    if (r.k < skip || r.k >= n - (o.tail ?? 30)) continue;
    if (o.dropEvery && r.k % o.dropEvery === 0) continue;
    if (o.gap && r.k >= o.gap[0] && r.k < o.gap[1]) continue;
    bench.push(`${fetc(r.x)};;${tod(r.pc)}`);
    if (o.doubleEvery && r.k % o.doubleEvery === 0) bench.push(`${fetc(r.x)};;${tod(r.pc + 90)}`);
  }
  const events = ['# Instrument control events, format 1', '# columns: time\tsource\tkind\tdetails'];
  if (o.gap) {
    const lines = o.gapLines ?? [['panel-pause', 'readings paused for the front panel'], ['panel-resume', 'readings go on']];
    const at = (k) => rows[Math.min(k, n - 1)].pc;
    events.push(evLine(at(o.gap[0] - 1) + 50, o.gapSource ?? KEY, ...lines[0]));
    if (lines[1]) events.push(evLine(at(o.gap[1]) - 50, o.gapSource ?? KEY, ...lines[1]));
  }
  return { events: `${events.join('\n')}\n`, meter: `${meter.join('\r\n')}\r\n`, bench: `${[...benchHead(rows[skip].pc), ...bench].join('\r\n')}\r\n`, steps: lastStep, level };
}

const bar = (f, opt) => checkBar(parseLog(f.bench, 'bench'), parseLog(f.meter, 'meter'), { events: parseEvents(f.events), key: KEY, ...opt });
const mvOf = (v) => v * 1000;

{
  const clean = { n: 3900 };
  let f = stair(clean);
  let r = bar(f);
  assert.equal(r.verdict, 'PASS', JSON.stringify(r.why));
  assert.equal(r.rows.verdict, 'PASS');
  assert.ok(Math.abs(r.rows.bench - r.rows.meter) <= 2, `rows ${r.rows.bench} ${r.rows.meter}`);
  assert.ok(Math.abs(r.rows.equalB - r.rows.equalM) < 0.5);
  assert.ok(Math.abs(mvOf(r.levels.offset)) < 0.02 && mvOf(r.levels.max) < 0.06, `offset ${mvOf(r.levels.offset)} max ${mvOf(r.levels.max)}`);
  assert.ok(Math.abs(r.clock.ppm - 2350) < 30, `ppm ${r.clock.ppm}`);
  assert.ok(Math.abs(r.clock.start - (2700 + 200.47 + 70)) < 60, `clock ${r.clock.start}`);
  assert.ok(r.steps >= 70, `steps ${r.steps}`);
  ok(`a clean staircase passes: ${r.rows.bench} rows against ${r.rows.meter}, ${r.steps} steps within ${mvOf(r.levels.max).toFixed(3)} mV, clock ${(r.clock.start / 1000).toFixed(3)} s and ${r.clock.ppm.toFixed(0)} ppm found`);

  f = stair({ ...clean, doubleEvery: 25 });
  r = bar(f);
  assert.deepEqual([r.verdict, r.rows.verdict, r.levels.verdict], ['FAIL', 'FAIL', 'PASS']);
  assert.ok(Math.abs(r.rows.bench - r.rows.meter - r.rows.meter / 25) <= 3, `${r.rows.bench} ${r.rows.meter}`);
  assert.ok(r.rows.equalB - r.rows.equalM > 3);
  assert.match(r.why.join(), /rows against the meter's .*doubled rows/);
  ok(`every 25th row doubled: rows FAIL (+${r.rows.bench - r.rows.meter}, equal to the row before ${r.rows.equalB.toFixed(1)} % against ${r.rows.equalM.toFixed(1)} %), levels still PASS`);

  f = stair({ ...clean, dropEvery: 25 });
  r = bar(f);
  assert.deepEqual([r.verdict, r.rows.verdict, r.levels.verdict], ['FAIL', 'FAIL', 'PASS']);
  assert.ok(Math.abs(r.rows.meter - r.rows.bench - r.rows.meter / 25) <= 3, `${r.rows.bench} ${r.rows.meter}`);
  assert.ok(r.rows.equalB - r.rows.equalM < 1);
  ok(`every 25th row missing: rows FAIL (${r.rows.bench - r.rows.meter}), levels still PASS`);

  f = stair({ ...clean, offStep: 30, offV: 5e-4 });
  r = bar(f);
  assert.deepEqual([r.verdict, r.rows.verdict, r.levels.verdict, r.levels.off.length], ['FAIL', 'PASS', 'FAIL', 1]);
  assert.ok(Math.abs(mvOf(r.levels.off[0].dev) - 0.5) < 0.06, `${mvOf(r.levels.off[0].dev)}`);
  assert.ok(Math.abs(r.levels.off[0].level - f.level(30 * 10_000).v) < 2e-3);
  ok(`one step 0.5 mV off: levels FAIL naming that step (+${mvOf(r.levels.off[0].dev).toFixed(3)} mV), rows PASS`);

  f = stair({ ...clean, meterOffsetV: 0.039 });
  r = bar(f);
  assert.deepEqual([r.verdict, r.levels.verdict], ['PASS-OFFSET', 'PASS-OFFSET']);
  assert.ok(Math.abs(mvOf(r.levels.offset) + 39) < 0.02 && mvOf(r.levels.max) < 0.06);
  ok(`the meter's own log 39 mV high: PASS-OFFSET with bench − meter ${mvOf(r.levels.offset).toFixed(3)} mV`);

  // The PC 5 s behind the meter, across midnight (the meter starts at 23:55, the bench's file after midnight).
  f = stair({ ...clean, n: 5000, clockMs: -5000, startMs: 86_400_000 - 300_000, lead: 1600 });
  r = bar(f);
  assert.equal(r.verdict, 'PASS', JSON.stringify(r.why));
  assert.ok(Math.abs(r.clock.start - (-5000 + 200.47 + 70)) < 60, `clock ${r.clock.start}`);
  ok(`the PC clock 5 s behind, across midnight: PASS, ${(r.clock.start / 1000).toFixed(3)} s found`);

  f = stair({ ...clean, n: 5200, gap: [2000, 3200] });
  r = bar(f);
  assert.equal(r.verdict, 'PASS', JSON.stringify(r.why));
  assert.equal(r.rows.holes.length, 1);
  assert.ok(Math.abs(r.rows.holes[0].ms - 1200 * 200.47) < 300);
  assert.equal(r.rows.holes[0].reason, 'pause');
  ok(`a 4 min gap in the bench file paused at the panel is left out of the rows (${(r.rows.holes[0].ms / 1000).toFixed(1)} s) and passes`);
  // Finding 7 of review 3: only a pause, a lost link or a stop leaves a gap out.
  for (const [lines, source, why] of [
    [[['disconnect', 'lost=yes; frozen=no; message=The device has been lost.'], ['connect', 'serial=029970603']], KEY, 'lost link'],
    [[['gap', 'reason=fault'], ['resume', 'reason=fault']], KEY, 'lost link'],
    [[['gap', 'reason=stop'], ['resume', 'reason=stop']], KEY, 'stop'],
    [[['stop', 'lines=40'], ['start', 'session=s-2']], 'session', 'stop'],
  ]) {
    r = bar(stair({ ...clean, n: 5200, gap: [2000, 3200], gapLines: lines, gapSource: source }));
    assert.equal(r.verdict, 'PASS', `${lines[0][0]}: ${JSON.stringify(r.why)}`);
    assert.equal(r.rows.holes[0].reason, why);
  }
  for (const [lines, source, name] of [
    [[['gap', 'reason=hold'], ['resume', 'reason=hold']], KEY, 'a HOLD gap (no longer written, D60)'],
    [[['fault', 'code=timeout; fatal=no; command=FETC?; message=no answer'], ['busy', 'command=FETC?; cause=logging started']], KEY, 'a missed answer and busy'],
    [[['panel-pause', 'readings paused for the front panel'], ['panel-resume', 'readings go on']], 'HMC8012:029645241', 'the other meter\'s pause'],
    [[['note', 'nothing'], null], 'session', 'a note'],
  ]) {
    r = bar(stair({ ...clean, n: 5200, gap: [2000, 3200], gapLines: lines, gapSource: source }));
    assert.equal(r.rows.verdict, 'FAIL', name);
    assert.equal(r.rows.unexplained.length, 1, name);
    assert.ok(r.why.some((w) => /no pause, lost link or stop in the events file/.test(w)), `${name}: ${JSON.stringify(r.why)}`);
  }
  r = bar(stair({ ...clean, n: 5200, gap: [2000, 3200] }), { events: undefined });
  assert.equal(r.rows.verdict, 'FAIL');
  assert.ok(r.why.some((w) => /none given: --events/.test(w)));
  // A short hole of 1.5 s (a lost reply's worth of rows not written) with no reason: FAIL, though ±2 rows would hide it.
  r = bar(stair({ ...clean, n: 3300, gap: [2000, 2008], gapLines: [['fault', 'code=timeout; fatal=no'], null] }));
  assert.equal(r.rows.verdict, 'FAIL');
  ok('a gap is left out only for a pause, a lost link or a stop of this meter or the session: a HOLD gap, a missed answer, busy, another meter\'s pause, a note, no events file and a 1.6 s hole with no reason FAIL');

  f = stair({ ...clean, n: 2900 });
  r = bar(f);
  assert.deepEqual([r.verdict, r.levels.verdict], ['FAIL', 'PASS']);
  assert.match(r.why.join(), /D56 asks for at least 10 minutes/);
  assert.equal(bar(f, { minMinutes: 5 }).verdict, 'PASS');
  ok('a run under 10 minutes fails for its length only');

  f = stair({ ...clean, codes: 1 });
  r = bar(f);
  assert.equal(r.verdict, 'NO-STEPS');
  ok('an input that never steps cannot be judged: NO-STEPS');
}

// ---- D56: A + B of two meters on a DAC's P and N outputs -----------------------------------------------------------
{
  /** Meter B on N: −6.064 V − P, its own conversions 77 ms later and its own noise, each code's N up to 1 mV off P's mirror. */
  const sumPair = (o) => {
    seed = 4242;
    const a = stair({ n: 3900 });
    const mismatch = Array.from({ length: 16 }, () => (rnd() - 0.5) * 2e-3);
    const pLevel = a.level;
    const n = 3900;
    const b = benchHead(34_200_000 + 2700 + 77 + 200.47 + 600 * 200.47);
    for (let k = 30; k < n - 30; k++) {
      const t0 = k * 200.47 + 77;
      let acc = 0;
      for (let q = 0; q < 20; q++) {
        const p = pLevel(t0 + (q + 0.5) * 10.02);
        const c = ((p.s % 16) + 16) % 16;
        acc += (-6.064 - p.v + mismatch[c] + (o.driftV ?? 0) * (t0 / (n * 200.47))) / 20;
      }
      b.push(`${fetc(acc + 3e-4 * gauss())};;${tod(34_200_000 + 2700 + t0 + 200.47 + 20 + rnd() * 100)}`);
    }
    return [parseLog(a.bench, 'A'), parseLog(`${b.join('\r\n')}\r\n`, 'B')];
  };
  let [a, b] = sumPair({});
  let r = checkSum(a, b);
  assert.equal(r.verdict, 'PASS', JSON.stringify(r.why));
  assert.ok(Math.abs(r.sum + 6.064) < 2e-3 && mvOf(r.repMax) < 0.3 && Math.abs(mvOf(r.drift)) < 0.1 && r.codes >= 14, JSON.stringify({ sum: r.sum, repMax: r.repMax, drift: r.drift, codes: r.codes }));
  ok(`A + B of two meters: PASS, ${r.sum.toFixed(4)} V, ${r.codes} codes repeating within ${mvOf(r.repMax).toFixed(3)} mV`);

  [a, b] = sumPair({ driftV: 1e-3 });
  r = checkSum(a, b);
  assert.equal(r.verdict, 'FAIL');
  assert.ok(Math.abs(mvOf(r.drift) - 1) < 0.15, `drift ${mvOf(r.drift)}`);
  assert.match(r.why.join(), /A \+ B drifts by/);
  ok(`A + B drifting 1 mV over the run: FAIL (drift ${mvOf(r.drift).toFixed(3)} mV found)`);
}

// ---- the rows paired one by one (informational since D56) ----------------------------------------------------------
assert.equal(timeOfDay('09:30:00:123'), 34_200_123);
assert.equal(timeOfDay('09:30:00:5'), 34_200_005);
assert.equal(timeOfDay('09:30:00.5'), 34_200_500);
assert.equal(timeOfDay('24:00:00:000'), -1);
assert.deepEqual(['-3.066519', '-5.77011950E+00', '5.77011950E+00', '-5.77011949E+00', '4.99999999E-07', '5.00000000E-07', '-5.00000000E-07', '1.23456789E+01', '0', 'Overrange', '9.90000000E+37'].map((x) => scaled(x, 6)),
  [-3066519, -5770120, 5770120, -5770119, 0, 1, -1, 12345679, 0, null, Number.POSITIVE_INFINITY]);
ok('times of day and rounding half away from zero');
{
  seed = 777;
  const f = stair({ n: 3900, clockMs: 2700, dropEvery: 1000, doubleEvery: 1300 });
  const one = parseLog(f.bench, 'bench');
  const two = parseLog(f.meter, 'meter');
  const r0 = checkBar(one, two);
  const r = compare(one, two, { line: r0.line });
  const text = reportText(r);
  assert.ok(r.aligned && r.coarse.byEdges, text);
  // Rows 1000, 2000 and 3000 missed and 1300, 2600 doubled; the doubled ones are found next to their twin.
  assert.equal(r.missed.length, 3, text);
  assert.equal(r.extra.length, 2, text);
  assert.ok(r.extra.every((x) => x.doubled));
  assert.ok(r.equal / r.pairs > 0.97, `${r.equal} of ${r.pairs}`);
  assert.ok(Math.abs(r.driftPpm - 2350) < 30, `${r.driftPpm}`);
  assert.match(text, /D34's old bar: FAIL: 3 row\(s\) of the meter's log are not in the bench's file; 2 row\(s\)/);
  ok(`rows paired one by one on the edges' clock line: 3 missed and 2 doubled found, ${r.equal} of ${r.pairs} values equal`);
}

// ---- the command line ------------------------------------------------------------------------------------------------
{
  const dir = mkdtempSync(path.join(os.tmpdir(), 'bench-compare-'));
  try {
    const file = (name, text) => {
      const f = path.join(dir, name);
      writeFileSync(f, text);
      return f;
    };
    seed = 99;
    let f = stair({ n: 3300 });
    let got = main([file('HMC8012_029970603_1.CSV', f.bench), file('A7.CSV', f.meter)]);
    assert.equal(got.code, 0, got.text);
    assert.match(got.text, /\nPASS: the same rows a second and every step's level within 0\.100 mV over 10 min/);
    assert.match(got.text, /rows paired one by one \(informational/);
    f = stair({ n: 3300, meterOffsetV: 0.039 });
    got = main([file('HMC8012_029970603_2.CSV', f.bench), file('A8.CSV', f.meter)]);
    assert.equal(got.code, 0);
    assert.match(got.text, /\nPASS-OFFSET: .* constant offset of -39\.0\d\d mV/);
    assert.match(got.text, /the display decides/);
    f = stair({ n: 3300, doubleEvery: 20 });
    got = main([file('HMC8012_029970603_3.CSV', f.bench), file('A9.CSV', f.meter), '--list', '5']);
    assert.equal(got.code, 1);
    assert.equal(main([file('HMC8012_029970603_3.CSV', f.bench), file('A9.CSV', f.meter), '--equal-pp', '50', '--min-minutes', '0']).code, 1);
    // --events and --key: a gap paused at the panel passes; without the events file it fails.
    f = stair({ n: 5200, gap: [2000, 3200] });
    const ev = file('bench-events-x.txt', f.events);
    got = main([file('HMC8012_029970603_6.CSV', f.bench), file('A11.CSV', f.meter), '--events', ev, '--key', KEY]);
    assert.ok(got.code === 0 && /gap at .*: pause/.test(got.text), got.text);
    got = main([file('HMC8012_029970603_6.CSV', f.bench), file('A11.CSV', f.meter)]);
    assert.ok(got.code === 1 && /NO EVENTS FILE GIVEN/.test(got.text) && /GAP WITH NO REASON/.test(got.text), got.text);
    f = stair({ n: 3300, codes: 1 });
    got = main([file('HMC8012_029970603_4.CSV', f.bench), file('A10.CSV', f.meter)]);
    assert.equal(got.code, 3, got.text);
    assert.equal(main([file('x.CSV', f.bench)]).code, 2);
    assert.equal(main([file('x.CSV', f.bench), file('y.CSV', f.meter), '--level-mv', 'x']).code, 2);
    assert.equal(main([file('x.CSV', f.bench), file('y.CSV', f.meter), '--nonsense', '1']).code, 2);
    // --pair: two bench files on one PC clock, B's rows 60 ms after A's: the D56 sum of a falling and a rising stair.
    seed = 5;
    const a = stair({ n: 3300, baseV: -5.9 });
    seed = 5;
    const bText = stair({ n: 3300, baseV: -5.9 }).bench.replace(/^(-?\d\.\d+E[+-]\d\d);;(\d\d:\d\d:\d\d:\d\d\d)/gm, (_, v, t) => `${fetc(-6.064 - Number(v))};;${tod(timeOfDay(t) + 60)}`);
    got = main(['--pair', file('HMC8012_029970603_5.CSV', a.bench), file('HMC8012_029645241_1.CSV', bText)]);
    assert.equal(got.code, 0, got.text);
    assert.match(got.text, /PASS: A \+ B within 2\.000 mV of -6\.064000 V/);
    assert.match(got.text, /median 6\d\.\d ms, .* B is 6\d\.\d ms after A/);
    const pr = pairTimes(parseLog(a.bench, 'a'), parseLog(bText, 'b'));
    assert.ok(Math.abs(pr.signedMedian - 60) < 3);
    ok('the command line: 0 for PASS and PASS-OFFSET, 1 for FAIL, 2 for a wrong call, 3 for NO-STEPS; --pair gives A + B and the 60 ms between two meters');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

console.log('selftest passed');
