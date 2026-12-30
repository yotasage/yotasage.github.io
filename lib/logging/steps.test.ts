import test from 'node:test';
import assert from 'node:assert/strict';

import { capturesError, createCapture } from './capture';
import './mods';
import { checkMods, checkSteps, MAX_COMPILED, SEPARATORS, stepsWords, type ReadAs, type Step, type StepCapture } from './steps';
import { compilePattern, compileSteps } from './stepsCompile';
import { runSteps } from './stepsRun';

const LAB = 'Internal, 25000000 samples/s, sine 1000.000 Hz (25000 samples), clock locked, T1 31.25 C';
const cap = (steps: Step[], name = 'v', extra: Partial<StepCapture> = {}): StepCapture => ({ steps, name, ...extra });

/** The compiled regex's value and its start, as the worker's RegexCapture would find it. */
function viaRegex(c: StepCapture, line: string): [string | null, number] {
  const m = new RegExp(compilePattern(c), 'd').exec(line) as (RegExpExecArray & { indices: { groups: Record<string, [number, number] | undefined> } }) | null;
  if (m === null || m.groups?.[c.name] === undefined) return [null, -1];
  return [m.groups[c.name] as string, (m.indices.groups[c.name] as [number, number])[0]];
}

function viaSteps(c: StepCapture, line: string): [string | null, number] {
  const r = runSteps(c, line);
  return [r.value, r.start];
}

const value = (steps: Step[], line: string): string | null => {
  const c = cap(steps);
  const a = viaSteps(c, line);
  assert.deepEqual(viaRegex(c, line), a, `regex = steps for ${JSON.stringify(steps)} on ${JSON.stringify(line)} (${compilePattern(c)})`);
  return a[0];
};

test("steps: the lab board's temperature compiles to the owner's regex (D502)", () => {
  const c = cap([{ kind: 'between', text: 'T1 ', until: ' C' }, { kind: 'read', as: 'number' }], 'temp', { unit: '°C' });
  assert.equal(compilePattern(c), String.raw`T1 (?<temp>-?\d+(?:\.\d+)?) C`);
  assert.deepEqual(compileSteps(c), { kind: 'regex', pattern: String.raw`T1 (?<temp>-?\d+(?:\.\d+)?) C`, columns: [{ name: 'temp', group: 'temp', unit: '°C' }] });
  const r = runSteps(c, LAB);
  assert.equal(r.value, '31.25');
  assert.deepEqual(r.steps.map((s) => [s.ok, LAB.slice(s.start, s.end)]), [[true, '31.25'], [true, '31.25']]);
  assert.equal(value(c.steps as Step[], 'T1 -- C, T1 31.25 C'), '31.25', 'the first place that works');
  assert.equal(value(c.steps as Step[], 'T1 5x C'), null);
});

test('steps: which lines', () => {
  const t1: Step = { kind: 'contains', text: 't1', ignoreCase: true };
  assert.equal(value([t1], 'x T1 y'), 'x T1 y');
  assert.equal(value([t1], 'x T2 y'), null);
  assert.equal(value([{ kind: 'contains', text: 't1' }], 'x T1 y'), null);
  assert.equal(value([{ kind: 'startsWith', text: '$GPGGA,' }, { kind: 'field', n: 3, sep: ',' }, { kind: 'read', as: 'number' }], '$GPGGA,123519.00,4807.0380,N'), '4807.0380');
  assert.equal(value([{ kind: 'startsWith', text: '$GPGGA,' }, { kind: 'field', n: 3, sep: ',' }], '$GPRMC,1,2,3'), null);
  assert.equal(value([{ kind: 'notContains', text: 'not ready' }, { kind: 'after', text: '= ' }], 'x = 5'), '5');
  assert.equal(value([{ kind: 'notContains', text: 'NOT READY', ignoreCase: true }, { kind: 'after', text: '= ' }], 'not ready x = 5'), null);
  assert.equal(compilePattern(cap([t1, { kind: 'after', text: 'T1 ' }])), String.raw`^(?=[\s\S]*?[tT]1)[\s\S]*?T1 (?<v>[\s\S]*)$`);
});

