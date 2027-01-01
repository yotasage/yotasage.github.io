// The time limit of the serial monitor's colour rules, run by `npm run test:timing` on a quiet PC and never by
// `npm test` or CI (T2, docs/testing/guide.md): six rules over the 60 rows of a frame stay under 1 ms (median and p95
// of 400 frames, the best of three rounds). What the rules colour, and when a slow rule is turned off (on scripted
// clocks), is in colorRules.test.ts.
import test from 'node:test';
import assert from 'node:assert/strict';

import { PatternRunning } from '../../logging/worker/lineTrial';
import { ColorRuleSet, newRuleSpans, SUGGESTIONS, type ColorRule, type SpanInput } from './colorRules';

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rule = (over: Partial<ColorRule>): ColorRule => ({
  id: 'r', text: 'x', regex: false, caseSensitive: true, scope: 'match', target: 'fg', colour: '#dc2626', on: true, ...over,
});

function spansOf(runs: [number, number, number][]): SpanInput {
  return {
    spans: runs.length,
    spanStart: Uint16Array.from(runs.map((r) => r[0])),
    spanEnd: Uint16Array.from(runs.map((r) => r[1])),
    spanStyle: Uint16Array.from(runs.map((r) => r[2])),
  };
}

test('colour rules: 60 rows a frame stay under 1 ms', () => {
  const rules: ColorRule[] = [
    ...SUGGESTIONS.map((s, i) => ({ ...s, id: `s${i}`, on: true })),
    rule({ id: 'nr', text: 'not ready', scope: 'line', target: 'bg', colour: '#facc15' }),
    rule({ id: 'num', text: '-?\\d+(?:\\.\\d+)?', regex: true, colour: '#7c3aed' }),
    rule({ id: 'temp', text: 'T1 (?<temp>-?\\d+(?:\\.\\d+)?) C', regex: true, colour: '#0f766e', target: 'bg' }),
  ];
  const set = new ColorRuleSet(rules);
  // (BL858: two of the six are searched in a worker, whose work is timed here with the page's)
  const worker = new PatternRunning({ kind: 'patterns', list: set.patterns(), judge: true });
  const r = rng(5);
  const lines: string[] = [];
  for (let i = 0; i < 600; i++) {
    const k = r();
    lines.push(
      k < 0.7
        ? `Internal, 25000000 samples/s, sine ${(1000 + i).toFixed(3)} Hz (25000 samples), clock locked, T1 ${(31 + r()).toFixed(2)} C`
        : k < 0.8
          ? '[  OK  ] Started network service; warn: retrying in 5 s, error count 0, pass 3 of 4'
          : k < 0.9
            ? 'T1 not ready'
            : 'x'.repeat(Math.floor(r() * 200)),
    );
  }
  const input = lines.map((t) => spansOf(t.length ? [[0, Math.min(10, t.length), 1], ...(t.length > 10 ? [[10, t.length, 0] as [number, number, number]] : [])] : []));
  const out = newRuleSpans();
  // D266: a round's p95 is the machine's load as much as the code's; the code is slow only if every round is (up to
  // three rounds of 400 frames, the best taken), so a regression still fails while one busy moment does not.
  let median = Infinity, p95 = Infinity;
  for (let round = 0; round < 3 && !(median < 1 && p95 < 1); round++) {
    const frames: number[] = [];
    for (let f = 0; f < 400; f++) {
      const t0 = performance.now();
      for (let i = 0; i < 60; i++) {
        const j = (f * 61 + i) % lines.length;
        set.apply(lines[j], input[j], out, worker.marks(lines[j]));
      }
      frames.push(performance.now() - t0);
    }
    frames.sort((a, b) => a - b);
    median = Math.min(median, frames[frames.length >> 1]);
    p95 = Math.min(p95, frames[Math.floor(frames.length * 0.95)]);
  }
  console.log(`colour rules, 6 rules, 60 rows: median ${(median * 1000).toFixed(0)} µs, p95 ${(p95 * 1000).toFixed(0)} µs a frame (best round)`);
  assert.ok(median < 1, `median ${median} ms`);
  assert.ok(p95 < 1, `p95 ${p95} ms`);
});
