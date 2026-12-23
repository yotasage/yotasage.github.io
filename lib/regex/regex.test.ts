import assert from 'node:assert/strict';
import test from 'node:test';

import { CHEAT_SHEET_SECTIONS } from './cheatsheet';
import { applyExtractionTemplate, compileForExecution, executeRegex } from './engine';
import { REGEX_EXAMPLES } from './examples';
import { filterFlagsForFlavor, generateLanguageSnippet } from './flavors';
import { en as explainEn, nb as explainNb } from '../ui/i18n/regexExplain';
import { flattenTokens, parseRegexPattern, type RegexSay } from './parser';
import { SYNTAX_REFERENCE_GROUPS } from './theory';

test('parser breaks down groups, named groups, character classes, quantifiers, and lookarounds', () => {
  const tokens = parseRegexPattern('^(?<year>\\d{4})-(?:0[1-9]|1[0-2])(?=-\\d{2})');
  assert.equal(tokens[0].kind, 'anchor');
  assert.equal(tokens[0].raw, '^');

  assert.equal(tokens[1].kind, 'namedGroup');
  assert.equal(tokens[1].groupName, 'year');
  assert.equal(tokens[1].groupIndex, 1);
  assert.equal(tokens[1].children?.[0].kind, 'shorthand');
  assert.equal(tokens[1].children?.[0].quantifier?.min, 4);
  assert.equal(tokens[1].children?.[0].quantifier?.max, 4);

  assert.equal(tokens[2].kind, 'literal');
  assert.equal(tokens[2].raw, '-');

  assert.equal(tokens[3].kind, 'nonCapturingGroup');
  assert.equal(tokens[4].kind, 'lookahead');
});

test('parser handles lazy and possessive quantifiers and extended mode comments', () => {
  const lazy = parseRegexPattern('<.+?>');
  assert.equal(lazy[1].kind, 'dot');
  assert.equal(lazy[1].quantifier?.mode, 'lazy');

  const verbose = parseRegexPattern('^\\d+ # digits\n  [a-z]+ # letters', true);
  const kinds = verbose.map((t) => t.kind);
  assert.deepEqual(kinds, ['anchor', 'shorthand', 'comment', 'charClass', 'comment']);
});

test('compileForExecution supports Python named groups, verbose /x, custom delimiters, and Go/Rust warnings', () => {
  const py = compileForExecution('(?P<word>\\w+) # word\n (?P=word)', 'python', ['g', 'x'], 'none');
  assert.equal(py.error, undefined);
  assert.equal(py.jsSource, '(?<word>\\w+)\\k<word>');

  const delimWarn = compileForExecution('https://example.com', 'pcre2', ['g'], '/');
  assert.ok(delimWarn.warnings.some((w) => w.code === 'unescaped-delimiter'));

  const delimOk = compileForExecution('https://example.com', 'pcre2', ['g'], '#');
  assert.equal(delimOk.warnings.some((w) => w.code === 'unescaped-delimiter'), false);

  const goWarn = compileForExecution('\\d+(?=px)', 'go', ['g'], 'none');
  assert.ok(goWarn.warnings.some((w) => w.code === 'lookahead-unsupported'));

  const rustBackrefWarn = compileForExecution('(\\w+)\\s+\\1', 'rust', ['g'], 'none');
  assert.ok(rustBackrefWarn.warnings.some((w) => w.code === 'backref-unsupported'));

  const invalid = compileForExecution('([unclosed', 'js', ['g'], '/');
  assert.ok(invalid.error);
});

test('executeRegex aligns individual sub-tokens and capturing groups to exact test text ranges', () => {
  const res = executeRegex('(?<user>[a-z]+)@(?<host>[a-z]+\\.[a-z]{2,})', 'Contact ada@labs.no or bob@dev.org.', 'js', ['g'], '/');
  assert.equal(res.valid, true);
  assert.equal(res.matches.length, 2);
  assert.equal(res.matches[0].fullMatch, 'ada@labs.no');
  assert.equal(res.matches[0].groups[0].name, 'user');
  assert.equal(res.matches[0].groups[0].value, 'ada');
  assert.equal(res.matches[0].groups[1].name, 'host');
  assert.equal(res.matches[0].groups[1].value, 'labs.no');

  // Verify non-group literal "@" token also mapped directly to '@' spans in the test text!
  const flat = flattenTokens(res.tokens);
  const atToken = flat.find((t) => t.kind === 'literal' && t.raw === '@');
  assert.ok(atToken);
  const atSpans = res.tokenSpansByTokenId[atToken.id];
  assert.equal(atSpans?.length, 2);
  assert.equal(atSpans?.[0].text, '@');
  assert.equal(atSpans?.[0].start, 11);
  assert.equal(atSpans?.[1].text, '@');
});