test('steps: narrowing it down', () => {
  assert.equal(value([{ kind: 'after', text: 'REG ' }, { kind: 'read', as: 'hex' }], 'REG 0x1A3F'), '0x1A3F');
  assert.equal(value([{ kind: 'before', text: ' C' }], 'T1 31.25 C'), 'T1 31.25');
  assert.equal(value([{ kind: 'between', text: '[', until: ']' }, { kind: 'read', as: 'text' }], 'a [WARN] low [x]'), 'WARN');
  assert.equal(compilePattern(cap([{ kind: 'between', text: '[', until: ']' }])), String.raw`^[^\[]*\[(?<v>[^\]]*)\]`);
  assert.equal(value([{ kind: 'wordAfter', text: 'Vbat:' }, { kind: 'read', as: 'number' }], 'Vbat: 3.71 V'), '3.71');
  assert.equal(value([{ kind: 'wordAfter', text: 'relay' }], 'relay ON'), 'ON');
  assert.equal(value([{ kind: 'wordAfter', text: 'relay' }], 'relay , ON'), null);
  assert.equal(value([{ kind: 'field', n: 2, sep: ',' }, { kind: 'read', as: 'number' }], '1024,3.30,OK'), '3.30');
  assert.equal(value([{ kind: 'field', n: 3, sep: ',' }], '1024,3.30,OK'), 'OK');
  assert.equal(value([{ kind: 'field', n: 4, sep: ',' }], '1024,3.30,OK'), null);
  assert.equal(value([{ kind: 'field', n: 2, sep: '\t' }], 'a\t\tb'), '');
  assert.equal(value([{ kind: 'word', n: 3 }], 'Internal, 25000000 samples/s, sine'), 'samples/s');
  assert.equal(value([{ kind: 'number', n: 2 }], LAB), '1000.000');
  assert.equal(value([{ kind: 'number', n: 1 }], 'U10 x-5 3-4 -2.5e-3'), '3');
  assert.equal(value([{ kind: 'number', n: 2 }], 'U10 x-5 3-4 -2.5e-3'), '-2.5e-3');
  assert.equal(value([{ kind: 'after', text: 'adc=' }, { kind: 'number', n: 1 }], 'adc=2048'), '2048');
  assert.equal(value([{ kind: 'between', text: '(', until: ')' }, { kind: 'word', n: 2 }], LAB), 'samples');
  assert.equal(value([{ kind: 'field', n: 2, sep: ',' }, { kind: 'after', text: '=' }, { kind: 'read', as: 'number' }], 'a=1,b=2,c=3'), '2');
});

test('steps: reading it', () => {
  const read = (as: ReadAs, text: string, more: Partial<Extract<Step, { kind: 'read' }>> = {}): string | null => value([{ kind: 'after', text: '> ' }, { kind: 'read', as, ...more }], `> ${text}`);
  assert.equal(read('number', '-12.5'), '-12.5');
  assert.equal(read('number', '1e3'), null);
  assert.equal(read('number', '1e3', { exponent: true }), '1e3');
  assert.equal(read('integer', '-12'), '-12');
  assert.equal(read('integer', '12.5'), null);
  assert.equal(read('digits', '004521', { digits: 6 }), '004521');
  assert.equal(read('digits', '04521', { digits: 6 }), null);
  assert.equal(read('hex', '1a3F'), '1a3F');
  assert.equal(read('binary', '0b1010'), '0b1010');
  assert.equal(read('binary', '102'), null);
  assert.equal(read('time', '4:56:40'), '4:56:40');
  assert.equal(read('time', '4:6:40'), null);
  assert.equal(read('text', ''), '');
});

test('steps: the compiled capture reads hex, binary and times as numbers, with units and modifiers (D521, D522)', () => {
  const run = (c: StepCapture, line: string): [string, number] => {
    const spec = compileSteps(c);
    assert.equal(capturesError([spec]), null);
    const k = createCapture(spec);
    assert.ok(k.exec(line));
    return [k.texts[0], k.nums[0]];
  };
  assert.deepEqual(run(cap([{ kind: 'after', text: 'REG ' }, { kind: 'read', as: 'hex' }], 'reg'), 'REG 1A3F'), ['1A3F', 0x1a3f]);
  assert.deepEqual(run(cap([{ kind: 'after', text: 'b ' }, { kind: 'read', as: 'binary' }], 'bits'), 'b 0b101'), ['0b101', 5]);
  assert.deepEqual(run(cap([{ kind: 'after', text: 'uptime ' }, { kind: 'read', as: 'time' }], 'up'), 'uptime 4:56:40'), ['4:56:40', 17800]);
  assert.deepEqual(run(cap([{ kind: 'wordAfter', text: 'relay' }], 'relay', { mods: [{ kind: 'words', words: [{ text: 'on', value: 1 }, { text: 'off', value: 0 }] }] }), 'relay ON'), ['1', 1]);
  assert.deepEqual(run(cap([{ kind: 'number', n: 1 }], 'adc', { mods: [{ kind: 'scale', factor: 3.3, div: 4096 }, { kind: 'decimals', places: 3 }] }), 'adc=2048'), ['1.650', 1.65]);
  assert.deepEqual(run(cap([{ kind: 'between', text: '[', until: ']' }], 'level', { mods: [{ kind: 'upper' }] }), '[warn] low'), ['WARN', NaN]);
  assert.deepEqual(run(cap([{ kind: 'after', text: 'ID ' }, { kind: 'read', as: 'digits', digits: 6 }], 'id'), 'ID 004521'), ['004521', 4521]);
});

