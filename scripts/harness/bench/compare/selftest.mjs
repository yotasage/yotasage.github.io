// The comparison checked against pairs of files made here, where what differs is known. node selftest.mjs
// Nothing is read but the temporary files this script writes (and removes).

import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { compare, main, pairTimes, parseLog, reportText, scaled, timeOfDay } from './compare.mjs';

let seed = 12345;
const rnd = () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
};
const p2 = (n) => String(n).padStart(2, '0');
/** ms after midnight → `hh:mm:ss:mmm`, wrapping at midnight as the instruments do. */
const tod = (ms) => {
  const t = ((Math.round(ms) % 86_400_000) + 86_400_000) % 86_400_000;
  return `${p2(Math.floor(t / 3_600_000))}:${p2(Math.floor(t / 60_000) % 60)}:${p2(Math.floor(t / 1000) % 60)}:${String(t % 1000).padStart(3, '0')}`;
};

/** A reading as nine significant digits: mantissa `m` (9 digits) × 10^-8 V, negative when `neg`. */
const fetcText = (m, neg) => `${neg ? '-' : ''}${String(m)[0]}.${String(m).slice(1)}E+00`;
/** What the meter writes for it: 6 decimals, half away from zero. In whole numbers, worked out another way than compare.mjs does. */
const micro = (m) => Math.floor((m + 50) / 100);
const meterText = (u, neg) => `${neg ? '-' : ''}${Math.floor(u / 1_000_000)}.${String(u % 1_000_000).padStart(6, '0')}`;

/**
 * A known pair. The meter logs `n` readings `periodMs` apart from `startMs` (its own clock); the readings hold for
 * 1 to 40 rows (flat stretches). The bench has the same readings stamped by a PC clock `offsetMs` ahead that gains
 * `ppm`, each stamp 0 to `jitterMs` late; it starts `lead` rows later and ends `tail` rows earlier. `removed`,
 * `doubled`, `lastDigit` and `wrong` are row numbers of the meter's log.
 */
function make(o) {
  const { n, periodMs, startMs, offsetMs, ppm, jitterMs, lead, tail } = o;
  const removed = new Set(o.removed ?? []);
  const doubled = new Set(o.doubled ?? []);
  const lastDigit = new Set(o.lastDigit ?? []);
  const wrong = new Set(o.wrong ?? []);
  const meter = ['"Rohde&Schwarz HMC8012 -Log-File"', '"Date:"; 2026-12-15', `"Start Time:"; ${tod(startMs).slice(0, 8)}`, '"Stop Time:"; 00:00:00', '', '"Measurement Settings:"', '#ADC Rate;Slow',
    '#AC Filter;------', '#Input Imp.;10M', '', '"Logging Settings:"', '#Mode;Unlimited', '#Logging Interval[s];0.000', '', `"Actual Count:";${n}        ;`, '', '"DCV[V];Flag;Timestamp";'];
  // The bench's header has the date of its own first row: the next day when it starts after midnight.
  const bench = ['"Rohde&Schwarz HMC8012 -Log-File"', `"Date:"; ${startMs + offsetMs + lead * periodMs >= 86_400_000 ? '2026-12-16' : '2026-12-15'}`, `"Start Time:"; ${tod(startMs + offsetMs + lead * periodMs).slice(0, 8)}`, '', '"Measurement Settings:"', '#ADC Rate;Slow', '#Function;DCV',
    '#Range[V];40', '#Serial No.;029970603', '', '"Logging Settings:"', '#Logged By;Instrument control, FETC? polled, PC clock', '', '"DCV[V];Flag;Timestamp";'];
  const times = { missed: [], extra: [] };
  let m = 577011919;
  let hold = 0;
  let neg = true;
  for (let k = 0; k < n; k++) {
    if (hold === 0 || o.neverFlat) {
      // A new reading; now and then one that ends in exactly half a last digit (…50), the case rounding half away is about.
      m = 300000000 + Math.floor(rnd() * 400000000);
      if (rnd() < 0.2) m = m - (m % 100) + 50;
      neg = rnd() < 0.7;
      hold = 1 + Math.floor(rnd() * 40);
    }
    hold--;
    const t = startMs + k * periodMs;
    const u = micro(m) + (lastDigit.has(k) ? 1 : 0) + (wrong.has(k) ? 25 : 0);
    meter.push(`${meterText(u, neg)};;${tod(t)}`);
    if (k < lead || k >= n - tail) continue;
    const pc = t + offsetMs + (k * periodMs * ppm) / 1e6 + rnd() * jitterMs;
    if (removed.has(k)) {
      times.missed.push(tod(t));
      continue;
    }
    bench.push(`${fetcText(m, neg)};;${tod(pc)}`);
    if (doubled.has(k)) {
      bench.push(`${fetcText(m, neg)};;${tod(pc + 0.45 * periodMs)}`);
      times.extra.push(tod(pc + 0.45 * periodMs));
    }
  }
  return { meter: `${meter.join('\r\n')}\r\n`, bench: `${bench.join('\r\n')}\r\n`, times };
}

