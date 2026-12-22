import test from 'node:test';
import assert from 'node:assert/strict';

import { DEVICES } from '../devices';
import {
  checkRules, ColorRuleSet, newRuleSpans, readRules, RULE_STALL_MS, ruleError, ruleFromPreset, SUGGESTIONS, themeColour, writeRules,
  type ColorRule, type SpanInput,
} from './colorRules';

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

/** Per character: [style, fg colour, bg colour] ('' for the device's). */
function expand(set: ColorRuleSet, text: string, out: ReturnType<typeof newRuleSpans>): [number, string, string][] {
  const chars: [number, string, string][] = [];
  let at = 0;
  for (let i = 0; i < out.spans; i++) {
    assert.equal(out.spanStart[i], at, 'spans are contiguous');
    assert.ok(out.spanEnd[i] > out.spanStart[i], 'no empty span');
    for (let p = out.spanStart[i]; p < out.spanEnd[i]; p++) chars.push([out.spanStyle[i], out.fg[i] ? set.colours[out.fg[i] - 1] : '', out.bg[i] ? set.colours[out.bg[i] - 1] : '']);
    at = out.spanEnd[i];
  }
  assert.equal(at, text.length, 'spans cover the text');
  return chars;
}

/** The brute-force answer: for each character, the first rule (in list order) that colours it, per target. */
function reference(rules: ColorRule[], text: string, styles: number[]): [number, string, string][] {
  const own: [string, string][] = styles.map(() => ['', '']);
  for (let r = rules.length - 1; r >= 0; r--) {
    const ru = rules[r];
    if (!ru.on) continue;
    const src = ru.regex ? ru.text : ru.text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
    const re = new RegExp(src, ru.caseSensitive ? 'g' : 'gi');
    const t = ru.target === 'bg' ? 1 : 0;
    if (ru.scope === 'line') {
      if (new RegExp(src, ru.caseSensitive ? '' : 'i').test(text)) for (const o of own) o[t] = ru.colour;
      continue;
    }
    for (const m of text.matchAll(re)) for (let p = m.index!; p < m.index! + m[0].length; p++) own[p][t] = ru.colour;
  }
  return styles.map((s, i) => [s, own[i][0], own[i][1]]);
}

test('colour rules: priority, scope, target and ANSI runs against brute force', () => {
  const r = rng(3);
  const words = ['ERROR', 'error', 'warn', 'ok', 'T1', '31.25', 'C', 'not ready', 'pass', 'x', ' ', ',', 'fail', 'OKAY'];
  const pool: Omit<ColorRule, 'id'>[] = [
    ...SUGGESTIONS.map((s) => ({ ...s, on: true })),
    { text: 'ok', regex: false, caseSensitive: false, scope: 'match', target: 'bg', colour: '#4794c0', on: true },
    { text: '\\d+(?:\\.\\d+)?', regex: true, caseSensitive: true, scope: 'match', target: 'fg', colour: '#7c3aed', on: true },
    { text: 'not ready', regex: false, caseSensitive: true, scope: 'line', target: 'bg', colour: '#facc15', on: true },
    { text: 'T1', regex: false, caseSensitive: true, scope: 'match', target: 'fg', colour: '#0f766e', on: false },
    { text: 'a*', regex: true, caseSensitive: true, scope: 'match', target: 'fg', colour: '#64748b', on: true },
  ];
  const out = newRuleSpans();
  for (let k = 0; k < 400; k++) {
    const rules = pool.filter(() => r() < 0.6).sort(() => r() - 0.5).map((p, i) => ({ ...p, id: `c${i}` }));
    // A clock that stands still: on a busy computer one search can take over RULE_STALL_MS, which turns its rule off.
    const set = new ColorRuleSet(rules, 'light', () => 0);
    for (let j = 0; j < 10; j++) {
      let text = '';
      const n = Math.floor(r() * 12);
      for (let i = 0; i < n; i++) text += words[Math.floor(r() * words.length)] + (r() < 0.5 ? ' ' : '');
      // random ANSI runs over the text
      const runs: [number, number, number][] = [];
      let at = 0;
      while (at < text.length) {
        const e = Math.min(text.length, at + 1 + Math.floor(r() * 10));
        runs.push([at, e, Math.floor(r() * 4)]);
        at = e;
      }
      const styles: number[] = [];
      for (const [s, e, st] of runs) for (let p = s; p < e; p++) styles.push(st);
      set.apply(text, spansOf(runs), out);
      assert.deepEqual(expand(set, text, out), reference(rules, text, styles), `${JSON.stringify(text)} with ${rules.map((x) => x.text).join(' | ')}`);
      // a line with no runs is one default span
      set.apply(text, spansOf([]), out);
      assert.deepEqual(expand(set, text, out), reference(rules, text, styles.map(() => 0)));
    }
  }
});

