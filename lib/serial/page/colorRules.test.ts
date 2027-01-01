import test from 'node:test';
import assert from 'node:assert/strict';

import { cannotRunAway } from '../../logging/patternCost';
import { PatternRunning } from '../../logging/worker/lineTrial';
import { DEVICES } from '../devices';
import {
  checkRules, ColorRuleSet, newRuleSpans, readRules, ruleError, ruleFromPreset, SUGGESTIONS, themeColour, writeRules,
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
    const set = new ColorRuleSet(rules);
    // the rules the page does not search itself, as the worker does (BL858)
    const list = set.patterns(), worker = new PatternRunning({ kind: 'patterns', list });
    assert.deepEqual(list.map((p) => p?.source ?? ''), rules.filter((x) => x.on).map((x) => (x.regex && /[+*]/.test(x.text) ? x.text : '')).slice(0, list.length));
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
      const marks = worker.marks(text);
      set.apply(text, spansOf(runs), out, marks);
      assert.deepEqual(expand(set, text, out), reference(rules, text, styles), `${JSON.stringify(text)} with ${rules.map((x) => x.text).join(' | ')}`);
      // a line with no runs is one default span
      set.apply(text, spansOf([]), out, marks);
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
  // the examples' rules and hidden lines, and the suggestions, need no worker (BL858)
  for (const p of [...list.map((x) => x.text), ...SUGGESTIONS.map((x) => x.text), ...DEVICES.flatMap((d) => d.viewExclude)]) assert.equal(cannotRunAway(p), true, p);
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

const one = spansOf([]);

test('colour rules (BL858): patterns that could run away go to the worker, by the rules\u2019 places; plain text and the rest stay', () => {
  const set = new ColorRuleSet([
    rule({ id: 'a', text: '(a+)+$' }), rule({ id: 'b', text: '(a+)+$', regex: true, scope: 'line' }), rule({ id: 'off', text: 'x+', regex: true, on: false }),
    rule({ id: 'c', text: 'ERR|WARN', regex: true }), rule({ id: 'd', text: '\\d+', regex: true, caseSensitive: false }),
  ]);
  assert.deepEqual(set.patterns(), [null, { source: '(a+)+$', flags: 'g', whole: true }, null, { source: '\\d+', flags: 'gi', whole: false }]);
  assert.deepEqual(new ColorRuleSet([rule({ text: '(a+)+$' }), rule({ id: 's', text: 'WARN', regex: true })]).patterns(), [], 'nothing for the worker');
  const out = newRuleSpans();
  // without the worker's answer its rules colour nothing, the page's own do
  set.apply('ERR aa 12', one, out);
  assert.deepEqual(expand(set, 'ERR aa 12', out).map((x) => x[1] !== ''), [true, true, true, false, false, false, false, false, false]);
  set.apply('ERR aa 12', one, out, [3, 7, 9]);
  assert.deepEqual(expand(set, 'ERR aa 12', out).map((x) => x[1] !== ''), [true, true, true, false, false, false, false, true, true]);
});

test('colour rules (BL858): an open line that grew is coloured with what was found a moment ago until its own answer comes', () => {
  const set = new ColorRuleSet([rule({ id: 'l', text: 'e+', regex: true, scope: 'line' }), rule({ id: 'm', text: '\\d+', regex: true, target: 'bg' })]);
  const out = newRuleSpans();
  const marks = [0, 0, 4, 1, 2, 4];
  set.apply('ee12345', one, out, marks);
  assert.deepEqual(expand(set, 'ee12345', out).map((x) => x[1] !== ''), Array(7).fill(true), 'the whole line, as long as it is now');
  assert.deepEqual(expand(set, 'ee12345', out).map((x) => x[2] !== ''), [false, false, true, true, false, false, false]);
  set.apply('ee1', one, out, marks);
  assert.deepEqual(expand(set, 'ee1', out).map((x) => x[2] !== ''), [false, false, true]);
  set.apply('e', one, out, marks);
  assert.deepEqual(expand(set, 'e', out).map((x) => x[2] !== ''), [false]);
});

test('colour rules (BL668): a rule turned off is told once, with its id and time, and searches again when resumed', () => {
  const set = new ColorRuleSet([rule({ id: 'plain', text: 'y' }), rule({ id: 'r', text: 'x+', regex: true }), rule({ id: 'other', text: 'z+', regex: true })]);
  const told: [string, number][] = [];
  set.onPause = (id, ms) => void told.push([id, ms]);
  assert.equal(set.resume('r'), false, 'a rule that is on has nothing to resume');
  set.pause(1, 251);
  set.pause(1, 300);
  set.pause(7, 300);
  assert.deepEqual(told, [['r', 251]], 'told once');
  assert.deepEqual([...set.paused], [['r', 251]]);
  assert.deepEqual(set.patterns().map((p) => p?.source), [undefined, undefined, 'z+'], 'not searched any more, the other goes on in its place');
  const out = newRuleSpans();
  assert.equal(expand(set, 'y', set.apply('y', one, out))[0][1], '#dc2626');
  assert.equal(set.resume('r'), true);
  assert.equal(set.resume('r'), false);
  assert.equal(set.patterns()[1]?.source, 'x+');
  set.pause(1, 30);
  assert.deepEqual(told, [['r', 251], ['r', 30]]);
});

// How long 60 rows a frame take (under 1 ms) is in colorRules.timing.test.ts (`npm run test:timing`; T2); when a slow
// pattern is given up, on a scripted clock, in lib/logging/worker/patternMarks.test.ts.