test('executeRegex guards against zero-length infinite loops', () => {
  const res = executeRegex('a*', 'bbb', 'js', ['g'], '/');
  assert.equal(res.valid, true);
  assert.equal(res.matches.length, 4);
  assert.equal(res.truncated, false);
});

test('executeRegex respects non-global mode (stops at first match)', () => {
  const res = executeRegex('\\d+', 'a1 b2 c3', 'js', [], '/');
  assert.equal(res.valid, true);
  assert.equal(res.matches.length, 1);
  assert.equal(res.matches[0].fullMatch, '1');
});

test('applyExtractionTemplate handles extract list mode and replace mode with named, numbered, and escape tokens', () => {
  const text = '2026-01-15 and 2026-11-26';
  const exec = executeRegex('(?<y>\\d{4})-(?<m>\\d{2})-(?<d>\\d{2})', text, 'js', ['g'], '/');

  const extracted = applyExtractionTemplate(text, exec.matches, '$i: $<d>.$<m>.$<y> ($$)', 'extract', 'comma');
  assert.equal(extracted.output, '1: 15.01.2026 ($), 2: 26.11.2026 ($)');

  const pyExtracted = applyExtractionTemplate(text, exec.matches, '\\g<d>/\\2/\\1', 'extract', 'newline');
  assert.equal(pyExtracted.output, '15/01/2026\n26/11/2026');

  const replaced = applyExtractionTemplate(text, exec.matches, '$3.$2.$1', 'replace');
  assert.equal(replaced.output, '15.01.2026 and 26.11.2026');

  const jsonOut = applyExtractionTemplate(text, exec.matches, '$0', 'extract', 'json');
  assert.deepEqual(JSON.parse(jsonOut.output), ['2026-01-15', '2026-11-26']);
});

test('all built-in examples compile cleanly and match at least twice', () => {
  for (const ex of REGEX_EXAMPLES) {
    const res = executeRegex(ex.pattern, ex.testText, ex.flavor, ex.flags, ex.delimiter);
    assert.equal(res.valid, true, `Example "${ex.id}" failed: ${res.error}`);
    assert.ok(res.matches.length >= 2, `Example "${ex.id}" expected >=2 matches, got ${res.matches.length}`);
    const out = applyExtractionTemplate(ex.testText, res.matches, ex.template, ex.extractionMode, ex.joinMode);
    assert.ok(out.output.length > 0, `Example "${ex.id}" produced empty template output`);
  }
});

test('all theory try-snippets compile cleanly and produce matches', () => {
  for (const group of SYNTAX_REFERENCE_GROUPS) {
    for (const row of group.rows) {
      const s = row.trySnippet;
      const res = executeRegex(s.pattern, s.testText, s.flavor ?? 'js', s.flags, s.delimiter ?? '/');
      assert.equal(res.valid, true, `Theory row "${row.token}" failed: ${res.error}`);
      assert.ok(res.matches.length > 0, `Theory row "${row.token}" expected >0 matches`);
    }
  }
});

test('flavor helpers filter unsupported flags and generate language snippets', () => {
  assert.deepEqual(filterFlagsForFlavor(['g', 'x', 'y'], 'go'), ['g']);
  assert.deepEqual(filterFlagsForFlavor(['g', 'x', 'y'], 'js'), ['g', 'y']);

  const pyCode = generateLanguageSnippet({
    flavor: 'python',
    pattern: '(?P<n>\\d+)',
    flags: ['g', 'i'],
    delimiter: 'none',
    template: 'val=$<n>',
    extractionMode: 'extract',
  });
  assert.ok(pyCode.includes('re.compile'));
  assert.ok(pyCode.includes('re.IGNORECASE'));
  assert.ok(pyCode.includes('\\g<n>'));

  const pcreCode = generateLanguageSnippet({
    flavor: 'pcre2',
    pattern: 'https://example.com',
    flags: ['g', 'i'],
    delimiter: '#',
    template: '$0',
    extractionMode: 'extract',
  });
  assert.ok(pcreCode.includes('#https://example.com#i'));
});

