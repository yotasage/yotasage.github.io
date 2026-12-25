// Rule 12 of scripts/check-repo.mjs (BL729): the placeholders of translated sentences.
//
// A sentence in lib/ui/i18n/ may hold placeholders, `{count}` or `{name}`, which `t(key, { count })` fills
// (lib/ui/i18nCore.ts leaves a placeholder it gets no value for as it is). On 2026-12-23 28 PDF tools showed the
// literal text "{count} pages": the sentence said `{count}` and 30 places passed `{ n }` (git show a6e98260).
// Nothing failed, because a wrong name is no type error. Two checks, both on text alone:
//
//  1. English and Norwegian hold the same placeholders in every sentence. Exact.
//  2. Where a sentence is used with its key written out, `t('key', { … })` names every placeholder of the sentence,
//     and `t('key')` is not used for a sentence that has any. Kept narrow on purpose, as a false alarm here stops a
//     deploy: see `usageProblems` for what is left out.
//
// The module reads nothing itself: check-repo.mjs hands it the sentences and the source files.

/** The names in braces that `t` would fill: `{word}`, but not the groups of TeX (`\frac{a}{b}`, `x^{2}`, `f_{0}`) nor `${word}`. */
export function placeholdersOf(text) {
  const out = new Set();
  const tex = /\\[A-Za-z]/.test(text);
  for (const m of text.matchAll(/\{(\w+)\}/g)) {
    const before = text.slice(0, m.index);
    if (/(?:\\[A-Za-z]+\s*|[\^_$])$/.test(before) || (tex && before.endsWith('}'))) continue;
    out.add(m[1]);
  }
  return out;
}

const braces = (names) => names.map((n) => `{${n}}`).join(', ');

/**
 * Check 1. `dictionaries`: `[{ rel, nbRel, en, nb }]`, `en` and `nb` being maps from key to text (a key whose value
 * is not plain string literals is in neither, and is not judged).
 */
export function parityProblems(dictionaries) {
  const errors = [];
  for (const { rel, nbRel, en, nb } of dictionaries) {
    for (const [key, text] of en) {
      if (!nb.has(key)) continue;
      const a = placeholdersOf(text);
      const b = placeholdersOf(nb.get(key));
      const onlyEn = [...a].filter((n) => !b.has(n));
      const onlyNb = [...b].filter((n) => !a.has(n));
      if (onlyEn.length) errors.push(`${nbRel}: '${key}' lacks ${braces(onlyEn)} in Norwegian, which the English sentence has in ${rel}: a visitor would miss the value`);
      if (onlyNb.length) errors.push(`${nbRel}: '${key}' has ${braces(onlyNb)} in Norwegian, which the English sentence in ${rel} has not: nothing fills it, so a visitor would read the braces`);
    }
  }
  return errors;
}

// Sentences that show braces on purpose (they explain a template the visitor types), so `t('key')` without values is
// right. Add a key here, with the date and what it shows, when check 2 stops on such a sentence.
const SHOWN_BRACES = new Map([
  ['pdf.pn.formatHelp', '2026-12-23: the page-number format\'s own placeholders, explained to the visitor'],
  ['pdf.pn.presetPageOfVal', '2026-12-23: a preset of the page-number format, "Page {n} of {total}" as the visitor may type it'],
  ['serialLoggers.row.templateHint', '2026-12-23: the names a logger\'s line template takes, {time}, {port}, …'],
]);