const asTod = (t) => tod(t % 86_400_000);
const ok = (name) => console.log(`ok  ${name}`);

// ---- the pieces -----------------------------------------------------------------------------------------------------
assert.equal(timeOfDay('09:30:00:123'), 34_200_123);
assert.equal(timeOfDay('09:30:00:5'), 34_200_005);
assert.equal(timeOfDay('09:30:00.5'), 34_200_500);
assert.equal(timeOfDay('9:30:00'), 34_200_000);
assert.equal(timeOfDay('24:00:00:000'), -1);
assert.deepEqual(['-3.066519', '-5.77011950E+00', '5.77011950E+00', '-5.77011949E+00', '4.00000000E-06', '4.99999999E-07', '5.00000000E-07', '-5.00000000E-07', '1.23456789E+01', '0', 'Overrange', '9.90000000E+37'].map((x) => scaled(x, 6)),
  [-3066519, -5770120, 5770120, -5770119, 4, 0, 1, -1, 12345679, 0, null, Number.POSITIVE_INFINITY]);
ok('times of day and rounding half away from zero');

// ---- a pair with known faults ---------------------------------------------------------------------------------------
{
  const spec = { n: 4200, periodMs: 200, startMs: 34_200_000, offsetMs: 2700, ppm: 40, jitterMs: 30, lead: 100, tail: 75, removed: [500, 1777, 3001], doubled: [900, 2500], lastDigit: [300, 301, 1200, 1900, 2600, 3300, 4000], wrong: [2222] };
  const files = make(spec);
  const r = compare(parseLog(files.bench, 'bench'), parseLog(files.meter, 'meter'));
  const text = reportText(r);
  assert.ok(r.aligned, text);
  assert.equal(r.decimals, 6);
  assert.equal(r.periodMs, 200);
  assert.deepEqual(r.missed.map((x) => asTod(x.t)), files.times.missed, 'exactly the removed rows, at their times on the meter\'s clock');
  assert.deepEqual(r.extra.map((x) => asTod(x.row.t)), files.times.extra, 'exactly the doubled rows, at their times on the PC clock');
  assert.ok(r.extra.every((x) => x.doubled));
  assert.equal(r.lastDigit, 7);
  assert.equal(r.different.length, 1);
  assert.equal(asTod(r.different[0].meter.t), tod(spec.startMs + 2222 * 200));
  const inSpan = spec.n - spec.lead - spec.tail;
  assert.equal(r.meterInSpan, inSpan);
  assert.equal(r.benchInSpan, inSpan - 3 + 2);
  assert.equal(r.pairs, inSpan - 3);
  assert.equal(r.equal, inSpan - 3 - 7 - 1);
  assert.equal(r.edge, 0);
  // The stamps are 0 to 30 ms late: the fitted offset sits 15 ms above the clock's.
  assert.ok(Math.abs(r.offsetStartMs - (2700 + 15 + (spec.lead * 200 * 40) / 1e6)) < 3, `offset at the start ${r.offsetStartMs}`);
  assert.ok(Math.abs(r.driftPpm - 40) < 3, `drift ${r.driftPpm} ppm`);
  assert.ok(Math.abs(r.offsetEndMs - r.offsetStartMs - (inSpan * 200 * 40) / 1e6) < 3);
  assert.ok(r.jitter.median > 5 && r.jitter.median < 10 && r.jitter.p95 > 12 && r.jitter.p95 <= 15.5 && r.jitter.max <= 16.5, JSON.stringify(r.jitter));
  assert.equal(r.verdict, 'FAIL');
  assert.match(text, /FAIL: 3 row\(s\) of the meter's log are not in the bench's file; 2 row\(s\) of the bench's file are not in the meter's log/);
  ok(`known faults found: 3 missed, 2 doubled, 7 one last digit apart, 1 different, offset ${(r.offsetStartMs / 1000).toFixed(3)} s, drift ${r.driftPpm.toFixed(1)} ppm, jitter p95 ${r.jitter.p95.toFixed(1)} ms`);
}