test('cheat sheet sections have unique IDs and valid tokens', () => {
  assert.ok(CHEAT_SHEET_SECTIONS.length >= 6);
  const seen = new Set<string>();
  for (const sec of CHEAT_SHEET_SECTIONS) {
    assert.ok(sec.items.length > 0, `Section ${sec.id} should not be empty`);
    for (const item of sec.items) {
      const key = `${sec.id}:${item.id}`;
      assert.equal(seen.has(key), false, `Duplicate cheat sheet key ${key}`);
      seen.add(key);
      assert.ok(item.token.trim().length > 0);
      assert.ok(item.descKey.startsWith('regex.cs.'));
    }
  }
});

// --- the explanations' words (BL720: they stayed English on the Norwegian page) ---

const fillWords = (text: string, vars?: Record<string, string | number>) => (vars ? text.replace(/\{(\w+)\}/g, (all, name: string) => (name in vars ? String(vars[name]) : all)) : text);
const sayNb: RegexSay = (key, vars) => fillWords(explainNb[key], vars);
const EXPLAINED = [
  '^(?<year>\\d{4})-(?:0[1-9]|1[0-2])(?=-\\d{2})$', '<.+?>', 'a*+b++c?+', 'x{3}y{1}z{2,}w{2,5}v{0,1}', '[^a-z\\d_.\\-]+[]abc][a-zA-Z0-9_%+\\-.]{1,}', '[]', '[^]',
  '\\D\\w\\W\\s\\S\\t\\n\\r\\f\\v\\0', '\\b\\B\\A\\Z\\z\\G', '\\k<name>(?P=name)(?P<name>x)(y)\\1', '\\p{L}\\P{Lu}+', '\\x41\\u00e5\\u{1F600}\\.\\/', '(?#note)(?i)(?i-m:abc)(?:x|y)(?>z)',
  '(?=a)(?!b)(?<=c)(?<!d)(e)', 'a|b|.', 'hello world', 'x\\',
];

test('the explanations of a pattern are English unless a language is handed in', () => {
  const [b, group, digits] = flattenTokens(parseRegexPattern('b(\\d+)'));
  assert.equal(b.label, 'Literal "b"');
  assert.equal(b.description, 'Matches the character "b" literally.');
  assert.equal(group.label, 'Capturing group #1');
  assert.equal(group.description, 'Groups tokens and captures the matched substring as group #1 (accessible as $1).');
  assert.equal(digits.label, 'Digit');
  assert.equal(digits.quantifierDescription, 'Matches 1 or more times, as many times as possible (greedy).');
  const [cls] = parseRegexPattern('[^a-f\\d_]{2,5}?');
  assert.equal(cls.label, 'Negated character class');
  assert.equal(cls.description, 'Matches any single character NOT in the set: range a–f, digit, "_".');
  assert.equal(cls.quantifierDescription, 'Matches between 2 and 5 times, as few times as possible (lazy / non-greedy).');
  assert.equal(executeRegex('^a|b', 'ab', 'js', ['g'], '/').tokens[0].label, 'Start anchor');
});

test('with Norwegian words handed in, no part of an explanation stays English', () => {
  const [b, group, digits] = flattenTokens(parseRegexPattern('b(\\d+)', false, sayNb));
  assert.equal(b.label, 'Bokstavelig «b»');
  assert.equal(group.label, 'Fangstgruppe #1');
  assert.equal(group.description, 'Grupperer deler og fanger delstrengen de matcher, som gruppe #1 (tilgjengelig som $1).');
  assert.equal(digits.quantifierDescription, 'Matcher 1 eller flere ganger, så mange ganger som mulig (grådig).');
  assert.equal(executeRegex('^a|b', 'ab', 'js', ['g'], '/', sayNb).tokens[0].label, 'Startanker');

  let compared = 0;
  for (const extended of [false, true]) {
    for (const pattern of [...EXPLAINED, '^\\d+ # digits\n  [a-z]+ # letters']) {
      const en = flattenTokens(parseRegexPattern(pattern, extended));
      const no = flattenTokens(parseRegexPattern(pattern, extended, sayNb));
      assert.equal(no.length, en.length, pattern);
      en.forEach((token, i) => {
        // The same parts, whatever the language.
        assert.deepEqual([no[i].kind, no[i].raw, no[i].start, no[i].end], [token.kind, token.raw, token.start, token.end], pattern);
        for (const field of ['label', 'description', 'quantifierDescription'] as const) {
          const text = no[i][field];
          if (text === undefined) continue;
          compared++;
          assert.ok(text !== token[field], `${pattern}: ${field} of ${token.raw} is "${text}" in both languages`);
          assert.ok(!/\b(?:Matches|Asserts|Groups|the|of|with|times?|range|more)\b/.test(text), `${pattern}: "${text}" has English words`);
          assert.ok(!/\{\w+\}/.test(text.split(token.raw).join('')), `${pattern}: "${text}" has a placeholder left`);
        }
      });
    }
  }
  assert.ok(compared > 150, `${compared} texts compared`);
});