test('colour rules: lists, presets, themes, errors', () => {
  assert.ok(ruleError({ text: '(', regex: true, caseSensitive: true }));
  assert.equal(ruleError({ text: '(', regex: false, caseSensitive: true }), null);
  const set = new ColorRuleSet([rule({ id: 'a', text: '(', regex: true }), rule({ id: 'b', text: 'x' })]);
  assert.ok(set.errors.has('a'));
  assert.equal(set.size, 1);
  const list: ColorRule[] = [];
  for (const d of DEVICES) for (const p of d.colourRules) list.push(ruleFromPreset(p, list));
  assert.ok(list.length >= 3);
  for (const x of list) assert.equal(ruleError(x), null, x.text);
  assert.deepEqual(readRules(writeRules(list)), list);
  assert.deepEqual(checkRules([{ id: 'a', text: 'x', colour: 'red' }, { id: 'b', text: '', colour: '#000000' }, { id: 'c', text: 'y', colour: '#ABCDEF', scope: 'odd' }, { id: 'c', text: 'z', colour: '#000000' }]), [
    { id: 'c', text: 'y', regex: false, caseSensitive: true, scope: 'line', target: 'fg', colour: '#abcdef', on: true },
  ]);
  assert.deepEqual(readRules('{'), []);
  assert.equal(themeColour('#bb8100', 'dark'), '#e69f00');
  assert.equal(themeColour('#bb8100', 'hc'), '#e69f00');
  assert.equal(themeColour('#dc2626', 'dark'), '#dc2626');
  // the theme's colour is what the set draws
  const dark = new ColorRuleSet([rule({ colour: '#009e73' }), rule({ id: 's', text: 'y', colour: '#000000' })], 'hc');
  assert.deepEqual(dark.colours, ['#29ae8a', '#ffffff']);
});

test('colour rules: a rule that stalls is turned off', () => {
  let t = 0;
  const set = new ColorRuleSet([rule({ id: 'slow', text: 'x' }), rule({ id: 'fast', text: 'y' })], 'light', () => (t += RULE_STALL_MS + 1));
  const out = newRuleSpans();
  set.apply('xy', spansOf([[0, 2, 0]]), out);
  assert.ok(set.paused.has('slow') && set.paused.has('fast'));
  set.apply('xy', spansOf([[0, 2, 0]]), out);
  assert.equal(out.hit, false);
});

test('colour rules: 60 rows a frame stay under 1 ms', () => {
  const rules: ColorRule[] = [
    ...SUGGESTIONS.map((s, i) => ({ ...s, id: `s${i}`, on: true })),
    rule({ id: 'nr', text: 'not ready', scope: 'line', target: 'bg', colour: '#facc15' }),
    rule({ id: 'num', text: '-?\\d+(?:\\.\\d+)?', regex: true, colour: '#7c3aed' }),
    rule({ id: 'temp', text: 'T1 (?<temp>-?\\d+(?:\\.\\d+)?) C', regex: true, colour: '#0f766e', target: 'bg' }),
  ];
  const set = new ColorRuleSet(rules);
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
        set.apply(lines[j], input[j], out);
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