// ---- clean pairs: PASS, the rounding class, too short, across midnight, a clock the wrong way ----------------------------
{
  const clean = { n: 3300, periodMs: 200, startMs: 34_200_000, offsetMs: -4321, ppm: -25, jitterMs: 45, lead: 40, tail: 60 };
  let f = make(clean);
  let r = compare(parseLog(f.bench, 'bench'), parseLog(f.meter, 'meter'));
  assert.deepEqual([r.verdict, r.missed.length, r.extra.length, r.lastDigit, r.different.length, r.pairs, r.equal], ['PASS', 0, 0, 0, 0, 3200, 3200], reportText(r));
  assert.ok(Math.abs(r.driftPpm + 25) < 3 && Math.abs(r.offsetStartMs + 4321 - 22.5) < 4);
  assert.match(reportText(r), /^PASS: 3200 rows in both over 10 min 39\.8 s, all 3200 values equal to 6 decimals$/m);
  ok('a clean pair of 10 min 40 s passes, the PC clock 4.3 s behind and losing 25 ppm');

  f = make({ ...clean, lastDigit: [1000, 2000] });
  r = compare(parseLog(f.bench, 'bench'), parseLog(f.meter, 'meter'));
  assert.deepEqual([r.verdict, r.lastDigit, r.equal], ['PASS-ROUNDING', 2, 3198]);
  ok('two values one last digit apart are their own class, not a failure and not hidden');

  f = make({ ...clean, n: 2000 });
  r = compare(parseLog(f.bench, 'bench'), parseLog(f.meter, 'meter'));
  assert.equal(r.verdict, 'FAIL');
  assert.match(r.why.join(), /D34 asks for at least 10 minutes/);
  assert.equal(compare(parseLog(f.bench, 'bench'), parseLog(f.meter, 'meter'), { minMinutes: 5 }).verdict, 'PASS');
  ok('a run under 10 minutes fails for its length only');

  // MED (100 ms), across midnight: the meter starts at 23:59:57, the bench's file after midnight with the next day's date.
  f = make({ ...clean, periodMs: 100, n: 7000, startMs: 86_400_000 - 3000, offsetMs: 5200, jitterMs: 25, removed: [4000] });
  r = compare(parseLog(f.bench, 'bench'), parseLog(f.meter, 'meter'));
  assert.deepEqual([r.missed.length, r.extra.length, r.different.length, r.pairs], [1, 0, 0, 6899], reportText(r));
  assert.equal(asTod(r.missed[0].t), tod(86_400_000 - 3000 + 4000 * 100));
  ok('across midnight at 100 ms a row: the one removed row is found');

  // A clock further off than the window is said, not guessed.
  f = make({ ...clean, offsetMs: 95_000 });
  r = compare(parseLog(f.bench, 'bench'), parseLog(f.meter, 'meter'));
  assert.deepEqual([r.aligned, r.verdict], [false, 'FAIL']);
  assert.match(r.reason, /try --window/);
  r = compare(parseLog(f.bench, 'bench'), parseLog(f.meter, 'meter'), { windowMs: 120_000 });
  assert.deepEqual([r.verdict, r.pairs], ['PASS', 3200]);
  ok('clocks 95 s apart: not aligned within 30 s, aligned and passing with --window 120');

  // A removed row inside a long flat stretch is still found by its time.
  seed = 777;
  f = make({ ...clean, removed: [1500, 1501], doubled: [2100] });
  r = compare(parseLog(f.bench, 'bench'), parseLog(f.meter, 'meter'));
  assert.deepEqual([r.missed.map((x) => asTod(x.t)), r.extra.map((x) => asTod(x.row.t))], [f.times.missed, f.times.extra], reportText(r));
  ok('two rows removed in a row and one doubled, among flat stretches');
}

