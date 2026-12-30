import test from 'node:test';
import assert from 'node:assert/strict';

import { compilePattern } from '../../logging/stepsCompile';
import { stepsWords, type StepCapture } from '../../logging/steps';
import { en } from '../../ui/i18n/serialCapture';
import { nb } from '../../ui/i18n/serialCaptureNb';
import { explainRegex, pieceText } from './explain';

const words = (dict: Record<string, string>) => (key: string, vars?: Record<string, string | number>): string => {
  const raw = dict[key];
  assert.ok(raw !== undefined, `no words for ${key}`);
  return raw.replace(/\{(\w+)\}/g, (m, n: string) => (vars && n in vars ? String(vars[n]) : m));
};

test("explain: the owner's regex reads as F5 shows (D528)", () => {
  const src = String.raw`T1 (?<temp>-?\d+(?:\.\d+)?) C`;
  const pieces = explainRegex(src);
  assert.deepEqual(
    pieces.map((p) => [p.source, p.key.replace('serialCapture.x.', ''), p.depth]),
    [
      ['T1 ', 'text', 0],
      [String.raw`(?<temp>-?\d+(?:\.\d+)?)`, 'value', 0],
      ['-?', 'optionalMinus', 1],
      [String.raw`\d+`, 'digits', 1],
      [String.raw`(?:\.\d+)?`, 'decimalPart', 1],
      [' C', 'text', 0],
    ],
  );
  assert.deepEqual(pieces[1].params, { name: 'temp' });
  assert.equal(pieces.map((p) => pieceText(p, words(en))).join(' | '), 'the text “T1 ” | the value named temp | a minus sign, if there is one | one or more digits | a decimal part (a point and digits), if there is one | the text “ C”');
  assert.equal(pieceText(pieces[2], words(nb)), 'et minustegn, hvis det er der');
});

test('explain: other parts of regex, with how many times', () => {
  const pieces = explainRegex(String.raw`^\$GPGGA,[^,]*,(?<lat>[^,]*),(?:N|S)\d{2}a{2,3}x*?\b`);
  const t = words(en);
  assert.deepEqual(pieces.map((p) => pieceText(p, t)), [
    'the start of the line',
    'the text “$GPGGA,”',
    'any character except ,, any number of times, also none',
    'the text “,”',
    'the value named lat',
    'any character except ,, any number of times, also none',
    'the text “,”',
    'these together',
    'the text “N”',
    'or',
    'the text “S”',
    'exactly 2 digits',
    'the text “a”, from 2 to 3 times',
    'the text “x”, any number of times, also none (as few as needed)',
    'the edge of a word',
  ]);
  // Every piece of any pattern has words in both languages.
  for (const src of [String.raw`(?=a)(?!b)(?<=c)(?<!d)(e)\1\k<lat>.\D\W\S\t\p{L}[0-9a-fA-F]+(?:0[xX])?(?i)`, compilePattern({ steps: [{ kind: 'number', n: 2 }], name: 'v' })]) {
    for (const p of explainRegex(src)) {
      pieceText(p, words(en));
      pieceText(p, words(nb));
    }
  }
});

test('explain: the step words exist in English and Norwegian', () => {
  const c: StepCapture = {
    steps: [
      { kind: 'contains', text: 'T1', ignoreCase: true },
      { kind: 'startsWith', text: '$' },
      { kind: 'notContains', text: 'x' },
      { kind: 'after', text: 'a' },
      { kind: 'before', text: 'b' },
      { kind: 'between', text: 'c', until: 'd' },
      { kind: 'wordAfter', text: 'e' },
      { kind: 'field', n: 2, sep: '\t' },
      { kind: 'word', n: 2 },
      { kind: 'read', as: 'digits', digits: 4 },
    ],
    name: 'temp',
    unit: '°C',
    mods: [{ kind: 'lower' }, { kind: 'upper' }, { kind: 'trim' }, { kind: 'replace', find: ',', with: '.' }, { kind: 'scale', factor: 3.3, div: 4096 }, { kind: 'words', words: [{ text: 'ON', value: 1 }] }, { kind: 'decimals', places: 2 }],
  };
  const lab: StepCapture = { steps: [{ kind: 'between', text: 'T1 ', until: ' C' }, { kind: 'read', as: 'number' }], name: 'temp', unit: '°C' };
  assert.deepEqual(stepsWords(lab, words(en)), ['The text between “T1 ” and “ C”', 'Read it as a number', 'The value is called temp, in °C']);
  assert.deepEqual(stepsWords(lab, words(nb)), ['Teksten mellom «T1 » og « C»', 'Les det som et tall', 'Verdien heter temp, i °C']);
  for (const dict of [en, nb]) assert.equal(stepsWords(c, words(dict)).length, 11);
  for (const as of ['number', 'integer', 'hex', 'binary', 'text', 'time'] as const) stepsWords({ steps: [{ kind: 'read', as }], name: 'v' }, words(nb));
  stepsWords({ steps: [{ kind: 'read', as: 'number', exponent: true }, { kind: 'number', n: 1 }], name: 'v' }, words(nb));
});