test('every word of the explanations is used by some pattern, in both languages', () => {
  const used = new Set<string>();
  const sayKey: RegexSay = (key, vars) => { used.add(key); return fillWords(explainEn[key], vars); };
  for (const extended of [false, true]) for (const pattern of [...EXPLAINED, '^\\d+ # digits\n  [a-z]+ # letters']) parseRegexPattern(pattern, extended, sayKey);
  // (The warnings' words, regex.warn.*, are the engine's and have a test of their own below.)
  assert.deepEqual(Object.keys(explainEn).filter((key) => !key.startsWith('regex.warn.') && !used.has(key)), []);
  assert.deepEqual(Object.keys(explainNb).sort(), Object.keys(explainEn).sort());
});

// One pattern for each warning the engine gives (BL737), with the flavor, flags and delimiter that bring it out.
const WARNED: [code: string, pattern: string, flavor: Parameters<typeof compileForExecution>[1], delimiter: Parameters<typeof compileForExecution>[3]][] = [
  ['unescaped-delimiter', 'https://example.com', 'pcre2', '/'],
  ['py-named-group', '(?P<word>\\w+)', 'js', 'none'],
  ['anchor-A-js', '\\Aabc', 'js', 'none'],
  ['anchor-Z-js', 'abc\\Z', 'js', 'none'],
  ['possessive-unsupported', 'a++b', 'js', 'none'],
  ['possessive-emulated', 'a++b', 'pcre2', 'none'],
  ['lookahead-unsupported', '\\d+(?=px)', 'go', 'none'],
  ['lookbehind-unsupported', '(?<=x)\\d+', 'go', 'none'],
  ['backref-unsupported', '(\\w+)\\s+\\1', 'rust', 'none'],
];

test('the engine\'s warnings are English unless a language is handed in, and Norwegian with Norwegian words', () => {
  const used = new Set<string>();
  const sayKey: RegexSay = (key, vars) => { used.add(key); return fillWords(explainEn[key], vars); };
  for (const [code, pattern, flavor, delimiter] of WARNED) {
    const en = compileForExecution(pattern, flavor, ['g'], delimiter).warnings.find((w) => w.code === code);
    const no = compileForExecution(pattern, flavor, ['g'], delimiter, sayNb).warnings.find((w) => w.code === code);
    assert.ok(en && no, `${code}: ${pattern} in ${flavor} gives no such warning`);
    assert.ok(no.message !== en.message, `${code}: "${no.message}" in both languages`);
    assert.ok(!/\b(?:does not|uses|Use|found|Preview|are|the|rather than|such as)\b/.test(no.message), `${code}: "${no.message}" has English words`);
    assert.ok(!/\{\w+\}/.test(no.message) && !/\{\w+\}/.test(en.message), `${code}: "${no.message}" has a placeholder left`);
    compileForExecution(pattern, flavor, ['g'], delimiter, sayKey);
    // Through the whole engine too, as the page asks it.
    assert.equal(executeRegex(pattern, 'abc', flavor, ['g'], delimiter, sayNb).warnings.find((w) => w.code === code)?.message, no.message);
  }
  // The English texts are the ones the page showed before they moved to the language tables.
  assert.equal(compileForExecution('https://example.com', 'pcre2', ['g'], '/').warnings[0].message, 'Unescaped delimiter "/" found inside the pattern. Escape it as \\/ or pick another delimiter such as ~ or #.');
  assert.equal(compileForExecution('\\d+(?=px)', 'go', ['g'], 'none').warnings[0].message, 'Go (RE2) uses a linear-time finite automaton and does not support lookahead assertions (?=...) / (?!...). Preview still runs via ECMAScript.');
  assert.equal(compileForExecution('(?P<word>\\w+)', 'js', ['g'], 'none').warnings[0].message, 'JavaScript uses (?<name>...) rather than (?P<name>...). Converted automatically for preview.');
  // Every warning's words are used, and none is left over.
  const warnKeys = Object.keys(explainEn).filter((key) => key.startsWith('regex.warn.'));
  assert.equal(warnKeys.length, WARNED.length);
  assert.deepEqual(warnKeys.filter((key) => !used.has(key)), []);
});