// ---- the command line, and two meters -------------------------------------------------------------------------------
{
  const dir = mkdtempSync(path.join(os.tmpdir(), 'bench-compare-'));
  try {
    const one = make({ n: 3300, periodMs: 200, startMs: 50_000_000, offsetMs: 1500, ppm: 10, jitterMs: 20, lead: 10, tail: 10 });
    const bad = make({ n: 3300, periodMs: 200, startMs: 50_000_000, offsetMs: 1500, ppm: 10, jitterMs: 20, lead: 10, tail: 10, removed: [70] });
    const file = (name, text) => {
      const f = path.join(dir, name);
      writeFileSync(f, text);
      return f;
    };
    const b1 = file('HMC8012_029970603_1.CSV', one.bench);
    const m1 = file('A7.CSV', one.meter);
    const b2 = file('HMC8012_029970603_2.CSV', bad.bench);
    let got = main([b1, m1]);
    assert.equal(got.code, 0);
    assert.match(got.text, /\nPASS: 3280 rows in both/);
    got = main([b2, file('A8.CSV', bad.meter), '--list', '5']);
    assert.equal(got.code, 1);
    assert.match(got.text, /missed {2}meter 13:53:34\.000/);
    assert.equal(main([b1]).code, 2);
    // Two meters on one PC clock: B's rows 60 ms after A's, each stamp 0 to 20 ms late.
    const a = make({ n: 3000, periodMs: 200, startMs: 50_000_000, offsetMs: 0, ppm: 0, jitterMs: 20, lead: 0, tail: 0 });
    const b = make({ n: 2900, periodMs: 200, startMs: 50_000_060, offsetMs: 0, ppm: 0, jitterMs: 20, lead: 0, tail: 0 });
    const pa = file('HMC8012_029645241_1.CSV', a.bench);
    const pb = file('HMC8012_029970603_3.CSV', b.bench);
    const pr = pairTimes(parseLog(a.bench, 'a'), parseLog(b.bench, 'b'));
    assert.ok(pr.n >= 2899 && pr.n <= 2900 && Math.abs(pr.signedMedian - 60) < 3 && pr.median > 55 && pr.median < 65 && pr.max <= 81 && pr.p95 <= 80 && pr.p95 >= 68, JSON.stringify(pr));
    got = main(['--pair', pa, pb]);
    assert.equal(got.code, 0);
    assert.match(got.text, /median 6\d\.\d ms, p95 7\d\.\d ms, max (7\d|80)\.\d ms; B is 6\d\.\d ms after A/);
    ok('the command line: exit 0 with PASS, exit 1 with the missed row listed, exit 2 for a wrong call; --pair gives the 60 ms between two meters');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

console.log('selftest passed');
