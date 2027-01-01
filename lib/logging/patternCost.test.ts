// Which patterns the page may run itself (BL856, patternCost.ts).
import test from 'node:test';
import assert from 'node:assert/strict';

import { cannotRunAway } from './patternCost';

test('pattern cost: single characters, groups, choices, ? and counted repeats have a small fixed limit', () => {
  for (const p of ['ERROR', '^ERR', 'not ready', '^\\$GPGSV', '\\b(?:error|fail(?:ed|ure)?)\\b', '\\bwarn(?:ing)?\\b', '[02468] [A-Z]', '^\\d{9}7 ', 'a.c$', '[\\]x]', '[^"]',
    '(?<k>on|off)', '(a|b)(c|d)?', 'x{2,4}?y', 'colou??r', '', 'a|', 'x'.repeat(1024)]) {
    new RegExp(p);
    assert.equal(cannotRunAway(p), true, p);
  }
});

test('pattern cost: everything that can take long, or is not known, counts as able to run away', () => {
  for (const p of ['x(?<n>(\\w+\\s?)+)~', '(a+)+$', 'a*', '\\d+', 'x{2,}', '(?=a)a', '(?!a)b', '(?<=a)b', '(?<!a)b', '(a)\\1', '(?<k>a)\\k<k>', '\\x41', '\\u0041', '\\cA', '{', 'a]',
    // 2^n ways through n choices, and the same by a counted repeat
    '(a|a)'.repeat(40), '(a|a){40}', '(a?){40}', '((a?){8}){8}', '(a|b|)'.repeat(12), 'a?'.repeat(40), '(x{1000}){1000}', '((){9999}){9999}', '(?:(?:){9999}a){9}', 'x'.repeat(1025)]) {
    assert.equal(cannotRunAway(p), false, p.slice(0, 40));
  }
});