test('steps: words for the builder and the Guide (D530)', () => {
  const t = (key: string, vars?: Record<string, string | number>): string => `${key}${vars ? JSON.stringify(vars) : ''}`;
  const w = stepsWords(cap([{ kind: 'contains', text: 'T1', ignoreCase: true }, { kind: 'field', n: 2, sep: ';' }, { kind: 'read', as: 'digits', digits: 4 }], 'id', { unit: 'V', mods: [{ kind: 'trim' }] }), t);
  assert.deepEqual(w, [
    'serialCapture.step.contains{"text":"T1"} serialCapture.step.anyCase',
    'serialCapture.step.field{"n":2,"sep":"serialCapture.sep.semicolon"}',
    'serialCapture.step.read.digits{"n":4}',
    'serialCapture.step.valueUnit{"name":"id","unit":"V"} serialCapture.step.then{"mods":"serialCapture.mod.trim{}"}',
  ]);
});

test('steps: steps and modifiers from outside are checked (D529)', () => {
  const ok = checkSteps({ steps: [{ kind: 'between', text: 'T1 ', until: ' C', extra: 1 }, { kind: 'read', as: 'number' }], name: 'temp', unit: '°C', junk: true }, compilePattern);
  assert.deepEqual(ok.value, { steps: [{ kind: 'between', text: 'T1 ', until: ' C' }, { kind: 'read', as: 'number' }], name: 'temp', unit: '°C' });
  const bad = (x: unknown): string | undefined => checkSteps(x, compilePattern).problem?.key;
  assert.equal(bad(null), 'serialCapture.err.shape');
  assert.equal(bad({ steps: [{ kind: 'read', as: 'number' }, { kind: 'after', text: 'x' }], name: 'v' }), 'serialCapture.err.readLast');
  assert.equal(bad({ steps: [{ kind: 'after', text: 'x' }, { kind: 'contains', text: 'x' }], name: 'v' }), 'serialCapture.err.linesFirst');
  assert.equal(bad({ steps: [{ kind: 'number', n: 1 }, { kind: 'read', as: 'text' }], name: 'v' }), 'serialCapture.err.numberLast');
  assert.equal(bad({ steps: [{ kind: 'after', text: '' }], name: 'v' }), 'serialCapture.err.text');
  assert.equal(bad({ steps: [{ kind: 'after', text: 'x'.repeat(65) }], name: 'v' }), 'serialCapture.err.long');
  assert.equal(bad({ steps: [{ kind: 'field', n: 0, sep: ',' }], name: 'v' }), 'serialCapture.err.count');
  assert.equal(bad({ steps: [{ kind: 'field', n: 1, sep: 'x' }], name: 'v' }), 'serialCapture.err.sep');
  assert.equal(bad({ steps: [{ kind: 'jump' }], name: 'v' }), 'serialCapture.err.kind');
  assert.equal(bad({ steps: [], name: '1x' }), 'serialCapture.err.name');
  assert.equal(bad({ steps: [], name: 'time' }), 'serialCapture.err.reserved');
  assert.equal(bad({ steps: Array.from({ length: 13 }, () => ({ kind: 'contains', text: 'a' })), name: 'v' }), 'serialCapture.err.manySteps');
  const long = { steps: Array.from({ length: 6 }, () => ({ kind: 'contains', text: 'abcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwxyzabcdefghijkl', ignoreCase: true })), name: 'v' };
  assert.ok(compilePattern(long as StepCapture).length > MAX_COMPILED);
  assert.equal(bad(long), 'serialCapture.err.tooLong');
  assert.deepEqual(checkMods([{ kind: 'scale', factor: 2, offset: 1, x: 3 }, { kind: 'replace', find: ',', with: '' }]).value, [{ kind: 'scale', factor: 2, offset: 1 }, { kind: 'replace', find: ',', with: '' }]);
  assert.equal(checkMods([{ kind: 'scale', factor: 2, div: 0 }]).problem?.key, 'serialCapture.err.modNumber');
  assert.equal(checkMods([{ kind: 'decimals', places: 13 }]).problem?.key, 'serialCapture.err.places');
  assert.equal(checkMods([{ kind: 'words', words: [] }]).problem?.key, 'serialCapture.err.words');
  assert.equal(checkMods(Array.from({ length: 9 }, () => ({ kind: 'trim' }))).problem?.key, 'serialCapture.err.manyMods');
  assert.equal(checkMods([{ kind: 'eval' }]).problem?.key, 'serialCapture.err.mod');
});

// --- compiled regex = interpreter on generated lines (D502) ---------------------------------------------------------