/** The functions that translate: `t`, the names it is given (`const { t: tr } = useI18n()`), `x.t`, and `translate(locale, key, vars)`. */
const CALLEE = /(?<![\w$])((?:[\w$]+(?:\.current)?\.)*(?:t|tr|trFn|trText|emT)|translate)\(\s*$/;
const LITERAL = /(['"])([\w.:/-]+)\1/g;

/**
 * Check 2. `sentences`: key → `{ text, rel }` (English); `sources`: `[{ rel, text }]`.
 *
 * Judged: a call of a translate function whose key is a string literal, followed by `)` (no values), or by an object
 * literal written in the call (`{ n, total: pages }`) that has no spread, no computed name and no braces inside it.
 *
 * Left out, so missed: a key that is built (`t(`pdf.${id}.title`)`) or kept in a variable or a table; values passed as
 * a variable, a call or an object with a spread; a wrapper with another name; a call whose result is handed on
 * (`rich(t('key'), { link: … })`, `.replace('{n}', …)`, `.split(…)`): something else fills it there; a file that
 * writes the placeholder itself (`'{n}'`), which fills or shows it by hand; and sentences in SHOWN_BRACES.
 */
export function usageProblems(sentences, sources) {
  const wanted = new Map();
  for (const [key, { text }] of sentences) {
    const names = placeholdersOf(text);
    if (names.size) wanted.set(key, names);
  }
  const errors = [];
  for (const { rel, text } of sources) {
    for (const m of text.matchAll(LITERAL)) {
      const names = wanted.get(m[2]);
      if (!names) continue;
      const head = text.slice(Math.max(0, m.index - 80), m.index);
      // `translate(locale, 'key', …)` takes the language first.
      const call = CALLEE.exec(/translate\(\s*[\w$.]+\s*,\s*$/.test(head) ? head.replace(/[\w$.]+\s*,\s*$/, '') : head);
      if (!call) continue;
      const lineStart = text.lastIndexOf('\n', m.index) + 1;
      if (/^\s*(?:\/\/|\*)/.test(text.slice(lineStart, m.index))) continue;
      const rest = text.slice(m.index + m[0].length, m.index + m[0].length + 600);
      let given;
      let after;
      const none = /^\s*,?\s*\)/.exec(rest);
      if (none) {
        given = new Set();
        after = rest.slice(none[0].length);
      } else {
        const object = /^\s*,\s*\{([^{}]*)\}\s*,?\s*\)/.exec(rest);
        if (!object || object[1].includes('...') || object[1].includes('[')) continue;
        given = new Set([...object[1].matchAll(/(?:^|,)\s*(['"]?)([\w$]+)\1\s*(?=[:,]|$)/g)].map((x) => x[2]));
        after = rest.slice(object[0].length);
      }
      // Handed on: something else fills what is left.
      if (/^\s*(?:,\s*\{|\.\s*(?:replace|replaceAll|split)\b)/.test(after)) continue;
      const missing = [...names].filter((n) => !given.has(n) && !text.includes(`{${n}}`));
      if (missing.length === 0) continue;
      if (given.size === 0 && SHOWN_BRACES.has(m[2])) continue;
      const line = text.slice(0, m.index).split('\n').length;
      const sentence = sentences.get(m[2]);
      errors.push(given.size === 0
        ? `${rel}:${line} ${call[1]}('${m[2]}') gives no value for ${braces(missing)} of "${sentence.text.slice(0, 80)}" (${sentence.rel}): a visitor would read the braces. Pass the values; if the braces are meant to be read, add the key to SHOWN_BRACES in scripts/check-placeholders.mjs`
        : `${rel}:${line} ${call[1]}('${m[2]}', { ${[...given].join(', ')} }) gives no value for ${braces(missing)} of "${sentence.text.slice(0, 80)}" (${sentence.rel}): a visitor would read the braces. Use the sentence's own names, or rename the placeholder in both languages`);
    }
  }
  return errors;
}

/** Both checks. `dictionaries` as for `parityProblems`; `sources`: `[{ rel, text }]` of pages/, components/ and lib/. */
export function placeholderProblems(dictionaries, sources) {
  const sentences = new Map();
  let withNames = 0;
  for (const { rel, en } of dictionaries) {
    for (const [key, text] of en) {
      sentences.set(key, { text, rel });
      if (placeholdersOf(text).size) withNames++;
    }
  }
  // A rule that reads nothing cannot fail: the site has thousands of sentences with placeholders.
  if (withNames < 100) return [`only ${withNames} sentences with a placeholder were read from lib/ui/i18n/ (thousands are there): the reader of scripts/check-repo.mjs no longer understands the files`];
  return [...parityProblems(dictionaries), ...usageProblems(sentences, sources)];
}
