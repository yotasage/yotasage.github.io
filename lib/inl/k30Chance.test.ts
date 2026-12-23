// K30, BL714: the pair's clock fit judges a match against chance (pairChance.ts): logs that share nothing are not
// matched, logs of one staircase still are. scripts/harness/inl/study-k30-pairs.mjs has the same over more pairs.
import assert from 'node:assert/strict';
import test from 'node:test';
import { clockOff, K30_IV, madePair, meterLog, RELATED, schedule, UNRELATED, type Family } from './k30PairFixture';
import { matchEvidenceJob } from './pairChance';
import { fitClock } from './pairs';
import { edgeList, refine } from './pairVote';

const matched = (family: Family, n: number) => {
  let any = 0;
  let placed = 0;
  for (let q = 1; q <= n; q++) {
    const p = madePair(family, q);
    const f = fitClock(p.a, p.b);
    if (f.method !== 'edges') continue;
    assert.ok(f.chance?.pass, `${family} ${q}: used without its evidence`);
    any++;
    if (p.truth && clockOff(p, f.clock) <= 2.5) placed++;
  }
  return { any, placed };
};

test('BL714: logs that share nothing are not matched, at 5 to 20 readings a code (before: 47 to 100 %)', () => {
  for (const family of UNRELATED) {
    const { any } = matched(family, 60);
    assert.ok(any <= 3, `${family}: ${any} of 60 matched`);
  }
});

test('BL714: two logs of one staircase are matched and placed as before', () => {
  for (const [family, least] of [['whole', 59], ['few-edges', 59], ['long-dwell', 57], ['uneven', 54], ['range', 58], ['setup', 48]] as const) {
    assert.ok(RELATED.includes(family));
    const { placed } = matched(family, 60);
    assert.ok(placed >= least, `${family}: ${placed} of 60 placed`);
  }
});

const both = (phase: number, dwell: number, codes = 32) => {
  const sc = schedule({ codes, dwell, runs: 3, shape: 'saw', seed: 4 });
  const m = { aheadMs: 7000, ppm: 0, sign: 1 as const, from: 0, to: sc.end + 5 };
  const [x, y] = [meterLog(sc, { ...m, aheadMs: 0, phase: 0 }, 1), meterLog(sc, { ...m, phase }, 2)];
  return { x, y, a: edgeList(x.steps), b: edgeList(y.steps) };
};
const say = (p: ReturnType<typeof both>, aheadMs: number) => {
  const { cand, mt } = refine(p.a, p.b, aheadMs, 0, 5 * K30_IV, K30_IV);
  const span = (v: { tMs: ArrayLike<number>; n: number }) => [[v.tMs[0], v.tMs[v.n - 1]] as const];
  const job = matchEvidenceJob(p.a, span(p.x.view), p.b, span(p.y.view), mt, cand.relation, K30_IV, 0, 10);
  let r = job.next();
  while (!r.done) r = job.next();
  return r.value;
};

test('BL714: the evidence grows with the dwell, and falls when resets meet ordinary steps', () => {
  const [short, long] = [say(both(0.3, 8), 7000), say(both(0.3, 60), 7000)];
  assert.ok(short.pass && long.pass);
  // The same 94 edges say ln(60/8) more each at 60 readings a code.
  assert.ok(Math.abs((long.ln - short.ln) / long.met - Math.log(60 / 8)) < 0.15, `${long.ln} ${short.ln}`);
  const off = say(both(0.3, 60), 67_000);
  assert.ok(off.ln < long.ln - 15 && off.cls < 0, `a code off: ${off.ln} (${off.cls}) against ${long.ln} (${long.cls})`);
});