/** mulberry32: a seeded generator, so every run tests the same lines. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TEXTS = ['T1 ', ' C', 'T1', 'C', ',', ' ', '=', 'a', 'ab', 'aa', 'Ab', '[', ']', '5', '.', '-', 'x', ':', 'e', ', ', ' =', '0x', 'tT', '|'];
const BITS = ['T1 ', ' C', 'T1', 't1', 'c', '31.25', '-4', '+7', '1e3', '2.5E-2', '0x1F', '0b101', '12:05:09', '4:5:6', ',', ';', '|', '\t', ' ', '  ', '=', 'a', 'ab', 'AB', 'aab', '[', ']', '[x]', '5', '.', '-', 'x', ':', 'e', 'U10', 'ON', '007', '1010', 'ff', '..', ',,', 'abc'];

function makeLine(r: () => number): string {
  let s = '';
  const n = Math.floor(r() * 9);
  for (let i = 0; i < n; i++) s += BITS[Math.floor(r() * BITS.length)];
  return s;
}

const pick = <T,>(r: () => number, xs: readonly T[]): T => xs[Math.floor(r() * xs.length)];

function makeStep(r: () => number, kind: Step['kind']): Step {
  const text = (): string => pick(r, TEXTS);
  const ic = r() < 0.3 ? { ignoreCase: true } : {};
  switch (kind) {
    case 'contains':
    case 'startsWith':
    case 'notContains':
    case 'after':
    case 'before':
    case 'wordAfter':
      return { kind, text: text(), ...ic };
    case 'between':
      return { kind, text: text(), until: text(), ...ic };
    case 'field':
      return { kind, n: 1 + Math.floor(r() * 4), sep: pick(r, SEPARATORS) };
    case 'word':
    case 'number':
      return { kind, n: 1 + Math.floor(r() * 3) };
    case 'read': {
      const as = pick(r, ['number', 'integer', 'digits', 'hex', 'binary', 'text', 'time'] as const);
      return { kind: 'read', as, ...(as === 'digits' ? { digits: 1 + Math.floor(r() * 3) } : {}), ...(as === 'number' && r() < 0.5 ? { exponent: true } : {}) };
    }
  }
}

const NARROW: Step['kind'][] = ['after', 'before', 'between', 'wordAfter', 'field', 'word', 'number'];
const LINES: Step['kind'][] = ['contains', 'startsWith', 'notContains'];

/** A step list that holds `kind`, in a valid order. */
function makeSteps(r: () => number, kind: Step['kind']): Step[] {
  const lines: Step[] = [];
  const narrow: Step[] = [];
  if (LINES.includes(kind)) lines.push(makeStep(r, kind));
  if (r() < 0.3) lines.push(makeStep(r, pick(r, LINES)));
  const more = Math.floor(r() * 3);
  for (let i = 0; i < more; i++) narrow.push(makeStep(r, pick(r, NARROW.filter((k) => k !== 'number'))));
  if (NARROW.includes(kind)) narrow.splice(Math.floor(r() * (narrow.length + 1)), 0, makeStep(r, kind));
  const steps = [...lines, ...narrow];
  const n = steps.findIndex((s) => s.kind === 'number');
  if (n >= 0) return steps.slice(0, n + 1);
  if (kind === 'read' || r() < 0.6) steps.push(makeStep(r, 'read'));
  return steps;
}

for (const kind of [...LINES, ...NARROW, 'read'] as Step['kind'][]) {
  test(`steps: compiled regex = steps one by one, ${kind} (4000 generated lines)`, () => {
    const r = rng(0x5eed + kind.length * 131 + kind.charCodeAt(0));
    let found = 0;
    for (let k = 0; k < 500; k++) {
      const c = cap(makeSteps(r, kind));
      assert.ok(checkSteps(c, compilePattern).value, JSON.stringify(c));
      assert.equal(capturesError([compileSteps(c)]), null);
      for (let j = 0; j < 8; j++) {
        // Lines made from the steps' own texts, so they match often.
        let line = makeLine(r);
        const sw = c.steps.find((s) => s.kind === 'startsWith');
        if (sw && 'text' in sw && r() < 0.6) line = sw.text + line;
        if (r() < 0.7) for (const s of c.steps) if ('text' in s && r() < 0.7) line = line.slice(0, Math.floor(r() * (line.length + 1))) + s.text + ('until' in s && r() < 0.8 ? makeLine(r).slice(0, 6) + s.until : '') + line.slice(Math.floor(r() * (line.length + 1)));
        const a = viaSteps(c, line);
        assert.deepEqual(viaRegex(c, line), a, `${JSON.stringify(c.steps)} on ${JSON.stringify(line)}: ${compilePattern(c)}`);
        if (a[0] !== null) found++;
      }
    }
    assert.ok(found > 200, `only ${found} of 4000 lines gave a value`);
  });
}
